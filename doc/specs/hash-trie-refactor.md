# Shared HashMap and HashSet node implementation

## Status and purpose

This specification consolidates the interactive design into one file. The user selected compact set leaves, regression-tested fixes for confirmed defects in the consolidated code, compatibility for collection APIs rather than low-level node APIs, and one leaf-update function per collection using standalone leaf rules in both standalone and collision paths. The implementation plan remains subject to approval. Implementation has not started.

The goal is to replace the duplicate hash-array mapped trie node implementations with one structural implementation. Map and set leaves retain their existing storage fields.

## Scope

Include:

- Shared empty, collision, indexed, and array nodes and their update algorithm.
- Shared bitmap operations, array operations, branch transitions, and edit-token handling.
- Separate map and set leaf representations and leaf-specific update behavior.
- Collection integration and regression tests for defects in the consolidated node code.

Exclude:

- Changes to collection operation signatures or new collection features.
- Compatibility wrappers for existing low-level node constructors, exports, or `modify` methods.
- Consolidation of lookup, fold, and iterator algorithms beyond required type and import changes.
- Changes to collection equality or hash algorithms, unrelated defects, dependencies, or build configuration.
- Performance benchmarks or claims of measured performance improvement.

Preserve the existing local change in `packages/base/src/collection/compat/ArrayLike/definition.ts`.

## Requirements

### R1. One structural implementation

User story: As a maintainer, I want both collections to use one trie implementation so that structural fixes do not require duplicate changes.

1. WHEN either collection updates its trie, THEN the implementation SHALL use shared collision handling, branch traversal, branch transitions, and edit-token handling.
2. WHEN the refactor is complete, THEN the implementation SHALL contain only one implementation of each structural node algorithm.
3. WHEN a set stores an element, THEN its leaf SHALL retain element-only storage without a redundant key/value pair or a `Maybe` wrapper.
4. WHEN a map stores an entry, THEN its leaf SHALL retain separate key and `Maybe<V>` value fields.

### R2. Collection compatibility

User story: As a collection user, I want existing operations to keep their behavior without changes to my callers.

1. WHEN callers use existing HashMap or HashSet operations, THEN their signatures and TypeScript Plus registrations SHALL remain unchanged.
2. WHEN callers provide a valid custom `HashEq`, THEN lookup and updates SHALL use that configuration.
3. WHEN distinct keys have equal hashes or shared hash fragments, THEN both collections SHALL retain and retrieve all entries.
4. WHEN an update completes, THEN size, lookup, folds, and iteration SHALL agree on the stored entries.
5. WHEN behavior is unaffected by an approved defect fix or the leaf-update rules below, THEN iteration order and representative key or element identity SHALL remain unchanged.
6. WHEN a map update callback runs, THEN it SHALL receive the existing value or absence as appropriate and retain its existing invocation semantics.
7. WHEN callers inspect existing collection fields, THEN those fields SHALL remain available. Internal root types and low-level node APIs are not compatibility guarantees for this refactor.
8. WHEN HashSet adds the same element reference to a matching leaf, THEN it SHALL return the existing leaf without allocation, whether the leaf is standalone or inside a collision. An immutable set SHALL retain its collection identity for this no-op.
9. WHEN HashSet adds an equal-but-distinct element, THEN the leaf SHALL store the supplied element, editing in place only when its edit token permits it.
10. WHEN a HashMap callback returns the same `Maybe` reference, THEN the leaf SHALL remain unchanged, including its representative key.
11. WHEN a HashMap callback returns a different present `Maybe`, THEN an owned leaf SHALL update its value in place and retain its existing key. An unowned leaf SHALL be replaced with a leaf containing the supplied key and value. These rules SHALL apply equally to standalone and collision leaves.
12. WHEN callers import either collection barrel, THEN it SHALL NOT export trie nodes or leaf-operation adapters.

### R3. Persistence and transient mutation

User story: As a collection user, I want transient updates to remain efficient without changing earlier persistent collections.

1. WHEN a persistent collection is updated, THEN its earlier version SHALL retain its entries and size.
2. WHEN a transient update reaches a node with a matching edit token, THEN the implementation SHALL retain the existing ability to edit owned nodes in place.
3. WHEN a transient update reaches a node without a matching edit token, THEN the implementation SHALL copy the affected structure before changing it.
4. WHEN mutation begins or ends, THEN the existing collection edit counters, editable flags, and collection return behavior SHALL remain unchanged.
5. WHEN an operation is a no-op under existing collection behavior, THEN it SHALL preserve the existing collection identity behavior except where an approved defect fix or the explicit leaf-update rules in R2 apply.

### R4. Correct structural boundaries

