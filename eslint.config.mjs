import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/preserve-manual-memoization": "warn",
      "react/no-unescaped-entities": "off",
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
    },
  },
  {
    ignores: [
      ".next/**",
      "out/**",
      "build/**",
      "SALGES_Desktop/**",
      "SALGES_pos/**",
      "YCOM/**",
      "temp_backup/**",
      ".agents/**",
      ".kilo/**",
      "public/sw.js",
      "pdf/**",
      "backups/**",
      "_lint_out.txt",
      "next-env.d.ts",
    ],
  },
];

export default eslintConfig;
