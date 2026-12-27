import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { beginTraining, btn, checkIn, play, setup } from './help'

test('closing mid-session resumes at the same set, even while logging', async ({ page, context }) => {
  await setup(page); await checkIn(page); await btn(page, /^Full/).click(); await beginTraining(page)
  await play(page, 3) // handstand, two ring supports
  await btn(page, 'Skip rest').click(); await expect(page.getByText('Set 3 of 3')).toBeVisible()
  await page.close(); page = await context.newPage(); await page.goto('./')
  await expect(page.getByText('Set 3 of 3')).toBeVisible()
  await btn(page, 'Start hold').click(); await btn(page, 'End hold').click(); await btn(page, 'Seconds up').click()
  await expect(page.getByRole('textbox', { name: 'Seconds' })).toHaveValue('1')
  await page.waitForTimeout(150); await page.reload()
  await expect(page.getByRole('textbox', { name: 'Seconds' })).toHaveValue('1')
})
test('rest time is right after the phone was locked', async ({ page }) => {
  await setup(page); await checkIn(page); await btn(page, /^Core/).click(); await beginTraining(page)
  await play(page, 2); const clock = page.getByRole('timer')
  await expect(clock).toHaveText(/1:(30|2\d)/)
  await page.reload(); await page.clock.fastForward(50_000)
  await expect(clock).toHaveText(/0:(40|3\d)/)
  await page.clock.fastForward(60_000); await expect(clock).toHaveText('Go')
})
test('do the exercises in another order, and come back', async ({ page }) => {
  await setup(page, './', true); await checkIn(page); await btn(page, /^Full/).click(); await beginTraining(page)
  await btn(page, 'Menu').click(); await btn(page, 'Finger-extensor band').click()
  await expect(page.getByRole('heading', { name: 'Finger-extensor band' })).toBeVisible(); await expect(page.getByText('1 of 8')).toBeVisible()
  await page.reload(); await expect(page.getByRole('heading', { name: 'Finger-extensor band' })).toBeVisible()
  const order = await play(page)
  expect(order[0]).toBe('Finger-extensor band'); expect(order).toContain('Handstand practice'); expect(order.lastIndexOf('Finger-extensor band')).toBeLessThan(order.indexOf('Handstand practice'))
})
test('correct a saved set', async ({ page }) => {
  await setup(page); await checkIn(page); await btn(page, /^Core/).click(); await beginTraining(page); await play(page, 2)
  await btn(page, 'Correct it').click(); await btn(page, 'Seconds up').click(); await btn(page, 'Save set').click()
  await expect(page.getByText(/Saved: 1 s/)).toBeVisible()
})
test('backup, delete, restore', async ({ page }, info) => {
  await setup(page); await checkIn(page); await btn(page, /^Core/).click(); await beginTraining(page); await play(page, 2)
  await btn(page, 'Menu').click(); await btn(page, 'Finish now').click(); await btn(page, 'Finish').click()
  await expect(page.getByText('2 sets logged')).toBeVisible(); await btn(page, 'Settings').click()
  await page.evaluate(() => { (navigator as any).canShare = undefined })
  const [d] = await Promise.all([page.waitForEvent('download'), btn(page, 'Save a backup').click()])
  const path = info.outputPath('b.json'); await d.saveAs(path)
  expect(JSON.parse(readFileSync(path, 'utf8')).sets).toHaveLength(2)
  await btn(page, 'Delete all data').click(); await btn(page, 'Yes, do it').click()
  await expect(page.getByRole('heading', { name: 'Set up' })).toBeVisible()
  await page.getByLabel('Backup file').setInputFiles(path); await btn(page, 'Restore').click()
  await btn(page, 'Done').click(); await expect(page.getByText('2 sets logged')).toBeVisible()
})