User story: As a collection user, I want collisions and changes in branch density to preserve all entries and report the correct size.

1. WHEN a map inserts an absent key into an existing collision list, THEN the entry SHALL be added unless the update callback returns absence.
2. WHEN a map inserts a key with a different hash beneath an existing collision node, THEN the shared implementation SHALL merge the branches unless the update callback returns absence.
3. WHEN a dense array node encounters an unassigned child slot, THEN it SHALL treat that slot as absent for traversal and child counts.
4. WHEN insertion or removal changes the number of occupied children, THEN the node SHALL record the actual occupied count.
5. WHEN a dense node packs into an indexed node, THEN its children and bitmap SHALL describe exactly the remaining occupied branches.
6. WHEN a collision or indexed branch collapses after removal, THEN the remaining entries SHALL remain reachable.
7. WHEN collision removal leaves zero children, THEN the result SHALL be the shared empty node. WHEN it leaves one child, THEN the result SHALL be that leaf. These rules SHALL apply before any unchanged-array-reference shortcut, including transient removal that mutates the child array in place.

### R5. Validation

User story: As a maintainer, I want regression coverage and repository validation before accepting the refactor.

1. WHEN the implementation is complete, THEN tests SHALL exercise R2 through R4 for both collections where applicable.
2. WHEN tests are added, THEN they SHALL follow the existing base package `suite` and `.assert(...)` conventions.
3. WHEN validation runs, THEN it SHALL run the build before package preparation and tests, using the commands in this specification.

## Current implementation and evidence

Paths in this section are relative to the repository root.

- `packages/base/src/collection/immutable/HashMap/internal.ts` defines map nodes, `SizeRef`, update callbacks, array helpers, bitmap helpers, and branch transitions.
- `packages/base/src/collection/immutable/HashSet/definition.ts` duplicates the structural nodes and their update algorithm. Set leaves store only the element.
- The map API calls `root.modify(...)`. The set API calls `_root.modify(...)`.
- Both collection definitions implement iterators that read node tags and fields. Their APIs also contain direct lookup and fold traversal.
- HashSet already imports helpers from `HashMap/internal.ts`.
- `packages/base/src/collection/immutable/HashMap.ts` excludes `internal.ts` from its generated barrel. `HashSet.ts` currently exports node symbols from its definition file.
- Repository research found no direct node consumers outside these collection directories. This does not establish that external users do not consume the exported nodes.

The inspected map collision code contains two `if (Nothing())` conditions instead of tests of the computed update result. Both array node implementations distinguish unassigned slots from the empty-node singleton when counting children. Both packing functions initially allocate `count - 1` slots after the caller already decrements the count. Collision removal also returns early when an edited child array retains its reference, before checking its new length. This can retain a one-child or empty collision node and can later produce an undefined root on persistent removal. These paths require targeted regression coverage as part of the approved defect-fix scope.

Existing standalone and collision leaf updates also differ. Editable standalone map leaves retain their key, while collision updates allocate replacements with the supplied key. Standalone set leaves detect same-reference additions, while collision updates allocate replacements. The user approved replacing these differences with the standalone rules in R2.

No builds or tests ran during design. Existing tests cover collection operations and mutation, but the refactor needs explicit collision and branch-transition coverage.

## Design

### Shared structural engine

Create `packages/base/src/internal/HashTrie.ts`.

This module owns:

- The shared node union, parameterized by the collection-specific leaf type.
- One empty-node singleton and shared collision, indexed, and array node classes.
- `SizeRef`, node classification, and edit-token checks.
- Bitmap and array helpers and the existing branch thresholds.
- A shared update function, leaf merging, collision-list updates, expansion, packing, and collapse.

Retain five-bit hash fragments and the existing expansion and packing thresholds. Do not change hash routing or child order as part of extraction.

Replace node-specific `modify` methods with a shared update function. Both collection APIs call this function. Recursive structural updates stay inside the shared module.

### Leaf integration

Keep map-specific leaf code in `HashMap/internal.ts`. Create `HashSet/internal.ts` for the set leaf class, its leaf operations, and any set-specific node type alias. Both the set definition and API import these internals directly. Add `exclude: HashSet/internal.ts` to the codegen declaration in `HashSet.ts`, matching the map barrel. Do not re-export these internals from `HashSet/definition.ts`.

Each leaf retains its existing tag, edit token, hash, and collection-specific fields. Shared branch nodes refer to these leaves through a generic node type. Do not introduce entry tuples, wrapper objects, or map-style values for set leaves.

Supply stable collection-specific leaf operations to the shared update function. Their responsibilities are:

