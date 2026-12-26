import * as React from 'react'
import { cn } from '../core/cn.js'
import { formatCount } from '../core/format.js'
import { splitParts, useComponentProps, useParts, useThemeClasses } from '../theme/parts.js'
import { cssColor, foldOther, seriesColor, type ChartColor } from './colors.js'
import { ChartFrame, ChartKey, type ChartFrameProps, type ChartPart } from './frame.js'

export interface SparklineProps extends Omit<React.ComponentProps<'span'>, 'children'> {
  /** What it shows, in words, such as "Requests in the last hour, 120 now". */
  label: string
  /** null is a gap. */
  values: readonly (number | null | undefined)[]
  color?: ChartColor
  /** A soft fill below the line. */
  area?: boolean
  /** A dot on the last value (default true). */
  dot?: boolean
  min?: number
  max?: number
  /** In px (default 24); the width is that of its box. */
  height?: number
}

/** Sparkline is the shape of a series, beside the number it belongs to. */
export function Sparkline(given: SparklineProps) {
  const { label, values, color = 'chart-1', area, dot = true, min, max, height = 24, className, style, ...rest } = useComponentProps('Sparkline', given)
  const themed = useThemeClasses('Sparkline')
  const known = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  const lo = min ?? Math.min(...known)
  const hi = max ?? Math.max(...known)
  const x = (i: number) => (values.length < 2 ? 50 : (i / (values.length - 1)) * 100)
  const y = (v: number) => (hi === lo ? 50 : 100 - ((v - lo) / (hi - lo)) * 100)
  const runs: [number, number][][] = [[]]
  values.forEach((v, i) => (typeof v === 'number' && Number.isFinite(v) ? runs.at(-1)!.push([x(i), y(v)]) : runs.at(-1)!.length && runs.push([])))
  const line = (r: [number, number][]) => r.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(2)} ${b.toFixed(2)}`).join('')
  const last = typeof values.at(-1) === 'number' ? values.at(-1)! : undefined
  const c = cssColor(color)
  return (
    <span role="img" aria-label={label} data-part="root" className={cn('relative inline-block w-24 px-[3px] py-[3px] align-middle', themed, className)} style={{ height, ...style }} {...rest}>
      <span className="relative block size-full">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          {runs.map((r, i) =>
            r.length === 0 ? null : (
              <React.Fragment key={i}>
                {area && r.length > 1 && <path d={`${line(r)}L${r.at(-1)![0]} 100L${r[0]![0]} 100Z`} fill={c} opacity={0.14} />}
                {/* A single value has no line: a round cap makes it a dot. */}
                <path d={r.length === 1 ? `${line(r)}h0.01` : line(r)} fill="none" stroke={c} strokeWidth={r.length === 1 ? 3 : 1.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </React.Fragment>
            ),
          )}
        </svg>
        {dot && last !== undefined && <span className="absolute size-1.5 -translate-1/2 rounded-full" style={{ left: `${x(values.length - 1)}%`, top: `${y(last)}%`, background: c }} />}
      </span>
    </span>
  )
}

export interface DonutItem {
  label: string
  value: number
  color?: ChartColor
}

export interface DonutProps extends Omit<ChartFrameProps, 'height' | 'tableView'> {
  data: readonly DonutItem[] | undefined
  format?: (n: number) => string
  /** In the middle (default: the total). */
  center?: React.ReactNode
  /** Diameter in px. */
  size?: number
  /** More parts than this are added up as "Other" (at most 7). */
  maxItems?: number
}

/** Donut shows parts of a whole, with every number in the list beside it. For more than a few parts use a horizontal BarChart. */
export function Donut(given: DonutProps) {
  const [custom, p] = splitParts(useComponentProps('Donut', given))
  const part = useParts<ChartPart, object>('Donut', custom)
  const { data = [], format = formatCount, size = 128, maxItems = 7 } = p
  const [active, setActive] = React.useState(-1)
  const items = foldOther<DonutItem>(data.filter((d) => d.value > 0), Math.min(7, maxItems)).map((d, i) => ({ ...d, color: d.color ?? seriesColor(i) }))
  const total = items.reduce((n, d) => n + d.value, 0)
  const width = 14
  const r = (size - width) / 2
  const round = 2 * Math.PI * r
  const starts = items.map((_, i) => items.slice(0, i).reduce((n, d) => n + d.value, 0))
  const gap = items.length > 1 ? 2 : 0
  return (
    <ChartFrame part={part} frame={{ ...p, height: size }} isEmpty={total === 0}>
      {part(
        'plot',
        'div',
        { className: 'flex flex-wrap items-center gap-x-5 gap-y-3', onPointerLeave: () => setActive(-1) },
        <div className="relative shrink-0" style={{ width: size, height: size }}>
          <svg aria-hidden="true" width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
            {items.map((d, i) => {
              const length = (d.value / total) * round
              return <circle key={d.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={cssColor(d.color)} strokeWidth={width} strokeDasharray={`${Math.max(1, length - gap)} ${round}`} strokeDashoffset={-(starts[i]! / total) * round} opacity={active >= 0 && active !== i ? 0.35 : 1} onPointerEnter={() => setActive(i)} className="transition-opacity" />
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            {p.center ?? (
              <>
                <span className="text-[17px] font-semibold text-primary">{format(total)}</span>
                <span className="text-micro font-normal text-muted">Total</span>
              </>
            )}
          </div>
        </div>,
        part(
          'legend',
          'ul',
          { 'aria-label': p.label ?? (typeof p.title === 'string' ? p.title : 'Parts'), className: 'min-w-40 flex-1 text-[13px]' },
          ...items.map((d, i) => (
            <li key={d.label} data-active={active === i || undefined} onPointerEnter={() => setActive(i)} className="flex min-h-6 items-center gap-2 rounded-xs px-1 data-active:bg-surface-hover">
              <ChartKey color={d.color} />
              <span className="min-w-0 flex-1 truncate text-secondary">{d.label}</span>
              <span className="text-primary tabular">{format(d.value)}</span>
              <span className="w-10 text-right text-muted tabular">{percent(d.value / total)}</span>
            </li>
          )),
        ),
      )}
    </ChartFrame>
  )
}

const percent = (f: number) => (f > 0 && f < 0.01 ? '<1%' : `${Math.round(f * 100)}%`)

export interface GaugeThreshold {
  /** From this value on. */
  from: number
  color: ChartColor
  /** Said with the value, so that the colour is not the only sign, such as "High". */
  label?: string
}

export interface GaugeProps extends Omit<React.ComponentProps<'div'>, 'color' | 'children'> {
  label: string
  value: number | null | undefined
  min?: number
  max?: number
  color?: ChartColor
  thresholds?: readonly GaugeThreshold[]
  format?: (n: number) => string
  /** Shows the label (default true). */
  showLabel?: boolean
}

function reading({ value, min = 0, max = 100, color = 'accent', thresholds = [], format = (n: number) => `${formatCount(Math.round(n * 10) / 10)}${max === 100 && min === 0 ? '%' : ''}` }: GaugeProps) {
  const known = typeof value === 'number' && Number.isFinite(value)
  const at = known ? [...thresholds].sort((a, b) => a.from - b.from).findLast((t) => value >= t.from) : undefined
  const part = known && max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0
  const text = known ? format(value) : '–'
  return { known, part, text, state: at?.label, color: cssColor(at?.color ?? color), aria: { role: 'meter', 'aria-valuemin': min, 'aria-valuemax': max, 'aria-valuenow': known ? Math.min(max, Math.max(min, value)) : min, 'aria-valuetext': known ? [text, at?.label].filter(Boolean).join(', ') : 'Unknown' } }
}
const omit = ({ label: _l, value: _v, min: _i, max: _a, color: _c, thresholds: _t, format: _f, showLabel: _s, ...rest }: GaugeProps) => rest

/** Gauge is one value on a scale, as a half circle. */
export function Gauge(given: GaugeProps & { /** Width in px. */ size?: number }) {
  const { size = 136, ...props } = useComponentProps('Gauge', given)
  const themed = useThemeClasses('Gauge')
  const g = reading(props)
  const { className, ...rest } = omit(props)
  const w = 10
  const r = (size - w) / 2
  const arc = `M ${w / 2} ${size / 2} A ${r} ${r} 0 0 1 ${size - w / 2} ${size / 2}`
  return (
    <div data-part="root" className={cn('inline-flex flex-col items-center', themed, className)} {...rest}>
      <div {...g.aria} aria-label={props.label} className="relative" style={{ width: size, height: size / 2 + w / 2 }}>
        <svg aria-hidden="true" width={size} height={size / 2 + w / 2} fill="none" strokeWidth={w} strokeLinecap="round">
          <path d={arc} stroke="var(--border-default)" />
          {g.known && g.part > 0 && <path d={arc} stroke={g.color} pathLength={100} strokeDasharray={`${g.part * 100} 200`} />}
        </svg>
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 text-center text-[19px] leading-6 font-semibold text-primary">
          {g.text}
        </span>
      </div>
      {props.showLabel !== false && <span className="mt-1 text-[13px] text-secondary">{props.label}</span>}
      {g.state && <span className="text-meta font-normal text-muted">{g.state}</span>}
    </div>
  )
}

/** MeterBar is one value on a scale, as a bar: disk use, a quota. For the progress of a task use Progress. */
export function MeterBar(given: GaugeProps) {
  const props = useComponentProps('MeterBar', given)
  const themed = useThemeClasses('MeterBar')
  const g = reading(props)
  const { className, ...rest } = omit(props)
  return (
    <div data-part="root" className={cn('min-w-0', themed, className)} {...rest}>
      {props.showLabel !== false && (
        <div aria-hidden="true" className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
          <span className="truncate text-secondary">{props.label}</span>
          <span className="whitespace-nowrap text-primary tabular">
            {g.state && <span className="mr-1.5 text-meta font-normal text-muted">{g.state}</span>}
            {g.text}
          </span>
        </div>
      )}
      <div {...g.aria} aria-label={props.label} className="h-1.5 overflow-hidden rounded-full bg-elevated-hover">
        {g.known && <div className="h-full rounded-full transition-[width]" style={{ width: `${g.part * 100}%`, minWidth: g.part > 0 ? 4 : 0, background: g.color }} />}
      </div>
    </div>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Sparkline: ComponentTheme<SparklineProps, 'root'>
    Donut: ComponentTheme<DonutProps, ChartPart>
    Gauge: ComponentTheme<GaugeProps, 'root'>
    MeterBar: ComponentTheme<GaugeProps, 'root'>
  }
}
