import type { JSHandle, Locator, Page } from '@playwright/test'
import { expect, test } from './helpers'

// Under reduced motion every element gets a transition of 1 ms, but body gets none:
// a transition of 1 ms there ends a frame late and moves centred content. Zero
// on every element would stop transitionend from firing, which libraries such as
// the floating query devtools wait for.
test('with reduced motion, elements keep a transition of 1 ms and body has none', async ({ page }) => {
  await page.goto('/screens/frame')
  const seen = await page.evaluate(() => {
    const probe = document.createElement('div')
    document.body.append(probe)
    const result = {
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      element: parseFloat(getComputedStyle(probe).transitionDuration),
      body: parseFloat(getComputedStyle(document.body).transitionDuration),
    }
    probe.remove()
    return result
  })
  expect(seen.reduced, 'reduced motion is on').toBe(true)
  expect(seen.element, 'an element other than body').toBeGreaterThan(0)
  expect(seen.body, 'body').toBe(0)
})

// What such a transition changes is not in effect when code reads it right after.
// The config asks for reduced motion in every test; these depend on it.

test('the arrow keys of a virtual table keep the focused row in view', async ({ page }) => {
  await page.goto('/screens/frame?show=rows')
  const box = page.getByRole('region', { name: 'Rows, scrollable' })
  await box.getByRole('checkbox', { name: 'Select row-1', exact: true }).focus()
  /** The row with the focus, and how far it is out of the box. */
  const focused = () =>
    box.evaluate((el) => {
      const row = document.activeElement!.closest('tr')!
      const [a, b] = [row.getBoundingClientRect(), el.getBoundingClientRect()]
      return { index: Number(row.dataset.index), out: Math.round(Math.max(0, b.top - a.top, a.bottom - b.bottom)) }
    })
  for (let i = 1; i <= 60; i++) {
    await page.keyboard.press('ArrowDown')
    await expect.poll(focused, `after ${i} steps down`).toEqual({ index: i, out: 0 })
  }
  for (let i = 59; i >= 30; i--) {
    await page.keyboard.press('ArrowUp')
    await expect.poll(focused, `back at row ${i}`).toEqual({ index: i, out: 0 })
  }
})

test('the completions of an expression editor move without a transition', async ({ page }) => {
  await page.goto('/components/expression-editor')
  const editor = page.locator('.cm-editor')
  const runs = await editor.evaluateHandle((el) => {
    const seen: string[] = []
    el.addEventListener('transitionrun', (e) => seen.push((e as TransitionEvent).propertyName))
    return seen
  })
  await editor.locator('.cm-content').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('event')
  const options = editor.getByRole('option')
  await expect(options.first()).toBeVisible()
  // The list takes no keys in its first moment, and these tests stand the clock still.
  await page.clock.setFixedTime('2026-01-06T09:30:01Z')
  await page.keyboard.press('ArrowDown')
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true')
  // A transition of 1 ms is told about with the next frames.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  expect(await runs.jsonValue()).toEqual([])
})

test('a terminal fits its font again when the number of columns changes', async ({ page }) => {
  await page.goto('/components/terminal-live')
  const canvas = page.getByRole('region', { name: 'Shell in web-1: screen' }).locator('canvas')
  await expect(page.getByRole('status').filter({ hasText: 'Live' })).toBeVisible()
  const width = async () => (await canvas.boundingBox())!.width
  const column = (await width()) / 80
  await canvas.click()
  await page.keyboard.type('stty cols 140')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await width()) > column * 80, 'the terminal is wider').toBe(true)
  await expect.poll(async () => (await width()) / 140, 'the width of a column').toBeLessThan(column)
  // It stays so: the canvas could go back and forth between two widths, one of them too wide.
  const widths = await canvas.evaluate(async (el: HTMLCanvasElement) => {
    const seen = new Set<string>()
    for (let i = 0; i < 30; i++) {
      await new Promise((done) => requestAnimationFrame(done))
      if (i >= 10) seen.add(el.style.width)
    }
    return [...seen]
  })
  expect(widths, 'the widths over 20 frames').toHaveLength(1)
})

/** The transitions of `top` and `height` that start in the element or in what is in it, from now on. A move that is animated is not in place when it is read. */
const listenForMoves = (locator: Locator) =>
  locator.evaluateHandle((el) => {
    const moves: string[] = []
    el.addEventListener('transitionrun', (e) => {
      const name = (e as TransitionEvent).propertyName
      if (name === 'top' || name === 'height') moves.push(name)
    })
    return moves
  })

