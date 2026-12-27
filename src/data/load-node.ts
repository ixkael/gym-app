import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { validate } from './validate.ts'
/** Reads the master YAML files from the project folder and checks them. */
export function loadFromDisk(root: string) {
  const dir = join(root, 'poses'), names = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.json')) : []
  const poses = Object.fromEntries(names.map(f => [f, readFileSync(join(dir, f), 'utf8')]))
  return validate(readFileSync(join(root, 'exercises.yaml'), 'utf8'), readFileSync(join(root, 'programme.yaml'), 'utf8'), poses)
}
