# website-oxc

The root of the site for https://oxc.markless.dev. The pages and the generator are in
[`../docs`](../docs); this folder holds only the build command and the headers.

```sh
pnpm install --ignore-scripts
pnpm run docs:build    # writes docs/dist
pnpm run docs:serve
```

Nothing deploys the site yet, and `vercel.json` keeps automatic deploys off.

## The playground

The playground runs the real linter and formatter in the browser as WebAssembly.
`pnpm run docs:wasm` builds that engine; it needs Rust and the
`wasm32-wasip1-threads` target. CI builds it and checks the site with it. Without
it the site still builds, and the playground shows a static preview.

`../scripts/fetch-docs-wasm.ts` can download a prebuilt engine for a builder that
has no Rust. It reads `wasm-pin.json` here, which does not exist yet, so today it
does nothing.