/** Where the named items in `root` are: right after every change of their order, and in every animation frame, until it is stopped. */
const recordItems = (page: Page, root: string, item: string) =>
  page.evaluate(
    ([root, item]) => {
      const list = document.querySelector(root!)!
      const seen: string[] = []
      let on = true
      const read = () => seen.push([...list.querySelectorAll(item!)].map((el) => `${el.textContent!.replace('Asked first', '').trim()} ${Math.round(el.getBoundingClientRect().top)}`).sort().join(', '))
      // Read as soon as a new order or position is in the page, as code that measures would.
      const changes = new MutationObserver(read)
      changes.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] })
      const frame = () => {
        read()
        if (on) requestAnimationFrame(frame)
      }
      frame()
      Object.assign(window, {
        stopRecording: () => {
          on = false
          changes.disconnect()
          return seen
        },
      })
    },
    [root, item],
  )

/** Looks a few frames more, and expects every item to have been in one place all along. */
const expectNothingMoved = async (page: Page) => {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  const seen = await page.evaluate(() => (window as unknown as { stopRecording(): string[] }).stopRecording())
  expect(seen.length, 'times looked').toBeGreaterThan(2)
  expect(seen.filter((s) => s !== seen[0]), 'times at which an item was elsewhere').toEqual([])
}

test('dropping an item of a sortable list moves nothing', async ({ page }) => {
  await page.goto('/components/sortable-list')
  const list = page.getByRole('list', { name: 'Order of sources' })
  await list.getByRole('button', { name: 'Move Met Office' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByText('Met Office is at position 1 of 4.')).toBeAttached()
  // The keyboard sensor listens a moment after the drag has started.
  await page.waitForTimeout(150)
  await page.keyboard.press('ArrowDown')
  await expect(page.getByText('Met Office is at position 2 of 4.')).toBeAttached()
  const top = async (name: string) => (await list.getByRole('listitem').filter({ hasText: name }).boundingBox())!.y
  await expect.poll(async () => (await top('Open-Meteo')) < (await top('Met Office'))).toBe(true)
  await recordItems(page, '[aria-label="Order of sources"]', 'li')
  await page.keyboard.press('Space')
  await expect(list.getByRole('listitem').first()).toContainText('Open-Meteo')
  await expectNothingMoved(page)
})

test('dropping a card elsewhere in its column of a board moves nothing', async ({ page }) => {
  await page.goto('/components/board')
  const column = page.getByRole('region', { name: 'At sea' })
  await column.getByRole('button', { name: 'Move Aurora', exact: true }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByText('Aurora is over At sea.')).toBeAttached()
  // The keyboard sensor listens a moment after the drag has started.
  await page.waitForTimeout(150)
  await page.keyboard.press('ArrowDown')
  const top = async (name: string) => (await column.locator('p').filter({ hasText: name }).boundingBox())!.y
  await expect.poll(async () => (await top('Borealis')) < (await top('Aurora'))).toBe(true)
  await recordItems(page, 'section[aria-label="At sea"]', 'p')
  await page.keyboard.press('Space')
  await expect(column.locator('p').first()).toHaveText('Borealis')
  await expectNothingMoved(page)
})

test('dropping a card by mouse into another column moves nothing, and it lands before the card it is dropped on', async ({ page }) => {
  await page.goto('/components/board')
  const port = page.getByRole('region', { name: 'In port' })
  const top = async (name: string) => (await port.locator('p').filter({ hasText: name }).boundingBox())?.y ?? Infinity
  const [a, draco] = [(await page.getByText('Aurora', { exact: true }).first().boundingBox())!, (await port.locator('p').filter({ hasText: 'Draco' }).boundingBox())!]
  await page.mouse.move(a.x + 5, a.y + 5)
  await page.mouse.down()
  await page.mouse.move(a.x + 40, a.y + 10, { steps: 4 })
  await page.mouse.move(draco.x + 20, draco.y + 2, { steps: 10 })
  await expect.poll(async () => (await top('Aurora')) < (await top('Draco')), 'Aurora is before Draco').toBe(true)
  // The cards that slid aside on the way have settled; what is animated from here on is the drop.
  await page.waitForTimeout(150)
  const animated = await page.getByRole('region', { name: 'Ships' }).evaluateHandle((el) => {
    const runs: string[] = []
    el.addEventListener('transitionrun', (e) => {
      if ((e as TransitionEvent).propertyName === 'transform') runs.push('transform')
    })
    return runs
  })
  await recordItems(page, '[aria-label="Ships"]', 'p')
  await page.mouse.up()
  await expect(port.locator('p').first()).toHaveText('Aurora')
  await expect(page.getByText('Aurora: port')).toBeVisible()
  await expectNothingMoved(page)
  expect(await animated.jsonValue(), 'cards animated into place by the drop').toEqual([])
})

/** What `sample` says of each painted frame, from before `act` until `done` holds. Equal frames in a row are one entry. */
async function painted(page: Page, sample: JSHandle<() => string>, act: () => Promise<unknown>, done: () => Promise<unknown>) {
  const frames = () => page.evaluate(() => new Promise<void>((next) => requestAnimationFrame(() => requestAnimationFrame(() => next()))))
  const recording = await page.evaluateHandle((read) => {
    const seen: string[] = []
    // A resize observer is told after layout, so it sees what is about to be painted.
    const probe = document.createElement('div')
    probe.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:1px;transition:none;pointer-events:none'
    document.body.append(probe)
    const observer = new ResizeObserver(() => {
      const now = read()
      if (now !== seen.at(-1)) seen.push(now)
    })
    observer.observe(probe)
    let width = 1
    let frame = requestAnimationFrame(function next() {
      probe.style.width = `${(width = 3 - width)}px`
      frame = requestAnimationFrame(next)
    })
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      probe.remove()
      return seen
    }
  }, sample)
  await frames()
  await act()
  await done()
  await frames()
  return recording.evaluate((stop) => stop())
}

