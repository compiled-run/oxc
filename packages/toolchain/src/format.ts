import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { format as upstreamFormat, jsTextToDoc as upstreamJsTextToDoc } from "oxfmt-current";
import { join } from "pathe";
import { resolveNativeCommand, runCaptured } from "./runtime.js";

export { defineConfig } from "oxfmt-current";

function isTsui(fileName) {
  return fileName.split("?")[0].endsWith(".tsui");
}

function serializeOptions(options) {
  if (!options || Object.keys(options).length === 0) return null;
  let json;
  try {
    json = JSON.stringify(options);
  } catch (error) {
    throw new TypeError(`TSUI formatter options must be JSON-serializable: ${error}`);
  }
  if (json === undefined) throw new TypeError("TSUI formatter options must be JSON-serializable");
  return json;
}

export async function format(fileName, sourceText, options) {
  if (typeof fileName !== "string") throw new TypeError("`fileName` must be a string");
  if (typeof sourceText !== "string") throw new TypeError("`sourceText` must be a string");
  if (!isTsui(fileName)) return upstreamFormat(fileName, sourceText, options);

  const serialized = serializeOptions(options);
  let directory = null;
  const args = [`--stdin-filepath=${fileName}`];
  try {
    if (serialized !== null) {
      directory = await mkdtemp(join(tmpdir(), "oxc-tsui-format-api-"));
      const config = join(directory, ".oxfmtrc.json");
      await writeFile(config, serialized);
      args.unshift(`--config=${config}`);
    }
    const native = resolveNativeCommand("format", args);
    const result = await runCaptured(native.executable, native.args, { input: sourceText });
    if (result.status !== 0) {
      throw new Error(result.stderr.trim() || `native TSUI formatter exited ${result.status}`);
    }
    return { code: result.stdout, errors: [] };
  } finally {
    if (directory !== null) await rm(directory, { recursive: true, force: true });
  }
}

export async function jsTextToDoc(sourceExt, sourceText, optionsJson, parentContext) {
  if (sourceExt !== "tsui" && sourceExt !== ".tsui") {
    return upstreamJsTextToDoc(sourceExt, sourceText, optionsJson, parentContext);
  }
  const options = optionsJson ? JSON.parse(optionsJson) : undefined;
  return format(`snippet.${sourceExt.replace(/^\./, "")}`, sourceText, options);
}
