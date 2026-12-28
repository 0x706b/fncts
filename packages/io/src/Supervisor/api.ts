import { concrete, SupervisorTag, Zip } from "@fncts/io/Supervisor/definition";

/**
 * @@ fluent fncts.io.Supervisor zip
 */
export function zip<A, B>(fa: Supervisor<A>, fb: Supervisor<B>): Supervisor<readonly [A, B]> {
  return new Zip(fa, fb);
}

/**
 * @@ getter fncts.io.Supervisor toSet
 */
export function toSet(self: Supervisor<any>): HashSet<Supervisor<any>> {
  concrete(self);
  if (self === Supervisor.none) return HashSet.empty();
  else {
    switch (self._tag) {
      case SupervisorTag.Zip:
        return self.first.toSet.union(self.second.toSet);
      default:
        return HashSet.empty<Supervisor<any>>().add(self);
    }
  }
}

/**
 * @@ fluent fncts.io.Supervisor removeSupervisor
 */
export function removeSupervisor(self: Supervisor<any>, that: Supervisor<any>): Supervisor<any> {
  concrete(self);
  if (self === that) return Supervisor.none;
  else {
    switch (self._tag) {
      case SupervisorTag.Zip:
        return self.first.removeSupervisor(that).zip(self.second.removeSupervisor(that));
      default:
        return self;
    }
  }
}
