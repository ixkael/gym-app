import { expect, test, type Page } from '@playwright/test'
import { beginTraining, btn, checkIn, play, setup } from './help'
const go = async (page: Page, name: RegExp) => { await btn(page, /different workout|workout anyway/).click(); await page.getByRole('button', { name }).click() }
const answer = async (page: Page) => { for (const g of await page.getByRole('group').filter({ has: page.locator('legend') }).all()) await g.getByRole('button').first().click(); await btn(page, "See today's plan").click() }

test('a rest day offers every workout; the choice is logged on the real date and warned about later', async ({ page }) => {
  await setup(page, './', true, '2027-01-12T08:00:00')
  await expect(page.getByRole('heading', { name: 'No gym planned' })).toBeVisible()
  await btn(page, 'Do a workout anyway').click(); await expect(page.locator('.others li')).toHaveCount(8); await btn(page, 'Hide the other workouts').click()
  await go(page, /^Iron Push/); await answer(page); await btn(page, /^Core/).click(); await beginTraining(page)
  expect(new Set(await play(page))).toEqual(new Set(['Weighted dip', 'Seated dumbbell shoulder press', 'Incline dumbbell press', 'Overhead cable triceps extension', 'Seated dumbbell lateral raise']))
  await btn(page, 'Finish').click(); await expect(page.getByText('Done today: Iron Push')).toBeVisible(); await expect(page.getByText('Tue 12 Jan')).toBeVisible()
  await page.clock.setSystemTime(new Date('2027-01-13T08:00:00')); await page.reload()
  await expect(page.getByText('You did Iron Push yesterday.')).toBeVisible(); await expect(btn(page, 'Start Ring Push')).toBeVisible()
})
test('Thursday follows the silks answer', async ({ page }) => {
  await setup(page, './', true, '2027-01-14T08:00:00'); await expect(btn(page, 'Start Bar Pull, silks week')).toBeVisible()
  await page.getByRole('group', { name: /Silks/ }).getByRole('button', { name: 'No' }).click(); await expect(btn(page, 'Start Bar Pull')).toBeVisible()
  await page.reload(); await btn(page, 'Start Bar Pull').click(); await answer(page); await btn(page, /^Full/).click(); await beginTraining(page)
  const o = await play(page); expect(o[0]).toBe('Ring muscle-up transitions'); expect(o.at(-1)).toBe('Wrist curl + reverse wrist curl')
})
test('Friday, Full', async ({ page }) => {
  await setup(page, './', true, '2027-01-15T08:00:00'); await btn(page, 'Start Floor Legs').click(); await answer(page); await btn(page, /^Full/).click(); await beginTraining(page)
  expect(new Set(await play(page)).size).toBe(9)
})
test('Monday, Full, then pausing the block holds the week', async ({ page }) => {
  await setup(page, './', true, '2027-01-11T08:00:00'); await btn(page, 'Start Machine Legs').click(); await answer(page); await btn(page, /^Full/).click(); await beginTraining(page)
  expect(await play(page)).toHaveLength(3 + 8 + 8); await btn(page, 'Finish').click()
  await btn(page, 'Settings').click(); await btn(page, 'Pause the block').click(); await btn(page, 'Done').click()
  await page.clock.setSystemTime(new Date('2027-01-26T08:00:00')); await page.reload(); await expect(page.getByText('week 1 of 7')).toBeVisible()
  await btn(page, 'Resume the block').click(); await expect(page.getByText('week 1 of 7')).toBeVisible(); await expect(page.getByText('on hold')).toBeHidden()
})
test('sore: the scale is explained, Core is suggested and Full is always offered', async ({ page }) => {
  await setup(page, './', true, '2027-01-11T08:00:00'); await btn(page, 'Start Machine Legs').click()
  await expect(page.getByText('Everyday movement hurts.')).toBeVisible()
  await btn(page, '6').click(); await expect(page.getByText(/^6: Moderate/)).toBeVisible(); await btn(page, "See today's plan").click()
  await expect(page.getByRole('heading', { name: 'Yellow' })).toBeVisible(); await expect(btn(page, /^Core, about/)).toBeVisible()
  await btn(page, 'Machine Legs, Full').click(); await beginTraining(page)
  expect(await play(page)).toHaveLength(3 + 8 + 8); await expect(page.getByText('You chose this session instead')).toBeVisible()
})
test('Full is offered on a Yellow Wednesday and on a Red day', async ({ page }) => {
  await setup(page, './', true); await checkIn(page, { sore: '5' }); await expect(btn(page, 'Wrist-light session')).toBeVisible(); await expect(btn(page, 'Ring Push, Full')).toBeVisible()
  await btn(page, 'Back').click(); for (let n = 0; n < 7; n++) await btn(page, "Last night's sleeping heart rate up").click()
  await btn(page, "See today's plan").click(); await expect(page.getByRole('heading', { name: 'Red' })).toBeVisible()
  await btn(page, 'Ring Push, Full').click(); await beginTraining(page); await expect(page.getByRole('heading', { name: 'Handstand practice' })).toBeVisible()
})
