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

test.describe('on a narrow phone', () => {
  test.use({ viewport: { width: 360, height: 1000 }, hasTouch: true, isMobile: true })

  test('four filters are all in reach', async ({ page }) => {
    await page.goto('/components/table-filters')
    const stage = page.getByTestId('stage')
    await page.evaluate(() => document.fonts.ready)
    await stage.getByLabel('Status').selectOption('done')
    await stage.getByRole('searchbox').fill('run')
    const controls = [
      stage.getByRole('searchbox'),
      ...['Status', 'Agent', 'Region', 'Size'].map((name) => stage.getByRole('combobox', { name, exact: true })),
      stage.getByRole('button', { name: 'Clear', exact: true }),
      stage.getByRole('button', { name: 'Columns' }),
    ]
    for (const control of controls) {
      const box = (await control.boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(360)
    }
    // Wide enough to read what is chosen.
    for (const name of ['Status', 'Agent', 'Region', 'Size']) expect((await stage.getByRole('combobox', { name, exact: true }).boundingBox())!.width).toBeGreaterThanOrEqual(120)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    // Two filters share a row.
    const top = async (name: string) => (await stage.getByRole('combobox', { name, exact: true }).boundingBox())!.y
    expect(await top('Agent')).toBe(await top('Status'))
    expect(await top('Size')).toBe(await top('Region'))
    await noViolations(page)
    await expect(stage).toHaveScreenshot('table-filters-phone.png')

    await stage.getByRole('button', { name: 'Columns' }).click()
    const menu = page.getByRole('dialog', { name: 'Columns' })
    await expect(menu.getByRole('checkbox', { name: 'Region' })).toHaveCount(0)
    for (const name of ['Pin Started', 'Move Started up', 'Reset columns']) expect((await menu.getByRole('button', { name }).boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await menu.getByRole('checkbox', { name: 'Started' }).click()
    await expect(stage.getByRole('columnheader', { name: 'Started' })).toBeAttached()
    const box = (await menu.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(360)
  })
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
