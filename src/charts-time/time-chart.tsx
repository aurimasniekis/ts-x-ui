import * as React from 'react'
import uPlot from 'uplot'
import { cn } from '../core/cn.js'
import { timeFormatIn } from '../core/format.js'
import { zoneFormat } from '../core/time-zone.js'
import { DAY, instantOf, keyAt, MINUTE, zoned } from '../core/zoned.js'
import { useTimeZone } from '../components/time-zone.js'
import { Button } from '../components/button.js'
import { useControlled } from '../hooks/index.js'
import { cssColor, seriesColor, type ChartColor } from '../charts/colors.js'
import { ChartFrame, ChartLegend, ChartTooltip, plotFocusClass, stepIndex, type ChartFrameProps, type ChartLegendItem, type ChartPart, type ChartReading } from '../charts/frame.js'
import { splitParts, useComponentProps, useParts } from '../theme/parts.js'
import { zoneTicks } from '../core/ticks.js'

type Value = number | null | undefined

export interface TimeSeries {
  label: string
  /** One value per time. null is a gap: never 0, and no line across it. */
  values: readonly Value[]
  /** Default: the slot of its place. */
  color?: ChartColor
  /** `band` is an edge of a band: neither drawn nor listed. */
  kind?: 'line' | 'area' | 'bars' | 'step' | 'band'
  dashed?: boolean
  /** Line width in px (default 2). */
  width?: number
  /** Below a line, or of bars. */
  fill?: ChartColor
  hidden?: boolean
  format?: (v: Value) => string
  /** After the label, such as "from Open-Meteo". */
  note?: string
}

export interface TimeBand {
  /** Places in `series` of the two edges. */
  upper: number
  lower: number
  color?: ChartColor
}

/** A line across the chart at a value. It does not stretch the axis; use yMax for that. */
export interface TimeThreshold {
  value: number
  label?: string
  color?: ChartColor
}

/** Something that happened: a line at a time, or a shaded range with `to`. */
export interface TimeAnnotation {
  /** In ms. */
  at: number
  to?: number
  label: string
  color?: ChartColor
}

export interface TimeRange {
  from: number
  to: number
}

export interface TimeChartReading {
  time: number
  index: number
  rows: ChartReading[]
  annotations: TimeAnnotation[]
}

export interface TimeChartProps extends ChartFrameProps {
  /** In ms, ascending. undefined while loading. */
  times: readonly number[] | undefined
  /** All on one axis: give another unit a chart of its own. */
  series: readonly TimeSeries[]
  bands?: readonly TimeBand[]
  thresholds?: readonly TimeThreshold[]
  annotations?: readonly TimeAnnotation[]
  unit?: string
  yMin?: number
  yMax?: number
  /** The least the y axis spans, so that a small change does not look large. */
  yMinSpan?: number
  /** Time shown, also where there is no data (default: that of the data). */
  range?: TimeRange
  /** IANA zone for the times and the places of the ticks. Default: the one of `TimeZoneProvider` or the server, else the browser's. */
  timeZone?: string
  formatValue?: (v: Value) => string
  formatTime?: (ms: number) => string
  formatTick?: (ms: number, spanMs: number) => string
  /** Charts with the same key share their cursor. */
  syncKey?: string
  /** A line at the present time. */
  showNow?: boolean
  /** Dragging, and + and −, show a shorter time (default true). */
  zoomable?: boolean
  zoom?: TimeRange | null
  onZoomChange?: (zoom: TimeRange | null) => void
  /** The place in `times` under the cursor. */
  onCursor?: (index: number | null) => void
  /** Shown from two series on; true always, false never. */
  legend?: boolean
  /** Legend entries hide and show their series (default true). */
  toggle?: boolean
  renderTooltip?: (reading: TimeChartReading) => React.ReactNode
  renderLegend?: (items: ChartLegendItem[], toggle: (index: number) => void) => React.ReactNode
  /** Changes the options before uPlot gets them. Keep it stable. */
  options?: (o: uPlot.Options) => uPlot.Options
  /** The uPlot instance, whenever one is made. */
  onPlot?: (u: uPlot) => void
}

