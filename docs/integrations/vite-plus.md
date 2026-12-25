---
title: Walkthrough (Vite+)
description: From an empty folder to a .tsui file caught by a lint rule you wrote.
---

# Walkthrough (Vite+)

Markless builds and runs `.tsui`, so `vp build` and `vp dev` use that, not this
package. `@markless/oxc` does the other job, checking your code rather than
running it, so `vp lint`, `vp fmt`, and `vp check --fix` read `.tsui` instead of
skipping past it.

Five steps, one command each. They are tested on Vite+ 1.5.1 and 1.10.0. Vite+
1.x needs Node 22.18 or later, although `@markless/oxc` on its own still runs on
Node 20.19.

## 1. Get the `vp` command

`vp` is the Vite+ command line, and it ships in the `vite-plus` package. Install
it in an empty folder, since step 2 creates the project inside it. Do not reach
for `npx vp`: `vp` on npm is somebody else's package.

<!-- pm-install -->
```sh
mkdir tsui-vp-demo && cd tsui-vp-demo
npm install vite-plus
export PATH="$PWD/node_modules/.bin:$PATH"
```

Keep the `export`. `vp create` calls `vp` again by bare name, so without it you
get a scaffolded app and no `node_modules`.

## 2. Make a project to lint

```sh
vp create vite --no-git --no-agent --no-editor --no-interactive --approve-builds \
  -- my-app --template react-ts --no-eslint
cd my-app
```

The template only gives you a TypeScript project with Vite+ set up. It knows
nothing about `.tsui` yet.

## 3. Add the linter

```sh
vp install -D @markless/oxc@latest oxlint-tsgolint@latest
```

`vp install`, not `npm install`: inside a Vite+ project your own package manager
often refuses to run at all.
[`EBADDEVENGINES`](#when-something-goes-wrong) is why.

Two packages:

- **[`@markless/oxc`](https://github.com/compiled-run/oxc "brand:oxc-tsui")** is
  this package, and it is what teaches `oxlint` and `oxfmt` to read `.tsui` at
  all.
- **[`oxlint-tsgolint`](https://github.com/oxc-project/tsgolint "brand:oxc")** is
  the type-aware lint engine a `vp create` project turns on. `@markless/oxc`
  speaks one protocol version, and [a mismatch](#when-something-goes-wrong)
  stops `.tsui` linting.
One command, not two: step 4 writes inside `node_modules`, and anything
installed after it quietly undoes what it did.

## 4. Run `setup`

```sh
vp exec oxc-tsui setup
```

Vite+ finds its linter and formatter by package name, and `setup` puts
`@markless/oxc` in those two slots. It reports what it did:

<!-- setup-report -->
```text
- oxc-parser: active
- oxlint: active
- oxfmt: active
- oxc.path.oxlint: unnecessary (editor)
```

Run this after every install, never before one. If an install does land on top
of it, see [when something goes wrong](#when-something-goes-wrong).

## 5. Add a `.tsui` file and lint it

Five files: two components, a lint rule of your own that catches both, and the
two config files that point at it. `tar` only writes them, nothing is executed,
and every one of them is listed below:

```sh
curl -sL https://github.com/compiled-run/oxc/archive/refs/heads/main.tar.gz \
  | tar -xz --strip-components=4 oxc-main/examples/custom-js-plugins/vite-plus

vp lint
```

<!-- filetree:examples/custom-js-plugins/vite-plus -->

A working setup reports your own rule twice, once from each component:

<!-- terminal-demo:custom-plugins-vp-cli -->

The `.tsui` line is the one that proves it: without `@markless/oxc` that file is not
linted at all. If only the `.tsx` line appears, see [`vp lint` reports `.tsx` and
skips `.tsui`](#when-something-goes-wrong).

The five files live in
[`examples/custom-js-plugins/vite-plus`](https://github.com/compiled-run/oxc/tree/main/examples/custom-js-plugins/vite-plus),
where CI runs four of them on every change. [Custom JavaScript
plugins](/integrations/custom-js-plugins#in-a-vite-project) builds them up one
at a time.

<!-- details:Why the recording runs oxlint rather than vp lint -->

Recordings on this site are captured when the site is built, and that build has
no Vite+ in it, so the run above calls `@markless/oxc`'s own `oxlint` on the same
files instead. `vp lint` reaches the same linter through Vite+ and prints the
same two diagnostics at the same positions. That was measured on a real
scaffold; it is just not something the build can record for you.

<!-- /details -->

## 6. Make the editor agree

One thing is left. Install the official OXC extension, if you did not do so in
[Getting Started](/guide/getting-started#in-your-editor). That is what gives `.tsui` diagnostics,
formatting, and quick fixes:

<!-- extension:oxc -->

One catch: it does not start on a `.tsui` file. Open any JavaScript, TypeScript,
or JSON file once, and `.tsui` works for the rest of the session.

Syntax highlighting and types are a different job, which `@markless/oxc` does not
do. A separate extension will provide them:

<!-- extension:tsui -->

[The editor page](/integrations/editor) covers the extension in full.

The `setup` report back in step 4 says `unnecessary (editor)` because this
walkthrough's tree needs no setting at all. `setup` checks that rather than
assuming it: it replays the extension's own lookup from `my-app` and from every
folder above it that looks like a workspace root, and if one of them would run a
different `oxlint` the report says `inert (editor)` and names it. When `setup`
does write `oxc.path.oxlint`, open the folder holding that
`.vscode/settings.json`, meaning `my-app` itself: VS Code reads the file only
from the folder you open, so opening a folder above it makes the key inert and
`status` says so. [When the key does not take
effect](/integrations/editor#when-the-key-does-not-take-effect) has the rest.

## Adding this to a project you already have

If your project is not on Vite+ yet, these two lines add Vite+ and this package,
and the walkthrough above is the rest:

<!-- pm-install -->
```sh
npm install --save-dev vite-plus @markless/oxc@latest
npx oxc-tsui setup
```

If it is already a Vite+ project, use `vp install -D` and `vp exec` instead.

## When something goes wrong

Three things go wrong often enough to name. Pick what you saw rather than
reading all three.

<!-- chooser -->

| What did you see? | What it means |
| --- | --- |
| `EBADDEVENGINES` | A `vp create` scaffold pins the exact version of whichever package manager made it, in `devEngines`, and a switcher like fnm or nvm makes it easy to be on a different one. Installs and `npx` in that directory then stop before doing anything. `onFail: "download"` reads like it should fetch the right version; it does not. Use `vp install` and `vp exec` rather than your own manager: they run against the manager Vite+ manages, so the pin is always satisfied. |
| `vp lint` reports `.tsx` and skips `.tsui` | This package speaks one `oxlint-tsgolint` protocol version and refuses the rest, so your ordinary files keep linting while your `.tsui` files quietly stop. The last line of the run names both versions: `unsupported tsgolint version <theirs>; OXC for TSUI requires oxlint-tsgolint <ours> for protocol v2`. Install the version it names, in the same `vp install` as `@markless/oxc` and before `setup`. |
| `refusing to replace unowned package slot(s)` | An install landed after `setup` and rewrote `node_modules`, taking the slots with it. `setup` will not silently reclaim a slot it no longer owns, and installing on top of the old tree does not free it. Rebuild the tree with `rm -rf node_modules`, then `vp install`, then `vp exec oxc-tsui setup`. An official `oxlint` or `oxfmt` you declare yourself is never refused: it is reported as `collision`, left alone, and `setup` goes on to write the editor slot. |
