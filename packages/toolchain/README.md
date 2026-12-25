<p align="center">
  <a href="https://github.com/compiled-run/oxc">
    <img alt="OXC for TSUI" width="600" src="https://raw.githubusercontent.com/compiled-run/oxc/HEAD/.github/assets/readme-hero.png">
  </a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@markless/oxc"><img alt="npm version" src="https://img.shields.io/npm/v/@markless/oxc"></a>
  <a href="https://nodejs.org/en/about/previous-releases"><img alt="supported Node.js versions" src="https://img.shields.io/node/v/@markless/oxc"></a>
  <a href="https://github.com/compiled-run/oxc/actions/workflows/ci.yml"><img alt="CI status" src="https://github.com/compiled-run/oxc/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://discord.gg/HCYpT5QHQR"><img alt="Discord" src="https://img.shields.io/badge/Discord-Join%20the%20community-7289da?logo=discord&logoColor=white"></a>
  <a href="https://github.com/compiled-run/oxc/blob/HEAD/LICENSE"><img alt="MIT license" src="https://img.shields.io/npm/l/@markless/oxc"></a>
</p>

The official OXC integration for TSUI. `@markless/oxc` gives you three tools for
`.tsui` files:

- a **linter**, which warns you about likely mistakes before you run your code
- a **formatter**, which fixes spacing and punctuation so every file matches
- a **parser**, which reads a file into a form your own tools can work with

A `.tsui` file is TypeScript with HTML-like markup in it, plus blocks like `@if`
and `@for` for showing something only sometimes, or once per item in a list.
[OXC](https://oxc.rs) is a set of fast tools for JavaScript and TypeScript,
written in Rust. This package teaches them to read `.tsui` too.

_OXC for TSUI is the official OXC integration maintained by the TSUI project._

[**Docs**](https://github.com/compiled-run/oxc) &nbsp;·&nbsp; [**Getting started**](https://github.com/compiled-run/oxc/guide/getting-started) &nbsp;·&nbsp; [**Playground**](https://github.com/compiled-run/oxc/playground)

## Install

```sh
npm install --save-dev @markless/oxc
```

That is the whole setup, for the command line and for your editor. You get
`oxlint` and `oxfmt`, the real [OXC](https://oxc.rs) commands, now able to read
`.tsui`, with no config file, no ignore file, and no install script. [Vite+ needs
one more command](https://github.com/compiled-run/oxc/guide/getting-started#try-it-with-vite).

You do not need Rust installed: the install downloads a ready-built program for
your machine, one of eight published for macOS, Linux, and Windows. See
[Platform support](https://github.com/compiled-run/oxc/reference/platform-support).

## Usage

```sh
npx oxlint src/Cart.tsui        # Lint the file.
npx oxfmt --check src/Cart.tsui # Show what formatting would change.
npx oxfmt --write src/Cart.tsui # Apply it.
```

Always give these commands a path. A bare `npx oxlint` also checks
`node_modules`, and `--fix` (the flag that lets `oxlint` edit your files) will
rewrite files in there.

Your `.js`, `.jsx`, `.ts`, and `.tsx` files go straight to OXC, exactly as they
would without this package. Only `.tsui` files do anything TSUI-specific.

## What works today

These are the TSUI blocks the linter and formatter understand: `@{` blocks,
`@if` / `@else if` / `@else`, `@for` / `@empty`, `@switch` / `@case` /
`@default`, `@try` / `@pending` / `@catch`, tags whose name is an expression,
`<{expression}>`, and plain `<style>` blocks
([TSUI syntax](https://github.com/compiled-run/oxc/guide/tsui-syntax) shows each one). Anything
outside that list **fails closed**: the command stops and says what it found and
where, rather than guessing and maybe producing wrong output.

**This package compiles nothing.** It never builds or runs your app. Turning
`.tsui` into something a browser can run is your framework's TSUI plugin's job,
such as `@tsrx/vite-plugin-react`. See
[tsrx.dev/getting-started](https://tsrx.dev/getting-started). Without one, your
build tool reads `.tsui` as plain TypeScript and stops at the first `@{`.

## In your editor

Install the official OXC extension, `oxc.oxc-vscode`. With `@markless/oxc` in the
project there is nothing else to install or configure, and your editor
underlines the same problems the terminal reports. One catch: the TSUI
toolchain's own extension owns `.tsui`, and the OXC extension lists no
activation event for it, so it does not start on its own. Open any JavaScript,
TypeScript, or JSON file in the project once, and `.tsui` works for the rest of
the session. See the [editor guide](https://github.com/compiled-run/oxc/integrations/editor).

## Using it from your own code

```js
import { parseSync } from "@markless/oxc/parser";
import { defineConfig } from "@markless/oxc/lint";
import { format } from "@markless/oxc/format";
```

The parser hands back the structure of your file and the formatter hands back
tidied text, so you can build your own tools on the same reader the commands
use. [Parsing](https://github.com/compiled-run/oxc/guide/parsing) has the shape it returns.
None of these compiles `.tsui` either; that stays your framework's TSUI
plugin's job.

Framework compilers that currently call `@tsrx/core`'s parser can use the
compatibility facade from the same package:

```js
import { parseModule } from "@markless/oxc/tsui-core-compat";
```

It preserves TypeScript fields and supplies the source locations, directive
keyword origins, comments, and complete scoped-CSS tree expected by
`@tsrx/core` consumers.

## Your own JavaScript lint plugins

A plugin listed in `jsPlugins` runs on `.tsui` from the `oxlint` command and
inside your editor, but it sees a translated copy of your file rather than the
TSUI you wrote, so each `.tsui` file is read once more. The command and the
editor both say when they have done that, and
`settings.oxcTsui.jsPluginsOnTsui: false` turns it off.

`oxc-tsui-lint`, the standalone Rust command, has no Node.js to run a plugin in,
so it refuses `jsPlugins` and names `oxlint` as the command that can.
`@markless/oxc/lint/plugins-dev` is for *writing* a plugin, since it re-exports the
`RuleTester` from `oxlint`. See [Custom JavaScript
plugins](https://github.com/compiled-run/oxc/integrations/custom-js-plugins).

## Documentation

- [Getting started](https://github.com/compiled-run/oxc/guide/getting-started): install, first file, first run.
- [Configuration](https://github.com/compiled-run/oxc/integrations/configuration): every supported setting.
- [CLI reference](https://github.com/compiled-run/oxc/reference/cli): commands, flags, and exit codes.
- [Platform support](https://github.com/compiled-run/oxc/reference/platform-support): which of the eight published platforms are tested on every change.
- [Limitations](https://github.com/compiled-run/oxc/reference/limitations): what is not claimed yet.
- [Provider protocol](https://github.com/compiled-run/oxc/architecture/provider-protocol): the `oxc.provider` block, what reads it today, and how a plain install reaches released hosts.

`@markless/oxc` is the only package to depend on. The eight `@markless/oxc-*`
packages are platform binaries in `optionalDependencies`, and you never name one
yourself.

## License

[MIT](https://github.com/compiled-run/oxc/blob/HEAD/LICENSE).
