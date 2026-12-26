import { Pause, Play, SkipBack } from 'lucide-react'
import * as React from 'react'
import { Button, IconButton } from '../components/button.js'
import { Segmented } from '../components/tabs.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { applyEvent, emptySummary, indexAt, renderTo, terminalClock, type TerminalEvent, type TerminalSummary, type TerminalSurface } from './events.js'
import { TerminalFacts, TerminalScreen, type TerminalScreenProps } from './screen.js'

const SPEEDS = [1, 2, 4, 8] as const

export interface UseTerminalPlayerOptions {
  events: readonly TerminalEvent[]
  /** What is shown first (default "end": how it ended is the most useful picture). */
  startAt?: 'start' | 'end'
  autoPlay?: boolean
  /** Longer pauses are cut to this many milliseconds (default 2000). */
  maxIdle?: number
}

/** useTerminalPlayer is the logic of TerminalPlayer without its look. Give `attach` the terminal. */
export function useTerminalPlayer({ events, startAt = 'end', autoPlay = false, maxIdle = 2000 }: UseTerminalPlayerOptions) {
  const [screen, attach] = React.useState<TerminalSurface | null>(null)
  const [playing, setPlaying] = React.useState(false)
  const [speed, setSpeed] = React.useState(1)
  const [view, setView] = React.useState<{ at: number; summary: TerminalSummary }>({ at: 0, summary: emptySummary() })
  const now = React.useRef({ at: 0, index: 0, summary: emptySummary() })
  const duration = events.at(-1)?.at ?? 0
  const show = () => setView({ at: now.current.at, summary: now.current.summary })

  const seek = React.useCallback(
    (ms: number) => {
      if (!screen) return
      const at = Math.max(0, Math.min(ms, duration))
      const index = indexAt(events, at)
      now.current = { at, index, summary: renderTo(screen, events, index) }
      show()
    },
    [screen, events, duration],
  )

  React.useEffect(() => {
    if (!screen) return
    seek(startAt === 'end' && !autoPlay ? duration : 0)
    setPlaying(autoPlay && events.length > 0)
  }, [screen, events, duration, seek, startAt, autoPlay])

  React.useEffect(() => {
    if (!playing || !screen) return
    let frame = 0
    let last: number | undefined
    const tick = (time: number) => {
      const c = now.current
      let at = c.at + (last === undefined ? 0 : time - last) * speed
      last = time
      const before = events[c.index - 1]?.at ?? 0
      const next = events[c.index]
      if (next && at - before > maxIdle && next.at > at) at = next.at
      let { index, summary } = c
      while (index < events.length && events[index]!.at <= at) summary = applyEvent(screen, summary, events[index++]!)
      now.current = { at: Math.min(at, duration), index, summary }
      show()
      if (index >= events.length) setPlaying(false)
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, speed, screen, events, duration, maxIdle])

  return {
    attach,
    playing,
    speed,
    setSpeed,
    duration,
    /** Milliseconds from the start. */
    position: view.at,
    summary: view.summary,
    /** Moves to a time and pauses. */
    seek: (ms: number) => {
      setPlaying(false)
      seek(ms)
    },
    toggle: () => {
      if (!playing && now.current.index >= events.length) seek(0)
      setPlaying(!playing)
    },
    restart: () => {
      seek(0)
      setPlaying(true)
    },
  }
}

export type TerminalPlayerPart = 'root' | 'toolbar' | 'position' | 'chapters'

export interface TerminalPlayerProps extends Customizable<TerminalPlayerPart>, UseTerminalPlayerOptions {
  label: string
  /** On the right of the controls, such as a download link. */
  actions?: React.ReactNode
  /** For the screen itself, such as its maxHeight. */
  screen?: Partial<TerminalScreenProps>
  className?: string
}

/** TerminalPlayer replays a recorded screen. Get the events from parseCast or fromRecords, and keep the array stable. */
export function TerminalPlayer(given: TerminalPlayerProps) {
  const [custom, { label, actions, screen, events, startAt, autoPlay, maxIdle }] = splitParts(useComponentProps('TerminalPlayer', given))
  const part = useParts<TerminalPlayerPart, object>('TerminalPlayer', custom)
  const p = useTerminalPlayer({ events, startAt, autoPlay, maxIdle })
  const none = events.length === 0
  const chapters = events.filter((e) => e.type === 'marker')
  return part(
    'root',
    'div',
    { role: 'group', 'aria-label': label, className: 'flex min-w-0 flex-col gap-2' },
    part(
      'toolbar',
      'div',
      { key: 'toolbar', className: 'flex flex-wrap items-center justify-between gap-2' },
      <div key="controls" className="flex flex-wrap items-center gap-1.5">
        <IconButton label="Replay from the start" icon={<SkipBack />} disabled={none} onClick={p.restart} />
        <IconButton label={p.playing ? 'Pause' : 'Play'} icon={p.playing ? <Pause /> : <Play />} disabled={none} onClick={p.toggle} />
        <Segmented size="sm" label="Speed" value={String(p.speed)} onValueChange={(v) => p.setSpeed(Number(v))} options={SPEEDS.map((s) => ({ value: String(s), label: `${s}×` }))} />
        <span className="tabular font-mono text-meta text-muted">
          {terminalClock(p.position)} / {terminalClock(p.duration)}
        </span>
      </div>,
      <div key="facts" className="flex flex-wrap items-center gap-2">
        <TerminalFacts summary={p.summary} />
        {actions}
      </div>,
    ),
    part('position', 'input', {
      key: 'position',
      type: 'range',
      'aria-label': 'Position',
      'aria-valuetext': `${terminalClock(p.position)} of ${terminalClock(p.duration)}`,
      disabled: none,
      min: 0,
      max: Math.max(1, Math.round(p.duration)),
      step: 100,
      value: Math.round(p.position),
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => p.seek(Number(e.target.value)),
      className: 'w-full accent-(--accent-primary) disabled:opacity-45',
    }),
    chapters.length > 0
      ? part(
          'chapters',
          'div',
          { key: 'chapters', role: 'group', 'aria-label': 'Chapters', className: 'flex flex-wrap gap-1.5' },
          ...chapters.map((c, i) => (
            <Button key={i} size="sm" variant="ghost" onClick={() => p.seek(c.at)}>
              <span className="font-mono text-muted">{terminalClock(c.at)}</span> {c.label || `Chapter ${i + 1}`}
            </Button>
          )),
        )
      : null,
    none ? (
      <p key="none" className="text-[13px] text-muted">
        Nothing was recorded.
      </p>
    ) : (
      <TerminalScreen key="screen" label={`${label}: screen`} {...screen} onReady={p.attach} />
    ),
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    TerminalPlayer: ComponentTheme<TerminalPlayerProps, TerminalPlayerPart>
  }
}
