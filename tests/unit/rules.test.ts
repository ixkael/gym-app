import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { loadFromDisk } from '../../src/data/load-node.ts'
import { validate } from '../../src/data/validate.ts'
import { dailyStatus } from '../../src/rules/status.ts'
import { buildPlan, easierRir, fitToLimit, suggestSession, weekOfBlock, type PlanInput } from '../../src/rules/plan.ts'
import { buildSteps } from '../../src/rules/steps.ts'
import { canAskStandard, progression, stageSuggestion } from '../../src/rules/progress.ts'

const { data } = loadFromDisk(process.cwd())
const E = readFileSync('exercises.yaml', 'utf8'), P = readFileSync('programme.yaml', 'utf8')
const base: PlanInput = { sessionId: 'ring-push', block: 'A', week: 3, status: 'green', length: 'full',
  stages: { 'handstand-practice': 1, 'ring-support-hold': 2 }, day: 'wednesday' }
const plan = (o: Partial<PlanInput> = {}) => buildPlan(data, { ...base, ...o })
const sets = (o: Partial<PlanInput> = {}) => Object.fromEntries(plan(o).items.map(i => [i.slot, i.sets]))
const swap = (s: string, a: string, b: string) => { expect(s).toContain(a); return s.replace(a, b) }

describe('session plan (rule table in the brief)', () => {
  it('A, week 3, Full', () => {
    expect(sets()).toEqual({ '1': 1, '2': 3, '2+': 1, '3': 3, '4': 4, '5a': 3, '5b': 3, '6': 2 })
    expect(plan().items.find(i => i.slot === '3')!.rir).toEqual([1, 2])
  })
  it('A, week 3, Core ends after the side bend', () => expect(plan({ length: 'core' }).items.at(-1)!.exerciseId).toBe('side-bend-45'))
  it('A, week 1: every RIR target is 3', () => {
    expect(sets({ week: 1 })['4']).toBe(4)
    const rirs = plan({ week: 1 }).items.filter(i => i.rir).map(i => i.rir)
    expect(rirs.length).toBe(5); for (const r of rirs) expect(r).toEqual([3, 3])
  })
  it('A, week 7 deload', () => {
    expect(sets({ week: 7 })).toEqual({ '1': 1, '2': 2, '2+': 1, '3': 2, '4': 2, '5a': 2, '5b': 2, '6': 1 })
    expect(plan({ week: 7 }).items[0].practiceSeconds).toBe(600)
    for (const i of plan({ week: 7 }).items) if (i.rir) expect(i.rir).toEqual([3, 4])
  })
  it('B, week 3', () => expect(sets({ block: 'B' })).toMatchObject({ '5a': 4, '5b': 4, '4': 3 }))
  it('C, week 3', () => expect(sets({ block: 'C' })['2']).toBe(1))
  it.each(['A', 'B', 'C'] as const)('%s, week 3, Yellow', block => {
    const s = suggestSession(data, 'ring-push', 'yellow', { wristsStillSore: false, yoga: false })
    expect(s.sessionId).toBe('wrist-light')
    const p = plan({ block, status: 'yellow', sessionId: 'wrist-light' })
    expect(p.items.map(i => i.exerciseId)).toEqual(['pec-deck', 'cuff-lateral-raise', 'rope-pushdown', 'rear-delt-cable-flye', 'dead-bug'])
    expect(p.items.every(i => i.rir![0] === 3 && i.rir![1] === 3 && i.role !== 'skill')).toBe(true)
    expect(p.items[1].sets).toBe(3)
  })
  it('Green, wrists still sore', () => {
    expect(suggestSession(data, 'ring-push', 'green', { wristsStillSore: true, yoga: false }).sessionId).toBe('wrist-light')
    const p = plan({ sessionId: 'wrist-light' })
    expect(p.items.at(-1)).toMatchObject({ exerciseId: 'side-bend-45', sets: 3 })
    expect(p.items.every(i => i.rir![0] === 2 && i.rir![1] === 3)).toBe(true)
  })
  it('yoga offers wrist-light; Red offers nothing', () => {
    expect(suggestSession(data, 'ring-push', 'green', { wristsStillSore: false, yoga: true }).sessionId).toBe('wrist-light')
    expect(suggestSession(data, 'ring-push', 'red', { wristsStillSore: false, yoga: false }).sessionId).toBeNull()
  })
  it('Yellow overridden to Ring Push keeps the Yellow limits', () => {
    expect(plan({ status: 'yellow' }).items.map(i => i.slot)).toEqual(['3', '4'])
  })
  it('keeps the easier RIR', () => {
    expect(easierRir([3, 3], [3, 4])).toEqual([3, 4])
    expect(plan({ sessionId: 'wrist-light', status: 'yellow', week: 7 }).items[0].rir).toEqual([3, 4])
  })
  it('drops bonus work outside the focus past the time limit', () => {
    const items = plan({ block: 'B' }).items, orig = data.programme.sessions['ring-push'].items
    expect(fitToLimit(items, orig, 69, 70, ['cable-pushdown', 'cuff-lateral-raise']).map(i => i.slot)).toEqual(['1', '2', '2+', '3', '4', '5a', '5b'])
    expect(fitToLimit(items, orig, 53, 70, [])).toHaveLength(items.length)
  })
})

