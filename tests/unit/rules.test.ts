import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { loadFromDisk } from '../../src/data/load-node.ts'
import { validate } from '../../src/data/validate.ts'
import { dailyStatus } from '../../src/rules/status.ts'
import { addDays, buildPlan, easierRir, mondayOf, plannedFor, tooClose, fitToLimit, suggestSession, weekOfBlock, type PlanInput } from '../../src/rules/plan.ts'
import { buildSteps } from '../../src/rules/steps.ts'
import { weeklySets } from '../../src/rules/coverage.ts'
import { canAskStandard, extraAdvice, isExtra, progression, stageSuggestion } from '../../src/rules/progress.ts'

const { data } = loadFromDisk(process.cwd())
const E = readFileSync('exercises.yaml', 'utf8'), P = readFileSync('programme.yaml', 'utf8')
const base: PlanInput = { sessionId: 'ring-push', block: 'A', week: 3, status: 'green', length: 'full',
  stages: { 'handstand-practice': 1, 'ring-support-hold': 2, 'muscle-up-transition': 2 }, day: 'wednesday', secondExtraSet: false, yogaLastNight: false }
const plan = (o: Partial<PlanInput> = {}) => buildPlan(data, { ...base, ...o })
const sets = (o: Partial<PlanInput> = {}) => Object.fromEntries(plan(o).items.map(i => [i.slot, i.sets]))
const swap = (s: string, a: string, b: string) => { expect(s).toContain(a); return s.replace(a, b) }

