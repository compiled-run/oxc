import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import test from "node:test";
import {
  CAPABILITY_NAMES,
  ProviderProtocolError,
  RESERVED_EXTENSIONS,
  dependencyNames,
  discoverProviders,
  extensionOf,
  findProjectRoot,
  hasProviderErrors,
  providerExtensions,
  resolveCapability,
} from "../../packages/toolchain/dist/provider-resolve.js";

const root = resolve(import.meta.dirname, "../..");
const resolverSource = join(root, "packages/toolchain/dist/provider-resolve.js");
const resolverTypes = join(root, "packages/toolchain/dist/provider-resolve.d.ts");

/**
 * A virtual absolute path spelled the way this host spells absolute paths.
 *
 * The fixtures below describe a module map with POSIX paths, but discovery
 * normalises the project root it is handed through `path.resolve`, and it
 * derives capability paths with `path.resolve` too. On Windows that turns
 * `/workspace/app` into `D:\workspace\app` (the drive of the current working
 * directory), so a fixture keyed on the unqualified spelling is never found and
 * every capability path gains a drive the expectation lacks. Anchoring both
 * sides with the same `path.resolve` the resolver itself uses keeps one
 * spelling in play, so the assertions stay exact equality on whole paths.
 */
function virtualPath(path) {
  return resolve(path);
}

const VIRTUAL_STORE = virtualPath("/virtual-store");

/**
 * A host-shaped module map. Packages deliberately do not live under
 * `<root>/node_modules`, so a resolver that guessed physical paths instead of
 * honoring the injected resolution would fail every assertion below. This is
 * the same shape a Yarn PnP host supplies through `pnp.resolveRequest`.
 */
function virtualHost({ project, packages, ancestors = {} }) {
  const files = new Map();
  const modules = new Map();
  const resolutions = [];
  const reads = [];

  files.set(join(project, "package.json"), JSON.stringify(packages.root ?? {}));
  for (const [path, manifest] of Object.entries(ancestors)) {
    files.set(virtualPath(path), JSON.stringify(manifest));
  }
  for (const [name, entry] of Object.entries(packages.installed ?? {})) {
    const location = join(VIRTUAL_STORE, name.replace("/", "+"));
    const manifestPath = join(location, "package.json");
    files.set(manifestPath, JSON.stringify(entry.manifest));
    const issuer =
      entry.issuer === undefined ? join(project, "package.json") : virtualPath(entry.issuer);
    modules.set(`${issuer}\0${name}/package.json`, manifestPath);
    for (const [subpath, target] of Object.entries(entry.exports ?? {})) {
      const file = join(location, target);
      files.set(file, "");
      modules.set(`${issuer}\0${subpath === "." ? name : `${name}/${subpath}`}`, file);
    }
  }

  return {
    resolutions,
    reads,
    resolve(request, issuer) {
      resolutions.push({ request, issuer });
      const resolved = modules.get(`${issuer}\0${request}`);
      if (resolved === undefined) {
        throw new Error(`cannot resolve ${request} from ${issuer}`);
      }
      return resolved;
    },
    readFile(path) {
      reads.push(path);
      const contents = files.get(path);
      if (contents === undefined) return Promise.reject(new Error(`no such file ${path}`));
      return Promise.resolve(contents);
    },
  };
}

function provider(id, extensions, extra = {}) {
  return {
    name: extra.name ?? `${id}-provider`,
    version: "1.0.0",
    oxc: {
      provider: {
        protocol: extra.protocol ?? 1,
        id,
        languages: [{ id, extensions, capabilities: extra.capabilities ?? {} }],
      },
    },
    ...extra.manifest,
  };
}

function fixture(installed, options = {}) {
  const project = virtualPath("/workspace/app");
  const host = virtualHost({
    project,
    packages: {
      root: { name: "app", dependencies: options.dependencies ?? {}, ...options.root },
      installed,
    },
    ancestors: options.ancestors,
  });
  return { project, host };
}

