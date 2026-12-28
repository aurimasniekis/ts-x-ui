import type { Page } from '@playwright/test'
import { expect, noViolations, test } from './helpers'

// The parts of a date or time field, and what they report while one is missing,
// are each engine's own: these run in all three, with real key presses.

const before = { name: 'Review', starts: '2030-01-15T05:30:00.000Z', day: '2030-01-15', clock: '05:30', seats: 4 }
const stored = async (page: Page) => JSON.parse((await page.getByLabel('Stored').textContent())!) as Record<string, unknown>
const save = (page: Page) => page.getByRole('button', { name: 'Save' })
const dialog = (page: Page) => page.getByRole('dialog')
const field = (page: Page, label: string) => dialog(page).getByLabel(label, { exact: true })
const badInput = (page: Page, label: string) => field(page, label).evaluate((el: HTMLInputElement) => el.validity.badInput)

async function open(page: Page) {
  await page.goto('/screens/incomplete')
  await page.getByRole('button', { name: 'Change' }).click()
  await expect(dialog(page)).toBeVisible()
}
/** Takes one part away: the first, where focus() puts the caret. */
async function halfEmpty(page: Page, label: string) {
  await field(page, label).focus()
  await page.keyboard.press('Backspace')
  expect(await badInput(page, label)).toBe(true)
}
async function emptyAll(page: Page) {
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press('Backspace')
    await page.keyboard.press('ArrowRight')
  }
}

for (const [label, message, key] of [
  ['Starts', 'Complete the date and time, or clear it', 'starts'],
  ['Day', 'Complete the date, or clear it', 'day'],
  ['Clock', 'Complete the time, or clear it', 'clock'],
] as const) {
  test(`a half-emptied ${label} field keeps the form back, by button and by Enter`, async ({ page }) => {
    await open(page)
    await halfEmpty(page, label)
    // Nothing is said while somebody is still in the field.
    await expect(dialog(page).getByRole('alert')).toHaveCount(0)

    await save(page).click()
    await expect(dialog(page).getByRole('alert')).toHaveText(message)
    await expect(field(page, label)).toHaveAccessibleDescription(message)
    await expect(field(page, label)).toHaveAttribute('aria-invalid', 'true')
    await expect(field(page, label)).toBeFocused()
    // What was typed is still there, not the old value and not nothing.
    expect(await badInput(page, label)).toBe(true)
    await noViolations(page)

    await page.keyboard.press('Enter')
    await field(page, 'Name').press('Enter')
    await expect(dialog(page)).toBeVisible()
    await expect(field(page, label)).toBeFocused()
    expect(await stored(page)).toEqual(before)

    // The missing part typed again: 11 is a day and a month.
    await field(page, 'Name').focus()
    await field(page, label).focus()
    await page.keyboard.type('11')
    await expect(dialog(page).getByRole('alert')).toHaveCount(0)
    await expect(field(page, label)).not.toHaveAttribute('aria-invalid')
    await save(page).click()
    await expect(dialog(page)).toBeHidden()
    expect((await stored(page))[key]).toContain('11')
  })
}

test('a field emptied on purpose removes the value', async ({ page }) => {
  await open(page)
  await halfEmpty(page, 'Starts')
  await save(page).click()
  await expect(dialog(page).getByRole('alert')).toBeVisible()
  await emptyAll(page)
  await expect(dialog(page).getByRole('alert')).toHaveCount(0)
  expect(await badInput(page, 'Starts')).toBe(false)
  await save(page).click()
  await expect(dialog(page)).toBeHidden()
  const now = await stored(page)
  expect(now).not.toHaveProperty('starts')
  expect(now.day).toBe(before.day)
})

test('a half-typed new time is not dropped', async ({ page }) => {
  await open(page)
  await field(page, 'Reminder').focus()
  await page.keyboard.type('11')
  expect(await badInput(page, 'Reminder')).toBe(true)
  await page.keyboard.press('Enter')
  await expect(dialog(page).getByRole('alert')).toHaveText('Complete the date and time, or clear it')
  await expect(dialog(page)).toBeVisible()
  await save(page).click()
  await expect(field(page, 'Reminder')).toBeFocused()
  expect(await badInput(page, 'Reminder')).toBe(true)
  expect(await stored(page)).toEqual(before)
})

test('a number that is only a sign is not dropped', async ({ page }) => {
  await open(page)
  await field(page, 'Seats').fill('')
  await field(page, 'Seats').press('-')
  await field(page, 'Seats').press('Enter')
  await expect(field(page, 'Seats')).toHaveAccessibleDescription('Complete the number, or clear it')
  await expect(field(page, 'Seats')).toHaveValue('-')
  expect(await stored(page)).toEqual(before)
})

test('a range says it when it is left', async ({ page }) => {
  await page.goto('/screens/incomplete')
  const from = page.getByLabel('From', { exact: true })
  await from.focus()
  await page.keyboard.press('Backspace')
  await page.getByRole('button', { name: 'Change' }).focus()
  await expect(page.getByRole('alert')).toHaveText('Complete the date, or clear it')
  await expect(from).toHaveAccessibleDescription('Complete the date, or clear it')
  await from.focus()
  await emptyAll(page)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a form of the application holds back with holdIncomplete', async ({ page }) => {
  await page.goto('/screens/incomplete')
  const due = page.getByLabel('Due', { exact: true })
  await due.focus()
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(due).toHaveAccessibleDescription('Complete the date, or clear it')
  await expect(due).toBeFocused()
  await expect(page.getByLabel('Sent')).toHaveText('0')
  await emptyAll(page)
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByLabel('Sent')).toHaveText('1')
})