- Extract the lookup key from a leaf.
- Apply the collection's update request to a matching or absent leaf.
- Preserve collection-specific replacement, no-op, and representative identity behavior.

The map update request remains its existing value-update callback. The set update request represents addition or removal of the supplied element. Shared code handles equality-based matching, structural changes, and entry-count changes.

Represent deletion or absence separately from a leaf's stored value. In particular, a set element equal to `undefined` must not be mistaken for an absent leaf.

Pass leaf operations through the update call. Do not allocate or store a policy object on every node or allocate a fresh adapter at each recursive step. The shared module must not import either collection module.

Use one leaf-update function per collection for both standalone and collision leaves. Do not add an `inCollision` flag or separate collision leaf-update callback. Follow the explicit standalone rules in R2 for no-ops, representative identity, and edit-token ownership. This intentionally changes owned map collision updates to retain the existing key and eliminates allocation for same-reference set collision additions.

Before editing a collision leaf in place, enforce that leaf's edit token, independently of the collision node's token. A mutable parent must not grant ownership of a shared leaf.

### Read paths

Keep collection-specific lookup, fold, and iterator algorithms in place. Adapt their node types and imports to the shared engine. Preserve node tags, leaf field access, and child order so that this work does not require rewriting read algorithms.

### Defect fixes and failure behavior

Evaluate map update results instead of testing a newly constructed `Nothing()` value. Normalize missing dense child slots to the shared empty node before comparing old and new occupancy. Allocate packed children from the actual remaining count.

After collision-list removal, inspect the resulting length before the unchanged-array-reference shortcut. Return the shared empty node for zero children and the sole leaf for one child. Only retain or rebuild a collision node when at least two children remain. Apply this rule even when transient removal edits the existing array in place.

Preserve callback exceptions and existing error propagation. Do not add validation, recovery policies, or transactional mutation guarantees. Custom equality and hash configuration must continue to satisfy their existing contracts.

### Compatibility decisions

The user selected compact set leaves instead of adapting sets to map-style leaves. This avoids redundant storage and `Maybe` allocation for set elements.

The user selected collection API compatibility rather than preservation of low-level node APIs. Remove obsolete node methods and exports as needed, without forwarding wrappers. Direct node consumers can require migration. Collection fields remain, but their internal root types can change.

Do not export the shared engine through the collection barrels. Do not add an `index.ts` file. If generated barrel declarations need changes, follow the existing adjacent-barrel convention.

## Affected files

| Path | Responsibility |
| --- | --- |
| `packages/base/src/internal/HashTrie.ts` | New shared structural implementation. |
| `packages/base/src/collection/immutable/HashMap/internal.ts` | Map leaf representation and leaf operations after structural extraction. |
| `packages/base/src/collection/immutable/HashMap/api.ts` | Shared update calls and helper/type imports. |
| `packages/base/src/collection/immutable/HashMap/definition.ts` | Root and iterator type/import integration. |
| `packages/base/src/collection/immutable/HashSet/internal.ts` | New set leaf representation, leaf operations, and set-specific internal types. |
| `packages/base/src/collection/immutable/HashSet/definition.ts` | Remove structural duplication and import set leaves and shared nodes without re-exporting them. |
| `packages/base/src/collection/immutable/HashSet.ts` | Exclude `HashSet/internal.ts` in the generated barrel declaration. |
| `packages/base/src/collection/immutable/HashSet/api.ts` | Shared update calls and helper/type imports. |
| `packages/base/test/collection/immutable/hashMap.test.ts` | Map regression and compatibility tests. |
| `packages/base/test/collection/immutable/hashSet.test.ts` | Set regression and compatibility tests. |

Update the set barrel exclusion as specified above and inspect both generated collection barrels for accidental trie exports. No dependency, configuration, or stored-data migration is planned.

## Test plan

Use deterministic custom hash configurations to reach structural cases without relying on the default hash distribution.

