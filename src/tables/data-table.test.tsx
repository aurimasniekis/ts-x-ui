import * as React from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider, useInfiniteQuery } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cells, DataTable, useDataTable, useTableURLState, type Column, type DataTableProps } from './index.js'
import { localPreferences } from '../preferences/index.js'

interface Item {
  id: string
  name: string
  size: number
  kind: string | null
}
const items: Item[] = [
  { id: 'a', name: 'Item 10', size: 5, kind: 'disk' },
  { id: 'b', name: 'Item 2', size: 30, kind: null },
  { id: 'c', name: 'Item 1', size: 20, kind: 'tape' },
  { id: 'd', name: 'Other', size: 1, kind: 'disk' },
]
const columns: Column<Item>[] = [
  { id: 'name', header: 'Name', sortable: true, cell: (r) => <button type="button">{r.name}</button> },
  { id: 'size', header: 'Size', sortable: true, align: 'right', footer: 'sum', cell: (r) => r.size },
  { id: 'kind', header: 'Kind', sortable: true, cell: cells.status((r) => r.kind) },
]
const Table = (p: Partial<DataTableProps<Item>>) => <DataTable label="Items" columns={columns} rows={items} rowId={(r) => r.id} {...(p as object)} />
const names = () => within(screen.getByRole('table')).getAllByRole('button').map((b) => b.textContent).filter((t) => /^(Item|Other)/.test(t ?? ''))
const click = (name: string | RegExp, role = 'button') => userEvent.click(screen.getByRole(role, { name }))

beforeEach(() => localStorage.clear())