describe('session plan', () => {
  it('Wednesday, A, week 3, Full', () => {
    expect(sets()).toEqual({ '1': 1, '2': 3, '2+': 1, '3': 3, '4': 4, '5a': 4, '5b': 4, '6': 2 })
    expect(plan().items.find(i => i.slot === '3')).toMatchObject({ exerciseId: 'ring-dip', rir: [1, 2], reps: [6, 10], rest: [150, 150] })
  })
  it('Core ends after the side bend', () => expect(plan({ length: 'core' }).items.at(-1)!.exerciseId).toBe('side-bend-45'))
  it('extra block sets: none in week 1, one in 2-3, a second in 4-6 only if all is well', () => {
    const n = (week: number, secondExtraSet = false) => sets({ week, secondExtraSet })['4']
    expect([n(1), n(2), n(3), n(4), n(4, true), n(6, true), n(3, true)]).toEqual([3, 4, 4, 4, 5, 5, 4])
  })
  it('week 1: every RIR target is 3', () => {
    const rirs = plan({ week: 1 }).items.filter(i => i.rir).map(i => i.rir)
    expect(rirs.length).toBe(5); for (const r of rirs) expect(r).toEqual([3, 3])
  })
  it('week 7 deload', () => {
    expect(sets({ week: 7 })).toEqual({ '1': 1, '2': 2, '2+': 1, '3': 2, '4': 2, '5a': 2, '5b': 2, '6': 1 })
    expect(plan({ week: 7 }).items[0].practiceSeconds).toBe(600)
    for (const i of plan({ week: 7 }).items) if (i.rir) expect(i.rir).toEqual([3, 4])
  })
  it('Block B: both halves of the lateral raise pair, front lever, easy transitions', () => {
    expect(sets({ block: 'B' })).toMatchObject({ '5a': 5, '5b': 5, '4': 3 })
    expect(plan({ block: 'B', sessionId: 'ring-pull' }).items[0]).toMatchObject({ exerciseId: 'tuck-front-lever', sets: 5, hold: [8, 10], reps: null, stage: null, rest: [150, 150] })
    expect(plan({ block: 'B', sessionId: 'bar-pull-silks' }).items[0].exerciseId).toBe('tuck-front-lever')
    expect(plan({ block: 'B', sessionId: 'bar-pull' }).items[0]).toMatchObject({ exerciseId: 'muscle-up-transition', sets: 2, reps: [1, 1] })
    expect(sets({ block: 'B', sessionId: 'ring-pull' })['3']).toBe(3) // face pull is a focus only in silks weeks
    expect(sets({ block: 'B', sessionId: 'bar-pull-silks', week: 2 })['6']).toBe(5)
  })
  it('Block C: one ring support set, pistol squats, no Friday handstands', () => {
    expect(sets({ block: 'C' })['2']).toBe(1)
    const p = plan({ block: 'C', sessionId: 'floor-legs', week: 1 }).items
    expect(p[0]).toMatchObject({ exerciseId: 'pistol-squat-box', reps: [5, 5], sets: 3, perSide: true })
    expect(sets({ block: 'C', sessionId: 'machine-legs' })).toMatchObject({ '1': 3, '2a': 5, '2b': 5, '3a': 4 })
  })
  it('Friday leaves out handstands after yoga', () => {
    expect(plan({ sessionId: 'floor-legs', week: 1 }).items[0]).toMatchObject({ exerciseId: 'handstand-practice', practiceSeconds: 420, cue: 'On parallettes, before anything else.' })
    expect(plan({ sessionId: 'floor-legs', week: 1, yogaLastNight: true }).items[0].exerciseId).toBe('split-squat')
  })
  it.each(['A', 'B', 'C'] as const)('%s, week 3, Yellow Wednesday', block => {
    expect(suggestSession(data, 'ring-push', 'yellow', { wristsStillSore: false, yoga: false }).sessionId).toBe('wrist-light')
    const p = plan({ block, status: 'yellow', sessionId: 'wrist-light' })
    expect(p.items.map(i => i.exerciseId)).toEqual(['pec-deck', 'db-lateral-raise', 'rope-pushdown', 'rear-delt-cable-flye', 'dead-bug'])
    expect(p.items.every(i => i.rir![0] === 3 && i.rir![1] === 3)).toBe(true); expect(p.items[1].sets).toBe(3)
  })
  it('Yellow on other days: same session, Core, no skills, 3 RIR', () => {
    expect(suggestSession(data, 'bar-pull', 'yellow', { wristsStillSore: false, yoga: false }).sessionId).toBe('bar-pull')
    expect(suggestSession(data, 'iron-push', 'yellow', { wristsStillSore: false, yoga: false }).sessionId).toBe('iron-push')
    const p = plan({ status: 'yellow', sessionId: 'bar-pull' }).items
    expect(p.map(i => i.slot)).toEqual(['2', '3', '4']); expect(p[0].rir).toEqual([3, 3])
  })
  it('sore wrists or yoga: wrist-light, with the side bend only on Wednesday', () => {
    for (const s of ['ring-push', 'iron-push']) for (const f of [{ wristsStillSore: true, yoga: false }, { wristsStillSore: false, yoga: true }])
      expect(suggestSession(data, s, 'green', f).sessionId).toBe('wrist-light')
    expect(suggestSession(data, 'bar-pull', 'green', { wristsStillSore: true, yoga: true }).sessionId).toBe('bar-pull')
    const p = plan({ sessionId: 'wrist-light' })
    expect(p.items.at(-1)).toMatchObject({ exerciseId: 'side-bend-45', sets: 3, rir: [2, 3] })
    expect(plan({ sessionId: 'wrist-light', day: 'saturday' }).items.at(-1)!.exerciseId).toBe('dead-bug')
  })
  it('Red offers nothing; Yellow limits hold when overridden', () => {
    expect(suggestSession(data, 'ring-push', 'red', { wristsStillSore: false, yoga: false }).sessionId).toBeNull()
    expect(plan({ status: 'yellow' }).items.map(i => i.slot)).toEqual(['3', '4'])
  })
  it('Full chosen on a Yellow or Red day is the whole session, unreduced', () => {
    for (const status of ['yellow', 'red'] as const) for (const sessionId of Object.keys(data.programme.sessions))
      expect(plan({ sessionId, status, asPlanned: true })).toEqual(plan({ sessionId, status: 'green' }))
  })
  it('keeps the easier RIR', () => {
    expect(easierRir([3, 3], [3, 4])).toEqual([3, 4])
    expect(plan({ sessionId: 'wrist-light', status: 'yellow', week: 7 }).items[0].rir).toEqual([3, 4])
  })
  it('stays under 70 minutes by dropping bonus work outside the focus, and says so', () => {
    const p = plan({ sessionId: 'floor-legs', week: 5, secondExtraSet: true })
    expect(p.dropped).toEqual(['Adductor machine', 'Cable knee drive']); expect(p.items.map(i => i.slot)).not.toContain('7a')
    expect(plan().dropped).toEqual([])
    const items = plan({ block: 'B' }).items, orig = data.programme.sessions['ring-push'].items
    expect(fitToLimit(items, orig, 69, 70, ['db-lateral-raise']).map(i => i.slot)).toEqual(['1', '2', '2+', '3', '4', '5a', '5b'])
  })
  it('every session builds in every block, week and status', () => {
    for (const sessionId of Object.keys(data.programme.sessions)) for (const block of ['A', 'B', 'C'] as const) for (let week = 1; week <= 7; week++)
      for (const status of ['green', 'yellow', 'red'] as const) for (const length of ['core', 'full'] as const) {
        const p = plan({ sessionId, block, week, status, length })
        expect(p.items.length).toBeGreaterThan(1)
        for (const i of p.items) expect(!!i.reps || !!i.hold || !!i.practiceSeconds).toBe(true)
        expect(buildSteps(p, data.programme.warmups[data.programme.sessions[sessionId].warmup]).length).toBeGreaterThan(p.items.length)
      }
  })
})

