import type { Locator, Page } from '@playwright/test'
import { expect, test as base } from './helpers'

/** The clock of the field is that of the system's language, not of the page's, so each needs a browser of its own. */
const test = base.extend<{ hours: 12 | 24 }>({
  hours: [12, { option: true }],
  page: async ({ playwright, launchOptions, contextOptions, baseURL, timezoneId, hours }, use) => {
    const language = hours === 12 ? 'en_US' : 'en_GB'
    const browser = await playwright.chromium.launch({ ...launchOptions, env: { ...process.env, LANGUAGE: language, LANG: `${language}.UTF-8`, LC_ALL: `${language}.UTF-8` } })
    const context = await browser.newContext({ ...contextOptions, baseURL, timezoneId, permissions: ['clipboard-read', 'clipboard-write'] })
    await use(await context.newPage())
    await browser.close()
  },
})

interface Place {
  browser: string
  /** The zone set for the page; empty is the browser's. */
  page: string
  /** Summer time starts on this day and skips the hour that starts at `skipped`. */
  day: string
  skipped: number
  /** Hours ahead of UTC before that. */
  winter: number
  /** The day with an hour that exists twice, which starts at `repeated`. */
  end: string
  repeated: number
}
const places: Place[] = [
  { browser: 'Europe/Berlin', page: '', day: '2026-03-29', skipped: 2, winter: 1, end: '2026-10-25', repeated: 2 },
  { browser: 'Europe/London', page: '', day: '2026-03-29', skipped: 1, winter: 0, end: '2026-10-25', repeated: 1 },
  { browser: 'America/New_York', page: '', day: '2026-03-08', skipped: 2, winter: -5, end: '2026-11-01', repeated: 1 },
  { browser: 'Europe/Berlin', page: 'Europe/Vilnius', day: '2026-03-29', skipped: 3, winter: 2, end: '2026-10-25', repeated: 3 },
  { browser: 'Europe/London', page: 'America/New_York', day: '2026-03-08', skipped: 2, winter: -5, end: '2026-11-01', repeated: 1 },
]

const two = (n: number) => String(n).padStart(2, '0')
/** What a time on the day summer time starts has to be stored and shown as. */
function on({ day, skipped, winter }: Place, h: number, min: number) {
  const ahead = h <= skipped ? winter : winter + 1
  return { stored: new Date(Date.parse(`${day}T00:00:00Z`) + ((h - ahead) * 60 + min) * 60_000).toISOString(), shown: `${day}T${two(h === skipped ? h + 1 : h)}:${two(min)}` }
}

/** The keys for a time, and for a date, in the order of the field. */
const timeKeys = (hours: 12 | 24, h: number, min: number) => (hours === 24 ? two(h) + two(min) : two(h % 12 || 12) + two(min) + (h < 12 ? 'A' : 'P'))
const dateKeys = (hours: 12 | 24, day: string) => {
  const [y, m, d] = day.split('-') as [string, string, string]
  return hours === 24 ? d + m + y : m + d + y
}

async function open(page: Page, place: Place) {
  await page.goto('/components/time-zone')
  await page.getByLabel('timeZone').selectOption(place.page)
  const field = page.getByLabel('New departure').first()
  /** The value that was reported, which the card shows. */
  const times = page.getByTestId('stage').locator('dl').first().locator('time')
  const stored = async () => ((await times.count()) ? ((await times.first().getAttribute('datetime')) ?? undefined) : undefined)
  return { field, stored }
}

/** start puts a time into the field and enters its first part, or the part for the hour. */
async function start(field: Locator, text: string, part: 'first' | 'hour' = 'hour') {
  await field.fill(text)
  await field.blur()
  await field.focus()
  if (part === 'hour') for (let i = 0; i < 3; i++) await field.press('ArrowRight')
}