const HM = { hour: '2-digit', minute: '2-digit' } as const
const HMS = { hour: '2-digit', minute: '2-digit', second: '2-digit' } as const
const DM = { day: 'numeric', month: 'short' } as const
const MY = { month: 'short', year: 'numeric' } as const

/** A tick at midnight, or where the clocks of the zone skip it, at the start of the day. */
function startsDay(ms: number, zone: string | undefined): boolean {
  if (zone === undefined) {
    const d = new Date(ms)
    return d.getHours() === 0 && d.getMinutes() === 0
  }
  const { h, min } = zoned(ms, zone)
  return (h === 0 && min === 0) || Math.floor(ms / MINUTE) * MINUTE === instantOf(keyAt(ms, zone), 0, zone)
}

/** formatTimeTick writes a tick as short as the span of the axis allows, in a zone or in the browser's. */
export function formatTimeTick(ms: number, span: number, timeZone?: string): string {
  const zone = timeFormatIn(timeZone).timeZone
  const write = (o: Intl.DateTimeFormatOptions) => zoneFormat(zone, o).format(ms)
  if (span < 5 * MINUTE) return write(HMS)
  if (span <= 2 * DAY) return write(startsDay(ms, zone) ? DM : HM)
  return write(span < 300 * DAY ? DM : MY)
}

const known = (v: Value): v is number => typeof v === 'number' && Number.isFinite(v)
const defaultFormat = (unit?: string) => (v: Value) => (known(v) ? `${v.toLocaleString('en-GB', { maximumFractionDigits: Math.abs(v) < 10 ? 2 : Math.abs(v) < 100 ? 1 : 0 })}${unit ? ` ${unit}` : ''}` : '–')

/** isolated lists the points without a known neighbour, which a line cannot show. */
const isolated: uPlot.Series.Points.Filter = (u, i) => {
  const ys = u.data[i]!
  const out: number[] = []
  for (let k = 0; k < ys.length; k++) if (ys[k] != null && ys[k - 1] == null && ys[k + 1] == null) out.push(k)
  return out
}

/** resolver reads colours as they are at `el`, so that a nested theme counts. Canvas knows no variables. */
function resolver(el: HTMLElement) {
  const probe = document.createElement('span')
  probe.hidden = true
  el.append(probe)
  const cache = new Map<string, string>()
  const read = (c: ChartColor) => {
    if (!cache.has(c)) {
      probe.style.color = ''
      probe.style.color = cssColor(c)
      cache.set(c, getComputedStyle(probe).color || '#888')
    }
    return cache.get(c)!
  }
  return { read, done: () => probe.remove() }
}

/** useRepaint counts up when a theme around the element changes. */
function useRepaint(ref: React.RefObject<HTMLElement | null>, mounted: boolean) {
  const [n, setN] = React.useState(0)
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    const look = () => {
      const s = getComputedStyle(el)
      return ['--chart-1', '--chart-2', '--chart-axis', '--chart-grid', '--accent-primary'].map((v) => s.getPropertyValue(v)).join() + s.colorScheme
    }
    let now = look()
    const mo = new MutationObserver(() => {
      const next = look()
      if (next !== now) setN((k) => k + 1)
      now = next
    })
    for (let e: Element | null = el.parentElement; e; e = e.parentElement) if (e === document.documentElement || e.hasAttribute('data-theme')) mo.observe(e, { attributes: true, attributeFilter: ['data-theme', 'style', 'class'] })
    return () => mo.disconnect()
  }, [ref, mounted])
  return n
}

interface Overlay {
  thresholds: readonly TimeThreshold[]
  annotations: readonly TimeAnnotation[]
  showNow: boolean | undefined
}

