// Turns the two YAML texts into checked data, or throws one readable message
// that lists every problem found.
import { parse } from 'yaml'
import type { z } from 'zod'
import { handSchema, poseSchema } from '../motion/schema.ts'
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

/** `poseTexts`: the files in poses/ by name. Missing ones are warnings; faulty ones are errors. */
export function validate(exercisesText: string, programmeText: string, poseTexts: Record<string, string> = {}):
  { data: GymData; warnings: string[] } {
  const poseFiles = Object.keys(poseTexts)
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
    const swap = x.substitute
    for (const m of [x.muscles, swap?.muscles].flatMap(m => m ? [...m.primary, ...m.secondary] : []))
      if (!e.data.vocabulary.muscles.includes(m)) problems.push(`${EX} > "${x.id}": muscle "${m}" is not in the vocabulary`)
    for (const t of [...x.tendons, ...swap?.tendons ?? []])
      if (!e.data.vocabulary.tendons.includes(t)) problems.push(`${EX} > "${x.id}": tendon "${t}" is not in the vocabulary`)
    if (!x.motion === !x.stages) problems.push(`${EX} > "${x.id}": give either motion or stages, not both or neither`)
    if (!x.tips === !x.stages) problems.push(`${EX} > "${x.id}": give tips for the exercise, or for each stage when it has stages`)
    if (x.motion?.reuse_poses_from) known(x.motion.reuse_poses_from, `${EX} > "${x.id}"`)
    const wanted = x.stages ? Object.keys(x.stages).map(s => `${x.id}.${s}.json`) : [`${x.motion?.reuse_poses_from ?? x.id}.json`]
    if (swap) wanted.push(`${x.id}.substitute.json`)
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
    const at = `${PR} > rules > blocks > ${b}`, block = pr.rules.blocks[b]
    for (const f of block.focus) {
      known(f.exercise, at); f.sessions?.forEach(s => sessionKnown(s, at))
      if (!Object.values(pr.sessions).some(s => s.items.some(i => i.exercise === f.exercise))) problems.push(`${at}: focus exercise "${f.exercise}" is in no session`)
    }
    for (const c of block.changes) {
      known(c.exercise, at)
      for (const s of c.sessions) {
        sessionKnown(s, at)
        if (pr.sessions[s] && !pr.sessions[s].items.some(i => i.exercise === c.exercise)) problems.push(`${at}: "${c.exercise}" is not in session "${s}"`)
      }
      if (c.set?.exercise && known(c.set.exercise, at)) {
        const need = exercises[c.set.exercise].measure === 'hold-seconds' ? 'hold' : 'reps'
        if (!c.set[need]) problems.push(`${at}: "${c.set.exercise}" needs "${need}"`)
      }
    }
  }
  for (const t of pr.about.targets) for (const m of t.muscles) if (!e.data.vocabulary.muscles.includes(m)) problems.push(`${PR} > about > targets: muscle "${m}" is not in the vocabulary`)
  if (new Set(pr.about.sections.map(s => s.id)).size !== pr.about.sections.length) problems.push(`${PR} > about: two sections share an ID`)
  const all = `${PR} > rules`
  for (const s of [...pr.rules.blocks.not_in_sessions, pr.rules.wrist_light.session, ...pr.rules.wrist_light.replaces,
    ...Object.entries(pr.rules.daily_status.effects.yellow.replace_session).flat()]) sessionKnown(s, all)
  for (const [d, w] of Object.entries(pr.week)) for (const s of [w.session, w.silks]) if (s) sessionKnown(s, `${PR} > week > ${d}`)
  const steps = new Map<string, string>(), spoken = new Map<string, number>()
  for (const [w, wu] of Object.entries(pr.warmups)) for (const s of wu.steps) {
    if (exercises[s.id]) problems.push(`${PR} > warmups > ${w}: the ID "${s.id}" is already an exercise`)
    if ((steps.get(s.id) ?? s.text) !== s.text) problems.push(`${PR} > warmups > ${w}: the ID "${s.id}" is used for two different steps`)
    if (!steps.has(s.id) && !poseFiles.includes(`${s.id}.json`)) warnings.push(`no pose file poses/${s.id}.json; the app shows text only`)
    steps.set(s.id, s.text)
    if (s.poses) spoken.set(s.id, s.poses.length)
  }
  for (const [id, st] of Object.entries(pr.settings_defaults.skill_stages))
    if (known(id, `${PR} > skill_stages`) && !exercises[id].stages?.[st]) problems.push(`${PR} > skill_stages: "${id}" has no stage ${st}`)
  for (const x of e.data.exercises)
    if (x.stages && !pr.settings_defaults.skill_stages[x.id]) problems.push(`${PR} > skill_stages: no default stage for "${x.id}"`)

  const poses: GymData['poses'] = {}, hands: GymData['hands'] = {}
  for (const [file, source] of Object.entries(poseTexts)) {
    const at = `poses/${file}`, name = file.replace(/\.json$/, ''), [id, stage] = name.split('.')
    const motion = stage === 'substitute' ? exercises[id]?.substitute?.motion : stage ? exercises[id]?.stages?.[stage]?.motion : exercises[id]?.motion
    if (!motion && !steps.has(name)) { problems.push(`${at}: no exercise, stage or warm-up step has this name`); continue }
    let raw: unknown
    try { raw = JSON.parse(source) } catch (e) { problems.push(`${at}: ${(e as Error).message}`); continue }
    const viewsMatch = (views: string[]) => { if (motion && motion.views.join() !== views.join()) problems.push(`${at}: views are "${views.join(', ')}" but ${EX} says "${motion.views.join(', ')}"`) }
    if (raw && typeof raw === 'object' && 'hand' in raw) {
      const hand = handSchema.safeParse(raw)
      if (!hand.success) { problems.push(...issues(at, raw, hand.error)); continue }
      viewsMatch(hand.data.views); hands[name] = hand.data
      continue
    }
    const parsed = poseSchema.safeParse(raw)
    if (!parsed.success) { problems.push(...issues(at, raw, parsed.error)); continue }
    viewsMatch(parsed.data.views)
    for (const m of Object.keys(parsed.data.one_side ?? {})) if (!e.data.vocabulary.muscles.includes(m)) problems.push(`${at}: muscle "${m}" is not in the vocabulary`)
    const words = spoken.get(name)
    if (words !== undefined) parsed.data.poses.forEach((p, n) => { if ((p.says ?? n) >= words) problems.push(`${at}: position ${n + 1} has no text in ${PR}`) })
    poses[name] = parsed.data
  }

  if (problems.length) throw new DataError(problems)
  return { data: { exercises, programme: pr, poses, hands }, warnings }
}
