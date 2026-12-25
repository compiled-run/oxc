import tsuiDemo from "./demo-lint-plugin.mjs";
import tsuiParser from "./tsui-eslint-parser.mjs";

export default [
  {
    files: ["**/*.tsui"],
    languageOptions: { parser: tsuiParser, sourceType: "module" },
    plugins: { "tsui-demo": tsuiDemo },
    rules: {
      "tsui-demo/no-tsui-if": "warn",
      "tsui-demo/require-keyed-for": "error",
    },
  },
];
