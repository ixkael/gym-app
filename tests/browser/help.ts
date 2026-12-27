import { expect, type Page } from '@playwright/test'
export const btn = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' })
/** `quick` lets play() move the page's clock past the double-tap guard instead of waiting for it. */
const quick = new WeakSet<Page>()
/** Wednesday 13 January 2027, 8:00. */
export const WEDNESDAY = '2027-01-13T08:00:00'
export async function setup(p: Page, url = './', fast = false, date = WEDNESDAY) {
  await p.clock.install({ time: new Date(date) }); if (fast) quick.add(p)
  await p.goto(url)
  await btn(p, 'Add usual sleeping heart rate').click()
  await btn(p, 'Save and continue').click()
}
const pick = (p: Page, q: RegExp, a: string) => p.getByRole('group', { name: q }).getByRole('button', { name: a, exact: true }).click()
export async function checkIn(p: Page, o: { sore?: string; wrists?: boolean; yoga?: boolean; up?: number } = {}) {
  await btn(p, 'Start Ring Push').click()
  for (let n = 0; n < (o.up ?? 0); n++) await btn(p, "Last night's sleeping heart rate up").click()
  await pick(p, /^Soreness/, o.sore ?? '1'); await pick(p, /wrists sore/, o.wrists ? 'Yes' : 'No')
  if (o.wrists) await pick(p, /Still sore/, 'Still sore')
  await pick(p, /yoga/, o.yoga ? 'Yes' : 'No')
  await btn(p, "See today's plan").click()
}
export const beginTraining = (p: Page) => btn(p, /start training/i).click()
/** Everything needed for the set must fit without scrolling. */
export async function fits(p: Page) {
  const r = await p.evaluate(() => {
    const b = document.querySelector('.main')!.getBoundingClientRect(), box = document.querySelector('.exercise,.rest')!
    const kids = [...box.children].map(c => c.getBoundingClientRect())
    return { bottom: b.bottom, h: b.height, view: innerHeight, over: box.scrollHeight - box.clientHeight, wide: document.documentElement.scrollWidth - innerWidth,
      overlap: kids.slice(1).some((k, i) => k.top < kids[i].bottom - 1) }
  })
  expect(r.bottom).toBeLessThanOrEqual(r.view); expect(r.h).toBeGreaterThanOrEqual(56)
  expect(r.over).toBeLessThanOrEqual(0); expect(r.wide).toBeLessThanOrEqual(0); expect(r.overlap).toBe(false)
}
/** Plays through to the summary; returns the order of exercises done. */
export async function play(p: Page, stopAt = 999): Promise<string[]> {
  const order: string[] = []
  for (let n = 0; n < 200; n++) {
    if (await p.getByRole('heading', { name: 'Session finished' }).isVisible()) return order
    await fits(p)
    const main = p.locator('.main'), label = (await main.innerText()).trim()
    if (label === 'Save set' || label.startsWith('Quality')) { order.push(await p.locator('h1').innerText()) }
    if (quick.has(p)) await p.clock.fastForward(400)
    await main.click()
    if (order.length >= stopAt) return order
    await expect.poll(async () => await p.locator('.main').innerText() !== label || await p.locator('.main').isDisabled() || await p.getByRole('heading', { name: 'Session finished' }).isVisible(), { intervals: [30] }).toBe(true)
  }
  throw new Error('never finished')
}