/** overlays draws the ranges below the data, and lines with their labels above it. */
function overlays(get: () => Overlay, color: (c: ChartColor) => string): uPlot.Plugin {
  const clipped = (u: uPlot, draw: (ctx: CanvasRenderingContext2D, px: number) => void) => {
    const { ctx, bbox } = u
    ctx.save()
    ctx.beginPath()
    ctx.rect(bbox.left, bbox.top, bbox.width, bbox.height)
    ctx.clip()
    draw(ctx, uPlot.pxRatio)
    ctx.restore()
  }
  const line = (ctx: CanvasRenderingContext2D, px: number, from: [number, number], to: [number, number], stroke: string, dash: number[]) => {
    ctx.strokeStyle = stroke
    ctx.lineWidth = px
    ctx.setLineDash(dash.map((d) => d * px))
    ctx.beginPath()
    ctx.moveTo(...from)
    ctx.lineTo(...to)
    ctx.stroke()
  }
  const label = (ctx: CanvasRenderingContext2D, px: number, text: string, x: number, y: number, align: CanvasTextAlign) => {
    ctx.font = `${11 * px}px ${font(ctx.canvas)}`
    ctx.textAlign = align
    ctx.textBaseline = 'alphabetic'
    // A halo in the colour of the surface keeps the text readable over a line.
    ctx.strokeStyle = color('var(--bg-surface)')
    ctx.lineWidth = 3 * px
    ctx.setLineDash([])
    ctx.strokeText(text, x, y)
    ctx.fillStyle = color('var(--text-secondary)')
    ctx.fillText(text, x, y)
  }
  return {
    hooks: {
      drawClear: (u) =>
        clipped(u, (ctx) => {
          for (const a of get().annotations) {
            if (a.to === undefined) continue
            const [x0, x1] = [u.valToPos(a.at, 'x', true), u.valToPos(a.to, 'x', true)]
            ctx.globalAlpha = 0.12
            ctx.fillStyle = color(a.color ?? 'muted')
            ctx.fillRect(x0, u.bbox.top, x1 - x0, u.bbox.height)
          }
        }),
      draw: (u) =>
        clipped(u, (ctx, px) => {
          const { left, top, width, height } = u.bbox
          const { thresholds, annotations, showNow } = get()
          for (const t of thresholds) {
            const y = Math.round(u.valToPos(t.value, 'y', true))
            line(ctx, px, [left, y], [left + width, y], color(t.color ?? 'danger'), [5, 4])
            if (t.label) label(ctx, px, t.label, left + width - 4 * px, y > top + 16 * px ? y - 4 * px : y + 13 * px, 'right')
          }
          for (const a of annotations) {
            const x = Math.round(u.valToPos(a.at, 'x', true))
            if (a.to === undefined) line(ctx, px, [x, top], [x, top + height], color(a.color ?? 'muted'), [])
            const right = x > left + width * 0.8
            label(ctx, px, a.label, Math.max(x, left) + (right ? -4 : 4) * px, top + 11 * px, right ? 'right' : 'left')
          }
          if (showNow) {
            const x = Math.round(u.valToPos(Date.now(), 'x', true))
            line(ctx, px, [x, top], [x, top + height], color('chart-axis'), [3, 3])
          }
        }),
    },
  }
}

const font = (el: Element) => getComputedStyle(el).fontFamily || 'sans-serif'
const NOWHERE = { left: -10, top: -10 }
/** How to zoom each plot, for the others with its syncKey. */
const zooms = new WeakMap<uPlot, (z: TimeRange | null) => void>()

