// Prints the packages in a folder of .tgz files as a table, with the size of the download and
// the size once installed: node scripts/list-packages.ts <folder>
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { readPackageTarball } from "./read-package-tarball.ts";

const folder = process.argv[2];
if (!folder) throw new Error("usage: node scripts/list-packages.ts <folder>");

const megabytes = (bytes: number) => `${(bytes / 1e6).toFixed(2)} MB`;
const rows = [];
for (const file of (await readdir(folder)).filter((name) => name.endsWith(".tgz")).sort()) {
  const path = join(folder, file);
  const { manifest, entries } = await readPackageTarball(path);
  const files = [...entries.values()].filter((entry) => entry.type === "file");
  const installed = files.reduce((total, entry) => total + entry.size, 0);
  rows.push(
    `| ${manifest.name} | ${manifest.version} | ${megabytes((await stat(path)).size)} | ${megabytes(installed)} | ${files.length} |`,
  );
}
if (rows.length === 0) throw new Error(`no .tgz files in ${folder}`);
console.log(["| Package | Version | Download | Installed | Files |", "|---|---|---|---|---|", ...rows].join("\n"));
