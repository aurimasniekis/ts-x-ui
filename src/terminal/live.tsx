import type { Terminal } from 'ghostty-web'
import * as React from 'react'
import { Badge } from '../components/badge.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { applyEvent, decodeBase64, emptySummary, fromRecords, type TerminalEvent, type TerminalRecord } from './events.js'
import { TerminalFacts, TerminalScreen, type TerminalScreenProps } from './screen.js'

export type TerminalStatus = 'waiting' | 'live' | 'retrying' | 'ended'

/** What a source tells the terminal. */
export interface TerminalSink {
  /** A connection begins: the screen is cleared. */
  start: (o?: { cols?: number; rows?: number; /** Restores modes that were set before. */ prelude?: string | Uint8Array; /** There is earlier output that is not sent. */ skipped?: boolean }) => void
  push: (events: readonly TerminalEvent[]) => void
  status: (s: TerminalStatus) => void
}

/** A source connects a terminal to something and returns how to disconnect it. */
export type TerminalSource = (sink: TerminalSink) => () => void

/**
 * terminalStream reads a server-sent event stream: `start` with the size, then
 * `records` with lists of TerminalRecord, then `end`. While the server refuses,
 * because nothing is drawn yet, it asks again every `retry` milliseconds.
 */
export function terminalStream(url: string, { retry = 3000 }: { retry?: number } = {}): TerminalSource {
  return (sink) => {
    let source: EventSource | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const connect = () => {
      const es = (source = new EventSource(url))
      let started = false
      let seen = 0
      es.addEventListener('start', (m: MessageEvent<string>) => {
        const s = JSON.parse(m.data) as { cols?: number; rows?: number; prelude?: string; skipped?: number }
        started = true
        seen = 0
        sink.start({ cols: s.cols, rows: s.rows, prelude: s.prelude ? decodeBase64(s.prelude) : undefined, skipped: !!s.skipped })
        sink.status('live')
      })
      es.addEventListener('records', (m: MessageEvent<string>) => {
        const fresh = (JSON.parse(m.data) as TerminalRecord[]).filter((r) => r.seq > seen)
        seen = fresh.at(-1)?.seq ?? seen
        sink.push(fromRecords(fresh))
      })
      es.addEventListener('end', () => {
        es.close()
        sink.status('ended')
      })
      es.addEventListener('error', () => {
        sink.status(started || es.readyState !== EventSource.CLOSED ? 'retrying' : 'waiting')
        if (es.readyState === EventSource.CLOSED) timer = setTimeout(connect, retry)
      })
    }
    connect()
    return () => {
      clearTimeout(timer)
      source?.close()
    }
  }
}

const badges = {
  waiting: ['warning', 'Waiting for the screen…'],
  live: ['success', 'Live'],
  retrying: ['warning', 'Connecting again…'],
  ended: ['neutral', 'Ended'],
} as const

export type LiveTerminalPart = 'root' | 'toolbar'

export interface LiveTerminalProps extends Customizable<LiveTerminalPart> {
  label: string
  /** Where the output comes from. Keep it stable: a new one connects again. */
  source: TerminalSource
  /** What is typed, for a shell. Without it the terminal is watch-only. */
  onInput?: (data: string) => void
  actions?: React.ReactNode
  screen?: Partial<TerminalScreenProps>
  className?: string
}

/** LiveTerminal shows a screen as it changes. */
export function LiveTerminal(given: LiveTerminalProps) {
  const [custom, { label, source, onInput, actions, screen }] = splitParts(useComponentProps('LiveTerminal', given))
  const part = useParts<LiveTerminalPart, object>('LiveTerminal', custom)
  const [term, setTerm] = React.useState<Terminal | null>(null)
  const [status, setStatus] = React.useState<TerminalStatus>('waiting')
  const [skipped, setSkipped] = React.useState(false)
  const [summary, setSummary] = React.useState(emptySummary)

  React.useEffect(() => {
    if (!term) return
    let drawn = emptySummary()
    let frame = 0
    const show = () =>
      void (frame ||= requestAnimationFrame(() => {
        frame = 0
        setSummary(drawn)
      }))
    setStatus('waiting')
    const stop = source({
      start: ({ cols = 0, rows = 0, prelude, skipped = false } = {}) => {
        term.reset()
        drawn = applyEvent(term, emptySummary(), { at: 0, type: 'resize', cols, rows })
        if (prelude) term.write(prelude)
        setSkipped(skipped)
        show()
      },
      push: (events) => {
        for (const e of events) drawn = applyEvent(term, drawn, e)
        show()
      },
      status: setStatus,
    })
    return () => {
      cancelAnimationFrame(frame)
      stop()
    }
  }, [term, source])

  const [tone, text] = badges[status]
  return part(
    'root',
    'div',
    { role: 'group', 'aria-label': label, className: 'flex min-w-0 flex-col gap-2' },
    part(
      'toolbar',
      'div',
      { key: 'toolbar', className: 'flex flex-wrap items-center justify-between gap-2' },
      <TerminalFacts key="facts" summary={summary}>
        <span role="status">
          <Badge tone={tone} dot>
            {text}
            {status === 'live' && !onInput && ' · watch-only'}
          </Badge>
        </span>
      </TerminalFacts>,
      actions,
    ),
    skipped ? (
      <p key="skipped" className="text-meta font-normal text-muted">
        Earlier output is not shown here; the recording has all of it.
      </p>
    ) : null,
    <TerminalScreen key="screen" label={`${label}: screen`} onInput={onInput} {...screen} onReady={setTerm} />,
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    LiveTerminal: ComponentTheme<LiveTerminalProps, LiveTerminalPart>
  }
}
