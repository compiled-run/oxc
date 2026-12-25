// Reads a committed benchmark report. The reports were measured before the
// language was named TSUI and are kept as they were written, so their field and
// assertion names carry the earlier name. This gives them the current one.
import { readFile } from 'node:fs/promises'

export async function readBenchmarkReport(file) {
  const text = await readFile(file, 'utf8')
  return JSON.parse(
    text.replaceAll('TSRX', 'TSUI').replaceAll('Tsrx', 'Tsui').replace(/"tsrx([A-Z])/g, '"tsui$1'),
  )
}
