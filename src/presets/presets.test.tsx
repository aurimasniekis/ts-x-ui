import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { contrast, mix, parseColor, toHex } from '../theme/color.js'
import { AccentPicker, accents, PresetPicker, presets, presetTheme } from './index.js'

describe('presets', () => {
  it('have ids of their own', () => {
    expect(new Set(presets.map((p) => p.id)).size).toBe(presets.length)
  })
  it.each(presets.map((p) => [p.id, p] as const))('%s can be read on every surface', (id, p) => {
    const vars = presetTheme(id)[p.mode]
    for (const ground of ['canvas', 'sidebar', 'surface', 'surface-hover', 'elevated', 'elevated-hover'].map((g) => vars[`--bg-${g}`]!)) {
      for (const text of ['--text-primary', '--text-secondary', '--text-muted', '--accent-success-fg', '--accent-warning-fg', '--accent-danger-fg', '--accent-info-fg', ...['keyword', 'string', 'number', 'property', 'comment', 'link'].map((k) => `--syntax-${k}` as '--syntax-link')] as const) expect(contrast(vars[text]!, ground), `${text} on ${ground}`).toBeGreaterThanOrEqual(4.5)
    }
    for (const s of ['success', 'warning', 'danger', 'info']) {
      const soft = toHex(mix(parseColor(vars[`--accent-${s}`]!), parseColor(vars['--bg-elevated']!), p.mode === 'dark' ? 0.15 : 0.12))
      expect(contrast(vars[`--accent-${s}-fg`]!, soft), `${s} on its soft ground`).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrast(vars['--text-on-accent']!, vars['--accent-primary-solid']!)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(vars['--accent-primary-fg']!, vars['--bg-elevated']!)).toBeGreaterThanOrEqual(4.5)
  })
  it('names an unknown preset in the error', () => {
    expect(() => presetTheme('nope')).toThrow(/nope/)
  })
})

it('chooses a preset, and the own look again', async () => {
  const change = vi.fn()
  const { rerender } = render(<PresetPicker value={undefined} onValueChange={change} />)
  expect(screen.getByRole('radio', { name: 'Default' })).toBeChecked()
  await userEvent.click(screen.getByRole('radio', { name: 'Oceanic' }))
  expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'oceanic', mode: 'dark' }))
  rerender(<PresetPicker value="oceanic" onValueChange={change} />)
  await userEvent.click(screen.getByRole('radio', { name: 'Default' }))
  expect(change).toHaveBeenLastCalledWith(undefined)
})

it('chooses an accent', async () => {
  const change = vi.fn()
  render(<AccentPicker value={undefined} onValueChange={change} />)
  await userEvent.click(screen.getByRole('radio', { name: 'Teal' }))
  expect(change).toHaveBeenCalledWith(accents[0]!.color)
})
