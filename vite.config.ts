import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { loadFromDisk } from './src/data/load-node.ts'

const root = import.meta.dirname
const ID = 'virtual:gym-data'

/** Checks the YAML and hands the result to the app. Bad data stops the build. */
const gymData = (): Plugin => ({
  name: 'gym-data',
  resolveId: id => (id === ID ? '\0' + ID : undefined),
  load(id) {
    if (id !== '\0' + ID) return
    for (const f of ['exercises.yaml', 'programme.yaml', ...readdirSync(join(root, 'poses')).map(p => `poses/${p}`)]) this.addWatchFile(join(root, f))
    return `export default ${JSON.stringify(loadFromDisk(root).data)}`
  },
})

/** Writes sw.js with the exact list of files the app needs offline. */
const offline = (): Plugin => ({
  name: 'offline',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const statics = ['manifest.webmanifest', 'icon-180.png', 'icon-512.png']
    const files = ['./', ...Object.keys(bundle).filter(f => f !== 'index.html'), ...statics]
    const hash = createHash('sha256')
    for (const f of Object.values(bundle)) hash.update(f.fileName).update(f.type === 'chunk' ? f.code : f.source)
    for (const f of statics) hash.update(readFileSync(join(root, 'public', f)))
    const source = readFileSync(join(root, 'src/sw.js'), 'utf8')
      .replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files))
    this.emitFile({ type: 'asset', fileName: 'sw.js', source })
  },
})

export default defineConfig({ base: './', plugins: [react(), gymData(), offline()] })
