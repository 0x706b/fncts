// codegen:start { preset: barrel, include: ./Diff/*.ts }
export * from "./Diff/api.js";
export * from "./Diff/definition.js";
export * from "./Diff/DiffResult.js";
export * from "./Diff/env.js";
export * from "./Diff/lcs.js";
export * from "./Diff/render.js";
export * from "./Diff/run.js";
// codegen:end

// Both Diff and DiffResult define set; expose the combinator here.
export { set } from "./Diff/api.js";
