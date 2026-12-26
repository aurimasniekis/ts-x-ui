import * as React from 'react'
import { useControlled } from '../hooks/index.js'
import { isEmptyFilter, type Filters, type Page, type Sort } from './types.js'

/** The states of a list, one hook each. useDataTable combines them; a list of cards can use them alone. */

export interface SortingOptions {
  sort?: Sort | readonly Sort[]
  defaultSort?: Sort | readonly Sort[]
  /** The first sort, and all of them with `multiSort`. */
  onSortChange?: (sort: Sort, all: Sort[]) => void
  /** Shift and a click add a column to the sort. */
  multiSort?: boolean
}

const asList = (s: Sort | readonly Sort[] | undefined): Sort[] | undefined => (s === undefined ? undefined : Array.isArray(s) ? [...(s as Sort[])] : [s as Sort])

export function useSorting({ sort, defaultSort, onSortChange, multiSort }: SortingOptions) {
  const key = JSON.stringify(sort)
  const value = React.useMemo(() => asList(sort), [key]) // eslint-disable-line react-hooks/exhaustive-deps -- compared by content
  const [sorting, setSorting] = useControlled<Sort[]>({ value, defaultValue: asList(defaultSort) ?? [], onChange: (all) => all[0] && onSortChange?.(all[0], all) })
  const toggle = React.useCallback(
    (id: string, add = false) =>
      setSorting((old) => {
        const now = old.find((s) => s.id === id)
        const next = { id, desc: now ? !now.desc : false }
        if (!add || !multiSort) return [next]
        return now ? old.map((s) => (s.id === id ? next : s)) : [...old, next]
      }),
    [setSorting, multiSort],
  )
  return { sorting, setSorting, toggle }
}

export interface FilterOptions {
  search?: string
  defaultSearch?: string
  onSearchChange?: (search: string) => void
  filters?: Filters
  defaultFilters?: Filters
  onFiltersChange?: (filters: Filters) => void
}

export function useFilters(o: FilterOptions) {
  const [search, setSearch] = useControlled({ value: o.search, defaultValue: o.defaultSearch ?? '', onChange: o.onSearchChange })
  const [filters, setFilters] = useControlled<Filters>({ value: o.filters, defaultValue: o.defaultFilters ?? {}, onChange: o.onFiltersChange })
  const setFilter = React.useCallback(
    (id: string, value: unknown) =>
      setFilters((old) => {
        const next = { ...old }
        if (isEmptyFilter(value)) delete next[id]
        else next[id] = value
        return next
      }),
    [setFilters],
  )
  const active = Object.values(filters).filter((v) => !isEmptyFilter(v)).length
  const clear = React.useCallback(() => {
    setSearch('')
    setFilters({})
  }, [setSearch, setFilters])
  return { search, setSearch, filters, setFilters, setFilter, active, clear, filtered: active > 0 || search.trim() !== '' }
}

export interface SelectionOptions {
  /** Ids of the selected rows. */
  selection?: readonly string[]
  defaultSelection?: readonly string[]
  onSelectionChange?: (ids: string[]) => void
}

/** useSelection keeps selected ids. `ids` are the rows on screen in their order, for ranges and "all". */
export function useSelection({ selection, defaultSelection, onSelectionChange, ids }: SelectionOptions & { ids: readonly string[] }) {
  const [selected, setSelected] = useControlled<readonly string[]>({ value: selection, defaultValue: defaultSelection ?? [], onChange: (v) => onSelectionChange?.([...v]) })
  const set = React.useMemo(() => new Set(selected), [selected])
  const last = React.useRef<string | undefined>(undefined)
  const latest = React.useRef(ids)
  React.useEffect(() => {
    latest.current = ids
  })
  /** With `range`, everything between this row and the one clicked before gets the same state. */
  const toggle = React.useCallback(
    (id: string, on?: boolean, range = false) =>
      setSelected((old) => {
        const next = new Set(old)
        const want = on ?? !next.has(id)
        const [a, b] = [latest.current.indexOf(last.current ?? id), latest.current.indexOf(id)]
        const which = range && a >= 0 && b >= 0 ? latest.current.slice(Math.min(a, b), Math.max(a, b) + 1) : [id]
        for (const x of which) {
          if (want) next.add(x)
          else next.delete(x)
        }
        last.current = id
        return [...next]
      }),
    [setSelected],
  )
  const count = ids.filter((id) => set.has(id)).length
  const toggleAll = React.useCallback(
    (on?: boolean) =>
      setSelected((old) => {
        const here = latest.current
        const next = new Set(old)
        const want = on ?? !here.every((id) => next.has(id))
        for (const id of here) {
          if (want) next.add(id)
          else next.delete(id)
        }
        return [...next]
      }),
    [setSelected],
  )
  const clear = React.useCallback(() => setSelected([]), [setSelected])
  return { selected, isSelected: (id: string) => set.has(id), toggle, toggleAll, clear, all: ids.length > 0 && count === ids.length, some: count > 0 && count < ids.length }
}

