import { readdirSync, readFileSync } from 'node:fs'
import { controlsInside, expect, noViolations, setMode, test } from './helpers'

// The stories, found by their ids, so a new one is covered without a change here.
const ids = readdirSync('playground/src/stories').flatMap((f) => [...readFileSync(`playground/src/stories/${f}`, 'utf8').matchAll(/story\(\{\s*id: '([\w-]+)'/g)].map((m) => m[1]!))

for (const mode of ['dark', 'light'] as const)
  for (const id of ids)
    test(`${id} in ${mode}`, async ({ page }) => {
      await setMode(page, mode)
      await page.goto(`/components/${id}`)
      await expect(page.getByTestId('stage')).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      await noViolations(page)
      await expect(page.getByTestId('stage')).toHaveScreenshot(`${id}-${mode}.png`)
      await controlsInside(page)
      await page.setViewportSize({ width: 390, height: 844 })
      await controlsInside(page)
    })

test('the shell on a desktop, a tablet and a phone', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveScreenshot('shell-desktop.png')
  await page.setViewportSize({ width: 820, height: 900 })
  await expect(page).toHaveScreenshot('shell-tablet.png')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page).toHaveScreenshot('shell-phone.png')
  await noViolations(page)
  await page.getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page).toHaveScreenshot('shell-phone-more.png')
})

test('dialog, menu and palette', async ({ page }) => {
  await page.goto('/components/overlays')
  await page.getByRole('button', { name: 'Dialog', exact: true }).click()
  await expect(page).toHaveScreenshot('dialog.png')
  await noViolations(page)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await expect(page).toHaveScreenshot('menu.png')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Drawer', exact: true }).click()
  await expect(page).toHaveScreenshot('drawer.png')
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByPlaceholder(/Jump to/).fill('but')
  await expect(page).toHaveScreenshot('palette.png')
})
