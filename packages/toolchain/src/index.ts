const extensions = Object.freeze([".tsui"]);
const capabilities = Object.freeze(["parser", "lint", "format", "languageServer"]);

export const toolchain = Object.freeze({
  name: "@markless/oxc",
  language: "tsui",
  extensions,
  capabilities,
});
