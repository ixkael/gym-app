import { expect, test, type Page } from '@playwright/test'
import sharp from 'sharp'
import { beginTraining, btn, checkIn, fits, setup } from './help'
/** Reading the anatomy for the first time takes a moment on a busy computer. */
const FIRST = { timeout: 25_000 }
/** What is on the stage: the drawing as text, or the 3D body as a picture. */
const shape = async (p: Page) => await p.locator('.stage .solid').count() ? (await p.locator('.stage').screenshot()).toString('base64') : p.locator('.stage .figure').innerHTML()
/** Largest difference between two pictures, of 255; edges may round differently by a few. */
const apart = async (a: string, b: string) => { const [x, y] = await Promise.all([a, b].map(s => sharp(Buffer.from(s, 'base64')).raw().toBuffer())); let most = 0; x.forEach((v, i) => { most = Math.max(most, Math.abs(v - y[i])) }); return most }
const open = async (p: Page, name: RegExp) => { await setup(p); await btn(p, 'Look at the movements').click(); await p.getByRole('button', { name }).first().click() }
/** Switches the 3D body off, as on a phone without WebGL. */
const without3D = (p: Page) => p.addInitScript(() => { const f = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, ...r: unknown[]) { return /webgl/.test(k) ? null : (f as Function).call(this, k, ...r) } as typeof f })
const names = ['Handstand practice.*Chest to wall', 'Handstand practice.*Back to wall', 'Handstand practice.*Free handstand', 'Ring push-up', 'Tuck front lever', 'Pistol squat to a box', '45° side bend', 'Ring dip', 'rock gently over flat palms', 'Easy bike', 'Slow full circles', 'fingers facing your knees', 'Banded external rotation', 'Kneel with elbows', 'Slow wrist curls', 'Tilt the wrist', 'Sit with both knees', 'Rings-turned-out support.*Rings parallel', 'Rings-turned-out support.*Rings turned out', 'Rings-turned-out support.*with lean', 'L-sit hold', 'One-arm cable punch', 'Cuff lateral raise', 'Finger-extensor band', 'Pec deck', 'Cable pushdown', 'Rope pushdown', 'Rear-delt cuff flye', 'Dead bug', 'Ring muscle-up transitions.*Feet on the floor', 'Ring muscle-up transitions.*With a band', 'Ring muscle-up transitions.*Strict singles', 'Weighted pull-up', 'Chest-supported row', 'Cross-body hammer curl', 'One-arm cable pulldown', 'Wrist curl \\+ reverse', 'Face pull',
  '45° leg press', 'Seated leg curl', 'Leg extension', 'Seated calf raise', 'Tibialis raise', 'Split squat', '45° back extension', 'Cable chop', 'Standing calf raise', 'Hip thrust', 'Adductor machine', 'Cable knee drive',
  'Weighted dip', 'Seated dumbbell shoulder press', 'Incline dumbbell press', 'Overhead cable triceps extension', 'Kneeling cable crunch', 'Cable external rotation', 'Ring row', 'Incline Zottman curl', 'Cable Y-raise', '^Dumbbell lateral raise', 'Seated dumbbell lateral raise', 'Reverse crunch', 'Pallof press',
  // The replacements come after the exercises in the list, so the first match above is the exercise itself.
  ...['45° side bend', 'One-arm cable punch', '45° leg press', 'Tibialis raise', 'Chest-supported row', 'One-arm cable pulldown', 'Wrist curl', 'Face pull', 'Split squat', '45° back extension', 'Cable chop', 'Cable knee drive', 'Cable Y-raise'].map(n => `Instead of ${n}`)]

