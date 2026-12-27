import { expect, test } from './helpers'

// Every engine runs this: Chromium lists these zones under their old names, Firefox and WebKit under the new ones.
const PAIRS = [
  ['Asia/Katmandu', 'Asia/Kathmandu'],
  ['Asia/Calcutta', 'Asia/Kolkata'],
  ['Europe/Kiev', 'Europe/Kyiv'],
  ['Asia/Saigon', 'Asia/Ho_Chi_Minh'],
  ['Asia/Rangoon', 'Asia/Yangon'],
  ['America/Godthab', 'America/Nuuk'],
] as const

test('finds a zone once by its old and its current name', async ({ page }) => {
  await page.goto('/screens/zones')
  const box = page.getByRole('combobox', { name: 'Time zone' })
  for (const [old, name] of PAIRS) {
    for (const query of [old, name]) {
      await box.fill(query)
      await expect(page.getByRole('option')).toHaveCount(1)
      await expect(page.getByRole('option')).toContainText(name)
    }
  }
})

for (const stored of ['Asia/Katmandu', 'Asia/Kathmandu']) {
  test(`keeps a stored ${stored} until another zone is chosen`, async ({ page }) => {
    await page.goto(`/screens/zones?stored=${stored}`)
    const box = page.getByRole('combobox', { name: 'Time zone' })
    const value = page.getByLabel('Stored value')
    await expect(box).toHaveValue('Asia/Kathmandu')
    await box.click()
    await page.getByRole('option', { selected: true }).click()
    await expect(value).toHaveText(stored)
    await box.fill('kiev')
    await box.press('Enter')
    await expect(value).toHaveText('Europe/Kyiv')
  })
}

test.describe('in UTC', () => {
  test.use({ timezoneId: 'UTC' })
  test('writes no note for Etc/UTC', async ({ page }) => {
    await page.goto('/screens/zones?around=Etc/UTC')
    await expect(page.getByRole('combobox', { name: 'Time zone' })).toBeVisible()
    await expect(page.getByText('Times in')).toHaveCount(0)
  })
})

test.describe('in a zone with two names', () => {
  test.use({ timezoneId: 'Asia/Kolkata' })
  test('writes no note for either name', async ({ page }) => {
    for (const around of ['Asia/Calcutta', 'Asia/Kolkata']) {
      await page.goto(`/screens/zones?around=${around}`)
      await expect(page.getByRole('combobox', { name: 'Time zone' })).toBeVisible()
      await expect(page.getByText('Times in')).toHaveCount(0)
    }
    await page.goto('/screens/zones?around=Europe/Kiev')
    await expect(page.getByText('Times in Europe/Kyiv')).toBeVisible()
  })
})