const left = (field: Locator) => field.evaluate((el) => document.activeElement !== el)
const leave = {
  Tab: async (page: Page, field: Locator) => {
    // Each part of the field is a stop, and so is the button of the calendar.
    for (let i = 0; i < 8 && !(await left(field)); i++) await page.keyboard.press('Tab')
    expect(await left(field)).toBe(true)
  },
  Enter: (page: Page) => page.keyboard.press('Enter'),
  'a shortcut': (page: Page) => page.keyboard.press('Control+s'),
  'a click': async (page: Page, field: Locator) => {
    await page.getByRole('heading', { level: 1 }).click()
    expect(await left(field)).toBe(true)
  },
}

for (const hours of [24, 12] as const)
  for (const place of places)
    test.describe(`${hours} hours, ${place.page || 'no zone'} in a browser in ${place.browser}`, () => {
      test.use({ hours, timezoneId: place.browser })
      test.skip(hours === 24 && process.platform !== 'linux', 'only Linux takes the language from the environment')

      test('every hour typed over a filled field on the day summer time starts', async ({ page }) => {
        // 24 times typed one after another take most of the usual limit on a busy machine.
        test.slow()
        const { field, stored } = await open(page, place)
        for (let h = 0; h < 24; h++) {
          await start(field, `${place.day}T11:00`)
          await page.keyboard.type(timeKeys(hours, h, 45))
          const { stored: instant, shown } = on(place, h, 45)
          expect.soft(await stored(), `stored for ${h}:45`).toBe(instant)
          await field.blur()
          expect.soft([await field.inputValue(), await stored()], `after leaving ${h}:45`).toEqual([shown, instant])
        }
      })

      test('an empty field, on both days', async ({ page }) => {
        const { field, stored } = await open(page, place)
        for (const [day, h] of [[place.day, 20], [place.day, place.skipped], [place.end, place.repeated]] as const) {
          await start(field, '', 'first')
          expect(await stored()).toBeUndefined()
          await page.keyboard.type(dateKeys(hours, day))
          await page.keyboard.press('ArrowRight')
          await page.keyboard.type(timeKeys(hours, h, 30))
          await leave.Tab(page, field)
          // The first of two equal times is still summer time.
          const { stored: instant, shown } = day === place.day ? on(place, h, 30) : { stored: new Date(Date.parse(`${day}T${two(h)}:30:00Z`) - (place.winter + 1) * 3_600_000).toISOString(), shown: `${day}T${two(h)}:30` }
          expect([await field.inputValue(), await stored()]).toEqual([shown, instant])
        }
      })

      test('the skipped hour stays while it is typed, and is shown moved after leaving or saving', async ({ page }) => {
        const { field, stored } = await open(page, place)
        const { stored: instant, shown } = on(place, place.skipped, 30)
        for (const [how, go] of Object.entries(leave)) {
          await start(field, `${place.day}T11:00`)
          await page.keyboard.type(timeKeys(hours, place.skipped, 30))
          expect([await field.inputValue(), await stored()], `before ${how}`).toEqual([`${place.day}T${two(place.skipped)}:30`, instant])
          await go(page, field)
          expect([await field.inputValue(), await stored()], `after ${how}`).toEqual([shown, instant])
        }
      })

      test('the arrow keys step over the skipped hour, and over the day', async ({ page }) => {
        const { field, stored } = await open(page, place)
        const at = async (h: number) => expect([await field.inputValue(), await stored()]).toEqual([`${place.day}T${two(h)}:30`, on(place, h, 30).stored])
        await start(field, `${place.day}T${two(place.skipped + 1)}:30`)
        for (const [key, h] of [['ArrowDown', 0], ['ArrowDown', -1], ['ArrowUp', 0], ['ArrowUp', 1]] as const) {
          await page.keyboard.press(key)
          await at(place.skipped + h)
        }
        const before = new Date(Date.parse(place.day) - 86_400_000).toISOString().slice(0, 10)
        const after = new Date(Date.parse(place.day) + 86_400_000).toISOString().slice(0, 10)
        const time = `T${two(place.skipped)}:30`
        await start(field, before + time, 'first')
        if (hours === 12) await page.keyboard.press('ArrowRight')
        for (const [key, day] of [['ArrowUp', place.day], ['ArrowUp', after], ['ArrowDown', place.day], ['ArrowDown', before]] as const) {
          await page.keyboard.press(key)
          await expect(field).toHaveValue(day + time)
        }
        await leave['a click'](page, field)
        await expect(field).toHaveValue(before + time)
      })

      test('clearing, also a part of the time', async ({ page }) => {
        const { field, stored } = await open(page, place)
        await start(field, `${place.day}T11:00`)
        await page.keyboard.press('Backspace')
        // Partly filled is no new value: the last whole one stays.
        expect([await field.inputValue(), await stored()]).toEqual(['', on(place, 11, 0).stored])
        // The date and the minutes are still there.
        await page.keyboard.type(two(9))
        const nine = on(place, 9, 0)
        expect([await field.inputValue(), await stored()]).toEqual([nine.shown, nine.stored])
        await field.press('Backspace')
        await start(field, '')
        await leave.Tab(page, field)
        expect([await field.inputValue(), await stored()]).toEqual(['', undefined])
      })

      test('pasting', async ({ page }) => {
        const { field, stored } = await open(page, place)
        for (const h of [20, place.skipped]) {
          await start(field, `${place.day}T11:00`)
          await page.evaluate((t) => navigator.clipboard.writeText(t), `${place.day}T${two(h)}:15`)
          await page.keyboard.press('ControlOrMeta+v')
          await leave.Tab(page, field)
          // Chromium takes no text here, other browsers do. Either way the text and the value agree.
          const pasted = on(place, h, 15)
          const kept = on(place, 11, 0)
          expect([[kept.shown, kept.stored], [pasted.shown, pasted.stored]]).toContainEqual([await field.inputValue(), await stored()])
        }
      })

      test('opening and leaving changes nothing', async ({ page }) => {
        const { field, stored } = await open(page, place)
        const before = [await field.inputValue(), await stored()]
        expect(before[1]).toBe('2026-01-06T12:15:00Z')
        for (const how of ['Tab', 'a click', 'Enter'] as const) {
          await field.focus()
          await leave[how](page, field)
          expect([await field.inputValue(), await stored()]).toEqual(before)
        }
      })
    })

