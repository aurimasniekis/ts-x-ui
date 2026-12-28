import type { Locator, Page } from '@playwright/test'
import { expect, noViolations, test } from './helpers'

// A send that is refused takes the reader to a field of several parts too, and
// no sticky head of a table lies over where it takes them.

/** Whether the element is on top of everything along its height: not cut off and not covered. */
const seen = (target: Locator) =>
  target.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return [r.top + 1, r.bottom - 1].every((y) => {
      const hit = document.elementFromPoint(r.left + r.width / 2, y)
      return !!hit && (el === hit || el.contains(hit))
    })
  })

async function send(page: Page, wrong: string, where: 'page' | 'dialog' = 'page') {
  await page.goto('/screens/groups')
  await page.getByLabel('Refuse').selectOption(wrong)
  if (where === 'dialog') await page.getByRole('button', { name: 'In a dialog' }).click()
  const form = where === 'dialog' ? page.getByRole('dialog') : page.locator('main')
  await form.getByRole('button', { name: 'Save' }).click()
  return form
}

const parts: [string, (form: Locator) => Locator][] = [
  ['tags', (f) => f.getByRole('checkbox', { name: 'Mail' })],
  ['env', (f) => f.getByLabel('Name 1')],
  ['headers', (f) => f.getByRole('group', { name: 'Headers' }).getByRole('button')],
  ['level', (f) => f.getByRole('slider', { name: 'Level' })],
  ['keep', (f) => f.getByLabel('Days to keep')],
  ['secret', (f) => f.getByRole('button', { name: 'Replace' })],
  ['period', (f) => f.getByLabel('From')],
  ['plan', (f) => f.getByRole('radio', { name: 'One' })],
  ['forever', (f) => f.getByRole('radiogroup', { name: 'Archive' }).getByRole('radio', { name: 'Keep forever' })],
  // Its message is above the button that takes the focus.
  ['steps', (f) => f.getByRole('button', { name: 'Add step' })],
]

for (const where of ['page', 'dialog'] as const)
  for (const [wrong, part] of parts)
    test(`the focus goes to a part that a person acts on: ${wrong}, ${where}`, async ({ page }) => {
      const form = await send(page, wrong, where)
      const target = part(form)
      await expect(target).toBeFocused()
      await expect(target).toHaveAccessibleDescription(/Refused/)
      await expect.poll(() => seen(target)).toBe(true)
      await expect.poll(() => seen(form.getByText('Refused', { exact: true }))).toBe(true)
      await noViolations(page)
    })

test('a sticky head cell does not cover the field', async ({ page }) => {
  await page.goto('/screens/groups')
  await page.getByLabel('Refuse').selectOption('table')
  const note = page.getByLabel('Note')
  // Under the head, and sent without the scrolling that a click on the button would do.
  await note.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 20))
  expect(await seen(note)).toBe(false)
  await page.getByRole('button', { name: 'Save' }).evaluate((b: HTMLElement) => b.click())
  await expect(note).toBeFocused()
  await expect.poll(() => seen(note)).toBe(true)
})

test('a head cell that sticks to a box covers nothing of the page', async ({ page }) => {
  await page.goto('/screens/groups')
  await page.getByLabel('Refuse').selectOption('boxed')
  const note = page.getByLabel('Note')
  await note.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 40))
  const before = await page.evaluate(() => window.scrollY)
  await page.getByRole('button', { name: 'Save' }).evaluate((b: HTMLElement) => b.click())
  await expect(note).toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(before)
})

// The busy button loses the focus, and a wrong password or code marks no field.
for (const [step, address, label, button] of [
  ['password', '/screens/login', 'Password', 'Sign in'],
  ['code', '/screens/login?2fa', 'Authentication code', 'Continue'],
] as const)
  test(`a refused ${step} gives the field the focus`, async ({ page }) => {
    await page.goto(address)
    const field = page.getByLabel(label, { exact: true })
    if (step === 'password') await page.getByLabel('Username').fill('ada')
    await field.fill('123456')
    await page.getByRole('button', { name: button, exact: true }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(field).toBeFocused()
    // The message is an alert, read as it appears: the field does not say it again.
    await expect(field).toHaveAccessibleDescription(step === 'code' ? /6 digits/ : '')
  })

test('a refused code in the dialog of an ended session gives the field the focus', async ({ page }) => {
  await page.goto('/screens/session?2fa')
  await page.getByRole('button', { name: 'End the session' }).click()
  await page.getByLabel('Title').fill('a note')
  await page.getByRole('button', { name: 'Save' }).click()
  const dialog = page.getByRole('dialog', { name: 'Your session has ended' })
  await dialog.getByLabel('Username').fill('ada')
  await dialog.getByLabel('Password', { exact: true }).fill('secret')
  await dialog.getByRole('button', { name: 'Sign in' }).click()
  const code = dialog.getByLabel('Authentication code')
  await code.fill('000000')
  await dialog.getByRole('button', { name: 'Continue' }).click()
  await expect(dialog.getByRole('alert')).toContainText('that code did not work')
  await expect(code).toBeFocused()
})
