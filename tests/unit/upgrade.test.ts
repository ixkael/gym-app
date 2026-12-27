import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { expect, it } from 'vitest'
import * as db from '../../src/store/db.ts'

it('a log from the first version survives the upgrade', async () => {
  const old = await openDB('gym-session-companion', 1, { upgrade(d) {
    d.createObjectStore('settings'); d.createObjectStore('workouts', { keyPath: 'id' }); d.createObjectStore('sets', { keyPath: 'id' }).createIndex('exercise', 'exerciseId')
  } })
  await old.put('sets', { id: 's', at: 1, exerciseId: 'ring-dip', reps: 8 }); await old.put('settings', { block: 'A' }, 'me'); old.close()
  expect(await db.allSets()).toMatchObject([{ id: 's', reps: 8 }]); expect(await db.loadSettings()).toMatchObject({ block: 'A' }); expect(await db.allActivities()).toEqual([])
})
