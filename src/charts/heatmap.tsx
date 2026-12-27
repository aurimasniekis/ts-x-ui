import * as React from 'react'
import { cn } from '../core/cn.js'
import { formatCount } from '../core/format.js'
import { splitParts, useComponentProps, useParts } from '../theme/parts.js'
import { cssColor, type ChartColor } from './colors.js'
import { ChartFrame, plotFocusClass, type ChartFrameProps, type ChartPart } from './frame.js'

export interface HeatmapProps extends Omit<ChartFrameProps, 'height'> {
  /** Names of the rows, such as the days of the week. */
  rows: readonly string[]
  columns: readonly string[]
  /** values[row][column]; null is unknown. undefined while loading. */
  values: readonly (readonly (number | null | undefined)[])[] | undefined
  format?: (n: number) => string
  color?: ChartColor
  /** The value of the darkest cell (default: the highest one). */
  max?: number
  /** Names a cell (default "Monday, 14:00"). */
  cellLabel?: (row: number, column: number) => string
  /** Label every this many columns (default: about 8 labels). */
  labelEvery?: number
  onSelect?: (row: number, column: number) => void
}

const SHADES = [18, 38, 58, 78, 100]
const shade = (color: string, level: number) => (level < 0 ? 'var(--bg-elevated-hover)' : `color-mix(in srgb, ${color} ${SHADES[level]}%, transparent)`)

/** Heatmap shows where amounts gather over two scales, in five shades of one colour. Arrow keys read the cells. */
export function Heatmap(given: HeatmapProps) {
  const [custom, p] = splitParts(useComponentProps('Heatmap', given))
  const part = useParts<ChartPart, object>('Heatmap', custom)
  const { rows, columns, values = [], format = formatCount, color = 'accent', onSelect } = p
  const [at, setAt] = React.useState<{ r: number; c: number }>()
  const known = values.flat().filter((v): v is number => typeof v === 'number')
  const top = p.max ?? Math.max(0, ...known)
  const level = (v: number | null | undefined) => (!v || v <= 0 || top <= 0 ? -1 : Math.min(4, Math.ceil((v / top) * 5) - 1))
  const name = p.cellLabel ?? ((r: number, c: number) => `${rows[r]}, ${columns[c]}`)
  const write = (v: number | null | undefined) => (typeof v === 'number' ? format(v) : '–')
  const every = p.labelEvery ?? Math.max(1, Math.ceil(columns.length / 8))
  const css = cssColor(color)
  const text = at && `${name(at.r, at.c)}: ${write(values[at.r]?.[at.c])}`

  const onKeyDown = (e: React.KeyboardEvent) => {
    const { r, c } = at ?? { r: 0, c: -1 }
    const clamp = (v: number, n: number) => Math.min(n - 1, Math.max(0, v))
    const next = { ArrowRight: { r, c: c + 1 }, ArrowLeft: { r, c: c - 1 }, ArrowDown: { r: at ? r + 1 : 0, c }, ArrowUp: { r: r - 1, c }, Home: { r, c: 0 }, End: { r, c: columns.length - 1 } }[e.key]
    if (e.key === 'Escape') setAt(undefined)
    if ((e.key === 'Enter' || e.key === ' ') && at && onSelect) {
      e.preventDefault()
      onSelect(at.r, at.c)
    }
    if (!next) return
    e.preventDefault()
    setAt({ r: clamp(next.r, rows.length), c: clamp(next.c, columns.length) })
  }

  return (
    <ChartFrame part={part} frame={{ ...p, height: rows.length * 22 }} isEmpty={known.length === 0} table={() => ({ head: ['', ...columns], rows: rows.map((r, i) => [r, ...columns.map((_, c) => write(values[i]?.[c]))]) })}>
      {part(
        'plot',
        'div',
        {
          role: 'slider',
          'aria-label': p.label ?? (typeof p.title === 'string' ? p.title : 'Heatmap'),
          'aria-valuemin': 0,
          'aria-valuemax': Math.max(0, rows.length * columns.length - 1),
          'aria-valuenow': at ? at.r * columns.length + at.c : 0,
          'aria-valuetext': text ?? 'Use the arrow keys to read values',
          tabIndex: 0,
          onKeyDown,
          onBlur: () => setAt(undefined),
          onPointerLeave: () => setAt(undefined),
          className: cn(plotFocusClass, 'grid items-center gap-[2px]'),
          // A long name wraps instead of pushing the cells out.
          style: { gridTemplateColumns: `fit-content(40%) repeat(${columns.length}, minmax(0, 1fr))` },
        },
        ...rows.map((row, r) => (
          <React.Fragment key={r}>
            <span className="pr-2 text-micro font-normal wrap-anywhere text-muted">{row}</span>
            {columns.map((_, c) => (
              // The plot takes the keys for all of its cells.
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
              <span key={c} data-active={(at?.r === r && at.c === c) || undefined} onPointerEnter={() => setAt({ r, c })} onPointerDown={() => setAt({ r, c })} onClick={onSelect && (() => onSelect(r, c))} className={cn('h-5 rounded-[3px] data-active:outline-2 data-active:-outline-offset-1 data-active:outline-[var(--text-primary)]', onSelect && 'cursor-pointer')} style={{ background: shade(css, level(values[r]?.[c])) }} />
            ))}
          </React.Fragment>
        )),
        <span key="corner" />,
        ...columns.map((c, i) => (
          <span key={`c${i}`} className="relative h-4 text-micro font-normal text-muted tabular">
            {i % every === 0 && <span className="absolute top-0.5 left-0 whitespace-nowrap">{c}</span>}
          </span>
        )),
      )}
      <div className="mt-1.5 flex min-h-5 flex-wrap items-center justify-between gap-3 text-meta font-normal text-muted">
        <span aria-hidden="true" className="min-w-0 wrap-anywhere text-secondary">
          {text}
        </span>
        <span aria-hidden="true" className="ml-auto flex items-center gap-1">
          Less
          {[-1, 0, 1, 2, 3, 4].map((l) => (
            <span key={l} className="size-3 rounded-[3px]" style={{ background: shade(css, l) }} />
          ))}
          More
        </span>
      </div>
    </ChartFrame>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Heatmap: ComponentTheme<HeatmapProps, ChartPart>
  }
}
