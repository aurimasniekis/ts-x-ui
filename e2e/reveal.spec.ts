import type { Locator, Page } from '@playwright/test'
import { expect, test } from './helpers'

// The field that takes the focus is seen with its message, not only itself.

const phone = { width: 390, height: 700 }
const sizes = { desktop: { width: 1280, height: 700 }, phone }

async function open(page: Page, button?: string) {
  await page.goto('/screens/reveal')
  if (button) await page.getByRole('button', { name: button, exact: true }).click()
}

/** Scrolls the field to where its bottom edge is the bottom of what is seen, with the message below that. */
const toTheEdge = (field: Locator) => field.evaluate((el) => el.scrollIntoView({ block: 'end' }))

/** Whether the element is on top of everything along its height: not cut off and not covered. */
const seen = (target: Locator) =>
  target.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return [r.top + 1, r.bottom - 1].every((y) => {
      const hit = document.elementFromPoint(r.left + r.width / 2, y)
      return !!hit && (el === hit || el.contains(hit))
    })
  })

const place = (target: Locator) => target.evaluate((el) => Math.round(el.getBoundingClientRect().top))

async function shows(field: Locator, ...others: Locator[]) {
  await expect(field).toBeFocused()
  for (const target of [field, ...others]) await expect.poll(() => seen(target)).toBe(true)
}

const message = 'Complete the number, or clear it'

/** A minus sign alone is a number with a part missing. */
async function halfType(field: Locator) {
  await field.fill('')
  await field.press('-')
}

for (const [size, viewport] of Object.entries(sizes))
  for (const [button, send, label] of [
    ['Form', 'Save', 'Seats'],
    ['Own', 'Check', 'Count'],
    ['Drawer', 'Save', 'Seats'],
  ] as const)
    test(`the message of a held field is seen: ${button}, ${size}`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await open(page, button)
      const dialog = page.getByRole('dialog')
      const field = dialog.getByLabel(label)
      await halfType(field)
      await toTheEdge(field)
      // As Enter or a footer's button does it, without scrolling to a button first.
      await dialog.getByRole('button', { name: send }).evaluate((b: HTMLElement) => b.click())
      await shows(field, dialog.getByText(label, { exact: true }), dialog.getByText(message))
    })

test('nothing moves when the field and its message are in view', async ({ page }) => {
  await open(page, 'Form')
  const field = page.getByRole('dialog').getByLabel('Seats')
  await halfType(field)
  await field.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const before = await place(field)
  await field.press('Enter')
  await shows(field, page.getByText(message))
  // The message has had its time to arrive.
  await page.waitForTimeout(100)
  expect(await place(field)).toBe(before)
})

for (const [size, viewport] of Object.entries(sizes))
  test(`the save bar does not hide the message, ${size}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await open(page)
    const field = page.getByLabel('Last name')
    await field.fill('')
    await toTheEdge(field)
    const bar = page.getByRole('group', { name: 'Unsaved changes' })
    await bar.getByRole('button', { name: 'Save' }).click()
    await shows(field, page.getByText('Last name', { exact: true }), page.getByText('Enter a name.'))
  })

test('a bar fixed to the window does not hide the message', async ({ page }) => {
  await page.setViewportSize(phone)
  await open(page)
  // As the tab bar of the shell says it.
  await page.evaluate(() => {
    const bar = document.createElement('div')
    bar.dataset.covers = 'bottom'
    bar.style.cssText = 'position:fixed;inset:auto 0 0;height:120px;background:gray'
    document.body.append(bar)
  })
  const field = page.getByLabel('Last name')
  await field.fill('')
  await toTheEdge(field)
  await field.press('Enter')
  await shows(field, page.getByText('Enter a name.'))
})

/** A field of the application, whose message is linked without Field and comes a moment later. */
async function late(page: Page, height: number) {
  await open(page, 'Own')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Count').evaluate((el: HTMLInputElement, height) => {
    el.dataset.incomplete = 'x'
    el.addEventListener(
      'tsxui:incomplete',
      (e) => {
        // In place of the library's message.
        e.stopImmediatePropagation()
        e.preventDefault()
        setTimeout(() => {
          const note = document.createElement('p')
          note.id = 'late-note'
          note.style.height = `${height}px`
          note.textContent = 'Late message'
          el.after(note)
          el.setAttribute('aria-describedby', note.id)
        }, 200)
      },
      { capture: true },
    )
    el.scrollIntoView({ block: 'end' })
  }, height)
  await dialog.getByRole('button', { name: 'Check' }).click()
  return dialog.getByLabel('Count')
}

test('a message that comes later is seen', async ({ page }) => {
  const field = await late(page, 40)
  await shows(field, page.locator('#late-note'))
})

test('a message taller than the room leaves the field in view', async ({ page }) => {
  const field = await late(page, 2000)
  await expect(page.locator('#late-note')).toBeAttached()
  await shows(field)
  // The field is at the top, so as much of the message as fits is below it.
  await expect.poll(() => field.evaluate((el) => el.getBoundingClientRect().top - el.closest('[role=dialog] .overflow-y-auto')!.getBoundingClientRect().top)).toBeLessThan(12)
})