| Coverage | Observable result | Requirements |
| --- | --- | --- |
| Equal-hash unequal keys | Insert, replace, remove, and retrieve all expected entries. Include insertion into an existing collision and insertion with a different hash. | R2, R4 |
| Shared hash fragments | Distinct entries remain reachable through several trie levels. | R2, R4 |
| Branch density transitions | Exercise promotion at the existing threshold, insertion into unused dense slots, deletion, packing, and collapse. Check size, lookup, and iteration after each step. | R2, R4 |
| Missing-key operations | Removal or a map callback returning absence does not create entries or change size. | R2, R4 |
| Persistent and transient updates | Test the structural cases in both modes. Retained originals remain unchanged after edits to deeper shared nodes. | R3, R4 |
| Collision removal after transient edits | Build an owned two-entry collision, remove one entry transiently, and assert collapse to the surviving leaf. Remove the last entry both in the same transient batch and persistently after ending mutation. Check empty-node identity, `isEmpty`, size, missing lookups, and empty iteration. Cover both collections and nested collisions. | R2, R3, R4 |
| Custom equality and identity | Exercise the R2 leaf rules in standalone and collision paths. Same-reference set adds retain leaf and immutable collection identity. Equal-but-distinct set adds replace the stored element. Changed map values retain the existing key only on owned leaves. Unchanged `Maybe` references retain the leaf and key. | R2, R3 |
| Shared collision leaves | Begin a new mutation session from an existing collision. Update an unowned leaf beneath an owned collision parent and verify that earlier persistent collections retain their values and representative keys/elements. | R2, R3 |
| Barrel exports | Inspect generated declarations to make sure that neither collection barrel exports trie nodes or leaf-operation adapters. | R2 |
| Read paths and callbacks | Iterator order remains unchanged on representative layouts. Folds and lookup agree with iteration. Map callbacks receive correct arguments and invocation counts. | R2 |
| Stored undefined values | Set elements and map values equal to `undefined` remain distinguishable from missing entries. | R1, R2 |
| Compact set storage | Set leaves retain element-only fields, without map key fields or `Maybe` payloads. | R1 |

For structural tests, verify both public behavior and internal child counts or packed lengths where needed. Do not rely only on collection size to detect an incorrect dense-node count.

Run these commands in order after implementation:

```sh
pnpm build
pnpm build-pack && CI=1 pnpm --filter @fncts/base test run
```

The workspace build checks affected downstream callers. The base package tests validate both collection integrations. Report any blocked command or failure instead of claiming validation passed.

## Implementation tasks

- [x] 1. Capture compatibility behavior and add focused regression tests.
  - Inspect current callers and existing tests before editing.
  - Add collision insertion tests for the two map update-result defects.
  - Add dense-slot occupancy and packing tests for both collections.
  - Add transient collision-collapse regressions followed by both transient and persistent last-entry removal for both collections.
  - Capture callback behavior, iteration order, and persistent/transient behavior before replacing the engine.
  - Test representative identity and no-op behavior against the approved unified leaf rules rather than preserving collision-specific differences.
  - Keep assertions focused on the cases described in the test plan.
  - Requirements: R2, R3, R4, R5.

- [x] 2. Extract the shared engine and integrate HashMap.
  - Create `packages/base/src/internal/HashTrie.ts` with generic leaves, shared branches, helpers, and one update algorithm.
  - Retain the map leaf representation and implement its leaf operations.
  - Replace map node method calls with the shared update function.
  - Adapt map read-path types/imports without rewriting their algorithms.
  - Include the confirmed collision insertion, transient collision-collapse, dense-slot, and packing fixes.
  - Apply the same map leaf-update function and edit-token rules to standalone and collision leaves.
  - Requirements: R1, R2, R3, R4.

- [x] 3. Integrate HashSet and remove structural duplication.
  - Create `HashSet/internal.ts` for compact set leaves and their leaf operations.
  - Apply the same set leaf-update function to standalone and collision leaves, including same-reference no-ops.
  - Replace set node method calls with the shared update function.
  - Remove duplicate branches and helpers from the set definition.
  - Adapt set read-path types/imports without re-exporting internals from the definition.
  - Exclude `HashSet/internal.ts` in the set barrel codegen declaration and inspect both generated collection barrels.
  - Remove obsolete low-level exports as needed without compatibility adapters.
  - Requirements: R1, R2, R3, R4.

- [x] 4. Complete integration coverage and repository validation.
  - Complete all applicable cases in the test matrix for both collections.
  - Make sure that only one structural implementation remains and that the shared module has no collection imports.
  - Run the required build, package preparation, and base package tests in order.
  - Review the diff for unrelated changes and preserve the existing ArrayLike edit.
  - Record actual validation results and mark tasks complete only after their requirements are met.
  - Requirements: R1, R2, R3, R4, R5.

## Risks and approval

The main implementation risks are edit-token ownership, representative identity, callback invocation behavior, child counts, and iteration order. The approved unified leaf rules intentionally change map key identity during owned collision updates and eliminate allocation for same-reference set collision additions. The test plan targets these behaviors. Generic leaf types must also compile with the repository's TypeScript Plus compiler.

Low-level node consumers can break, including external consumers that repository searches cannot identify. This compatibility change is explicitly permitted. Runtime performance remains unmeasured, and the design makes no benchmark claim.

No unresolved user decision prevents review of this plan. Approval of this specification does not authorize implementation. Implementation requires a separate explicit request.
