import { readdirSync, readFileSync } from 'node:fs'
import type { Locator, Page } from '@playwright/test'
import { controlsInside, expect, noViolations, setMode, test } from './helpers'

// The stories, found by their ids, so a new one is covered without a change here.
const ids = readdirSync('playground/src/stories').flatMap((f) => [...readFileSync(`playground/src/stories/${f}`, 'utf8').matchAll(/story\(\{\s*id: '([\w-]+)'/g)].map((m) => m[1]!))

/** The columns menu gives the focus back a moment after it closes, and would take it from what is pressed next. */
async function closeColumns(page: Page) {
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('stage').getByRole('button', { name: 'Columns' })).toBeFocused()
}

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

for (const mode of ['dark', 'light'] as const)
  test(`a table whose reload failed keeps its rows in ${mode}`, async ({ page }) => {
    await setMode(page, mode)
    await page.goto('/components/table')
    const stage = page.getByTestId('stage')
    await page.getByRole('switch', { name: 'failed' }).click()
    await expect(stage.getByRole('alert')).toContainText('These rows may be out of date.')
    await expect(stage.getByRole('rowheader').first()).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await noViolations(page)
    await expect(stage).toHaveScreenshot(`table-stale-${mode}.png`)
    // As tall as the table, so that the bars of the phone's shell do not lie over the picture.
    await page.setViewportSize({ width: 390, height: 1400 })
    await controlsInside(page)
    await noViolations(page)
    await expect(stage).toHaveScreenshot(`table-stale-phone-${mode}.png`)
  })

test.describe('on a narrow phone', () => {
  test.use({ viewport: { width: 360, height: 1000 }, hasTouch: true, isMobile: true })

  test('four filters are all in reach', async ({ page }) => {
    await page.goto('/components/table-filters')
    const stage = page.getByTestId('stage')
    await page.evaluate(() => document.fonts.ready)
    await stage.getByRole('combobox', { name: 'Status', exact: true }).selectOption('done')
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

test('a column that is switched on after a resize has a width', async ({ page }) => {
  await page.goto('/components/table-filters')
  const stage = page.getByTestId('stage')
  // By id: the name of a header cell includes its resize handle.
  const width = async (name: string) => (await stage.locator(`thead th[data-column="${name === 'Run' ? 'id' : name.toLowerCase()}"]`).boundingBox())?.width ?? 0
  const toggle = async (name: string) => {
    await stage.getByRole('button', { name: 'Columns' }).click()
    await page.getByRole('dialog', { name: 'Columns' }).getByRole('checkbox', { name, exact: true }).click()
    await closeColumns(page)
  }
  await toggle('Agent')
  await stage.getByRole('separator', { name: 'Width of Run' }).press('Shift+ArrowRight')
  const run = await width('Run')
  // One that starts hidden, and one that was hidden while the widths were set.
  await toggle('Started')
  await toggle('Agent')
  for (const name of ['Started', 'Agent']) expect(await width(name)).toBeGreaterThanOrEqual(150)
  expect(await width('Run')).toBeCloseTo(run, 0)

  await stage.getByRole('button', { name: 'Columns' }).click()
  await page.getByRole('button', { name: 'Pin Started' }).click()
  await closeColumns(page)
  await page.setViewportSize({ width: 600, height: 860 })
  for (const name of ['Started', 'Agent']) expect(await width(name)).toBeGreaterThanOrEqual(150)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(600)
})

for (const screen of [900, 360])
  test(`a column is resized step by step beside columns that ${screen} px leaves out`, async ({ page }) => {
    await page.setViewportSize({ width: screen, height: 1000 })
    await page.goto('/components/table-filters')
    const stage = page.getByTestId('stage')
    await stage.getByRole('button', { name: 'Columns' }).click()
    for (const name of ['Hour', 'Thousands', 'Day', 'Month']) await page.getByRole('dialog', { name: 'Columns' }).getByRole('checkbox', { name, exact: true }).click()
    await closeColumns(page)
    // Not the first column: on a phone that one starts below the narrowest width a handle gives.
    const column = stage.locator('thead th[data-column="agent"]')
    const width = () => column.evaluate((el: HTMLElement) => el.offsetWidth)
    const handle = stage.getByRole('separator', { name: 'Width of Agent' })
    const start = await width()
    const press = async (key: string, expected: number) => {
      await handle.press(key)
      await expect.poll(width).toBe(expected)
    }
    await press('ArrowRight', start + 10)
    await press('ArrowRight', start + 20)
    await press('ArrowRight', start + 30)
    await press('ArrowLeft', start + 20)
    await press('ArrowLeft', start + 10)
    await press('ArrowLeft', start)

    const drag = async (by: number) => {
      const box = (await handle.boundingBox())!
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + by, y, { steps: 4 })
      await page.mouse.up()
    }
    await drag(20)
    await expect.poll(width).toBe(start + 20)
    await drag(-10)
    await expect.poll(width).toBe(start + 10)

    await page.reload()
    await expect.poll(width).toBe(start + 10)
    await page.setViewportSize({ width: 1280, height: 1000 })
    await expect(stage.locator('thead th[data-column="month"]')).toBeVisible()
    await expect.poll(width).toBe(start + 10)
  })

for (const screen of [360, 900, 1280])
  test(`a column narrows by exactly each step in a table that just fits, at ${screen} px`, async ({ page }) => {
    await page.setViewportSize({ width: screen, height: 1000 })
    await page.goto('/components/table-filters')
    const stage = page.getByTestId('stage')
    const column = (id: string) => stage.locator(`thead th[data-column="${id}"]`)
    const width = (id: string) => column(id).evaluate((el: HTMLElement) => el.offsetWidth)
    const widths = () => Promise.all(['id', 'agent', 'status', 'tokens'].map(width))
    await expect(column('agent')).toBeVisible()
    const untouched = await widths()
    const handle = stage.getByRole('separator', { name: 'Width of Agent' })
    const start = untouched[1]!
    for (let i = 1; i <= 12; i++) {
      await handle.press('ArrowLeft')
      // 60 px is the least a column without a `minWidth` can be.
      await expect.poll(() => width('agent')).toBe(Math.max(60, start - 10 * i))
    }

    // The room it left stays free: it is not spread over the columns again.
    const narrowed = await widths()
    await page.reload()
    await expect.poll(widths).toEqual(narrowed)

    await stage.getByRole('button', { name: 'Columns' }).click()
    await page.getByRole('button', { name: 'Reset columns' }).click()
    await closeColumns(page)
    await expect.poll(widths).toEqual(untouched)

    // Dragging: the edge stays under the pointer, also of the last column. Not on
    // a phone: there the table is scrolled to its end, and the browser scrolls
    // back as it gets narrower.
    const dragged = [['agent', 'Agent'], ...(screen > 360 ? [['tokens', 'Tokens']] : [])] as [string, string][]
    for (const [id, name] of dragged) {
      const edge = () => column(id).evaluate((el) => el.getBoundingClientRect().right)
      const separator = stage.getByRole('separator', { name: `Width of ${name}` })
      await separator.focus()
      const [from, at] = [await width(id), await edge()]
      const box = (await separator.boundingBox())!
      // Left of the middle: half of the last column's handle is outside the table.
      const [x, y] = [box.x + 2, box.y + box.height / 2]
      await page.mouse.move(x, y)
      await page.mouse.down()
      for (const by of [-5, -15, -20, -10]) {
        await page.mouse.move(x + by, y)
        await expect.poll(() => width(id)).toBe(Math.max(60, from + by))
        expect(Math.abs((await edge()) - at - (Math.max(60, from + by) - from))).toBeLessThanOrEqual(1)
      }
      await page.mouse.up()
    }
  })

test('a column narrows by exactly a step after its saved widths were spread over a wider screen', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 1000 })
  await page.goto('/components/table-filters')
  const column = page.getByTestId('stage').locator('thead th[data-column="agent"]')
  const width = () => column.evaluate((el: HTMLElement) => el.offsetWidth)
  const handle = page.getByTestId('stage').getByRole('separator', { name: 'Width of Agent' })
  const start = await width()
  await handle.press('ArrowRight')
  await expect.poll(width).toBe(start + 10)
  await page.setViewportSize({ width: 1600, height: 1000 })
  await expect.poll(width).toBeGreaterThan(start + 50)
  const spread = await width()
  await handle.press('ArrowLeft')
  await expect.poll(width).toBe(spread - 10)
  await handle.press('ArrowLeft')
  await expect.poll(width).toBe(spread - 20)
})

/** The columns of the `table-filters` story that have a width of their own to keep. */
function filtersTable(page: Page) {
  const stage = page.getByTestId('stage')
  const column = (id: string) => stage.locator(`thead th[data-column="${id}"]`)
  const width = (id: string) => column(id).evaluate((el: HTMLElement) => el.offsetWidth)
  const spare = () => stage.locator('thead [data-spare]').evaluateAll(([el]) => (el as HTMLElement | undefined)?.offsetWidth ?? 0)
  return {
    stage,
    width,
    spare,
    widths: () => Promise.all(['id', 'agent', 'status', 'tokens'].map(width)),
    press: async (name: string, key: string, times: number) => {
      const handle = stage.getByRole('separator', { name: `Width of ${name}` })
      for (let i = 0; i < times; i++) await handle.press(key)
    },
    open: async (screen: number) => {
      await page.setViewportSize({ width: screen, height: 1000 })
      await page.goto('/components/table-filters')
      await expect(column('agent')).toBeVisible()
    },
  }
}

test('a narrowed column does not keep a table from using a wider screen, or the room of a hidden column', async ({ page }) => {
  const table = filtersTable(page)
  await table.open(900)
  await table.press('Agent', 'ArrowLeft', 4)
  await expect.poll(table.spare).toBe(40)
  const narrowed = await table.widths()

  await page.setViewportSize({ width: 1600, height: 1000 })
  await expect.poll(() => table.width('id')).toBeGreaterThan(narrowed[0]! + 50)
  await expect.poll(() => table.width('agent')).toBeGreaterThan(narrowed[1]! + 50)
  // The empty room grows by the same factor as the columns, and no more.
  expect(await table.spare()).toBeLessThan(100)

  await page.setViewportSize({ width: 900, height: 1000 })
  await expect.poll(table.widths).toEqual(narrowed)
  await expect.poll(table.spare).toBe(40)

  await table.stage.getByRole('button', { name: 'Columns' }).click()
  await page.getByRole('checkbox', { name: 'Status' }).click()
  await closeColumns(page)
  await expect.poll(() => table.width('id')).toBeGreaterThan(narrowed[0]! + 20)
  await expect.poll(() => table.width('agent')).toBeGreaterThan(narrowed[1]! + 15)
})

test('a layout narrowed on a phone fills a wide screen', async ({ page }) => {
  const table = filtersTable(page)
  await table.open(360)
  await table.press('Agent', 'ArrowLeft', 4)
  await table.press('Run', 'ArrowLeft', 4)
  const narrowed = await table.widths()
  await page.setViewportSize({ width: 1280, height: 1000 })
  await expect.poll(() => table.width('id')).toBeGreaterThan(narrowed[0]! * 2)
  await expect.poll(table.spare).toBeLessThan(400)
  await page.setViewportSize({ width: 360, height: 1000 })
  await expect.poll(table.widths).toEqual(narrowed)
})

test('a column widened back leaves no empty room, and a step at the minimum keeps it', async ({ page }) => {
  const table = filtersTable(page)
  await table.open(1280)
  const start = await table.width('agent')
  await table.press('Agent', 'ArrowLeft', 1)
  await expect.poll(table.spare).toBe(10)
  await table.press('Agent', 'ArrowRight', 1)
  await expect.poll(() => table.width('agent')).toBe(start)
  await expect(table.stage.locator('thead [data-spare]')).toHaveCount(0)
  await page.setViewportSize({ width: 1800, height: 1000 })
  await expect.poll(() => table.width('agent')).toBeGreaterThan(start + 50)

  await page.setViewportSize({ width: 1280, height: 1000 })
  await table.press('Agent', 'Shift+ArrowLeft', 4)
  await expect.poll(() => table.width('agent')).toBe(60)
  const room = await table.spare()
  await table.press('Agent', 'ArrowLeft', 2)
  await expect.poll(table.spare).toBe(room)
  expect(await table.width('agent')).toBe(60)
})

for (const mode of ['light', 'dark'] as const)
  test(`pinned cells of a selected row have its colour, in ${mode}`, async ({ page }) => {
    await setMode(page, mode)
    await page.goto('/components/table')
    const stage = page.getByTestId('stage')
    await stage.getByRole('button', { name: 'Columns' }).click()
    await page.getByRole('button', { name: 'Pin Agent' }).click()
    await closeColumns(page)
    const row = stage.locator('tbody tr').first()
    // A corner of a cell, where there is only the background.
    const colour = async (cell: Locator) => {
      const box = (await cell.boundingBox())!
      return (await page.screenshot({ clip: { x: box.x + 3, y: box.y + 3, width: 1, height: 1 } })).toString('base64')
    }
    const pinned = row.locator('[data-column="agent"]')
    const other = row.locator('[data-column="status"]')
    const unselected = await colour(pinned)
    await row.getByRole('checkbox').click()
    for (const hover of [false, true]) {
      if (hover) await row.hover()
      else await page.mouse.move(0, 0)
      await expect.poll(async () => (await colour(pinned)) === (await colour(other))).toBe(true)
      expect(await colour(pinned)).not.toBe(unselected)
      // What scrolls below a pinned cell does not show through.
      expect(await pinned.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toMatch(/rgba|\/|transparent/)
    }
  })

test('steps that follow each other within one frame all count, with reduced motion', async ({ page }) => {
  const table = filtersTable(page)
  await table.open(900)
  const start = await table.width('agent')
  // No frame is drawn between these, as with a held key on a busy machine.
  await table.stage.getByRole('separator', { name: 'Width of Agent' }).evaluate(async (el) => {
    for (let i = 0; i < 4; i++) {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
      await Promise.resolve()
    }
  })
  await expect.poll(() => table.width('agent')).toBe(start - 40)
})

test('the tooltip of a chart stays on a narrow phone with a long zone name', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 1000 })
  await page.goto('/components/time-zone')
  await page.getByLabel('timeZone').selectOption('America/Argentina/Buenos_Aires')
  await page.getByRole('switch', { name: 'chart' }).click()
  const plot = page.getByTestId('stage').getByRole('slider', { name: 'Passengers' })
  const tip = plot.locator('[data-part="tooltip"]')
  await plot.focus()
  for (const key of ['Home', 'ArrowRight', 'ArrowRight', 'ArrowRight']) {
    await plot.press(key)
    await expect(tip).toContainText('(America/Argentina/Buenos_Aires)')
    const box = (await tip.boundingBox())!
    expect(box.x, key).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width, key).toBeLessThanOrEqual(360)
  }
})

test('columns that are switched on after a resize each get their own width', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 1000 })
  await page.goto('/components/table-filters')
  const stage = page.getByTestId('stage')
  await stage.getByRole('separator', { name: 'Width of Run' }).press('ArrowRight')
  await stage.getByRole('button', { name: 'Columns' }).click()
  for (const name of ['Started', 'Note']) await page.getByRole('dialog', { name: 'Columns' }).getByRole('checkbox', { name, exact: true }).click()
  for (const [id, expected] of [['started', 160], ['note', 240]] as const) await expect.poll(() => stage.locator(`thead th[data-column="${id}"]`).evaluate((el: HTMLElement) => el.offsetWidth)).toBe(expected)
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
