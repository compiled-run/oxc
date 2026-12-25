# Custom JavaScript plugins: the runnable copy

This directory holds two small projects: the plain one here at the top level, and
one shaped like a `vp create` React app in `vite-plus/`.

## The sample project

| File | What it is |
| --- | --- |
| `src/TaskList.tsui` | The fixture. Its `@for` block deliberately has no `key`, and it has a `debugger` for the built-in rules to find. |
| `src/TaskRow.tsx` | An ordinary React component. Its `.map()` call has the same missing-key problem. |
| `explore-tsui-ast.mjs` | Prints the node type of every TSUI control block in `src/TaskList.tsui`. |

## Oxlint: one JavaScript plugin, both file types

`oxlint-demo-plugin.mjs` is an Oxlint JavaScript plugin, and `.oxlintrc.json`
enables it. The `oxlint` binary that `@markless/oxc` installs runs it on
`src/TaskRow.tsx`:

```sh
npx oxlint src/TaskRow.tsx
```

Pointed at `src/TaskList.tsui`, the same config runs the same plugin. `.tsui`
files are linted by a native Rust process with no Node.js runtime, so `oxlint`
hands each file's legal-TSX projection to the published Oxlint binary, runs your
plugin over that, and maps every diagnostic back to the bytes you wrote. It
costs one extra parse per `.tsui` file and says so on stderr each time.
`require-keyed-map` looks for a `.map()` call, and `src/TaskList.tsui` has an
`@for` block, so the rule runs there and finds nothing.

Set `settings.oxcTsui.jsPluginsOnTsui` to `false` and the `.tsui` half refuses
out loud with exit 2 instead, rather than dropping your rule quietly.

The same config also runs the same plugin in an editor. Open one of these files
with the official OXC extension and your rule is a squiggle beside the built-in
ones, at the positions `oxlint` reports. Your rule sees `context.filename` as
the mirror path there too, and the language server logs the extra parse once per
session.

## `vite-plus/`: the fresh-scaffold walkthrough

It is the same Oxlint route as above, in the shape a real Vite+ app has.

| File | What it is |
| --- | --- |
| `house-rules.mjs` | The plugin. One rule, `no-inline-style-object`, keyed on `JSXAttribute`. |
| `.oxlintrc.json` | One **top-level** `jsPlugins` entry and one rule. No `overrides` block, on purpose. |
| `src/Greeting.tsui` | A TSUI component with an inline `style` object on line 5, column 9. |
| `src/Panel.tsx` | An ordinary React component with the same problem on line 2, column 19. |
| `vite.config.ts` | The scaffold's config after the one edit `vp lint` needs: the plugin added to `lint.jsPlugins` and `lint.rules`. `lint.options` stays exactly as the scaffold wrote it. |

No `overrides` block is needed: one top-level `jsPlugins` declaration serves a
mixed batch of `.tsui` and `.tsx`.

## ESLint: for a rule that must visit authored TSUI nodes

Your rule sees the projection above, in which `@if` and `@for` have already
become ordinary `if` and `for`. A rule keyed on `JSXIfExpression` or
`JSXForExpression` therefore cannot fire on that route. That is what the rest of
this directory is for.

`tsui-eslint-parser.mjs` adapts the parser to the public `parseForESLint`
contract. It supplies authored ranges and locations, comments, parser services,
and visitor keys including `JSXIfExpression`, `JSXForExpression`, and the other
TSUI nodes. `demo-lint-plugin.mjs` is the plugin that visits them, and
`eslint.config.mjs` wires the two together.

The files here import the parser as `../../packages/toolchain/dist/parser.js`
so the repository's own tests can load them without an install. In your own
project, import `@markless/oxc/parser` instead; both are the same module.

The parser API does not expose tokens yet, so this is deliberately an AST-only
prototype. Rules using `SourceCode` token methods need a real authored token
stream first. Framework-aware scope semantics also need a static scope contract
instead of assuming every custom node behaves like ordinary ESTree.

## Vite: reading the authored AST during a build

Vite plugins cannot replace Rolldown's parser or return a custom AST. They can
transform custom files, and Vite officially recommends that approach for custom
file types. The `withTsuiParser` helper in `tsui-parser-service.mjs` therefore
runs a pre-transform service before the framework compiler, parses the raw
`.tsui` once, and retains that authored AST for other plugins in the same Vite
process. `vite-demo-lint.mjs` is the consumer.

```js
import { defineConfig } from "vite";
import { yourTsuiPlugin } from "./your-tsui-plugin.mjs";
import { withTsuiParser } from "./tsui-parser-service.mjs";
import { tsuiDemoLint } from "./vite-demo-lint.mjs";

export default defineConfig({
  plugins: [
    withTsuiParser(yourTsuiPlugin(), (parser) => tsuiDemoLint(parser)),
  ],
});
```

The order is parser service, parser-aware consumers, then the existing framework
transform. Rolldown still parses the framework plugin's generated JavaScript,
and the service does not patch or replace Vite internals. `withTsuiParser` is
not exported by the `@markless/oxc` package, so this is a source-local proof rather
than an installable API.

## The upstream draft

A draft upstream change,
[oxc-project/oxc#24262](https://github.com/oxc-project/oxc/pull/24262), adds
ESLint-compatible `overrides[].languageOptions.parser` to Oxlint. As of
2026-07-24 it is still a Draft. When that contract lands, the adapter shape
above fits the proposed configuration:

```jsonc
{
  "overrides": [
    {
      "files": ["**/*.tsui"],
      "languageOptions": {
        "parser": "./tsui-eslint-parser.mjs"
      },
      "jsPlugins": ["./demo-lint-plugin.mjs"],
      "rules": {
        "tsui-demo/require-keyed-for": "error"
      }
    }
  ]
}
```

That syntax is not valid released Oxlint configuration. It is exercised by the
VS Code demo in `examples/vscode-lints` against a local build of the draft:
`scripts/oxlint-custom-parser-lsp-proxy.ts` forwards the official OXC
extension's LSP stream to draft Oxlint and dynamically registers `.tsui`
document sync and pull diagnostics, and `tsui-demo/no-tsui-if` appears as an
`oxc` editor diagnostic. No companion VS Code extension is involved. The
broader [Oxlint language-plugins RFC](https://github.com/oxc-project/oxc/discussions/21936)
is the production-grade destination for cached parsing, typed visitor schemas,
faithful virtual TS, source mappings, and type-aware rules.

Running your Oxlint plugin on `.tsui` ships today, through the projection route
above, and it ships in the editor as well as on the command line. The native
`oxc-tsui-lsp` is still Rust and still executes no JavaScript itself: it
projects the buffer and borrows one Node.js host per workspace, started only
when the config declares `jsPlugins`, to run the published Oxlint binary over
that projection. What still waits on released upstream custom-parser support is
a rule that visits authored TSUI node types inside Oxlint itself.
