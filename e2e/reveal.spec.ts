import type { Locator, Page } from '@playwright/test'
import { expect, test } from './helpers'

// The field that takes the focus is seen with its message, not only itself.

const phone = { width: 390, height: 700 }
const sizes = { desktop: { width: 1280, height: 700 }, phone }

async function open(page: Page, button?: string) {
  await page.goto('/screens/reveal')
  if (!button) return
  await page.getByRole('button', { name: button, exact: true }).click()
  // A dialog or drawer rises as it opens: a place measured before that ends is not where it stays.
  if (button !== 'Page choice') await page.getByRole('dialog').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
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
    bar.dataset.tsxuiCovers = 'bottom'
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
async function late(page: Page, height: number, delay = 200) {
  await open(page, 'Own')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Count').evaluate((el: HTMLInputElement, { height, delay }) => {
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
        }, delay)
      },
      { capture: true },
    )
    el.scrollIntoView({ block: 'end' })
  }, { height, delay })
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

/** A field of the application with a message of its own, below it or between it and its label. */
async function described(page: Page, message: 'above' | 'below') {
  await open(page, 'Own')
  const field = page.getByRole('dialog').getByLabel('Count')
  await field.evaluate((el: HTMLInputElement, message) => {
    const note = document.createElement('p')
    note.id = 'note'
    note.textContent = 'Own message'
    const spacer = () => Object.assign(document.createElement('div'), { style: 'flex:none;height:900px' })
    // An introduction of the field, a line or two above its label.
    const intro = [...el.closest('.overflow-y-auto')!.querySelectorAll('p')].find((p) => p.textContent === 'Line 29')!
    intro.id = 'intro'
    if (message === 'below') el.after(note)
    else {
      // The label far above, and room to have scrolled past the field.
      el.before(spacer(), note)
      el.closest('.overflow-y-auto')!.append(spacer())
    }
    el.dataset.incomplete = 'x'
    el.addEventListener(
      'tsxui:incomplete',
      (e) => {
        e.stopImmediatePropagation()
        e.preventDefault()
        el.setAttribute('aria-describedby', message === 'below' ? 'intro note' : 'note')
      },
      { capture: true },
    )
  }, message)
  return field
}

const check = (page: Page) => page.getByRole('dialog').getByRole('button', { name: 'Check' }).evaluate((b: HTMLElement) => b.click())

test('a text that introduces the field does not move a field in view', async ({ page }) => {
  const field = await described(page, 'below')
  // The label at the top of what is seen, so the introduction is above that.
  await field.evaluate((el: HTMLInputElement) => {
    el.labels![0]!.scrollIntoView({ block: 'start' })
    el.closest('.overflow-y-auto')!.scrollTop -= 12
  })
  const before = await place(field)
  await check(page)
  await shows(field, page.locator('#note'))
  await stir(page)
  expect(await place(field)).toBe(before)
})

test('a message above its field is seen when the label is far above', async ({ page }) => {
  const field = await described(page, 'above')
  await field.evaluate((el) => (el.closest('.overflow-y-auto')!.scrollTop = el.closest('.overflow-y-auto')!.scrollHeight))
  await check(page)
  await shows(field, page.locator('#note'))
})

test('scroll-padding keeps room for a bar of the application', async ({ page }) => {
  await page.setViewportSize(phone)
  await open(page)
  await page.evaluate(() => {
    const bar = document.createElement('div')
    bar.style.cssText = 'position:fixed;inset:auto 0 0;height:120px;background:gray'
    document.body.append(bar)
    document.documentElement.style.scrollPaddingBottom = '120px'
  })
  const field = page.getByLabel('Last name')
  await field.fill('')
  await toTheEdge(field)
  await field.press('Enter')
  await shows(field, page.getByText('Enter a name.'))
})

/** Changes the page a few times within the second in which the focus is followed, as an application may. */
async function stir(page: Page) {
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => document.body.append(document.createElement('i')))
    await page.waitForTimeout(50)
  }
}