describe('the week', () => {
  it('plans each day, with and without silks', () => {
    const w = (silks: boolean) => ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'].map(d => plannedFor(data, d, silks).sessionId)
    expect(w(false)).toEqual(['machine-legs', null, 'ring-push', 'bar-pull', 'floor-legs', 'iron-push', 'ring-pull'])
    expect(w(true)).toEqual(['machine-legs', null, 'ring-push', 'bar-pull-silks', 'floor-legs', 'iron-push', null])
    expect(mondayOf('2027-01-03')).toBe('2026-12-28'); expect(mondayOf('2026-12-28')).toBe('2026-12-28'); expect(addDays('2026-12-31', 3)).toBe('2027-01-03')
  })
  it('warns about the same kind of session within 3 days', () => {
    const past = [{ date: '2026-12-30', name: 'Ring Push', pattern: 'push' }]
    expect(tooClose(data, 'iron-push', '2027-01-01', past)).toMatch(/Ring Push 2 days ago/)
    expect(tooClose(data, 'iron-push', '2027-01-02', past)).toBeNull(); expect(tooClose(data, 'bar-pull', '2026-12-31', past)).toBeNull()
  })
})

describe('the programme explained', () => {
  const { about, sessions, rules } = data.programme
  it('counts a week: chest from both dips, the incline press and the pec deck', () => {
    expect(weeklySets(data, false).chest).toBe(3 + 3 + 3 + 3)
    // Raises 4 + 4, and half of the 3 sets of shoulder press and, without silks, of the 2 of the Y-raise.
    expect(weeklySets(data, false)['side-delts']).toBe(8 + 1.5 + 1); expect(weeklySets(data, true)['side-delts']).toBe(8 + 1.5)
  })
  it('every muscle reaches the bottom of its range, with and without silks', () => {
    for (const silks of [false, true]) { const n = weeklySets(data, silks); for (const t of about.targets) for (const m of t.muscles) expect(n[m] ?? 0, `${m}, silks ${silks}`).toBeGreaterThanOrEqual(t.from) }
  })
  it('the usual week fits the limits: 70 minutes, and 40 on Monday', () => {
    for (const s of Object.values(sessions)) expect(s.minutes.full).toBeLessThanOrEqual(rules.max_session_minutes); expect(sessions['machine-legs'].minutes.full).toBeLessThanOrEqual(40)
  })
  it('Saturday: a fly after the presses, dumbbells for the raise, no kneeling crunch', () => {
    expect(plan({ sessionId: 'iron-push', day: 'saturday' }).items.map(i => [i.exerciseId, i.sets])).toEqual([['weighted-dip', 3], ['seated-shoulder-press', 3], ['incline-press', 3], ['pec-deck', 3],
      ['overhead-triceps-extension', 4], ['seated-db-lateral-raise', 4], ['reverse-crunch', 4], ['cable-external-rotation', 2]])
    expect(sets({ sessionId: 'iron-push', block: 'B' })).toMatchObject({ '5a': 5, '5b': 5 })
  })
  it('exercises taken out are in no session, but stay in the library for the log', () => {
    for (const id of ['cuff-lateral-raise', 'cable-crunch', 'cable-chop']) { expect(data.exercises[id]).toBeTruthy(); expect(Object.values(sessions).some(s => s.items.some(i => i.exercise === id))).toBe(false) }
  })
})

