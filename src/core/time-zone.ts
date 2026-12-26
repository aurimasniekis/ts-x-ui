/** Time zones by their IANA name. Undefined is the browser's own. */

const formats = new Map<string, Intl.DateTimeFormat>()

/** zoneFormat makes a format once for each zone and set of options. It throws for a zone the browser does not know. */
export function zoneFormat(tz: string | undefined, o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  // No zone and an empty name differ: the second throws.
  const key = JSON.stringify([tz ?? null, o])
  let f = formats.get(key)
  if (!f) formats.set(key, (f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, ...o })))
  return f
}

/** browserZone is the zone of this browser, the default when the owner's is not known. */
export function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/** validZone reports whether this browser knows a zone. */
export function validZone(tz: string): boolean {
  try {
    zoneFormat(tz, {})
    return true
  } catch {
    return false
  }
}

/** EET, or GMT+2 */
export const zoneLabel = (ms: number, tz: string) => zoneFormat(tz, { timeZoneName: 'short' }).formatToParts(new Date(ms)).find((x) => x.type === 'timeZoneName')?.value ?? tz
