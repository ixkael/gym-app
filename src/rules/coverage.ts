// What a whole week trains, worked out from the programme, so that it can never disagree with it.
import type { GymData } from '../data/schema.ts'

/** Sets per muscle in a week of Full sessions, without the block's extra sets: 1 for a main muscle, 1/2 for a helping one. Skills are not counted. */
export function weeklySets(data: GymData, silks: boolean): Record<string, number> {
  const total: Record<string, number> = {}
  for (const day of Object.values(data.programme.week)) {
    const id = silks ? day.silks : day.session
    if (!id) continue
    for (const it of data.programme.sessions[id].items) {
      if (it.role === 'skill') continue
      const { primary, secondary } = data.exercises[it.exercise].muscles
      for (const m of primary) total[m] = (total[m] ?? 0) + (it.sets ?? 0)
      for (const m of secondary) total[m] = (total[m] ?? 0) + (it.sets ?? 0) / 2
    }
  }
  return total
}
