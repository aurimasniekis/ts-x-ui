import { controlsInside, expect, noViolations, test } from './helpers'

test('an example shows its code with the values of the controls', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/components/button')
  await page.getByRole('tab', { name: 'Code' }).click()
  const code = page.getByRole('figure').locator('pre')
  await expect(code).toContainText("import { Button, ButtonGroup, IconButton } from '@aurimasniekis/ts-x-ui'")
  await expect(code).toContainText('<Button variant="secondary" size="md">Save changes</Button>')
  await page.getByLabel('variant').selectOption('danger')
  await page.getByRole('switch', { name: 'loading' }).click()
  await expect(code).toContainText('<Button variant="danger" size="md" loading>Save changes</Button>')
  await expect(page.getByRole('figure')).toHaveScreenshot('code.png')
  await page.getByRole('button', { name: 'Copy', exact: true }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('export function Example() {')
  await noViolations(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await controlsInside(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('looking at the code does not reset the example', async ({ page }) => {
  await page.goto('/components/inputs')
  const name = page.getByRole('textbox', { name: 'Name' })
  await name.fill('Weekly')
  await page.getByRole('tab', { name: 'Code' }).click()
  await expect(name).toBeHidden()
  await page.getByRole('tab', { name: 'Preview' }).click()
  await expect(name).toHaveValue('Weekly')
})

test('scenarios show their code', async ({ page }) => {
  await page.goto('/scenarios')
  const card = page.getByTestId('scenario-card')
  await card.getByRole('tab', { name: 'Code' }).click()
  await expect(card.locator('pre')).toContainText('variant="ticket"')
})
