import { expect, test, type Page } from '@playwright/test'
import { beginTraining, btn, checkIn, play, setup } from './help'

/** One Wednesday with the handstand and two support holds logged, opened from the history. */
const opened = async (page: Page) => {
  await setup(page, './', true); await checkIn(page); await btn(page, /^Core/).click(); await beginTraining(page); await play(page, 3)
  await btn(page, 'Menu').click(); await btn(page, 'Finish now').click(); await page.clock.fastForward(400); await btn(page, 'Finish').click()
  await btn(page, 'History: look, correct, delete').click(); await expect(page.getByRole('heading', { name: 'January 2027' })).toBeVisible()
  await page.getByRole('button', { name: /Ring Push/ }).click()
}
const exercise = (p: Page, name: string) => p.locator('details.past').filter({ hasText: name })

test('look at a past workout, correct it, move it to another day', async ({ page }) => {
  await opened(page); const hold = exercise(page, 'Rings-turned-out support hold'); await expect(exercise(page, 'Ring dip')).toContainText('Not done')
  await expect(btn(page, 'Save changes')).toHaveCount(0); await hold.locator('summary').click()
  await hold.getByRole('region', { name: /set 1$/ }).getByRole('textbox', { name: 'Seconds' }).fill('25'); await hold.getByRole('textbox', { name: 'Seconds' }).first().blur()
  await btn(page, 'Remove set 2').click(); await hold.getByRole('button', { name: 'Add a set' }).click(); await expect(hold.locator('summary')).toContainText('25 s')
  const dip = exercise(page, 'Ring dip'); await dip.locator('summary').click(); await dip.getByRole('button', { name: 'Add a set' }).click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await page.getByLabel('Date').fill('2027-01-06'); await page.clock.fastForward(400); await btn(page, 'Save changes').click()
  await expect(page.getByRole('button', { name: /Wed.* 6 Jan.*Ring Push.*4 sets logged/ })).toBeVisible()
  await page.reload(); await page.getByRole('button', { name: /6 Jan.*4 sets logged/ }).click()
  await expect(exercise(page, 'Rings-turned-out support hold')).toContainText('25 s'); await expect(page.getByLabel('Date')).toHaveValue('2027-01-06')
})
test('leaving without saving changes nothing; deleting asks first', async ({ page }) => {
  await opened(page); await exercise(page, 'Handstand practice').locator('summary').click(); await btn(page, 'Remove set 1').click(); await btn(page, 'Cancel').click()
  await page.getByRole('button', { name: /3 sets logged/ }).click(); await btn(page, 'Delete this workout').click(); await btn(page, 'Keep it').click()
  await btn(page, 'Delete this workout').click(); await btn(page, 'Yes, do it').click(); await expect(page.getByText('Nothing logged yet.')).toBeVisible()
  await page.reload(); await expect(btn(page, 'Start Ring Push')).toBeVisible(); await expect(page.getByText('Recent sessions')).toHaveCount(0)
})
