/** One thing that happened on a terminal's screen; `at` is in milliseconds from the start. */
export type TerminalEvent =
  | { at: number; type: 'output'; data: string | Uint8Array }
  | { at: number; type: 'resize'; cols: number; rows: number }
  /** Output may be missing here. */
  | { at: number; type: 'gap' }
  /** The recording reached its size limit; what came later was not kept. */
  | { at: number; type: 'truncated' }
  | { at: number; type: 'marker'; label: string }
  | { at: number; type: 'exit'; code?: number; reason?: string }

/** The part of a terminal that events are drawn on. */
export interface TerminalSurface {
  write: (data: string | Uint8Array) => void
  resize: (cols: number, rows: number) => void
  reset: () => void
}

/** What the events said so far. */
export interface TerminalSummary {
  cols: number
  rows: number
  gaps: number
  truncated: boolean
  exit?: { code?: number; reason?: string }
}

export const emptySummary = (): TerminalSummary => ({ cols: 0, rows: 0, gaps: 0, truncated: false })

/**
 * applyEvent draws one event. Gaps and the end are never written into the
 * terminal, where they would look like the program's output; the summary has them.
 */
export function applyEvent(screen: TerminalSurface, sum: TerminalSummary, e: TerminalEvent): TerminalSummary {
  switch (e.type) {
    case 'output':
      screen.write(e.data)
      return sum
    case 'resize':
      if (!(e.cols > 0 && e.rows > 0)) return sum
      screen.resize(e.cols, e.rows)
      return { ...sum, cols: e.cols, rows: e.rows }
    case 'gap':
      return { ...sum, gaps: sum.gaps + 1 }
    case 'truncated':
      return { ...sum, truncated: true }
    case 'exit':
      return { ...sum, exit: { code: e.code, reason: e.reason } }
    default:
      return sum
  }
}

/** renderTo draws events[0..end) on a clean screen: a terminal cannot be wound back, so seeking starts over. */
export function renderTo(screen: TerminalSurface, events: readonly TerminalEvent[], end: number): TerminalSummary {
  screen.reset()
  return events.slice(0, end).reduce((sum, e) => applyEvent(screen, sum, e), emptySummary())
}

/** indexAt is the first event later than `ms`: so many are drawn at that time. */
export function indexAt(events: readonly TerminalEvent[], ms: number): number {
  let lo = 0
  let hi = events.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (events[mid]!.at <= ms) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** m:ss, or h:mm:ss. */
export function terminalClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`
}

/**
 * parseCast reads an asciinema recording (.cast, version 2 or 3). A last line
 * that was cut off, as in a recording still being written, is left out.
 */
export function parseCast(text: string): TerminalEvent[] {
  const lines = text.split('\n').filter((l) => l.trim() && !l.startsWith('#'))
  let head: { version?: number; width?: number; height?: number; term?: { cols?: number; rows?: number } }
  try {
    head = JSON.parse(lines[0] ?? '') as typeof head
  } catch {
    throw new Error('This is not an asciinema recording: its first line is not JSON.')
  }
  const v = head?.version
  if (v !== 2 && v !== 3) throw new Error(`Recordings of version ${String(v)} are not supported, only 2 and 3.`)
  const out: TerminalEvent[] = [{ at: 0, type: 'resize', cols: (v === 3 ? head.term?.cols : head.width) ?? 80, rows: (v === 3 ? head.term?.rows : head.height) ?? 24 }]
  let clock = 0
  lines.slice(1).forEach((line, i) => {
    let row: unknown
    try {
      row = JSON.parse(line)
    } catch (e) {
      if (i === lines.length - 2) return
      throw new Error(`Line ${i + 2} of the recording is not JSON.`, { cause: e })
    }
    if (!Array.isArray(row) || typeof row[0] !== 'number') return
    const [time, code, data] = row as [number, string, unknown]
    // Version 3 has the time since the event before.
    clock = v === 3 ? clock + time * 1000 : time * 1000
    const s = String(data ?? '')
    if (code === 'o') out.push({ at: clock, type: 'output', data: s })
    else if (code === 'r') {
      const [cols, rows] = s.split('x').map(Number)
      if (cols && rows) out.push({ at: clock, type: 'resize', cols, rows })
    } else if (code === 'm') out.push({ at: clock, type: 'marker', label: s })
    else if (code === 'x') out.push({ at: clock, type: 'exit', code: Number(s) })
  })
  return out
}

/** A record as the servers built with go-x send it: `t` in Unix microseconds, `d` in base64. */
export interface TerminalRecord {
  seq: number
  t: number
  k: string
  d?: string | null
  cols?: number | null
  rows?: number | null
  exit_code?: number | null
  reason?: string | null
}

export function decodeBase64(s: string | null | undefined): Uint8Array {
  return Uint8Array.from(atob(s ?? ''), (c) => c.charCodeAt(0))
}

/** fromRecords turns a server's records into events. `start` is the time of the first one, when these are later ones. */
export function fromRecords(records: readonly TerminalRecord[], start = records[0]?.t ?? 0): TerminalEvent[] {
  return records.flatMap((r): TerminalEvent[] => {
    const at = (r.t - start) / 1000
    switch (r.k) {
      case 'open':
      case 'size':
        return r.cols && r.rows ? [{ at, type: 'resize', cols: r.cols, rows: r.rows }] : []
      case 'o':
        return [{ at, type: 'output', data: decodeBase64(r.d) }]
      case 'gap':
        return [{ at, type: 'gap' }]
      case 'trunc':
        return [{ at, type: 'truncated' }]
      case 'close':
        return [{ at, type: 'exit', code: r.exit_code ?? undefined, reason: r.reason ?? undefined }]
      default:
        return []
    }
  })
}
