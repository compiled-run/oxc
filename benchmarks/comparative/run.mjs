// Like-for-like ecosystem benchmark: lint one deterministic 1,000-file TSX
// application with ESLint, official Oxlint, and OXC for TSUI. All three use
// the same explicit file list, the same no-debugger rule, zero-diagnostic
// default output, and the same launch boundary: every lane runs through its
// npm CLI entry point, exactly as a project would invoke it. The OXC for TSUI
// lane is the @markless/oxc `oxlint` launcher. Proven ordinary-only lists enter the exact
// binary declared by oxlint-current in the launcher process; mixed lists use
// official Oxlint plus the native TSUI lane. A separate paired workload
// measures the product's own all-TSX versus 20%-TSUI overhead; it is not a
// cross-tool speed comparison.
//
// Run: node benchmarks/comparative/run.mjs [--assert]
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { cpus, release as osRelease } from 'node:os'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.join(here, '..', '..')
// pnpm installs each workspace package's dependencies under that package, so
// the lanes are resolved from the manifest that declares them instead of from a
// hoisted repository-root `node_modules`.
const fromTests = createRequire(pathToFileURL(path.join(repoRoot, 'tests', 'package.json')).href)
const fromToolchain = createRequire(
  pathToFileURL(path.join(repoRoot, 'packages', 'toolchain', 'package.json')).href,
)
const packageDirectory = (require_, name) =>
  path.dirname(require_.resolve(`${name}/package.json`))
const budgetsPath = path.join(here, 'budgets.json')
const budgets = JSON.parse(readFileSync(budgetsPath, 'utf8'))
const FILES = budgets.files
const TSUI_SHARE = budgets.tsuiShare
const RULES = ['no-debugger']
const OXC_REVISION = readFileSync(path.join(repoRoot, 'crates', 'oxc_adapter', 'Cargo.toml'), 'utf8')
  .match(/rev = "([0-9a-f]{40})"/u)?.[1]
if (!OXC_REVISION) throw new Error('cannot resolve the canonical OXC revision')

const samplePolicy = {
  warmups: budgets.warmups,
  measured: budgets.samples,
  percentile: 'nearest-rank',
}
if (samplePolicy.warmups < 5 || samplePolicy.measured < 20) {
  throw new Error('comparative sampling weakens the frozen 5-warmup/20-measurement policy')
}

const NOUNS = ['User', 'Cart', 'Order', 'Task', 'Post', 'Invoice', 'Report', 'Team', 'Session', 'Widget']
const FIELDS = ['id', 'name', 'title', 'count', 'status', 'ready', 'items', 'tags', 'total', 'owner']

function specification(index) {
  return {
    index,
    noun: NOUNS[index % NOUNS.length],
    field: FIELDS[(index * 7 + 3) % FIELDS.length],
    minimumLength: 1 + (index % 4),
    classIndex: index % 7,
  }
}

function componentTsx(spec) {
  return `export type ${spec.noun}${spec.index}Props = {
  title: string;
  items: string[];
  ready: boolean;
  ${spec.field}?: number;
};

export function ${spec.noun}Card${spec.index}({ title, items, ready }: ${spec.noun}${spec.index}Props) {
  const visible = items.filter((item) => item.length > ${spec.minimumLength});
  return (
    <section className="card-${spec.classIndex}">
      <h2>{title}</h2>
      {ready ? (
        <ul>
          {visible.map((label, position) => (
            <li key={position}>{label}</li>
          ))}
        </ul>
      ) : (
        <p>Loading {title}…</p>
      )}
    </section>
  );
}
`
}

function componentTsui(spec) {
  return `export type ${spec.noun}${spec.index}Props = {
  title: string;
  items: string[];
  ready: boolean;
  ${spec.field}?: number;
};

export function ${spec.noun}Card${spec.index}({ title, items, ready }: ${spec.noun}${spec.index}Props) @{
  const visible = items.filter((item) => item.length > ${spec.minimumLength});
  <section class="card-${spec.classIndex}">
    <h2>{title}</h2>
    @if (ready) {
      <ul>
        @for (const label of visible; index position; key label) {
          <li>{label}</li>;
        }
      </ul>;
    } @else {
      <p>Loading {title}…</p>;
    }
  </section>;
}
`
}

