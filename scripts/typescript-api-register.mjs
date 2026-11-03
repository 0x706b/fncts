import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "typescript" || specifier.startsWith("typescript/")) {
      return nextResolve(`typescript-api${specifier.slice("typescript".length)}`, {
        ...context,
        parentURL: import.meta.url,
      });
    }
    return nextResolve(specifier, context);
  },
});
