// The reasoning behind the programme, one tap from the home screen.
import type { GymData } from '../data/schema.ts'
import { weeklySets } from '../rules/coverage.ts'
import { words } from './parts.tsx'

export function AboutScreen({ data, close }: { data: GymData; close: () => void }) {
  const { about, programme_version } = data.programme
  return <main className="page">
    <header className="top"><h1>The programme explained</h1><button className="quiet" onClick={close}>Close</button></header>
    <p className="muted">Version {programme_version}. Tap a heading to read it.</p>
    {about.sections.map(s => <details key={s.id} className="chapter"><summary>{s.title}</summary>
      {s.table === 'weekly-sets' && <WeeklySets data={data} />}
      {s.table === 'blocks' && <Blocks data={data} />}
      <dl>{s.items.map((i, n) => <div key={n}>{i.name && <dt>{i.name}</dt>}<dd>{i.text}</dd></div>)}</dl>
    </details>)}
    <details className="chapter"><summary>Why each workout is built this way</summary>
      <dl>{Object.entries(data.programme.sessions).map(([id, s]) => <div key={id}><dt>{s.name}</dt>{s.why.map(w => <dd key={w}>{w}</dd>)}</div>)}</dl></details>
    <details className="chapter"><summary>Sources</summary>
      <dl>{about.sources.map(s => <div key={s.name}><dd>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name}</dd></div>)}</dl></details>
  </main>
}

function WeeklySets({ data }: { data: GymData }) {
  const usual = weeklySets(data, false), silks = weeklySets(data, true)
  return <><p>Sets per week if you do every Full session, without the block's extra sets. A set counts 1 for a main muscle and ½ for one that helps.</p>
    {data.programme.about.targets.map(t => <table key={t.name}>
      <caption>{t.name}: aim for {t.to ? `${t.from} to ${t.to}` : `${t.from} or more`}</caption>
      <thead><tr><th scope="col">Muscle</th><th scope="col">No silks</th><th scope="col">Silks</th></tr></thead>
      <tbody>{t.muscles.map(m => <tr key={m}><th scope="row">{words(m)}</th><td>{usual[m] ?? 0}</td><td>{silks[m] ?? 0}</td></tr>)}</tbody>
    </table>)}</>
}

function Blocks({ data }: { data: GymData }) {
  return <dl>{Object.entries(data.programme.rules.blocks).flatMap(([k, b]) => typeof b === 'object' && 'focus' in b ? [<div key={k}><dt>Block {k}: {b.name.toLowerCase()}</dt>
    <dd>Extra sets for: {b.focus.map(f => data.exercises[f.exercise].name.toLowerCase()).join(', ')}.</dd>{b.start_requires && <dd>{b.start_requires}</dd>}</div>] : [])}</dl>
}
