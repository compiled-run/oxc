function* walk(value) {
  if (Array.isArray(value)) {
    for (const item of value) yield* walk(item);
  } else if (value && typeof value === "object") {
    if (typeof value.type === "string") yield value;
    for (const child of Object.values(value)) yield* walk(child);
  }
}

/**
 * A Vite plugin consuming the raw authored AST retained by
 * `tsuiParserService`. It emits a normal Vite warning for demo purposes.
 */
export function tsuiDemoLint(parser, options = {}) {
  return {
    name: "demo:tsui-ast-lint",
    enforce: "pre",

    transform(sourceText, id) {
      if (id.startsWith("\0") || !id.split("?", 1)[0].endsWith(".tsui")) return null;
      const result = parser.parse(id, sourceText);
      for (const node of walk(result.program)) {
        if (node.type !== "JSXIfExpression") continue;
        options.onFinding?.({ id, node, sourceText });
        this.warn({
          code: "TSUI_DEMO_NO_IF",
          message: "Demo Vite lint saw the authored TSUI @if AST node.",
          pos: node.start,
        });
      }
      return null;
    },
  };
}
