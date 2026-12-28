# Tables

`@aurimasniekis/ts-x-ui/tables` draws dense tables on TanStack Table and Virtual. A table needs a label, columns, rows and a row id:

```tsx
import { cells, DataTable, type Column } from '@aurimasniekis/ts-x-ui/tables'

const columns: Column<Volume>[] = [
  { id: 'name', header: 'Name', sortable: true, cell: cells.link((v) => v.name, { to: (v) => `/volumes/${v.id}` }) },
  { id: 'status', header: 'Status', cell: cells.status((v) => v.status, { ok: { label: 'OK', tone: 'success' } }) },
  { id: 'size', header: 'Size', sortable: true, align: 'right', cell: cells.bytes((v) => v.size) },
  { id: 'created_at', header: 'Created', from: 'md', cell: cells.relative((v) => v.created_at) },
]

<DataTable label="Volumes" columns={columns} rows={query.data} rowId={(v) => v.id} error={query.error} onRetry={() => query.refetch()} />
```

`rows={undefined}` is loading. `error` takes the place of the rows when there are none. When a reload fails while rows are shown, they stay, with a notice above them that they may be out of date; `onRetry` adds a button to it. Return the promise of the load from it, as in `onRetry={() => query.refetch()}`, so that the button shows that it runs and that it failed again. Pass `error` as it comes from the query, and `errorTitle` for its heading, one that is right with and without rows. With `loadMore={query}` of an infinite query, a failed next page is said beside "Load more" instead, and `autoLoad` waits for the reader. When the last page takes "Load more" away while it has the focus, the focus goes to the first new row or card. Keep `columns` stable: outside the component, or in `useMemo` when they depend on data. They may change while the table is shown.

A column sorts, searches, filters and sums by the row's property with its `id`; give `value` when that is something else.

## What a prop turns on

| Prop | Effect |
| --- | --- |
| `sortable` on a column, `multiSort` | Sorting; Shift and a click add a column |
| `toolbar` | A search field and the column menu; or your own toolbar |
| `defaultPage={{ index: 0, size: 50 }}` | Pages |
| `cursor`, `loadMore`, `autoLoad` | Previous and next by cursor, or "Load more" (an infinite query fits `loadMore`) |
| `selectable`, `bulkActions` | Checkboxes, Shift for a range, and a bar for the selected rows |
| `rowActions` | A menu at the end of each row |
| `renderExpanded`, `subRows` | Details below a row, or a tree |
| `resizable`, `reorderable`, `pin` on a column | Widths, order and columns that stay in view |
| `saveAs="volumes"` | Remembers the layout of the columns |
| `virtualHeight="60vh"` | Renders only the rows in view; rows then have one height |
| `maxHeight` | A scroll area with the header in view |
| `renderCard` | Cards on phones |
| `footer` on a column | `sum`, `average`, `min`, `max`, `count` or a function; `format` writes it |
| `density`, `rowHeight` | Height of the rows of this table |

`onRowClick` makes the whole row a target for the mouse. The keyboard needs a link or button in the first column as well.

Give `rowLabel` when the first column is a number or a date. Without it a row is named by the raw value, such as `1201` where the cell shows `1,201`, so a focus that goes back to a row's control by its label finds none. `rowLabel={(v) => v.name}` names the row by what a person reads.

## Columns that start hidden, and columns that only filter

```tsx
const columns: Column<Volume>[] = [
  // …
  { id: 'owner', header: 'Owner', defaultHidden: true, cell: (v) => v.owner },
  { id: 'region', header: 'Region', filterOnly: true, cell: () => null },
]

<DataTable … toolbar={<><DataTable.Filter column="region" label="Region" options={regions} /><DataTable.ColumnMenu /></>} />
```

`defaultHidden` leaves a column off until a person switches it on in the columns menu. A saved layout keeps what the person chose, "Reset columns" hides it again, and a layout saved before the column was there leaves it hidden. A layout that already says whether the column is shown wins. A hidden column is searched like any other; `searchable: false` leaves it out.

