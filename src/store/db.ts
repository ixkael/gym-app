import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { z } from 'zod'
import type { Activity, Backup, LoggedSet, Settings, Workout } from './types.ts'

interface Schema extends DBSchema {
  settings: { key: string; value: Settings }
  workouts: { key: string; value: Workout }
  sets: { key: string; value: LoggedSet; indexes: { exercise: string } }
  activities: { key: string; value: Activity }
}
let connection: Promise<IDBPDatabase<Schema>> | null = null
const db = () => connection ??= openDB<Schema>('gym-session-companion', 2, {
  upgrade(d, from) {
    if (from < 2) d.createObjectStore('activities', { keyPath: 'id' })
    if (from >= 1) return
    d.createObjectStore('settings'); d.createObjectStore('workouts', { keyPath: 'id' })
    d.createObjectStore('sets', { keyPath: 'id' }).createIndex('exercise', 'exerciseId')
  },
  // Lets a newer version of the app, opened elsewhere, upgrade the log.
  blocking(_from, _to, e) { (e.target as IDBDatabase).close(); connection = null },
})

export const loadSettings = async () => (await db()).get('settings', 'me')
export const saveSettings = async (s: Settings) => { await (await db()).put('settings', s, 'me') }
export const allWorkouts = async () => (await (await db()).getAll('workouts')).sort((a, b) => a.startedAt - b.startedAt)
export const allSets = async () => (await (await db()).getAll('sets')).sort((a, b) => a.at - b.at)
export const allActivities = async () => (await (await db()).getAll('activities')).sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at)
export const saveActivity = async (a: Activity) => { await (await db()).put('activities', a) }
export const deleteActivity = async (id: string) => { await (await db()).delete('activities', id) }

/** Saves the workout together with any set added or removed, all or nothing. */
export async function saveWorkout(w: Workout, change: { add?: LoggedSet; remove?: string } = {}) {
  const tx = (await db()).transaction(['workouts', 'sets'], 'readwrite')
  if (change.add) tx.objectStore('sets').put(change.add)
  if (change.remove) tx.objectStore('sets').delete(change.remove)
  tx.objectStore('workouts').put(w)
  await tx.done
}
/** Saves a corrected workout: its sets become exactly these, all or nothing. */
export async function replaceWorkout(w: Workout, sets: LoggedSet[]) {
  const tx = (await db()).transaction(['workouts', 'sets'], 'readwrite')
  for (const s of await tx.objectStore('sets').getAll()) if (s.workoutId === w.id) tx.objectStore('sets').delete(s.id)
  for (const s of sets) tx.objectStore('sets').put(s)
  tx.objectStore('workouts').put(w)
  await tx.done
}
export async function discardWorkout(id: string) {
  const tx = (await db()).transaction(['workouts', 'sets'], 'readwrite')
  for (const s of await tx.objectStore('sets').getAll()) if (s.workoutId === id) tx.objectStore('sets').delete(s.id)
  tx.objectStore('workouts').delete(id)
  await tx.done
}
export async function deleteEverything() {
  const tx = (await db()).transaction(['settings', 'workouts', 'sets', 'activities'], 'readwrite')
  tx.objectStore('settings').clear(); tx.objectStore('workouts').clear(); tx.objectStore('sets').clear(); tx.objectStore('activities').clear()
  await tx.done
}

export async function makeBackup(settings: Settings): Promise<Backup> {
  return { app: 'gym-session-companion', version: 1, exportedAt: new Date().toISOString(), settings, workouts: await allWorkouts(), sets: await allSets(), activities: await allActivities() }
}
const nullable = z.number().nullable()
const backupSchema = z.looseObject({
  app: z.literal('gym-session-companion'), version: z.literal(1), exportedAt: z.string(),
  settings: z.looseObject({ block: z.enum(['A', 'B', 'C']), blockStart: z.string().nullable(), baseline: nullable,
    stages: z.record(z.string(), z.number()), weightSteps: z.record(z.string(), z.number()) }),
  workouts: z.array(z.looseObject({ id: z.string(), date: z.string(), startedAt: z.number(), state: z.enum(['active', 'done']),
    step: z.number(), steps: z.array(z.looseObject({})), plan: z.looseObject({ items: z.array(z.looseObject({})) }), phase: z.looseObject({ name: z.string() }) })),
  sets: z.array(z.looseObject({ id: z.string(), workoutId: z.string(), date: z.string(), at: z.number(), exerciseId: z.string(),
    exerciseName: z.string(), weight: nullable, reps: nullable, seconds: nullable })),
  activities: z.array(z.looseObject({ id: z.string(), date: z.string(), at: z.number(), title: z.string(), text: z.string(), minutes: nullable,
    pattern: z.enum(['push', 'pull', 'legs']).nullable() })).optional(),
})
export function readBackup(text: string): Backup {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new Error('This file is not a gym backup.') }
  const r = backupSchema.safeParse(raw)
  if (!r.success) throw new Error('This file is not a complete gym backup. Nothing was changed.')
  return raw as Backup
}
/** Replaces everything on the phone with the backup, all or nothing. */
export async function restore(b: Backup) {
  const tx = (await db()).transaction(['settings', 'workouts', 'sets', 'activities'], 'readwrite')
  tx.objectStore('settings').clear(); tx.objectStore('workouts').clear(); tx.objectStore('sets').clear(); tx.objectStore('activities').clear()
  tx.objectStore('settings').put(b.settings, 'me')
  for (const w of b.workouts) tx.objectStore('workouts').put(w)
  for (const s of b.sets) tx.objectStore('sets').put(s)
  for (const a of b.activities ?? []) tx.objectStore('activities').put(a)
  await tx.done
}