function digestFiles(entries) {
  const hash = createHash('sha256')
  for (const { name, content } of entries) hash.update(name).update('\0').update(content).update('\0')
  return hash.digest('hex')
}

function writeCorpus(directory, mixed) {
  rmSync(directory, { recursive: true, force: true })
  mkdirSync(directory, { recursive: true })
  const entries = []
  for (let index = 0; index < FILES; index += 1) {
    const spec = specification(index)
    const useTsui = mixed && index % Math.round(1 / TSUI_SHARE) === 0
    const name = `component-${String(index).padStart(4, '0')}.${useTsui ? 'tsui' : 'tsx'}`
    const content = useTsui ? componentTsui(spec) : componentTsx(spec)
    writeFileSync(path.join(directory, name), content)
    entries.push({ name, content })
  }
  return {
    files: entries.map(({ name }) => name),
    bytes: entries.reduce((total, { content }) => total + Buffer.byteLength(content), 0),
    sha256: digestFiles(entries),
  }
}

function percentile(values, quantile) {
  const sorted = [...values].sort((left, right) => left - right)
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * quantile) - 1)]
}

function runProcess(label, command, args, cwd, stdio = 'ignore', extraEnv = {}) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: stdio === 'pipe' ? 'utf8' : undefined,
    stdio,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, CI: '1', NO_COLOR: '1', ...extraEnv },
  })
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  if (result.status !== 0) {
    throw new Error(`${label}: exit ${result.status}${result.stderr ? `\n${result.stderr.slice(-4000)}` : ''}`)
  }
  return result
}

function measure(label, command, args, cwd, extraEnv = {}) {
  const warmupMs = []
  const rawMs = []
  for (let attempt = 0; attempt < samplePolicy.warmups + samplePolicy.measured; attempt += 1) {
    const started = process.hrtime.bigint()
    runProcess(label, command, args, cwd, 'ignore', extraEnv)
    const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6
    ;(attempt < samplePolicy.warmups ? warmupMs : rawMs).push(elapsedMs)
  }
  const summary = {
    warmupMs,
    rawMs,
    medianMs: percentile(rawMs, 0.5),
    p95Ms: percentile(rawMs, 0.95),
  }
  console.log(
    `${label.padEnd(34)} median ${summary.medianMs.toFixed(1)} ms · p95 ${summary.p95Ms.toFixed(1)} ms`,
  )
  return summary
}

function version(binary, flag = '--version') {
  try {
    return execFileSync(binary, [flag], { encoding: 'utf8' }).trim().split('\n')[0]
  } catch {
    return 'unknown'
  }
}

function parseOxcValidation(label, result) {
  const parsed = JSON.parse(result.stdout)
  return {
    files: parsed.number_of_files,
    diagnostics: parsed.diagnostics?.length ?? 0,
  }
}

