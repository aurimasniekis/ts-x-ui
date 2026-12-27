/** Time zones by their IANA name. Undefined is the browser's own. */
import { currentZone } from './zone-names.js'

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

/** foreignZone is a zone that is not the browser's own, so that what is shown in it has to name it; else undefined. */
export function foreignZone(tz: string | undefined): string | undefined {
  // The resolved name: a zone can have several. Browsers differ in whether they resolve a renamed one.
  return tz !== undefined && currentZone(zoneFormat(tz, {}).resolvedOptions().timeZone) !== currentZone(browserZone()) ? tz : undefined
}

/** EET (Europe/Vilnius), or UTC. The first part tells the two equal times at the end of summer time apart. */
export function zoneText(ms: number, tz: string): string {
  const label = zoneLabel(ms, tz)
  const name = currentZone(tz)
  return label === name ? label : `${label} (${name})`
}
