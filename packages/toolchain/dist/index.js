//#region src/index.ts
const extensions = Object.freeze([".tsui"]);
const capabilities = Object.freeze([
	"parser",
	"lint",
	"format",
	"languageServer"
]);
const toolchain = Object.freeze({
	name: "@markless/oxc",
	language: "tsui",
	extensions,
	capabilities
});
//#endregion
export { toolchain };
