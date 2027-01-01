import { identity } from "@fncts/base/data/function";
import { SingleProducerAsyncInput } from "@fncts/io/Channel/internal/SingleProducerAsyncInput";

/**
 * @@ fluent fncts.io.Channel mapOutConcurrentIO
 */
export function mapOutConcurrentIO<Env, InErr, InElem, InDone, OutErr, OutDone, OutElem, Env1, OutErr1, OutElem1>(
  self: Channel<Env, InErr, InElem, InDone, OutErr, OutElem, OutDone>,
  n: number,
  f: (_: OutElem) => IO<Env1, OutErr1, OutElem1>,
): Channel<Env | Env1, InErr, InElem, InDone, OutErr | OutErr1, OutElem1, OutDone> {
  return Channel.unwrapScoped(
    IO.withChildren((getChildren) =>
      Do((Δ) => {
        Δ(IO.addFinalizer(getChildren.flatMap(Fiber.interruptAll)));
        const scope       = Δ(IO.scope);
        const input       = Δ(SingleProducerAsyncInput<InErr, InElem, InDone>());
        const queueReader = Channel.fromInput(input);
        const queue       = Δ(
          IO.acquireRelease(
            Queue.makeBounded<IO<Env1, OutErr | OutErr1, Either<OutDone, OutElem1>>>(n),
            (queue) => queue.shutdown,
          ),
        );
        const errorSignal = Δ(Future.make<OutErr | OutErr1, never>());
        const permits     = Δ(Semaphore(n));
        const pull        = Δ(queueReader.pipeTo(self).toPull);
        Δ(
          pull
            .matchCauseIO(
              (cause) =>
                errorSignal
                  .failCause(cause)
                  .zipRight(queue.offer(IO.failCauseNow(cause)))
                  .as(false),
              (r) =>
                r.match(
                  (outDone) =>
                    permits
                      .withPermits(n)(IO.unit)
                      .interruptible.zipRight(queue.offer(IO.succeedNow(Either.left(outDone))))
                      .as(false),
                  (outElem) =>
                    Do((Δ) => {
                      const p     = Δ(Future.make<OutErr | OutErr1, OutElem1>());
                      const latch = Δ(Future.make<never, void>());
                      Δ(queue.offer(p.await.map(Either.right)));
                      Δ(
                        permits
                          .withPermit(
                            latch.succeed(undefined).zipRight(
                              errorSignal.await
                                .raceFirst(f(outElem))
                                .tapErrorCause((c) => p.failCause(c))
                                .fulfill(p),
                            ),
                          )
                          .forkIn(scope),
                      );
                      Δ(latch.await);
                      return true;
                    }),
                ),
            )
            .repeatWhile(identity).uninterruptible.fork,
        );
        return [queue, input] as const;
      }),
    ).map(([queue, input]) => {
      const consumer: Channel<Env | Env1, unknown, unknown, unknown, OutErr | OutErr1, OutElem1, OutDone> =
        Channel.unwrap(
          queue.take.flatten.matchCause(Channel.failCauseNow, (r) =>
            r.match(Channel.endNow, (outElem) => Channel.writeNow(outElem).zipRight(consumer)),
          ),
        );
      return consumer.embedInput(input);
    }),
  );
}
