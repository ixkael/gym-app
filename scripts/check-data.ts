import { loadFromDisk } from '../src/data/load-node.ts'
try {
  const { data, warnings } = loadFromDisk(process.cwd())
  for (const w of warnings) console.warn('warning: ' + w)
  console.log(`Programme data is valid: ${Object.keys(data.exercises).length} exercises, ${Object.keys(data.programme.sessions).length} sessions.`)
} catch (e) { console.error('\n' + (e as Error).message + '\n'); process.exit(1) }
