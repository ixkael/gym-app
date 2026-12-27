import { expect, test, type Page } from '@playwright/test'
import { beginTraining, btn, checkIn, fits, setup } from './help'
const shape = (p: Page) => p.locator('.stage .figure').innerHTML()
const names = ['Handstand practice', '45° side bend', 'Ring dip', 'Warm-up', 'Rings-turned-out support', 'L-sit hold', 'One-arm cable punch', 'Cuff lateral raise', 'Finger-extensor band', 'Pec deck', 'Cable pushdown', 'Rope pushdown', 'Rear-delt cuff flye', 'Dead bug']

test('all of them can be opened, paused, slowed and stepped through', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  await setup(page); await btn(page, 'Look at the movements').click()
  for (const n of names) {
    await page.getByRole('button', { name: new RegExp(n) }).click()
    await expect(page.locator('.stage .figure')).toBeVisible()
    const a = await shape(page); await page.clock.runFor(1500); expect(await shape(page)).not.toBe(a)
    await btn(page, 'Pause').click(); const b = await shape(page); await page.clock.runFor(1000); expect(await shape(page)).toBe(b)
    await btn(page, 'Next position').click(); expect(await shape(page)).not.toBe(b)
    await btn(page, 'Half speed').click(); await expect(btn(page, 'Half speed')).toHaveAttribute('aria-pressed', 'true')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    await btn(page, 'Close').last().click()
  }
  expect(errors).toEqual([])
})
test('ring dip: second view, rings from above, muscles named', async ({ page }) => {
  await setup(page); await btn(page, 'Look at the movements').click(); await page.getByRole('button', { name: /Ring dip/ }).click()
  await expect(page.getByText('Rings from above')).toBeVisible(); await expect(page.getByText('Main: chest')).toBeVisible(); await expect(page.getByText(/Tendons loaded:/)).toBeVisible()
  await btn(page, 'See from the front').click(); await expect(page.getByRole('img', { name: 'Ring dip, from the front' })).toBeVisible()
})
test('one-sided movements are mirrored for the other side', async ({ page }) => {
  await setup(page); await btn(page, 'Look at the movements').click(); await page.getByRole('button', { name: /45° side bend/ }).click()
  await btn(page, 'Pause').click()
  await expect(page.getByRole('img', { name: /left side$/ })).toBeVisible(); await expect(page.locator('.stage .figure > g')).not.toHaveAttribute('transform', /scale/)
  await btn(page, 'Show the right side').click()
  await expect(page.getByRole('img', { name: /right side$/ })).toBeVisible(); await expect(page.locator('.stage .figure > g')).toHaveAttribute('transform', /scale\(-1 1\)/)
  await btn(page, 'Close').last().click(); await page.getByRole('button', { name: /cable punch/ }).click()
  await expect(page.locator('.stage .figure > g')).toHaveAttribute('transform', /scale\(-1 1\)/)
})
test('in a session: warm-up picture, exercise picture, and the set screen still fits', async ({ page }) => {
  await setup(page); await checkIn(page); await btn(page, /^Core/).click()
  await page.getByRole('button', { name: /^Show how: On hands and knees/ }).click(); await expect(page.locator('.stage .figure')).toBeVisible(); await btn(page, 'Close').click()
  await beginTraining(page); await fits(page)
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
