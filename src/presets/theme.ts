import { contrast, mix, parseColor, toHex, withContrast, type RGB } from '../theme/color.js'
import { createTheme, type Colors, type Theme } from '../theme/create-theme.js'
import { presets, type ThemePreset } from './data.js'

const white: RGB = { r: 1, g: 1, b: 1 }
const black: RGB = { r: 0, g: 0, b: 0 }
const rgba = ({ r, g, b }: RGB, a: number) => `rgba(${[r, g, b].map((x) => Math.round(x * 255)).join(', ')}, ${a})`

/** presetColors derives the surfaces, borders, text, status and code colours of a preset. Text is moved until it can be read (4.5:1) on every surface. */
export function presetColors({ mode, colors }: ThemePreset): Colors {
  const dark = mode === 'dark'
  const canvas = parseColor(colors.canvas)
  const ink = parseColor(colors.text)
  const surface = dark ? mix(ink, canvas, 0.045) : mix(white, canvas, 0.65)
  const surfaceHover = mix(ink, dark ? surface : canvas, dark ? 0.045 : 0.06)
  const elevated = dark ? mix(ink, canvas, 0.09) : mix(white, canvas, 0.85)
  const elevatedHover = mix(ink, elevated, 0.06)
  const sidebar = mix(dark ? black : ink, canvas, dark ? 0.16 : 0.035)
  const grounds = [canvas, sidebar, surface, surfaceHover, elevated, elevatedHover]
  const readable = (c: RGB, ratio: number, on = grounds) => withContrast(c, dark ? 1 : -1, (x) => on.every((g) => contrast(x, g) >= ratio))
  const text = readable(ink, 7.5)
  const status = (name: 'success' | 'warning' | 'danger' | 'info', color: string): Colors => {
    const base = parseColor(color)
    const alpha = dark ? 0.15 : 0.12
    return { [name]: toHex(base), [`${name}Text`]: toHex(readable(base, 4.6, [...grounds, ...grounds.map((g) => mix(base, g, alpha))])), [`${name}Soft`]: rgba(base, alpha) }
  }
  return {
    canvas: toHex(canvas),
    sidebar: toHex(sidebar),
    surface: toHex(surface),
    surfaceHover: toHex(surfaceHover),
    elevated: toHex(elevated),
    elevatedHover: toHex(elevatedHover),
    borderSubtle: rgba(ink, 0.11),
    border: rgba(ink, 0.18),
    borderStrong: rgba(ink, 0.32),
    text: toHex(text),
    textSecondary: toHex(readable(mix(text, canvas, 0.8), 5.5)),
    textMuted: toHex(readable(mix(text, canvas, 0.62), 4.6)),
    textFaint: toHex(readable(mix(text, canvas, 0.45), 3)),
    syntaxKeyword: toHex(readable(parseColor(colors.accent), 4.6)),
    syntaxString: toHex(readable(parseColor(colors.green), 4.6)),
    syntaxNumber: toHex(readable(parseColor(colors.yellow), 4.6)),
    syntaxProperty: toHex(readable(parseColor(colors.blue), 4.6)),
    syntaxComment: toHex(readable(mix(text, canvas, 0.62), 4.6)),
    syntaxLink: toHex(readable(parseColor(colors.red), 4.6)),
    ...status('success', colors.green),
    ...status('warning', colors.yellow),
    ...status('danger', colors.red),
    ...status('info', colors.blue),
  }
}

const made = new Map<string, Theme>()

/** presetTheme is the theme of a preset, or of its id. Its name is the id. */
export function presetTheme(preset: ThemePreset | string): Theme {
  const p = typeof preset === 'string' ? presets.find((x) => x.id === preset) : preset
  if (!p) throw new Error(`ts-x-ui: there is no theme preset "${String(preset)}"`)
  let theme = typeof preset === 'string' ? made.get(preset) : undefined
  if (!theme) {
    theme = createTheme({ name: p.id, brand: p.colors.accent, [p.mode]: { colors: presetColors(p) } })
    if (typeof preset === 'string') made.set(preset, theme)
  }
  return theme
}
