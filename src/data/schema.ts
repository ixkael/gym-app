// Shape and range checks for exercises.yaml and programme.yaml.
// Used at build time only: a mistake stops the build with a readable message.
import { z } from 'zod'
import type { HandFile, PoseFile } from '../motion/schema.ts'

const range = (lo: number, hi: number) =>
  z.tuple([z.number().min(lo).max(hi), z.number().min(lo).max(hi)])
    .refine(([a, b]) => a <= b, 'the first number must not be larger than the second')
const text = z.string().min(1)
const id = z.string().regex(/^[a-z0-9-]+$/, 'IDs use lower-case letters, digits and hyphens')

const motion = z.strictObject({
  loop: z.boolean(),
  views: z.array(z.enum(['side', 'front', 'back', 'hand-close-up'])).min(1),
  inset: text.optional(),
  tempo_seconds: z.record(z.string(), z.number().min(0).max(20)).optional(),
  reuse_poses_from: id.optional(),
  poses: z.array(text).min(1).max(5),
})
/** Shown during the set and while resting, so each must be readable at a glance. */
const tip = text.max(115, 'a tip has at most 115 characters')
const tips = z.strictObject({
  /** What keeps the movement right. */ form: tip,
  /** Where it should be felt, and what to change when it is felt elsewhere. */ feel: tip,
  /** How to pace the set and when to stop. */ full_set: tip,
  /** Which goal it serves. */ why: tip,
})
const reason = text.max(170, 'a reason has at most 170 characters')
/** Why this exercise and not a similar one: its place in this week, then what each alternative does better or worse. */
const choice = z.strictObject({ here: reason, others: z.array(z.strictObject({ name: text.max(45), why: reason })).min(2).max(4) })
const muscles = z.strictObject({ primary: z.array(text).min(1), secondary: z.array(text) })
const stage = z.strictObject({
  name: text, work: text, standard: text, standard_sets: z.number().int().min(1).max(10).optional(),
  cue_override: text.optional(), tips, motion,
})
export const exerciseSchema = z.strictObject({
  id, name: text,
  measure: z.enum(['reps', 'reps-per-side', 'hold-seconds', 'practice-time']),
  load: z.enum(['none', 'bodyweight', 'band', 'plate', 'stack', 'belt', 'dumbbell']),
  gear: z.array(text),
  programme_cue: text.nullable(),
  how_to: text.optional(),
  setup: z.array(text), cues: z.array(text),
  mistakes: z.array(z.strictObject({ see: text, fix: text })),
  muscles,
  tendons: z.array(text),
  /** With stages, each stage has its own. */
  tips: tips.optional(),
  choice,
  stages: z.record(z.string(), stage).optional(),
  motion: motion.optional(),
  /** Its picture is poses/<exercise-id>.substitute.json. Muscles and tendons are given only where they differ. */
  substitute: z.strictObject({ name: text, prescription: text.nullable(), muscles: muscles.optional(), tendons: z.array(text).optional(), tips, motion }).nullable(),
  video: text.optional(),
})
export const exercisesFile = z.strictObject({
  vocabulary: z.strictObject({ muscles: z.array(text), tendons: z.array(text) }),
  exercises: z.array(exerciseSchema).min(1),
})