describe('daily status', () => {
  const r = data.programme.rules.daily_status
  const st = (baseline: number, lastNight: number, soreness = 0, nightBefore: number | null = null) =>
    dailyStatus(r, { baseline, lastNight, soreness, nightBefore }).status
  it.each([[55, 'green'], [56, 'yellow'], [58, 'yellow'], [59, 'red'], [55.4, 'green'], [55.5, 'yellow'], [58.5, 'red']])('baseline 52, %s', (n, s) => expect(st(52, n as number)).toBe(s))
  it('over 70 is Red, 70 is not', () => { expect(st(66, 71)).toBe('red'); expect(st(66, 70)).toBe('yellow') })
  it('soreness', () => { expect(st(52, 52, 5)).toBe('yellow'); expect(st(52, 52, 4)).toBe('green'); expect(st(52, 60, 5)).toBe('red') })
  it('two Yellow nights', () => {
    expect(st(52, 57, 0, 57)).toBe('red'); expect(st(52, 57, 0, 53)).toBe('yellow'); expect(st(52, 52, 5, 57)).toBe('yellow')
  })
})

describe('steps', () => {
  const steps = buildSteps(plan(), data.programme.warmups['push-day'])
  const show = (slot: string) => steps.filter(s => plan().items[s.item].slot.startsWith(slot)).map(s => `${s.kind === 'easy' ? 'e' : ''}${plan().items[s.item].slot}${s.side?.[0] ?? ''}${s.set}${s.rest ? 'R' : ''}`)
  it('pairs go a, b, rest', () => expect(show('5')).toEqual(['5a1', '5b1R', '5a2', '5b2R', '5a3', '5b3R']))
  it('sides go left, right, rest', () => expect(show('4').slice(0, 4)).toEqual(['4l1', '4r1R', '4l2', '4r2R']))
  it('two easy sets before the ring push-up', () => expect(show('3')).toEqual(['e31', 'e32', '31R', '32R', '33R']))
  it('no rest at the very end', () => expect(steps.at(-1)!.rest).toBeNull())
})

describe('progress', () => {
  const pd = plan().items.find(i => i.slot === '5a')!, pu = plan().items.find(i => i.slot === '3')!
  const o = { deload: false, loads: data.programme.rules.progression.applies_to_load, step: 2.5 }
  const r = (...reps: number[]) => reps.map(n => ({ weight: 20, reps: n, seconds: null, harder: false }))
  it('adds weight only at the top of every set', () => {
    expect(progression(pd, r(15, 15, 15), o)!.text).toContain('Add 2.5 kg')
    expect(progression(pd, r(15, 15, 14), o)!.top).toBe(false)
    expect(progression(pd, r(15, 15), o)!.top).toBe(false)
    expect(progression(pd, r(15, 15, 15).map(x => ({ ...x, harder: true })), o)!.text).not.toContain('Add')
    expect(progression(pd, r(15, 15, 15), { ...o, deload: true })!.text).not.toContain('Add')
  })
  it('only reports for the ring push-up', () => expect(progression(pu, r(12, 12, 12), o)!.text).toBe('Top of the range reached.'))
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
  it('misspelled ID', () => bad(E, swap(P, 'exercise: ring-push-up', 'exercise: ring-pushup'), /ring-push > 3: unknown exercise ID "ring-pushup"/))
  it('incomplete pair', () => bad(E, swap(P, 'exercise: cuff-lateral-raise, role: pair, pair: "5"', 'exercise: cuff-lateral-raise, role: pair'), /pair "5" is incomplete/))
  it('out of range', () => bad(E, swap(P, 'sets: 3, reps: [8, 12]', 'sets: 30, reps: [8, 12]'), /3 ring-push-up" > sets/))
  it('reversed range', () => bad(E, swap(P, 'reps: [8, 12]', 'reps: [12, 8]'), /must not be larger/))
  it('unknown muscle', () => bad(swap(E, 'primary: [obliques]', 'primary: [oblique]'), P, /muscle "oblique" is not in the vocabulary/))
  it('unknown field', () => bad(E, swap(P, 'tier: core,\n         sets: 3, reps: [8, 12]', 'tier: core,\n         set: 3, reps: [8, 12]'), /set/))
  it('missing poses only warn', () => expect(validate(E, P).warnings.length).toBeGreaterThan(0))
  it('sets: 4 in the YAML changes the plan', () => {
    const d = validate(E, swap(P, 'sets: 3, reps: [8, 12]', 'sets: 4, reps: [8, 12]')).data
    expect(buildPlan(d, base).items.find(i => i.slot === '3')!.sets).toBe(4)
  })
})
