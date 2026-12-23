import type { Reloadable } from "./definition.js";

/**
 * @@ static fncts.io.ReloadableOps get
 */
export function get<Service>(
  /** @@ auto */ tag: Tag<Reloadable<Service>>,
): IO<Reloadable<Service>, unknown, Service> {
  return IO.serviceWithIO((service) => service.get, tag);
}

/**
 * @@ static fncts.io.ReloadableOps reload
 */
export function reload<Service>(
  /** @tsplua auto */ tag: Tag<Reloadable<Service>>,
): IO<Reloadable<Service>, unknown, void> {
  return IO.serviceWithIO((service) => service.reload, tag);
}

/**
 * @@ static fncts.io.ReloadableOps reloadFork
 */
export function reloadFork<Service>(
  /** @@ auto */ tag: Tag<Reloadable<Service>>,
): IO<Reloadable<Service>, never, void> {
  return IO.serviceWithIO((service) => service.reloadFork, tag);
}
