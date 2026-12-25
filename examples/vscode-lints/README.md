# VS Code lint demo

This workspace intentionally contains five native Oxlint findings in
`LintDemo.tsui`: `no-var`, `no-unused-vars`, `no-console`, `eqeqeq`, and
`no-debugger`. It also runs the real JavaScript plugin in
`../custom-js-plugins/demo-lint-plugin.mjs`; its `tsui-demo/no-tsui-if` rule
visits the authored `JSXIfExpression` and warns on the `@if` block at line 9.

To see the custom JavaScript rule with only the official OXC extension:

1. Open `examples/vscode-lints` as the VS Code workspace.
2. Install or enable `oxc.oxc-vscode`.
3. Open `oxlint-custom-parser.json` once to activate the official extension,
   then open `LintDemo.tsui`.

Hover the yellow squiggle under `@if` to see
`tsui-demo(no-tsui-if): Demo rule: prefer a declarative component over this
TSUI @if block.`

Be precise about who does what here. The official OXC extension is only the
**client**: it displays diagnostics and starts a language server. It does not
run your JavaScript rule. It launches the workspace-local
`oxlint-custom-parser-lsp.mjs`, which forwards to a local build of the
custom-parser Oxlint **draft** and dynamically registers `.tsui` document
synchronization and pull diagnostics. The draft Oxlint is what parses `.tsui`
(through the `parseForESLint` adapter) and runs the `tsui-demo/no-tsui-if`
rule.

The OXC-for-TSUI companion is not installed in the retained custom-plugin
editor test. It remains optional for the five native diagnostics, TSUI
formatting, and the validated `no-var` quick fix. To see those additional
features from the repository root, run **TSUI: lint demo** with F5.

This checkout points the launcher at
`target/oxlint-custom-parser/cli.js`, a local build of the upstream
custom-parser draft. Released Oxlint does not accept this parser configuration
yet. The Markless extension remains recommended for TSUI syntax highlighting
and language features.
