import * as React from 'react'
import { cn, type ClassValue } from '../core/cn.js'
import { mergeProps } from '../core/compose.js'
import { ThemeContext } from './context.js'
import type { ComponentName, ComponentTheme, ComponentThemes } from './registry.js'

type AnyProps = Record<string, unknown>

/** Props for a part: an object, or a function of the component's state. Data attributes are welcome. */
export type SlotProps<State> = PartProps | ((state: State) => PartProps)
export type PartProps = React.HTMLAttributes<HTMLElement> & { ref?: React.Ref<never>; [attribute: `data-${string}`]: unknown } & AnyProps

/**
 * Customizable is the contract of every component with more than one element.
 *
 *   classNames   classes per part, a value or a function of the state
 *   styles       inline styles per part
 *   slots        another element or component for a part; it gets the part's props and children
 *   slotProps    more props per part, an object or a function of the state
 */
export interface Customizable<Part extends string, State = object> {
  classNames?: Partial<Record<Part, ClassValue | ((state: State) => ClassValue)>>
  styles?: Partial<Record<Part, React.CSSProperties>>
  slots?: Partial<Record<Part, React.ElementType>>
  slotProps?: Partial<Record<Part, SlotProps<State>>>
}

/**
 * useComponentProps fills in the theme's defaultProps. Call it first, with all props.
 */
export function useComponentProps<P extends object>(name: ComponentName, props: P): P {
  const theme = React.useContext(ThemeContext).components[name] as ComponentTheme<P> | undefined
  const defaults = theme?.defaultProps
  if (!defaults) return props
  const out: AnyProps = { ...defaults }
  for (const [k, v] of Object.entries(props)) if (v !== undefined) out[k] = v
  return out as P
}

/** useThemeClasses are the theme's classes for the root of a component with one element: its own and those of the variants in use. */
export function useThemeClasses(name: ComponentName, variants?: Record<string, string | number | boolean | null | undefined>): string {
  const theme = React.useContext(ThemeContext).components[name] as ComponentTheme | undefined
  if (!theme) return ''
  return cn(theme.classNames?.root, ...Object.entries(variants ?? {}).map(([prop, value]) => (value === null || value === undefined ? undefined : theme.variants?.[prop]?.[String(value)])))
}

export type PartRenderer<Part extends string> = (part: Part, element: React.ElementType, props?: AnyProps | null, ...children: React.ReactNode[]) => React.ReactElement

/**
 * useParts renders the parts of a component with everything a caller or the
 * theme may change. Later wins: the component's own classes, the theme's
 * classNames and variants, `className` (root only), `classNames`, slotProps.
 * Event handlers are composed, the caller's first (see composeHandlers).
 */
export function useParts<Part extends string, State extends object>(
  name: ComponentName,
  props: Customizable<Part, State> & { className?: string; style?: React.CSSProperties },
  state: State = {} as State,
  variants?: Record<string, string | number | boolean | null | undefined>,
): PartRenderer<Part> {
  const theme = React.useContext(ThemeContext).components[name] as ComponentTheme<unknown, Part> | undefined
  return (part, element, own, ...children) => {
    const given = props.slotProps?.[part]
    const extra = (typeof given === 'function' ? given(state) : given) as (AnyProps & { className?: ClassValue; style?: React.CSSProperties }) | undefined
    const { className: ownClass, style: ownStyle, ...rest } = (own ?? {}) as AnyProps & { className?: ClassValue; style?: React.CSSProperties }
    const { className: extraClass, style: extraStyle, ...extraRest } = extra ?? {}
    const byCaller = props.classNames?.[part]
    const root = part === 'root'
    const className = cn(
      ownClass,
      theme?.classNames?.[part],
      root && variants && theme?.variants && Object.entries(variants).map(([p, v]) => (v === null || v === undefined ? undefined : theme.variants![p]?.[String(v)])),
      root && props.className,
      typeof byCaller === 'function' ? (byCaller as (s: State) => ClassValue)(state) : byCaller,
      extraClass,
    )
    const style = { ...ownStyle, ...theme?.styles?.[part], ...(root ? props.style : undefined), ...props.styles?.[part], ...extraStyle }
    return React.createElement(props.slots?.[part] ?? element, { ...mergeProps(rest, extraRest), className: className || undefined, style: Object.keys(style).length ? style : undefined, 'data-part': part }, ...children)
  }
}

/** splitParts takes the customization props out of the props that go to the DOM. */
export function splitParts<P extends Customizable<never, never> & { className?: string; style?: React.CSSProperties }>(props: P): [Pick<P, Extract<keyof P, 'classNames' | 'styles' | 'slots' | 'slotProps' | 'className' | 'style'>>, Omit<P, 'classNames' | 'styles' | 'slots' | 'slotProps' | 'className' | 'style'>] {
  const { classNames, styles, slots, slotProps, className, style, ...rest } = props
  return [{ classNames, styles, slots, slotProps, className, style } as never, rest as never]
}

export type { ComponentThemes }
