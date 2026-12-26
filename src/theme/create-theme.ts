import { contrast, mix, parseColor, rgbToOklch, toHex, withContrast, type RGB } from './color.js'
import { colorTokens, dimensionTokens, fontTokens, motionTokens, radiusTokens, shadowTokens, spacingTokens, type ColorToken, type DimensionToken, type SpacingToken, type TextRole } from './tokens.js'
import type { ThemeComponents } from './registry.js'
import type { ClassValue } from '../core/cn.js'

export type Mode = 'dark' | 'light'
export type Density = 'compact' | 'normal' | 'comfortable'

/** CSS variables by name. */
export type Vars = Record<`--${string}`, string>

export type Colors = Partial<Record<ColorToken, string>>

export interface TextStyle {
  size?: string
  lineHeight?: string
  weight?: number | string
  tracking?: string
}

export interface ThemeOptions {
  name: string
  /** Starts from another theme; what is given here wins. */
  extends?: Theme
  /**
   * One colour for the primary actions, links, selection, focus and active
   * navigation. The shades for text and filled buttons are derived so that
   * they stay readable (4.5:1) in each mode.
   */
  brand?: string | Partial<Record<Mode, string>>
  /** Semantic colours of both modes. */
  colors?: Colors
  dark?: { colors?: Colors; tokens?: Vars }
  light?: { colors?: Colors; tokens?: Vars }
  typography?: { sans?: string; mono?: string } & Partial<Record<TextRole, TextStyle>>
  spacing?: Partial<Record<SpacingToken, string>>
  dimensions?: Partial<Record<DimensionToken, string>>
  radius?: Partial<Record<keyof typeof radiusTokens, string>> | 'none' | 'small' | 'default' | 'large'
  shadows?: Partial<Record<keyof typeof shadowTokens, string>>
  motion?: Partial<Record<keyof typeof motionTokens, string>>
  /** Any other CSS variable, of the library or of the application. */
  tokens?: Vars
  /** Defaults, classes and variants of single components. */
  components?: ThemeComponents
}

export interface Theme {
  readonly name: string
  /** Variables of both modes. */
  readonly vars: Vars
  readonly dark: Vars
  readonly light: Vars
  readonly components: ThemeComponents
}

const surfaces = {
  dark: { canvas: '#0F1115', highest: '#212632' },
  light: { canvas: '#EEF0F3', highest: '#FFFFFF' },
}

/** brandColors derives the accent of a mode from one colour. */
export function brandColors(brand: string, mode: Mode, colors: Colors = {}): Required<Pick<Colors, 'accent' | 'accentSolid' | 'accentSolidHover' | 'accentText' | 'accentSoft' | 'textOnAccent'>> {
  const base = parseColor(brand)
  const on = colors.textOnAccent ?? pickOnAccent(base)
  const darkInk = contrast(on, '#000000') < contrast(on, '#ffffff')
  // White text needs a darker fill, dark text a lighter one.
  const solid = withContrast(base, darkInk ? 1 : -1, (c) => contrast(c, on) >= 4.6)
  const hover = withContrast(solid, darkInk ? 1 : -1, (c) => contrast(c, on) >= contrast(solid, on) + 0.6)
  const alpha = mode === 'dark' ? 0.14 : 0.1
  const grounds: RGB[] = [colors.elevated ?? surfaces[mode].highest, colors.canvas ?? surfaces[mode].canvas].flatMap((g) => {
    try {
      return [parseColor(g)]
    } catch {
      return [] // a translucent or computed surface cannot be measured
    }
  })
  const text = withContrast(base, mode === 'dark' ? 1 : -1, (c) => grounds.every((g) => contrast(c, g) >= 4.5 && contrast(c, mix(base, g, alpha)) >= 4.6))
  const { r, g, b } = base
  return {
    accent: toHex(base),
    accentSolid: toHex(solid),
    accentSolidHover: toHex(hover),
    accentText: toHex(text),
    accentSoft: `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${alpha})`,
    textOnAccent: on,
  }
}

/** Light hues such as yellow and lime carry dark text; the rest white. */
const pickOnAccent = (c: RGB) => (rgbToOklch(c).l > 0.74 ? '#111318' : '#FFFFFF')

const radii = {
  none: { xs: '0px', sm: '0px', md: '0px', lg: '0px', xl: '0px' },
  small: { xs: '2px', sm: '3px', md: '4px', lg: '5px', xl: '6px' },
  default: { xs: '4px', sm: '6px', md: '8px', lg: '10px', xl: '12px' },
  large: { xs: '6px', sm: '9px', md: '12px', lg: '16px', xl: '20px' },
}

