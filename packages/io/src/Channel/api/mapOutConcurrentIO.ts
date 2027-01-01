import { identity } from "@fncts/base/data/function";
import { SingleProducerAsyncInput } from "@fncts/io/Channel/internal/SingleProducerAsyncInput";

/**
 * Maps up to `n` elements concurrently and emits results in input order.
 * The queue holds `n` handles. When it is full, one more mapper can start
 * before its handle is queued, even if downstream never consumes its result.
 *
 * @@ fluent fncts.io.Channel mapOutConcurrentIO
 */
export function mapOutConcurrentIO<Env, InErr, InElem, InDone, OutErr, OutDone, OutElem, Env1, OutErr1, OutElem1>(
  self: Channel<Env, InErr, InElem, InDone, OutErr, OutElem, OutDone>,
  n: number,
  f: (_: OutElem) => IO<Env1, OutErr1, OutElem1>,
): Channel<Env | Env1, InErr, InElem, InDone, OutErr | OutErr1, OutElem1, OutDone> {
  type Worker = Fiber<OutErr | OutErr1, OutElem1>;
  type Entry = Either<Exit<OutErr, OutDone>, Worker>;

  return Channel.unwrapScoped(
    Do((Δ) => {
      const input       = Δ(SingleProducerAsyncInput<InErr, InElem, InDone>());
      const queue       = Δ(IO.acquireRelease(Queue.makeBounded<Entry>(n), (queue) => queue.shutdown));
      const errorSignal = Δ(Future.make<OutErr | OutErr1, never>());
      const permits     = Δ(Semaphore(n));
      const pull        = Δ(Channel.fromInput(input).pipeTo(self).toPull);
      const workers     = new Set<Fiber.Runtime<OutErr | OutErr1, OutElem1>>();

      const finish = (exit: Exit<OutErr, OutDone>) =>
        permits
          .withPermits(n)(IO.unit)
          // Permit release precedes exit publication. Do not interrupt finishing workers.
          .zipRight(IO.defer(() => IO.foreachDiscard(Array.from(workers), (worker) => worker.await)))
          .zipRight(queue.offer(Either.left(exit)))
          .as(false);

      const start = (elem: OutElem) =>
        Do((Δ) => {
          const latch  = Δ(Future.make<OutErr | OutErr1, void>());
          const worker = Δ(
            permits
              .withPermit(
                latch
                  .succeed(undefined)
                  .zipRight(errorSignal.await.result.raceAwait(IO.defer(() => f(elem)).result).flatMap(IO.fromExitNow)),
              )
              .onExit((exit) => (exit.isFailure() ? latch.failCause(exit.cause) : IO.unit)).fork,
          );
          workers.add(worker);
          worker.addObserver(() => workers.delete(worker));
          // A pre-start failure is replayed from the same handle in input order.
          Δ(latch.await.result);
          Δ(queue.offer(Either.right(worker)));
          return true;
        });

      Δ(
        pull
          .matchCauseIO(
            (cause) => errorSignal.failCause(cause).zipRight(finish(Exit.failCause(cause))),
            (result) => result.match((done) => finish(Exit.succeed(done)), start),
          )
          .repeatWhile(identity).interruptible.forkScoped,
      );

      const consumer: Channel<Env | Env1, unknown, unknown, unknown, OutErr | OutErr1, OutElem1, OutDone> =
        Channel.unwrap(
          queue.take.map((entry) =>
            entry.match(
              (exit) => exit.match(Channel.failCauseNow, Channel.endNow),
              (worker) =>
                Channel.fromIO(worker.await.flatMap(IO.fromExitNow)).flatMap((value) =>
                  Channel.writeNow(value).zipRight(consumer),
                ),
            ),
          ),
        );
      return consumer.embedInput(input);
    }),
  );
}
