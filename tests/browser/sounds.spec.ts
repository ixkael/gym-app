import { expect, test, type Page } from '@playwright/test'
import { beginTraining, btn, checkIn, setup } from './help'
/** Notes what is decoded and played: recordings by length in seconds, beeps as "beep". */
const listen = (p: Page) => p.addInitScript(() => {
  const w = window as any; w.decoded = 0; w.played = []
  const d = BaseAudioContext.prototype.decodeAudioData; BaseAudioContext.prototype.decodeAudioData = async function (...a: [ArrayBuffer]) { const b = await d.apply(this, a); w.decoded++; return b }
  const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a: number[]) { w.played.push(this.buffer!.duration); return s.apply(this, a as [number]) }
  const o = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a: number[]) { w.played.push('beep'); return o.apply(this, a as [number]) }
})
const played = (p: Page) => p.evaluate(() => (window as any).played as (number | string)[])
const loaded = (p: Page, n = 2) => expect.poll(() => p.evaluate(() => (window as any).decoded)).toBe(n)
const toWarmup = async (p: Page) => { await setup(p); await checkIn(p); await btn(p, /^Core/).click() }
const bike = async (p: Page) => { await btn(p, 'Start 3:00 timer').click(); await p.clock.runFor(181_000) }

test('the end of a timer: two short meows', async ({ page }) => {
  await listen(page); await toWarmup(page); await loaded(page); await bike(page)
  await expect.poll(async () => (await played(page)).length).toBe(2); for (const s of await played(page)) { expect(s).toBeGreaterThan(0.45); expect(s).toBeLessThan(0.65) }
})
test('the start of a hold: one longer mew', async ({ page }) => {
  await listen(page); await toWarmup(page); await loaded(page); await beginTraining(page)
  await btn(page, 'Menu').click(); await btn(page, 'Skip Handstand practice').click(); await page.clock.runFor(500); await page.locator('.main').click(); await page.clock.runFor(8000)
  await expect.poll(async () => (await played(page)).length).toBe(1); expect((await played(page))[0]).toBeGreaterThan(1.7)
})
test('without the recordings the beeps take over', async ({ page }) => {
  await page.addInitScript(() => { const f = window.fetch; window.fetch = (...a) => /m4a/.test(String(a[0])) ? Promise.reject(new Error('no')) : f(...a) })
  await listen(page); await toWarmup(page); await bike(page); await expect.poll(() => played(page)).toEqual(['beep', 'beep', 'beep'])
})
