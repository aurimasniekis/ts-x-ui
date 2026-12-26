import { expect, test } from './helpers'

/** What is picked up is measured first; no person is faster than that. */
const MEASURED = 150

test('a recording plays, pauses and jumps', async ({ page }) => {
  await page.goto('/components/terminal-player')
  const position = page.getByRole('slider', { name: 'Position' })
  await expect(page.getByText('Exited 0')).toBeVisible()
  await page.getByRole('button', { name: /Tests/ }).click()
  await expect(position).toHaveAttribute('aria-valuetext', '0:19 of 0:22')
  await expect(page.getByText('Exited 0')).toBeHidden()
  await page.getByRole('radio', { name: '8×' }).click()
  await page.getByRole('button', { name: 'Replay from the start' }).click()
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(page.getByText('Exited 0')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
})

test('a live terminal takes what is typed, and Shift+Escape leaves it', async ({ page }) => {
  await page.goto('/components/terminal-live')
  const screen = page.getByRole('region', { name: 'Shell in web-1: screen' })
  await expect(page.getByRole('status').filter({ hasText: 'Live' })).toBeVisible()
  await screen.locator('canvas').click()
  await page.keyboard.type('ls')
  await page.keyboard.press('Enter')
  await expect(screen).toHaveScreenshot('terminal-typed.png')
  await page.keyboard.press('Shift+Escape')
  await expect(screen).toBeFocused()
})

test('terminals can be left and opened again', async ({ page }) => {
  await page.goto('/components/terminal-player')
  await expect(page.getByText('Exited 0')).toBeVisible()
  for (const name of ['Live terminal', 'Recorded terminal']) {
    await page.getByRole('link', { name }).first().click()
    await expect(page.locator('canvas')).toBeVisible()
  }
  await expect(page.getByText('Exited 0')).toBeVisible()
})

test('cards are moved with the mouse and the keyboard', async ({ page }) => {
  await page.goto('/components/board')
  const port = page.getByRole('region', { name: 'In port' })
  const card = page.getByText('Aurora', { exact: true }).first()
  const [a, b] = [(await card.boundingBox())!, (await port.boundingBox())!]
  await page.mouse.move(a.x + 5, a.y + 5)
  await page.mouse.down()
  await page.mouse.move(a.x + 40, a.y + 10, { steps: 4 })
  await page.mouse.move(b.x + 60, b.y + 80, { steps: 10 })
  await page.mouse.up()
  await expect(port.getByText('Aurora', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Aurora: port')).toBeVisible()

  const sea = page.getByRole('region', { name: 'At sea' })
  await sea.getByRole('button', { name: 'Move Borealis', exact: true }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByText('Borealis is over At sea.')).toBeAttached()
  await page.waitForTimeout(MEASURED)
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText('Borealis is over In port.')).toBeAttached()
  await page.keyboard.press('Space')
  await expect(page.getByText('Borealis: port')).toBeVisible()
})

test('a list is sorted with the keyboard', async ({ page }) => {
  await page.goto('/components/sortable-list')
  const list = page.getByRole('list', { name: 'Order of sources' })
  await list.getByRole('button', { name: 'Move Met Office' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByText('Met Office is at position 1 of 4.')).toBeAttached()
  await page.waitForTimeout(MEASURED)
  await page.keyboard.press('ArrowDown')
  await expect(page.getByText('Met Office is at position 2 of 4.')).toBeAttached()
  await page.keyboard.press('Space')
  await expect(list.getByRole('listitem').first()).toContainText('Open-Meteo')
})

test('an expression is completed', async ({ page }) => {
  await page.goto('/components/expression-editor')
  const box = page.getByRole('textbox', { name: 'Condition' })
  await box.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('event.pay')
  await expect(page.getByRole('option', { name: /event\.payload\.state/ })).toBeVisible()
  // The list ignores keys for a moment after it opens, and the clock of these tests stands still.
  await page.clock.setFixedTime('2026-01-06T09:30:01Z')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(box).toHaveText('event.payload.state')
})

test('a calendar opens a day from the month and tells which time was clicked', async ({ page }) => {
  await page.goto('/components/calendar-month')
  await page.getByRole('button', { name: /more on Wednesday 21 January/ }).click()
  await expect(page.getByRole('radio', { name: 'Day' })).toBeChecked()
  await page.getByRole('group', { name: 'Wednesday 21 January 2026' }).click({ position: { x: 300, y: 52 * 9 + 5 } })
  await expect(page.getByText('New event at 2026-01-21T07:00:00.000Z')).toBeVisible()
})

test('a time typed into the field is in the zone of the page, not of the browser', async ({ page }) => {
  await page.goto('/components/time-zone')
  const field = page.getByLabel('New departure').first()
  await expect(field).toHaveValue('2026-01-06T14:15')
  // Key by key, as every step of the year is a value of its own: 0002, 0020, 0202, 2026.
  await field.focus()
  await page.keyboard.type('10252026')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.type('0145A')
  await expect(field).toHaveValue('2026-10-25T01:45')
  await expect(page.getByText('25 Oct 2026, 01:45:00 EEST (Europe/Vilnius)')).toBeVisible()
  await expect(field).toHaveAccessibleDescription('EEST (Europe/Vilnius)')
  // Summer time skips 03:30 on this day.
  await field.fill('2026-03-29T03:30')
  await field.blur()
  await expect(field).toHaveValue('2026-03-29T04:30')
  await expect(page.getByText('29 Mar 2026, 04:30:00 EEST (Europe/Vilnius)')).toBeVisible()
})

test('the tooltip of lying bars is at the pointer, or at the end of the bar for the keyboard', async ({ page }) => {
  await page.goto('/components/bar-chart')
  await page.getByLabel('orientation').selectOption('horizontal')
  const chart = page.getByRole('slider', { name: 'Runs per day' })
  const tip = page.getByTestId('stage').locator('[data-part=tooltip]')
  const box = (await chart.boundingBox())!
  for (const [x, y] of [
    [0.4, 0.3],
    [0.8, 0.95],
  ] as const) {
    await page.mouse.move(box.x + box.width * x, box.y + box.height * y)
    await expect(tip).toBeVisible()
    const t = (await tip.boundingBox())!
    const pointer = box.x + box.width * x
    expect(Math.min(Math.abs(t.x - pointer), Math.abs(t.x + t.width - pointer))).toBeLessThan(16)
    expect(t.y + t.height).toBeLessThanOrEqual(box.y + box.height + 1)
  }
  await page.mouse.move(0, 0)
  await chart.focus()
  await page.keyboard.press('Home')
  await expect(tip).toContainText('Mon')
  const [t, bar] = [(await tip.boundingBox())!, (await chart.locator('[data-bar]').first().boundingBox())!]
  const end = bar.x + bar.width
  expect(Math.min(Math.abs(t.x - end), Math.abs(t.x + t.width - end))).toBeLessThan(16)
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.95)
  await expect(page.getByTestId('stage')).toHaveScreenshot('bar-chart-pointer.png')
})
