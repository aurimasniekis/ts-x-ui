import * as React from 'react'
import type { RowData } from '@tanstack/react-table'
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual'
import { ArrowDown, ArrowDownUp, ArrowUp, ChevronLeft, ChevronRight, Columns3, Ellipsis, Pin, PinOff, SearchX, X } from 'lucide-react'
import { cn } from '../core/cn.js'
import { formatCount } from '../core/format.js'
import { useIsMobile } from '../core/platform.js'
import { Button, IconButton } from '../components/button.js'
import { Checkbox } from '../components/choice.js'
import { EmptyState, ErrorState, Notice, Skeleton } from '../components/feedback.js'
import { RetryButton } from '../components/retry-button.js'
import { Spinner } from '../components/spinner.js'
import { NativeSelect, SearchInput, type InputProps } from '../components/input.js'
import { DropdownMenu } from '../components/menu.js'
import { Popover } from '../components/popover.js'
import type { Density } from '../theme/create-theme.js'
import { splitParts, useComponentProps, useParts, type Customizable, type PartRenderer } from '../theme/parts.js'
import { focusOn, handOverFocus, KeepFocus, useAskedToSignIn } from './failed-load.js'
import { columnName, isEmptyFilter, type Column, type RowAction } from './types.js'
import { columnValue, compareValues, useDataTable, type DataTableInstance, type DataTableOptions } from './use-data-table.js'

export type DataTablePart =
  | 'root'
  | 'toolbar'
  | 'scroll'
  | 'table'
  | 'head'
  | 'headerCell'
  | 'body'
  | 'row'
  | 'cell'
  | 'expandedRow'
  | 'footer'
  | 'footerCell'
  | 'empty'
  | 'error'
  | 'cards'
  | 'card'
  | 'bulkActions'
  | 'pagination'

export interface BulkContext<T> {
  rows: T[]
  ids: readonly string[]
  clear: () => void
}

interface MoreRows {
  hasNextPage?: boolean
  isFetchingNextPage?: boolean
  /** The last fetch of a next page failed. */
  isFetchNextPageError?: boolean
  fetchNextPage: () => unknown
}

export interface CursorPaging {
  hasPrevious: boolean
  hasNext: boolean
  onPrevious: () => void
  onNext: () => void
}

export interface DataTableViewProps<T> extends Customizable<DataTablePart, { loading: boolean; busy: boolean }> {
  /** Accessible name of the table. */
  label: string
  /** Opens a row. Put a real link or button in the first column too, for the keyboard. */
  onRowClick?: (row: T) => void
  /** The row that is open beside the table. */
  selectedId?: string
  /** Shown instead of rows when there are none. */
  empty?: React.ReactNode
  /** Shown when search or filters leave nothing (default: a sentence and a button that clears them). */
  emptyFiltered?: React.ReactNode
  /** A failed load. Without rows it takes their place; with rows it is a notice above them. */
  error?: unknown
  errorTitle?: string
  /** Return the promise of the load to show that it runs, such as `() => query.refetch()`. */
  onRetry?: () => unknown
  /** Other rows are on their way: the old ones are dimmed. */
  busy?: boolean
  /** Placeholder rows while loading (default 6). */
  loadingRows?: number
  /** Renders only the rows in view, in a scroll area of this CSS height. For lists of hundreds; rows then have one height. */
  virtualHeight?: string
  /** A scroll area no higher than this, with the header staying in view. */
  maxHeight?: string
  /** In px (default: the density's). */
  rowHeight?: number
  density?: Density
  /** Columns can be made wider and narrower at their edges. */
  resizable?: boolean
  /** Columns can be dragged by their headers. The column menu moves them too. */
  reorderable?: boolean
  /** What a row can do, in a menu at its end. Falsy entries are left out. */
  rowActions?: (row: T) => (RowAction | false | null | undefined)[]
  /** Names a row in "Select …" and "Actions for …" (default: the value of the first column that is shown from the start). */
  rowLabel?: (row: T) => string
  /** Details below a row. */
  renderExpanded?: (row: T) => React.ReactNode
  /** Props of a row, such as a class for one that needs attention. */
  rowProps?: (row: T) => React.HTMLAttributes<HTMLTableRowElement> & Record<`data-${string}`, unknown>
  /** Draws a row as a card. */
  renderCard?: (row: T, o: { selected: boolean; toggleSelected: () => void; actions: React.ReactNode }) => React.ReactNode
  /** `auto` shows cards on phones when there is a renderCard. */
  view?: 'auto' | 'table' | 'cards'
  /** Above the table; true is a search field and the column menu. */
  toolbar?: React.ReactNode
  searchPlaceholder?: string
  /** Buttons for the selected rows. */
  bulkActions?: (selected: BulkContext<T>) => React.ReactNode
  pageSizes?: readonly number[]
  /** Previous and next, for a server that pages with cursors. */
  cursor?: CursorPaging
  /** A "Load more" button below; an infinite query fits. */
  loadMore?: MoreRows
  /** Loads more when the end comes into view. */
  autoLoad?: boolean
  className?: string
  style?: React.CSSProperties
}

export type DataTableProps<T extends RowData> = DataTableViewProps<T> & (DataTableOptions<T> | { table: DataTableInstance<T> })

interface Ctx {
  t: DataTableInstance<RowData>
  part: PartRenderer<DataTablePart>
  /** What DataTable.Root was given for the parts; a View inside takes it over. */
  custom?: TableCustom
}
type TableCustom = Customizable<DataTablePart, { loading: boolean; busy: boolean }>
const Context = React.createContext<Ctx | undefined>(undefined)
function useTableContext(): Ctx {
  const c = React.useContext(Context)
  if (!c) throw new Error('ts-x-ui: use the parts of DataTable inside a DataTable (toolbar) or <DataTable.Root>')
  return c
}

const VIEW_KEYS = ['label', 'onRowClick', 'selectedId', 'empty', 'emptyFiltered', 'error', 'errorTitle', 'onRetry', 'busy', 'loadingRows', 'virtualHeight', 'maxHeight', 'rowHeight', 'density', 'resizable', 'reorderable', 'rowActions', 'rowLabel', 'renderExpanded', 'rowProps', 'renderCard', 'view', 'toolbar', 'searchPlaceholder', 'bulkActions', 'pageSizes', 'cursor', 'loadMore', 'autoLoad', 'classNames', 'styles', 'slots', 'slotProps', 'className', 'style'] as const

function DataTableRoot<T extends RowData>(given: DataTableProps<T>) {
  const props = useComponentProps('DataTable', given as never) as DataTableProps<T>
  if ('table' in props) return <DataTableView {...props} />
  return <OwnTable {...props} />
}

function OwnTable<T extends RowData>(props: DataTableViewProps<T> & DataTableOptions<T>) {
  const table = useDataTable<T>({ canExpand: props.renderExpanded && !props.subRows ? () => true : undefined, ...props })
  const view = Object.fromEntries(VIEW_KEYS.map((k) => [k, props[k]])) as unknown as DataTableViewProps<T>
  return <DataTableView {...view} table={table} />
}

