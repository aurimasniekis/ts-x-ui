import * as React from 'react'
import {
  columnFilteringFeature,
  columnOrderingFeature,
  columnPinningFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  createExpandedRowModel,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  globalFilteringFeature,
  rowExpandingFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type ReactTable,
  type Row,
  type RowData,
} from '@tanstack/react-table'
import { useControlled } from '../hooks/index.js'
import { createPreferences, usePreferenceKey, usePreferences, type Preferences, type PreferenceStorage } from '../preferences/index.js'
import { useFilters, usePagination, useSelection, useSorting, type FilterOptions, type PaginationOptions, type SelectionOptions, type SortingOptions } from './state.js'
import { isEmptyFilter, type Column, type ColumnLayout } from './types.js'

const features = tableFeatures({
  columnFilteringFeature,
  columnOrderingFeature,
  columnPinningFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  globalFilteringFeature,
  rowExpandingFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  expandedRowModel: createExpandedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortedRowModel: createSortedRowModel(),
})
/** The TanStack features every DataTable has. */
export type DataTableFeatures = typeof features

export interface DataTableOptions<T> extends SortingOptions, FilterOptions, SelectionOptions, PaginationOptions {
  /** May change while the table is shown. Keep the array stable between renders (useMemo or outside the component). */
  columns: readonly Column<T>[]
  /** undefined while the first rows are loading. */
  rows: readonly T[] | undefined
  rowId: (row: T) => string
  /**
   * Who sorts, searches, filters and pages. The default is `server` when an
   * on…Change handler for one of these is given, and `client` otherwise.
   */
  mode?: 'client' | 'server'
  /** How many rows there are in all, when the server pages. */
  total?: number
  /** Rows can be selected: all, or those the function accepts. */
  selectable?: boolean | ((row: T) => boolean)
  /** Rows below a row, shown when it is expanded. */
  subRows?: (row: T) => readonly T[] | undefined
  canExpand?: (row: T) => boolean
  /** Ids of the expanded rows. */
  expanded?: readonly string[]
  defaultExpanded?: readonly string[]
  onExpandedChange?: (ids: string[]) => void
  layout?: ColumnLayout
  defaultLayout?: Partial<ColumnLayout>
  onLayoutChange?: (layout: ColumnLayout) => void
  /** Remembers the layout of the columns under this name, within the application's PreferencesNamespace. */
  saveAs?: string
  storage?: PreferenceStorage
}

const EMPTY: ColumnLayout = { visible: {}, order: [], widths: {}, pinned: {} }
const nowhere: PreferenceStorage = { load: () => null, save: () => {} }
const saved = new Map<string, Preferences<ColumnLayout>>()

/** One store per name, so that two views of a table agree. */
function useLayoutStore(name: string | undefined, defaults: Partial<ColumnLayout> | undefined, storage: PreferenceStorage | undefined): Preferences<ColumnLayout> {
  const key = usePreferenceKey(`table.${name}`)
  const initial = React.useRef(defaults)
  return React.useMemo(() => {
    const make = () => createPreferences<ColumnLayout>({ key, version: 1, defaults: { ...EMPTY, ...initial.current }, storage: name ? storage : nowhere })
    if (!name || storage) return make()
    if (!saved.has(key)) saved.set(key, make())
    return saved.get(key)!
  }, [key, name, storage])
}

const none = (v: unknown) => v === undefined || v === null || v === ''
/** compareValues orders numbers, dates, booleans and texts ("item 2" before "item 10"). */
export function compareValues(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime()
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b)
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })
}

const isSearched = <T>(c: Column<T>): boolean => c.searchable ?? !c.filterOnly

export const columnValue = <T>(c: Column<T>, row: T): unknown => (c.value ? c.value(row) : (row as Record<string, unknown>)[c.id])

function matches(value: unknown, wanted: unknown): boolean {
  if (Array.isArray(wanted)) return Array.isArray(value) ? wanted.some((w) => value.includes(w)) : wanted.includes(value) || wanted.includes(String(value))
  if (Array.isArray(value)) return value.includes(wanted)
  return value === wanted || String(value ?? '').toLowerCase() === String(wanted).toLowerCase()
}

/**
 * useDataTable is a table without its looks: rows after sorting, search,
 * filters and paging, and functions to change those. DataTable draws one; so can
 * a list of cards. `table` is the TanStack Table instance.
 */
