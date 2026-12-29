// Prints the programme as a PDF from the same files as the app, so that the two always match: `npm run make-pdf`.
// Needs Google Chrome; set CHROME to its program if it is not in the usual place on a Mac.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadFromDisk } from '../src/data/load-node.ts'
import type { Item } from '../src/data/schema.ts'
import { weeklySets } from '../src/rules/coverage.ts'

const { data } = loadFromDisk(process.cwd()), { programme: p, exercises: ex } = data, { about, rules } = p
const h = (s: unknown) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const span = (r: number | number[]) => typeof r === 'number' ? `${r}` : r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`
const cap = (s: string) => s[0].toUpperCase() + s.slice(1), plain = (s: string) => cap(s.replaceAll('-', ' '))
const work = (i: Item) => i.practice_minutes ? `${i.practice_minutes} min` : `${i.sets} × ${span((i.reps ?? i.hold)!)}${i.hold ? ' s' : ''}${i.per_side ? ' /\u00a0side' : ''}`
const rest = (i: Item) => i.rest === null ? '–' : i.rest === 0 ? 'go to\u00a0b' : `${span(i.rest)}\u00a0s`
// Some cues still name a page of the first PDF.
const cue = (i: Item) => told(i).replace('from page 7', 'from the skills table')
const told = (i: Item) => i.cue ?? ex[i.exercise].programme_cue ?? ex[i.exercise].how_to ?? (ex[i.exercise].stages ? 'Current stage, see the skills table.' : ex[i.exercise].cues[0])
const table = (head: string[], rows: string[]) => `<table><thead><tr>${head.map(x => `<th>${h(x)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`
const row = (...c: unknown[]) => `<tr>${c.map(x => `<td>${h(x)}</td>`).join('')}</tr>`
const list = (items: { name?: string; text: string }[]) => items.map(i => `<p>${i.name ? `<b>${h(i.name)}${/[?.]$/.test(i.name) ? '' : '.'}</b> ` : ''}${h(i.text)}</p>`).join('')

const card = (s: typeof p.sessions[string]) => `<section class="card"><h2>${h(s.name)} <small>${s.day ? cap(s.day) : 'Replacement'} · ${s.kind} · ${s.minutes.core === s.minutes.full ? `about ${s.minutes.full} min` : `Core about ${s.minutes.core} min, Full about ${s.minutes.full} min`}</small></h2><p>${h(s.summary)}</p>
${table(['', 'Exercise', 'Sets × reps', 'Rest', 'RIR', 'How', ''], s.items.map(i => row(i.slot, ex[i.exercise].name, work(i), rest(i), i.rir ? span(i.rir) : '–', cue(i), i.tier === 'core' ? 'Core' : 'Bonus')))}
${s.limits ? `<p><b>Limits:</b> ${h(s.limits)}</p>` : ''}<p><b>Why:</b> ${s.why.map(h).join(' ')}</p></section>`
const extras: Record<string, () => string> = {
  'weekly-sets': () => { const a = weeklySets(data, false), b = weeklySets(data, true)
    return `<p>Sets per week with every Full session, without the block's extra sets. A set counts 1 for a main muscle and ½ for one that helps.</p>` + about.targets.map(t => table([`${t.name}: aim for ${t.to ? `${t.from} to ${t.to}` : `${t.from} or more`}`, 'No silks', 'Silks'], t.muscles.map(m => row(plain(m), a[m] ?? 0, b[m] ?? 0)))).join('') },
  blocks: () => table(['Block', 'Extra sets for', 'Before you start'], (['A', 'B', 'C'] as const).map(k => row(`${k}: ${rules.blocks[k].name}`, rules.blocks[k].focus.map(f => ex[f.exercise].name).join(', '), rules.blocks[k].start_requires ?? '–'))),
}
const skills = table(['Skill', 'Stage 1', 'Stage 2', 'Stage 3'], Object.values(ex).filter(x => x.stages).map(x => row(x.name, ...['1', '2', '3'].map(n => x.stages![n] ? `${x.stages![n].work} Standard: ${x.stages![n].standard}` : '–'))))
const used = new Set(Object.values(p.sessions).flatMap(s => s.items.map(i => i.exercise)))
const swaps = table(['If this is taken', 'Do this'], Object.values(ex).filter(x => used.has(x.id) && x.substitute).map(x => row(x.name, x.substitute!.name + (x.substitute!.prescription ? `, ${x.substitute!.prescription}` : ''))))
const warm = Object.entries(p.warmups).map(([k, w]) => `<p><b>${plain(k)}, ${w.minutes} min.</b> ${h(w.steps.map(s => s.text + (s.seconds ? ` (${s.seconds} s)` : '')).join('. '))}.${w.ramp_up ? ` Then ${w.ramp_up.sets} easy sets of the first main exercise.` : ''}</p>`).join('')
const weeks = Array.from({ length: rules.blocks.length_weeks }, (_, i) => `Wk ${i + 1}`)
const log = Object.values(p.sessions).filter(s => s.day).map(s => `<div class="keep"><h3>${h(s.name)}</h3>${table(['Exercise', 'Plan', ...weeks], s.items.map(i => row(ex[i.exercise].name, work(i), ...weeks.map(() => ''))))}</div>`).join('')

const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Hybrid Gym and Activities Programme ${p.programme_version}</title><style>
@page{size:A4;margin:14mm 13mm 15mm;@bottom-left{content:"Hybrid Gym and Activities Programme, version ${p.programme_version}";font:8pt sans-serif;color:#666}@bottom-right{content:"Page " counter(page) " of " counter(pages);font:8pt sans-serif;color:#666}}
body{font:9.6pt/1.4 -apple-system,"Helvetica Neue",Arial,sans-serif;color:#1c1f21}h1{font-size:21pt;margin:0 0 4pt}h2{font-size:13.5pt;margin:15pt 0 4pt;color:#8a4a10;break-after:avoid}h2 small{font-size:9pt;color:#555;font-weight:400}h3{font-size:10.5pt;margin:9pt 0 3pt}
p{margin:3.5pt 0}table{width:100%;border-collapse:collapse;margin:5pt 0 7pt;font-size:8.7pt}th{text-align:left;border-bottom:1.2pt solid #8a4a10;padding:2.5pt 5pt}td{border-bottom:.5pt solid #ccc;padding:3pt 5pt;vertical-align:top}.card td:nth-child(3){white-space:nowrap}.log td:nth-child(2){white-space:nowrap}tr,.card,.keep{break-inside:avoid}.log{break-before:page}.log td+td+td{border-left:.5pt solid #ccc;width:9%}
</style><h1>Hybrid Gym and Activities Programme</h1><p>Version ${h(p.programme_version)}. Made from the same file as the app. RIR means reps in reserve: ${h(p.explanations.rir)} Exercises marked a and b are a pair: one set of a, then one of b, then rest. Core is the short version, Full adds the bonus exercises.</p>
<h2>What changed</h2>${list(about.sections.find(s => s.id === 'changes')!.items)}
<h2>The sessions</h2>${Object.values(p.sessions).map(card).join('')}
<h2>Warm-ups</h2>${warm}<h2>Skills</h2>${skills}<p><b>Move up.</b> ${h(rules.skill_stages.move_up)}</p><p><b>Move back.</b> ${h(rules.skill_stages.move_back)}</p><h2>If the equipment is taken</h2>${swaps}
${about.sections.filter(s => s.id !== 'changes').map(s => `<h2>${h(s.title)}</h2>${s.table ? extras[s.table]() : ''}${list(s.items)}`).join('')}
<h2>Sources</h2><p>${about.sources.map(s => h(s.name + (s.url ? `, ${s.url.replace('https://', '')}` : ''))).join('. ')}.</p>
<div class="log"><h2>Training log: one block</h2><p>Block: ________ Start date: ________ Write the weight and the reps of your last set, for example 20 × 7.</p>${log}</div></html>`

const dir = mkdtempSync(join(tmpdir(), 'gym-pdf-')), out = join(process.cwd(), `Hybrid_Gym_Programme_v${p.programme_version}.pdf`)
try {
  writeFileSync(join(dir, 'p.html'), html)
  execFileSync(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${join(dir, 'profile')}`, '--no-pdf-header-footer', `--print-to-pdf=${out}`, 'file://' + join(dir, 'p.html')], { stdio: 'pipe', timeout: 60_000 })
  console.log(`Written: ${out}`)
} finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) }