/** Provider for a layout of your own: put DataTable.Toolbar, DataTable.View and the others anywhere inside. */
function TableRoot<T extends RowData>({ table, children, ...custom }: { table: DataTableInstance<T>; children: React.ReactNode } & Customizable<DataTablePart, { loading: boolean; busy: boolean }>) {
  const part = useParts<DataTablePart, { loading: boolean; busy: boolean }>('DataTable', custom, { loading: table.loading, busy: false })
  return <Context.Provider value={{ t: table as unknown as Ctx['t'], part, custom }}>{children}</Context.Provider>
}

const hiddenBelow = { sm: 'max-sm:hidden', md: 'max-md:hidden', lg: 'max-lg:hidden', xl: 'max-xl:hidden' }
const alignment = { left: '', center: 'text-center', right: 'text-right' }
const cellPadding = 'border-b border-subtle px-(--table-cell-x)'
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex="0"]'

/** The later one wins for each part, as with the props of one component. */
function mergeCustom(outer: TableCustom, inner: TableCustom): TableCustom {
  return { classNames: { ...outer.classNames, ...inner.classNames }, styles: { ...outer.styles, ...inner.styles }, slots: { ...outer.slots, ...inner.slots }, slotProps: { ...outer.slotProps, ...inner.slotProps } }
}

/**
 * The rows alone. Inside DataTable.Root it takes the table and the changed
 * parts from there, and leaves the pages to a DataTable.Pagination beside it.
 */
function View<T extends RowData>(given: DataTableViewProps<T> & { table?: DataTableInstance<T> }) {
  const props = useComponentProps('DataTable', given as never) as typeof given
  const root = React.useContext(Context)
  const inside = root?.custom && (!props.table || (props.table as unknown) === root.t) ? root : undefined
  const table = props.table ?? (inside?.t as unknown as DataTableInstance<T> | undefined)
  if (!table) throw new Error('ts-x-ui: DataTable.View needs a `table`, or a <DataTable.Root> around it')
  return <DataTableView {...props} {...(inside && mergeCustom(inside.custom!, props as TableCustom))} table={table} embedded={!!inside} />
}

