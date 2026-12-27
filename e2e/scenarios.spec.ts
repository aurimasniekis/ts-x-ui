import { expect, noViolations, setMode, test } from './helpers'

for (const mode of ['dark', 'light'] as const)
  test(`every customization in ${mode}`, async ({ page }) => {
    await setMode(page, mode)
    await page.goto('/scenarios')
    for (const id of ['theme', 'table', 'combobox', 'card', 'chart', 'cards']) await expect(page.getByTestId(`scenario-${id}`)).toHaveScreenshot(`scenario-${id}-${mode}.png`)
    await noViolations(page)
  })

test('a customized table keeps its behaviour', async ({ page }) => {
  await page.goto('/scenarios')
  const s = page.getByTestId('scenario-table')
  await s.getByPlaceholder('Find an agent').fill('gard')
  await expect(s.getByRole('rowheader').first()).toContainText('gardener')
  await expect(s.getByRole('row').nth(1)).toHaveAttribute('data-status', /.+/)
  const tokens = s.getByRole('columnheader', { name: 'Tokens' })
  await expect(tokens).toHaveAttribute('aria-sort', 'descending')
  await tokens.getByRole('button').click()
  await expect(tokens).not.toHaveAttribute('aria-sort', 'descending')
})

test('a customized picker works with the keyboard', async ({ page }) => {
  await page.goto('/scenarios')
  const box = page.getByRole('combobox', { name: 'Provider' })
  await box.click()
  await expect(page.getByRole('listbox')).toHaveScreenshot('picker-open.png')
  await box.fill('machine')
  await page.keyboard.press('Enter')
  await expect(box).toHaveValue('On this machine')
})

test('another shell', async ({ page }) => {
  await page.goto('/screens/calendar')
  await expect(page.getByRole('heading', { level: 1, name: 'Calendar' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Planning/ })).toBeVisible()
  await expect(page).toHaveScreenshot('calendar.png')
  await noViolations(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await expect(page.getByRole('dialog').getByRole('link', { name: /Requests/ })).toBeVisible()
})

test('another sign-in page', async ({ page }) => {
  await page.goto('/screens/login')
  await expect(page.getByRole('heading', { name: 'Welcome to Harbour' })).toBeVisible()
  await expect(page).toHaveScreenshot('login.png')
  await noViolations(page)
})

test('the theme editor changes and exports the theme', async ({ page }) => {
  await page.goto('/theme')
  await page.getByRole('textbox', { name: 'Brand colour', exact: true }).fill('#dc2626')
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--accent-primary'))).toBe('#dc2626')
  await expect(page).toHaveScreenshot('theme-editor.png')
  await noViolations(page)
  await page.getByRole('tab', { name: 'createTheme' }).click()
  await expect(page.getByText('brand: "#dc2626"')).toBeVisible()
  await page.reload()
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--accent-primary'))).toBe('#dc2626')
})

test('a storage page changed by its application', async ({ page }) => {
  await page.goto('/screens/storage')
  await expect(page.getByRole('button', { name: 'Archive now' })).toHaveCount(1)
  await expect(page).toHaveScreenshot('storage.png')
  await noViolations(page)
  await page.getByRole('button', { name: 'Clean up Recordings' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Check what would go' }).click()
  const remove = dialog.getByRole('button', { name: /^Remove 1/ })
  await expect(remove).toBeDisabled()
  await dialog.getByLabel('Type Recordings to confirm').fill('Recordings')
  await remove.click()
  await expect(page.getByText(/Recordings: 1.204 removed/)).toBeVisible()
})

test('an event that Pulse refuses is given up', async ({ page }) => {
  await page.goto('/screens/pulse')
  const give = page.getByRole('button', { name: 'Give up this event' })
  await expect(give).toBeVisible()
  await expect(page).toHaveScreenshot('pulse.png')
  await noViolations(page)
  await give.click()
  const dialog = page.getByRole('alertdialog', { name: 'Give up this event?' })
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await noViolations(page)
  await dialog.getByRole('button', { name: 'Give up event' }).click()
  await expect(page.getByText('The event was given up.')).toBeVisible()
  await expect(give).toHaveCount(0)
  // The closing dialog is still on the page for a moment: the focus moves after it.
  await expect(page.getByRole('button', { name: 'Test connection' })).toBeFocused()
})

test('theme presets', async ({ page }) => {
  await page.goto('/theme')
  for (const [name, mode, canvas] of [['Palenight', 'dark', '#292d3e'], ['Solarized Light', 'light', '#fdf6e3'], ['Heliotrope Haze', 'dark', '#14101f']] as const) {
    await page.getByRole('radio', { name, exact: true }).check({ force: true })
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode)
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--bg-canvas').toLowerCase())).toBe(canvas)
    await page.goto('/components/table')
    await expect(page.getByTestId('stage')).toBeVisible()
    await noViolations(page)
    await expect(page).toHaveScreenshot(`preset-${name.toLowerCase().replaceAll(' ', '-')}.png`)
    await page.goto('/theme')
  }
})

test('settings: found with the palette, and a Terraform schema', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /^Search/ }).click()
  await page.getByRole('dialog', { name: 'Command palette' }).getByRole('combobox').fill('terraform resources')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/settings\/terraform#resources$/)
  await page.getByRole('button', { name: /tl_demo_webhook/ }).click()
  await expect(page.getByRole('region', { name: 'Required attributes' })).toContainText('url')
  await noViolations(page)
  await page.getByRole('main').evaluate(() => window.scrollTo(0, 0))
  await expect(page).toHaveScreenshot('settings-terraform.png', { fullPage: true })
  for (const id of ['appearance', 'storage']) {
    await page.goto(`/settings/${id}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await noViolations(page)
  }
})

// Too small for a picture to notice: an underline is less than it lets pass.
test('an exact link is not marked below its address', async ({ page }) => {
  await page.goto('/components/navigation')
  const links = page.getByRole('navigation', { name: 'Pages that look like tabs' })
  await expect(links.getByRole('link', { name: 'This page' })).toHaveAttribute('aria-current', 'page')
  await expect(links.getByRole('link', { name: 'All components' })).not.toHaveAttribute('data-status')
  await expect(links.getByRole('link', { name: 'All components' })).not.toHaveAttribute('aria-current')
})