function readTrace(pathname) {
  if (!existsSync(pathname)) return []
  return readFileSync(pathname, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
}

function validateLanes({ eslintBin, oxlintBin, oxcTsuiBin, nativeLintBin, oxcTsuiEnv, tsxDir, mixedDir, tsxFiles, mixedFiles }) {
  const ordinaryTrace = path.join(tsxDir, '.oxc-tsui-route.jsonl')
  const mixedTrace = path.join(mixedDir, '.oxc-tsui-route.jsonl')
  const eslintResult = runProcess(
    'ESLint validation',
    eslintBin,
    ['--config', 'eslint.config.mjs', '--no-ignore', '--no-warn-ignored', '--format', 'json', ...tsxFiles],
    tsxDir,
    'pipe',
  )
  const eslintJson = JSON.parse(eslintResult.stdout)
  const validation = {
    eslint: {
      files: eslintJson.length,
      diagnostics: eslintJson.reduce((total, entry) => total + entry.messages.length, 0),
    },
    oxlint: parseOxcValidation(
      'Oxlint validation',
      runProcess(
        'Oxlint validation',
        oxlintBin,
        ['--allow', 'all', '--deny', RULES[0], '--no-ignore', '--format', 'json', ...tsxFiles],
        tsxDir,
        'pipe',
      ),
    ),
    oxcTsui: parseOxcValidation(
      'OXC for TSUI validation',
      runProcess(
        'OXC for TSUI validation',
        oxcTsuiBin,
        ['--allow', 'all', '--deny', RULES[0], '--no-ignore', '--format=json', ...tsxFiles],
        tsxDir,
        'pipe',
        { ...oxcTsuiEnv, OXC_TSUI_TRACE_FILE: ordinaryTrace },
      ),
    ),
    oxcTsuiMixed: parseOxcValidation(
      'OXC for TSUI mixed validation',
      runProcess(
        'OXC for TSUI mixed validation',
        oxcTsuiBin,
        ['--allow', 'all', '--deny', RULES[0], '--no-ignore', '--format=json', ...mixedFiles],
        mixedDir,
        'pipe',
        { ...oxcTsuiEnv, OXC_TSUI_TRACE_FILE: mixedTrace },
      ),
    ),
  }
  for (const [lane, observed] of Object.entries(validation)) {
    if (observed.files !== FILES || observed.diagnostics !== 0) {
      throw new Error(`${lane}: expected ${FILES} files and zero diagnostics, got ${JSON.stringify(observed)}`)
    }
  }
  const ordinaryEvents = readTrace(ordinaryTrace)
  const mixedStarts = readTrace(mixedTrace).filter((event) => event.event === 'start')
  const publicCanonicalChildren = mixedStarts.filter(
    (event) =>
      event.executable === process.execPath &&
      path.resolve(event.args?.[0] ?? '') === path.resolve(oxlintBin),
  )
  const nativeTsuiChildren = mixedStarts.filter(
    (event) => path.resolve(event.executable) === path.resolve(nativeLintBin),
  )
  const privateAdapterChildren = mixedStarts.filter((event) =>
    String(event.executable).startsWith('in-process:'),
  )
  if (ordinaryEvents.length !== 0) {
    throw new Error('ordinary npm validation entered the TSUI process-dispatch layer')
  }
  if (
    mixedStarts.length !== 2 ||
    publicCanonicalChildren.length !== 1 ||
    nativeTsuiChildren.length !== 1 ||
    privateAdapterChildren.length !== 0
  ) {
    throw new Error('mixed validation did not prove the public canonical child plus native TSUI route')
  }
  validation.routeEvidence = {
    ordinaryDispatchEvents: ordinaryEvents.length,
    mixedDispatchEvents: mixedStarts.length,
    publicCanonicalNodeChildren: publicCanonicalChildren.length,
    nativeTsuiChildren: nativeTsuiChildren.length,
    privateInProcessAdapterChildren: privateAdapterChildren.length,
    mixedUsesPublicCanonicalNodeChild: publicCanonicalChildren.length === 1,
    mixedUsesNativeTsuiChild: nativeTsuiChildren.length === 1,
    mixedUsesPrivateInProcessAdapter: privateAdapterChildren.length !== 0,
  }
  return validation
}

const tsxDir = path.join(here, '.corpus-tsx')
const mixedDir = path.join(here, '.corpus-mixed')
// The generated ESLint flat config imports `typescript-eslint`, and ESLint runs
// with its cwd inside the corpus directory. Under pnpm that package only exists
// beneath `tests/`, and the ESM resolver walking up from the corpus never
// reaches it. A temporary `node_modules` symlink beside the corpora puts it back
// on the lookup chain without changing a single byte of the config, so the
// recorded `boundary.configSha256` stays machine-independent. It is removed in
// the `finally` below and is ignored by .gitignore's `node_modules/` rule.
const linkedModules = path.join(here, 'node_modules')
function linkTestModules() {
  if (existsSync(linkedModules)) {
    throw new Error(`refusing to overwrite an existing ${path.relative(repoRoot, linkedModules)}`)
  }
  symlinkSync(path.join(repoRoot, 'tests', 'node_modules'), linkedModules, 'dir')
}
function unlinkTestModules() {
  if (lstatSync(linkedModules, { throwIfNoEntry: false })?.isSymbolicLink()) {
    unlinkSync(linkedModules)
  }
}
let report
try {
  linkTestModules()
  const tsx = writeCorpus(tsxDir, false)
  const mixed = writeCorpus(mixedDir, true)
  const specsSha256 = createHash('sha256')
    .update(JSON.stringify(Array.from({ length: FILES }, (_, index) => specification(index))))
    .digest('hex')
  const eslintConfig = `import tseslint from 'typescript-eslint'
export default [{
  files: ['**/*.tsx'],
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
  rules: { 'no-debugger': 'error' },
}]
`
  writeFileSync(path.join(tsxDir, 'eslint.config.mjs'), eslintConfig)

  const eslintBin = path.join(packageDirectory(fromTests, 'eslint'), 'bin', 'eslint.js')
  const oxlintBin = path.join(packageDirectory(fromToolchain, 'oxlint-current'), 'bin', 'oxlint')
  const nativeLintBin = path.join(repoRoot, 'target', 'release', 'oxc-tsui')
  // The product lane crosses the same boundary users do: the @markless/oxc npm
  // launcher, pinned to the release binary under test. The all-TSX route
  // imports oxlint-current's declared CLI directly; only the mixed route also
  // launches the native TSUI binary.
  const oxcTsuiBin = path.join(repoRoot, 'packages', 'toolchain', 'bin', 'oxlint')
  const oxcTsuiEnv = { OXC_TSUI_LINT_BIN: nativeLintBin }
  const validation = validateLanes({
    eslintBin,
    oxlintBin,
    oxcTsuiBin,
    nativeLintBin,
    oxcTsuiEnv,
    tsxDir,
    mixedDir,
    tsxFiles: tsx.files,
    mixedFiles: mixed.files,
  })

  const eslintArgs = [
    '--config',
    'eslint.config.mjs',
    '--no-ignore',
    '--no-warn-ignored',
    ...tsx.files,
  ]
  const oxlintArgs = ['--allow', 'all', '--deny', RULES[0], '--no-ignore', ...tsx.files]
  const oxcTsuiArgs = ['--allow', 'all', '--deny', RULES[0], '--no-ignore', ...tsx.files]
  const oxcTsuiMixedArgs = ['--allow', 'all', '--deny', RULES[0], '--no-ignore', ...mixed.files]
  console.log(`corpus: ${FILES} paired components, ${(tsx.bytes / 1024).toFixed(0)} KiB TSX\n`)
  const eslint = measure('ESLint + typescript-eslint', eslintBin, eslintArgs, tsxDir)
  const oxlint = measure('official Oxlint', oxlintBin, oxlintArgs, tsxDir)
  const oxcTsui = measure('OXC for TSUI npm CLI · TSX', oxcTsuiBin, oxcTsuiArgs, tsxDir, oxcTsuiEnv)
  const oxcTsuiMixed = measure('OXC for TSUI npm CLI · mixed file types', oxcTsuiBin, oxcTsuiMixedArgs, mixedDir, oxcTsuiEnv)

  const ratios = {
    oxcTsuiVsOxlint: oxcTsui.medianMs / oxlint.medianMs,
    eslintVsOxcTsui: eslint.medianMs / oxcTsui.medianMs,
    mixedVsTsx: oxcTsuiMixed.medianMs / oxcTsui.medianMs,
  }
  const assertions = {
    nearOxlintParity: ratios.oxcTsuiVsOxlint <= budgets.oxcTsuiVsOxlintMax,
    fasterThanEslint: ratios.eslintVsOxcTsui >= budgets.eslintVsOxcTsuiMin,
    mixedNoBlowup: ratios.mixedVsTsx <= budgets.mixedVsTsxMax,
  }
  const assertionDetails = [
    {
      name: 'nearOxlintParity',
      observed: ratios.oxcTsuiVsOxlint,
      threshold: budgets.oxcTsuiVsOxlintMax,
      comparison: '<=',
      pass: assertions.nearOxlintParity,
    },
    {
      name: 'fasterThanEslint',
      observed: ratios.eslintVsOxcTsui,
      threshold: budgets.eslintVsOxcTsuiMin,
      comparison: '>=',
      pass: assertions.fasterThanEslint,
    },
    {
      name: 'mixedNoBlowup',
      observed: ratios.mixedVsTsx,
      threshold: budgets.mixedVsTsxMax,
      comparison: '<=',
      pass: assertions.mixedNoBlowup,
    },
  ]
  const boundary = {
    rules: RULES,
    fileSelection: 'same explicit file list',
    output: 'zero-diagnostic default output',
    crossToolCorpus: 'byte-identical TSX files',
    launch: 'every lane measured through its npm CLI entry point, Node launcher included',
    compileCache: '@markless/oxc enables the Node module compile cache before routing; five fresh-process warmups precede measurements',
    productRouting: {
      allTsx: '@markless/oxc npm launcher -> oxlint-current declared npm binary in the same Node process',
      mixed: '@markless/oxc npm launcher -> public oxlint-current declared npm binary in a Node subprocess plus target/release/oxc-tsui; the canonical child starts while the bridge loads',
    },
    executables: {
      eslint: 'node_modules/.bin/eslint',
      oxlint: 'node_modules/oxlint-current/bin/oxlint',
      oxcTsui: 'node_modules/@markless/oxc/bin/oxlint',
      oxcTsuiMixed: 'node_modules/@markless/oxc/bin/oxlint',
    },
    argumentShape: {
      eslint: '--config eslint.config.mjs --no-ignore --no-warn-ignored <1,000 explicit TSX files>',
      oxlint: '--allow all --deny no-debugger --no-ignore <1,000 explicit TSX files>',
      oxcTsui: '--allow all --deny no-debugger --no-ignore <1,000 explicit TSX files>',
      oxcTsuiMixed: '--allow all --deny no-debugger --no-ignore <1,000 explicit paired TSX/TSUI files>',
    },
    mixedComparison: 'paired generated component specifications; internal OXC for TSUI workload ratio only',
    configSha256: createHash('sha256')
      .update(eslintConfig)
      .update(JSON.stringify({ rules: RULES, selection: 'explicit', output: 'zero-diagnostic default' }))
      .digest('hex'),
  }
  report = {
    schemaVersion: 3,
    generatedAtUnixMs: Date.now(),
    timestamp: new Date().toISOString(),
    host: {
      platform: process.platform,
      arch: process.arch,
      cpu: cpus()[0]?.model ?? 'unknown',
      cores: cpus().length,
      osRelease: osRelease(),
      node: process.version,
    },
    build: {
      profile: 'release',
      binary: 'node_modules/@markless/oxc/bin/oxlint (all TSX -> in-process oxlint-current declared bin; mixed -> public oxlint-current Node child + target/release/oxc-tsui)',
      oxcRevision: OXC_REVISION,
    },
    corpus: {
      files: FILES,
      tsuiShare: TSUI_SHARE,
      tsxBytes: tsx.bytes,
      mixedBytes: mixed.bytes,
      tsxSha256: tsx.sha256,
      mixedSha256: mixed.sha256,
      pairedSpecificationSha256: specsSha256,
      generator: 'benchmarks/comparative/run.mjs schema 3',
    },
    boundary,
    samplePolicy,
    versions: {
      eslint: version(eslintBin),
      typescriptEslint: JSON.parse(
        readFileSync(path.join(packageDirectory(fromTests, 'typescript-eslint'), 'package.json'), 'utf8'),
      ).version,
      oxlint: version(oxlintBin),
      oxcTsui: version(nativeLintBin, '--version'),
      oxcTsuiLauncher: `@markless/oxc ${
        JSON.parse(readFileSync(path.join(repoRoot, 'packages', 'toolchain', 'package.json'), 'utf8')).version
      }`,
    },
    validation,
    tools: { eslint, oxlint, oxcTsui, oxcTsuiMixed },
    ratios,
    budgets,
    assertions,
    assertionDetails,
    passed: Object.values(assertions).every(Boolean),
  }
  const output = path.join(here, `results-${report.generatedAtUnixMs}.json`)
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`)
  console.log(
    `\nratios: OXC for TSUI / Oxlint ${ratios.oxcTsuiVsOxlint.toFixed(3)}× · ESLint / OXC for TSUI ${ratios.eslintVsOxcTsui.toFixed(1)}× · mixed / TSX ${ratios.mixedVsTsx.toFixed(3)}×`,
  )
  console.log(`passed: ${report.passed} -> ${path.relative(repoRoot, output)}`)
} finally {
  unlinkTestModules()
  rmSync(tsxDir, { recursive: true, force: true })
  rmSync(mixedDir, { recursive: true, force: true })
}

if (process.argv.includes('--assert') && !report?.passed) process.exit(1)
