import type { Terminal } from 'ghostty-web'
import * as React from 'react'
import { Badge } from '../components/badge.js'
import { Notice, Skeleton } from '../components/feedback.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { createTerminal, disposeTerminal, fitFont, followCursor, terminalTheme, wheelScrollsBox, type EngineOptions } from './engine.js'
import type { TerminalSummary } from './events.js'

export type TerminalScreenPart = 'root' | 'screen'

export interface TerminalScreenProps extends Customizable<TerminalScreenPart> {
  /** Accessible name, such as "Screen of build 12". A canvas says nothing to assistive technology, so also offer the output as text where it matters. */
  label: string
  /** The terminal, once it is ready; it has write, resize and reset. */
  onReady?: (terminal: Terminal) => void
  /** What is typed. Without it the terminal is watch-only. Shift+Escape leaves the terminal. */
  onInput?: (data: string) => void
  theme?: EngineOptions['theme']
  /** Lines kept above the screen (default 10,000). */
  scrollback?: number
  maxHeight?: string
  className?: string
}

/** TerminalScreen is a terminal and nothing else. Its columns are fitted into the width by the size of the font. */
export function TerminalScreen(given: TerminalScreenProps) {
  const [custom, { label, onReady, onInput, theme = terminalTheme, scrollback, maxHeight = '70vh' }] = splitParts(useComponentProps('TerminalScreen', given))
  const part = useParts<TerminalScreenPart, object>('TerminalScreen', custom)
  const box = React.useRef<HTMLDivElement>(null)
  const host = React.useRef<HTMLDivElement>(null)
  const [state, setState] = React.useState<'loading' | 'ready' | Error>('loading')
  const latest = React.useRef({ onReady, onInput })
  React.useEffect(() => {
    latest.current = { onReady, onInput }
  })
  const typing = !!onInput

  React.useEffect(() => {
    const [boxEl, el] = [box.current, host.current]
    if (!boxEl || !el) return
    let gone = false
    let cleanup = () => {}
    setState('loading')
    createTerminal(el, { onInput: typing ? (d) => latest.current.onInput?.(d) : undefined, theme, scrollback }).then(
      (term) => {
        if (gone) return disposeTerminal(term)
        const fit = () => fitFont(term, boxEl)
        fit()
        // In the next frame: a new font changes the height of the box, which the observer may not do while it reports sizes.
        let frame = 0
        const later = () => {
          cancelAnimationFrame(frame)
          frame = requestAnimationFrame(fit)
        }
        const ro = new ResizeObserver(later)
        ro.observe(boxEl)
        const resized = term.onResize(later)
        const stops = [followCursor(term, boxEl), wheelScrollsBox(term, boxEl)]
        cleanup = () => {
          cancelAnimationFrame(frame)
          ro.disconnect()
          resized.dispose()
          stops.forEach((s) => s())
          disposeTerminal(term)
        }
        setState('ready')
        latest.current.onReady?.(term)
      },
      (e: unknown) => gone || setState(e instanceof Error ? e : new Error(String(e))),
    )
    return () => {
      gone = true
      cleanup()
    }
  }, [typing, theme, scrollback])

  if (state instanceof Error)
    return (
      <Notice tone="danger" title="The terminal could not be loaded">
        {state.message}
      </Notice>
    )
  return part(
    'root',
    'div',
    {
      ref: box,
      style: { maxHeight, backgroundColor: theme.background },
      className: 'relative overflow-auto rounded-md border border-subtle p-1.5 outline-none focus-visible:ring-[3px] focus-visible:ring-accent/25',
      // A box that scrolls has to be reachable by keyboard; it also takes the focus back from the terminal.
      role: 'region',
      'aria-label': label,
      'aria-description': typing ? 'Shift+Escape leaves the terminal.' : undefined,
      tabIndex: 0,
      onKeyDownCapture: (e: React.KeyboardEvent) => {
        if (!typing || e.key !== 'Escape' || !e.shiftKey) return
        e.preventDefault()
        e.stopPropagation()
        box.current?.focus()
      },
    },
    state === 'loading' ? <Skeleton key="loading" className="absolute inset-1.5" /> : null,
    // No transition on the canvas: with reduced motion it would get one of 1 ms, and after a change of columns the font would be fitted to the old width.
    part('screen', 'div', { key: 'screen', ref: host, role: typing ? undefined : 'img', 'aria-label': typing ? undefined : 'Terminal output', className: 'w-fit outline-none [&_canvas]:transition-none' }),
  )
}

/** TerminalFacts are badges about a screen: its size, missing output and how the program ended. */
export function TerminalFacts({ summary: s, children }: { summary: TerminalSummary; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {children}
      {s.cols > 0 && (
        <Badge className="font-mono">
          {s.cols}×{s.rows}
        </Badge>
      )}
      {s.gaps > 0 && (
        <Badge tone="warning" title="The recorder was connected again; output in between may be missing">
          {s.gaps} {s.gaps === 1 ? 'gap' : 'gaps'}
        </Badge>
      )}
      {s.truncated && (
        <Badge tone="danger" title="The recording reached its size limit; later output was not kept">
          Cut off
        </Badge>
      )}
      {s.exit && (
        <Badge tone={s.exit.code === 0 ? 'success' : 'danger'}>
          Exited{s.exit.code === undefined ? '' : ` ${s.exit.code}`}
          {s.exit.reason ? ` · ${s.exit.reason}` : ''}
        </Badge>
      )}
    </div>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    TerminalScreen: ComponentTheme<TerminalScreenProps, TerminalScreenPart>
  }
}