export interface PaginationOptions {
  page?: Page
  /** Turns paging on, when `page` is not given. */
  defaultPage?: Page
  onPageChange?: (page: Page) => void
}

export function usePagination({ page, defaultPage, onPageChange, total }: PaginationOptions & { total: number | undefined }) {
  const enabled = page !== undefined || defaultPage !== undefined
  const [raw, setPage] = useControlled<Page>({ value: page, defaultValue: defaultPage ?? { index: 0, size: 50 }, onChange: onPageChange })
  const pageCount = total === undefined ? undefined : Math.max(1, Math.ceil(total / raw.size))
  // Rows that disappeared must not leave an empty page behind.
  const index = pageCount === undefined ? raw.index : Math.min(raw.index, pageCount - 1)
  const current = React.useMemo(() => ({ index, size: raw.size }), [index, raw.size])
  const go = React.useCallback((i: number) => setPage((p) => (p.index === i ? p : { ...p, index: Math.max(0, i) })), [setPage])
  // Keep the first row of the page in view when the size changes.
  const resize = React.useCallback((size: number) => setPage((p) => ({ index: Math.floor((p.index * p.size) / size), size })), [setPage])
  return { enabled, page: current, setPage, go, resize, pageCount, total, canPrevious: index > 0, canNext: pageCount === undefined || index < pageCount - 1 }
}

export interface TableURLOptions {
  /** Reads a parameter of the address. */
  get: (name: string) => unknown
  /** Changes some parameters, leaving the others; undefined removes one. */
  set: (patch: Record<string, string | undefined>) => void
  /** Before every name, for two tables on one page. */
  prefix?: string
  /** Columns whose filters are kept, each in a parameter of its own. An array means several values. */
  filters?: Record<string, 'one' | 'many'>
  defaultSort?: Sort
  /** Turns paging on. */
  pageSize?: number
}

/**
 * useTableURLState keeps sort, search, filters and page in the address, so that
 * a view can be linked to. It knows no router: give it functions.
 *
 *   const url = useTableURLState({
 *     get: (k) => search[k],
 *     set: (patch) => navigate({ search: (s) => ({ ...s, ...patch }), replace: true }),
 *   })
 *   <DataTable {...url} … />
 */
export function useTableURLState({ get, set, prefix = '', filters: kinds = {}, defaultSort, pageSize }: TableURLOptions) {
  const read = (name: string) => {
    const v = get(prefix + name)
    return v === undefined || v === null || v === '' ? undefined : String(v)
  }
  const write = (patch: Record<string, string | undefined>) => set(Object.fromEntries(Object.entries(patch).map(([k, v]) => [prefix + k, v])))
  const sort = read('sort')
    ?.split(',')
    .filter(Boolean)
    .map((s): Sort => (s.startsWith('-') ? { id: s.slice(1), desc: true } : { id: s, desc: false }))
  const filters: Filters = {}
  for (const [id, kind] of Object.entries(kinds)) {
    const v = read(id)
    if (v !== undefined) filters[id] = kind === 'many' ? v.split(',') : v
  }
  const number = (v: string | undefined, or: number) => (v && /^\d+$/.test(v) && Number(v) > 0 ? Number(v) : or)
  const text = (s: Sort[]) => s.map((x) => (x.desc ? '-' : '') + x.id).join(',')
  return {
    sort: sort ?? (defaultSort ? [defaultSort] : []),
    onSortChange: (_: Sort, all: Sort[]) => write({ sort: defaultSort && text(all) === text([defaultSort]) ? undefined : text(all), page: undefined }),
    search: read('q') ?? '',
    onSearchChange: (q: string) => write({ q: q || undefined, page: undefined }),
    filters,
    onFiltersChange: (f: Filters) => write({ ...Object.fromEntries(Object.keys(kinds).map((id) => [id, isEmptyFilter(f[id]) ? undefined : Array.isArray(f[id]) ? f[id].join(',') : String(f[id])])), page: undefined }),
    ...(pageSize && {
      page: { index: number(read('page'), 1) - 1, size: number(read('size'), pageSize) },
      onPageChange: (p: Page) => write({ page: p.index ? String(p.index + 1) : undefined, size: p.size === pageSize ? undefined : String(p.size) }),
    }),
  }
}
