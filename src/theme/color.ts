/** Colour arithmetic for derived brand colours: OKLCH for even steps, WCAG luminance for contrast. */

export interface RGB {
  r: number
  g: number
  b: number
}

const clamp = (n: number) => Math.min(1, Math.max(0, n))
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const fromLinear = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)

/** parseColor reads #rgb, #rrggbb, rgb() and oklch(); channels are 0 to 1. Alpha is ignored. */
export function parseColor(text: string): RGB {
  const s = text.trim().toLowerCase()
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s)?.[1]
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex
    const n = parseInt(full, 16)
    return { r: (n >> 16) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 }
  }
  const args = /^(rgba?|oklch)\(([^)]+)\)$/.exec(s)
  if (args) {
    const v = args[2]!.split('/')[0]!.split(/[\s,]+/).filter(Boolean)
    const num = (i: number, percent = 1) => (v[i]?.endsWith('%') ? (parseFloat(v[i]!) / 100) * percent : parseFloat(v[i] ?? '0'))
    if (args[1] === 'oklch') return oklchToRgb(num(0), num(1, 0.4), num(2))
    return { r: clamp(num(0, 255) / 255), g: clamp(num(1, 255) / 255), b: clamp(num(2, 255) / 255) }
  }
  throw new Error(`ts-x-ui: cannot read the colour "${text}"; use #rrggbb, rgb() or oklch()`)
}

export function toHex({ r, g, b }: RGB): string {
  return `#${[r, g, b].map((c) => Math.round(clamp(c) * 255).toString(16).padStart(2, '0')).join('')}`
}

export function rgbToOklch(c: RGB): { l: number; c: number; h: number } {
  const [r, g, b] = [toLinear(c.r), toLinear(c.g), toLinear(c.b)]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 }
}

function convert(L: number, C: number, H: number): RGB {
  const a = C * Math.cos((H * Math.PI) / 180)
  const b = C * Math.sin((H * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return {
    r: fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  }
}

const inGamut = (c: RGB) => [c.r, c.g, c.b].every((v) => v >= -0.0005 && v <= 1.0005)

/** oklchToRgb lowers the chroma until the colour exists in sRGB, which keeps lightness and hue. */
export function oklchToRgb(l: number, c: number, h: number): RGB {
  let lo = 0
  let hi = c
  let out = convert(l, c, h)
  if (!inGamut(out)) {
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2
      if (inGamut(convert(l, mid, h))) lo = mid
      else hi = mid
    }
    out = convert(l, lo, h)
  }
  return { r: clamp(out.r), g: clamp(out.g), b: clamp(out.b) }
}

export const luminance = (c: RGB) => 0.2126 * toLinear(c.r) + 0.7152 * toLinear(c.g) + 0.0722 * toLinear(c.b)

/** contrast is the WCAG contrast ratio of two opaque colours. */
export function contrast(a: string | RGB, b: string | RGB): number {
  const la = luminance(typeof a === 'string' ? parseColor(a) : a)
  const lb = luminance(typeof b === 'string' ? parseColor(b) : b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** mix lays `top` with the given opacity on `bottom`. */
export const mix = (top: RGB, bottom: RGB, alpha: number): RGB => ({
  r: top.r * alpha + bottom.r * (1 - alpha),
  g: top.g * alpha + bottom.g * (1 - alpha),
  b: top.b * alpha + bottom.b * (1 - alpha),
})

/** withContrast changes the lightness of a colour, up or down, until `ok` accepts it. */
export function withContrast(color: RGB, direction: 1 | -1, ok: (c: RGB) => boolean): RGB {
  const { l, c, h } = rgbToOklch(color)
  let last = color
  for (let step = l; step >= 0 && step <= 1; step += direction * 0.005) {
    last = oklchToRgb(step, c, h)
    if (ok(last)) return last
  }
  return last
}

/** colorScale makes steps 50 to 950 of a hue from one colour, which becomes the nearest step's neighbour. */
export function colorScale(color: string): Record<string, string> {
  const { c, h } = rgbToOklch(parseColor(color))
  const steps: [string, number, number][] = [['50', 0.97, 0.12], ['100', 0.935, 0.22], ['200', 0.88, 0.4], ['300', 0.8, 0.65], ['400', 0.7, 0.9], ['500', 0.61, 1], ['600', 0.54, 1], ['700', 0.47, 0.9], ['800', 0.4, 0.75], ['900', 0.34, 0.6], ['950', 0.25, 0.42]]
  return Object.fromEntries(steps.map(([name, l, share]) => [name, toHex(oklchToRgb(l, c * share, h))]))
}
