import { expect, test, type Page } from '@playwright/test'
import { beginTraining, btn, checkIn, fits, play, setup } from './help'
const count = (o: string[]) => o.reduce<Record<string, number>>((a, x) => ({ ...a, [x]: (a[x] ?? 0) + 1 }), {})

test('Core, Green', async ({ page }) => {
  await setup(page, './', true); await checkIn(page); await btn(page, /^Core/).click(); await beginTraining(page)
  expect(count(await play(page))).toEqual({ 'Handstand practice': 1, 'Rings-turned-out support hold': 3, 'L-sit hold': 1, 'Ring dip': 3, '45° side bend': 6 })
})
test('Full, Green, then finish', async ({ page }) => {
  await setup(page, './', true); await checkIn(page); await btn(page, /^Full/).click(); await beginTraining(page)
  const o = await play(page)
  const round = ['One-arm cable punch', 'One-arm cable punch', 'Dumbbell lateral raise']
  expect(o.slice(-14)).toEqual([...round, ...round, ...round, ...round, 'Finger-extensor band', 'Finger-extensor band'])
  await page.getByRole('group', { name: /Handstand practice, stage 2/ }).getByRole('button', { name: 'Yes' }).click()
  await btn(page, 'Finish').click()
  await expect(page.getByText('28 sets logged')).toBeVisible()
})
test('Yellow gives wrist-light at 3 in reserve', async ({ page }) => {
  await setup(page, './', true); await checkIn(page, { up: 4 })
  await expect(page.getByRole('heading', { name: 'Yellow' })).toBeVisible()
  await btn(page, 'Wrist-light session').click(); await beginTraining(page)
  await btn(page, 'Easy set done').click(); await btn(page, 'Easy set done').click()
  await expect(page.getByText('Stop with 3 reps in reserve')).toBeVisible()
  expect(count(await play(page))).toEqual({ 'Pec deck': 3, 'Dumbbell lateral raise': 3, 'Rope pushdown': 3, 'Rear-delt cuff flye': 2, 'Dead bug': 4 })
})
test('sore wrists offer wrist-light; the override is recorded', async ({ page }) => {
  await setup(page, './', true); await checkIn(page, { wrists: true })
  await expect(page.getByText('Your wrists are still sore.')).toBeVisible()
  await btn(page, 'Ring Push, Core').click(); await beginTraining(page)
  await btn(page, 'Menu').click(); await btn(page, 'Finish now').click()
  await expect(page.getByText('You chose this session instead')).toBeVisible()
})
test('Red says no gym; two Yellow nights are Red', async ({ page }) => {
  await setup(page, './', true); await checkIn(page, { up: 7 })
  await expect(page.getByRole('heading', { name: 'Red' })).toBeVisible(); await btn(page, 'No gym today').click()
  await btn(page, 'Start Ring Push').click()
  for (let n = 0; n < 5; n++) await btn(page, "Last night's sleeping heart rate up").click()
  await btn(page, 'Add the night before').click()
  for (let n = 0; n < 5; n++) await btn(page, 'The night before up').click()
  for (const g of [/^Soreness/, /wrists sore/, /yoga/]) await page.getByRole('group', { name: g }).getByRole('button').first().click()
  await btn(page, "See today's plan").click()
  await expect(page.getByText('two nights in a row')).toBeVisible()
})
test('the screen-lock warning never pushes the button off the screen', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'wakeLock', { value: { request: () => Promise.reject(new Error('no')) } }))
  await setup(page, './', true); await checkIn(page); await btn(page, /^Core/).click(); await beginTraining(page)
  await expect(page.getByText('The screen may switch off')).toBeVisible()
  await play(page, 3)
})
test('a double tap on Set done does not also save the set', async ({ page }) => {
  await setup(page); await checkIn(page); await btn(page, /^Core/).click(); await beginTraining(page)
  await btn(page, 'Menu').click(); await btn(page, 'Skip Handstand practice').click()
  await btn(page, 'Menu').click(); await btn(page, 'Skip Rings-turned-out support hold').click()
  await btn(page, 'Menu').click(); await btn(page, 'Skip L-sit hold').click()
  await btn(page, 'Easy set done').click(); await btn(page, 'Easy set done').click()
  await expect(btn(page, 'Set done')).toBeEnabled()
  await page.evaluate(async () => { const tap = () => (document.querySelector('.main') as HTMLElement).click(); tap(); await new Promise(r => setTimeout(r, 120)); tap() })
  await page.waitForTimeout(300); await expect(btn(page, 'Save set')).toBeVisible()
})

