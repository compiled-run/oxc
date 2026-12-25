---
title: Editor integration
description: Native formatting, lint diagnostics, and validated quick fixes for TSUI in Visual Studio Code.
---

# Editor integration

Install `@markless/oxc` in your project and the official OXC extension in your
editor. There is no TSUI-specific extension to add and no fork to install. There
is no setup command either, unless the project is on Vite+ or also declares
`oxlint` itself; then there is exactly one.

<!-- extension:oxc -->

The extension starts your project's `oxlint --lsp`, and `@markless/oxc` uses that one
process as a narrow multiplexer: `.tsui` traffic goes to its native server, and
ordinary JavaScript and TypeScript keep going to official Oxlint. [Your own
Oxlint JavaScript rules](#your-own-javascript-rules-in-the-editor) show up as
squiggles too.

Two things to know before you start:

- **It does not wake up on a `.tsui` file.** Open any JavaScript, TypeScript, or
  JSON file once per session, and `.tsui` is served from then on.
  [Why](#what-a-plain-install-actually-covers).
- **In a Vite+ project, or a project that also declares `oxlint` directly,
  the extension's usual lookup does not reach this package**, so it needs one
  setup command.
  [Which one](#in-a-vite-project-setup-writes-oxcpathoxlint).

Syntax highlighting and IntelliSense for `.tsui` are a different job, which this
package does not do. A separate extension will provide them:

<!-- extension:tsui -->

## Setup

1. Install the official OXC extension, `oxc.oxc-vscode`.
2. Add `@markless/oxc` to the project.
3. If `oxlint` is also a direct dependency of the project, run
   `npx oxc-tsui setup` once and reload the window. That package keeps the
   `oxlint` command, so without this step the extension starts your official
   Oxlint, which serves no `.tsui`, and says nothing. A direct `oxfmt` alone
   does not affect the editor.
   [Why](#in-a-vite-project-setup-writes-oxcpathoxlint).
4. Open a JS, TS, or JSON file once, so the extension starts.
5. Open a `.tsui` file. Diagnostics, formatting, and quick fixes come through
   the official client.

To format on save, make the extension the default formatter for the `tsui`
language id. An extension that adds highlighting for `.tsui` may register its own
id instead; use whichever the file shows in the status bar:

```json
{
  "[tsui]": {
    "editor.defaultFormatter": "oxc.oxc-vscode",
    "editor.formatOnSave": true
  }
}
```

`editor.defaultFormatter` matters when a `.tsui` buffer has more than one
formatter offering to serve it. With only the official extension installed there
is one provider and you can leave the key out.

Settings come from your normal `.oxlintrc.json` and `.oxfmtrc.json`. Note that
`.tsui` formatting is served by the **linter** binary, on the same `oxlint --lsp`
connection the diagnostics come from, so `oxc.enable.oxfmt` and `oxc.path.oxfmt`
change nothing about `.tsui`. Formatting a `.tsui` file keeps working with
`oxc.enable.oxfmt` set to `false`.

## What "a plain install" actually covers

The official extension shipped before `.tsui` existed, so it lists no
activation event for the file type, and it picks the documents it serves from a
fixed internal list rather than from a public API. That is just what an editor
extension looks like before a new file type shows up. So opening a `.tsui` file
on its own does not wake OXC's client.

Open any JavaScript, TypeScript, or JSON file once. `.tsui` is then served for
the whole session, whatever language id it has, because the registrations match
file names.

That one extra step is the whole gap, and everything after it is already wired.
The extension finds this package because it declares a command named `oxlint`.
The `oxc.provider` block it also declares is [our own proposal, which no
released tool reads yet](/architecture/provider-protocol). OXC's
[Language Plugins RFC](https://github.com/oxc-project/oxc/discussions/21936) is
the discussion where a general answer to the extra step and the multiplexer
would come from, and it is unmerged.

## What a session looks like

Here is the whole flow from a keystroke to a squiggle. Select any node to
read what it does, or step through the buttons:

<!-- diagram:editor-session -->

And here is that session as you would actually see it. Press Play, or step
through the stages yourself. Hover the squiggles: those are the real
diagnostics the server publishes.

<!-- editor-replay -->

## What the server provides

One long-lived native process provides:

- live diagnostics on unsaved buffers, mapped to your original TSUI positions;
- Oxfmt-backed whole-document formatting;
- quick fixes, but only with an exact mapping onto your code and a clean
  reparse;
- your own Oxlint JavaScript plugin rules, when `.oxlintrc.json` declares
  `jsPlugins`; and
- opt-in type-aware diagnostics through TypeScript-Go.

Everything runs on the in-memory buffer, and code actions never touch disk.
Broken syntax publishes a `parse-error` rather than stale results, formatting it
returns no edit, and the next valid edit restores normal diagnostics.

The folder you open does not need a `package.json`. From 0.25.0, when there is
none at or above it, for example a parent folder holding `frontend/` and
`backend/`, the server uses the project that installed `@markless/oxc` and logs a
line naming that project.

## Your own JavaScript rules in the editor

If your `.oxlintrc.json` declares `jsPlugins`, those rules run on `.tsui` in the
editor as well as on the command line, at the same positions, with nothing extra
to configure:

```json
{
  "jsPlugins": ["./oxlint-demo-plugin.mjs"],
  "rules": {
    "tsui-demo/require-keyed-map": "error"
  }
}
```

Open a `.tsui` file and your rule is a squiggle, next to the built-in Rust ones.
The [custom JavaScript plugins guide](/integrations/custom-js-plugins) is the
tutorial. Two things are specific to the editor.

**It costs one extra parse of each `.tsui` file the server lints.** The native
server is Rust with no Node.js runtime, so it hands the TSX copy of your buffer
to a small Node.js host, runs the published Oxlint binary over it, and maps the
diagnostics back. That happens on open, on change, and on save. The host starts
once per workspace, only when your config declares `jsPlugins`, and the server
says so once in its output log, naming the key that turns it off:

```json
{
  "settings": {
    "oxcTsui": {
      "jsPluginsOnTsui": false
    }
  }
}
```

With that set, your plugins keep running on ordinary files and `.tsui` publishes
one `lint-unavailable` diagnostic explaining why, rather than going quiet.

**Your rule sees the copy, not what you wrote.** `context.filename` is the
mirror path ending in `.tsui.tsx`, and `@if` and `@for` reach your rule as
ordinary `if` and `for`, though the squiggle still lands on your file. See [what
your rule
sees](/integrations/custom-js-plugins#what-your-rule-sees-on-tsui). If the lane
cannot start, or a rule throws, the built-in diagnostics still publish and a
`js-plugins-unavailable` warning carries the reason: fewer rules running is
never silent.

## In a Vite+ project, `setup` writes `oxc.path.oxlint`

The extension finds its linter by looking for `oxlint` in `node_modules`. In a
Vite+ project that lookup does not reach this package: under pnpm it lands on
Vite+'s own wrapper, which knows nothing about `.tsui`, and a measured npm Vite+
tree had no `node_modules/.bin/oxlint` entry at all. Either way you would get no
`.tsui` diagnostics and no error explaining why.

A project that declares the official `oxlint` package itself is the same shape.
That package owns the `oxlint` command, under pnpm it owns
`node_modules/.bin/oxlint` too, and the extension starts it: ordinary files are
served, `.tsui` is not, and nothing says why. The same `setup` command is the
fix. With the key written, the extension starts this package's launcher, which
keeps your own Oxlint as the server for ordinary files, the exact version you
pinned, and routes `.tsui` to the native server. `oxc-tsui status` reports
`oxlint: collision` in that layout and explains it.

`oxc-tsui setup` handles it by merging one key into your `.vscode/settings.json`:

```json
{
  "oxc.path.oxlint": "node_modules/@markless/oxc/bin/oxlint"
}
```

Reload the window afterwards. Everything else in the file is preserved, a value
you set yourself is reported rather than overwritten, and `oxc-tsui remove`
takes back only that key. [The Vite+
page](/guide/getting-started#if-something-goes-wrong)
has the full rules.

That relative value is what the editor spawns, exactly as written, with nothing
else to add: no absolute path and no `oxc.useExecPath`.

Outside Vite+ the ordinary lookup usually finds this package on its own, and
then nothing is written. `status` only calls that `unnecessary` once it has
checked it. The extension searches each folder you open for its own
`node_modules/.bin/oxlint` before it looks anywhere else, so `status` replays
that search from your project root and from every folder above it that looks
like a workspace root. If one of them would run a different `oxlint`, the slot
is reported `inert (editor)` instead, naming the folder, the file that made it
look like a workspace root, and the binary it would run. That is the same report
you get for a key that was written into a folder nothing opens, and it has the
same two fixes: open your project folder, or name the folder you do open with
`oxc-tsui setup --workspace-root <directory>`.

### When the key does not take effect

The key is one line, and four separate things can stop it working. `status`
calls the first case `inert (editor)` and the third `unresolvable (editor)`,
because a report that says `active` for wiring it cannot prove is the silence
this key exists to end.

<!-- chooser -->

| What did you see? | What it means |
| --- | --- |
| Works in one project, not the one next to it | VS Code reads `.vscode/settings.json` only from the folder you opened as the workspace root, never from a subfolder of it. `setup` writes at your project root, meaning the nearest `package.json`, so in a monorepo you opened at the top, the key sits in a folder nothing reads. Open the project folder itself, or write the key at the folder you do open with `oxc-tsui setup --workspace-root <directory>`. `setup` and `status` name each candidate root above your project and the file that made it a candidate. |
| A multi-root workspace changed nothing | Adding the folder to a multi-root workspace does not rescue the key, because `oxc.path.oxlint` is a **window**-scoped setting. The extension reads one value for the whole window, so a value scoped to one folder of a multi-root workspace is never consulted. A relative value is resolved against the window's **first** folder, no matter which folder the file you are editing lives in. |
| The path looks right, nothing resolves | Setting the key turns auto-detection off completely, and there is no fallback: if the file it names is missing, the extension looks nowhere else. A wrong value is worse than no value. The extension also rejects a value containing `..` or a shell metacharacter such as `$`, `&`, `;`, `<`, `>`, `!`, `%`, `^`, a backtick, or a vertical bar. |
| Restricted Mode, no `.tsui` squiggles | An untrusted window ignores the key: the extension is handed an empty string instead of your value, and no `.tsui` diagnostic arrives. Trust the folder and reload. |

## Test it from source

There is no separate language-server executable to build. `crates/oxc_tsui_cli`
produces one binary, and its `lsp` subcommand serves an editor.

```sh
pnpm run build:native
pnpm run test:editor
pnpm run test:plugins
pnpm run test:editor:official-toolchain
pnpm run benchmark:editor
```

`test:plugins` is the one that covers the JavaScript plugin lane. It drives a
real user plugin over a real `.tsui` file twice, once through `oxlint` and once
through the language server, and fails if the two disagree about a position.

There is a second, source-only stack that hands your rule the authored TSUI tree
instead of the copy, with `JSXIfExpression` and `JSXForExpression` intact. It
depends on an unmerged Oxlint draft built locally, so it is a proof rather than
a product path. [Custom JavaScript plugins](/integrations/custom-js-plugins)
documents it.
