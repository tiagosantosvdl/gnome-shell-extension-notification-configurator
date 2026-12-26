import js from "@eslint/js";
import stylistic from "@stylistic/eslint-plugin";
import ts from "typescript-eslint";

const readonly = (names) =>
  Object.fromEntries(names.map((name) => [name, "readonly"]));

export default ts.config(
  { ignores: ["_build/", "dist/", "node_modules/"] },
  js.configs.recommended,
  {
    files: ["src/**/*.ts"],
    extends: [ts.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { project: "./tsconfig.json" } },
    rules: {
      "no-shadow": "off",
      "no-undef": "off", // tsc reports these
      "@typescript-eslint/no-shadow": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", caughtErrors: "all" },
      ],
      "@typescript-eslint/switch-exhaustiveness-check": "error",
    },
  },
  {
    plugins: { "@stylistic": stylistic },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    languageOptions: {
      globals: readonly(["console", "TextDecoder", "TextEncoder"]),
    },
    rules: {
      eqeqeq: "error",
      "no-else-return": "error",
      "no-throw-literal": "error",
      "no-useless-return": "error",
      "no-var": "error",
      "prefer-const": "error",
      "@stylistic/array-bracket-spacing": "error",
      "@stylistic/arrow-parens": "error",
      "@stylistic/arrow-spacing": "error",
      "@stylistic/brace-style": ["error", "1tbs", { allowSingleLine: true }],
      "@stylistic/comma-dangle": ["error", "only-multiline"],
      "@stylistic/comma-spacing": "error",
      "@stylistic/eol-last": "error",
      "@stylistic/indent": [
        "error",
        2,
        { SwitchCase: 1, ignoredNodes: ["TemplateLiteral *"] },
      ],
      "@stylistic/key-spacing": "error",
      "@stylistic/keyword-spacing": "error",
      "@stylistic/lines-between-class-members": [
        "error",
        "always",
        { exceptAfterSingleLine: true },
      ],
      "@stylistic/max-len": [
        "error",
        { code: 120, ignoreStrings: true, ignoreTemplateLiterals: true },
      ],
      "@stylistic/no-extra-semi": "error",
      "@stylistic/no-multiple-empty-lines": ["error", { max: 1, maxEOF: 0 }],
      "@stylistic/no-tabs": "error",
      "@stylistic/no-trailing-spaces": "error",
      "@stylistic/object-curly-spacing": ["error", "always"],
      "@stylistic/operator-linebreak": [
        "error",
        "after",
        { overrides: { "?": "before", ":": "before", "|": "before" } },
      ],
      "@stylistic/quotes": [
        "error",
        "double",
        { avoidEscape: true, allowTemplateLiterals: "always" },
      ],
      "@stylistic/semi": "error",
      "@stylistic/space-before-blocks": "error",
      "@stylistic/space-in-parens": "error",
      "@stylistic/space-infix-ops": "error",
    },
  },
  {
    files: ["tests/**"],
    languageOptions: {
      globals: readonly([
        "global",
        "globalThis",
        "log",
        "logError",
        "print",
        "process",
        "structuredClone",
        "URL",
      ]),
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrors: "all" }],
      "no-shadow": "error",
    },
  },
);
