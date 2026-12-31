import tseslint from "typescript-eslint";

export default [
  { ignores: ["src/vendor/**", "dist/**", "node_modules/**", "src-tauri/gen/**"] },
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    languageOptions: { parser: tseslint.parser },
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules: {
      "no-async-promise-executor": "error",
      "no-dupe-else-if": "error",
      "no-fallthrough": "error",
      "no-unreachable": "error",
      "no-unsafe-finally": "error",
      "no-self-assign": "error",
      "no-debugger": "error",
      "no-var": "error",
      eqeqeq: ["error", "always", { null: "ignore" }],
      "@typescript-eslint/no-duplicate-enum-values": "error",
      "@typescript-eslint/no-unsafe-declaration-merging": "error",
      "@typescript-eslint/no-non-null-asserted-optional-chain": "error",
    },
  },
];
