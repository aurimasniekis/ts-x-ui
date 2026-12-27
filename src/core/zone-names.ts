// The zones that the time zone database has renamed (its `backward` file) and
// that browsers still list under either name: Chromium under the old ones,
// Firefox and WebKit under the new ones. Other old names are listed by no
// browser and are left out. Coral_Harbour is the exception to the source: the
// database does not give Atikokan as its new name (by default it links both to
// Panama, and other builds of it differ), but browsers treat them as one zone.
// Etc/UTC was not renamed: it is here because WebKit does not take it for UTC.
const RENAMED = new Map<string, string>([
  ['Africa/Asmera', 'Africa/Asmara'],
  ['America/Buenos_Aires', 'America/Argentina/Buenos_Aires'],
  ['America/Catamarca', 'America/Argentina/Catamarca'],
  ['America/Coral_Harbour', 'America/Atikokan'],
  ['America/Cordoba', 'America/Argentina/Cordoba'],
  ['America/Godthab', 'America/Nuuk'],
  ['America/Indianapolis', 'America/Indiana/Indianapolis'],
  ['America/Jujuy', 'America/Argentina/Jujuy'],
  ['America/Louisville', 'America/Kentucky/Louisville'],
  ['America/Mendoza', 'America/Argentina/Mendoza'],
  ['Asia/Calcutta', 'Asia/Kolkata'],
  ['Asia/Katmandu', 'Asia/Kathmandu'],
  ['Asia/Rangoon', 'Asia/Yangon'],
  ['Asia/Saigon', 'Asia/Ho_Chi_Minh'],
  ['Atlantic/Faeroe', 'Atlantic/Faroe'],
  ['Etc/UTC', 'UTC'],
  ['Europe/Kiev', 'Europe/Kyiv'],
  ['Pacific/Enderbury', 'Pacific/Kanton'],
  ['Pacific/Ponape', 'Pacific/Pohnpei'],
  ['Pacific/Truk', 'Pacific/Chuuk'],
])

/** currentZone is the name a zone has now; any other name is returned as it is. */
export const currentZone = (name: string): string => RENAMED.get(name) ?? name

/** oldZones are the earlier names of a zone, by its current one. */
export const oldZones = (name: string): string[] => [...RENAMED].filter(([, now]) => now === name).map(([old]) => old)
