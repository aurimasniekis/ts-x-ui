import * as React from 'react'
import { cn } from '../core/cn.js'
import { formatCount } from '../core/format.js'
import { splitParts, useComponentProps, useParts } from '../theme/parts.js'
import { cssColor, niceScale, seriesColor, type ChartColor } from './colors.js'
import { ChartFrame, ChartLegend, ChartTooltip, plotFocusClass, stepIndex, type ChartFrameProps, type ChartPart, type ChartReading } from './frame.js'

export interface BarSeries {
  key: string
  label: string
  /** Default: the slot of its place. */
  color?: ChartColor
}

export interface BarItem {
  key: string
  /** Under the bar. */
  label: string
  /** In the tooltip and the table, when the label is short for something. */
  title?: string
  /** One number, or one for each series. Not negative. */
  value: number | Record<string, number | null | undefined>
  /** Colour of a bar that means something else, in a chart of one series. */
  color?: ChartColor
}

export interface BarChartProps extends ChartFrameProps {
  data: readonly BarItem[] | undefined
  /** Leave out for one number per bar. */
  series?: readonly BarSeries[]
  /** How the series share a bar (default stacked). */
  layout?: 'stacked' | 'grouped'
  orientation?: 'vertical' | 'horizontal'
  /** Writes numbers. */
  format?: (n: number) => string
  /** Top of the axis, when charts have to share one. */
  max?: number
  /** Label every this many bars, counted back from the last (default: as many as fit). */
  labelEvery?: number
  /** Numbers at the end of the bars (default: on horizontal ones). */
  values?: boolean
  /** Legend entries hide and show their series (default true). */
  toggle?: boolean
  renderTooltip?: (item: BarItem, rows: ChartReading[]) => React.ReactNode
  /** Opens a bar, by click or Enter. */
  onSelect?: (item: BarItem) => void
}

const valueOf = (d: BarItem, key: string) => Math.max(0, (typeof d.value === 'number' ? d.value : d.value[key]) ?? 0)