function DataTableView<T extends RowData>(props: DataTableViewProps<T> & { table: DataTableInstance<T>; embedded?: boolean }) {
  const [custom, p] = splitParts(props as typeof props & Customizable<never, never>)
  const { table: t, label, busy = false, rowHeight, density } = p
  const state = { loading: t.loading, busy }
  const part = useParts<DataTablePart, typeof state>('DataTable', custom as Customizable<DataTablePart, typeof state>, state)
  const mobile = useIsMobile()
  const cards = !!p.renderCard && (p.view === 'cards' || (p.view !== 'table' && mobile))
  const nothing = !t.loading && t.rows.length === 0
  // A reload failed: the rows that were loaded before stay, also when a search finds none of them.
  const stale = !!p.error && t.table.getCoreRowModel().rows.length > 0
  // Only a next page is missing: that is said at "Load more", which tries again.
  const failedMore = !!p.loadMore?.isFetchNextPageError
  const context = React.useMemo<Ctx>(() => ({ t: t as unknown as Ctx['t'], part }), [t, part])

  // "Load more" goes away with the last page. When it held the focus, that goes on to
  // the first row that was not there before, or else to the last one.
  const seen = React.useRef<ReadonlySet<string>>(new Set())
  const leftMore = React.useRef<Element>(undefined)
  const [landing, setLanding] = React.useState<{ root: Element; id?: string }>()
  // Every render, to have the rows from before the last page. It sets state only once.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  React.useLayoutEffect(() => {
    if (p.loadMore?.hasNextPage) seen.current = new Set(t.rows.map((r) => r.id))
    else if (leftMore.current) setLanding({ root: leftMore.current, id: (t.rows.find((r) => !seen.current.has(r.id)) ?? t.rows.at(-1))?.id })
    leftMore.current = undefined
  })
  React.useLayoutEffect(() => {
    const main = landing?.root.querySelector<HTMLElement>('[data-table-main]')
    if (!main || (document.activeElement && document.activeElement !== document.body)) return
    const at = t.rows.findIndex((r) => r.id === landing!.id)
    const row = main instanceof HTMLUListElement ? (main.children[at] as HTMLElement | undefined) : main.querySelector<HTMLElement>(`:scope > tbody > tr[data-index="${at}"]`)
    focusOn(row ?? main)
    // Once for each time "Load more" goes away, not for every change of the rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landing])
  // The cards go away when a load without rows fails again.
  const keepCards = React.useCallback((el: HTMLElement | null) => (el ? () => handOverFocus(el) : undefined), [])

  let state0: React.ReactNode
  if (p.error && !stale && (t.loading || nothing)) state0 = part(
      'error',
      'div',
      {},
      <KeepFocus main={cards}>
        <ErrorState title={p.errorTitle ?? 'The list could not be loaded'} error={p.error} onRetry={p.onRetry} className="py-10" />
      </KeepFocus>,
    )
  else if (nothing && t.filter.filtered)
    state0 = part('empty', 'div', {}, p.emptyFiltered ?? <EmptyState icon={SearchX} title="Nothing matches" action={<Button onClick={t.filter.clear}>Clear search and filters</Button>} className="py-10" />)
  else if (nothing) state0 = part('empty', 'div', {}, p.empty ?? <EmptyState title="Nothing here yet" className="py-10" />)

  const actionsOf = (row: T) => p.rowActions && <RowActionsMenu label={rowName(t, p, row)} actions={p.rowActions(row)} />
  return (
    <Context.Provider value={context}>
      {part(
        'root',
        'div',
        { 'data-table-root': '', className: 'flex min-w-0 flex-col gap-3', ...(density && { 'data-density': density }), ...(rowHeight && { style: { '--table-row-height': `${rowHeight}px` } }) },
        p.toolbar ? p.toolbar === true ? <Toolbar><Search placeholder={p.searchPlaceholder} /><ColumnMenu className="ml-auto" /></Toolbar> : part('toolbar', 'div', { className: toolbarClass }, p.toolbar) : null,
        p.bulkActions ? <BulkActions>{p.bulkActions as (s: BulkContext<never>) => React.ReactNode}</BulkActions> : null,
        stale && !failedMore ? <Stale part={part} title={p.errorTitle} error={p.error} onRetry={p.onRetry} /> : null,
        cards && !state0
          ? part(
              'cards',
              'ul',
              { ref: keepCards, 'data-table-main': '', 'aria-label': label, 'aria-busy': busy || (t.loading && !p.error) || undefined, className: cn('flex flex-col gap-2 transition-opacity', busy && 'opacity-60') },
              t.loading
                ? Array.from({ length: p.loadingRows ?? 6 }, (_, i) => (
                    <li key={i}>
                      <Skeleton className="h-20 rounded-lg" />
                    </li>
                  ))
                : t.rows.map((r) => (
                    <React.Fragment key={r.id}>
                      {part('card', 'li', { 'data-selected': t.selection.isSelected(r.id) || undefined }, p.renderCard!(r.original, { selected: t.selection.isSelected(r.id), toggleSelected: () => t.selection.toggle(r.id), actions: actionsOf(r.original) }))}
                    </React.Fragment>
                  )),
            )
          : cards
            ? state0
            : <Grid p={p as never} t={t as never} part={part} below={state0} actionsOf={actionsOf as never} keep={landing?.id} onLeave={() => setLanding(undefined)} />,
        <More part={part} more={p.loadMore} auto={p.autoLoad} error={p.error} onGone={(root) => (leftMore.current = root)} />,
        (t.paging.enabled && !p.embedded) || p.cursor ? <Pagination pageSizes={p.pageSizes} cursor={p.cursor} /> : null,
      )}
    </Context.Provider>
  )
}

interface StaleProps {
  part: PartRenderer<DataTablePart>
  title?: string
  error: unknown
  onRetry?: () => unknown
}

function Stale({ part, ...props }: StaleProps) {
  if (useAskedToSignIn(props.error)) return null
  return part(
    'error',
    'div',
    {},
    <KeepFocus>
      <StaleNotice {...props} />
    </KeepFocus>,
  )
}

function StaleNotice({ title = 'The list could not be reloaded', error, onRetry }: Omit<StaleProps, 'part'>) {
  // As in ErrorState, only a message that was written for people is shown.
  const { expected, message } = error as { expected?: boolean; message?: string }
  return (
    <Notice tone="warning" icon actions={onRetry && <RetryButton size="sm" className="pointer-coarse:h-11" onRetry={onRetry} label="Try again" />}>
      {/* The alert is the text alone: the button's changes would say all of it again. */}
      <div role="alert">
        <p className="font-medium">{title}</p>
        {expected && message ? <p>{message}</p> : null}
        <p>These rows may be out of date.</p>
      </div>
    </Notice>
  )
}

function rowName<T extends RowData>(t: DataTableInstance<T>, p: Pick<DataTableViewProps<T>, 'rowLabel'>, row: T): string {
  if (p.rowLabel) return p.rowLabel(row)
  const first = t.columns.find((c) => !c.filterOnly && !c.defaultHidden)
  const v = first && columnValue(first, row)
  return typeof v === 'string' || typeof v === 'number' ? String(v) : t.rowId(row)
}

/** The widths of the columns with checkboxes, row details and row actions. */
const CONTROL_WIDTH = 36
const ACTIONS_WIDTH = 48

interface GridProps<T extends RowData> {
  p: DataTableViewProps<T>
  t: DataTableInstance<T>
  part: PartRenderer<DataTablePart>
  below: React.ReactNode
  actionsOf: (row: T) => React.ReactNode
  /** A row that the focus was sent to: it and its neighbours are on the page even when out of view. */
  keep?: string
  /** The focus has left the table. */
  onLeave: () => void
}

function Grid<T extends RowData>({ p, t, part, below, actionsOf, keep, onLeave }: GridProps<T>) {
  const { label, busy, virtualHeight, onRowClick, renderExpanded } = p
  const scroll = React.useRef<HTMLDivElement>(null)
  const heads = React.useRef(new Map<string, HTMLTableCellElement>())
  const visible = t.table.getVisibleLeafColumns().map((c) => t.columnById.get(c.id)!)
  const sized = Object.keys(t.layout.value.widths).some((id) => visible.some((c) => c.id === id))
  const expandable = !!renderExpanded || t.rows.some((r) => r.getCanExpand())
  const before = (t.selection.enabled ? 1 : 0) + (expandable ? 1 : 0)
  // Room that was left empty when the widths were saved. Anything else that is stored there is ignored.
  const kept = t.layout.value.spareWidth
  const spare = sized && typeof kept === 'number' && kept > 0 && Number.isFinite(kept) ? kept : 0
  const [wider, setWider] = React.useState(false)
  const span = visible.length + before + (p.rowActions ? 1 : 0) + (spare ? 1 : 0)

  // Pinned columns stick at the sum of the widths before them, which only the browser knows.
  const { start, end } = t.layout.pinned
  const pinnedIds = [...start, ...end].filter((id) => visible.some((c) => c.id === id))
  const [offsets, setOffsets] = React.useState<Record<string, number>>({})
  const pinKey = pinnedIds.join()
  React.useLayoutEffect(() => {
    if (!pinKey) return
    const measure = () => {
      const next: Record<string, number> = {}
      const width = (id: string) => heads.current.get(id)?.offsetWidth ?? 0
      let x = width('#select') + width('#expand')
      next['#expand'] = width('#select')
      for (const id of start) {
        next[id] = x
        x += width(id)
      }
      x = width('#actions')
      for (const id of [...end].reverse()) {
        next[id] = x
        x += width(id)
      }
      setOffsets((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    heads.current.forEach((el) => ro.observe(el))
    return () => ro.disconnect()
  }, [pinKey, start, end, t.layout.value.widths, span])

  const lastStart = start.findLast((id) => pinnedIds.includes(id))
  const firstEnd = end.find((id) => pinnedIds.includes(id))
  const sticky = (id: string): { className?: string; style?: React.CSSProperties } => {
    const side = start.includes(id) || (start.length > 0 && (id === '#select' || id === '#expand')) ? 'left' : end.includes(id) || (end.length > 0 && id === '#actions') ? 'right' : undefined
    if (!side) return {}
    // One line where the pinned columns end.
    const edge = side === 'left' ? id === lastStart && 'border-r' : id === firstEnd && 'border-l'
    // The selected colour lets light through, so it lies on the table's own: what scrolls below stays
    // hidden. As a shadow it is mixed exactly as in the other cells, which a gradient is not.
    const picked = 'group-data-selected/row:bg-table group-data-selected/row:inset-shadow-[0_0_0_999px] group-data-selected/row:inset-shadow-table-row-selected'
    return { className: cn('sticky z-[5] bg-table group-hover/row:bg-table-row-hover', picked, edge), style: { [side]: offsets[id] ?? 0 } }
  }

  // Virtual rows. An expanded row is as high as its details, once they are measured.
  const details = React.useRef(new Map<string, number>())
  // The browser says how high the density's row is: a theme may give it in any unit.
  const densityRow = React.useRef<HTMLDivElement>(null)
  const [densityHeight, setDensityHeight] = React.useState<number>()
  const known = React.useRef<number>(undefined)
  // Where the box was while its rows had the known height.
  const place = React.useRef<number>(undefined)
  const newHeight = React.useRef<(height: number) => void>(undefined)
  // The place to show once the rows have this height.
  const moveTo = React.useRef<{ height: number; top: number }>(undefined)
  React.useEffect(() => {
    const el = densityRow.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => el.offsetHeight && newHeight.current!(el.offsetHeight))
    ro.observe(el)
    // The browser keeps the first row in place when rows come or go above it. With rows of a new height it
    // moves the box too, before the observer is called: that place is not the reader's.
    const box = scroll.current!
    const onScroll = () => void (el.offsetHeight === known.current && (place.current = box.scrollTop))
    // Captured, to read before the virtualizer renders: a layout between the two makes WebKit lose the row it keeps in place.
    box.addEventListener('scroll', onScroll, true)
    return () => {
      ro.disconnect()
      box.removeEventListener('scroll', onScroll, true)
    }
  }, [virtualHeight])
  const estimate = p.rowHeight ?? densityHeight ?? 36
  const virtual = useVirtualizer({
    count: virtualHeight ? t.rows.length : 0,
    getScrollElement: () => scroll.current,
    estimateSize: (i) => estimate + (renderExpanded && t.rows[i]?.getIsExpanded() ? (details.current.get(t.rows[i].id) ?? 160) : 0),
    getItemKey: (i) => t.rows[i]?.id ?? i,
    overscan: 12,
    // So that Tab and Shift+Tab find the rows beside the kept one.
    rangeExtractor: (range) => {
      const shown = defaultRangeExtractor(range)
      const at = keep === undefined ? -1 : t.rows.findIndex((r) => r.id === keep)
      if (at < 0) return shown
      return [...new Set([...shown, at - 1, at, at + 1])].filter((i) => i >= 0 && i < range.count).sort((a, b) => a - b)
    },
    // The header lies over the first rows, so the end of the area is that much further down.
    scrollPaddingEnd: 44,
  })
  const expandedKey = t.expansion.expanded.join()
  React.useLayoutEffect(() => virtual.measure(), [expandedKey, estimate, virtual])
  // Rows of another height keep the place: the first row in view stays first, and a focused row in view
  // stays in it. Worked out before the render, which would else take the focused row off the page.
  newHeight.current = (height) => {
    const old = known.current
    if (height === old) return
    known.current = height
    // A place that was restored before the rows had a height was not kept by onScroll.
    if (!old) place.current ??= scroll.current!.scrollTop
    setDensityHeight(height)
    const el = scroll.current!
    const top = place.current ?? virtual.scrollOffset ?? 0
    const first = virtual.getVirtualItemForOffset(top)
    // Not for the first measured height, which would move a restored scroll position.
    if (!old || p.rowHeight || !first) return
    /** Where a row will start. */
    const start = (index: number) => index * height + (renderExpanded ? t.rows.slice(0, index).reduce((sum, r) => sum + (r.getIsExpanded() ? (details.current.get(r.id) ?? 160) : 0), 0) : 0)
    let next = start(first.index) + ((top - first.start) / first.size) * (start(first.index + 1) - start(first.index))
    const row = el.contains(document.activeElement) ? document.activeElement!.closest<HTMLElement>('tr[data-index]') : null
    const focused = row && virtual.getVirtualItems().find((i) => i.index === Number(row.dataset.index))
    const view = el.clientHeight - el.querySelector('thead')!.offsetHeight
    // The footer is a row as well, and with reduced motion it still has its old height here.
    const footer = el.querySelector('tfoot')
    const covered = footer ? Math.max(height, footer.offsetHeight) : 0
    if (focused && focused.end > top && focused.start < top + view) next = Math.max(Math.min(next, start(focused.index)), start(focused.index) + height - view + covered)
    moveTo.current = { height, top: next }
    place.current = next
  }
  // Only in the render that has the new height: one with the old rows, such as for a scroll, would draw
  // rows far from the focused one. The box is scrolled after it, when the spacers are high enough.
  const move = moveTo.current?.height === densityHeight ? moveTo.current : undefined
  if (move) virtual.scrollOffset = move.top
  React.useLayoutEffect(() => {
    if (!move) return
    scroll.current!.scrollTop = move.top
    moveTo.current = undefined
  })
  const items = virtual.getVirtualItems()
  // A kept row can be apart from those in view: the room between them is left empty.
  const shown = virtualHeight ? items.flatMap((i, n) => (t.rows[i.index] ? [{ row: t.rows[i.index]!, index: i.index, gap: n ? i.start - items[n - 1]!.end : 0 }] : [])) : t.rows.map((row, index) => ({ row, index, gap: 0 }))
  const above = items[0]?.start ?? 0
  const under = virtualHeight ? virtual.getTotalSize() - (items.at(-1)?.end ?? 0) : 0

  // A region that scrolls has to be reachable by keyboard.
  const [scrolls, setScrolls] = React.useState(!!virtualHeight)
  const [, redraw] = React.useReducer((n: number) => n + 1, 0)
  React.useEffect(() => {
    const el = scroll.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let gone: false | 'hidden' | 'removed' = false
    const check = () => {
      if (gone && el.clientHeight && place.current !== undefined) {
        // A box that was taken off the page comes back at the top. One that was moved by the
        // application since is left there, and so is a hidden one: the browser keeps its place.
        if (gone === 'removed' && !el.scrollTop) el.scrollTop = place.current
        // The virtualizer reads the box once more after a scroll, and may have read 0 while it was
        // away. No scroll event tells it of a place that was kept. An event sent from here would
        // reach the application's onScroll, so the place is handed over.
        virtual.scrollOffset = el.scrollTop
        redraw()
      }
      gone = el.clientHeight ? false : el.isConnected ? 'hidden' : 'removed'
      setScrolls(el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
    }
    const ro = new ResizeObserver(check)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => ro.disconnect()
  }, [virtual])

  /** The up and down arrows move between rows, to the same control. */
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return
    const el = e.target as HTMLElement
    const tr = el.closest<HTMLElement>('tr[data-index]')
    if (!tr || el.matches('input:not([type=checkbox]), textarea, select, [aria-haspopup], [role=slider], [contenteditable=true]') || !scroll.current?.contains(el)) return
    const next = Number(tr.dataset.index) + (e.key === 'ArrowDown' ? 1 : -1)
    if (next < 0 || next >= t.rows.length) return
    // A focused row without a control has nothing to move to: the arrows scroll.
    if (el === tr && !tr.querySelector(FOCUSABLE)) return
    e.preventDefault()
    const at = [...tr.querySelectorAll(FOCUSABLE)].indexOf(el)
    const focus = () => {
      const all = scroll.current?.querySelector(`tr[data-index="${next}"]`)?.querySelectorAll<HTMLElement>(FOCUSABLE)
      const to = all?.[at] ?? all?.[0]
      to?.focus({ preventScroll: !!virtualHeight })
      return !!to
    }
    if (virtualHeight) virtual.scrollToIndex(next)
    if (!focus()) requestAnimationFrame(focus)
  }

  const setHead = (id: string) => (el: HTMLTableCellElement | null) => {
    if (el) heads.current.set(id, el)
    else heads.current.delete(id)
  }
  const widthOf = (c: Column<T>) => (t.layout.value.widths[c.id] ? `${t.layout.value.widths[c.id]}px` : c.width)
  /** What the area has left beside columns of these widths. */
  const roomBeside = (widths: number[]) => (scroll.current?.clientWidth ?? 0) - before * CONTROL_WIDTH - (p.rowActions ? ACTIONS_WIDTH : 0) - widths.reduce((a, b) => a + b, 0)
  /** The px a column asks for, before spare room is spread over it. */
  const askedWidth = (c: Column<T>) => {
    // A column that the screen size hides takes no room.
    if (!heads.current.get(c.id)?.offsetWidth) return 0
    const saved = t.layout.value.widths[c.id]
    if (saved) return saved
    if (!c.width) return Math.max(160, c.minWidth ?? 0)
    // Only the browser knows what a CSS width such as '8rem' or '20%' is in px.
    const probe = scroll.current!.appendChild(document.createElement('div'))
    probe.style.width = c.width
    const px = probe.offsetWidth
    probe.remove()
    return px
  }
  // The empty cell takes what the columns leave. In an area with clearly more
  // room than was saved, it gets the saved width instead, so that the browser
  // spreads the rest over the columns and the empty cell alike.
  React.useLayoutEffect(() => {
    const el = scroll.current
    if (!spare || !el) return
    const measure = () => setWider(roomBeside(visible.map(askedWidth)) > spare + visible.length)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  })
  /** Saves what every column on the page measures now, with one of them changed. */
  const resize = (id: string, width: number) => {
    const widths: Record<string, number> = Object.fromEntries(visible.map((c) => [c.id, heads.current.get(c.id)?.offsetWidth ?? 0]).filter(([, w]) => w))
    // A step that changes nothing, such as one at the minimum, leaves the layout as it is.
    if (width === widths[id]) return
    const narrower = width < (widths[id] ?? 0)
    widths[id] = width
    const room = roomBeside(Object.values(widths))
    // Room that the browser would spread over the columns would change this one
    // again, so it is saved as empty room. Widths are measured in whole px, which
    // alone can leave a px or so per column when nothing was narrowed.
    t.layout.resize(widths, room > (narrower || spare ? 0 : visible.length) ? room : 0)
  }
  // Before the last columns if those are pinned to the end, so that they stay there.
  const spareAt = visible.findLastIndex((c) => !end.includes(c.id)) + 1
  const withSpare = (cells: React.ReactNode[], filler: React.ReactNode) => (spare ? cells.toSpliced(spareAt, 0, filler) : cells)
  const cellClass = (c: Column<T>) => cn(alignment[c.align ?? 'left'], c.from && hiddenBelow[c.from], c.className)
  const narrow = 'w-px whitespace-nowrap'
  // No transition: with reduced motion every property gets one of 1 ms, and a width that is measured
  // right after a step would still be the old one.
  const headBase = 'transition-none h-(--table-header-height) border-b border-subtle bg-table-header px-(--table-cell-x) text-left text-micro whitespace-nowrap text-table-header-text'
  const [dragged, setDragged] = React.useState<string>()

  const header = (c: Column<T>) => {
    const i = t.sort.sorting.findIndex((s) => s.id === c.id)
    const now = t.sort.sorting[i]
    const pin = sticky(c.id)
    const movable = p.reorderable && c.hideable !== false
    return part(
      'headerCell',
      'th',
      {
        key: c.id,
        ref: setHead(c.id),
        scope: 'col',
        'data-column': c.id,
        'data-dragged': dragged === c.id || undefined,
        // In a sized table a column without a width gets what the others leave, which can be nothing:
        // one that is switched on after a resize. On its own cell, a column that the screen size hides asks for no room.
        style: { width: widthOf(c) ?? (sized ? `${Math.max(160, c.minWidth ?? 0)}px` : undefined), ...pin.style },
        'aria-sort': now ? (now.desc ? 'descending' : 'ascending') : undefined,
        className: cn(headBase, 'relative data-dragged:opacity-50', alignment[c.align ?? 'left'], c.from && hiddenBelow[c.from], c.className, c.headerClassName, pin.className && 'sticky z-[6]', c.id === lastStart && 'border-r', c.id === firstEnd && 'border-l'),
        ...(movable && {
          draggable: true,
          onDragStart: (e: React.DragEvent) => {
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', c.id)
            setDragged(c.id)
          },
          onDragOver: (e: React.DragEvent) => dragged && dragged !== c.id && e.preventDefault(),
          onDragEnd: () => setDragged(undefined),
          onDrop: (e: React.DragEvent) => {
            e.preventDefault()
            const order = t.layout.order
            if (dragged) t.layout.move(dragged, order.indexOf(dragged) < order.indexOf(c.id) ? order.slice(order.indexOf(c.id) + 1).find((x) => x !== dragged) : c.id)
            setDragged(undefined)
          },
        }),
      },
      c.sortable ? (
        <button type="button" onClick={(e) => t.sort.toggle(c.id, e.shiftKey)} className={cn('-mx-1 inline-flex h-6 [text-transform:inherit] items-center gap-1 rounded-xs px-1 hover:text-primary', now && 'text-primary')}>
          {c.header}
          {now ? now.desc ? <ArrowDown className="size-3" aria-hidden="true" /> : <ArrowUp className="size-3" aria-hidden="true" /> : null}
          {now && t.sort.sorting.length > 1 && <span className="text-muted">{i + 1}</span>}
        </button>
      ) : c.header === '' ? (
        <span className="sr-only">{c.label ?? c.id}</span>
      ) : (
        c.header
      ),
      p.resizable && c.resizable !== false ? <ResizeHandle name={columnName(c)} min={c.minWidth ?? 60} width={() => heads.current.get(c.id)?.offsetWidth ?? 0} onResize={(w) => resize(c.id, w)} /> : null,
    )
  }

  const footers = visible.some((c) => c.footer) && t.rows.length > 0
  return (
    <div className="contents">
      {part(
        'scroll',
        'div',
        {
          ref: scroll,
          ...(scrolls && { role: 'region', 'aria-label': `${label}, scrollable`, tabIndex: 0 }),
          onKeyDown,
          // Later: the focus has not arrived where it goes yet. When only the window
          // loses the focus, the row still has it then.
          ...(keep !== undefined && { onBlur: (e: React.FocusEvent) => !e.currentTarget.contains(e.relatedTarget) && setTimeout(() => !scroll.current?.contains(document.activeElement) && onLeave()) }),
          style: virtualHeight ? { height: virtualHeight } : { maxHeight: p.maxHeight },
          className: 'overflow-auto rounded-lg border border-subtle bg-table has-[>table:focus-visible]:outline-2 has-[>table:focus-visible]:outline-offset-2 has-[>table:focus-visible]:outline-(--focus-ring)',
        },
        part(
          'table',
          'table',
          {
            key: 'table',
            'data-table-main': '',
            'aria-label': label,
            'aria-busy': busy || (t.loading && !p.error) || undefined,
            'aria-rowcount': virtualHeight ? t.rows.length + 1 : undefined,
            style: sized ? { tableLayout: 'fixed' } : undefined,
            // Focused, the area around it shows the outline: the header would cover one on the table.
            className: 'w-full border-separate border-spacing-0 text-[13px] focus-visible:outline-none',
          },
          part(
            'head',
            'thead',
            { className: 'sticky top-0 z-10' },
            <tr>
              {t.selection.enabled && (
                <th ref={setHead('#select')} scope="col" style={{ width: CONTROL_WIDTH, ...sticky('#select').style }} className={cn(headBase, narrow, 'pr-0', start.length > 0 && 'sticky z-[6]')}>
                  <Checkbox aria-label="Select all rows" checked={t.selection.all ? true : t.selection.some ? 'indeterminate' : false} disabled={t.rows.length === 0} onCheckedChange={() => t.selection.toggleAll()} />
                </th>
              )}
              {expandable && (
                <th ref={setHead('#expand')} scope="col" style={{ width: CONTROL_WIDTH, ...sticky('#expand').style }} className={cn(headBase, narrow, 'pr-0', start.length > 0 && 'sticky z-[6]')}>
                  <span className="sr-only">Details</span>
                </th>
              )}
              {withSpare(visible.map(header), <td key="#spare" aria-hidden="true" data-spare="" style={{ width: wider ? spare : undefined }} className={cn(headBase, 'px-0')} />)}
              {p.rowActions && (
                <th ref={setHead('#actions')} scope="col" style={{ width: ACTIONS_WIDTH, ...sticky('#actions').style }} className={cn(headBase, narrow, end.length > 0 && 'sticky z-[6]')}>
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>,
          ),
          part(
            'body',
            'tbody',
            { className: cn('transition-opacity', busy && 'opacity-60') },
            above > 0 ? <Spacer height={above} span={span} /> : null,
            t.loading && !p.error
              ? Array.from({ length: p.loadingRows ?? 6 }, (_, i) => (
                  <tr key={i}>
                    {before > 0 && <td colSpan={before} className={cellPadding} />}
                    {withSpare(
                      visible.map((c) => (
                        <td key={c.id} className={cn(cellPadding, 'h-(--table-row-height)', cellClass(c))}>
                          <Skeleton className="h-3 w-3/5" />
                        </td>
                      )),
                      <td key="#spare" aria-hidden="true" className={cn(cellPadding, 'px-0')} />,
                    )}
                    {p.rowActions && <td className={cellPadding} />}
                  </tr>
                ))
              : null,
            shown.map(({ row: r, index, gap }) => {
              const own = p.rowProps?.(r.original)
              const picked = t.selection.isSelected(r.id)
              const open = r.getIsExpanded()
              const name = rowName(t, p, r.original)
              // No transition, as on the header's cells: with reduced motion a row of a new density would still
              // have its old height when the box is scrolled.
              const cellBase = cn(cellPadding, 'transition-none h-(--table-row-height) py-(--table-cell-y) text-secondary group-last/row:border-b-0')
              return (
                <React.Fragment key={r.id}>
                  {gap > 0 ? <Spacer height={gap} span={span} /> : null}
                  {part(
                    'row',
                    'tr',
                    {
                      ...own,
                      'data-index': index,
                      'data-id': r.id,
                      'data-selected': picked || r.id === p.selectedId || undefined,
                      'aria-rowindex': virtualHeight ? index + 2 : undefined,
                      onClick: (e: React.MouseEvent<HTMLTableRowElement>) => {
                        own?.onClick?.(e)
                        // The row is a larger target for the mouse; its first cell has the control for the keyboard.
                        if (onRowClick && !e.defaultPrevented && !(e.target as HTMLElement).closest('a, button, input, label, select, [role=menuitem]') && !window.getSelection()?.toString()) onRowClick(r.original)
                      },
                      className: cn('group/row data-selected:bg-table-row-selected', onRowClick && 'cursor-pointer', (onRowClick || t.selection.enabled) && 'hover:bg-table-row-hover', own?.className),
                    },
                    t.selection.enabled ? (
                      <td className={cn(cellBase, 'pr-0', sticky('#select').className)} style={sticky('#select').style}>
                        {t.selection.canSelect(r.original) && <Checkbox aria-label={`Select ${name}`} checked={picked} onClick={(e) => t.selection.toggle(r.id, !picked, e.shiftKey)} />}
                      </td>
                    ) : null,
                    expandable ? (
                      <td className={cn(cellBase, 'pr-0', sticky('#expand').className)} style={sticky('#expand').style}>
                        {r.getCanExpand() && (
                          <IconButton size="icon-sm" tooltip={false} label={`${open ? 'Hide' : 'Show'} details of ${name}`} aria-expanded={open} icon={<ChevronRight className={cn('transition-transform', open && 'rotate-90')} />} onClick={() => t.expansion.toggle(r.id)} style={r.depth ? { marginLeft: r.depth * 16 } : undefined} />
                        )}
                      </td>
                    ) : null,
                    ...withSpare(
                      visible.map((c) => {
                        const pin = sticky(c.id)
                        return part('cell', c.rowHeader ? 'th' : 'td', { key: c.id, scope: c.rowHeader ? 'row' : undefined, 'data-column': c.id, style: pin.style, className: cn(cellBase, c.rowHeader && 'text-left font-normal', cellClass(c), pin.className, sized && 'truncate') }, c.cell(r.original))
                      }),
                      <td key="#spare" aria-hidden="true" className={cn(cellBase, 'px-0')} />,
                    ),
                    p.rowActions ? (
                      <td className={cn(cellBase, 'text-right', sticky('#actions').className)} style={sticky('#actions').style}>
                        {actionsOf(r.original)}
                      </td>
                    ) : null,
                  )}
                  {open &&
                    renderExpanded &&
                    part(
                      'expandedRow',
                      'tr',
                      {
                        'data-expanded': '',
                        ref: (el: HTMLElement | null) => {
                          if (!el || !virtualHeight || details.current.get(r.id) === el.offsetHeight) return
                          details.current.set(r.id, el.offsetHeight)
                          virtual.measure()
                        },
                      },
                      <td colSpan={span} className="border-b border-subtle bg-canvas p-(--space-card) text-secondary">
                        {renderExpanded(r.original)}
                      </td>,
                    )}
                </React.Fragment>
              )
            }),
            under > 0 ? <Spacer height={under} span={span} /> : null,
          ),
          footers
            ? part(
                'footer',
                'tfoot',
                { className: 'sticky bottom-0 z-10' },
                <tr>
                  {before > 0 && <td colSpan={before} className="border-t border-default bg-table-header" />}
                  {withSpare(
                    visible.map((c) =>
                      part('footerCell', 'td', { key: c.id, className: cn('transition-none h-(--table-row-height) border-t border-default bg-table-header px-(--table-cell-x) font-medium text-primary tabular', cellClass(c)) }, aggregate(c, t.matching())),
                    ),
                    <td key="#spare" aria-hidden="true" className="border-t border-default bg-table-header" />,
                  )}
                  {p.rowActions && <td className="border-t border-default bg-table-header" />}
                </tr>,
              )
            : null,
        ),
        below,
        // As high as a row. Fixed, so that it makes nothing scroll.
        virtualHeight ? <div key="density" ref={densityRow} aria-hidden="true" className="pointer-events-none invisible fixed h-(--table-row-height) w-0 transition-none" /> : null,
      )}
    </div>
  )
}

/** aggregate is what a column's footer shows for some rows. */
export function aggregate<T>(c: Column<T>, rows: T[]): React.ReactNode {
  if (!c.footer) return null
  if (typeof c.footer === 'function') return c.footer(rows)
  const write = c.format ?? ((n: number) => formatCount(Math.round(n * 100) / 100))
  if (c.footer === 'count') return write(rows.length)
  const values = rows.map((r) => columnValue(c, r)).filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  if (values.length === 0) return '–'
  const sum = values.reduce((a, b) => a + b, 0)
  if (c.footer === 'min' || c.footer === 'max') return write(values.sort(compareValues).at(c.footer === 'min' ? 0 : -1)!)
  return write(c.footer === 'sum' ? sum : sum / values.length)
}

function Spacer({ height, span }: { height: number; span: number }) {
  return (
    <tr aria-hidden="true">
      {/* No transition: with reduced motion it would get one of 1 ms, and the next scroll would be worked out from the old height. */}
      <td colSpan={span} className="transition-none" style={{ height, padding: 0 }} />
    </tr>
  )
}

/** The edge of a header: drag it, or focus it and use the left and right arrows. */
function ResizeHandle({ name, min, width, onResize }: { name: string; min: number; width: () => number; onResize: (px: number) => void }) {
  const drag = React.useRef<{ x: number; width: number } | undefined>(undefined)
  const [now, setNow] = React.useState<number>()
  const set = (w: number) => {
    const px = Math.max(min, Math.round(w))
    setNow(px)
    onResize(px)
  }
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- a focusable separator is a widget
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`Width of ${name}`}
      aria-valuemin={min}
      aria-valuemax={2000}
      aria-valuenow={now ?? min}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      onFocus={() => setNow(width())}
      onPointerDown={(e) => {
        e.preventDefault()
        e.stopPropagation()
        drag.current = { x: e.clientX, width: width() }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => drag.current && set(drag.current.width + e.clientX - drag.current.x)}
      onPointerUp={() => (drag.current = undefined)}
      onPointerCancel={() => (drag.current = undefined)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        set(width() + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 50 : 10))
      }}
      className="absolute inset-y-0 -right-1 z-[7] w-2 cursor-col-resize touch-none after:absolute after:inset-y-1.5 after:left-1/2 after:w-px after:bg-strong after:opacity-0 hover:after:opacity-100 focus-visible:after:opacity-100"
    />
  )
}

/** RowActionsMenu is the menu at the end of a row; it works on cards too. */
export function RowActionsMenu({ label, actions }: { label: string; actions: (RowAction | false | null | undefined)[] }) {
  const list = actions.filter((a): a is RowAction => !!a)
  if (list.length === 0) return null
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${label}`}>
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        {list.map((a) => (
          <React.Fragment key={a.label}>
            {a.separated && <DropdownMenu.Separator />}
            <DropdownMenu.Item onSelect={a.onSelect} destructive={a.destructive} disabled={a.disabled} shortcut={a.shortcut}>
              {a.icon} {a.label}
            </DropdownMenu.Item>
          </React.Fragment>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu>
  )
}

const toolbarClass = 'flex flex-wrap items-center gap-(--space-inline)'
function Toolbar({ children, className }: { children: React.ReactNode; className?: string }) {
  return useTableContext().part('toolbar', 'div', { role: 'search', className: cn(toolbarClass, className) }, children)
}

/** The search field, for all columns (client) or for the server. It waits for a pause in typing. */
function Search({ placeholder = 'Search…', delay = 200, className, ...props }: Omit<InputProps, 'value' | 'onChange' | 'type'> & { delay?: number }) {
  const { search, setSearch } = useTableContext().t.filter
  const [text, setText] = React.useState(search)
  const sent = React.useRef(search)
  // The search was changed elsewhere, for example by the back button.
  React.useEffect(() => {
    if (search !== sent.current) setText(search)
    sent.current = search
  }, [search])
  React.useEffect(() => {
    if (text === sent.current) return
    const go = () => {
      sent.current = text
      setSearch(text)
    }
    if (!text) return go()
    const timer = setTimeout(go, delay)
    return () => clearTimeout(timer)
  }, [text, delay, setSearch])
  return <SearchInput aria-label={props['aria-label'] ?? placeholder.replace(/…$/, '')} {...props} placeholder={placeholder} value={text} onValueChange={setText} className={cn('w-64 max-sm:w-full', className)} />
}

/** A filter with one choice, as a select. For anything else use the table's `filter.setFilter`. */
function Filter({ column, label, options, className }: { column: string; label: string; options: readonly { value: string; label: string }[]; className?: string }) {
  const { filters, setFilter } = useTableContext().t.filter
  const v = filters[column]
  return (
    <NativeSelect aria-label={label} className={cn('w-40 max-sm:flex-[1_1_8rem]', className)} value={isEmptyFilter(v) ? '' : String(v)} onChange={(e) => setFilter(column, e.target.value)}>
      <option value="">{label}: any</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </NativeSelect>
  )
}

function ClearFilters({ children = 'Clear' }: { children?: React.ReactNode }) {
  const { filter } = useTableContext().t
  if (!filter.filtered) return null
  return (
    <Button variant="ghost" size="sm" className="pointer-coarse:h-11" onClick={filter.clear}>
      <X aria-hidden="true" /> {children}
    </Button>
  )
}

/** Shows, hides, orders and pins columns. */
function ColumnMenu({ label = 'Columns', className }: { label?: string; className?: string }) {
  const { t } = useTableContext()
  const { layout } = t
  const columns = layout.order.map((id) => t.columnById.get(id)!)
  return (
    <Popover>
      <Popover.Trigger asChild>
        <Button className={cn('pointer-coarse:h-11', className)}>
          <Columns3 aria-hidden="true" /> {label}
        </Button>
      </Popover.Trigger>
      <Popover.Content align="end" aria-label={label} className="max-h-[min(28rem,var(--radix-popover-content-available-height))] overflow-y-auto p-2">
        <ul className="flex flex-col">
          {columns.map((c, i) => {
            const name = columnName(c)
            const pinned = layout.pinned.start.includes(c.id) || layout.pinned.end.includes(c.id)
            return (
              <li key={c.id} className="group flex min-h-8 items-center gap-1 rounded-sm pl-1.5 hover:bg-elevated-hover pointer-coarse:min-h-11">
                <label className="flex min-w-0 flex-1 items-center gap-2.5 text-[13px] text-primary">
                  <Checkbox checked={layout.isVisible(c.id)} disabled={c.hideable === false} onCheckedChange={(on) => layout.setVisible(c.id, on === true)} />
                  <span className="truncate">{name}</span>
                </label>
                <IconButton size="icon-sm" className="pointer-coarse:size-11" tooltip={false} label={`${pinned ? 'Unpin' : 'Pin'} ${name}`} aria-pressed={pinned} icon={pinned ? <PinOff /> : <Pin />} onClick={() => layout.pin(c.id, pinned ? false : 'start')} />
                <IconButton size="icon-sm" className="pointer-coarse:size-11" tooltip={false} label={`Move ${name} up`} disabled={i === 0} icon={<ArrowUp />} onClick={() => layout.move(c.id, layout.order[i - 1])} />
                <IconButton size="icon-sm" className="pointer-coarse:size-11" tooltip={false} label={`Move ${name} down`} disabled={i === columns.length - 1} icon={<ArrowDown />} onClick={() => layout.move(c.id, layout.order[i + 2])} />
              </li>
            )
          })}
        </ul>
        <Button variant="ghost" size="sm" block className="mt-1.5 pointer-coarse:h-11" onClick={layout.reset}>
          <ArrowDownUp aria-hidden="true" /> Reset columns
        </Button>
      </Popover.Content>
    </Popover>
  )
}

/** Appears while rows are selected. */
function BulkActions<T>({ children, className }: { children: (s: BulkContext<T>) => React.ReactNode; className?: string }) {
  const { t, part } = useTableContext()
  const n = t.selection.selected.length
  if (n === 0) return null
  return part(
    'bulkActions',
    'div',
    { role: 'toolbar', 'aria-label': 'Selected rows', className: cn('flex flex-wrap items-center gap-(--space-inline) rounded-md border border-accent/25 bg-accent-soft py-1.5 pr-1.5 pl-3', className) },
    <span role="status" className="mr-auto text-[13px] font-medium text-accent-fg">
      {formatCount(n)} selected
    </span>,
    children({ rows: t.selection.rows() as T[], ids: t.selection.selected, clear: t.selection.clear }),
    <Button size="sm" variant="ghost" onClick={t.selection.clear}>
      Clear selection
    </Button>,
  )
}

function Pagination({ pageSizes = [25, 50, 100], cursor, className }: { pageSizes?: readonly number[]; cursor?: CursorPaging; className?: string }) {
  const { t, part } = useTableContext()
  const { page, pageCount, total, canNext, canPrevious, go, resize, enabled } = t.paging
  const first = page.index * page.size + 1
  const last = total === undefined ? first + t.rows.length - 1 : Math.min(total, first + page.size - 1)
  const sizes = pageSizes.includes(page.size) ? pageSizes : [...pageSizes, page.size].sort((a, b) => a - b)
  return part(
    'pagination',
    'nav',
    { 'aria-label': 'Pages', className: cn('flex flex-wrap items-center justify-between gap-3 text-meta font-normal text-muted', className) },
    enabled ? (
      <div className="flex items-center gap-3">
        <span role="status" className="tabular">
          {total === 0 || t.rows.length === 0 ? 'No rows' : `${formatCount(first)}–${formatCount(last)}${total === undefined ? '' : ` of ${formatCount(total)}`}`}
        </span>
        {pageSizes.length > 0 && (
          <NativeSelect inputSize="sm" aria-label="Rows per page" className="w-28" value={page.size} onChange={(e) => resize(Number(e.target.value))}>
            {sizes.map((s) => (
              <option key={s} value={s}>
                {s} rows
              </option>
            ))}
          </NativeSelect>
        )}
      </div>
    ) : (
      <span />
    ),
    <div className="flex items-center gap-1.5">
      {pageCount !== undefined && enabled && !cursor && (
        <span className="mr-1 tabular">
          Page {page.index + 1} of {formatCount(pageCount)}
        </span>
      )}
      <IconButton variant="secondary" size="icon-sm" label="Previous page" icon={<ChevronLeft />} disabled={cursor ? !cursor.hasPrevious : !canPrevious} onClick={() => (cursor ? cursor.onPrevious() : go(page.index - 1))} />
      <IconButton variant="secondary" size="icon-sm" label="Next page" icon={<ChevronRight />} disabled={cursor ? !cursor.hasNext : !canNext || (total === undefined && t.rows.length < page.size)} onClick={() => (cursor ? cursor.onNext() : go(page.index + 1))} />
    </div>,
  )
}

function More({ part, more, auto, error, onGone }: { part: PartRenderer<DataTablePart>; more: MoreRows | undefined; auto: boolean | undefined; error: unknown; onGone: (root: Element) => void }) {
  const end = React.useRef<HTMLDivElement>(null)
  const latest = React.useRef(more)
  React.useEffect(() => {
    latest.current = more
  })
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError: failed } = more ?? {}
  React.useEffect(() => {
    // After a failure the reader decides: the end that is in view would ask without end. And
    // while the whole list is loaded again, which has an error until it works, asking would
    // cancel that load.
    if (!auto || !hasNextPage || isFetchingNextPage || failed || error || !end.current || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && void latest.current?.fetchNextPage(), { rootMargin: '300px' })
    io.observe(end.current)
    return () => io.disconnect()
  }, [auto, hasNextPage, isFetchingNextPage, failed, error])
  const askedToSignIn = useAskedToSignIn(failed ? error : undefined)
  if (!more || !hasNextPage) return null
  return (
    <KeepFocus onGone={onGone}>
      <div ref={end} className="flex flex-wrap items-center justify-center gap-3">
        {/* Gone while it tries, so that a second failure is announced too. */}
        {failed && !isFetchingNextPage && !askedToSignIn ? part('error', 'p', { role: 'alert', className: 'text-[13px] text-danger-fg' }, 'More could not be loaded.') : null}
        {/* Not `loading`: a disabled button loses the focus. */}
        <Button aria-busy={isFetchingNextPage || undefined} aria-disabled={isFetchingNextPage || undefined} onClick={() => !isFetchingNextPage && void more.fetchNextPage()}>
          {isFetchingNextPage && <Spinner className="text-current" size={14} />}
          Load more
        </Button>
      </div>
    </KeepFocus>
  )
}

/**
 * DataTable is a dense table. The short form needs label, columns, rows and
 * rowId; everything else is switched on by its prop. For a layout of your own
 * make the table with useDataTable and compose the parts in DataTable.Root.
 */
export const DataTable = Object.assign(DataTableRoot, { Root: TableRoot, View, Toolbar, Search, Filter, ClearFilters, ColumnMenu, BulkActions, Pagination })

declare module '../theme/registry.js' {
  interface ComponentThemes {
    DataTable: ComponentTheme<DataTableViewProps<unknown>, DataTablePart>
  }
}
