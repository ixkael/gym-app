import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { validate } from './validate.ts'
/** Reads the master YAML files from the project folder and checks them. */
export function loadFromDisk(root: string) {
  const poses = existsSync(join(root, 'poses')) ? readdirSync(join(root, 'poses')) : []
  return validate(readFileSync(join(root, 'exercises.yaml'), 'utf8'), readFileSync(join(root, 'programme.yaml'), 'utf8'), poses)
}