describe('daily status', () => {
  const r = data.programme.rules.daily_status
  const st = (baseline: number, lastNight: number, soreness = 0, nightBefore: number | null = null) =>
    dailyStatus(r, { baseline, lastNight, soreness, nightBefore }).status
  it.each([[55, 'green'], [56, 'yellow'], [58, 'yellow'], [59, 'red'], [55.4, 'green'], [55.5, 'yellow'], [58.5, 'red']])('baseline 52, %s', (n, s) => expect(st(52, n as number)).toBe(s))
  it('over 70 is Red, 70 is not', () => { expect(st(66, 71)).toBe('red'); expect(st(66, 70)).toBe('yellow') })
  it('soreness', () => { expect(st(52, 52, 5)).toBe('yellow'); expect(st(52, 52, 4)).toBe('green'); expect(st(52, 60, 5)).toBe('red') })
  it('no usual value yet: soreness decides', () => { const f = (soreness: number) => dailyStatus(r, { baseline: null, lastNight: 80, nightBefore: null, soreness }).status; expect(f(2)).toBe('green'); expect(f(5)).toBe('yellow') })
  it('raised limits', () => { const f = (lastNight: number, baseline = 52) => dailyStatus(r, { baseline, lastNight, nightBefore: null, soreness: 0, raise: 2 }).status; expect([f(57), f(58), f(60), f(61), f(71, 68)]).toEqual(['green', 'yellow', 'yellow', 'red', 'red']) })
  it('two Yellow nights', () => {
    expect(st(52, 57, 0, 57)).toBe('red'); expect(st(52, 57, 0, 53)).toBe('yellow'); expect(st(52, 52, 5, 57)).toBe('yellow')
  })
})

describe('steps', () => {
  const steps = buildSteps(plan(), data.programme.warmups['push-day'])
  const show = (slot: string) => steps.filter(s => plan().items[s.item].slot.startsWith(slot)).map(s => `${s.kind === 'easy' ? 'e' : ''}${plan().items[s.item].slot}${s.side?.[0] ?? ''}${s.set}${s.rest ? 'R' : ''}`)
  it('pairs go a, b, rest', () => expect(show('5')).toEqual(['5al1', '5ar1', '5b1R', '5al2', '5ar2', '5b2R', '5al3', '5ar3', '5b3R', '5al4', '5ar4', '5b4R']))
  it('sides go left, right, rest', () => expect(show('4').slice(0, 4)).toEqual(['4l1', '4r1R', '4l2', '4r2R']))
  it('two easy sets before the main exercise', () => expect(show('3')).toEqual(['e31', 'e32', '31R', '32R', '33R']))
  it('no rest at the very end', () => expect(steps.at(-1)!.rest).toBeNull())
})

describe('progress', () => {
  const pd = plan().items.find(i => i.slot === '5b')!, pu = plan({ sessionId: 'ring-pull', week: 1 }).items.find(i => i.slot === '2')!
  const o = { deload: false, loads: data.programme.rules.progression.applies_to_load, step: 2.5 }
  const r = (...reps: number[]) => reps.map(n => ({ weight: 20, reps: n, seconds: null, harder: false }))
  it('adds weight only at the top of every set', () => {
    expect(progression(pd, r(15, 15, 15, 15), o)!.text).toContain('Add 2.5 kg')
    expect(progression(pd, r(15, 15, 15, 14), o)!.top).toBe(false)
    expect(progression(pd, r(15, 15, 15), o)!.top).toBe(false)
    expect(progression(pd, r(15, 15, 15, 15).map(x => ({ ...x, harder: true })), o)!.text).not.toContain('Add')
    expect(progression(pd, r(15, 15, 15, 15), { ...o, deload: true })!.text).not.toContain('Add')
  })
  it('extra sets are the last ones, and only those on top of the usual number', () => {
    const extra = (o: Partial<PlanInput>) => Object.fromEntries(plan(o).items.filter(i => i.extra).map(i => [i.slot, i.extra]))
    expect(extra({ week: 1 })).toEqual({}); expect(extra({ week: 3 })).toEqual({ '4': 1 }); expect(extra({ week: 5, secondExtraSet: true })).toEqual({ '4': 2 })
    expect(extra({ week: 7 })).toEqual({}); expect(extra({ block: 'B' })).toEqual({ '5a': 1, '5b': 1 })
    const bend = plan({ week: 5, secondExtraSet: true }).items.find(i => i.slot === '4')!
    expect([1, 2, 3, 4, 5].map(n => isExtra(bend, n))).toEqual([false, false, false, true, true])
    // A plan saved before this existed flags nothing.
    expect(isExtra({ ...bend, extra: undefined }, 5)).toBe(false)
  })
  it('an extra set is advised only on a good day', () => {
    const bend = plan().items.find(i => i.slot === '4')!, low = bend.reps![0], ok = r(low, low, low)
    expect(extraAdvice(bend, 3, ok, 'green')).toBeNull(); expect(extraAdvice(bend, 4, [], 'green')).toMatchObject({ go: false })
    // Skipping the extra set does not hold the weight back.
    const top = bend.reps![1]; expect(progression(bend, r(...Array(6).fill(top)), o)!.top).toBe(true); expect(progression(bend, r(...Array(5).fill(top)), o)!.top).toBe(false)
    expect(extraAdvice(bend, 4, ok, 'green')).toMatchObject({ go: true })
    expect(extraAdvice(bend, 4, ok, 'yellow')).toEqual({ go: false, text: 'Leave it out: today is a Yellow day.' })
    expect(extraAdvice(bend, 4, ok, 'red')).toMatchObject({ go: false })
    expect(extraAdvice(bend, 4, r(low, low, low - 1), 'green')).toEqual({ go: false, text: 'Leave it out: a set fell below the range.' })
    expect(extraAdvice(bend, 4, ok.map((x, i) => ({ ...x, harder: i === 1 })), 'green')).toMatchObject({ go: false, text: expect.stringContaining('harder') })
  })
  it('only reports for bodyweight exercises', () => expect(progression(pu, r(12, 12, 12), o)!.text).toBe('Top of the range reached.'))
  it('stage changes', () => {
    const rs = data.exercises['ring-support-hold']
    const a = (date: string, met: boolean, stage = 2) => ({ date, met, stage })
    expect(stageSuggestion(rs, 2, [a('2027-01-06', true), a('2027-01-13', true)])).toBe('up')
    expect(stageSuggestion(rs, 2, [a('2027-01-06', true, 1), a('2027-01-13', true)])).toBeNull()
    expect(stageSuggestion(rs, 3, [a('2027-01-06', true, 3), a('2027-01-13', true, 3)])).toBeNull()
    expect(stageSuggestion(rs, 2, [a('2027-01-06', false), a('2027-01-13', false)])).toBe('back')
    expect(stageSuggestion(rs, 2, [a('2027-01-12', false), a('2027-01-13', false)])).toBeNull()
    expect(stageSuggestion(rs, 1, [a('2027-01-06', false, 1), a('2027-01-13', false, 1)])).toBeNull()
    expect(canAskStandard(rs, plan().items[1])).toBe(true)
    expect(canAskStandard(rs, plan({ week: 7 }).items[1])).toBe(false)
  })
  it('weeks', () => { expect(weekOfBlock('2026-12-28', '2026-12-30')).toBe(1); expect(weekOfBlock('2026-12-28', '2027-01-04')).toBe(2); expect(weekOfBlock('2026-12-28', '2027-02-15')).toBe(8) })
})