test('a log that follows stays at its end and is painted without gaps between its lines', async ({ page }) => {
  await page.goto('/screens/frame?show=log')
  const log = page.getByRole('log', { name: 'Long output' })
  const moves = await listenForMoves(log)
  /** The last line, how far it ends from the end of the box, and the largest gap or overlap between lines. */
  const sample = await log.evaluateHandle((el) => () => {
    const rows = [...el.querySelectorAll<HTMLElement>('[data-index]')].sort((a, b) => Number(a.dataset.index) - Number(b.dataset.index))
    const boxes = rows.map((row) => row.getBoundingClientRect())
    const gap = Math.max(0, ...boxes.slice(1).map((b, i) => Math.abs(Math.round(b.top - boxes[i]!.bottom))))
    return `line ${Number(rows.at(-1)!.dataset.index) + 1}, ${Math.round(el.getBoundingClientRect().bottom - boxes.at(-1)!.bottom)} px from the end, gap ${gap}`
  })
  const now = () => sample.evaluate((read) => read())
  // The padding below the lines.
  const atEnd = (n: number) => () => expect.poll(now).toBe(`line ${n}, 4 px from the end, gap 0`)
  await atEnd(300)()

  // More than once: a browser does not fall short every time.
  for (let n = 301; n <= 306; n++) {
    await page.getByRole('button', { name: 'Add one line' }).click()
    await atEnd(n)()
  }

  const wrap = page.getByRole('button', { name: 'Wrap long lines' })
  const steps = [
    ['Add 40 lines', () => page.getByRole('button', { name: 'Add 40 lines' }).click(), atEnd(346)],
    ['no wrap', () => wrap.click(), atEnd(346)],
    // WebKit can end up to one estimate short here, with any motion: only the lines are looked at.
    ['wrap', () => wrap.click(), () => expect.poll(now).toMatch(/gap 0$/)],
  ] as const
  // Wrapping is turned off and on twice: not every bad frame gets painted.
  for (const [name, act, done] of [...steps, ...steps.slice(1)]) {
    const seen = await painted(page, sample, act, done)
    expect(seen.filter((s) => !s.endsWith('gap 0')), `${name}: frames with a gap or an overlap`).toEqual([])
  }
  expect(await moves.jsonValue(), 'transitions of top or height').toEqual([])
})

test('the text and the line numbers of a code editor move together when it scrolls', async ({ page }) => {
  await page.goto('/screens/frame?show=code')
  const editor = page.locator('.cm-editor')
  await expect(editor.getByText('key1: value', { exact: true })).toBeVisible()
  const moves = await listenForMoves(editor)
  /** How many of the lines in view have no number beside them, and of the numbers in view no line. */
  const sample = await editor.evaluateHandle((el) => () => {
    const box = el.getBoundingClientRect()
    const inView = (r: DOMRect) => r.top >= box.top && r.bottom <= box.bottom
    const numbers = [...el.querySelectorAll('.cm-lineNumbers .cm-gutterElement')].filter((n) => getComputedStyle(n).visibility !== 'hidden').map((n) => n.getBoundingClientRect())
    const lines = [...el.querySelectorAll('.cm-line')].map((l) => l.getBoundingClientRect())
    const alone = (a: DOMRect[], b: DOMRect[]) => a.filter((r) => inView(r) && !b.some((o) => Math.abs(o.top - r.top) < 2)).length
    return `${alone(lines, numbers)} lines without their number, ${alone(numbers, lines)} numbers without their line`
  })
  for (const [to, line] of [[900, 'key50: value'], [1e6, 'key200: value'], [0, 'key1: value']] as const) {
    const seen = await painted(
      page,
      sample,
      () => editor.locator('.cm-scroller').evaluate((el, top) => void (el.scrollTop = top), to),
      () => expect(editor.getByText(line, { exact: true })).toBeInViewport(),
    )
    expect(seen.filter((s) => s !== '0 lines without their number, 0 numbers without their line'), `scrolled to ${to}`).toEqual([])
  }
  expect(await moves.jsonValue(), 'transitions of top or height').toEqual([])
})
