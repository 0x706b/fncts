import * as HashSetMod from "@fncts/base/collection/immutable/HashSet";
import { HashSetTypeId, isHashSet } from "@fncts/base/collection/immutable/HashSet";
import { HashEq } from "@fncts/base/typeclass";

suite("HashSet", () => {
  suite("from", () => {
    test("creates empty set from empty iterable", () => {
      const set = HashSet.from([]);
      return set.size.assert(strictEqualTo(0));
    });

    test("creates set from array", () => {
      const set = HashSet.from([1, 2, 3]);
      return (
        set.size.assert(strictEqualTo(3)) &&
        set.has(1).assert(isTrue) &&
        set.has(2).assert(isTrue) &&
        set.has(3).assert(isTrue)
      );
    });

    test("deduplicates elements", () => {
      const set = HashSet.from([1, 2, 2, 3, 3, 3]);
      return set.size.assert(strictEqualTo(3));
    });

    test("creates set from iterable", () => {
      const iterable = (function* () {
        yield 1;
        yield 2;
        yield 3;
      })();
      const set = HashSet.from(iterable);
      return set.size.assert(strictEqualTo(3));
    });
  });

  suite("add", () => {
    test("adds element to empty set", () => {
      const set = HashSet.empty<number>().add(1);
      return set.size.assert(strictEqualTo(1)) && set.has(1).assert(isTrue);
    });

    test("adds element to non-empty set", () => {
      const set = HashSet.make(1, 2).add(3);
      return set.size.assert(strictEqualTo(3)) && set.has(3).assert(isTrue);
    });

    test("does not add duplicate element", () => {
      const set = HashSet.make(1, 2).add(2);
      return set.size.assert(strictEqualTo(2));
    });

    test("returns new set (immutability)", () => {
      const original = HashSet.make(1, 2);
      const modified = original.add(3);
      return original.size.assert(strictEqualTo(2)) && modified.size.assert(strictEqualTo(3));
    });
  });

  suite("beginMutation", () => {
    test("returns editable set", () => {
      const set     = HashSet.make(1, 2, 3);
      const mutable = set.beginMutation;
      return mutable._editable.assert(isTrue);
    });

    test("increments edit counter", () => {
      const set     = HashSet.make(1, 2, 3);
      const mutable = set.beginMutation;
      return mutable._edit.assert(strictEqualTo(set._edit + 1));
    });

    test("preserves elements", () => {
      const set     = HashSet.make(1, 2, 3);
      const mutable = set.beginMutation;
      return mutable.size.assert(strictEqualTo(3));
    });
  });

  suite("endMutation", () => {
    test("returns immutable set", () => {
      const set       = HashSet.make(1, 2, 3).beginMutation;
      const immutable = set.endMutation;
      return immutable._editable.assert(isFalse);
    });

    test("preserves elements after mutation", () => {
      const mutable = HashSet.empty<number>().beginMutation;
      mutable.add(1);
      mutable.add(2);
      const immutable = mutable.endMutation;
      return (
        immutable.size.assert(strictEqualTo(2)) && immutable.has(1).assert(isTrue) && immutable.has(2).assert(isTrue)
      );
    });
  });

  suite("forEach", () => {
    test("visits all elements", () => {
      const visited: Array<number> = [];
      HashSet.make(1, 2, 3).forEach((v) => visited.push(v));
      return visited.sort().assert(deepEqualTo([1, 2, 3]));
    });

    test("works with empty set", () => {
      let called = false;
      HashSet.empty<number>().forEach(() => {
        called = true;
      });
      return called.assert(isFalse);
    });

    test("provides set as second argument", () => {
      const set = HashSet.make(1, 2);
      let receivedSet: HashSet<number> | undefined;
      set.forEach((_v, s) => {
        receivedSet = s;
      });
      return receivedSet!.size.assert(strictEqualTo(2));
    });
  });

  suite("has", () => {
    test("returns true for existing element", () => {
      return HashSet.make(1, 2, 3).has(2).assert(isTrue);
    });

    test("returns false for non-existing element", () => {
      return HashSet.make(1, 2, 3).has(4).assert(isFalse);
    });

    test("returns false for empty set", () => {
      return HashSet.empty<number>().has(1).assert(isFalse);
    });
  });

  suite("emptyWith", () => {
    test("creates empty set with custom config", () => {
      const config = HashEq.StructuralStrict;
      const set    = HashSet.emptyWith(config);
      return set.size.assert(strictEqualTo(0)) && set.config.assert(strictEqualTo(config));
    });
  });

  suite("empty", () => {
    test("creates empty set", () => {
      const set = HashSet.empty<number>();
      return set.size.assert(strictEqualTo(0));
    });

    test("uses structural strict hash eq by default", () => {
      const set = HashSet.empty<number>();
      return set.config.assert(strictEqualTo(HashEq.StructuralStrict));
    });
  });

  suite("make", () => {
    test("creates empty set with no arguments", () => {
      const set = HashSet.make();
      return set.size.assert(strictEqualTo(0));
    });

    test("creates set with single element", () => {
      const set = HashSet.make(1);
      return set.size.assert(strictEqualTo(1)) && set.has(1).assert(isTrue);
    });

    test("creates set with multiple elements", () => {
      const set = HashSet.make(1, 2, 3, 4, 5);
      return (
        set.size.assert(strictEqualTo(5)) &&
        set.has(1).assert(isTrue) &&
        set.has(2).assert(isTrue) &&
        set.has(3).assert(isTrue) &&
        set.has(4).assert(isTrue) &&
        set.has(5).assert(isTrue)
      );
    });

    test("deduplicates elements", () => {
      const set = HashSet.make(1, 2, 2, 3, 3, 3);
      return set.size.assert(strictEqualTo(3));
    });
  });

  suite("mutate", () => {
    test("allows multiple operations", () => {
      const set = HashSet.empty<number>().mutate((s) => {
        s.add(1);
        s.add(2);
        s.add(3);
      });
      return set.size.assert(strictEqualTo(3));
    });

    test("returns immutable set", () => {
      const set = HashSet.empty<number>().mutate((s) => {
        s.add(1);
      });
      return set._editable.assert(isFalse);
    });

    test("original set is unchanged", () => {
      const original = HashSet.make(1, 2);
      const modified = original.mutate((s) => {
        s.add(3);
        s.remove(1);
      });
      return (
        original.size.assert(strictEqualTo(2)) &&
        original.has(1).assert(isTrue) &&
        modified.size.assert(strictEqualTo(2)) &&
        modified.has(1).assert(isFalse) &&
        modified.has(3).assert(isTrue)
      );
    });
  });

  suite("remove", () => {
    test("removes existing element", () => {
      const set = HashSet.make(1, 2, 3).remove(2);
      return set.size.assert(strictEqualTo(2)) && set.has(2).assert(isFalse);
    });

    test("does nothing for non-existing element", () => {
      const set = HashSet.make(1, 2, 3).remove(4);
      return set.size.assert(strictEqualTo(3));
    });

    test("returns empty set when removing last element", () => {
      const set = HashSet.make(1).remove(1);
      return set.size.assert(strictEqualTo(0));
    });

    test("returns new set (immutability)", () => {
      const original = HashSet.make(1, 2, 3);
      const modified = original.remove(2);
      return original.has(2).assert(isTrue) && modified.has(2).assert(isFalse);
    });
  });

  suite("removeMany", () => {
    test("removes multiple elements", () => {
      const set = HashSet.make(1, 2, 3, 4, 5).removeMany([2, 4]);
      return (
        set.size.assert(strictEqualTo(3)) &&
        set.has(1).assert(isTrue) &&
        set.has(2).assert(isFalse) &&
        set.has(3).assert(isTrue) &&
        set.has(4).assert(isFalse) &&
        set.has(5).assert(isTrue)
      );
    });

    test("handles non-existing elements", () => {
      const set = HashSet.make(1, 2, 3).removeMany([4, 5]);
      return set.size.assert(strictEqualTo(3));
    });

    test("handles empty iterable", () => {
      const set = HashSet.make(1, 2, 3).removeMany([]);
      return set.size.assert(strictEqualTo(3));
    });
  });

  suite("size", () => {
    test("returns 0 for empty set", () => {
      return HashSet.empty<number>().size.assert(strictEqualTo(0));
    });

    test("returns correct size", () => {
      return HashSet.make(1, 2, 3, 4, 5).size.assert(strictEqualTo(5));
    });
  });

  suite("toggle", () => {
    test("adds element when not present", () => {
      const set = HashSet.make(1, 2).toggle(3);
      return set.size.assert(strictEqualTo(3)) && set.has(3).assert(isTrue);
    });

    test("removes element when present", () => {
      const set = HashSet.make(1, 2, 3).toggle(2);
      return set.size.assert(strictEqualTo(2)) && set.has(2).assert(isFalse);
    });

    test("toggling twice returns original set", () => {
      const original = HashSet.make(1, 2);
      const toggled  = original.toggle(2).toggle(2);
      return toggled.size.assert(strictEqualTo(2)) && toggled.has(2).assert(isTrue);
    });
  });

  suite("mapWith", () => {
    test("transforms elements with custom config", () => {
      const config = HashEq.StructuralStrict as HashEq<string>;
      const set    = HashSet.mapWith(config)((n: number) => n.toString())(HashSet.make(1, 2, 3));
      return (
        set.size.assert(strictEqualTo(3)) &&
        set.has("1").assert(isTrue) &&
        set.has("2").assert(isTrue) &&
        set.has("3").assert(isTrue)
      );
    });

    test("deduplicates after transformation", () => {
      const set = HashSet.mapWith(HashEq.StructuralStrict)((n: number) => n % 2)(HashSet.make(1, 2, 3, 4));
      return set.size.assert(strictEqualTo(2));
    });
  });

  suite("map", () => {
    test("transforms elements", () => {
      const set = HashSet.make(1, 2, 3).map((n) => n * 2);
      return (
        set.size.assert(strictEqualTo(3)) &&
        set.has(2).assert(isTrue) &&
        set.has(4).assert(isTrue) &&
        set.has(6).assert(isTrue)
      );
    });

    test("works with empty set", () => {
      const set = HashSet.empty<number>().map((n) => n * 2);
      return set.size.assert(strictEqualTo(0));
    });

    test("deduplicates after transformation", () => {
      const set = HashSet.make(1, 2, 3, 4).map((n) => n % 2);
      return set.size.assert(strictEqualTo(2));
    });
  });

  suite("flatMapWith", () => {
    test("transforms and flattens with custom config", () => {
      const config = HashEq.StructuralStrict;
      const set    = HashSet.flatMapWith(config)((n: number) => [n, n * 10])(HashSet.make(1, 2, 3));
      return (
        set.has(1).assert(isTrue) &&
        set.has(2).assert(isTrue) &&
        set.has(3).assert(isTrue) &&
        set.has(10).assert(isTrue) &&
        set.has(20).assert(isTrue) &&
        set.has(30).assert(isTrue)
      );
    });
  });

  suite("flatMap", () => {
    test("transforms and flattens", () => {
      const set = HashSet.make(1, 2, 3).flatMap((n) => [n, n * 10]);
      return (
        set.size.assert(strictEqualTo(6)) &&
        set.has(1).assert(isTrue) &&
        set.has(2).assert(isTrue) &&
        set.has(3).assert(isTrue) &&
        set.has(10).assert(isTrue) &&
        set.has(20).assert(isTrue) &&
        set.has(30).assert(isTrue)
      );
    });

    test("handles empty result", () => {
      const set = HashSet.make(1, 2, 3).flatMap(() => []);
      return set.size.assert(strictEqualTo(0));
    });

    test("deduplicates flattened results", () => {
      const set = HashSet.make(1, 2).flatMap((n) => [n, n]);
      return set.size.assert(strictEqualTo(2));
    });
  });

  suite("getEq", () => {
    test("same instance is equal", () => {
      const set = HashSet.make(1, 2, 3);
      const eq  = HashSet.getEq<number>();
      return eq.equals(set, set).assert(isTrue);
    });

    test("equal sets with same elements", () => {
      const set1 = HashSet.make(1, 2, 3);
      const set2 = HashSet.make(3, 2, 1);
      const eq   = HashSet.getEq<number>();
      return eq.equals(set1, set2).assert(isTrue);
    });

    test("different sizes are not equal", () => {
      const set1 = HashSet.make(1, 2);
      const set2 = HashSet.make(1, 2, 3);
      const eq   = HashSet.getEq<number>();
      return eq.equals(set1, set2).assert(isFalse);
    });

    test("different elements are not equal", () => {
      const set1 = HashSet.make(1, 2, 3);
      const set2 = HashSet.make(1, 2, 4);
      const eq   = HashSet.getEq<number>();
      return eq.equals(set1, set2).assert(isFalse);
    });

    test("empty sets are equal", () => {
      const set1 = HashSet.empty<number>();
      const set2 = HashSet.empty<number>();
      const eq   = HashSet.getEq<number>();
      return eq.equals(set1, set2).assert(isTrue);
    });
  });

  suite("filter", () => {
    test("filters elements", () => {
      const set = HashSet.make(1, 2, 3, 4, 5).filter((n) => n % 2 === 0);
      return set.size.assert(strictEqualTo(2)) && set.has(2).assert(isTrue) && set.has(4).assert(isTrue);
    });

    test("returns empty set when no elements match", () => {
      const set = HashSet.make(1, 3, 5).filter((n) => n % 2 === 0);
      return set.size.assert(strictEqualTo(0));
    });

    test("returns all elements when all match", () => {
      const set = HashSet.make(1, 2, 3).filter(() => true);
      return set.size.assert(strictEqualTo(3));
    });

    test("works with empty set", () => {
      const set = HashSet.empty<number>().filter(() => true);
      return set.size.assert(strictEqualTo(0));
    });
  });

  suite("filterMapWith", () => {
    test("filters and maps with custom config", () => {
      const config = HashEq.StructuralStrict;
      const set    = HashSet.filterMapWith(config)((n: number) => (n % 2 === 0 ? Just(n.toString()) : Nothing()))(
        HashSet.make(1, 2, 3, 4),
      );
      return set.size.assert(strictEqualTo(2)) && set.has("2").assert(isTrue) && set.has("4").assert(isTrue);
    });
  });

  suite("filterMap", () => {
    test("filters and maps", () => {
      const set = HashSet.make(1, 2, 3, 4).filterMap((n) => (n % 2 === 0 ? Just(n * 2) : Nothing()));
      return set.size.assert(strictEqualTo(2)) && set.has(4).assert(isTrue) && set.has(8).assert(isTrue);
    });

    test("returns empty set when all filtered", () => {
      const set = HashSet.make(1, 2, 3).filterMap(() => Nothing());
      return set.size.assert(strictEqualTo(0));
    });

    test("works with empty set", () => {
      const set = HashSet.empty<number>().filterMap(() => Just(1));
      return set.size.assert(strictEqualTo(0));
    });
  });

  suite("partition", () => {
    test("partitions elements by predicate", () => {
      const [left, right] = HashSet.make(1, 2, 3, 4, 5).partition((n) => n % 2 === 0);
      return (
        left.size.assert(strictEqualTo(3)) &&
        right.size.assert(strictEqualTo(2)) &&
        left.has(1).assert(isTrue) &&
        left.has(3).assert(isTrue) &&
        left.has(5).assert(isTrue) &&
        right.has(2).assert(isTrue) &&
        right.has(4).assert(isTrue)
      );
    });

    test("handles all matching", () => {
      const [left, right] = HashSet.make(2, 4, 6).partition((n) => n % 2 === 0);
      return left.size.assert(strictEqualTo(0)) && right.size.assert(strictEqualTo(3));
    });

    test("handles none matching", () => {
      const [left, right] = HashSet.make(1, 3, 5).partition((n) => n % 2 === 0);
      return left.size.assert(strictEqualTo(3)) && right.size.assert(strictEqualTo(0));
    });

    test("works with empty set", () => {
      const [left, right] = HashSet.empty<number>().partition(() => true);
      return left.size.assert(strictEqualTo(0)) && right.size.assert(strictEqualTo(0));
    });
  });

  suite("partitionMapWith", () => {
    test("partitions and maps with custom configs", () => {
      const bConfig       = HashEq.StructuralStrict;
      const cConfig       = HashEq.StructuralStrict;
      const [left, right] = HashSet.partitionMapWith(
        bConfig,
        cConfig,
      )((n: number) => (n % 2 === 0 ? Either.right(n.toString()) : Either.left(n)))(HashSet.make(1, 2, 3, 4));
      return (
        left.size.assert(strictEqualTo(2)) &&
        right.size.assert(strictEqualTo(2)) &&
        left.has(1).assert(isTrue) &&
        left.has(3).assert(isTrue) &&
        right.has("2").assert(isTrue) &&
        right.has("4").assert(isTrue)
      );
    });
  });

  suite("partitionMap", () => {
    test("partitions and maps", () => {
      const [left, right] = HashSet.make(1, 2, 3, 4).partitionMap((n) =>
        n % 2 === 0 ? Either.right(n.toString()) : Either.left(n),
      );
      return (
        left.size.assert(strictEqualTo(2)) &&
        right.size.assert(strictEqualTo(2)) &&
        left.has(1).assert(isTrue) &&
        left.has(3).assert(isTrue) &&
        right.has("2").assert(isTrue) &&
        right.has("4").assert(isTrue)
      );
    });

    test("handles all going left", () => {
      const [left, right] = HashSet.make(1, 2, 3).partitionMap((n) => Either.left(n));
      return left.size.assert(strictEqualTo(3)) && right.size.assert(strictEqualTo(0));
    });

    test("handles all going right", () => {
      const [left, right] = HashSet.make(1, 2, 3).partitionMap((n) => Either.right(n));
      return left.size.assert(strictEqualTo(0)) && right.size.assert(strictEqualTo(3));
    });

    test("works with empty set", () => {
      const [left, right] = HashSet.empty<number>().partitionMap((n) => Either.left(n));
      return left.size.assert(strictEqualTo(0)) && right.size.assert(strictEqualTo(0));
    });
  });

  suite("foldLeft", () => {
    test("folds over elements", () => {
      const result = HashSet.make(1, 2, 3).foldLeft(0, (acc, n) => acc + n);
      return result.assert(strictEqualTo(6));
    });

    test("works with empty set", () => {
      const result = HashSet.empty<number>().foldLeft(42, (acc, n) => acc + n);
      return result.assert(strictEqualTo(42));
    });

    test("folds with string accumulator", () => {
      const result = HashSet.make("a", "b", "c").foldLeft("", (acc, s) => acc + s);
      const chars  = result.split("").sort().join("");
      return chars.assert(strictEqualTo("abc"));
    });

    test("folds with transformation", () => {
      const result = HashSet.make(1, 2, 3).foldLeft(1, (acc, n) => acc * n);
      return result.assert(strictEqualTo(6));
    });
  });

  suite("join", () => {
    test("joins strings with separator", () => {
      const set    = HashSet.make("a", "b", "c");
      const result = set.join(", ");
      const parts  = result.split(", ").sort();
      return parts.assert(deepEqualTo(["a", "b", "c"]));
    });

    test("returns empty string for empty set", () => {
      return HashSet.empty<string>().join(", ").assert(strictEqualTo(""));
    });

    test("returns single element without separator", () => {
      return HashSet.make("hello").join(", ").assert(strictEqualTo("hello"));
    });

    test("joins with empty separator", () => {
      const set    = HashSet.make("a", "b");
      const result = set.join("");
      return result.assert(strictEqualTo("ab")) || result.assert(strictEqualTo("ba"));
    });
  });

  suite("difference", () => {
    test("removes elements present in other iterable", () => {
      const set = HashSet.make(1, 2, 3, 4, 5).difference([2, 4, 6]);
      return (
        set.size.assert(strictEqualTo(3)) &&
        set.has(1).assert(isTrue) &&
        set.has(2).assert(isFalse) &&
        set.has(3).assert(isTrue) &&
        set.has(4).assert(isFalse) &&
        set.has(5).assert(isTrue)
      );
    });

    test("handles non-existing elements in other", () => {
      const set = HashSet.make(1, 2, 3).difference([4, 5, 6]);
      return set.size.assert(strictEqualTo(3));
    });

    test("returns empty set when all elements removed", () => {
      const set = HashSet.make(1, 2, 3).difference([1, 2, 3]);
      return set.size.assert(strictEqualTo(0));
    });

    test("works with empty other", () => {
      const set = HashSet.make(1, 2, 3).difference([]);
      return set.size.assert(strictEqualTo(3));
    });
  });

  suite("every", () => {
    test("returns true when all elements match", () => {
      return HashSet.make(2, 4, 6)
        .every((n) => n % 2 === 0)
        .assert(isTrue);
    });

    test("returns false when some elements don't match", () => {
      return HashSet.make(1, 2, 3)
        .every((n) => n % 2 === 0)
        .assert(isFalse);
    });

    test("returns true for empty set", () => {
      return HashSet.empty<number>()
        .every(() => false)
        .assert(isTrue);
    });
  });

  suite("intersection", () => {
    test("returns common elements", () => {
      const set = HashSet.make(1, 2, 3, 4).intersection([2, 3, 5]);
      return set.size.assert(strictEqualTo(2)) && set.has(2).assert(isTrue) && set.has(3).assert(isTrue);
    });

    test("returns empty set when no common elements", () => {
      const set = HashSet.make(1, 2, 3).intersection([4, 5, 6]);
      return set.size.assert(strictEqualTo(0));
    });

    test("returns all elements when all common", () => {
      const set = HashSet.make(1, 2, 3).intersection([1, 2, 3, 4, 5]);
      return set.size.assert(strictEqualTo(3));
    });

    test("works with empty set", () => {
      const set = HashSet.empty<number>().intersection([1, 2, 3]);
      return set.size.assert(strictEqualTo(0));
    });
  });

  suite("isSubset", () => {
    test("returns true when all elements are in other set", () => {
      const subset   = HashSet.make(1, 2);
      const superset = HashSet.make(1, 2, 3, 4);
      return subset.isSubset(superset).assert(isTrue);
    });

    test("returns false when some elements are not in other set", () => {
      const subset   = HashSet.make(1, 2, 5);
      const superset = HashSet.make(1, 2, 3, 4);
      return subset.isSubset(superset).assert(isFalse);
    });

    test("returns true for identical sets", () => {
      const set1 = HashSet.make(1, 2, 3);
      const set2 = HashSet.make(1, 2, 3);
      return set1.isSubset(set2).assert(isTrue);
    });

    test("returns true for empty set", () => {
      return HashSet.empty<number>()
        .isSubset(HashSet.make(1, 2, 3))
        .assert(isTrue);
    });
  });

  suite("some", () => {
    test("returns true when at least one element matches", () => {
      return HashSet.make(1, 2, 3, 4)
        .some((n) => n % 2 === 0)
        .assert(isTrue);
    });

    test("returns false when no elements match", () => {
      return HashSet.make(1, 3, 5)
        .some((n) => n % 2 === 0)
        .assert(isFalse);
    });

    test("returns false for empty set", () => {
      return HashSet.empty<number>()
        .some(() => true)
        .assert(isFalse);
    });
  });

  suite("union", () => {
    test("combines elements from both sets", () => {
      const set = HashSet.make(1, 2, 3).union([3, 4, 5]);
      return (
        set.size.assert(strictEqualTo(5)) &&
        set.has(1).assert(isTrue) &&
        set.has(2).assert(isTrue) &&
        set.has(3).assert(isTrue) &&
        set.has(4).assert(isTrue) &&
        set.has(5).assert(isTrue)
      );
    });

    test("handles overlapping elements", () => {
      const set = HashSet.make(1, 2, 3).union([1, 2, 3]);
      return set.size.assert(strictEqualTo(3));
    });

    test("handles empty other", () => {
      const set = HashSet.make(1, 2, 3).union([]);
      return set.size.assert(strictEqualTo(3));
    });

    test("handles empty self", () => {
      const set = HashSet.empty<number>().union([1, 2, 3]);
      return set.size.assert(strictEqualTo(3));
    });
  });

  suite("toArray", () => {
    test("returns sorted array", () => {
      const set = HashSet.make(3, 1, 2);
      const arr = set.toArray(Number.Ord);
      return arr.assert(deepEqualTo([1, 2, 3]));
    });

    test("returns empty array for empty set", () => {
      const arr = HashSet.empty<number>().toArray(Number.Ord);
      return arr.assert(deepEqualTo([] as Array<number>));
    });

    test("returns sorted string array", () => {
      const set = HashSet.make("c", "a", "b");
      const arr = set.toArray(String.Ord);
      return arr.assert(deepEqualTo(["a", "b", "c"]));
    });
  });

  suite("trie structure and compatibility regressions", () => {
    interface TaggedItem {
      readonly id: number;
      readonly tag: string;
    }

    function taggedItem(id: number, tag = `${id}`): TaggedItem {
      return { id, tag };
    }

    function customHashEq(hashFn: (x: TaggedItem) => number): HashEq<TaggedItem> {
      return {
        hash: hashFn,
        equals: (x, y) => x.id === y.id,
      };
    }

    const zeroHash     = customHashEq(() => 0);
    const identityHash = customHashEq((x) => x.id);

    function findItem(set: HashSet<TaggedItem>, id: number): TaggedItem | undefined {
      for (const item of set) {
        if (item.id === id) return item;
      }
      return undefined;
    }

    function makeTwoEntryCollision(editable: boolean): [HashSet<TaggedItem>, TaggedItem, TaggedItem] {
      const a = taggedItem(1, "a");
      const b = taggedItem(2, "b");
      if (editable) {
        const set = HashSet.emptyWith<TaggedItem>(zeroHash).beginMutation;
        set.add(a);
        set.add(b);
        return [set, a, b];
      }
      const set = HashSet.emptyWith<TaggedItem>(zeroHash).add(a).add(b);
      return [set, a, b];
    }

    suite("collisions and shared hash fragments (R2.3, R4)", () => {
      test("adds a third colliding item and merges different-hash items beneath a collision", () => {
        const cfg = customHashEq((x) => (x.id === 3 ? 2 : 1));
        const a   = taggedItem(1, "a");
        const b   = taggedItem(2, "b");
        const c   = taggedItem(3, "c");
        const d   = taggedItem(4, "d");

        const coll   = HashSet.emptyWith<TaggedItem>(cfg).add(a).add(b);
        const withD  = coll.add(d);
        const withC  = withD.add(c);
        const remOne = withC.remove(a);

        return (
          coll.size.assert(strictEqualTo(2)) &&
          withD.size.assert(strictEqualTo(3)) &&
          withD.has(a).assert(isTrue) &&
          withD.has(b).assert(isTrue) &&
          withD.has(d).assert(isTrue) &&
          withC.size.assert(strictEqualTo(4)) &&
          withC.has(c).assert(isTrue) &&
          remOne.size.assert(strictEqualTo(3)) &&
          remOne.has(a).assert(isFalse) &&
          remOne.has(b).assert(isTrue) &&
          remOne.has(c).assert(isTrue) &&
          remOne.has(d).assert(isTrue)
        );
      });

      test("retains and retrieves elements sharing lower 5-bit fragments across levels", () => {
        const a   = taggedItem(0b00001, "l1");
        const b   = taggedItem(0b00001 | (1 << 5), "l2");
        const c   = taggedItem(0b00001 | (1 << 10), "l3");
        const d   = taggedItem(0b00001 | (1 << 15), "l4");
        const set = HashSet.emptyWith<TaggedItem>(identityHash).add(a).add(b).add(c).add(d);
        const rem = set.remove(b);

        return (
          set.size.assert(strictEqualTo(4)) &&
          set.has(a).assert(isTrue) &&
          set.has(b).assert(isTrue) &&
          set.has(c).assert(isTrue) &&
          set.has(d).assert(isTrue) &&
          rem.size.assert(strictEqualTo(3)) &&
          rem.has(a).assert(isTrue) &&
          rem.has(b).assert(isFalse) &&
          rem.has(c).assert(isTrue) &&
          rem.has(d).assert(isTrue)
        );
      });
    });

    suite("dense-slot occupancy and packing (R4.3, R4.4, R4.5, R4.6)", () => {
      test("persistent expansion, unassigned slot ops, packing, and collapse", () => {
        let set = HashSet.emptyWith<TaggedItem>(identityHash);
        for (let i = 0; i < 17; i++) {
          set = set.add(taggedItem(i));
        }

        const expandedTag  = set._root._tag;
        const expandedSize = set._root._tag === "ArrayNode" ? set._root.size : -1;

        const afterMissing     = set.remove(taggedItem(20));
        const afterMissingSize = afterMissing._root._tag === "ArrayNode" ? afterMissing._root.size : -1;

        const afterSlot20     = set.add(taggedItem(20));
        const afterSlot20Size = afterSlot20._root._tag === "ArrayNode" ? afterSlot20._root.size : -1;

        let packed = set;
        for (let i = 16; i >= 8; i--) {
          packed = packed.remove(taggedItem(i));
        }

        const packedTag                = packed._root._tag;
        const packedChildrenLen        = packed._root._tag === "IndexedNode" ? packed._root.children.length : -1;
        const packedIds                = Array.from(packed, (x) => x.id).sort((a, b) => a - b);
        const foldedIds: Array<number> = [];
        packed.foldLeft(undefined as void, (_, x) => {
          foldedIds.push(x.id);
        });
        foldedIds.sort((a, b) => a - b);

        let allHasOk = true;
        for (let i = 0; i < 8; i++) {
          if (!packed.has(taggedItem(i))) allHasOk = false;
        }

        let single = packed;
        for (let i = 7; i >= 1; i--) {
          single = single.remove(taggedItem(i));
        }
        const singleTag = single._root._tag;
        const emptied   = single.remove(taggedItem(0));

        return (
          expandedTag.assert(strictEqualTo("ArrayNode")) &&
          expandedSize.assert(strictEqualTo(17)) &&
          afterMissingSize.assert(strictEqualTo(17)) &&
          afterMissing.size.assert(strictEqualTo(17)) &&
          afterSlot20Size.assert(strictEqualTo(18)) &&
          afterSlot20.size.assert(strictEqualTo(18)) &&
          afterSlot20.has(taggedItem(20)).assert(isTrue) &&
          packedTag.assert(strictEqualTo("IndexedNode")) &&
          packedChildrenLen.assert(strictEqualTo(8)) &&
          packed.size.assert(strictEqualTo(8)) &&
          allHasOk.assert(isTrue) &&
          packedIds.assert(deepEqualTo([0, 1, 2, 3, 4, 5, 6, 7])) &&
          foldedIds.assert(deepEqualTo(packedIds)) &&
          singleTag.assert(strictEqualTo("LeafNode")) &&
          emptied._root._tag.assert(strictEqualTo("EmptyNode")) &&
          emptied.size.assert(strictEqualTo(0))
        );
      });

      test("transient expansion, unassigned slot ops, packing, and collapse", () => {
        const set = HashSet.emptyWith<TaggedItem>(identityHash).beginMutation;
        for (let i = 0; i < 17; i++) {
          set.add(taggedItem(i));
        }

        const expandedTag  = set._root._tag;
        const expandedSize = set._root._tag === "ArrayNode" ? set._root.size : -1;

        set.remove(taggedItem(20));
        const afterMissingSize = set._root._tag === "ArrayNode" ? set._root.size : -1;

        set.add(taggedItem(20));
        const afterSlot20Size = set._root._tag === "ArrayNode" ? set._root.size : -1;

        for (let i = 16; i >= 8; i--) {
          set.remove(taggedItem(i));
        }
        set.remove(taggedItem(20));

        const packedTag         = set._root._tag;
        const packedChildrenLen = set._root._tag === "IndexedNode" ? set._root.children.length : -1;
        const packedSize        = set.size;

        for (let i = 7; i >= 1; i--) {
          set.remove(taggedItem(i));
        }
        const singleTag = set._root._tag;
        set.remove(taggedItem(0));
        const done = set.endMutation;

        return (
          expandedTag.assert(strictEqualTo("ArrayNode")) &&
          expandedSize.assert(strictEqualTo(17)) &&
          afterMissingSize.assert(strictEqualTo(17)) &&
          afterSlot20Size.assert(strictEqualTo(18)) &&
          packedTag.assert(strictEqualTo("IndexedNode")) &&
          packedChildrenLen.assert(strictEqualTo(8)) &&
          packedSize.assert(strictEqualTo(8)) &&
          singleTag.assert(strictEqualTo("LeafNode")) &&
          done._root._tag.assert(strictEqualTo("EmptyNode")) &&
          done.size.assert(strictEqualTo(0))
        );
      });
    });

    suite("transient collision collapse (R4.7)", () => {
      test("collapses owned 2-entry collision to surviving leaf and handles transient last removal", () => {
        const [set, a, b] = makeTwoEntryCollision(true);
        set.remove(a);
        const afterFirstTag = set._root._tag;
        const afterFirstHas = set.has(b);

        set.remove(b);
        const done = set.endMutation;

        return (
          afterFirstTag.assert(strictEqualTo("LeafNode")) &&
          afterFirstHas.assert(isTrue) &&
          done._root._tag.assert(strictEqualTo("EmptyNode")) &&
          done.size.assert(strictEqualTo(0)) &&
          done.has(b).assert(isFalse) &&
          Array.from(done).length.assert(strictEqualTo(0))
        );
      });

      test("collapses owned 2-entry collision to surviving leaf and handles persistent last removal", () => {
        const [set, a, b] = makeTwoEntryCollision(true);
        set.remove(a);
        const mid           = set.endMutation;
        const afterFirstTag = mid._root._tag;
        const done          = mid.remove(b);

        return (
          afterFirstTag.assert(strictEqualTo("LeafNode")) &&
          done._root._tag.assert(strictEqualTo("EmptyNode")) &&
          done.size.assert(strictEqualTo(0)) &&
          done.has(b).assert(isFalse) &&
          Array.from(done).length.assert(strictEqualTo(0))
        );
      });

      test("collapses nested collision in transient batch and handles subsequent persistent removal", () => {
        const cfg = customHashEq((x) => (x.id === 3 ? 1 : 0));
        const a   = taggedItem(1, "a");
        const b   = taggedItem(2, "b");
        const c   = taggedItem(3, "c");

        const set = HashSet.emptyWith<TaggedItem>(cfg).beginMutation;
        set.add(a);
        set.add(b);
        set.add(c);

        set.remove(a);
        const mid          = set.endMutation;
        const slotAfterMid = mid._root._tag === "IndexedNode" ? mid._root.children[0]?._tag : "not-indexed";
        const afterRemB    = mid.remove(b);
        const afterRemC    = afterRemB.remove(c);

        return (
          slotAfterMid!.assert(strictEqualTo("LeafNode")) &&
          afterRemB.size.assert(strictEqualTo(1)) &&
          afterRemB.has(b).assert(isFalse) &&
          afterRemB.has(c).assert(isTrue) &&
          afterRemC._root._tag.assert(strictEqualTo("EmptyNode")) &&
          afterRemC.size.assert(strictEqualTo(0)) &&
          Array.from(afterRemC).length.assert(strictEqualTo(0))
        );
      });
    });

    suite("unified leaf update rules and identity (R2.8, R2.9, R3)", () => {
      test("same reference add retains existing leaf and immutable set identity (standalone)", () => {
        const a    = taggedItem(1, "a");
        const base = HashSet.emptyWith<TaggedItem>(zeroHash).add(a);
        const root = base._root;
        const next = base.add(a);

        return (next === base).assert(isTrue) && (next._root === root).assert(isTrue);
      });

      test("same reference add retains existing leaf and immutable set identity (collision)", () => {
        const [base, a] = makeTwoEntryCollision(false);
        const root      = base._root;
        const leaf      = base._root._tag === "CollisionNode" ? base._root.children[1] : undefined;
        const next      = base.add(a);
        const nextLeaf  = next._root._tag === "CollisionNode" ? next._root.children[1] : undefined;

        return (
          (next === base).assert(isTrue) && (next._root === root).assert(isTrue) && (nextLeaf === leaf).assert(isTrue)
        );
      });

      test("equal-but-distinct add replaces stored element (owned mutates in place, unowned copies)", () => {
        const a1 = taggedItem(1, "a1");
        const a2 = taggedItem(1, "a2");

        const sOwned = HashSet.emptyWith<TaggedItem>(zeroHash).beginMutation;
        sOwned.add(a1);
        const sLeafBefore = sOwned._root;
        sOwned.add(a2);
        const sLeafAfter = sOwned._root;
        const sDone      = sOwned.endMutation;

        const [cOwned]    = makeTwoEntryCollision(true);
        const cLeafBefore = cOwned._root._tag === "CollisionNode" ? cOwned._root.children[1] : undefined;
        cOwned.add(a2);
        const cLeafAfter = cOwned._root._tag === "CollisionNode" ? cOwned._root.children[1] : undefined;
        const cDone      = cOwned.endMutation;

        const [cBase] = makeTwoEntryCollision(false);
        const cNext   = cBase.add(a2);

        return (
          (sLeafAfter === sLeafBefore).assert(isTrue) &&
          (findItem(sDone, 1) === a2).assert(isTrue) &&
          (cLeafAfter === cLeafBefore).assert(isTrue) &&
          (findItem(cDone, 1) === a2).assert(isTrue) &&
          findItem(cBase, 1)!.tag.assert(strictEqualTo("a")) &&
          (findItem(cNext, 1) === a2).assert(isTrue)
        );
      });

      test("shared collision leaves are not mutated through an owned collision parent", () => {
        const [base, a, b] = makeTwoEntryCollision(false);
        const c            = taggedItem(3, "c");
        const aNew         = taggedItem(1, "a-new");

        const transient = base.beginMutation;
        transient.add(c);
        transient.add(aNew);
        const done = transient.endMutation;

        return (
          base.size.assert(strictEqualTo(2)) &&
          (findItem(base, 1) === a).assert(isTrue) &&
          (findItem(base, 2) === b).assert(isTrue) &&
          done.size.assert(strictEqualTo(3)) &&
          (findItem(done, 1) === aNew).assert(isTrue) &&
          (findItem(done, 3) === c).assert(isTrue)
        );
      });
    });

    suite("undefined elements, compact storage, and iteration order (R1.3, R2.4, R2.5)", () => {
      test("stores and removes undefined elements distinctly from empty", () => {
        const cfg: HashEq<string | undefined> = {
          hash: () => 0,
          equals: (x, y) => x === y,
        };
        const single = HashSet.emptyWith<string | undefined>(cfg).add(undefined);
        const coll   = single.add("x");
        const rem    = coll.remove(undefined);

        return (
          single.size.assert(strictEqualTo(1)) &&
          single.has(undefined).assert(isTrue) &&
          Array.from(single).assert(deepEqualTo([undefined])) &&
          coll.size.assert(strictEqualTo(2)) &&
          coll.has(undefined).assert(isTrue) &&
          coll.has("x").assert(isTrue) &&
          rem.size.assert(strictEqualTo(1)) &&
          rem.has(undefined).assert(isFalse) &&
          rem.has("x").assert(isTrue)
        );
      });

      test("retains compact element-only leaf storage", () => {
        const item = taggedItem(1, "only");
        const set  = HashSet.emptyWith<TaggedItem>(zeroHash).add(item);
        const root = set._root;

        return (
          root._tag.assert(strictEqualTo("LeafNode")) &&
          (root._tag === "LeafNode" && root.value === item).assert(isTrue) &&
          ("key" in root).assert(isFalse)
        );
      });

      test("preserves deterministic iteration order and fold agreement", () => {
        const cfg = customHashEq((x) => {
          if (x.id === 10 || x.id === 11) return 1;
          return x.id;
        });
        const set = HashSet.emptyWith<TaggedItem>(cfg)
          .add(taggedItem(2, "2"))
          .add(taggedItem(10, "10"))
          .add(taggedItem(11, "11"))
          .add(taggedItem(0, "0"));

        const iterOrder                = Array.from(set, (x) => x.id);
        const foldOrder: Array<number> = [];
        set.foldLeft(undefined as void, (_, x) => {
          foldOrder.push(x.id);
        });

        return (
          iterOrder.assert(deepEqualTo([0, 11, 10, 2])) &&
          foldOrder.assert(deepEqualTo([0, 2, 11, 10])) &&
          [...foldOrder].sort((a, b) => a - b).assert(deepEqualTo([...iterOrder].sort((a, b) => a - b))) &&
          set.size.assert(strictEqualTo(4))
        );
      });
    });

    suite("barrel exports (R2.12)", () => {
      test("HashSet barrel does not export trie nodes or leaf adapters", () => {
        const forbidden = [
          "LeafNode",
          "CollisionNode",
          "IndexedNode",
          "ArrayNode",
          "EmptyNode",
          "_EmptyNode",
          "canEditNode",
          "isEmptyNode",
          "isLeaf",
          "mapLeafOps",
          "setLeafOps",
          "modifyNode",
        ];
        const leaked = forbidden.filter((name) => name in HashSetMod);
        return leaked.assert(deepEqualTo([] as Array<string>));
      });
    });
  });

  suite("isHashSet", () => {
    test("accepts genuine HashSet and rejects spread, own, shadowed, wrong, and primitives", () => {
      const set      = HashSet.from([1, 2]);
      const shadowed = HashSet.from([1, 2]);
      Object.defineProperty(shadowed, HashSetTypeId, { value: HashSetTypeId, configurable: true });
      const wrongInherited = Object.create({ [HashSetTypeId]: Symbol.for("wrong") });

      return (
        isHashSet(HashSet.empty()).assert(isTrue) &&
        isHashSet(set).assert(isTrue) &&
        isHashSet({ ...set }).assert(isFalse) &&
        isHashSet({ [HashSetTypeId]: HashSetTypeId }).assert(isFalse) &&
        isHashSet(shadowed).assert(isFalse) &&
        isHashSet(Object.create({ [HashSetTypeId]: HashSetTypeId })).assert(isTrue) &&
        isHashSet(wrongInherited).assert(isFalse) &&
        isHashSet({}).assert(isFalse) &&
        isHashSet(null).assert(isFalse) &&
        isHashSet(undefined).assert(isFalse) &&
        isHashSet(0).assert(isFalse) &&
        isHashSet("set").assert(isFalse) &&
        isHashSet(true).assert(isFalse) &&
        isHashSet(Symbol()).assert(isFalse)
      );
    });
  });
});
