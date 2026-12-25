import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import test from "node:test";
import { readBenchmarkReport } from "../../docs/benchmark-reports.mjs";

import {
  benchmarksSectionsHtml,
  comparativeChartHtml,
  escapeDatasetHtml,
} from "../../docs/benchmarks-data.mjs";

const root = resolve(import.meta.dirname, "../..");
const families = ["comparative", "native-lint", "native-format", "type-aware", "vite", "editor"];

async function aggregateReport() {
  return readBenchmarkReport(join(root, "docs/acceptance/performance-report.json"));
}

async function latestReports() {
  const aggregate = await aggregateReport();
  const latest = new Map();
  for (const family of families) {
    const selected = aggregate.results?.[family]?.path;
    assert.match(selected ?? "", new RegExp(`^benchmarks/${family}/results-\\d+\\.json$`));
    const file = selected.split("/").at(-1);
    latest.set(family, {
      file,
      report: await readBenchmarkReport(join(root, selected)),
    });
  }
  return latest;
}

test("the static benchmark page renders every aggregate-selected release-gate family", async () => {
  const html = await benchmarksSectionsHtml();
  assert.equal((html.match(/<h2 id="/g) ?? []).length, 6);
  for (const id of families) {
    assert.match(html, new RegExp(`<h2 id="${id}">`));
  }
  assert.doesNotMatch(html, /BUDGET FAILURES PRESENT/);
});

test("launch-facing performance links point only at each aggregate-selected report", async () => {
  const latest = await latestReports();

  for (const relative of [
    "README.md",
    "docs/architecture/rust-oxc-core.md",
    "docs/integrations/configuration.md",
    "docs/integrations/editor.md",
  ]) {
    const source = await readFile(join(root, relative), "utf8");
    for (const match of source.matchAll(
      /benchmarks\/(comparative|native-lint|native-format|type-aware|vite|editor)\/(results-\d+\.json)/gu,
    )) {
      assert.equal(match[2], latest.get(match[1]).file, `${relative}: ${match[1]}`);
    }
  }

  for (const [family, prefix] of [
    ["comparative", "Aggregate-selected representative report:"],
    ["native-lint", "Aggregate-selected representative report:"],
    ["native-format", "Aggregate-selected representative report:"],
    ["vite", "Aggregate-selected representative report:"],
  ]) {
    const source = await readFile(join(root, "benchmarks", family, "README.md"), "utf8");
    assert.match(
      source,
      new RegExp(`${prefix.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}\\s*\`${latest.get(family).file}\``),
      `benchmarks/${family}/README.md`,
    );
  }
});

test("the matched comparison is honest about absolute timings and frozen ratio gates", async () => {
  const source = await readFile(join(root, "docs", "benchmarks-data.mjs"), "utf8");
  const build = await readFile(join(root, "docs", "build.mjs"), "utf8");
  const siteConfig = await readFile(join(root, "docs", "site.config.mjs"), "utf8");
  const html = await comparativeChartHtml();

  assert.doesNotMatch(source, /data-pass="true"/u);
  assert.match(html, /absolute median wall-clock/u);
  assert.match(html, /frozen ratio gate/u);
  assert.doesNotMatch(build, /Each number is also a release gate/u);
  assert.doesNotMatch(build, /Matched 1,000-file TSX CLI comparison[\s\S]{0,500}dashed line/u);
  assert.doesNotMatch(siteConfig, /Every headline number above[\s\S]*frozen release gate/u);
});

test("the matched comparison publishes the exact ordinary and mixed process routes", async () => {
  const latest = await latestReports();
  const report = latest.get("comparative").report;
  const route = report.validation.routeEvidence;
  const html = await comparativeChartHtml();

  assert.equal(route.ordinaryDispatchEvents, 0);
  assert.equal(route.publicCanonicalNodeChildren, 1);
  assert.equal(route.nativeTsuiChildren, 1);
  assert.equal(route.privateInProcessAdapterChildren, 0);
  assert.match(html, /same Node process with zero TSUI dispatch/u);
  assert.match(
    html,
    new RegExp(
      `${route.publicCanonicalNodeChildren} public canonical Node child, ${route.nativeTsuiChildren} native TSUI child, and ${route.privateInProcessAdapterChildren} private adapter children`,
      "u",
    ),
  );
  assert.doesNotMatch(html, /all-TSX[^.]*native TSUI lane/iu);
  assert.match(html, /Matched cross-tool bars use the same[^.]*TSX files/iu);
  assert.match(html, /separately patterned mixed bar is the paired internal workload/iu);
  assert.doesNotMatch(html, /Bar lengths show[^.]*same[^.]*TSX files/iu);
});

test("public methodology explains fail-closed near-threshold adjudication", async () => {
  // Collapse the markdown's hard line wrapping so phrase assertions cannot
  // fail on where a sentence happens to break.
  const source = (await readFile(join(root, "docs/reference/benchmarks.md"), "utf8")).replace(
    /\s+/gu,
    " ",
  );
  const aggregate = await readBenchmarkReport(join(root, "docs/acceptance/performance-report.json"));
  const html = await benchmarksSectionsHtml();
  assert.match(source, /3% near-threshold band/u);
  assert.match(source, /exactly two additional fresh\s+reports/u);
  assert.match(source, /two[-\s]of[-\s]three/u);
  assert.match(source, /median normalized budget pressure/u);
  assert.match(source, /report-path tie-break/u);
  assert.match(source, /selected representative is red/u);
  // One adjudication paragraph per family whose selected report landed inside
  // the near-threshold band; a run that cleared every band renders none.
  const triggered = Object.values(aggregate.results).filter(
    (family) => family.adjudication?.triggered === true,
  ).length;
  assert.equal((html.match(/Near-threshold adjudication\./gu) ?? []).length, triggered);
  for (const family of ["native-format", "comparative"]) {
    for (const report of aggregate.results[family].adjudication.reports) {
      assert.match(html, new RegExp(report.path.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"), "u"));
    }
  }
});

test("benchmark tooltip dataset values survive an innerHTML consumer as text", () => {
  const hostile = '<img src=x onerror="window.__benchXss=1">';
  const encoded = escapeDatasetHtml(hostile);
  assert.equal(encoded.includes("<"), false);
  assert.match(encoded, /&amp;lt;img/u);
  assert.match(encoded, /&amp;quot;/u);
});

test("benchmark charts plot retained distributions honestly", async () => {
  const source = await readFile(join(root, "docs", "benchmarks-data.mjs"), "utf8");
  const html = await benchmarksSectionsHtml();

  // Six chart blocks, one figure per numeric gate row, each shipping a
  // build-time ECharts SVG render for the light theme and one for dark.
  assert.equal((html.match(/<div class="bench-chart">/gu) ?? []).length, 6);
  const figures = (html.match(/<figure class="bench-echart"/gu) ?? []).length;
  assert.ok(figures >= 40, `expected one chart per numeric gate row, saw ${figures}`);
  assert.equal((html.match(/class="bench-echart-light"/gu) ?? []).length, figures);
  assert.equal((html.match(/class="bench-echart-dark"/gu) ?? []).length, figures);

  // Every plotted datum in ECharts SSR output carries an ecmeta marker; the
  // retained sample arrays (hundreds of samples, twice for the two themes)
  // must actually be in the SVG, not summarized away.
  const plottedData = (html.match(/ecmeta_ssr_type="chart"/gu) ?? []).length;
  assert.ok(
    plottedData >= 2000,
    `expected the retained sample arrays to appear as plotted marks, saw ${plottedData}`,
  );

  // Gates asserted on a single recorded value must say so instead of faking
  // a distribution.
  assert.match(html, /single measurement per report/u);

  // Ratio gates plot the asserted ratio plus both raw arrays; per-sample
  // ratios are never derived because the runs are not index-paired.
  assert.match(html, /runs are sampled independently, so no per-sample ratios/u);
  assert.match(html, /sampled independently, so no per-sample ratios/u);

  // Every chart names its frozen budget on the dashed markLine strip.
  const budgets = (html.match(/>budget [≤≥] /gu) ?? []).length;
  assert.ok(budgets >= figures, `expected a labeled budget per chart, saw ${budgets}`);

  // Every tooltip payload, including the sample line on the table rows,
  // stays inside the double-escaping contract consumed by app.js.
  assert.match(source, /data-samples="\$\{escapeDatasetHtml\(/u);
  assert.match(html, /data-samples="\d+ samples/u);
});

test("aggregate-selected performance copy cannot retain superseded measurements", async () => {
  const stale = [
    /257\.66 MiB\/s/u,
    /127\.40 MiB\/s/u,
    /827\.9[23] MiB\/s/u,
    /3\.33 ms/u,
    /3\.06 ms/u,
    /256\.61 MiB\/s/u,
    /131\.47 MiB\/s/u,
    /840\.09 MiB\/s/u,
    /3\.22 ms/u,
    /4\.20 ms/u,
    /results-178431(?:677|678|679|680|682|893|894|895|896|898)\d*\.json/u,
    /Latest passing report: `results-178421/u,
  ];
  for (const relative of [
    "docs/site.config.mjs",
    "benchmarks/native-lint/README.md",
    "benchmarks/native-format/README.md",
    "benchmarks/vite/README.md",
  ]) {
    const source = await readFile(join(root, relative), "utf8");
    for (const pattern of stale) assert.doesNotMatch(source, pattern, relative);
  }
});

// Hand-written prose wraps at whatever column the sentence happens to reach,
// so phrase assertions read a whitespace-collapsed copy of the file.
const collapse = (text) => text.replace(/\s+/gu, " ");
const countWord = (count) =>
  ["zero", "one", "two", "three", "four", "five"][count] ?? String(count);

async function proseFixture(relative) {
  const latest = await latestReports();
  const aggregate = await aggregateReport();
  const observed = (family, name) =>
    latest.get(family).report.assertions.find((entry) => entry.name === name).observed;
  return {
    source: collapse(await readFile(join(root, relative), "utf8")),
    relative,
    aggregate,
    lint: (name) => observed("native-lint", name),
    format: (name) => observed("native-format", name),
    typeAware: latest.get("type-aware").report,
    vite: latest.get("vite").report,
    editor: latest.get("editor").report,
    comparative: latest.get("comparative").report,
    // Every family's assertion list is normalized to an array in the
    // aggregate, so a lane's "n/n pass" cell is derivable for all six.
    assertionCount: (family) => aggregate.results[family].assertions.length,
    adjudicationCount: (family) => aggregate.results[family].adjudication?.reports?.length ?? 1,
  };
}

test("the architecture page's measured prose stays derived from the pinned reports", async () => {
  const fixture = await proseFixture("docs/architecture/rust-oxc-core.md");
  const { format, typeAware, editor, comparative } = fixture;
  const scanThroughput = fixture.lint("P02 median scan+copy+parse throughput");
  const slowestRoundTripP95Ms = Math.max(
    editor.editDiagnostics.p95Ms,
    editor.formatting.p95Ms,
    editor.codeActions.p95Ms,
  );

  // "in the hundreds of MiB/s" and "well under a millisecond" are rounded to
  // a magnitude rather than a figure, so they are guarded at the magnitude
  // the sentence claims instead of against an exact value.
  assert.ok(
    scanThroughput >= 100 && scanThroughput < 1000,
    `scan+copy+parse throughput ${scanThroughput} is no longer "in the hundreds of MiB/s"`,
  );
  assert.ok(
    slowestRoundTripP95Ms < 1,
    `slowest editor round-trip p95 ${slowestRoundTripP95Ms} ms is no longer under a millisecond`,
  );

  const claims = [
    `run in the hundreds of MiB/s`,
    `holds ${format("p04_generalized_control_median_mib_s").toFixed(2)} MiB/s on the stress corpus and ${format("p04_sequential_median_mib_s").toFixed(2)} MiB/s on the fast path`,
    `the CLI finishes in about ${Math.round(comparative.tools.oxcTsui.medianMs)} ms, where official Oxlint takes about ${Math.round(comparative.tools.oxlint.medianMs)} ms and ESLint takes about ${Math.round(comparative.tools.eslint.medianMs)} ms`,
    `Type-aware lint costs roughly ${Math.round(typeAware.singleTypeAware.medianMs)} ms per file`,
    `editor responses stay well under a millisecond after a fresh open of about ${editor.initialOpen.medianMs.toFixed(1)} ms`,
  ];
  for (const claim of claims) {
    assert.ok(
      fixture.source.includes(claim),
      `docs/architecture/rust-oxc-core.md is missing: ${claim}`,
    );
  }
});

test("the editor diagram quotes its latency through a build-time token", async () => {
  const source = await readFile(join(root, "docs/diagrams/editor-session.json"), "utf8");
  assert.match(source, /open to first diagnostics measured \{\{editorInitialOpenMedian\}\} median/u);
  assert.doesNotMatch(source, /\d+(?:\.\d+)?\s*ms/u);
});

test("public benchmark copy names non-comparable boundaries without speedup marketing", async () => {
  const benchmarkSource = await readFile(join(root, "docs/benchmarks-data.mjs"), "utf8");
  const buildSource = await readFile(join(root, "docs/build.mjs"), "utf8");
  assert.doesNotMatch(benchmarkSource, /about .* times a historical/iu);
  assert.doesNotMatch(benchmarkSource, /keystroke in VS Code/iu);
  assert.doesNotMatch(benchmarkSource, /RSS after 100-edit soak/iu);
  assert.doesNotMatch(benchmarkSource, /Lint speed vs stock Oxlint/iu);
  assert.doesNotMatch(benchmarkSource, /typescript-eslint recommended/iu);
  assert.doesNotMatch(benchmarkSource, /median of 3 runs/iu);
  assert.doesNotMatch(benchmarkSource, /same generated .*20%.*tsui/iu);
  assert.doesNotMatch(buildSource, /oxlint-tsui keeps that speed/iu);
});
