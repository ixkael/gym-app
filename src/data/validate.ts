// Turns the two YAML texts into checked data, or throws one readable message
// that lists every problem found.
import { parse } from 'yaml'
import type { z } from 'zod'
import { exercisesFile, programmeFile, type GymData } from './schema.ts'

export class DataError extends Error {
  constructor(public problems: string[]) {
    super(`The programme data has ${problems.length} problem(s):\n` + problems.map(p => '  - ' + p).join('\n'))
    this.name = 'DataError'
  }
}

function read(file: string, source: string): any {
  try { return parse(source) } catch (e) { throw new DataError([`${file}: ${(e as Error).message}`]) }
}

function where(file: string, raw: any, path: PropertyKey[]): string {
  const parts: string[] = []
  let node = raw
  for (const key of path) {
    node = node?.[key as any]
    const label = typeof key === 'number' ? node?.id ?? (node?.exercise && `${node.slot} ${node.exercise}`) : null
    parts.push(label ? `"${label}"` : typeof key === 'number' ? `entry ${key + 1}` : String(key))
  }
  return `${file} > ${parts.join(' > ')}`
}

const issues = (file: string, raw: any, error: z.ZodError) =>
  error.issues.map(i => `${where(file, raw, i.path)}: ${i.message}`)

/** `poseFiles`: names present in poses/. Missing ones are warnings, not errors. */
export function validate(exercisesText: string, programmeText: string, poseFiles: string[] = []):
  { data: GymData; warnings: string[] } {
  const EX = 'exercises.yaml', PR = 'programme.yaml'
  const rawE = read(EX, exercisesText), rawP = read(PR, programmeText)
  const e = exercisesFile.safeParse(rawE), p = programmeFile.safeParse(rawP)
  const problems = [
    ...(e.success ? [] : issues(EX, rawE, e.error)),
    ...(p.success ? [] : issues(PR, rawP, p.error)),
  ]
  if (!e.success || !p.success) throw new DataError(problems)

  const warnings: string[] = []
  const exercises: GymData['exercises'] = {}
  for (const x of e.data.exercises) {
    if (exercises[x.id]) problems.push(`${EX}: the ID "${x.id}" is used twice`)
    exercises[x.id] = x
  }
  const known = (id: string, place: string) => {
    if (!exercises[id]) problems.push(`${place}: unknown exercise ID "${id}". Known IDs: ${Object.keys(exercises).join(', ')}`)
    return !!exercises[id]
  }

  for (const x of e.data.exercises) {
    for (const m of [...x.muscles.primary, ...x.muscles.secondary])
      if (!e.data.vocabulary.muscles.includes(m)) problems.push(`${EX} > "${x.id}": muscle "${m}" is not in the vocabulary`)
    for (const t of x.tendons)
      if (!e.data.vocabulary.tendons.includes(t)) problems.push(`${EX} > "${x.id}": tendon "${t}" is not in the vocabulary`)
    if (!x.motion === !x.stages) problems.push(`${EX} > "${x.id}": give either motion or stages, not both or neither`)
    if (x.motion?.reuse_poses_from) known(x.motion.reuse_poses_from, `${EX} > "${x.id}"`)
    const wanted = x.stages ? Object.keys(x.stages).map(s => `${x.id}.${s}.json`) : [`${x.motion?.reuse_poses_from ?? x.id}.json`]
    for (const f of wanted) if (!poseFiles.includes(f)) warnings.push(`no pose file poses/${f}; the app shows a placeholder`)
  }

  const pr = p.data
  const sessionKnown = (id: string, place: string) => {
    if (!pr.sessions[id]) problems.push(`${place}: unknown session "${id}"`)
  }
  for (const [sid, s] of Object.entries(pr.sessions)) {
    const at = `${PR} > sessions > ${sid}`
    if (!pr.warmups[s.warmup]) problems.push(`${at}: unknown warm-up "${s.warmup}"`)
    if (new Set(s.items.map(i => i.slot)).size !== s.items.length) problems.push(`${at}: two items share a slot`)
    s.items.forEach((it, n) => {
      const here = `${at} > ${it.slot}`
      if (!known(it.exercise, here)) return
      const measure = exercises[it.exercise].measure
      const need = { 'reps': 'reps', 'reps-per-side': 'reps', 'hold-seconds': 'hold', 'practice-time': 'practice_minutes' } as const
      if (it[need[measure]] === undefined) problems.push(`${here}: "${it.exercise}" is measured in ${measure}, so it needs "${need[measure]}"`)
      if (measure !== 'practice-time' && it.sets === undefined) problems.push(`${here}: "sets" is missing`)
      if (measure === 'reps-per-side' && !it.per_side) problems.push(`${here}: "${it.exercise}" needs per_side: true`)
      if (it.pair) {
        const mates = s.items.filter(o => o.pair === it.pair)
        if (mates.length !== 2) { problems.push(`${here}: pair "${it.pair}" is incomplete; it has ${mates.length} exercise(s) and needs 2`); return }
        if (mates[0] === it) {
          if (s.items[n + 1] !== mates[1]) problems.push(`${here}: the two halves of pair "${it.pair}" must be next to each other`)
          if (mates[0].sets !== mates[1].sets) problems.push(`${here}: the two halves of pair "${it.pair}" need the same number of sets`)
          if (mates[0].tier !== mates[1].tier) problems.push(`${here}: the two halves of pair "${it.pair}" need the same tier`)
        }
      }
    })
  }
  for (const b of ['A', 'B', 'C'] as const) {
    const at = `${PR} > rules > blocks > ${b}`
    for (const id of Object.keys({ ...pr.rules.blocks[b].add_sets, ...pr.rules.blocks[b].set_sets })) known(id, at)
  }
  pr.rules.blocks.applies_to_sessions.forEach(s => sessionKnown(s, `${PR} > rules > blocks > applies_to_sessions`))
  for (const [a, b] of Object.entries(pr.rules.daily_status.effects.yellow.replace_session)) {
    sessionKnown(a, `${PR} > rules > replace_session`); sessionKnown(b, `${PR} > rules > replace_session`)
  }
  for (const [w, wu] of Object.entries(pr.warmups)) for (const [s, x] of Object.entries(wu.ramp_up?.before ?? {})) {
    sessionKnown(s, `${PR} > warmups > ${w}`); known(x, `${PR} > warmups > ${w}`)
  }
  for (const [id, st] of Object.entries(pr.settings_defaults.skill_stages))
    if (known(id, `${PR} > skill_stages`) && !exercises[id].stages?.[st]) problems.push(`${PR} > skill_stages: "${id}" has no stage ${st}`)
  for (const x of e.data.exercises)
    if (x.stages && !pr.settings_defaults.skill_stages[x.id]) problems.push(`${PR} > skill_stages: no default stage for "${x.id}"`)

  if (problems.length) throw new DataError(problems)
  return { data: { exercises, programme: pr }, warnings }
}
