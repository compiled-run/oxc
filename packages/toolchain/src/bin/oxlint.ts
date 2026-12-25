#!/usr/bin/env node

// The canonical `oxlint` command name, as linked into `node_modules/.bin` by a
// plain `npm install oxc-tsui`. See ../canonical-command.js for why this
// package publishes the name at all, and how it hands the name straight back to
// a project that pinned the official Oxlint package.
//
// When this package does own the name, the routing below is the whole drop-in
// contract: an invocation that cannot select TSUI enters the pinned Oxlint
// package's own declared launcher in this process, preserving its output,
// plugins, config loading, fixes, and exit behaviour exactly. Everything else
// goes through the TSUI-aware bridge in ../lint-cli.js.
//
// `--lsp` is the one invocation that composes instead of deferring. The editor
// starts exactly one `oxlint --lsp` and serves every file through it, so
// handing that process to the official package would leave `.tsui` with no
// diagnostics and no formatter and nothing saying why (old report 69). The
// multiplexer keeps the project's own Oxlint as the server for ordinary files,
// the exact version the project pinned, and routes `.tsui` to the native
// server. Command-line invocations keep deferring exactly as before.

// Persistent V8 compile cache shaves a few milliseconds off every launch;
// harmless where unsupported.
try {
  const { enableCompileCache } = await import("node:module");
  enableCompileCache?.();
} catch {}

try {
  const { decideCanonicalCommand, deferralNotice, runOfficialCommand } = await import(
    "../canonical-command.js"
  );
  const args = process.argv.slice(2);
  const decision = await decideCanonicalCommand("oxlint");
  if (args.some((argument) => argument.split("=", 1)[0] === "--lsp")) {
    const { runOxlintLspMultiplexer } = await import(
      "../oxlint-lsp-multiplexer.js"
    );
    process.exitCode = await runOxlintLspMultiplexer(
      args,
      decision.owner === "project"
        ? { canonical: { binPath: decision.binPath, version: decision.officialVersion } }
        : {},
    );
  } else if (decision.owner === "project") {
    const notice = deferralNotice(decision, args);
    if (notice !== null) console.error(notice);
    await runOfficialCommand(decision);
  } else {
    const {
      canRunCanonicalOxlint,
      importCanonicalOxlint,
      parseOxlintInvocation,
      planCanonicalOxlintComposition,
      withDiscoveredViteConfig,
    } = await import("../lint-invocation.js");
    const vitePlusHost = Boolean(
      process.env.VP_VERSION ||
      process.env.VP_COMMAND ||
      process.env.NODE_PACKAGE_MANAGER === "vite-plus"
    );
    if (canRunCanonicalOxlint(args)) {
      // This invocation cannot select TSUI. Execute the exact binary declared
      // by the pinned Oxlint package in this process, preserving canonical
      // output, plugins, config loading, fixes, LSP streams, and
      // cross-platform behavior. Vite+ 1.x stopped passing `-c` for its
      // config, so under a Vite+ host the config canonical Oxlint would not
      // find on its own is handed over the way Vite+ 0.x handed it.
      if (vitePlusHost && !parseOxlintInvocation(args).delegateOnly) {
        process.argv = [...process.argv.slice(0, 2), ...withDiscoveredViteConfig(args)];
      }
      // Canonical Oxlint runs in this process, so the tsgolint that resolves
      // `.tsui` imports for it has to be in this process's own environment,
      // for as long as Oxlint runs.
      const { withProcessTsgolintProxy } = await import("../tsgolint-proxy.js");
      await withProcessTsgolintProxy(process.cwd(), () => importCanonicalOxlint(import.meta.url));
    } else {
      const plan = vitePlusHost ? null : planCanonicalOxlintComposition(args);
      const prestart = plan === null
        ? Promise.resolve(null)
        : import("../lint-prestart.js").then(({ startCanonicalOxlint }) =>
            startCanonicalOxlint(plan.args));
      const [{ runCli }, prestartedUpstream] = await Promise.all([
        import("../lint-cli.js"),
        prestart,
      ]);
      process.exitCode = await runCli(args, { prestartedUpstream });
    }
  }
} catch (error) {
  console.error(`oxlint (oxc-tsui): ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