describe('DataTable', () => {
  it('sorts in the client, numbers in text by value and empty values last both ways', async () => {
    render(<Table />)
    await click('Name')
    expect(names()).toEqual(['Item 1', 'Item 2', 'Item 10', 'Other'])
    expect(screen.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('aria-sort', 'ascending')
    await click('Kind')
    expect(names().at(-1)).toBe('Item 2')
    await click('Kind')
    expect(names()[0]).toBe('Item 1')
    expect(names().at(-1)).toBe('Item 2')
  })

  it('leaves sorting to the server when it is told about it', async () => {
    const onSortChange = vi.fn()
    render(<Table sort={{ id: 'size', desc: false }} onSortChange={onSortChange} />)
    await click('Size')
    expect(onSortChange).toHaveBeenCalledWith({ id: 'size', desc: true }, [{ id: 'size', desc: true }])
    expect(names()).toEqual(items.map((i) => i.name))
  })

  it('sorts by several columns with Shift', async () => {
    const user = userEvent.setup()
    render(<Table multiSort />)
    await user.click(screen.getByRole('button', { name: 'Kind' }))
    await user.keyboard('{Shift>}')
    await user.click(screen.getByRole('button', { name: /^Size/ }))
    await user.keyboard('{/Shift}')
    expect(names()).toEqual(['Other', 'Item 10', 'Item 1', 'Item 2'])
  })

  it('searches, says when nothing matches and clears', async () => {
    render(<Table toolbar />)
    await userEvent.type(screen.getByRole('searchbox'), 'other')
    await waitFor(() => expect(names()).toEqual(['Other']))
    await userEvent.type(screen.getByRole('searchbox'), 'x')
    await screen.findByText('Nothing matches')
    await click(/Clear search and filters/)
    expect(names()).toHaveLength(4)
    expect(screen.getByRole('searchbox')).toHaveValue('')
  })

  it('pages, and starts over when the question changes', async () => {
    render(<Table defaultPage={{ index: 0, size: 3 }} toolbar={<DataTable.Filter column="kind" label="Kind" options={[{ value: 'disk', label: 'Disk' }]} />} />)
    expect(names()).toHaveLength(3)
    await click('Next page')
    expect(names()).toEqual(['Other'])
    expect(screen.getByText('4–4 of 4')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Kind'), 'disk')
    expect(names()).toEqual(['Item 10', 'Other'])
  })

  it('selects rows, ranges and all, and offers actions for them', async () => {
    const user = userEvent.setup()
    const remove = vi.fn()
    render(<Table selectable={(r) => r.id !== 'd'} bulkActions={({ ids }) => <button type="button" onClick={() => remove(ids)}>Delete</button>} />)
    expect(screen.queryByRole('checkbox', { name: 'Select Other' })).toBeNull()
    await user.click(screen.getByRole('checkbox', { name: 'Select Item 10' }))
    await user.keyboard('{Shift>}')
    await user.click(screen.getByRole('checkbox', { name: 'Select Item 1' }))
    await user.keyboard('{/Shift}')
    expect(screen.getByText('3 selected')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(remove).toHaveBeenCalledWith(['a', 'b', 'c'])
    await user.click(screen.getByRole('checkbox', { name: 'Select all rows' }))
    expect(screen.queryByText(/selected/)).toBeNull()
  })

  it('hides and moves columns and remembers it', async () => {
    const first = render(<Table toolbar saveAs="items" />)
    await click('Columns')
    await click('Size', 'checkbox')
    await click('Move Kind up')
    await click('Move Kind up')
    const heads = () => screen.getAllByRole('columnheader', { hidden: true }).map((h) => h.textContent)
    expect(heads()).toEqual(['Kind', 'Name'])
    first.unmount()
    expect(JSON.parse(localStorage.getItem('app.table.items')!).value.visible).toEqual({ size: false })
    render(<Table saveAs="items" />)
    expect(heads()).toEqual(['Kind', 'Name'])
  })

  it('resizes a column with the keyboard', async () => {
    const onLayoutChange = vi.fn()
    render(<Table resizable onLayoutChange={onLayoutChange} />)
    screen.getByRole('separator', { name: 'Width of Name' }).focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(onLayoutChange.mock.calls[0]![0].widths.name).toBe(60) // never below the least width
  })

  it('opens rows by mouse, but not from a control in them', async () => {
    const open = vi.fn()
    render(<Table onRowClick={open} rowActions={(r) => [{ label: 'Edit', onSelect: () => open(`edit ${r.id}`) }, false]} />)
    await userEvent.click(screen.getByText('30'))
    expect(open).toHaveBeenCalledExactlyOnceWith(items[1])
    await click('Item 10')
    expect(open).toHaveBeenCalledTimes(1)
    await click('Actions for Item 10')
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    expect(open).toHaveBeenLastCalledWith('edit a')
  })

  it('expands details, and moves between rows with the arrows', async () => {
    render(<Table renderExpanded={(r) => <p>About {r.name}</p>} />)
    await click('Show details of Item 2')
    expect(screen.getByText('About Item 2')).toBeInTheDocument()
    screen.getByRole('button', { name: 'Item 10' }).focus()
    await userEvent.keyboard('{ArrowDown}')
    expect(screen.getByRole('button', { name: 'Item 2' })).toHaveFocus()
  })

  it('shows trees', async () => {
    render(<DataTable label="Tree" columns={columns} rows={[items[0]!]} rowId={(r) => r.id} subRows={(r) => (r.id === 'a' ? [items[1]!] : undefined)} />)
    expect(names()).toEqual(['Item 10'])
    await click('Show details of Item 10')
    expect(names()).toEqual(['Item 10', 'Item 2'])
  })

  it('sums what matches in the footer', () => {
    render(<Table defaultFilters={{ kind: 'disk' }} />)
    expect(within(screen.getAllByRole('rowgroup')[2]!).getByText('6')).toBeInTheDocument()
  })

  it('shows loading, error and empty', async () => {
    const retry = vi.fn()
    const { rerender } = render(<Table rows={undefined} />)
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true')
    rerender(<Table rows={undefined} error={new Error('x')} onRetry={retry} />)
    await click(/Try again/)
    expect(retry).toHaveBeenCalled()
    rerender(<Table rows={[]} empty={<p>No items yet</p>} />)
    expect(screen.getByText('No items yet')).toBeInTheDocument()
  })

  it('keeps the rows when a reload fails, says so and offers a retry', async () => {
    const retry = vi.fn()
    const { rerender } = render(<Table />)
    expect(screen.queryByRole('alert')).toBeNull()
    rerender(<Table error={new Error('x')} onRetry={retry} />)
    expect(screen.getByRole('alert')).toHaveTextContent('The list could not be reloaded')
    expect(screen.getByRole('alert')).toHaveTextContent('These rows may be out of date.')
    expect(names()).toHaveLength(4)
    await click(/Try again/)
    expect(retry).toHaveBeenCalledOnce()
    rerender(<Table error={Object.assign(new Error('The disk is full.'), { expected: true })} errorTitle="The items could not be loaded" />)
    expect(screen.getByRole('alert')).toHaveTextContent('The items could not be loaded')
    expect(screen.getByRole('alert')).toHaveTextContent('The disk is full.')
    expect(screen.queryByRole('button', { name: /Try again/ })).toBeNull()
  })

  it('keeps the notice, not an error instead of the table, when a search finds none of the old rows', async () => {
    render(<Table toolbar error={new Error('x')} />)
    await userEvent.type(screen.getByRole('searchbox'), 'nothing like it')
    await screen.findByText('Nothing matches')
    expect(screen.getByRole('alert')).toHaveTextContent('These rows may be out of date.')
  })

  it('is not busy once loading has failed', () => {
    const { rerender } = render(<Table rows={undefined} />)
    rerender(<Table rows={undefined} error={new Error('x')} />)
    expect(screen.getByRole('table')).not.toHaveAttribute('aria-busy')
    // Other rows on their way are still loading.
    rerender(<Table rows={undefined} error={new Error('x')} busy />)
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true')
  })

  it.each([
    ['rows', {}],
    ['no rows', { rows: [] }],
    ['cards', { view: 'cards' as const, renderCard: (r: Item) => <p>{r.name}</p> }],
    ['cards after no rows', { view: 'cards' as const, renderCard: (r: Item) => <p>{r.name}</p>, rows: undefined }],
  ])('moves the focus to the table when a retry takes the error away: %s', async (name, props) => {
    const { rerender } = render(<Table {...props} error={new Error('x')} onRetry={() => {}} />)
    screen.getByRole('button', { name: /Try again/ }).focus()
    rerender(<Table {...props} rows={name === 'no rows' ? [] : items} />)
    const main = document.querySelector('[data-table-main]')
    await waitFor(() => expect(main).toHaveFocus())
    expect(main?.tagName).toBe(name.startsWith('cards') ? 'UL' : 'TABLE')
  })

  it('leaves the focus where it is when the notice goes away without it', async () => {
    const { rerender } = render(<Table toolbar error={new Error('x')} onRetry={() => {}} />)
    screen.getByRole('searchbox').focus()
    rerender(<Table toolbar />)
    await act(async () => {})
    expect(screen.getByRole('searchbox')).toHaveFocus()
  })

  it('shows that a retry runs, runs it once, and says when it failed again', async () => {
    let settle!: (result: { isError: boolean }) => void
    const retry = vi.fn(() => new Promise<{ isError: boolean }>((resolve) => (settle = resolve)))
    render(<Table error={new Error('x')} onRetry={retry} />)
    const button = screen.getByRole('button', { name: 'Try again' })
    await userEvent.click(button)
    expect(button).toHaveTextContent('Trying again')
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).not.toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Trying again')
    await userEvent.keyboard('{Enter}')
    expect(retry).toHaveBeenCalledOnce()
    await act(async () => settle({ isError: true }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('It failed again.'))
    expect(button).toHaveTextContent('Try again')
    expect(button).not.toHaveAttribute('aria-disabled')
    expect(button).toHaveFocus()
    await userEvent.click(button)
    expect(retry).toHaveBeenCalledTimes(2)
  })

  it('says at "Load more" that a next page failed, and waits for the reader', async () => {
    const seen: (() => void)[] = []
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private tell: (entries: { isIntersecting: boolean }[]) => void) {}
        observe = () => seen.push(() => this.tell([{ isIntersecting: true }]))
        disconnect = () => {}
      },
    )
    const fetchNextPage = vi.fn()
    const more = { hasNextPage: true, fetchNextPage }
    const failed = { ...more, isFetchNextPageError: true }
    const table = (loadMore: DataTableProps<Item>['loadMore'], error?: Error) => <Table autoLoad loadMore={loadMore} error={error} onRetry={() => {}} />
    const { rerender } = render(table(more))
    expect(seen).toHaveLength(1)
    rerender(table(failed, new Error('x')))
    expect(seen).toHaveLength(1)
    expect(screen.queryByText('These rows may be out of date.')).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('More could not be loaded.')
    const button = screen.getByRole('button', { name: 'Load more' })
    await userEvent.click(button)
    expect(fetchNextPage).toHaveBeenCalledOnce()
    // While it runs the message goes, so that a second failure is new; the button keeps the focus.
    rerender(table({ ...failed, isFetchingNextPage: true }, new Error('x')))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(fetchNextPage).toHaveBeenCalledOnce()
    // The last page arrived, without new rows.
    rerender(table({ ...more, hasNextPage: false }))
    await waitFor(() => expect(screen.getAllByRole('row').filter((r) => r.hasAttribute('data-id')).at(-1)).toHaveFocus())
    vi.unstubAllGlobals()
  })

  it.each([
    ['the first new row', 'table', items, 'c'],
    // Sorted by name the new "Item 1" comes first, and "Item 10" last of the old ones.
    ['the last row when the last page is empty', 'table', items.slice(0, 2), 'a'],
    ['the first new card', 'cards', items, 'c'],
    ['the last card when the last page is empty', 'cards', items.slice(0, 2), 'a'],
  ] as const)('gives the focus of "Load more" to %s', (_, view, after, id) => {
    const card = (r: Item) => <p>{r.name}</p>
    const table = (rows: Item[], hasNextPage: boolean) => <Table rows={rows} view={view} renderCard={card} defaultSort={{ id: 'name', desc: false }} loadMore={{ hasNextPage, fetchNextPage: () => {} }} />
    const { rerender } = render(table(items.slice(0, 2), true))
    screen.getByRole('button', { name: 'Load more' }).focus()
    rerender(table([...after], false))
    const name = items.find((i) => i.id === id)!.name
    const to = view === 'table' ? screen.getByRole('button', { name }).closest('tr') : screen.getByText(name).closest('li')
    expect(to).toHaveFocus()
    expect(to).toHaveAttribute('tabindex', '-1')
    act(() => to!.blur())
    expect(to).not.toHaveAttribute('tabindex')
  })

  it('leaves the arrows to the browser on a focused row without a control', () => {
    render(<Table columns={[{ id: 'name', header: 'Name', cell: (r) => r.name }]} />)
    const row = screen.getByText('Item 2').closest('tr')!
    // True when nothing prevented the key, so the page scrolls.
    expect(fireEvent.keyDown(row, { key: 'ArrowDown' })).toBe(true)
    expect(fireEvent.keyDown(row, { key: 'ArrowUp' })).toBe(true)
  })

  it('keeps drawing the focused row of a virtual table when only the window loses the focus', async () => {
    // jsdom has no layout
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(360)
    const many = Array.from({ length: 200 }, (_, i) => ({ id: String(i), name: `Item ${i}`, size: i, kind: null }))
    const table = (rows: Item[], hasNextPage: boolean) => <Table rows={rows} virtualHeight="360px" loadMore={{ hasNextPage, fetchNextPage: () => {} }} />
    const { rerender } = render(table(many.slice(0, 100), true))
    screen.getByRole('button', { name: 'Load more' }).focus()
    // The first new row is far out of view: it is drawn only because it has the focus.
    rerender(table(many, false))
    const row = () => document.querySelector('tr[data-id="100"]')
    await waitFor(() => expect(row()).toHaveFocus())
    // As when the window loses the focus: the event comes, the row stays the active element.
    fireEvent.focusOut(row()!)
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)))
    expect(row()).toHaveFocus()
    vi.restoreAllMocks()
  })

  it('keeps the focus of cards when a retry of the large error fails again', async () => {
    const table = (error?: Error) => <Table view="cards" renderCard={(r) => <p>{r.name}</p>} rows={undefined} error={error} onRetry={() => {}} />
    const { rerender } = render(table(new Error('x')))
    screen.getByRole('button', { name: 'Try again' }).focus()
    rerender(table())
    await waitFor(() => expect(screen.getByRole('list', { name: 'Items' })).toHaveFocus())
    rerender(table(new Error('x')))
    await waitFor(() => expect(document.activeElement).toContainElement(screen.getByRole('button', { name: 'Try again' })))
    rerender(<Table view="cards" renderCard={(r) => <p>{r.name}</p>} />)
    await waitFor(() => expect(screen.getByRole('list', { name: 'Items' })).toHaveFocus())
  })

  it('has only the text of the large error as the alert', () => {
    render(<Table rows={[]} error={new Error('x')} onRetry={() => {}} />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('The list could not be loaded')
    expect(alert).not.toContainElement(screen.getByRole('button', { name: 'Try again' }))
    expect(alert).not.toContainElement(screen.getByRole('status'))
  })

  it.each([
    ['brings new rows', false],
    ['fails and is still said', true],
  ])('with autoLoad, a reload after a failed next page %s', async (_, fails) => {
    vi.stubGlobal(
      'IntersectionObserver',
      // The end is in view all the time.
      class {
        constructor(private tell: (entries: { isIntersecting: boolean }[]) => void) {}
        observe = () => queueMicrotask(() => this.tell([{ isIntersecting: true }]))
        disconnect = () => {}
      },
    )
    let server = 'old'
    let asked = 0
    const fetchPage = async (page: number): Promise<Item[]> => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      if (page > 0) {
        asked++
        throw new Error('no next page')
      }
      if (server === 'down') throw new Error('no answer')
      return [{ id: 'a', name: `${server} row`, size: 1, kind: null }]
    }
    let reload!: () => Promise<unknown>
    function Page() {
      const query = useInfiniteQuery({ queryKey: ['items'], queryFn: ({ pageParam }) => fetchPage(pageParam), initialPageParam: 0, getNextPageParam: (_, pages) => pages.length })
      reload = () => query.refetch()
      return <Table rows={query.data?.pages.flat()} loadMore={query} autoLoad error={query.error} onRetry={reload} />
    }
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Page />
      </QueryClientProvider>,
    )
    await screen.findByText('More could not be loaded.')
    server = fails ? 'down' : 'new'
    await act(async () => void (await reload()))
    if (fails) {
      expect(await screen.findByText('These rows may be out of date.')).toBeInTheDocument()
      await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
      expect(screen.getByText('These rows may be out of date.')).toBeInTheDocument()
      expect(asked).toBe(1)
    } else {
      expect(await screen.findByRole('button', { name: 'new row' })).toBeInTheDocument()
      // Once the new rows are there, the next page is asked for again, once.
      await screen.findByText('More could not be loaded.')
      expect(asked).toBe(2)
    }
    vi.unstubAllGlobals()
  })

  it('draws cards, with the same rows', async () => {
    render(<Table view="cards" selectable defaultSort={{ id: 'size', desc: true }} renderCard={(r, o) => <button type="button" aria-pressed={o.selected} onClick={o.toggleSelected}>{r.name}</button>} />)
    expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Item 2', 'Item 1', 'Item 10', 'Other'])
    await click('Other')
    expect(screen.getByRole('button', { name: 'Other' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('renders only the rows in view when virtual', async () => {
    // jsdom has no layout
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(360)
    const many = Array.from({ length: 2000 }, (_, i) => ({ id: String(i), name: `Item ${i}`, size: i, kind: null }))
    render(<Table rows={many} virtualHeight="360px" />)
    await waitFor(() => expect(names()).toContain('Item 0'))
    expect(names().length).toBeLessThan(60)
    expect(screen.getByRole('table')).toHaveAttribute('aria-rowcount', '2001')
    vi.restoreAllMocks()
  })

  it('lets a caller change parts', () => {
    render(<Table classNames={{ row: 'my-row' }} slots={{ cell: (p: object) => <td {...p} data-mine="" /> }} />)
    const row = screen.getAllByRole('row')[1]!
    expect(row).toHaveClass('my-row')
    expect(within(row).getAllByRole('cell')[0]).toHaveAttribute('data-mine')
  })

  it('composes: View takes the table and the parts from Root and draws no second toolbar or pages', async () => {
    function Page() {
      const t = useDataTable({ columns, rows: items, rowId: (r) => r.id, defaultPage: { index: 0, size: 3 } })
      return (
        <DataTable.Root table={t} classNames={{ row: 'from-root', headerCell: 'from-root' }} slotProps={{ cell: { 'data-root': '' } }}>
          <DataTable.Toolbar>
            <DataTable.Search />
          </DataTable.Toolbar>
          <DataTable.View<Item> label="Items" classNames={{ row: 'from-view' }} rowProps={(r) => ({ 'data-kind': r.kind })} />
          <DataTable.Pagination />
        </DataTable.Root>
      )
    }
    render(<Page />)
    expect(screen.getAllByRole('search')).toHaveLength(1)
    expect(screen.getAllByRole('navigation', { name: 'Pages' })).toHaveLength(1)
    const row = screen.getAllByRole('row')[1]!
    expect(row).toHaveClass('from-view')
    expect(row).not.toHaveClass('from-root')
    expect(row).toHaveAttribute('data-kind', 'disk')
    expect(within(row).getAllByRole('cell')[0]).toHaveAttribute('data-root')
    expect(screen.getAllByRole('columnheader')[0]).toHaveClass('from-root')
    await click('Next page')
    expect(names()).toEqual(['Other'])
    await userEvent.type(screen.getByRole('searchbox'), 'item')
    await waitFor(() => expect(names()).toHaveLength(3))
  })

  it('says what is missing when View stands alone', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<DataTable.View label="Items" />)).toThrow(/DataTable\.Root/)
    quiet.mockRestore()
  })

  it('works without its looks, and takes new columns while shown', async () => {
    function List({ cols }: { cols: Column<Item>[] }) {
      const t = useDataTable({ columns: cols, rows: items, rowId: (r) => r.id, defaultSort: { id: 'size', desc: false } })
      return (
        <DataTable.Root table={t}>
          <DataTable.Search />
          <ul>
            {t.rows.map((r) => (
              <li key={r.id}>{t.columns.map((c) => (c.id === 'kind' ? r.original.kind : String(r.original[c.id as 'name']))).join(' ')}</li>
            ))}
          </ul>
        </DataTable.Root>
      )
    }
    const { rerender } = render(<List cols={columns.slice(0, 1)} />)
    await userEvent.type(screen.getByRole('searchbox'), 'item')
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(3))
    rerender(<List cols={columns.slice(0, 2)} />)
    expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Item 10 5', 'Item 1 20', 'Item 2 30'])
  })
})

