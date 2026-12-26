/** The categorical slots in their fixed order. Give a series the same one in every chart; past seven, fold the rest into "Other". */
export const SERIES_COLORS = ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5', 'chart-6', 'chart-7'] as const

/** A token, or any CSS colour, such as 'var(--my-token)'. Keep success, warning and danger for states. */
export type ChartColor = (typeof SERIES_COLORS)[number] | 'chart-other' | 'chart-band' | 'chart-axis' | 'chart-grid' | 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'muted' | (string & {})

const TOKENS: Record<string, string> = { accent: '--accent-primary', success: '--accent-success', warning: '--accent-warning', danger: '--accent-danger', info: '--accent-info', muted: '--text-muted' }

/** cssColor writes a chart colour for CSS and SVG. */
export function cssColor(c: ChartColor): string {
  if (TOKENS[c]) return `var(${TOKENS[c]})`
  return /^chart-(\d+|other|band|axis|grid)$/.test(c) ? `var(--${c})` : c
}

/** seriesColor is the colour of the nth series; what is past the slots is "other", never a slot again. */
export const seriesColor = (index: number): ChartColor => SERIES_COLORS[index] ?? 'chart-other'

/** foldOther keeps the largest items and adds up the rest as "Other", in the order they came. */
export function foldOther<T extends { label: string; value: number }>(items: readonly T[], max: number = SERIES_COLORS.length, label = 'Other'): (T | { label: string; value: number; color: ChartColor })[] {
  if (items.length <= max) return [...items]
  const kept = new Set([...items].sort((a, b) => b.value - a.value).slice(0, max))
  const rest = items.filter((i) => !kept.has(i)).reduce((n, i) => n + i.value, 0)
  return [...items.filter((i) => kept.has(i)), { label, value: rest, color: 'chart-other' }]
}

/** niceScale is an axis from 0 to a round number at or above `max`, with about `count` steps. */
export function niceScale(max: number, count = 4): { max: number; ticks: number[] } {
  if (!(max > 0) || !Number.isFinite(max)) return { max: 1, ticks: [0, 1] }
  const rough = max / count
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough * 0.999)!
  const n = Math.ceil(max / step - 1e-9)
  const round = (v: number) => Number(v.toPrecision(12))
  return { max: round(n * step), ticks: Array.from({ length: n + 1 }, (_, i) => round(i * step)) }
}