/** TimeChart draws series over time on a canvas, for thousands of points. Its stylesheet comes with the library's. */
export function TimeChart(given: TimeChartProps) {
  const [custom, p] = splitParts(useComponentProps('TimeChart', given))
  const part = useParts<ChartPart, object>('TimeChart', custom)
  const { times, series, bands, thresholds = [], annotations = [], height = 180, unit, yMin, yMax, yMinSpan, range, syncKey, showNow, zoomable = true, options } = p
  const zone = useTimeZone(p.timeZone)
  // The exact form names a zone that is not the browser's, and tells a repeated hour apart.
  const formatTime = p.formatTime ?? timeFormatIn(zone).formatExact
  const fmt = p.formatValue ?? defaultFormat(unit)
  const [zoom, setOwnZoom] = useControlled<TimeRange | null>({ value: p.zoom, defaultValue: null, onChange: p.onZoomChange })
  const [toggled, setToggled] = React.useState<Readonly<Record<string, boolean>>>({})
  const [cursor, setCursor] = React.useState<{ idx: number; x: number; width: number } | null>(null)

  const list = React.useMemo(() => series.map((s, i) => ({ ...s, color: s.color ?? seriesColor(series.slice(0, i).filter((x) => x.kind !== 'band').length), hidden: toggled[s.label] ?? s.hidden ?? false })), [series, toggled])
  const data = React.useMemo(() => [times ?? [], ...series.map((s) => (times ?? []).map((_, i) => (known(s.values[i]) ? s.values[i] : null)))] as unknown as uPlot.AlignedData, [times, series])
  const isEmpty = !times?.length || !series.some((s) => s.values.some(known))
  const ready = !p.loading && !isEmpty

  const el = React.useRef<HTMLDivElement | null>(null)
  const plot = React.useRef<uPlot | null>(null)
  // The table view takes the element away, so its coming and going is state.
  const [mounted, setMounted] = React.useState(false)
  const attach = React.useCallback((node: HTMLDivElement | null) => {
    el.current = node
    setMounted(!!node)
  }, [])
  const paint = useRepaint(el, mounted)
  const setZoom = (z: TimeRange | null) => {
    setOwnZoom(z)
    if (syncKey) for (const u of uPlot.sync(syncKey).plots) if (u !== plot.current) zooms.get(u)?.(z)
  }

  // Bars stand on both sides of their time, so the first and the last need room.
  const room = times && times.length > 1 && series.some((s) => s.kind === 'bars') ? (times.at(-1)! - times[0]!) / (times.length - 1) / 2 : 0
  const full = range ?? (times?.length ? { from: times[0]! - room, to: times.at(-1)! + room } : { from: 0, to: 1 })
  const span = zoom ?? full
  // What the callbacks of uPlot read; they outlive a render.
  const latest = React.useRef({ onCursor: p.onCursor, onPlot: p.onPlot, formatTick: p.formatTick, fmt, setZoom, setOwnZoom, span, data, hidden: list.map((s) => s.hidden), overlay: { thresholds, annotations, showNow } as Overlay })
  React.useLayoutEffect(() => {
    latest.current = { onCursor: p.onCursor, onPlot: p.onPlot, formatTick: p.formatTick, fmt, setZoom, setOwnZoom, span, data, hidden: list.map((s) => s.hidden), overlay: { thresholds, annotations, showNow } }
  })

  // A change of these makes a new plot; numbers, zoom and visibility are changed in place.
  const shape = JSON.stringify([list.map((s) => [s.label, s.color, s.kind, s.dashed, s.width, s.fill]), bands, height, yMin, yMax, yMinSpan, syncKey, zoomable, zone, paint])
  React.useEffect(() => {
    const node = el.current
    if (!node || !mounted) return
    const color = resolver(node)
    const soft = (c: ChartColor) => color.read(`color-mix(in srgb, ${cssColor(c)} 14%, transparent)`)
    const axis = { stroke: color.read('chart-axis'), font: `11px ${font(node)}` }
    const grid = color.read('chart-grid')
    // Without a set zone the axis goes by the browser's, so that its ticks are on the clocks its labels read.
    // uPlot's own count hours, and after a change of the clocks may miss every midnight and with it every date.
    // Undefined when the browser has no usable name for its zone.
    const axisZone = zone ?? timeFormatIn(Intl.DateTimeFormat().resolvedOptions().timeZone).timeZone
    const base: uPlot.Options = {
      width: Math.max(node.clientWidth, 100),
      height,
      ms: 1,
      // For what uPlot writes itself, such as an axis format set through `options`.
      ...(zone && { tzDate: (ms: number) => uPlot.tzDate(new Date(ms), zone) }),
      legend: { show: false },
      padding: [8, 8, 0, 0],
      cursor: {
        y: false,
        drag: { x: zoomable, y: false, setScale: false },
        points: { size: 7, width: 2 },
        // Only the cursor is shared here; zoom is shared by setZoom.
        sync: syncKey ? { key: syncKey, setSeries: false, filters: { pub: (type) => type === 'mousemove' || type === 'mouseleave', sub: () => true } } : undefined,
        bind: {
          dblclick: () => () => {
            latest.current.setZoom(null)
            return null
          },
        },
      },
      scales: {
        x: { time: true, range: () => (latest.current.span.to > latest.current.span.from ? [latest.current.span.from, latest.current.span.to] : [latest.current.span.from - 1000, latest.current.span.to + 1000]) },
        y: {
          range: (_u, min, max) => {
            const any = known(min) && known(max)
            let lo = yMin ?? (any ? min : 0)
            let hi = yMax ?? (any ? max : lo + (yMinSpan ?? 1))
            const missing = (yMinSpan ?? 0) - (hi - lo)
            if (missing > 0) {
              if (yMax === undefined) hi += yMin === undefined ? missing / 2 : missing
              if (yMin === undefined) lo -= yMax === undefined ? missing / 2 : missing
            }
            if (hi <= lo) hi = lo + 1
            const pad = (hi - lo) * 0.08
            return [yMin ?? lo - pad, yMax ?? hi + pad]
          },
        },
      },
      axes: [
        {
          ...axis,
          grid: { show: false },
          ticks: { stroke: grid, size: 4 },
          size: 26,
          gap: 4,
          space: 64,
          ...(axisZone && { splits: (_u: uPlot, _axis: number, min: number, max: number, step: number, space: number) => zoneTicks(min, max, step, space, axisZone) }),
          values: (u, at, _axis, _space, step) => {
            const shown = u.scales.x!.max! - u.scales.x!.min!
            const own = latest.current.formatTick
            if (own) return at.map((v) => own(v, shown))
            // Ticks within a day would all have the same date: then only the start of a day has it.
            // uPlot's own ticks may miss every midnight, so each of them keeps its date.
            const span = step < DAY && axisZone ? Math.min(shown, 2 * DAY) : shown
            return at.map((v) => formatTimeTick(v, span, axisZone))
          },
        },
        {
          ...axis,
          grid: { stroke: grid, width: 1 },
          ticks: { show: false },
          gap: 6,
          space: 28,
          // The unit is in the tooltip and the title; the axis has the numbers.
          values: (_u, at) => at.map((v) => (unit && !p.formatValue ? defaultFormat()(v) : latest.current.fmt(v))),
          size: (_u, texts) => Math.max(28, ...(texts ?? []).map((t) => String(t ?? '').length * 6.4 + 12)),
        },
      ],
      series: [
        {},
        ...list.map((s, i): uPlot.Series => {
          const stroke = color.read(s.color)
          const common = { label: s.label, show: !latest.current.hidden[i] }
          if (s.kind === 'band') return { ...common, stroke: 'transparent', width: 0, points: { show: false } }
          if (s.kind === 'bars') return { ...common, stroke, fill: s.fill ? color.read(s.fill) : stroke, width: 0, paths: uPlot.paths.bars!({ size: [0.7, 28], gap: 2, radius: 0.15 }), points: { show: false } }
          return {
            ...common,
            stroke,
            width: s.width ?? 2,
            dash: s.dashed ? [5, 4] : undefined,
            fill: s.fill ? color.read(s.fill) : s.kind === 'area' ? soft(s.color) : undefined,
            paths: s.kind === 'step' ? uPlot.paths.stepped!({ align: 1 }) : undefined,
            points: { show: true, size: 5, filter: isolated },
            spanGaps: false,
          }
        }),
      ],
      bands: bands?.map((b) => ({ series: [b.upper + 1, b.lower + 1], fill: color.read(b.color ?? 'chart-band') })),
      plugins: [overlays(() => latest.current.overlay, color.read)],
      hooks: {
        setCursor: [
          (u) => {
            const idx = u.cursor.idx
            const off = idx === null || idx === undefined || (u.cursor.left ?? -1) < 0
            const x = off ? 0 : Math.round(u.valToPos(u.data[0][idx]!, 'x') + u.bbox.left / uPlot.pxRatio)
            setCursor((old) => (off ? null : old?.idx === idx && old.x === x ? old : { idx, x, width: u.width }))
          },
        ],
        setSelect: [
          (u) => {
            const { left, width } = u.select
            if (width < 8) return
            u.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false)
            latest.current.setZoom({ from: Math.round(u.posToVal(left, 'x')), to: Math.round(u.posToVal(left + width, 'x')) })
          },
        ],
      },
    }
    const u = new uPlot(options ? options(base) : base, latest.current.data, node)
    plot.current = u
    zooms.set(u, (z) => latest.current.setOwnZoom(z))
    latest.current.onPlot?.(u)
    const ro = new ResizeObserver(() => {
      const w = node.clientWidth
      if (w > 0 && w !== u.width) u.setSize({ width: w, height })
    })
    ro.observe(node)
    return () => {
      ro.disconnect()
      u.destroy()
      color.done()
      plot.current = null
      setCursor(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shape` stands for the options
  }, [shape, mounted, options])

  // The x range comes from `span`, so setting the data applies a new zoom or range too.
  React.useEffect(() => {
    plot.current?.setData(data)
  }, [data, span.from, span.to])
  const drawn = JSON.stringify([thresholds, annotations, showNow])
  React.useEffect(() => {
    plot.current?.redraw(false)
  }, [drawn])
  React.useEffect(() => {
    const u = plot.current
    list.forEach((s, i) => u?.series[i + 1] && u.series[i + 1]!.show === s.hidden && u.setSeries(i + 1, { show: !s.hidden }))
  }, [list])

  const index = cursor && times && cursor.idx < times.length ? cursor.idx : null
  React.useEffect(() => {
    latest.current.onCursor?.(index)
  }, [index])

  const readings = (idx: number): ChartReading[] =>
    list.flatMap((s, i) => (s.kind === 'band' || s.hidden ? [] : [{ label: s.label, note: s.note, color: s.color, dashed: s.dashed, mark: s.kind === 'bars' ? ('fill' as const) : ('line' as const), text: (s.format ?? fmt)(data[i + 1]![idx]) }]))
  // An event belongs to the reading nearest to it.
  const eventsAt = (idx: number) => {
    const t = times![idx]!
    const from = idx ? (times![idx - 1]! + t) / 2 : -Infinity
    const to = idx < times!.length - 1 ? (times![idx + 1]! + t) / 2 : Infinity
    return annotations.filter((a) => (a.to === undefined ? a.at >= from && a.at < to : a.at <= t && a.to >= t))
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    const u = plot.current
    if (!u || !times) return
    if (e.key === 'Escape') return u.setCursor(NOWHERE)
    if (zoomable && ['+', '=', '-', '0'].includes(e.key) && !e.metaKey && !e.ctrlKey) {
      e.preventDefault()
      if (e.key === '0') return setZoom(null)
      const middle = index === null ? (span.from + span.to) / 2 : times[index]!
      const half = ((span.to - span.from) * (e.key === '-' ? 2 : 0.5)) / 2
      const next = { from: Math.round(Math.max(full.from, middle - half)), to: Math.round(Math.min(full.to, middle + half)) }
      return setZoom(next.from <= full.from && next.to >= full.to ? null : next.to > next.from ? next : span)
    }
    // Only what is in view is read.
    const first = Math.max(0, times.findIndex((t) => t >= span.from))
    const last = times.findLastIndex((t) => t <= span.to)
    const next = stepIndex(e.key, index === null ? -1 : index - first, last - first + 1)
    if (next === undefined) return
    e.preventDefault()
    u.setCursor({ left: u.valToPos(times[first + next]!, 'x'), top: u.bbox.height / uPlot.pxRatio / 2 })
  }

  const items = list.map((s, i) => ({ i, item: { label: s.label, color: s.color, note: s.note, dashed: s.dashed, hidden: s.hidden, mark: s.kind === 'bars' ? 'fill' : 'line' } as ChartLegendItem })).filter(({ i }) => list[i]!.kind !== 'band')
  const toggle = (at: number) => {
    const s = list[items[at]!.i]!
    setToggled((old) => ({ ...old, [s.label]: !s.hidden }))
  }
  const legendShown = p.legend ?? items.length > 1
  const legend = legendShown && (p.renderLegend ? p.renderLegend(items.map((x) => x.item), toggle) : part('legend', ChartLegend, { items: items.map((x) => x.item), onToggle: p.toggle === false ? undefined : toggle }))
  const reading = index === null ? undefined : { time: times![index]!, index, rows: readings(index), annotations: eventsAt(index) }
  const events = reading?.annotations.map((a) => a.label) ?? []
  const label = p.label ?? (typeof p.title === 'string' ? p.title : 'Chart over time')

  return (
    <ChartFrame
      part={part}
      frame={{
        ...p,
        label,
        height,
        actions: (
          <>
            {zoom && ready && (
              <Button size="sm" variant="ghost" onClick={() => setZoom(null)}>
                Reset zoom
              </Button>
            )}
            {p.actions}
          </>
        ),
      }}
      legend={legend}
      isEmpty={isEmpty}
      table={() => ({
        head: ['Time', ...items.map((x) => x.item.label)],
        rows: times!.flatMap((t, k) => (t < span.from || t > span.to ? [] : [[formatTime(t), ...items.map(({ i }) => (list[i]!.format ?? fmt)(data[i + 1]![k]))]])),
      })}
    >
      {part(
        'plot',
        'div',
        {
          // The cursor moves through time like a slider; its value is what the tooltip shows.
          role: 'slider',
          'aria-label': label,
          'aria-valuemin': 0,
          'aria-valuemax': Math.max(0, (times?.length ?? 0) - 1),
          'aria-valuenow': index ?? 0,
          'aria-valuetext': reading ? [formatTime(reading.time), ...reading.rows.map((r) => `${r.label} ${r.text}`), ...events].join(', ') : `Use the left and right arrow keys to read values${zoomable ? ', plus and minus to zoom' : ''}`,
          tabIndex: 0,
          onKeyDown,
          onBlur: () => plot.current?.setCursor(NOWHERE),
          className: plotFocusClass,
        },
        <div key="plot" ref={attach} aria-hidden="true" className={cn('w-full touch-pan-y', zoomable && '[&_.u-over]:cursor-crosshair')} style={{ height }} />,
        reading && cursor ? (
          <ChartTooltip key="tip" part={part} x={cursor.x} width={cursor.width} title={formatTime(reading.time)} rows={reading.rows} footer={events.length > 0 && <p className="mt-1 border-t border-subtle pt-1 font-normal text-muted">{events.join(', ')}</p>}>
            {p.renderTooltip?.(reading)}
          </ChartTooltip>
        ) : null,
      )}
    </ChartFrame>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    TimeChart: ComponentTheme<TimeChartProps, ChartPart>
  }
}
