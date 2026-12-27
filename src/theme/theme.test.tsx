import { readFileSync } from 'node:fs'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { Button, Card, Dialog, DropdownMenu } from '../index.js'
import { brandColors, colorTokens, contrast, createTheme, dimensionTokens, mergeComponents, motionTokens, parseColor, shadowTokens, spacingTokens, themeToCSS, ThemeProvider, toHex, useTheme } from './index.js'

const css = readFileSync('src/styles/tokens.css', 'utf8')
const block = (from: string, to: string) => css.slice(css.indexOf(from), css.indexOf(to))
const values = (text: string) => Object.fromEntries([...text.matchAll(/^\s+(--[\w-]+):\s*([^;]+);/gm)].map((m) => [m[1]!, m[2]!]))
const dark = values(block(":root,\n[data-theme='dark']", "[data-theme='light']"))
const light = values(block("[data-theme='light']", '/* Everything below'))

beforeEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute('style')
})

describe('tokens', () => {
  it('declares every variable that createTheme can set', () => {
    for (const map of [colorTokens, spacingTokens, dimensionTokens, shadowTokens, motionTokens]) for (const v of Object.values(map)) expect(css, v).toContain(`${v}:`)
  })
  it('gives both modes the same variables', () => {
    expect(Object.keys(light).sort()).toEqual(Object.keys(dark).sort())
  })
  it.each([['dark', dark], ['light', light]] as const)('keeps text readable on every surface (%s)', (_, t) => {
    for (const bg of ['--bg-canvas', '--bg-sidebar', '--bg-surface', '--bg-surface-hover', '--bg-elevated', '--bg-elevated-hover'])
      for (const fg of ['--text-primary', '--text-secondary', ...(bg.endsWith('elevated-hover') ? [] : ['--text-muted'])]) expect(contrast(t[fg]!, t[bg]!), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t['--text-on-accent']!, t['--accent-primary-solid']!)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('brand colours', () => {
  it.each(['#6366f1', '#ef4444', '#facc15', '#22c55e', '#000000', '#ffffff', '#0ea5e9'])('derives readable shades from %s', (brand) => {
    for (const mode of ['dark', 'light'] as const) {
      const c = brandColors(brand, mode)
      expect(contrast(c.textOnAccent!, c.accentSolid!), `${mode} button`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(c.textOnAccent!, c.accentSolidHover!), `${mode} hover`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(c.accentText!, mode === 'dark' ? '#212632' : '#EEF0F3'), `${mode} text`).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('reads the notations it documents', () => {
    expect(toHex(parseColor('#abc'))).toBe('#aabbcc')
    expect(toHex(parseColor('rgb(255 0 0 / 50%)'))).toBe('#ff0000')
    expect(toHex(parseColor('oklch(58.5% 0.233 277.117)'))).toMatch(/^#6[0-3]6[0-9a-f]f/)
    expect(() => parseColor('tomato')).toThrow(/cannot read/)
  })
})

describe('the hint about an overflow on <html>', () => {
  const html = document.documentElement
  let warn: MockInstance
  beforeEach(() => {
    // Each test is a page load of its own: the warning is given once.
    vi.resetModules()
    vi.useFakeTimers()
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    html.removeAttribute('style')
    delete html.dataset.scrollbar
    document.body.removeAttribute('style')
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
  const open = async () => {
    const { ThemeProvider } = await import('./provider.js')
    return () => render(<ThemeProvider storage={false}>a</ThemeProvider>)
  }
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

  it('warns once, and not with data-scrollbar="auto"', async () => {
    const mount = await open()
    html.style.overflowX = 'hidden'
    html.dataset.scrollbar = 'auto'
    mount()
    await pass(5000)
    expect(warn).not.toHaveBeenCalled()
    delete html.dataset.scrollbar
    mount()
    mount()
    await pass(5000)
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('data-scrollbar="auto"'))
  })

  it('sees an overflow that comes shortly after the start', async () => {
    const mount = await open()
    mount()
    await pass(500)
    html.style.overflowX = 'hidden'
    await pass(5000)
    expect(warn).toHaveBeenCalledOnce()
  })

  it('waits for the page to load', async () => {
    const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive')
    const mount = await open()
    mount()
    await pass(5000)
    html.style.overflowX = 'hidden'
    state.mockReturnValue('complete')
    window.dispatchEvent(new Event('load'))
    await pass(5000)
    expect(warn).toHaveBeenCalledOnce()
  })

  it('says nothing about a lock of a moment, and still warns later', async () => {
    const mount = await open()
    html.style.overflow = 'hidden'
    const first = mount()
    await pass(1500)
    html.style.overflow = ''
    await pass(5000)
    expect(warn).not.toHaveBeenCalled()
    first.unmount()
    html.style.overflowX = 'hidden'
    mount()
    await pass(5000)
    expect(warn).toHaveBeenCalledOnce()
  })

  it('says nothing when <body> hides its overflow both ways', async () => {
    const mount = await open()
    html.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    mount()
    await pass(5000)
    expect(warn).not.toHaveBeenCalled()
  })
})

describe('createTheme', () => {
  it('extends another theme and refuses unknown tokens', () => {
    const base = createTheme({ name: 'a', radius: 'none', dark: { colors: { canvas: '#000000' } } })
    const t = createTheme({ name: 'b', extends: base, dimensions: { sidebarWidth: '300px' }, colors: { canvas: '#111111' } })
    expect(t.vars['--radius-md']).toBe('0px')
    expect(t.vars['--sidebar-width']).toBe('300px')
    expect(t.dark['--bg-canvas']).toBe('#111111')
    expect(() => createTheme({ name: 'c', colors: { nope: '#fff' } as never })).toThrow(/unknown token/)
  })
  it('writes a stylesheet', () => {
    expect(themeToCSS(createTheme({ name: 'x', colors: { canvas: '#010203' } }))).toContain("[data-theme='light'] {\n  --bg-canvas: #010203;")
  })
  it('adds up component classes', () => {
    const m = mergeComponents({ Card: { classNames: { root: 'a' }, defaultProps: { variant: 'outline' } } }, { Card: { classNames: { root: 'b' } } })
    expect(m.Card?.classNames?.root).toEqual(['a', 'b'])
    expect(m.Card?.defaultProps?.variant).toBe('outline')
  })
})

describe('ThemeProvider', () => {
  it('styles the document, remembers the mode and removes its variables', async () => {
    const Toggle = () => {
      const { setMode, mode } = useTheme()
      return <button onClick={() => setMode('light')}>{mode}</button>
    }
    const { unmount } = render(
      <ThemeProvider theme={createTheme({ name: 't', brand: '#ef4444' })}>
        <Toggle />
      </ThemeProvider>,
    )
    const root = document.documentElement
    expect(root.dataset.theme).toBe('dark')
    expect(root.style.getPropertyValue('--accent-primary')).toBe('#ef4444')
    await userEvent.click(screen.getByRole('button'))
    expect(root.dataset.theme).toBe('light')
    expect(JSON.parse(localStorage.getItem('ts-x-ui.theme')!)).toEqual({ mode: 'light' })
    unmount()
    expect(root.style.getPropertyValue('--accent-primary')).toBe('')
  })

  it('keeps portals of a nested scope in that scope', async () => {
    render(
      <ThemeProvider defaultMode="dark">
        <ThemeProvider mode="light" theme={createTheme({ name: 'n', colors: { popover: '#fedcba' } })}>
          <DropdownMenu>
            <DropdownMenu.Trigger>open</DropdownMenu.Trigger>
            <DropdownMenu.Content>
              <DropdownMenu.Item>One</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu>
        </ThemeProvider>
      </ThemeProvider>,
    )
    await userEvent.click(screen.getByText('open'))
    const scope = (await screen.findByText('One')).closest<HTMLElement>('[data-theme]')!
    expect(scope.dataset.theme).toBe('light')
    expect(scope.style.getPropertyValue('--popover-bg')).toBe('#fedcba')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})

describe('the customization contract', () => {
  it('applies classes from the component to the instance, the later one winning', () => {
    render(
      <ThemeProvider components={{ Card: { classNames: { root: 'p-1 shadow-card', title: 'text-danger-fg' }, variants: { variant: { outline: 'border-strong' } }, defaultProps: { variant: 'outline' } } }}>
        <Card data-testid="card" title="Title" className="p-2" classNames={{ root: 'p-3', title: 'uppercase' }} slotProps={{ title: { 'data-x': '1' } }} styles={{ content: { padding: 1 } }}>
          body
        </Card>
      </ThemeProvider>,
    )
    const card = screen.getByTestId('card')
    expect(card).toHaveClass('p-3', 'shadow-card', 'border-strong')
    expect(card).not.toHaveClass('p-1')
    expect(card).not.toHaveClass('p-2')
    expect(screen.getByRole('heading', { name: 'Title' })).toHaveClass('text-danger-fg', 'uppercase')
    expect(screen.getByText('Title')).toHaveAttribute('data-x', '1')
    expect(screen.getByText('body')).toHaveStyle({ padding: '1px' })
  })

  it('replaces parts, composes handlers and lets preventDefault stop ours', async () => {
    const seen: string[] = []
    render(
      <Card title="T" slots={{ title: (p: { children?: React.ReactNode }) => <h4>slot {p.children}</h4> }} onClick={() => seen.push('own')} slotProps={{ root: { onClick: (e: React.MouseEvent) => (seen.push('slot'), e.preventDefault()) } }} />,
    )
    await userEvent.click(screen.getByRole('heading', { name: 'slot T' }))
    expect(seen).toEqual(['slot'])
  })

  it('forwards refs and attributes, and renders as another element', () => {
    const ref = vi.fn()
    render(
      <>
        <Button ref={ref} form="f" data-a="b">
          A
        </Button>
        <Button asChild variant="primary">
          <a href="/x">Link</a>
        </Button>
        <Button loading>Busy</Button>
      </>,
    )
    expect(ref).toHaveBeenCalledWith(expect.any(HTMLButtonElement))
    expect(screen.getByText('A')).toHaveAttribute('form', 'f')
    expect(screen.getByRole('link', { name: 'Link' })).toHaveClass('bg-accent-solid')
    expect(screen.getByRole('button', { name: /Busy/ })).toBeDisabled()
  })

  it('keeps focus handling after customization of a dialog', async () => {
    render(
      <Dialog>
        <Dialog.Trigger>open</Dialog.Trigger>
        <Dialog.Content title="Hello" classNames={{ root: 'x' }} slots={{ footer: 'footer' }} footer={<button>ok</button>} />
      </Dialog>,
    )
    await userEvent.click(screen.getByText('open'))
    expect(screen.getByRole('dialog', { name: 'Hello' })).toHaveClass('x')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('open')).toHaveFocus()
  })
})