/** Third week of the block, at the side bend, which is a focus of Block A. */
const atSideBend = async (page: Page) => {
  await setup(page, './', true); await btn(page, 'Settings').click(); await page.getByLabel('Block start date').fill('2026-12-28'); await btn(page, 'Done').click()
  await checkIn(page); await btn(page, /^Core/).click(); await expect(page.getByText(/Extra sets for Block A: .*side bend \+1/)).toBeVisible(); await beginTraining(page)
  await btn(page, 'Menu').click(); await btn(page, '45° side bend').click(); await expect(page.getByRole('heading', { name: '45° side bend' })).toBeVisible()
}
/** The next set, with this many repetitions. */
const doSet = async (page: Page, reps = 12) => {
  const skip = btn(page, 'Skip rest'); if (await skip.isVisible()) { await page.clock.fastForward(400); await skip.click() }
  await page.clock.fastForward(400); await btn(page, 'Set done').click(); await page.clock.fastForward(400)
  await page.getByRole('textbox', { name: 'Reps' }).fill(String(reps)); await btn(page, 'Save set').click()
}
test('tips: one per set in turn, three while resting, all four under How to', async ({ page }) => {
  await atSideBend(page); const tip = page.locator('.exercise .tip')
  await expect(tip).toHaveText(/^Form:/); await fits(page)
  await doSet(page); await btn(page, 'Skip rest').isVisible() && await btn(page, 'Skip rest').click(); await doSet(page)
  await expect(page.locator('.rest .tips li')).toHaveCount(3); await fits(page)
  await page.clock.fastForward(400); await btn(page, 'Skip rest').click(); await expect(tip).toHaveText(/^Feel it:/)
  await btn(page, 'How to').click(); await expect(page.locator('.sheet .tips dt')).toHaveText(['Form', 'Feel it', 'Full set', 'Why'])
  await page.getByText('Why this exercise, and not a similar one?').click(); await expect(page.getByText('Standing dumbbell side bend')).toBeVisible()
})
test('the extra set is flagged, and can be left out', async ({ page }) => {
  await atSideBend(page); for (let n = 0; n < 6; n++) { await expect(page.locator('.extra')).toHaveCount(0); await doSet(page) }
  await expect(page.locator('.rest .extra')).toContainText('Add it if nothing hurts'); await fits(page)
  await page.clock.fastForward(400); await btn(page, 'Skip rest').click(); await expect(page.locator('.exercise .extra')).toContainText('Extra set for Block A'); await fits(page)
  await btn(page, 'Leave out').click(); await expect(page.getByRole('heading', { name: '45° side bend' })).toHaveCount(0); await expect(page.locator('.extra')).toHaveCount(0)
})
test('the extra set is advised against after a weak set', async ({ page }) => {
  await atSideBend(page); for (let n = 0; n < 6; n++) await doSet(page, n === 5 ? 2 : 12)
  await expect(page.locator('.extra.no')).toContainText('Leave it out: a set fell below the range.')
})
test('the replacement has its own picture and tips', async ({ page }) => {
  await atSideBend(page); await btn(page, 'How to').click(); await btn(page, 'Use this today').click()
  await expect(page.getByRole('heading', { name: 'Side plank with hip dips' })).toBeVisible(); await expect(page.locator('.moving .solid canvas')).toBeVisible({ timeout: 25_000 })
  await expect(page.locator('.tip')).toContainText('Elbow under the shoulder'); await fits(page)
  await btn(page, 'How to').click(); await expect(page.getByRole('heading', { name: 'Today: Side plank with hip dips' })).toBeVisible()
})
