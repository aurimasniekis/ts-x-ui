import type * as React from 'react'
import { meets, type Access, type Requirement } from '../permissions/index.js'
import type { IconLike } from '../components/feedback.js'

/** One entry of the navigation: sidebar, tab bar, command palette and shortcuts are made from it. */
export interface NavItem extends Requirement {
  id: string
  label: string
  to: string
  icon?: IconLike
  /** For the tab bar, when the label is long. */
  shortLabel?: string
  /** Goes to the page, such as "g r". */
  shortcut?: string
  /** A count or a mark on the right. A number of 0 is not shown. */
  badge?: React.ReactNode
  badgeTone?: 'neutral' | 'accent' | 'warning' | 'danger' | 'success'
  /** More words that find it in the palette. */
  keywords?: string[]
  /** Active only on exactly this address. */
  exact?: boolean
  /** Also active on these paths, and on the ones below them. */
  match?: string[]
  disabled?: boolean
  /** Entries below this one, shown while one of them or this one is active. */
  items?: NavItem[]
  /** Leaves it out of the phone's tab bar; it is then under "More". */
  secondary?: boolean
}

export interface NavGroup {
  id: string
  label?: string
  items: NavItem[]
  /** A button beside the group's label. */
  action?: React.ReactNode
  /** The group can be folded. */
  collapsible?: boolean
}

export type Navigation = readonly (NavItem | NavGroup)[]

const isGroup = (n: NavItem | NavGroup): n is NavGroup => !('to' in n)

/** visibleNavigation keeps what the user may open, in groups; empty groups go. */
export function visibleNavigation(nav: Navigation, access: Access | undefined): NavGroup[] {
  const allowed = (items: NavItem[]): NavItem[] => items.filter((i) => meets(access, i)).map((i) => (i.items ? { ...i, items: allowed(i.items) } : i))
  const out: NavGroup[] = []
  let loose: NavGroup | undefined
  for (const n of nav) {
    if (isGroup(n)) {
      loose = undefined
      out.push({ ...n, items: allowed(n.items) })
    } else {
      if (!loose) out.push((loose = { id: `items-${n.id}`, items: [] }))
      loose.items.push(...allowed([n]))
    }
  }
  return out.filter((g) => g.items.length > 0)
}

export const flatNavigation = (groups: readonly NavGroup[]): NavItem[] => groups.flatMap((g) => g.items.flatMap((i) => [i, ...(i.items ?? [])]))
