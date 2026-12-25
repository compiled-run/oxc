// Compares docs/terminal-transcripts.json, just written by
// generate-transcripts.mjs, with the committed one. Timings, thread counts and
// the order of lines change from run to run, so those do not count.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const file = 'docs/terminal-transcripts.json'

function stable(output) {
  return output
    .replace(/\b\d+(?:\.\d+)?(?:ms|s)\b/g, 'TIME')
    .replace(/\b\d+ threads?\b/g, 'THREADS')
    .replace(/"(start_time|threads_count)": [\d.]+/g, '"$1": 0')
    .split('\n')
    .sort()
    .join('\n')
}

function demos(text) {
  return new Map(
    Object.entries(JSON.parse(text).demos).map(([name, demo]) => [
      name,
      JSON.stringify(demo, (key, value) => (key === 'output' ? stable(value) : value), 2),
    ]),
  )
}

const committed = demos(execFileSync('git', ['show', `HEAD:${file}`], { cwd: root, encoding: 'utf8' }))
const recorded = demos(readFileSync(path.join(root, file), 'utf8'))
const changed = [...new Set([...committed.keys(), ...recorded.keys()])].filter(
  (name) => committed.get(name) !== recorded.get(name),
)

if (changed.length > 0) {
  console.error(`${file} is out of date: ${changed.join(', ')}`)
  console.error('Run "pnpm run docs:transcripts" and commit the file.')
  process.exit(1)
}
console.log(`${file} matches: ${recorded.size} recordings`)