function named(values: Record<string, string | undefined> | undefined, names: Record<string, string>): Vars {
  const out: Vars = {}
  for (const [k, v] of Object.entries(values ?? {})) {
    const name = names[k]
    if (!name) throw new Error(`ts-x-ui: unknown token "${k}"; use \`tokens\` for a CSS variable of your own`)
    if (v !== undefined) out[name as `--${string}`] = v
  }
  return out
}

function typography(t: ThemeOptions['typography']): Vars {
  if (!t) return {}
  const { sans, mono, ...roles } = t
  const out = named({ sans, mono }, fontTokens)
  for (const [role, s] of Object.entries(roles) as [string, TextStyle][]) {
    const name = `--text-${role.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}` as const
    if (s.size) out[name] = s.size
    if (s.lineHeight) out[`${name}--line-height`] = s.lineHeight
    if (s.weight !== undefined) out[`${name}--font-weight`] = String(s.weight)
    if (s.tracking) out[`${name}--letter-spacing`] = s.tracking
  }
  return out
}

/** mergeComponents lays one theme's component settings on another's. Class names add up. */
export function mergeComponents(a: ThemeComponents, b: ThemeComponents | undefined): ThemeComponents {
  if (!b) return a
  type Loose = Record<string, { defaultProps?: object; classNames?: Record<string, ClassValue>; styles?: Record<string, object>; variants?: Record<string, Record<string, ClassValue>> } | undefined>
  const out: Loose = { ...(a as Loose) }
  for (const [name, over] of Object.entries(b as Loose)) {
    const base = out[name]
    if (!base || !over) {
      out[name] = over ?? base
      continue
    }
    const classNames: Record<string, ClassValue> = { ...base.classNames }
    for (const [p, c] of Object.entries(over.classNames ?? {})) classNames[p] = [classNames[p], c]
    const styles: Record<string, object> = { ...base.styles }
    for (const [p, s] of Object.entries(over.styles ?? {})) styles[p] = { ...styles[p], ...s }
    const variants: Record<string, Record<string, ClassValue>> = { ...base.variants }
    for (const [p, v] of Object.entries(over.variants ?? {})) {
      variants[p] = { ...variants[p] }
      for (const [value, c] of Object.entries(v)) variants[p]![value] = [variants[p]![value], c]
    }
    out[name] = { defaultProps: { ...base.defaultProps, ...over.defaultProps }, classNames, styles, variants }
  }
  return out as ThemeComponents
}

/**
 * createTheme turns options into the CSS variables and component settings a
 * ThemeProvider applies. Pass it both modes at once; the provider picks.
 */
export function createTheme(o: ThemeOptions): Theme {
  const mode = (m: Mode): Vars => {
    const colors = { ...o.colors, ...o[m]?.colors }
    const brand = typeof o.brand === 'string' ? o.brand : o.brand?.[m]
    return { ...o.extends?.[m], ...named(brand ? brandColors(brand, m, colors) : {}, colorTokens), ...named(colors, colorTokens), ...o[m]?.tokens }
  }
  return {
    name: o.name,
    vars: {
      ...o.extends?.vars,
      ...typography(o.typography),
      ...named(o.spacing, spacingTokens),
      ...named(o.dimensions, dimensionTokens),
      ...named(typeof o.radius === 'string' ? radii[o.radius] : o.radius, radiusTokens),
      ...named(o.shadows, shadowTokens),
      ...named(o.motion, motionTokens),
      ...o.tokens,
    },
    dark: mode('dark'),
    light: mode('light'),
    components: mergeComponents(o.extends?.components ?? {}, o.components),
  }
}

/** The look of styles/tokens.css: Foreman's dark and light themes. */
export const defaultTheme: Theme = { name: 'default', vars: {}, dark: {}, light: {}, components: {} }

/** themeToCSS writes a theme as a stylesheet, to ship it without a provider or to paste it from the theme editor. */
export function themeToCSS(theme: Theme, selector = ':root'): string {
  const block = (sel: string, vars: Vars) => {
    const lines = Object.entries(vars).map(([k, v]) => `  ${k}: ${v};`)
    return lines.length ? `${sel} {\n${lines.join('\n')}\n}\n` : ''
  }
  // Twice the attribute selector, so that it wins over tokens.css in any order.
  return [block(`${selector}${selector === ':root' ? ':root' : ''}`, theme.vars), block(`${selector}[data-theme='dark']`, theme.dark), block(`${selector}[data-theme='light']`, theme.light)].filter(Boolean).join('\n')
}
