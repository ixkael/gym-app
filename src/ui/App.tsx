import { useCallback, useEffect, useRef, useState } from 'react'
import data from 'virtual:gym-data'
import * as db from '../store/db.ts'
import * as phone from '../phone.ts'
import type { Activity, LoggedSet, Settings, Workout } from '../store/types.ts'
import { AboutScreen } from './About.tsx'
import { ActivityScreen } from './Activity.tsx'
import { entries, HistoryScreen, PastWorkout, type Entry } from './History.tsx'
import { Home } from './Home.tsx'
import { CheckInScreen } from './CheckIn.tsx'
import { MovementsScreen } from './Motion.tsx'
import { SettingsScreen } from './Settings.tsx'
import { WorkoutScreen } from './Workout.tsx'

const d = data.programme.settings_defaults
export const defaults: Settings = {
  block: d.block, blockStart: d.block_start_date, baseline: d.sleeping_hr_baseline, stages: { ...d.skill_stages },
  weightSteps: { plate: 1.25, stack: 2.5, dumbbell: 2, belt: 1.25 }, soundOnSilent: false, lastBackup: null,
  silks: {}, pausedOn: null, raiseLimits: false,
}

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [workouts, setWorkouts] = useState<Workout[]>([])
  const [sets, setSets] = useState<LoggedSet[]>([])
  const [view, setView] = useState<'home' | 'check' | 'settings' | 'activity' | 'movements' | 'about' | 'history' | 'past'>('home')
  // Where an opened entry goes back to, and which gym session is open.
  const [back, setBack] = useState<'home' | 'history'>('home'), [past, setPast] = useState('')
  const [activities, setActivities] = useState<Activity[]>([])
  const [editing, setEditing] = useState<Activity | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [chosen, setChosen] = useState('')

  const reload = useCallback(async () => {
    try {
      const [s, w, l, a] = [await db.loadSettings(), await db.allWorkouts(), await db.allSets(), await db.allActivities()]
      setSettings(s ? { ...defaults, ...s, stages: { ...defaults.stages, ...s.stages }, weightSteps: { ...defaults.weightSteps, ...s.weightSteps } } : null); setWorkouts(w); setSets(l); setActivities(a)
    } catch { setError('The saved log could not be opened. Close the app fully and open it again.') }
    setReady(true)
  }, [])
  useEffect(() => { void reload(); void phone.startOffline() }, [reload])
  useEffect(() => { localStorage.soundOnSilent = settings?.soundOnSilent ? '1' : '0' }, [settings])

  // Saves run one after another, so an older state can never land last.
  const queue = useRef(Promise.resolve())
  const save = (job: () => Promise<void>) => {
    queue.current = queue.current.then(job).catch(() => setError('The last change could not be saved. Check that the phone has free space.'))
    return queue.current
  }
  const update = (w: Workout, change: { add?: LoggedSet; remove?: string } = {}) => {
    setWorkouts(all => [...all.filter(x => x.id !== w.id), w])
    if (change.add || change.remove) setSets(all => [...all.filter(s => s.id !== change.remove && s.id !== change.add?.id), ...(change.add ? [change.add] : [])])
    return save(() => db.saveWorkout(w, change))
  }
  const storeSettings = (s: Settings) => { setSettings(s); return save(() => db.saveSettings(s)) }

  if (!ready) return <main className="page"><p>Opening…</p></main>
  const active = workouts.find(w => w.state === 'active')
  const banner = error && <p className="banner" role="alert">{error}</p>
  if (active) return <>{banner}<WorkoutScreen key={active.id} data={data} workout={active} workouts={workouts} sets={sets} settings={settings ?? defaults}
    update={update} storeSettings={storeSettings}
    discard={async () => { await save(() => db.discardWorkout(active.id)); await reload(); setView('home') }} /></>
  if (!settings || view === 'settings') return <>{banner}<SettingsScreen data={data} first={!settings} settings={settings ?? defaults} workouts={workouts} activities={activities}
    save={storeSettings} done={() => setView('home')} reload={reload} /></>
  if (view === 'movements') return <>{banner}<MovementsScreen data={data} close={() => setView('home')} /></>
  if (view === 'about') return <>{banner}<AboutScreen data={data} close={() => setView('home')} /></>
  const list = entries(workouts, sets, activities)
  const openEntry = (from: 'home' | 'history') => (e: Entry) => { setBack(from); if (e.workout) { setPast(e.id); setView('past') } else { setEditing(e.activity); setView('activity') } }
  if (view === 'history') return <>{banner}<HistoryScreen list={list} open={openEntry('history')} close={() => setView('home')} /></>
  const opened = workouts.find(w => w.id === past)
  if (view === 'past' && opened) return <>{banner}<PastWorkout data={data} workout={opened} sets={sets} settings={settings} close={() => setView(back)}
    save={(w, own) => { setWorkouts(all => [...all.filter(x => x.id !== w.id), w].sort((a, b) => a.startedAt - b.startedAt)); setSets(all => [...all.filter(s => s.workoutId !== w.id), ...own].sort((a, b) => a.at - b.at)); void save(() => db.replaceWorkout(w, own)) }}
    remove={() => { setWorkouts(all => all.filter(x => x.id !== past)); setSets(all => all.filter(s => s.workoutId !== past)); void save(() => db.discardWorkout(past)) }} /></>
  if (view === 'activity') return <>{banner}<ActivityScreen existing={editing} close={() => setView(back)}
    save={a => { void phone.askPersistence(); setActivities(all => [...all.filter(x => x.id !== a.id), a]); void save(() => db.saveActivity(a)) }}
    remove={id => { setActivities(all => all.filter(x => x.id !== id)); void save(() => db.deleteActivity(id)) }} /></>
  if (view === 'check') return <>{banner}<CheckInScreen data={data} settings={settings} workouts={workouts} activities={activities} sessionId={chosen}
    cancel={() => setView('home')}
    start={w => { void phone.askPersistence(); setView('home'); void update(w) }} /></>
  return <>{banner}<Home data={data} settings={settings} workouts={workouts} activities={activities} list={list} openEntry={openEntry('home')} openHistory={() => setView('history')} logOther={() => { setBack('home'); setEditing(null); setView('activity') }} save={s => void storeSettings(s)}
    start={id => { setChosen(id); setView('check') }} openSettings={() => setView('settings')} openMovements={() => setView('movements')} openAbout={() => setView('about')} /></>
}
