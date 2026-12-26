import type { IconLike } from '../components/feedback.js'
import { isActive } from '../navigation/adapter.js'
import type { PaletteContext, PaletteEntry } from '../navigation/palette.js'
import { meets, type Access, type Requirement } from '../permissions/index.js'

/** SettingsEntrySection is a section of a page that the command palette finds. */
export interface SettingsEntrySection extends Requirement {
  /** Its title on the page. */
  label: string
  /** The id of its SettingsSection (default: made from the label, as SettingsSection does). */
  id?: string
  keywords?: readonly string[]
}

/** sectionId is the id a section with this title has, and so the address behind the `#`. */
export const sectionId = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')

/** SettingsEntry is one page of the settings. Without a requirement everyone who is signed in sees it. */
export interface SettingsEntry extends Requirement {
  id: string
  /** Its address, such as /settings/general. */
  to: string
  label: string
  icon?: IconLike
  /** One short line for the list on phones and the command palette. */
  description?: string
  /** The group it is listed in. */
  group: string
  /** Extra words the command palette matches. */
  keywords?: readonly string[]
  /** Titles of its sections, which the command palette then finds too. */
  sections?: readonly (string | SettingsEntrySection)[]
}

export interface SettingsGroup {
  id: string
  label: string
}

/** Where an added page goes: before or after another one; at the end otherwise. */
export interface Placement {
  before?: string
  after?: string
}

/** SettingsRegistry is the list of settings pages. Every method returns a new registry, so one can be kept in a constant and changed per application. */
export interface SettingsRegistry {
  readonly pages: readonly SettingsEntry[]
  readonly groups: readonly SettingsGroup[]
  /** Adds a page, or puts it in place of the one with the same id. */
  add: (page: SettingsEntry | readonly SettingsEntry[], at?: Placement) => SettingsRegistry
  remove: (...ids: string[]) => SettingsRegistry
  /** Changes some fields of a page. */
  replace: (id: string, change: Partial<Omit<SettingsEntry, 'id'>>) => SettingsRegistry
  /** Puts the named pages first, in this order; the rest follows as it was. */
  reorder: (ids: readonly string[]) => SettingsRegistry
  /** Names a group, or renames it. New groups go to the end, or where `at` says. */
  group: (id: string, label: string, at?: Placement) => SettingsRegistry
  /** Puts the named groups first, in this order. */
  reorderGroups: (ids: readonly string[]) => SettingsRegistry
  get: (id: string) => SettingsEntry | undefined
  /** The page at an address, or above it. */
  find: (pathname: string) => SettingsEntry | undefined
  /** The pages somebody may open, in groups. Empty groups are left out. */
  visible: (access: Access | undefined) => { group: SettingsGroup; pages: SettingsEntry[] }[]
}

interface HasID {
  id: string
}

function place<T extends HasID>(list: readonly T[], items: readonly T[], at: Placement = {}): T[] {
  const rest = list.filter((x) => !items.some((i) => i.id === x.id))
  const anchor = at.before ?? at.after
  const i = anchor === undefined ? -1 : rest.findIndex((x) => x.id === anchor)
  if (i < 0) return [...rest, ...items]
  const n = at.before !== undefined ? i : i + 1
  return [...rest.slice(0, n), ...items, ...rest.slice(n)]
}

function first<T extends HasID>(list: readonly T[], ids: readonly string[]): T[] {
  const named = ids.flatMap((id) => list.find((x) => x.id === id) ?? [])
  return [...named, ...list.filter((x) => !named.includes(x))]
}

/**
 * createSettingsRegistry holds the settings pages. The navigation, the list on
 * phones and the command palette are made from it.
 *
 *   const settings = createSettingsRegistry({ groups, pages })
 *     .remove('terralink')
 *     .replace('storage', { label: 'Disk' })
 *     .add({ id: 'printers', to: '/settings/printers', label: 'Printers', group: 'system', permission: 'printers:read' }, { after: 'storage' })
 */
export function createSettingsRegistry({ groups = [], pages = [] }: { groups?: readonly SettingsGroup[]; pages?: readonly SettingsEntry[] } = {}): SettingsRegistry {
  const make = (p: readonly SettingsEntry[], g: readonly SettingsGroup[] = groups) => createSettingsRegistry({ pages: p, groups: g })
  return {
    pages,
    groups,
    add(page, at) {
      const items = Array.isArray(page) ? (page as readonly SettingsEntry[]) : [page as SettingsEntry]
      // The same id again takes the old one's place, unless told otherwise.
      if (!at && items.every((i) => pages.some((p) => p.id === i.id))) return make(pages.map((p) => items.find((i) => i.id === p.id) ?? p))
      return make(place(pages, items, at))
    },
    remove: (...ids) => make(pages.filter((p) => !ids.includes(p.id))),
    replace: (id, change) => make(pages.map((p) => (p.id === id ? { ...p, ...change } : p))),
    reorder: (ids) => make(first(pages, ids)),
    group: (id, label, at) => make(pages, !at && groups.some((g) => g.id === id) ? groups.map((g) => (g.id === id ? { id, label } : g)) : place(groups, [{ id, label }], at)),
    reorderGroups: (ids) => make(pages, first(groups, ids)),
    get: (id) => pages.find((p) => p.id === id),
    find: (pathname) => pages.filter((p) => isActive(pathname, p.to)).sort((a, b) => b.to.length - a.to.length)[0],
    visible(access) {
      const known = new Set(groups.map((g) => g.id))
      const all = [...groups, ...[...new Set(pages.map((p) => p.group))].filter((g) => !known.has(g)).map((id) => ({ id, label: id }))]
      return all.map((group) => ({ group, pages: pages.filter((p) => p.group === group.id && meets(access, p)) })).filter((g) => g.pages.length > 0)
    },
  }
}

function openSection({ navigate }: PaletteContext, to: string, id: string) {
  // A router asked for the address that is open goes to the top of the page.
  const { pathname, hash } = window.location
  if (pathname.endsWith(to) && hash === `#${encodeURIComponent(id)}`) document.getElementById(id)?.scrollIntoView()
  else navigate(`${to}#${id}`)
}

/** settingsPaletteEntries are the pages somebody may open and their sections, for the command palette. AppShell does this with its `settings`. */
export function settingsPaletteEntries(registry: SettingsRegistry, access: Access | undefined): PaletteEntry[] {
  const pages = registry.visible(access).flatMap(({ group, pages }) => pages.map((page) => ({ page, group })))
  return [
    ...pages.map(({ page: p, group }): PaletteEntry => ({ id: `settings.${p.id}`, group: 'Settings', label: p.label, icon: p.icon, description: p.description, keywords: ['settings', group.label, ...(p.keywords ?? [])], perform: (c) => c.navigate(p.to) })),
    ...pages.flatMap(({ page: p }) =>
      (p.sections ?? [])
        .map((s): SettingsEntrySection => (typeof s === 'string' ? { label: s } : s))
        .filter((s) => meets(access, s))
        .map(({ label, id = sectionId(label), keywords = [] }): PaletteEntry => ({ id: `settings.${p.id}.${id}`, group: 'Settings', label: `${p.label} › ${label}`, icon: p.icon, keywords: ['settings', ...keywords], searchOnly: true, perform: (c) => openSection(c, p.to, id) })),
    ),
  ]
}
