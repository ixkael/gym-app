import { expect, test } from '@playwright/test'
import { btn, checkIn, setup } from './help'

test('the programme explained: every chapter opens and nothing runs off the side', async ({ page }) => {
  await setup(page); await btn(page, 'The programme explained').click()
  await expect(page.getByRole('heading', { name: 'The programme explained' })).toBeVisible()
  const all = page.locator('.chapter'), n = await all.count(); expect(n).toBeGreaterThanOrEqual(12)
  for (let i = 0; i < n; i++) { await all.nth(i).locator('summary').click(); await expect(all.nth(i).locator('dd').first()).toBeVisible() }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await expect(page.getByRole('row', { name: /^chest 12 12$/ })).toBeVisible()
  await expect(page.getByText(/Extra sets for: 45° side bend, chest-supported row, pallof press/)).toBeVisible()
  await btn(page, 'Close').click(); await expect(btn(page, 'Start Ring Push')).toBeVisible()
})
test('the reasons for a workout are shown before it starts', async ({ page }) => {
  await setup(page); await checkIn(page); await page.getByText('Why Ring Push is built this way').click()
  await expect(page.getByText(/Skills come first/)).toBeVisible()
})
