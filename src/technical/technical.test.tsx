import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DiffViewer, EnvironmentBadge, HashDisplay, healthOf, HealthIndicator, HTTPMethod, HTTPStatus, IdentifierDisplay, JSONViewer, logLevel, LogViewer, pathText, VersionBadge } from './index.js'

describe('JSONViewer', () => {
  const value = { name: 'x', tags: ['a', 'b'], deep: { inner: { n: 1 } } }
  it('opens and closes with the arrows', async () => {
    render(<JSONViewer value={value} defaultDepth={1} />)
    const items = () => screen.getAllByRole('treeitem').map((i) => i.textContent)
    expect(items()).toEqual(['{ 3 keys }', 'name: "x"', 'tags: [ 2 items ]', 'deep: { 1 key }'])
    screen.getAllByRole('treeitem')[0]!.focus()
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowRight}')
    expect(items().slice(2, 5)).toEqual(['tags: [ 2 items ]', '0: "a"', '1: "b"'])
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('treeitem', { name: /^0:/ })).toHaveFocus()
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(items()).toHaveLength(4)
  })
  it('shows long lists in steps, and survives cycles and text that is not JSON', async () => {
    const loop: Record<string, unknown> = { list: Array.from({ length: 5 }, (_, i) => i) }
    loop.self = loop
    const { rerender } = render(<JSONViewer value={loop} pageSize={2} />)
    await userEvent.click(screen.getByText('Show more (3 left)'))
    expect(screen.getByText('Show more (1 left)')).toBeInTheDocument()
    expect(screen.getByText(/Circular/)).toBeInTheDocument()
    rerender(<JSONViewer value="{oops" parse />)
    expect(screen.getByText('"{oops"')).toBeInTheDocument()
  })
  it('writes paths', () => expect(pathText(['items', 0, 'a-b', 'c'])).toBe('items[0]["a-b"].c'))
})

describe('LogViewer', () => {
  // jsdom has no layout; the lines in view depend on the height.
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20)
  })
  afterEach(() => vi.restoreAllMocks())
  const lines = [
    { text: 'started', level: 'INFO', time: '2026-01-01T10:00:00Z' },
    { text: '\u001b[31mdisk is full\u001b[0m', level: 'error', source: 'stderr' },
    { text: 'disk check', level: 'debug' },
  ]
  it('searches, filters by level and strips terminal colours', async () => {
    render(<LogViewer label="Output" lines={lines} defaultFollow={false} />)
    expect(await screen.findByText('disk is full')).toBeInTheDocument()
    await userEvent.type(screen.getByRole('searchbox'), 'disk')
    await waitFor(() => expect(screen.queryByText('started')).toBeNull())
    expect(screen.getAllByText('disk')[0]!.tagName).toBe('MARK')
    await userEvent.selectOptions(screen.getByLabelText('Least level'), 'warn')
    expect(screen.getByRole('status')).toHaveTextContent('1 of 3')
    await userEvent.clear(screen.getByRole('searchbox'))
    await userEvent.type(screen.getByRole('searchbox'), 'nothing')
    await userEvent.click(screen.getByRole('button', { name: 'Show all lines' }))
    expect(screen.getByRole('status')).toHaveTextContent('3 lines')
  })
  it('renders only the lines in view', async () => {
    render(<LogViewer label="Output" lines={Array.from({ length: 5000 }, (_, i) => `line ${i}`)} defaultFollow={false} />)
    await screen.findByText('line 0')
    expect(screen.getAllByText(/^line \d+$/).length).toBeLessThan(100)
  })
  it('stops following when a person scrolls up', async () => {
    const onFollowChange = vi.fn()
    render(<LogViewer label="Output" lines={lines} onFollowChange={onFollowChange} />)
    const log = screen.getByRole('log')
    Object.defineProperties(log, { scrollHeight: { value: 1000 } })
    act(() => void fireEvent.scroll(log))
    expect(onFollowChange).not.toHaveBeenCalled()
    fireEvent.wheel(log)
    fireEvent.scroll(log)
    expect(onFollowChange).toHaveBeenCalledWith(false)
  })
  it('knows the names of levels', () => expect(['WARNING', 'ERR', 'panic', 'dbg', 'what'].map(logLevel)).toEqual(['warn', 'error', 'fatal', 'debug', undefined]))
})

it('DiffViewer compares texts, and values without regard to the order of keys', () => {
  const { rerender } = render(<DiffViewer before={'a\nb'} after={'a\nc\nd'} />)
  expect(screen.getByText('2 added,')).toBeInTheDocument()
  expect(screen.getByText('1 removed')).toBeInTheDocument()
  rerender(<DiffViewer before={{ a: 1, b: 2 }} after={{ b: 2, a: 1 }} />)
  expect(screen.getByText('No changed lines.')).toBeInTheDocument()
})

it('badges say more than a colour', () => {
  render(
    <>
      <HTTPStatus code={404} reason />
      <HTTPStatus code={undefined} />
      <HTTPMethod method="delete" />
      <EnvironmentBadge environment="production" />
      <HealthIndicator status="down" compact />
      <VersionBadge version="1.2.0" latest="v1.3.0" />
      <IdentifierDisplay value="0190a1b2-aaaa-bbbb" length={4} />
      <HashDisplay value="sha256:0123456789abcdef0123" />
    </>,
  )
  for (const t of ['404', 'No response', 'DELETE', 'production', 'Unhealthy', 'v1.2.0', ', v1.3.0 is available', '…bbbb', '0190a1b2-aaaa-bbbb', 'sha256:0123456789ab…']) expect(screen.getByText(t)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Copy ID' })).toBeInTheDocument()
  expect([healthOf(true), healthOf('OK'), healthOf('warn'), healthOf(null)]).toEqual(['healthy', 'healthy', 'degraded', 'unknown'])
})
