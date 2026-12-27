import type { AssertionAnnotation } from "./AssertionAnnotation.js";
import type { EqualsContext } from "@fncts/base/data/Equatable";

/**
 * This immutable map stores {@link AssertionAnnotation} keys and their typed values in order.
 * The map keeps keys in the order of the most recent annotation so the renderer tries the newest keys first.
 */
export class AssertionAnnotationMap implements Equatable {
  constructor(
    readonly map: HashMap<AssertionAnnotation<any>, any>,
    readonly order: ReadonlyArray<AssertionAnnotation<any>>,
  ) {}

  [Symbol.equals](that: unknown, context: EqualsContext): boolean {
    if (!(that instanceof AssertionAnnotationMap) || this.map.size !== that.map.size) {
      return false;
    }

    return this.order.toIterable.corresponds(
      that.order,
      (left, right) => context.comparator(left, right) && context.comparator(this.get(left), that.get(right)),
    );
  }

  /** This method returns the value for `key`, or `Nothing()` if `key` is absent. */
  get<V>(key: AssertionAnnotation<V>): Maybe<V> {
    return this.map.get(key);
  }

  /**
   * This method returns a new map with `key` set to `value` at the end of `order`.
   * If `key` is already in the map, this method merges the previous value and `value` with `key.combine`.
   */
  annotate<V>(key: AssertionAnnotation<V>, value: NoInfer<V>): AssertionAnnotationMap {
    const existing = this.map.get(key);
    const merged   = existing.match(
      () => value,
      (prev) => key.combine(prev, value),
    );
    const nextOrder = existing.isJust()
      ? [...this.order.filter((k) => !Equatable.strictEquals(k, key)), key]
      : [...this.order, key];
    return new AssertionAnnotationMap(this.map.set(key, merged), nextOrder);
  }

  /** This method returns a new map that applies every entry in `that` in the order of `that`. */
  combine(that: AssertionAnnotationMap): AssertionAnnotationMap {
    return that.order.foldLeft(this as AssertionAnnotationMap, (acc, key) =>
      that.get(key).match(
        () => acc,
        (value) => acc.annotate(key, value),
      ),
    );
  }

  /** This value is an empty {@link AssertionAnnotationMap}. */
  static empty: AssertionAnnotationMap = new AssertionAnnotationMap(HashMap.empty(), []);
}