export function useDataTable<T extends RowData>(o: DataTableOptions<T>) {
  const { columns, rows, rowId } = o
  const server = (o.mode ?? (o.onSortChange || o.onSearchChange || o.onFiltersChange || o.onPageChange ? 'server' : 'client')) === 'server'
  const sort = useSorting(o)
  const filter = useFilters(o)
  const [expanded, setExpanded] = useControlled<readonly string[]>({ value: o.expanded, defaultValue: o.defaultExpanded ?? [], onChange: (v) => o.onExpandedChange?.([...v]) })

  const store = useLayoutStore(o.saveAs, o.defaultLayout, o.storage)
  const stored = usePreferences(store)
  const layout = o.layout ?? stored
  const { onLayoutChange } = o
  const controlledLayout = o.layout !== undefined
  const setLayout = React.useCallback(
    (patch: Partial<ColumnLayout>) => {
      const next = { ...(controlledLayout ? layout : store.state), ...patch }
      if (!controlledLayout) store.set(next)
      onLayoutChange?.(next)
    },
    [store, layout, controlledLayout, onLayoutChange],
  )

  const defs = React.useMemo<ColumnDef<DataTableFeatures, T, unknown>[]>(
    () =>
      columns.map((c) => ({
        id: c.id,
        header: () => c.header,
        cell: (x: { row: { original: T } }) => c.cell(x.row.original),
        // An empty value sorts last in both directions.
        accessorFn: (row: T) => {
          const v = columnValue(c, row)
          return none(v) ? undefined : v
        },
        enableSorting: !!c.sortable,
        enableHiding: c.hideable !== false,
        sortUndefined: 'last' as const,
        sortFn: (a: Row<DataTableFeatures, T>, b: Row<DataTableFeatures, T>, id: string) => (c.compare ? c.compare(a.original, b.original) : compareValues(a.getValue(id), b.getValue(id))),
        filterFn: (r: Row<DataTableFeatures, T>, id: string, wanted: unknown) => (c.filter ? c.filter(r.original, wanted) : matches(r.getValue(id), wanted)),
        enableGlobalFilter: isSearched(c),
      })),
    [columns],
  )

  const known = React.useMemo(() => new Set(columns.map((c) => c.id)), [columns])
  // Ids of columns that no longer exist, or only filter now, stay in the saved layout, but not here.
  const order = React.useMemo(() => {
    const shown = columns.filter((c) => !c.filterOnly)
    const out = layout.order.filter((id) => shown.some((c) => c.id === id))
    // A column that is new since the order was saved keeps its place after its neighbour.
    shown.forEach((c, i) => {
      if (out.includes(c.id)) return
      const before = shown.slice(0, i).findLast((x) => out.includes(x.id))
      out.splice(before ? out.indexOf(before.id) + 1 : 0, 0, c.id)
    })
    return out
  }, [layout.order, columns])
  // The layout only has what a person changed; the rest is what the column says.
  const visibility = React.useMemo(() => {
    const out: Record<string, boolean> = Object.fromEntries(columns.filter((c) => c.defaultHidden).map((c) => [c.id, false]))
    Object.assign(out, layout.visible)
    for (const c of columns) if (c.filterOnly) out[c.id] = false
    return out
  }, [layout.visible, columns])
  const pinning = React.useMemo(() => {
    const at = (side: string) => order.filter((id) => (layout.pinned[id] ?? columns.find((c) => c.id === id)?.pin) === side)
    return { start: at('start'), end: at('end') }
  }, [layout.pinned, columns, order])
  const active = React.useMemo(() => Object.entries(filter.filters).filter(([id, v]) => !isEmptyFilter(v) && known.has(id)).map(([id, value]) => ({ id, value })), [filter.filters, known])

  const [clientTotal, setClientTotal] = React.useState<number>()
  const paging = usePagination({ ...o, total: server ? o.total : clientTotal })
  const all = React.useMemo(() => (rows ? [...rows] : []), [rows])
  const { subRows, canExpand } = o
  const table = useTable<DataTableFeatures, T>({
    features,
    columns: defs,
    data: all,
    getRowId: (row) => rowId(row),
    getSubRows: subRows && ((row) => subRows(row) as T[] | undefined),
    getRowCanExpand: canExpand && ((r) => canExpand(r.original)),
    manualSorting: server,
    manualFiltering: server,
    manualPagination: server || !paging.enabled,
    rowCount: server ? o.total : undefined,
    paginateExpandedRows: false,
    autoResetPageIndex: false,
    autoResetExpanded: false,
    enableSortingRemoval: false,
    filterFromLeafRows: true,
    globalFilterFn: (r, id, wanted) => {
      const v = r.getValue(id)
      return String(Array.isArray(v) ? v.join(' ') : (v ?? '')).toLowerCase().includes(String(wanted).trim().toLowerCase())
    },
    getColumnCanGlobalFilter: (c) => columns.some((x) => x.id === c.id && isSearched(x)),
    state: {
      sorting: sort.sorting,
      globalFilter: server ? undefined : filter.search,
      columnFilters: active,
      pagination: { pageIndex: paging.page.index, pageSize: paging.page.size },
      columnVisibility: visibility,
      columnOrder: order,
      columnPinning: pinning,
      columnSizing: layout.widths,
      expanded: Object.fromEntries(expanded.map((id) => [id, true])),
    },
    // Changes made through the TanStack instance end up in the same state.
    onSortingChange: (u) => sort.setSorting((old) => (typeof u === 'function' ? u(old) : u)),
    onGlobalFilterChange: (u) => filter.setSearch((old) => String((typeof u === 'function' ? u(old) : u) ?? '')),
    onPaginationChange: (u) =>
      paging.setPage((old) => {
        const n = typeof u === 'function' ? u({ pageIndex: old.index, pageSize: old.size }) : u
        return { index: n.pageIndex, size: n.pageSize }
      }),
    onColumnVisibilityChange: (u) => setLayout({ visible: typeof u === 'function' ? u(layout.visible) : u }),
    onColumnOrderChange: (u) => setLayout({ order: typeof u === 'function' ? u(order) : u }),
    onColumnSizingChange: (u) => setLayout({ widths: typeof u === 'function' ? u(layout.widths) : u }),
  })

  const count = server ? undefined : table.getFilteredRowModel().rows.length
  if (count !== clientTotal) setClientTotal(count)

  const shown = table.getRowModel().rows
  const { selectable } = o
  const canSelect = React.useCallback((row: T) => (typeof selectable === 'function' ? selectable(row) : !!selectable), [selectable])
  const selection = useSelection({ ...o, ids: shown.filter((r) => canSelect(r.original)).map((r) => r.id) })

  // Another question starts on the first page.
  const { go, enabled } = paging
  const question = JSON.stringify([sort.sorting, filter.search, active])
  const asked = React.useRef(question)
  React.useEffect(() => {
    if (asked.current === question) return
    asked.current = question
    if (enabled) go(0)
  }, [question, enabled, go])

  const byId = React.useMemo(() => new Map(columns.map((c) => [c.id, c])), [columns])
  return {
    /** The TanStack Table instance, for whatever is not covered here. */
    table: table as ReactTable<DataTableFeatures, T>,
    columns,
    columnById: byId,
    /** The rows to show, as TanStack rows: `original`, `id`, `depth`, `getIsExpanded()`. */
    rows: shown,
    /** Every row that passes search and filters (client mode), or the rows of the page. */
    matching: () => table.getFilteredRowModel().rows.map((r) => r.original),
    loading: rows === undefined,
    rowId,
    sort,
    filter,
    paging,
    selection: {
      ...selection,
      enabled: !!selectable,
      canSelect,
      /** The selected rows that are loaded. */
      rows: () => all.filter((r) => selection.isSelected(rowId(r))),
    },
    expansion: {
      expanded,
      isExpanded: (id: string) => expanded.includes(id),
      toggle: (id: string) => setExpanded((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id])),
      set: setExpanded as (ids: readonly string[]) => void,
    },
    layout: {
      value: layout,
      set: setLayout,
      order,
      isVisible: (id: string) => visibility[id] !== false,
      setVisible: (id: string, on: boolean) => setLayout({ visible: { ...layout.visible, [id]: on } }),
      /** Puts a column before another one, or last. */
      move: (id: string, before: string | undefined) => {
        const rest = order.filter((x) => x !== id)
        rest.splice(before === undefined ? rest.length : Math.max(0, rest.indexOf(before)), 0, id)
        setLayout({ order: rest })
      },
      pin: (id: string, side: 'start' | 'end' | false) => setLayout({ pinned: { ...layout.pinned, [id]: side } }),
      pinned: pinning,
      resize: (widths: Record<string, number>, spareWidth?: number) => setLayout({ widths: { ...layout.widths, ...widths }, ...(spareWidth !== undefined && { spareWidth: spareWidth || undefined }) }),
      reset: () => setLayout({ ...EMPTY, spareWidth: undefined, ...o.defaultLayout }),
    },
  }
}

export type DataTableInstance<T extends RowData> = ReturnType<typeof useDataTable<T>>