const status = z.enum(['green', 'yellow', 'red'])
const day = z.enum(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'])
const sets = z.number().int().min(1).max(10)
export const itemSchema = z.strictObject({
  slot: text, exercise: id, role: text.optional(), pair: text.optional(),
  tier: z.enum(['core', 'bonus']),
  sets: sets.optional(), reps: range(1, 100).optional(), hold: range(1, 600).optional(),
  practice_minutes: z.number().min(1).max(60).optional(),
  per_side: z.boolean().optional(),
  rest: z.union([z.number().min(0).max(600), range(0, 600)]).nullable(),
  rir: range(0, 5).nullable(),
  cue: text.optional(), easy_sets: text.optional(), skip_if: z.literal('yoga-last-night').optional(),
  only_when: z.strictObject({ day: day.optional(), status_not: status.optional() }).optional(),
})
const sessionSchema = z.strictObject({
  name: text, day: day.nullable(), kind: text, pattern: z.enum(['push', 'pull', 'legs']), summary: text,
  minutes: z.strictObject({ core: z.number(), full: z.number() }),
  limits: text.optional(), warmup: text,
  /** Why this workout is built this way, shown before it starts. */
  why: z.array(text).min(1),
  items: z.array(itemSchema).min(1),
})
const block = z.strictObject({
  name: text,
  focus: z.array(z.strictObject({ exercise: id, sessions: z.array(id).optional() })),
  changes: z.array(z.strictObject({
    exercise: id, sessions: z.array(id).min(1), skip: z.literal(true).optional(),
    set: z.strictObject({ exercise: id.optional(), sets: sets.optional(), reps: range(1, 100).optional(), hold: range(1, 600).optional() }).optional(),
  }).refine(c => !c.skip !== !c.set, 'give either set or skip')).default([]),
  start_requires: text.optional(),
})
const week = z.strictObject({
  rir_override: range(0, 5).optional(), sets_multiplier: z.number().gt(0).max(1).optional(),
  round: z.literal('up').optional(), note: text.optional(),
  focus_extra_sets: z.number().int().min(0).max(4).optional(), second_set_is_conditional: z.boolean().optional(),
})
export const programmeFile = z.strictObject({
  schema_version: z.literal(1), programme_version: text,
  settings_defaults: z.strictObject({
    block: z.enum(['A', 'B', 'C']), block_start_date: z.string().nullable(),
    sleeping_hr_baseline: z.number().min(30).max(100).nullable(),
    skill_stages: z.record(id, z.number().int().min(1).max(3)),
  }),
  week: z.record(day, z.strictObject({ session: id.nullable(), silks: id.nullable(), note: text.optional() })),
  sessions: z.record(id, sessionSchema),
  warmups: z.record(id, z.strictObject({
    minutes: z.number().min(1).max(30),
    steps: z.array(z.strictObject({
      id, text, seconds: z.number().min(5).max(900).optional(), loads_wrists: z.boolean().optional(),
      /** What the picture says at each position. */
      poses: z.array(text).min(1).max(5).optional(),
    })),
    ramp_up: z.strictObject({ sets: z.number().int().min(1).max(5) }).optional(),
  })),
  explanations: z.strictObject({
    soreness: z.array(z.strictObject({ from: z.number().int().min(0).max(10), text })).min(1)
      .refine(l => l[0].from === 0 && l.every((x, i) => !i || x.from > l[i - 1].from), 'start at 0 and go up'),
    soreness_note: text, rir: text, status: z.strictObject({ green: text, yellow: text, red: text }),
  }),
  /** The reasoning behind the programme: read in the app and printed in the PDF. */
  about: z.strictObject({
    targets: z.array(z.strictObject({ name: text, from: z.number(), to: z.number().nullable(), muscles: z.array(text).min(1) })),
    sections: z.array(z.strictObject({ id, title: text, /** Worked out from the programme itself. */ table: z.enum(['weekly-sets', 'blocks']).optional(),
      items: z.array(z.strictObject({ name: text.optional(), text })).min(1) })).min(1),
    sources: z.array(z.strictObject({ name: text, url: z.url().nullable() })),
  }),
  rules: z.strictObject({
    daily_status: z.strictObject({
      green: z.strictObject({ max_above_baseline: z.number() }),
      yellow: z.strictObject({ min_above_baseline: z.number(), max_above_baseline: z.number() }),
      red: z.strictObject({ min_above_baseline: z.number(), or_absolute_above: z.number() }),
      soreness_yellow_at: z.number().min(0).max(10),
      raise_limits_by: z.number().min(0).max(5),
      two_yellow_nights_make_next_day_red: z.boolean(),
      effects: z.strictObject({
        green: z.strictObject({ gym: z.literal('as-planned') }),
        yellow: z.strictObject({
          gym: z.literal('core-only'), rir_override: range(0, 5), skills: z.literal('none'),
          replace_session: z.record(id, id),
        }),
        red: z.strictObject({ gym: z.literal('none') }),
      }),
    }),
    wrist_light: z.strictObject({ session: id, replaces: z.array(id), when: z.array(z.enum(['wrists-still-sore', 'yoga-same-day'])) }),
    blocks: z.strictObject({
      length_weeks: z.number().int().min(1).max(20), A: block, B: block, C: block,
      not_in_sessions: z.array(id),
    }),
    weeks: z.record(z.string().regex(/^\d+$/), week),
    order: z.tuple([z.literal('choose-session'), z.literal('block'), z.literal('week'),
      z.literal('daily-status'), z.literal('core-or-full')]),
    max_session_minutes: z.number(),
    spacing: z.strictObject({ same_pattern_days: z.number().int().min(0).max(7) }),
    progression: z.strictObject({ when: text, then: text, applies_to_load: z.array(text) }),
    skill_stages: z.strictObject({ move_up: text, move_back: text, decided_by: z.literal('person') }),
    pain: z.strictObject({ signs: text, action: text, escalate: text }),
  }),
})

export type Exercise = z.infer<typeof exerciseSchema>
export type Tips = z.infer<typeof tips>
export type Choice = z.infer<typeof choice>
export type Item = z.infer<typeof itemSchema>
export type Programme = z.infer<typeof programmeFile>
export type Session = Programme['sessions'][string]
export type Status = z.infer<typeof status>
export type BlockName = 'A' | 'B' | 'C'
/** `poses` holds the moving pictures by file name, e.g. "ring-dip" or "handstand-practice.2"; `hands` the close-ups of a hand. */
export interface GymData { exercises: Record<string, Exercise>; programme: Programme; poses: Record<string, PoseFile>; hands: Record<string, HandFile> }