describe('columns that only filter, and columns that start hidden', () => {
  const region: Column<Item> = { id: 'region', header: 'Region', filterOnly: true, value: (r) => (r.size > 10 ? 'north' : 'south'), cell: () => null }
  const hiddenKind: Column<Item> = { ...columns[2]!, defaultHidden: true }
  const all = [columns[0]!, columns[1]!, region]
  const regions = <DataTable.Filter column="region" label="Region" options={[{ value: 'north', label: 'North' }, { value: 'south', label: 'South' }]} />
  const heads = () => screen.getAllByRole('columnheader', { hidden: true }).map((h) => h.textContent)

  it('filters by a column that is never shown, and counts what is left', async () => {
    render(<Table columns={all} defaultPage={{ index: 0, size: 1 }} toolbar={<>{regions}<DataTable.ColumnMenu /></>} />)
    expect(heads()).toEqual(['Name', 'Size'])
    expect(screen.getByText('1–1 of 4')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Region'), 'north')
    expect(screen.getByText('1–1 of 2')).toBeInTheDocument()
    expect(names()).toEqual(['Item 2'])
    expect(within(screen.getAllByRole('row')[1]!).getAllByRole('cell')).toHaveLength(2)
    await click('Columns')
    expect(screen.queryByRole('checkbox', { name: 'Region' })).toBeNull()
  })

  it('keeps a column that only filters out, whatever the layout says', () => {
    const layout = { visible: { region: true }, order: ['region', 'name', 'size'], widths: {}, pinned: { region: 'start' as const } }
    render(<Table columns={all} layout={layout} defaultFilters={{ region: 'south' }} />)
    expect(heads()).toEqual(['Name', 'Size'])
    expect(names()).toEqual(['Item 10', 'Other'])
  })

  it('leaves room free after the last column, before those pinned to the end, when the layout says so', () => {
    const layout = { visible: {}, order: [], widths: { name: 100 }, pinned: { kind: 'end' as const } }
    const order = () => [...screen.getByRole('table').querySelectorAll('thead tr > *')].map((c) => (c.hasAttribute('data-spare') ? 'spare' : c.getAttribute('data-column')))
    const { rerender } = render(<Table layout={layout} />)
    expect(order()).toEqual(['name', 'size', 'kind'])
    // What is not a number of px is ignored.
    for (const spareWidth of [true, 'wide', -20, 0, Number.NaN, Infinity]) {
      rerender(<Table layout={{ ...layout, spareWidth: spareWidth as number }} />)
      expect(order()).toEqual(['name', 'size', 'kind'])
    }
    // A field the layout doesn't have is no error and leaves no room.
    rerender(<Table layout={{ ...layout, ...{ gap: 40 } }} />)
    expect(order()).toEqual(['name', 'size', 'kind'])
    rerender(<Table layout={{ ...layout, spareWidth: 40 }} />)
    expect(order()).toEqual(['name', 'size', 'spare', 'kind'])
    // Every row has the cell, so that the columns stay in line.
    for (const row of screen.getByRole('table').querySelectorAll('tbody tr, tfoot tr')) expect(row.children).toHaveLength(4)
  })

  it('does not search a column that only filters, unless it asks for that', async () => {
    const { unmount } = render(<Table columns={all} toolbar />)
    await userEvent.type(screen.getByRole('searchbox'), 'north')
    await screen.findByText('Nothing matches')
    unmount()
    render(<Table columns={[columns[0]!, { ...region, searchable: true }]} toolbar />)
    await userEvent.type(screen.getByRole('searchbox'), 'north')
    await waitFor(() => expect(names()).toEqual(['Item 2', 'Item 1']))
  })

  it('leaves such a filter to the server', async () => {
    const onFiltersChange = vi.fn()
    render(<Table columns={all} filters={{}} onFiltersChange={onFiltersChange} total={40} defaultPage={{ index: 0, size: 4 }} toolbar={regions} />)
    await userEvent.selectOptions(screen.getByLabelText('Region'), 'south')
    expect(onFiltersChange).toHaveBeenCalledWith({ region: 'south' })
    expect(heads()).toEqual(['Name', 'Size'])
    expect(names()).toEqual(items.map((i) => i.name))
    expect(screen.getByText('1–4 of 40')).toBeInTheDocument()
  })

  it('switches a hidden column on, remembers it, and resets it', async () => {
    const table = <Table columns={[columns[0]!, hiddenKind]} toolbar saveAs="hidden" storage={localPreferences} />
    const first = render(table)
    expect(heads()).toEqual(['Name'])
    await click('Columns')
    expect(screen.getByRole('checkbox', { name: 'Kind' })).not.toBeChecked()
    await click('Kind', 'checkbox')
    expect(heads()).toEqual(['Name', 'Kind'])
    first.unmount()
    render(table)
    expect(heads()).toEqual(['Name', 'Kind'])
    await click('Columns')
    await click('Reset columns')
    expect(heads()).toEqual(['Name'])
  })

  it('loads a layout saved before the columns changed', () => {
    const value = { visible: { size: false }, order: ['region', 'name', 'size'], widths: {}, pinned: { region: 'start' } }
    localStorage.setItem('app.table.older', JSON.stringify({ v: 1, value }))
    render(<Table columns={[columns[0]!, columns[1]!, region, hiddenKind]} saveAs="older" storage={localPreferences} />)
    expect(heads()).toEqual(['Name'])
  })

  it('does not name a row by a column that starts hidden', () => {
    render(<Table columns={[hiddenKind, columns[0]!]} selectable />)
    expect(screen.getByRole('checkbox', { name: 'Select Item 10' })).toBeInTheDocument()
  })

  it('names a row by its first column that is shown, and keeps it through TanStack', async () => {
    function Page() {
      const t = useDataTable({ columns: [region, columns[0]!, hiddenKind], rows: items, rowId: (r) => r.id, selectable: true })
      return (
        <>
          <button type="button" onClick={() => t.table.toggleAllColumnsVisible(true)}>
            All
          </button>
          <DataTable table={t} label="Items" />
        </>
      )
    }
    render(<Page />)
    expect(screen.getByRole('checkbox', { name: 'Select Item 10' })).toBeInTheDocument()
    expect(heads()).toEqual(['', 'Name'])
    await click('All')
    expect(heads()).toEqual(['', 'Name', 'Kind'])
  })
})

it('useTableURLState keeps the view in the address', async () => {
  let current: Record<string, string | undefined> = {}
  function Page() {
    const [search, setSearch] = React.useState<Record<string, string | undefined>>({ sort: '-size', page: '2', size: '2' })
    current = search
    const url = useTableURLState({ get: (k) => search[k], set: (p) => setSearch((s) => ({ ...s, ...p })), pageSize: 50, filters: { kind: 'many' } })
    return <Table {...url} mode="client" />
  }
  render(<Page />)
  expect(names()).toEqual(['Item 10', 'Other'])
  await click('Name')
  expect(current).toMatchObject({ sort: 'name', page: undefined, size: '2' })
  expect(names()).toEqual(['Item 1', 'Item 2'])
})