test.describe('a zone that arrives late', () => {
  test.use({ timezoneId: 'America/New_York' })
  const none = places[2]!
  /** As when an answer of the server names it: nobody leaves the field. */
  const arrive = (page: Page) =>
    page.getByLabel('timeZone').evaluate((el: HTMLSelectElement) => {
      el.value = 'Europe/Vilnius'
      el.dispatchEvent(new Event('change', { bubbles: true }))
    })

  test('keeps the focus and a half-typed time', async ({ page }) => {
    const { field, stored } = await open(page, none)
    await start(field, '', 'first')
    await page.keyboard.type('07012026')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.type('09')
    await arrive(page)
    await expect(field).toHaveAccessibleDescription('Europe/Vilnius')
    await expect(field).toBeFocused()
    await page.keyboard.type('30A')
    // It was completed below the name of the zone.
    expect([await field.inputValue(), await stored()]).toEqual(['2026-07-01T09:30', '2026-07-01T06:30:00.000Z'])
  })

  test('leaves a typed time as it is, and names the zone it was typed in', async ({ page }) => {
    const { field, stored } = await open(page, none)
    await start(field, '2026-07-01T11:00')
    await page.keyboard.type('08')
    await arrive(page)
    await expect(field).toBeFocused()
    await expect(field).toHaveAccessibleDescription('GMT-4 (America/New_York)')
    await page.keyboard.type('45')
    await leave.Tab(page, field)
    expect([await field.inputValue(), await stored()]).toEqual(['2026-07-01T08:45', '2026-07-01T12:45:00.000Z'])
    await expect(field).toHaveAccessibleDescription('GMT-4 (America/New_York)')
    // A time nobody typed follows the zone.
    await expect(page.getByLabel('New departure').nth(1)).toHaveValue('2026-01-06T21:15')
  })
})
