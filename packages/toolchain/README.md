# @markless/oxc

TSUI is TypeScript with user interface elements.

This package gives you three tools for `.tsui` files, built on [OXC](https://oxc.rs):

- a **linter**, which warns you about likely mistakes before you run your code
- a **formatter**, which fixes spacing and punctuation so every file matches
- a **parser**, which reads a file into a form your own tools can work with

## Install

The package is not on npm yet. When it is, installing it will download one ready-built program for your computer, one of eight for macOS, Linux and Windows. You will need Node.js 20.19 or newer (in the 20 line) or 22.12 or newer.

The guide and the playground are for [oxc.markless.dev](https://oxc.markless.dev), which is not online yet.

## Use

Save this as `src/Cart.tsui`. `var total` and `debugger` are there to give the linter something to report.

```tsx
export function Cart({ items }: Props) @{
  var total = 0;
  debugger;

  <section class="cart">
    @if (items.length > 0) {
      @for (const item of items; key item.id) {
        <Row item={item} />
      }
    } @else {
      <Empty />
    }
  </section>
}
```

```sh
npx oxlint src/Cart.tsui        # check the file for mistakes
npx oxfmt --check src/Cart.tsui # show what would be tidied up
npx oxfmt --write src/Cart.tsui # tidy it up
```

Give `oxlint` a path. Without one it also checks `node_modules`.

Your `.js`, `.ts`, `.jsx` and `.tsx` files go to OXC just as they would without this package.

To read a file yourself:

```js
import { parseSync } from "@markless/oxc/parser";
```

`@markless/oxc/format` gives you `format`, and `@markless/oxc/lint` gives you `defineConfig`.

Vite+ needs one more command after each install, `npx oxc-tsui setup`. It lets `vp lint` and `vp fmt` read `.tsui`. `npx oxc-tsui remove` takes it back.

## Good to know

- Syntax the tools do not know stops the command with the place it was found. They never guess.
- CSS inside a `<style>` element is left as written.
- This package does not build or run your app.

In VS Code, install the OXC extension, `oxc.oxc-vscode`.

## Other frameworks

TSUI is made for Markless today. If you'd like to build your own framework on it, [open an issue](https://github.com/compiled-run/oxc/issues). I'm happy to make it a shared standard.

## License

[MIT](https://github.com/compiled-run/oxc/blob/main/LICENSE). The licenses of the code this package builds on are in [THIRD_PARTY_NOTICES.md](https://github.com/compiled-run/oxc/blob/main/THIRD_PARTY_NOTICES.md).

## Where TSUI comes from

TSUI is derived from TSRX, as it was in December 2026, and keeps its TypeScript-based syntax.