test("the resolver carries no knowledge of any individual provider", async () => {
  for (const path of [resolverSource, resolverTypes]) {
    const source = await readFile(path, "utf8");
    assert.equal(
      /tsui/iu.test(source),
      false,
      `${path} must stay a general provider resolver with no provider-specific literal`,
    );
  }
  const source = await readFile(resolverSource, "utf8");
  assert.equal(/node:child_process|\bspawn\(/u.test(source), false);
  assert.equal(/\bimport\(/u.test(source), false);
});

test("the reserved extension set is exactly the protocol 1 core set", () => {
  assert.deepEqual([...RESERVED_EXTENSIONS].sort(), [
    ".astro",
    ".cjs",
    ".cts",
    ".js",
    ".json",
    ".json5",
    ".jsonc",
    ".jsx",
    ".mjs",
    ".mts",
    ".svelte",
    ".ts",
    ".tsx",
    ".vue",
  ]);
  assert.deepEqual([...CAPABILITY_NAMES], ["parse", "lint", "format", "lsp"]);
});

test("only the direct dependency fields form the candidate set", () => {
  assert.deepEqual(
    dependencyNames({
      dependencies: { beta: "1", alpha: "1" },
      devDependencies: { gamma: "1", alpha: "1" },
      optionalDependencies: { delta: "1" },
      peerDependencies: { peer: "1" },
    }),
    ["alpha", "beta", "delta", "gamma"],
  );
  assert.deepEqual(dependencyNames({}), []);
});

test("discovery indexes declared providers through the injected resolver only", async () => {
  const { project, host } = fixture(
    {
      "alpha-language": {
        manifest: provider("alpha", [".alpha"], {
          name: "alpha-language",
          capabilities: {
            parse: { module: "./parse" },
            lint: { bin: "alpha-lint" },
            lsp: { bin: "alpha-server" },
          },
          manifest: {
            name: "alpha-language",
            bin: { "alpha-lint": "./bin/lint.js", "alpha-server": "./bin/server" },
          },
        }),
        exports: { parse: "parse.js" },
      },
      "beta-language": {
        manifest: provider("beta", [".beta", ".betax"], { name: "beta-language" }),
      },
      "ordinary-package": { manifest: { name: "ordinary-package", version: "2.0.0" } },
      "peer-language": { manifest: provider("peer", [".peer"], { name: "peer-language" }) },
    },
    {
      dependencies: { "beta-language": "1", "ordinary-package": "2" },
      root: {
        devDependencies: { "alpha-language": "1" },
        peerDependencies: { "peer-language": "1" },
      },
    },
  );

  const index = await discoverProviders({
    root: project,
    resolve: host.resolve,
    readFile: host.readFile,
    inspectAncestors: false,
  });

  assert.deepEqual(
    index.providers.map(({ name, id }) => ({ name, id })),
    [
      { name: "alpha-language", id: "alpha" },
      { name: "beta-language", id: "beta" },
    ],
  );
  assert.deepEqual(providerExtensions(index), [".alpha", ".beta", ".betax"]);
  assert.equal(hasProviderErrors(index), false);
  assert.deepEqual(index.diagnostics, []);

  assert.equal(index.extensions[".alpha"].package, "alpha-language");
  assert.equal(index.extensions[".alpha"].language, "alpha");
  assert.deepEqual(index.extensions[".alpha"].capabilities.lint, {
    kind: "bin",
    bin: "alpha-lint",
    path: join(VIRTUAL_STORE, "alpha-language", "bin/lint.js"),
  });
  assert.deepEqual(index.extensions[".alpha"].capabilities.parse, {
    kind: "module",
    subpath: "./parse",
    specifier: "alpha-language/parse",
    path: join(VIRTUAL_STORE, "alpha-language", "parse.js"),
  });

  // A peer dependency is never a candidate, so it is never even resolved.
  assert.equal(
    host.resolutions.some(({ request }) => request.startsWith("peer-language")),
    false,
  );
  // Only manifests are read; nothing else in a candidate package is touched.
  assert.equal(
    host.reads.every((path) => path.endsWith("package.json")),
    true,
  );
  assert.deepEqual(
    host.resolutions.map(({ request }) => request).sort(),
    [
      "alpha-language/package.json",
      "alpha-language/parse",
      "beta-language/package.json",
      "ordinary-package/package.json",
    ],
  );
  assert.equal(
    host.resolutions.every(({ issuer }) => issuer === join(project, "package.json")),
    true,
  );
});

test("capability lookup answers only for claimed extensions", async () => {
  const { project, host } = fixture(
    {
      "alpha-language": {
        manifest: provider("alpha", [".alpha"], {
          name: "alpha-language",
          capabilities: { lsp: { bin: "alpha-server" } },
          manifest: { name: "alpha-language", bin: { "alpha-server": "./bin/server" } },
        }),
      },
    },
    { dependencies: { "alpha-language": "1" } },
  );
  const index = await discoverProviders({
    root: project,
    resolve: host.resolve,
    readFile: host.readFile,
    inspectAncestors: false,
  });

  const resolved = resolveCapability(index, "/workspace/app/src/View.ALPHA", "lsp");
  assert.equal(resolved.package, "alpha-language");
  assert.equal(resolved.kind, "bin");
  assert.equal(resolved.path, join(VIRTUAL_STORE, "alpha-language", "bin/server"));
  assert.equal(resolveCapability(index, "/workspace/app/src/main.ts", "lsp"), null);
  assert.equal(resolveCapability(index, "/workspace/app/src/main.tsx", "lsp"), null);
  assert.equal(resolveCapability(index, "/workspace/app/src/View.alpha", "format"), null);
  assert.equal(resolveCapability(index, "/workspace/app/Makefile", "lsp"), null);
  assert.equal(extensionOf("/a/b/View.ALPHA"), ".alpha");
  assert.equal(extensionOf("/a/b/.gitignore"), null);
});

test("a reserved extension claim fails loudly and names the package", async () => {
  const { project, host } = fixture(
    {
      "greedy-language": {
        manifest: provider("greedy", [".ts", ".greedy"], { name: "greedy-language" }),
      },
    },
    { dependencies: { "greedy-language": "1" } },
  );
  const options = {
    root: project,
    resolve: host.resolve,
    readFile: host.readFile,
    inspectAncestors: false,
  };
  await assert.rejects(() => discoverProviders(options), ProviderProtocolError);

  const index = await discoverProviders({ ...options, throwOnError: false });
  const [diagnostic] = index.diagnostics.filter((entry) => entry.severity === "error");
  assert.equal(diagnostic.code, "reserved-extension");
  assert.deepEqual(diagnostic.packages, ["greedy-language"]);
  assert.equal(diagnostic.extension, ".ts");
  assert.match(diagnostic.message, /greedy-language/u);
  assert.match(diagnostic.message, /\.ts/u);
  assert.deepEqual(providerExtensions(index), [".greedy"]);
  assert.equal(resolveCapability(index, "/workspace/app/main.ts", "lint"), null);
});

test("two providers claiming one extension fail loudly with no winner", async () => {
  const { project, host } = fixture(
    {
      "first-language": {
        manifest: provider("first", [".shared", ".first"], { name: "first-language" }),
      },
      "second-language": {
        manifest: provider("second", [".shared"], { name: "second-language" }),
      },
    },
    { dependencies: { "first-language": "1", "second-language": "1" } },
  );
  const options = {
    root: project,
    resolve: host.resolve,
    readFile: host.readFile,
    inspectAncestors: false,
  };
  await assert.rejects(() => discoverProviders(options), ProviderProtocolError);

  const index = await discoverProviders({ ...options, throwOnError: false });
  const [diagnostic] = index.diagnostics.filter((entry) => entry.severity === "error");
  assert.equal(diagnostic.code, "extension-conflict");
  assert.deepEqual(diagnostic.packages, ["first-language", "second-language"]);
  assert.equal(diagnostic.extension, ".shared");
  assert.deepEqual(providerExtensions(index), [".first"]);
  assert.equal(index.extensions[".shared"], undefined);
});

test("two providers claiming one id fail loudly and neither is indexed", async () => {
  const { project, host } = fixture(
    {
      "one-language": { manifest: provider("same", [".one"], { name: "one-language" }) },
      "two-language": { manifest: provider("same", [".two"], { name: "two-language" }) },
    },
    { dependencies: { "one-language": "1", "two-language": "1" } },
  );
  const options = {
    root: project,
    resolve: host.resolve,
    readFile: host.readFile,
    inspectAncestors: false,
  };
  await assert.rejects(() => discoverProviders(options), ProviderProtocolError);

  const index = await discoverProviders({ ...options, throwOnError: false });
  const [diagnostic] = index.diagnostics.filter((entry) => entry.severity === "error");
  assert.equal(diagnostic.code, "duplicate-id");
  assert.deepEqual(diagnostic.packages, ["one-language", "two-language"]);
  assert.deepEqual(providerExtensions(index), []);
  assert.deepEqual(index.providers, []);
});

test("an unsupported protocol is ignored with a warning instead of half activating", async () => {
  const { project, host } = fixture(
    {
      "future-language": {
        manifest: provider("future", [".future"], { name: "future-language", protocol: 2 }),
      },
      "current-language": {
        manifest: provider("current", [".current"], { name: "current-language" }),
      },
    },
    { dependencies: { "future-language": "1", "current-language": "1" } },
  );
  const index = await discoverProviders({
    root: project,
    resolve: host.resolve,
    readFile: host.readFile,
    inspectAncestors: false,
  });
  assert.deepEqual(providerExtensions(index), [".current"]);
  const [diagnostic] = index.diagnostics;
  assert.equal(diagnostic.severity, "warning");
  assert.equal(diagnostic.code, "unsupported-protocol");
  assert.match(diagnostic.message, /future-language/u);
  assert.equal(hasProviderErrors(index), false);
});

test("malformed declarations are reported by package name and never indexed", async () => {
  const { project, host } = fixture(
    {
      "bad-id": { manifest: provider("Bad Id", [".badid"], { name: "bad-id" }) },
      "bad-extension": {
        manifest: provider("badext", ["tsx", ".Upper", ".has space", "../escape"], {
          name: "bad-extension",
        }),
      },
      "bad-bin": {
        manifest: provider("badbin", [".badbin"], {
          name: "bad-bin",
          capabilities: { lsp: { bin: "not-declared" }, lint: { bin: "escape" } },
          manifest: { name: "bad-bin", bin: { escape: "../../outside/lint.js" } },
        }),
      },
      "bad-module": {
        manifest: provider("badmodule", [".badmodule"], {
          name: "bad-module",
          capabilities: { parse: { module: "./missing" }, format: { module: "absolute" } },
        }),
      },
    },
    {
      dependencies: {
        "bad-id": "1",
        "bad-extension": "1",
        "bad-bin": "1",
        "bad-module": "1",
      },
    },
  );
  const index = await discoverProviders({
    root: project,
    resolve: host.resolve,
    readFile: host.readFile,
    inspectAncestors: false,
  });

  assert.equal(hasProviderErrors(index), false);
  assert.deepEqual(providerExtensions(index), [".badbin", ".badmodule"]);
  assert.deepEqual(index.extensions[".badbin"].capabilities, {});
  assert.deepEqual(index.extensions[".badmodule"].capabilities, {
    parse: {
      kind: "module",
      subpath: "./missing",
      specifier: "bad-module/missing",
      path: null,
    },
  });
  for (const name of ["bad-id", "bad-extension", "bad-bin", "bad-module"]) {
    assert.ok(
      index.diagnostics.some(
        (entry) => entry.severity === "warning" && entry.message.includes(name),
      ),
      `expected a diagnostic naming ${name}`,
    );
  }
});

test("a provider reachable only from an ancestor manifest is reported, not activated", async () => {
  const project = virtualPath("/workspace/packages/app");
  const host = virtualHost({
    project,
    packages: {
      root: { name: "app", dependencies: { "direct-language": "1" } },
      installed: {
        "direct-language": {
          manifest: provider("direct", [".direct"], { name: "direct-language" }),
        },
        "ancestor-language": {
          manifest: provider("ancestor", [".ancestor"], { name: "ancestor-language" }),
          issuer: "/workspace/package.json",
        },
      },
    },
    ancestors: {
      "/workspace/package.json": {
        name: "monorepo",
        devDependencies: { "ancestor-language": "1" },
      },
    },
  });

  const index = await discoverProviders({
    root: project,
    resolve: host.resolve,
    readFile: host.readFile,
  });
  assert.deepEqual(providerExtensions(index), [".direct"]);
  const [diagnostic] = index.diagnostics;
  assert.equal(diagnostic.code, "ancestor-provider");
  assert.equal(diagnostic.severity, "warning");
  assert.match(diagnostic.message, /ancestor-language/u);
  // The exact manifest, spelled the way this host spells it, rather than a
  // POSIX-shaped pattern that no Windows path can match.
  const ancestorManifest = virtualPath("/workspace/package.json");
  assert.equal(diagnostic.manifest, ancestorManifest);
  assert.ok(diagnostic.message.includes(ancestorManifest), diagnostic.message);
});

test("a dependency that is simply not installed stays quiet", async () => {
  const { project, host } = fixture(
    {
      "present-language": {
        manifest: provider("present", [".present"], { name: "present-language" }),
      },
    },
    // `absent-package` is declared but nothing installed it, so the injected
    // resolver throws for it. That is ordinary: an uninstalled optional or dev
    // dependency must never make discovery start complaining.
    { dependencies: { "present-language": "1", "absent-package": "1", "absent-optional": "1" } },
  );
  const index = await discoverProviders({
    root: project,
    resolve: host.resolve,
    readFile: host.readFile,
    inspectAncestors: false,
  });

  assert.deepEqual(providerExtensions(index), [".present"]);
  assert.deepEqual(index.diagnostics, []);
  // The resolver was asked, and answering "no" is the whole reason for silence.
  assert.equal(
    host.resolutions.some(({ request }) => request === "absent-package/package.json"),
    true,
  );
});

test("a manifest that resolves but cannot be read warns and names the package", async () => {
  const { project, host } = fixture(
    {
      "present-language": {
        manifest: provider("present", [".present"], { name: "present-language" }),
      },
      "zipped-language": {
        manifest: provider("zipped", [".zipped"], { name: "zipped-language" }),
      },
    },
    { dependencies: { "present-language": "1", "zipped-language": "1" } },
  );

  // The shape a Plug'n'Play host with an unpatched reader has: resolution
  // answers with a real path inside the zip cache, and an ordinary `fs` cannot
  // open it. Resolution succeeds; reading does not.
  const unreadable = new Error("ENOTDIR: not a directory, open '<store>/zipped-language'");
  const readFile = (path, encoding) =>
    path.includes("zipped-language") ? Promise.reject(unreadable) : host.readFile(path, encoding);

  const index = await discoverProviders({
    root: project,
    resolve: host.resolve,
    readFile,
    inspectAncestors: false,
  });

  // The readable provider is still indexed; one unreadable dependency does not
  // abort discovery for a project whose other providers resolved fine.
  assert.deepEqual(providerExtensions(index), [".present"]);
  assert.equal(hasProviderErrors(index), false);

  assert.equal(index.diagnostics.length, 1);
  const [entry] = index.diagnostics;
  assert.equal(entry.severity, "warning");
  assert.equal(entry.code, "unreadable-manifest");
  assert.deepEqual(entry.packages, ["zipped-language"]);
  assert.equal(entry.manifest, join(VIRTUAL_STORE, "zipped-language", "package.json"));
  assert.match(entry.message, /zipped-language/u);
  assert.match(entry.message, /ENOTDIR/u);
  assert.match(entry.message, /readFile/u);
});

test("a resolved manifest that is not a JSON object warns rather than being skipped", async () => {
  const { project, host } = fixture(
    { "broken-package": { manifest: { name: "broken-package" } } },
    { dependencies: { "broken-package": "1" } },
  );
  const readFile = (path, encoding) =>
    path.includes("broken-package") ? Promise.resolve("[]") : host.readFile(path, encoding);

  const index = await discoverProviders({
    root: project,
    resolve: host.resolve,
    readFile,
    inspectAncestors: false,
  });

  assert.deepEqual(providerExtensions(index), []);
  assert.equal(hasProviderErrors(index), false);
  assert.equal(index.diagnostics.length, 1);
  assert.equal(index.diagnostics[0].code, "unreadable-manifest");
  assert.deepEqual(index.diagnostics[0].packages, ["broken-package"]);
});

test("an unreadable manifest never aborts discovery the way a protocol violation does", async () => {
  const { project, host } = fixture(
    { "zipped-language": { manifest: provider("zipped", [".zipped"], { name: "zipped-language" }) } },
    { dependencies: { "zipped-language": "1" } },
  );
  const readFile = (path, encoding) =>
    path.includes("zipped-language")
      ? Promise.reject(new Error("ENOTDIR: not a directory"))
      : host.readFile(path, encoding);

  // `throwOnError` defaults to true. A warning must survive that default,
  // because most direct dependencies are ordinary libraries and one unreadable
  // manifest is a host fault, not a declaration this protocol has to refuse.
  const index = await discoverProviders({
    root: project,
    resolve: host.resolve,
    readFile,
    inspectAncestors: false,
  });
  assert.equal(index.diagnostics.every((entry) => entry.severity === "warning"), true);
  assert.deepEqual(index.extensions, {});
});

test("the project root is the nearest ancestor directory holding a package.json", async () => {
  const found = await findProjectRoot(join(root, "packages/toolchain/src"));
  assert.equal(found, join(root, "packages/toolchain"));
  await assert.rejects(
    () => findProjectRoot("/definitely/not/a/project", { readFile: () => Promise.reject(new Error("missing")) }),
    /no package\.json was found/u,
  );
});
