import type * as React from 'react'
import type { ClassValue } from '../core/cn.js'

/** What a theme may change about one component. */
export interface ComponentTheme<Props = Record<string, unknown>, Part extends string = string> {
  /** Used for every prop the call site leaves undefined. */
  defaultProps?: Partial<Props>
  /** Class names per part, after the component's own and before the call site's. */
  classNames?: Partial<Record<Part, ClassValue>>
  styles?: Partial<Record<Part, React.CSSProperties>>
  /**
   * Classes for the root by variant prop and value, for values the component
   * has (adds to them) and for new ones. Declare new values for TypeScript by
   * augmenting the component's variant map, such as ButtonVariants.
   */
  variants?: Record<string, Record<string, ClassValue>>
}

/**
 * The components a theme can configure. Every component adds itself where it
 * is declared, so a theme file only knows the ones it imports:
 *
 *   declare module '../theme/registry.js' {
 *     interface ComponentThemes { Card: ComponentTheme<CardProps, CardPart> }
 *   }
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ComponentThemes {}

export type ThemeComponents = { [K in keyof ComponentThemes]?: ComponentThemes[K] }
export type ComponentName = keyof ComponentThemes
