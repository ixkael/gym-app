import { expect, test } from '@playwright/test'
import { btn, setup } from './help'

test('log a workout in words: draft kept, warned about, edited, deleted', async ({ page }) => {
  await setup(page, './', true, '2027-01-14T08:00:00')
  await btn(page, 'Log something else').click(); await expect(btn(page, 'Save')).toBeHidden()
  await page.getByLabel('What was it?').fill('Bouldering'); await page.getByLabel('What did you do?').fill('Easy routes\n3 x 5 pull-ups')
  await page.reload(); await btn(page, 'Log something else').click(); await expect(page.getByLabel('What did you do?')).toHaveValue('Easy routes\n3 x 5 pull-ups')
  await btn(page, 'Pull').click(); await btn(page, 'Add how long it took').click(); await page.getByLabel('Date').fill('2027-01-13')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await page.clock.fastForward(400); await btn(page, 'Save').click()
  await expect(page.getByText('You did Bouldering yesterday.')).toBeVisible()
  await page.reload(); const entry = page.getByRole('button', { name: /Wed 13 Jan Bouldering 45 min/ })
  await entry.click(); await page.getByLabel('What was it?').fill('Climbing'); await page.clock.fastForward(400); await btn(page, 'Save').click()
  await page.getByRole('button', { name: /Climbing/ }).click(); await btn(page, 'Delete this entry').click(); await btn(page, 'Yes, do it').click()
  await expect(page.getByText('Climbing')).toBeHidden(); await page.reload(); await expect(btn(page, 'Log something else')).toBeVisible(); await expect(page.getByText('Climbing')).toBeHidden()
  await btn(page, 'Log something else').click(); await expect(page.getByLabel('What was it?')).toHaveValue('')
})