/** BarChart compares amounts: one bar each, or several series stacked or side by side, on one axis from 0. */
export function BarChart(given: BarChartProps) {
  const [custom, p] = splitParts(useComponentProps('BarChart', given))
  const part = useParts<ChartPart, object>('BarChart', custom)
  const { data = [], series, layout = 'stacked', orientation = 'vertical', format = formatCount, height = 160, renderTooltip, onSelect } = p
  const [active, setActive] = React.useState(-1)
  // Where the pointer is on lying bars, which are long. With the keyboard it is the end of the bar.
  const [pointer, setPointer] = React.useState<number>()
  const [hidden, setHidden] = React.useState<readonly string[]>([])
  const all = React.useMemo(() => (series ?? [{ key: 'value', label: typeof p.title === 'string' ? p.title : 'Value' }]).map((s: BarSeries, i) => ({ ...s, color: s.color ?? seriesColor(i) })), [series, p.title])
  const shown = all.filter((s) => !hidden.includes(s.key))
  const grouped = layout === 'grouped' && shown.length > 1
  const total = (d: BarItem) => shown.reduce((n, s) => n + valueOf(d, s.key), 0)
  const top = p.max ?? Math.max(0, ...data.map((d) => (grouped ? Math.max(...shown.map((s) => valueOf(d, s.key))) : total(d))))
  const scale = p.max ? { ...niceScale(p.max), max: p.max } : niceScale(top)
  const ticks = scale.ticks.filter((t) => t <= scale.max)
  const readings = (d: BarItem): ChartReading[] => shown.map((s) => ({ label: s.label, color: (all.length === 1 && d.color) || s.color, text: format(valueOf(d, s.key)) }))
  const n = data.length
  const now = data[active]
  const horizontal = orientation === 'horizontal'

  const box = {
    role: 'slider',
    'aria-label': p.label ?? (typeof p.title === 'string' ? p.title : 'Bar chart'),
    'aria-orientation': 'horizontal' as const,
    'aria-valuemin': 0,
    'aria-valuemax': Math.max(0, n - 1),
    'aria-valuenow': Math.max(0, active),
    'aria-valuetext': now ? [now.title ?? now.label, ...readings(now).map((r) => (all.length > 1 ? `${r.label} ${r.text}` : r.text))].join(', ') : 'Use the arrow keys to read values',
    tabIndex: 0,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') setActive(-1)
      if ((e.key === 'Enter' || e.key === ' ') && now && onSelect) {
        e.preventDefault()
        onSelect(now)
      }
      const next = stepIndex(e.key === 'ArrowDown' ? 'ArrowRight' : e.key === 'ArrowUp' ? 'ArrowLeft' : e.key, active, n)
      if (next === undefined) return
      e.preventDefault()
      setPointer(undefined)
      setActive(next)
    },
    onBlur: () => setActive(-1),
    onPointerLeave: () => setActive(-1),
  }
  const slot = (d: BarItem, i: number) => ({
    'data-active': i === active || undefined,
    onPointerEnter: () => setActive(i),
    onPointerDown: () => setActive(i),
    onClick: onSelect && (() => onSelect(d)),
  })
  const segment = (d: BarItem, s: (typeof all)[number]) => cssColor((all.length === 1 && d.color) || s.color)

  const legend = all.length > 1 && part('legend', ChartLegend, { items: all.map((s) => ({ ...s, hidden: hidden.includes(s.key) })), onToggle: p.toggle === false ? undefined : (i: number) => setHidden((h) => (h.includes(all[i]!.key) ? h.filter((k) => k !== all[i]!.key) : [...h, all[i]!.key])) })
  const table = () => ({ head: ['', ...all.map((s) => s.label)], rows: data.map((d) => [d.title ?? d.label, ...all.map((s) => format(valueOf(d, s.key)))]) })

  const tooltip = (x: number, width: number, y?: string, above?: boolean) => now && <ChartTooltip part={part} x={x} y={y} above={above} width={width} title={now.title ?? now.label} rows={renderTooltip ? undefined : readings(now)}>{renderTooltip?.(now, readings(now))}</ChartTooltip>

  // Labels of up to about 7 characters need 48px; without a measured width assume a card.
  const plot = React.useRef<HTMLDivElement>(null)
  const [width, setWidth] = React.useState(480)
  React.useLayoutEffect(() => {
    const el = plot.current
    if (!el) return
    const measure = () => el.clientWidth && setWidth(el.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [horizontal, p.loading, n === 0]) // eslint-disable-line react-hooks/exhaustive-deps -- the plot appears with the data
  const longest = Math.max(1, ...data.map((d) => d.label.length))
  // The same columns in every row, or equal amounts would have bars of different length.
  const numbers = p.values === false ? 0 : Math.max(1, ...data.map((d) => format(total(d)).length))
  const columns = `minmax(4rem, min(30%, ${longest + 1}ch)) minmax(0, 1fr)${numbers ? ` minmax(${numbers}ch, max-content)` : ''}`
  const [barEnd, setBarEnd] = React.useState(0)
  React.useLayoutEffect(() => {
    const el = plot.current
    const last = horizontal && el?.children[active]?.querySelector('[data-bar]:last-child')
    if (el && last) setBarEnd(last.getBoundingClientRect().right - el.getBoundingClientRect().left)
  }, [horizontal, active, width])
  // Lower rows have it above them, where it stays inside the card.
  const above = active >= 3 && active >= n / 2
  const every = p.labelEvery ?? Math.max(1, Math.ceil((n * (longest * 6.5 + 8)) / width))
  const gap = n > width / 14 ? 1 : n > width / 24 ? 2 : 4

  return (
    <ChartFrame part={part} frame={{ ...p, height }} legend={legend} isEmpty={n === 0} table={table}>
      {horizontal ? (
        part(
          'plot',
          'div',
          { ...box, ref: plot, onPointerMove: (e: React.PointerEvent) => setPointer(e.clientX - e.currentTarget.getBoundingClientRect().left), className: cn(plotFocusClass, 'flex flex-col gap-0.5') },
          ...data.map((d, i) => (
            <div key={d.key} {...slot(d, i)} className={cn('grid min-h-7 items-center gap-2.5 rounded-xs px-1 data-active:bg-surface-hover', onSelect && 'cursor-pointer')} style={{ gridTemplateColumns: columns }}>
              <span className="truncate text-[13px] text-secondary">{d.label}</span>
              <span className={cn('flex min-w-0 gap-[2px]', grouped && 'flex-col')}>
                {shown.map((s) => valueOf(d, s.key) > 0 && <span key={s.key} data-bar="" className={cn('min-w-[2px] last:rounded-r-[4px]', grouped ? 'h-1.5 rounded-r-[3px]' : 'h-3')} style={{ width: `${(valueOf(d, s.key) / scale.max) * 100}%`, background: segment(d, s) }} />)}
              </span>
              {p.values !== false && <span className="text-right text-[13px] text-primary tabular">{format(total(d))}</span>}
            </div>
          )),
          now && all.length > 1 ? tooltip(pointer ?? barEnd, width, `${((above ? active : active + 1) / n) * 100}%`, above) : null,
        )
      ) : (
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
          <div aria-hidden="true" className="relative text-right text-micro font-normal text-muted tabular" style={{ height }}>
            {ticks.map((t) => (
              <span key={t} className="absolute right-0 -translate-y-1/2 leading-none whitespace-nowrap" style={{ top: `${(1 - t / scale.max) * 100}%` }}>
                {format(t)}
              </span>
            ))}
            {/* Keeps the column as wide as its widest label. */}
            {ticks.map((t) => (
              <span key={t} className="invisible block h-0 overflow-hidden whitespace-nowrap">
                {format(t)}
              </span>
            ))}
          </div>
          {part(
            'plot',
            'div',
            { ...box, ref: plot, className: plotFocusClass, style: { height } },
            ...ticks.map((t) => <div key={`t${t}`} className={cn('absolute inset-x-0 border-t', t === 0 ? 'border-default' : 'border-subtle')} style={{ top: `${(1 - t / scale.max) * 100}%` }} />),
            <div key="bars" className="absolute inset-0 flex items-end">
              {data.map((d, i) => (
                // The whole column is the target, wider than its bar.
                <div key={d.key} {...slot(d, i)} className={cn('relative flex h-full min-w-0 flex-1 items-end justify-center rounded-xs data-active:bg-surface-hover', onSelect && 'cursor-pointer')} style={{ paddingInline: gap / 2 }}>
                  {p.values && total(d) > 0 && !grouped && (
                    <span className="absolute text-micro whitespace-nowrap text-secondary tabular" style={{ bottom: `calc(${(total(d) / scale.max) * 100}% + 2px)` }}>
                      {format(total(d))}
                    </span>
                  )}
                  {grouped ? (
                    <div className="flex h-full w-full max-w-16 items-end justify-center gap-[2px]">
                      {shown.map((s) => (
                        <div key={s.key} className="max-w-5 min-w-0 flex-1 rounded-t-[4px]" style={{ height: valueOf(d, s.key) ? `max(${(valueOf(d, s.key) / scale.max) * 100}%, 2px)` : 0, background: segment(d, s) }} />
                      ))}
                    </div>
                  ) : (
                    total(d) > 0 && (
                      <div className="flex w-full max-w-7 flex-col-reverse gap-[2px] overflow-hidden rounded-t-[4px]" style={{ height: `max(${Math.min(1, total(d) / scale.max) * 100}%, 3px)` }}>
                        {shown.map((s) => valueOf(d, s.key) > 0 && <div key={s.key} className="min-h-[2px] w-full" style={{ flexGrow: valueOf(d, s.key), flexBasis: 0, background: segment(d, s) }} />)}
                      </div>
                    )
                  )}
                </div>
              ))}
            </div>,
            now ? tooltip(((active + 0.5) / n) * width, width) : null,
          )}
          <div />
          <div aria-hidden="true" className="relative mt-1.5 h-3.5 text-micro font-normal text-muted tabular">
            {data.map((d, i) =>
              (n - 1 - i) % every === 0 ? (
                <span key={d.key} className={cn('absolute top-0 whitespace-nowrap', every > 1 && i === 0 ? '' : every > 1 && i === n - 1 ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: every > 1 && i === 0 ? 0 : every > 1 && i === n - 1 ? '100%' : `${((i + 0.5) / n) * 100}%` }}>
                  {d.label}
                </span>
              ) : null,
            )}
          </div>
        </div>
      )}
    </ChartFrame>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    BarChart: ComponentTheme<BarChartProps, ChartPart>
  }
}
