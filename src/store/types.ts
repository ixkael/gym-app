import type { BlockName, Status } from '../data/schema.ts'
import type { Plan, Range } from '../rules/plan.ts'
import type { Step } from '../rules/steps.ts'
import type { StandardAnswer } from '../rules/progress.ts'

export interface Settings {
  block: BlockName; blockStart: string | null; baseline: number | null
  stages: Record<string, number>
  weightSteps: Record<string, number>
  soundOnSilent: boolean
  lastBackup: string | null
  /** Monday of a week -> silks that Sunday. Not listed means yes, as most weeks have silks. */
  silks: Record<string, boolean>
  pausedOn: string | null
  raiseLimits: boolean
}
export interface CheckIn {
  baseline: number | null; lastNight: number | null; nightBefore: number | null
  soreness: number; wristsSore: boolean; wristsStillSore: boolean; yoga: boolean; yogaLastNight?: boolean; secondExtraSet?: boolean
  status: Status; reason: string
}
/** One logged set. Self-contained: later programme edits never change it. */
export interface LoggedSet {
  id: string; workoutId: string; date: string; at: number
  exerciseId: string; exerciseName: string
  target: { sets: number; reps: Range | null; hold: Range | null; practiceSeconds: number | null; rir: Range | null }
  set: number; side: 'left' | 'right' | null
  weight: number | null; reps: number | null; seconds: number | null
  harder: boolean; substitute: string | null
  stage: number | null; programmeVersion: string
}
export interface Draft { weight: number | null; reps: number | null; seconds: number | null; harder: boolean }
export type Phase =
  | { name: 'warmup'; done: number[]; timer: { step: number; startedAt: number } | null }
  | { name: 'ready' }
  | { name: 'running'; startedAt: number }
  | { name: 'logging'; doneAt: number; draft: Draft }
  | { name: 'resting'; startedAt: number; rest: Range; extra: number }
  | { name: 'summary' }
/** One visit to the gym. Holds its own copy of the plan, so a new release cannot alter it. */
export interface Workout {
  id: string; date: string; startedAt: number; finishedAt: number | null
  state: 'active' | 'done'
  check: CheckIn
  suggested: string | null
  override: { suggested: string; chosen: string } | null
  plan: Plan; steps: Step[]; step: number; phase: Phase
  substitutes: string[]
  standards: Record<string, StandardAnswer>
}
/** Something done outside the programme, logged as text. */
export interface Activity {
  id: string; date: string; at: number; title: string; text: string
  minutes: number | null; pattern: 'push' | 'pull' | 'legs' | null
}
export interface Backup { app: 'gym-session-companion'; version: 1; exportedAt: string; settings: Settings; workouts: Workout[]; sets: LoggedSet[]; /** Missing in backups made before this existed. */ activities?: Activity[] }
