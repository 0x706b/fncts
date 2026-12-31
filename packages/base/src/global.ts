/**
 * @@ global
 */
import type {} from "@fncts/base";

/**
 * @@ global
 */
import { ConcBuilder } from "@fncts/base/collection/immutable/Conc/api";
/**
 * @@ global
 */
import { Conc } from "@fncts/base/collection/immutable/Conc/definition";
/**
 * @@ global
 */
import { Dictionary } from "@fncts/base/collection/immutable/Dictionary/definition";
/**
 * @@ global
 */
import { HashMap } from "@fncts/base/collection/immutable/HashMap/definition";
/**
 * @@ global
 */
import { HashSet } from "@fncts/base/collection/immutable/HashSet/definition";
/**
 * @@ global
 */
import { Cons, List, Nil } from "@fncts/base/collection/immutable/List/definition";
/**
 * @@ global
 */
import { Queue as ImmutableQueue } from "@fncts/base/collection/immutable/Queue/definition";
/**
 * @@ global
 */
import {} from "@fncts/base/collection/immutable/ReadonlyArray/definition";
/**
 * @@ global
 */
import {
  NonEmptyArray,
  ReadonlyNonEmptyArray,
} from "@fncts/base/collection/immutable/ReadonlyNonEmptyArray/definition";
/**
 * @@ global
 */
import { RoseTree } from "@fncts/base/collection/immutable/RoseTree";
/**
 * @@ global
 */
import { SortedMap } from "@fncts/base/collection/immutable/SortedMap/definition";
/**
 * @@ global
 */
import { Vector } from "@fncts/base/collection/immutable/Vector/definition";
/**
 * @@ global
 */
import { Iterable } from "@fncts/base/collection/Iterable/definition";
/**
 * @@ global
 */
import { HashMap as MutableHashMap } from "@fncts/base/collection/mutable/HashMap";
/**
 * @@ global
 */
import { HashSet as MutableHashSet } from "@fncts/base/collection/mutable/HashSet";
/**
 * @@ global
 */
import { ListBuffer } from "@fncts/base/collection/mutable/ListBuffer";
/**
 * @@ global
 */
import { Eval } from "@fncts/base/control/Eval/definition";
/**
 * @@ global
 */
import { LazyValue } from "@fncts/base/control/LazyValue";
/**
 * @@ global
 */
import { Pure } from "@fncts/base/control/Pure/definition";
/**
 * @@ global
 */
import { Byte } from "@fncts/base/data/Byte";
/**
 * @@ global
 */
import { CaseClass } from "@fncts/base/data/CaseClass";
/**
 * @@ global
 */
import { Cause } from "@fncts/base/data/Cause/definition";
/**
 * @@ global
 */
import { Const } from "@fncts/base/data/Const/definition";
/**
 * @@ global
 */
import { Datum } from "@fncts/base/data/Datum/definition";
/**
 * @@ global
 */
import { DatumEither } from "@fncts/base/data/DatumEither/definition";
/**
 * @@ global
 */
import { Diff, Diffable } from "@fncts/base/data/Diff/definition";
/**
 * @@ global
 */
import { DiffResult } from "@fncts/base/data/Diff/DiffResult/definition";
/**
 * @@ global
 */
import { Duration } from "@fncts/base/data/Duration/definition";
/**
 * @@ global
 */
import { Either } from "@fncts/base/data/Either/definition";
/**
 * @@ global
 */
import { Environment } from "@fncts/base/data/Environment/definition";
/**
 * @@ global
 */
import { EnvironmentPatch } from "@fncts/base/data/EnvironmentPatch";
/**
 * @@ global
 */
import { Eq } from "@fncts/base/data/Eq/definition";
/**
 * @@ global
 */
import { Equatable } from "@fncts/base/data/Equatable";
/**
 * @@ global
 */
import {
  ArrayIndexOutOfBoundsError,
  IllegalArgumentError,
  IllegalStateError,
  IndexOutOfBoundsError,
  InterruptedException,
  InvalidCapacityError,
  isInterruptedException,
  isInvalidCapacityError,
  NoSuchElementError,
} from "@fncts/base/data/exceptions";
/**
 * @@ global
 */
import { ExecutionStrategy } from "@fncts/base/data/ExecutionStrategy";
/**
 * @@ global
 */
import { Exit } from "@fncts/base/data/Exit/definition";
/**
 * @@ global
 */
import { FiberId } from "@fncts/base/data/FiberId/definition";
/**
 * @@ global
 */
import { unsafeCoerce } from "@fncts/base/data/function/api";
/**
 * @@ global
 */
import { Lazy } from "@fncts/base/data/function/definition";
/**
 * @@ global
 */
import { Guard } from "@fncts/base/data/Guard";
/**
 * @@ global
 */
import { Hashable } from "@fncts/base/data/Hashable";
/**
 * @@ global
 */
import { Identity } from "@fncts/base/data/Identity/definition";
/**
 * @@ global
 */
import { Interval } from "@fncts/base/data/Interval";
/**
 * @@ global
 */
import { Intervals } from "@fncts/base/data/Intervals";
/**
 * @@ global
 */
import { Just, Maybe, MaybeTag, Nothing } from "@fncts/base/data/Maybe/definition";
/**
 * @@ global
 */
import { Newtype, NewtypeIso, NewtypeIso1, NewtypeIso2, NewtypeIso4 } from "@fncts/base/data/Newtype";
/**
 * @@ global
 */
import {} from "@fncts/base/data/number/definition";
import {} from "@fncts/base/data/object/definition";
/**
 * @@ global
 */
import {} from "@fncts/base/data/object/definition";
/**
 * @@ global
 */
import { Ord } from "@fncts/base/data/Ord/definition";
/**
 * @@ global
 */
import { Ordering } from "@fncts/base/data/Ordering";
/**
 * @@ global
 */
import { Predicate, PredicateWithIndex } from "@fncts/base/data/Predicate/definition";
/**
 * @@ global
 */
import { Refinement, RefinementWithIndex } from "@fncts/base/data/Refinement/definition";
/**
 * @@ global
 */
import {} from "@fncts/base/data/string/definition";
/**
 * @@ global
 */
import { Struct } from "@fncts/base/data/Struct/definition";
/**
 * @@ global
 */
import { Tag } from "@fncts/base/data/Tag/definition";
/**
 * @@ global
 */
import { These } from "@fncts/base/data/These/definition";
/**
 * @@ global
 */
import { Trace } from "@fncts/base/data/Trace/definition";
/**
 * @@ global
 */
import { TraceElement } from "@fncts/base/data/TraceElement/definition";
/**
 * @@ global
 */
import { Zipped } from "@fncts/base/data/Zipped";
/**
 * @@ global
 */
import { Stack } from "@fncts/base/internal/Stack";
/**
 * @@ global
 */
import { Has } from "@fncts/base/typeclass/Has";
/**
 * @@ global
 */
import { hasInheritedTypeId, hasTypeId, isByte, isObject } from "@fncts/base/util/predicates";