// In parts, so that they can run side by side.
for (const part of [0, 1, 2, 3, 4, 5]) test(`all of them can be opened, paused, slowed and stepped through (${part + 1} of 6)`, async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  await setup(page); await btn(page, 'Look at the movements').click()
  for (const n of names.filter((_, i) => i % 6 === part)) {
    await page.getByRole('button', { name: new RegExp(n) }).first().click()
    await expect(page.locator(n === 'Finger-extensor band' ? '.stage .figure' : '.stage .solid canvas')).toBeVisible(FIRST)
    // Longer than the longest pause, 2 s at the bottom of the calf raises.
    const a = await shape(page); await page.clock.runFor(2600); expect(await shape(page)).not.toBe(a)
    await btn(page, 'Pause').click(); const b = await shape(page); await page.clock.runFor(1000); expect(await shape(page)).toBe(b)
    await btn(page, 'Next position').click(); expect(await shape(page)).not.toBe(b)
    await btn(page, 'Half speed').click(); await expect(btn(page, 'Half speed')).toHaveAttribute('aria-pressed', 'true')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    await btn(page, 'Close').last().click()
  }
  expect(errors).toEqual([])
})
test('3D: zoom, turning, muscles shown, names, credits', async ({ page }) => {
  await open(page, /Ring dip/); const stage = page.locator('.stage'); await expect(stage.locator('.solid canvas')).toBeVisible(FIRST); await btn(page, 'Pause').click()
  await expect(stage.getByText('pectoralis major')).toBeVisible(); const close = await shape(page)
  await btn(page, 'Zoom out').click(); await page.clock.runFor(1500); const whole = await shape(page); expect(whole).not.toBe(close)
  await expect(page.getByText('Rings from above')).toBeVisible(); await expect(stage.getByText('pectoralis major')).toHaveCount(0)
  await btn(page, 'Turn around').click(); await page.clock.runFor(1500); expect(await shape(page)).not.toBe(whole)
  await btn(page, 'Zoom in').click(); await btn(page, 'Turn around').click(); await page.clock.runFor(1500)
  await btn(page, 'All muscles').click(); const all = await shape(page); await btn(page, 'Rotator cuff').click(); await page.clock.runFor(1500); expect(await shape(page)).not.toBe(all); await expect(stage.getByText('infraspinatus')).toBeVisible()
  await btn(page, 'Names').click(); await expect(stage.getByText('infraspinatus')).toHaveCount(0)
  const before = await shape(page), b = (await stage.boundingBox())!; await page.mouse.move(b.x + 150, b.y + 150); await page.mouse.down(); await page.mouse.move(b.x + 230, b.y + 160, { steps: 4 }); await page.mouse.up(); expect(await shape(page)).not.toBe(before)
  await page.getByText('About this 3D body').click(); await expect(page.getByText(/Gauthier Kervyn/)).toBeVisible()
})
test('3D: stepping reaches every position in turn', async ({ page }) => {
  await open(page, /Dead bug/); await expect(page.locator('.stage .solid canvas')).toBeVisible(FIRST); await btn(page, 'Pause').click(); await btn(page, 'Next position').click()
  const seen = new Set<string>(); for (let i = 0; i < 4; i++) { seen.add(await shape(page)); await btn(page, 'Next position').click() }
  expect(seen.size).toBeGreaterThanOrEqual(3)
})
test('3D: stepping skips the in-between positions', async ({ page }) => {
  await open(page, /Ring muscle-up.*With a band/); await expect(page.locator('.stage .solid canvas')).toBeVisible(FIRST); await btn(page, 'Pause').click(); await btn(page, 'Previous position').click()
  const said: string[] = []; for (let i = 0; i < 6; i++) { said.push(await page.locator('.saying').innerText()); await btn(page, 'Next position').click() }
  expect(new Set(said).size).toBe(3); expect(said.slice(0, 3)).toEqual(said.slice(3))
})
test('without 3D the drawing stays: second view, rings from above, muscles named', async ({ page }) => {
  await without3D(page); await setup(page); await btn(page, 'Look at the movements').click(); await page.getByRole('button', { name: /Ring dip/ }).first().click()
  await expect(page.getByText('Rings from above')).toBeVisible(); await expect(page.getByText('Main: chest')).toBeVisible(); await expect(page.getByText(/Tendons loaded:/)).toBeVisible()
  await btn(page, 'See from the front').click(); await expect(page.getByRole('img', { name: 'Ring dip, from the front' })).toBeVisible()
})
test('3D: the other side is the mirror image', async ({ page }) => {
  await open(page, /45° side bend/); await btn(page, 'Pause').click(); await expect(page.getByRole('img', { name: /3D body.*left side$/ })).toBeVisible(FIRST); const left = await shape(page)
  await btn(page, 'Show the right side').click(); await expect(page.getByRole('img', { name: /3D body.*right side$/ })).toBeVisible(); expect(await shape(page)).not.toBe(left)
  // Changing side while paused keeps the position. Without the names, whose lines may move to another spot.
  await btn(page, 'Names').click()
  await btn(page, 'Show the left side').click(); await btn(page, 'Next position').click(); const bent = await shape(page); await btn(page, 'Next position').click(); expect(await shape(page)).not.toBe(bent); await btn(page, 'Next position').click()
  await btn(page, 'Show the right side').click(); await btn(page, 'Show the left side').click(); expect(await apart(bent, await shape(page))).toBeLessThan(8)
})
test('without 3D one-sided movements are mirrored for the other side', async ({ page }) => {
  await without3D(page); await setup(page); await btn(page, 'Look at the movements').click(); await page.getByRole('button', { name: /45° side bend/ }).first().click()
  await btn(page, 'Pause').click()
  await expect(page.getByRole('img', { name: /left side$/ })).toBeVisible(); await expect(page.locator('.stage .figure > g')).not.toHaveAttribute('transform', /scale/)
  await btn(page, 'Show the right side').click()
  await expect(page.getByRole('img', { name: /right side$/ })).toBeVisible(); await expect(page.locator('.stage .figure > g')).toHaveAttribute('transform', /scale\(-1 1\)/)
  await btn(page, 'Close').last().click(); await page.getByRole('button', { name: /cable punch/ }).first().click()
  await expect(page.locator('.stage .figure > g')).toHaveAttribute('transform', /scale\(-1 1\)/)
})
test('in a session: warm-up picture, exercise picture, and the set screen still fits', async ({ page }) => {
  await setup(page); await checkIn(page); await btn(page, /^Core/).click()
  await page.getByRole('button', { name: /^Show how: On hands and knees/ }).click(); await expect(page.locator('.stage .solid canvas')).toBeVisible(FIRST); await btn(page, 'Close').click()
  await beginTraining(page); await expect(page.locator('.moving .solid canvas')).toBeVisible(FIRST); await fits(page)
  expect((await page.locator('.moving').boundingBox())!.height).toBeGreaterThan(150)
  await page.getByRole('button', { name: /^Enlarge/ }).click(); await expect(page.getByText('Stage 2: Back to wall').last()).toBeVisible(); await btn(page, 'Close').click()
  await expect(btn(page, 'Start practice')).toBeVisible()
})
test('reduced motion shows still positions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await setup(page); await checkIn(page); await btn(page, /^Core/).click(); await beginTraining(page)
  await expect(page.locator('.moving .figure')).toHaveCount(4); const a = await page.locator('.moving').innerHTML()
  await page.clock.runFor(1500); expect(await page.locator('.moving').innerHTML()).toBe(a); await fits(page)
  await page.locator('.moving').click(); await expect(btn(page, 'Play')).toBeVisible()
})
test('the comparison with similar exercises can be read without starting a session', async ({ page }) => {
  await open(page, /Ring row/); await page.getByText('Why this exercise, and not a similar one?').click()
  await expect(page.getByText('Row machine', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
