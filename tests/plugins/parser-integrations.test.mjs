import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { Linter } from "eslint";

import demoPlugin from "../../examples/custom-js-plugins/demo-lint-plugin.mjs";
import tsuiEslintParser, {
  parseForESLint,
} from "../../examples/custom-js-plugins/tsui-eslint-parser.mjs";
import {
  withTsuiParser,
} from "../../examples/custom-js-plugins/tsui-parser-service.mjs";
import { tsuiDemoLint } from "../../examples/custom-js-plugins/vite-demo-lint.mjs";

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, "../..");
const fixture = join(root, "tests/fixtures/vite/react");

async function makeViteProject() {
  const project = await mkdtemp(join(tmpdir(), "oxc-tsui-vite-parser-service-"));
  await cp(fixture, project, { recursive: true });
  const modules = join(project, "node_modules");
  await mkdir(modules, { recursive: true });
  for (const dependency of ["react", "react-dom"]) {
    const packageRoot = dirname(require.resolve(`${dependency}/package.json`));
    await symlink(packageRoot, join(modules, dependency), "dir");
  }
  return realpath(project);
}

// Stands in for a framework's TSUI plugin: this package compiles nothing.
function stubTsuiTransform() {
  return {
    name: "stub-tsui-transform",
    enforce: "pre",
    transform(code, id) {
      if (!id.split("?", 1)[0].endsWith(".tsui")) return null;
      const label = /const label = ("[^"]*")/u.exec(code)?.[1];
      assert.ok(label, "the transform must receive the authored source");
      return { code: `export function App() { return ${label}; }`, map: null };
    },
  };
}

async function outputFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await outputFiles(path)));
    else files.push(path);
  }
  return files;
}

test("the ESLint parser adapter exposes authored TSUI nodes to a custom JavaScript rule", async () => {
  const filename = join(root, "examples/vscode-lints/LintDemo.tsui");
  const source = await readFile(filename, "utf8");
  const parsed = parseForESLint(source, { filePath: filename, sourceType: "module" });
  assert.ok(parsed.visitorKeys.JSXIfExpression.includes("test"));
  assert.ok(parsed.visitorKeys.JSXIfExpression.includes("consequent"));
  assert.equal(parsed.services.isTsui, true);
  assert.deepEqual(parsed.ast.tokens, []);

  const linter = new Linter({ configType: "flat" });
  const diagnostics = linter.verify(
    source,
    [
      {
        files: ["**/*.tsui"],
        languageOptions: {
          parser: tsuiEslintParser,
          parserOptions: { filePath: filename, sourceType: "module" },
        },
        plugins: { "tsui-demo": demoPlugin },
        rules: { "tsui-demo/no-tsui-if": "error" },
      },
    ],
    { filename },
  );

  assert.deepEqual(
    diagnostics.map(({ ruleId, message, line, column }) => ({
      ruleId,
      message,
      line,
      column,
    })),
    [
      {
        ruleId: "tsui-demo/no-tsui-if",
        message: "Demo rule: prefer a declarative component over this TSUI @if block.",
        line: 9,
        column: 3,
      },
    ],
  );
});

test("the Vite parser service composes before the transform that turns TSUI into JavaScript", async () => {
  const { build } = await import("vite");
  const project = await makeViteProject();
  const parsed = [];
  const findings = [];

  try {
    await build({
      root: project,
      appType: "custom",
      configFile: false,
      logLevel: "silent",
      plugins: [
        withTsuiParser(
          stubTsuiTransform(),
          (parser) =>
            tsuiDemoLint(parser, {
              onFinding(finding) {
                findings.push(finding);
              },
            }),
          {
            onParse(observation) {
              parsed.push(observation);
            },
          },
        ),
      ],
      build: {
        minify: false,
        outDir: "dist",
        rolldownOptions: { input: join(project, "src/main.jsx") },
      },
    });

    assert.equal(parsed.length, 1, "the raw TSUI module should be parsed once");
    assert.equal(parsed[0].result.program.type, "Program");
    assert.equal(findings.length, 1);
    assert.equal(findings[0].node.type, "JSXIfExpression");
    assert.match(
      findings[0].sourceText.slice(findings[0].node.start, findings[0].node.end),
      /^@if/u,
    );

    const files = await outputFiles(join(project, "dist"));
    const output = (
      await Promise.all(
        files.filter((file) => file.endsWith(".js")).map((file) => readFile(file, "utf8")),
      )
    ).join("\n");
    assert.match(output, /OXC TSUI BUILD/u);
    assert.doesNotMatch(output, /@if|@\{/u);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
});