`filterOnly` is a column that is never shown and is not in the columns menu. `DataTable.Filter`, `filters` and `useTableURLState` use it by its `id`, in both modes, and `value` and `filter` work as for any column. The search leaves it out unless it has `searchable: true`. The table never calls its `cell`.

An address or saved state can set a filter that has no control on the page. Put `DataTable.ClearFilters` in the toolbar, so that a person can see and clear it.

The table has no export of its own. One that you write from `t.matching()` and `t.columns` sees every column: skip those with `filterOnly`, or take the shown ones from `t.layout.order.filter(t.layout.isVisible)`.

On phones the filters wrap below the search field, two in a row.

In a `resizable` table, the first change of a width saves the widths of the columns on the page. From then on, a column without a saved or own `width`, such as one that is switched on later or one that `from` had left out, starts at 160 px (or its `minWidth`, if larger). The table scrolls when the columns need more room than it has, and spreads spare room over them when they need less.

A width changes by exactly the step of the key or the drag. When the columns then no longer fill the table, the room they leave stays empty after the last column (before the last columns, if those are pinned to the end). That is what narrowing does; widening can leave room too, when it is done in a wider area than the widths were saved in, because the columns with checkboxes and row actions go back to their own widths. The layout keeps the room in px as `spareWidth`. In a wider area, such as a larger window or after a column is hidden, the columns and the empty room grow together. Widening the columns until they fill the table removes it, and so does "Reset columns". If a server or a schema checks the layouts you store, let it accept `spareWidth`.

## Client or server

Without handlers the table sorts, searches, filters and pages the rows it has. With `onSortChange`, `onSearchChange`, `onFiltersChange` or `onPageChange` it leaves that to you and shows the rows as they come; give `total` for the number of pages. `mode` overrides the guess.

To keep the view in the address, give `useTableURLState` functions of your router:

```tsx
const url = useTableURLState({
  get: (k) => search[k],
  set: (patch) => navigate({ search: (s) => ({ ...s, ...patch }), replace: true }),
  filters: { status: 'many' },
  pageSize: 50,
})
const list = useQuery(volumes({ sort: url.sort, q: url.search, ...url.filters, page: url.page }))
<DataTable {...url} total={list.data?.total} rows={list.data?.items} … />
```

It has handlers, so the server is in charge; add `mode="client"` to only keep the address.

## Your own layout

`useDataTable` is the table without its looks. Put the pieces where you want them:

```tsx
const t = useDataTable({ columns, rows, rowId: (v) => v.id, defaultPage: { index: 0, size: 24 } })

<DataTable.Root table={t} classNames={{ row: 'my-row' }}>
  <DataTable.Toolbar>
    <DataTable.Search />
    <DataTable.Filter column="status" label="Status" options={statuses} />
    <DataTable.ClearFilters />
  </DataTable.Toolbar>
  <DataTable.View<Volume> label="Volumes" />
  <DataTable.Pagination />
</DataTable.Root>
```

`View` takes the table and the changed parts from `Root`. In its place you can draw cards from `t.rows`: each has the row as `original`. `<DataTable table={t} label="Volumes" />` draws the usual table from it. `useSorting`, `useFilters`, `useSelection` and `usePagination` also work alone. `t.table` is the TanStack instance.

## Changing parts

`classNames`, `styles`, `slots` and `slotProps` take these parts: root, toolbar, scroll, table, head, headerCell, body, row, cell, expandedRow, footer, footerCell, empty, error, cards, card, bulkActions, pagination. `rowProps` gives one row its own class or attributes.

## Keyboard

Tab goes through the controls. Up and down move to the same control in the next row. On the edge of a header, left and right change the width (Shift: more). The column menu moves, pins and hides columns, so nothing depends on dragging.
