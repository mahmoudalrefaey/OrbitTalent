// ESLint flat config: TypeScript, React hooks (including the React Compiler rules) and
// jsx-a11y for the accessibility promises in docs/rebrand/DESIGN_SYSTEM.md.
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import jsxA11y from "eslint-plugin-jsx-a11y";

export default tseslint.config(
  { ignores: ["dist", "dist-e2e", "coverage", "playwright-report", "test-results", "src/api/schema.d.ts"] },

  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    rules: {
      // Leading underscore marks an intentionally unused binding.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" },
      ],
    },
  },

  // App code: hooks and accessibility.
  {
    files: ["src/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended, jsxA11y.flatConfigs.recommended],
    rules: {
      // Our <Label> wraps <label>; Input/Select/Textarea wrap the native controls.
      "jsx-a11y/label-has-associated-control": [
        "error",
        {
          labelComponents: ["Label"],
          controlComponents: ["Input", "Select", "Textarea"],
          assert: "either",
          depth: 3,
        },
      ],
    },
  },

  // Tests and tooling run in Node (Vitest, Playwright, config files).
  {
    files: ["src/**/*.test.{ts,tsx}", "src/test/**", "e2e/**", "*.config.{js,ts}"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      // Playwright fixtures take a `use` callback that is not a React hook.
      "react-hooks/rules-of-hooks": "off",
    },
  }
);