describe('data checks fail readably', () => {
  const bad = (e: string, p: string, m: RegExp) => expect(() => validate(e, p)).toThrow(m)
  it('misspelled ID', () => bad(E, swap(P, 'exercise: ring-dip', 'exercise: ring-dipp'), /ring-push > 3: unknown exercise ID "ring-dipp"/))
  it('incomplete pair', () => bad(E, swap(P, 'exercise: db-lateral-raise, role: pair, pair: "5"', 'exercise: db-lateral-raise, role: pair'), /pair "5" is incomplete/))
  it('out of range', () => bad(E, swap(P, 'sets: 3, reps: [6, 10]', 'sets: 30, reps: [6, 10]'), /3 ring-dip" > sets/))
  it('reversed range', () => bad(E, swap(P, 'reps: [6, 10]', 'reps: [10, 6]'), /must not be larger/))
  it('no tips', () => bad(swap(E, 'tips:', 'hints:'), P, /tips/))
  it('a tip too long for the phone', () => bad(E.replace(/(tips:\n +form: ).*/, `$1${'x'.repeat(116)}`), P, /tips > form/))
  it('no comparison with similar exercises', () => bad(swap(E, 'choice:', 'chosen:'), P, /choice/))
  it('a replacement without tips', () => bad(E.replace(/(substitute:\n[\s\S]*?)tips:/, '$1hints:'), P, /substitute/))
  it('unknown muscle', () => bad(swap(E, 'primary: [obliques]', 'primary: [oblique]'), P, /muscle "oblique" is not in the vocabulary/))
  it('unknown field', () => bad(E, swap(P, 'tier: core, sets: 3, reps: [6, 10]', 'tier: core, set: 3, reps: [6, 10]'), /set/))
  it('missing poses only warn', () => expect(validate(E, P).warnings.length).toBeGreaterThan(0))
  it('sets: 4 in the YAML changes the plan', () => {
    const d = validate(E, swap(P, 'sets: 3, reps: [6, 10]', 'sets: 4, reps: [6, 10]')).data
    expect(buildPlan(d, base).items.find(i => i.slot === '3')!.sets).toBe(4)
  })
})
