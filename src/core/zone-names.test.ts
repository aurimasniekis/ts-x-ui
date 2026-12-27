import { describe, expect, it, vi } from 'vitest'
import { matchesQuery } from '../inputs/combobox.js'
import { timeZones } from '../inputs/time.js'
import { foreignZone, validZone, zoneText } from './time-zone.js'
import { currentZone, oldZones } from './zone-names.js'

// The browser names its own zone the old way, as Chromium does.
vi.hoisted(() => {
  process.env.TZ = 'Asia/Calcutta'
})

const OLD = [
  'Africa/Asmera',
  'America/Buenos_Aires',
  'America/Catamarca',
  'America/Coral_Harbour',
  'America/Cordoba',
  'America/Godthab',
  'America/Indianapolis',
  'America/Jujuy',
  'America/Louisville',
  'America/Mendoza',
  'Asia/Calcutta',
  'Asia/Katmandu',
  'Asia/Rangoon',
  'Asia/Saigon',
  'Atlantic/Faeroe',
  'Europe/Kiev',
  'Pacific/Enderbury',
  'Pacific/Ponape',
  'Pacific/Truk',
]
const NEW = [
  'Africa/Asmara',
  'America/Argentina/Buenos_Aires',
  'America/Argentina/Catamarca',
  'America/Atikokan',
  'America/Argentina/Cordoba',
  'America/Nuuk',
  'America/Indiana/Indianapolis',
  'America/Argentina/Jujuy',
  'America/Kentucky/Louisville',
  'America/Argentina/Mendoza',
  'Asia/Kolkata',
  'Asia/Kathmandu',
  'Asia/Yangon',
  'Asia/Ho_Chi_Minh',
  'Atlantic/Faroe',
  'Europe/Kyiv',
  'Pacific/Kanton',
  'Pacific/Pohnpei',
  'Pacific/Chuuk',
]
const PAIRS = OLD.map((old, i) => [old, NEW[i]!] as const)
const spaced = (z: string) => z.replace(/[_/]/g, ' ')
const found = (query: string) => timeZones().filter((o) => matchesQuery(o, query))

describe.each(PAIRS)('%s is %s', (old, name) => {
  it('is known by both names', () => {
    expect([validZone(old), validZone(name)]).toEqual([true, true])
    expect([currentZone(old), currentZone(name)]).toEqual([name, name])
    expect(oldZones(name)).toEqual([old])
  })

  it('is found once by either name, and listed under the current one', () => {
    for (const query of [old, name, spaced(old), spaced(name)]) expect(found(query).map((o) => [o.label, o.value])).toEqual([[name, name]])
  })

  it('keeps the value it is given', () => {
    for (const value of [old, name]) expect(timeZones(value).filter((o) => o.value === value).map((o) => o.label)).toEqual([name])
    expect(timeZones(old)).toHaveLength(timeZones().length)
  })
})

it('finds a city by its old and its new spelling', () => {
  for (const [city, zone] of [['Kathmandu', 'Asia/Kathmandu'], ['Katmandu', 'Asia/Kathmandu'], ['ho chi minh', 'Asia/Ho_Chi_Minh'], ['saigon', 'Asia/Ho_Chi_Minh'], ['kiev', 'Europe/Kyiv'], ['kyiv', 'Europe/Kyiv']] as const)
    expect(found(city).map((o) => o.label)).toEqual([zone])
})

it('lists no zone under an old name', () => {
  const labels = timeZones().map((o) => o.label)
  expect(labels.filter((l) => OLD.includes(l))).toEqual([])
  expect(new Set(labels).size).toBe(labels.length)
})

it('lists the same zones when the browser uses the current names', async () => {
  const mine = timeZones()
  const real = Intl.supportedValuesOf('timeZone')
  const spy = vi.spyOn(Intl, 'supportedValuesOf').mockReturnValue([...real.map(currentZone), 'Asia/Calcutta'])
  vi.resetModules()
  const fresh = await import('../inputs/time.js')
  expect(fresh.timeZones().map((o) => o.value)).toEqual(mine.map((o) => o.value))
  spy.mockRestore()
})

it('keeps every value it is given', () => {
  const values = ['Asia/Calcutta', 'Europe/Kiev', 'Europe/Paris', 'Etc/UTC', 'Mars/Base']
  const kept = timeZones(values).filter((o) => values.includes(o.value))
  expect(kept.map((o) => [o.label, o.value])).toEqual([['UTC', 'Etc/UTC'], ['Asia/Kolkata', 'Asia/Calcutta'], ['Europe/Kyiv', 'Europe/Kiev'], ['Europe/Paris', 'Europe/Paris']])
  expect(timeZones([])).toBe(timeZones())
})

it('makes no date format to ask about a zone that was not renamed', async () => {
  const Real = Intl.DateTimeFormat
  let made = 0
  Intl.DateTimeFormat = function (...args: ConstructorParameters<typeof Real>) {
    made++
    return new Real(...args)
  } as unknown as typeof Real
  try {
    vi.resetModules()
    const all = (await import('../inputs/time.js')).timeZones()
    // One for each offset, and at most one more for each renamed zone.
    expect(made).toBeGreaterThanOrEqual(all.length)
    expect(made).toBeLessThanOrEqual(all.length + OLD.length)
  } finally {
    Intl.DateTimeFormat = Real
  }
})

it('gives the old name in a browser that does not know the new one', async () => {
  const Real = Intl.DateTimeFormat
  const list = vi.spyOn(Intl, 'supportedValuesOf').mockReturnValue(['Asia/Calcutta', 'Europe/Kiev'])
  Intl.DateTimeFormat = function (locale?: string, o?: Intl.DateTimeFormatOptions) {
    if (NEW.includes(o?.timeZone ?? '')) throw new RangeError('Invalid time zone')
    return new Real(locale, o)
  } as unknown as typeof Real
  try {
    vi.resetModules()
    const old = await import('../inputs/time.js')
    expect(old.timeZones().map((o) => [o.label, o.value])).toEqual([
      ['UTC', 'UTC'],
      ['Asia/Kolkata', 'Asia/Calcutta'],
      ['Europe/Kyiv', 'Europe/Kiev'],
    ])
    // A value stored under the new name still shows as chosen.
    expect(old.timeZones('Europe/Kyiv').map((o) => o.value)).toContain('Europe/Kyiv')
  } finally {
    Intl.DateTimeFormat = Real
    list.mockRestore()
  }
})

it('takes Etc/UTC for UTC', () => {
  expect(currentZone('Etc/UTC')).toBe('UTC')
  expect(zoneText(Date.UTC(2026, 0, 1), 'Etc/UTC')).toBe('UTC')
})

it('takes both names of the browser’s zone for its own', () => {
  expect(foreignZone('Asia/Calcutta')).toBeUndefined()
  expect(foreignZone('Asia/Kolkata')).toBeUndefined()
  expect(foreignZone('Europe/Kiev')).toBe('Europe/Kiev')
})

it('writes the current name of a zone', () => {
  expect(zoneText(Date.UTC(2026, 0, 1), 'Europe/Kiev')).toMatch(/\(Europe\/Kyiv\)$/)
})
