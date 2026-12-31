import alignAssignments from "@0x706b/eslint-plugin-align-assignments";
import moduleSpecifierExtensions from "@0x706b/eslint-plugin-module-specifier-extensions";
import eslint from "@eslint/js";
import { codegen } from "@fncts/codegen/codegen";
import { defineConfig } from "eslint/config";
import importPlugin from "eslint-plugin-import";
import perfectionist from "eslint-plugin-perfectionist";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tseslint from "typescript-eslint";

const dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(eslint.configs.recommended, ...tseslint.configs.recommended, {
  plugins: {
    import: importPlugin,
    "simple-import-sort": simpleImportSort,
    codegen: { rules: { codegen } },
    "@0x706b/align-assignments": alignAssignments,
    "@0x706b/module-specifier-extensions": moduleSpecifierExtensions,
    perfectionist,
  },
  settings: {
    "import/parsers": { "@typescript-eslint/parser": [".ts", ".tsx"] },
    "import/resolver": { typescript: { alwaysTryTypes: true, project: `${dirname}/../config/tsconfig.base.json` } },
  },
  rules: {
    "@0x706b/align-assignments/align-assignments": "error",
    "@0x706b/module-specifier-extensions/module-specifier-extensions": ["error", { remove: ["^@fncts.*$"] }],
    "@typescript-eslint/consistent-type-imports": "warn",
    "@typescript-eslint/ban-types": "off",
    "@typescript-eslint/ban-ts-ignore": "off",
    "@typescript-eslint/no-empty-interface": "off",
    "@typescript-eslint/no-explicit-any": "off",
    "@typescript-eslint/no-unused-vars": "off",
    "@typescript-eslint/no-non-null-assertion": "off",
    "@typescript-eslint/ban-ts-comment": "off",
    "@typescript-eslint/no-namespace": "off",
    "@typescript-eslint/no-this-alias": "off",
    "@typescript-eslint/no-empty-object-type": "off",
    "@typescript-eslint/no-unused-expressions": "off",
    "@typescript-eslint/no-unsafe-function-type": "off",
    "@typescript-eslint/prefer-namespace-keyword": "off",
    quotes: ["warn", "double", { avoidEscape: true }],
    "simple-import-sort/exports": "warn",
    "simple-import-sort/imports": ["warn", { groups: [["^.*\\u0000$"], ["^\\u0000"], ["^@?\\w"], ["^"], ["^\\."]] }],
    "codegen/codegen": [
      "error",
      {
        presets: {
          pipeable: "@fncts/codegen/pipeable",
          barrel: "@fncts/codegen/barrel",
          "type-barrel": "@fncts/codegen/type-barrel",
        },
      },
    ],
    "import/order": "off",
    "import/no-unresolved": "error",
    "no-case-declarations": "off",
    "no-empty": "off",
    "no-unexpected-multiline": "off",
    "no-fallthrough": "off",
    "no-control-regex": "off",
    "no-prototype-builtins": "off",
  },
});
