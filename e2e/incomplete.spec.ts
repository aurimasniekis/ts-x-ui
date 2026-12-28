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
/** Takes every part away and leaves the last Backspace down. */
async function emptyButHold(page: Page, label: string) {
  await halfEmpty(page, label)
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('ArrowRight')
    await page.keyboard.down('Backspace')
    if (!(await badInput(page, label))) break
    await page.keyboard.up('Backspace')
  }
  await expect(field(page, label)).toHaveValue('')
  expect(await badInput(page, label)).toBe(false)
}

for (const [label, key] of [
  ['Starts', 'starts'],
  ['Day', 'day'],
  ['Clock', 'clock'],
] as const)
  for (const send of ['Enter', 'Control+s']) {
    test(`an emptied ${label} field is removed by ${send} before Backspace is released`, async ({ page }) => {
      await open(page)
      await emptyButHold(page, label)
      await page.keyboard.press(send)
      await page.keyboard.up('Backspace')
      await expect(dialog(page)).toHaveCount(0)
      expect(await stored(page)).toEqual({ ...before, [key]: undefined })
    })
  }

test('a render while the last Backspace is down does not write the old value back', async ({ page }) => {
  await open(page)
  await emptyButHold(page, 'Starts')
  await page.evaluate(() => window.dispatchEvent(new Event('update')))
  await expect(dialog(page).getByText('Updated 1 times')).toBeVisible()
  await expect(field(page, 'Starts')).toHaveValue('')
  await page.keyboard.up('Backspace')
  await save(page).click()
  await expect(dialog(page)).toHaveCount(0)
  expect(await stored(page)).toEqual({ ...before, starts: undefined })
})

/** Empties a half-filled field with no key and no event, as "Clear" in a picker does. */
async function emptySilently(page: Page, label: string) {
  await halfEmpty(page, label)
  await field(page, label).evaluate((el: HTMLInputElement) => {
    el.value = '2000-01-01T00:00'
    el.value = ''
  })
  expect(await badInput(page, label)).toBe(false)
}

test('a field emptied without a key is removed by Enter', async ({ page }) => {
  await open(page)
  await emptySilently(page, 'Starts')
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  expect(await stored(page)).toEqual({ ...before, starts: undefined })
})

test('a send with no key and no leaving of the field is held once, then goes without the value', async ({ page }) => {
  await open(page)
  await emptySilently(page, 'Starts')
  const send = () => dialog(page).locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit())
  await send()
  await expect(dialog(page)).toBeVisible()
  expect(await stored(page)).toEqual(before)
  await send()
  await expect(dialog(page)).toHaveCount(0)
  expect(await stored(page)).toEqual({ ...before, starts: undefined })
})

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

test('a send by Enter leaves the caret in the part it was in', async ({ page }) => {
  await open(page)
  const day = field(page, 'Day')
  await day.focus()
  // The third part is the year, in day-month and in month-day order.
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Backspace')
  expect(await badInput(page, 'Day')).toBe(true)
  await page.keyboard.press('Enter')
  await expect(dialog(page).getByRole('alert')).toBeVisible()
  // The focus is set in the next frame, also where the field has it already.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)))
  await page.keyboard.type('2031')
  await expect(day).toHaveValue('2031-01-15')
})

test('a field emptied on purpose removes the value', async ({ page }) => {
  await open(page)
  await halfEmpty(page, 'Starts')
  await save(page).click()
  await expect(dialog(page).getByRole('alert')).toBeVisible()
  // The message is there a frame before the field has the focus back.
  await expect(field(page, 'Starts')).toBeFocused()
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

// Where the message or the field itself was in the way.

const places = async (page: Page) => {
  await page.goto('/screens/incomplete-places')
}
/** Takes the first part of a filled date away. */
async function breakDay(page: Page, label: string) {
  const day = page.getByLabel(label, { exact: true })
  await day.focus()
  await page.keyboard.press('Backspace')
  expect(await day.evaluate((el: HTMLInputElement) => el.validity.badInput)).toBe(true)
  return day
}

for (const [label, button] of [
  ['Alone day', 'Count'],
  ['Away day', 'Send away'],
] as const) {
  test(`the message of ${label} does not take a click on "${button}" away`, async ({ page }) => {
    await places(page)
    await breakDay(page, label)
    await page.getByRole('button', { name: button }).click()
    await expect(page.getByLabel('Clicks')).toHaveText('1')
  })
}

// Where a button can send, also one outside the form, the message waits for the send.
for (const [label, button, said] of [
  ['Alone day', 'Count', 'Complete the date, or clear it'],
  ['Away day', 'Send away', ''],
] as const) {
  test(`"${button}" does not move while it is held, also when the press ends elsewhere`, async ({ page }) => {
    await places(page)
    const day = await breakDay(page, label)
    const count = page.getByRole('button', { name: button })
    const before = (await count.boundingBox())!
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
    await page.mouse.down()
    // Longer than the turn the message waits for.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    expect(await count.boundingBox()).toEqual(before)
    await page.mouse.move(400, 10)
    expect(await count.boundingBox()).toEqual(before)
    await page.mouse.up()
    await expect(day).toHaveAccessibleDescription(said)
    await expect(page.getByLabel('Clicks')).toHaveText('0')
  })
}

test.describe('with a finger', () => {
  test.use({ hasTouch: true })

  test('the message does not take a tap away', async ({ page }) => {
    await places(page)
    const day = await breakDay(page, 'Alone day')
    await page.getByRole('button', { name: 'Count' }).tap()
    await expect(page.getByLabel('Clicks')).toHaveText('1')
    // A tap moves the focus to a button only in some engines; without that there is nothing to say yet.
    await day.blur()
    await expect(day).toHaveAccessibleDescription('Complete the date, or clear it')
  })
})

test('the focus goes to the unfinished day of a field with two, also at the second send', async ({ page }) => {
  await places(page)
  const to = await breakDay(page, 'To')
  const send = page.getByRole('button', { name: 'Check period' })
  for (let i = 0; i < 2; i++) {
    await send.click()
    await expect(to).toBeFocused()
    await expect(to).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByRole('form', { name: 'Range' }).locator('input').first()).not.toHaveAttribute('aria-invalid')
  }
})

test('an input in a dialog inside a field says it in the dialog', async ({ page }) => {
  await places(page)
  await page.getByRole('button', { name: 'Pick' }).click()
  const picked = await breakDay(page, 'Picked')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Complete the date, or clear it')
  await expect(picked).toHaveAccessibleDescription('Complete the date, or clear it')
})

test('a field that goes away before the send keeps the stored value', async ({ page }) => {
  await places(page)
  await breakDay(page, 'Tabbed day')
  await page.getByRole('tab', { name: 'What' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByLabel('Sent')).toHaveText('{"name":"Review","day":"2030-01-15"}')
})