// What names or explains the field can be where scrolling the field's box does not move it.
for (const where of ['title', 'footer', 'stuck'] as const)
  test(`a field in view stays when its label or message cannot be scrolled to: ${where}`, async ({ page }) => {
    await open(page, 'Own')
    const dialog = page.getByRole('dialog')
    const field = dialog.getByLabel('Count')
    await field.evaluate((el: HTMLInputElement, where) => {
      const dialog = el.closest('[role=dialog]')!
      const other = where === 'title' ? dialog.querySelector('h2')! : document.createElement('p')
      other.id ||= 'elsewhere'
      if (where === 'footer') dialog.append(other)
      if (where === 'stuck') {
        other.style.cssText = 'position:sticky;top:0;height:40px'
        el.closest('.overflow-y-auto')!.prepend(other)
      }
      other.textContent ||= 'Elsewhere'
      el.dataset.incomplete = 'x'
      el.addEventListener(
        'tsxui:incomplete',
        (e) => {
          e.stopImmediatePropagation()
          e.preventDefault()
          el.setAttribute(where === 'footer' ? 'aria-describedby' : 'aria-labelledby', other.id)
        },
        { capture: true },
      )
      el.scrollIntoView({ block: 'center' })
    }, where)
    // Its name may be what it is now labelled by.
    const marked = dialog.locator('[data-incomplete=x]')
    const before = await place(marked)
    await dialog.getByRole('button', { name: 'Check' }).evaluate((b: HTMLElement) => b.click())
    await expect(marked).toBeFocused()
    await stir(page)
    expect(await place(marked)).toBe(before)
  })

test('a column that sticks after the field does not count as covering it', async ({ page }) => {
  await page.setViewportSize(phone)
  await open(page)
  // After the form, so only once that is there.
  await expect(page.getByLabel('Last name')).toBeVisible()
  await page.evaluate(() => {
    const side = document.createElement('div')
    side.style.cssText = 'position:sticky;top:0;height:600px'
    document.querySelector('main')!.append(side)
  })
  const field = page.getByLabel('Last name')
  await field.fill('')
  await field.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const before = await place(field)
  await field.press('Enter')
  await expect(page.getByText('Enter a name.')).toBeVisible()
  await stir(page)
  expect(await place(field)).toBe(before)
})

for (const [size, viewport] of Object.entries(sizes))
  for (const block of ['end', 'start'] as const)
    test(`a group of radio buttons is seen with its label and message: ${size}, from the ${block}`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await open(page, 'Choice')
      const dialog = page.getByRole('dialog')
      const chosen = dialog.getByRole('radio', { name: 'Large' })
      await chosen.click()
      const group = dialog.getByRole('radiogroup')
      await group.evaluate((el, block) => el.scrollIntoView({ block }), block)
      await dialog.getByRole('button', { name: 'Save' }).evaluate((b: HTMLElement) => b.click())
      await shows(chosen, dialog.getByText('Plan', { exact: true }), dialog.getByText('Choose a smaller plan.'))
    })

for (const [size, viewport] of Object.entries(sizes))
  for (const [where, button] of [
    ['page', 'Page choice'],
    ['dialog', 'Choice'],
  ] as const)
    test(`the chosen option of a group taller than the room is seen: ${where}, ${size}`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await open(page, button)
      const scope = where === 'dialog' ? page.getByRole('dialog') : page.locator('main')
      const chosen = scope.getByRole('radio', { name: 'Large' })
      await chosen.click()
      // The first option as tall as the window, so the last one is far below the top of the group.
      await scope.getByRole('radio', { name: 'Small' }).evaluate((el, height) => (el.closest('label')!.style.height = `${height}px`), viewport.height)
      await scope.getByRole('radiogroup').evaluate((el) => el.scrollIntoView({ block: 'start' }))
      // The save bar of the page lies outside of main.
      await page.getByRole('button', { name: 'Save' }).evaluate((b: HTMLElement) => b.click())
      await shows(chosen, page.getByText('Choose a smaller plan.'))
    })

test('text that comes without a key ends the waiting', async ({ page }) => {
  const field = await late(page, 40, 600)
  await expect(field).toBeFocused()
  // As dictation does it.
  await page.keyboard.insertText('1')
  await field.evaluate((el) => (el.closest('.overflow-y-auto')!.scrollTop -= 100))
  const before = await place(field)
  await expect(page.locator('#late-note')).toBeAttached()
  await page.waitForTimeout(100)
  expect(await place(field)).toBe(before)
})
