import * as React from 'react'
import { Check } from 'lucide-react'
import { cn } from '../core/cn.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { accents as allAccents, presets as allPresets, type ThemePreset } from './data.js'

export type PresetPickerPart = 'root' | 'group' | 'groupLabel' | 'grid' | 'item' | 'swatch' | 'name'

export interface PresetPickerProps extends Customizable<PresetPickerPart, { selected: boolean }> {
  /** Id of the chosen preset; undefined is the application's own look. */
  value: string | undefined
  onValueChange: (preset: ThemePreset | undefined) => void
  presets?: readonly ThemePreset[]
  /** Name of the application's own look; false leaves it out. */
  own?: string | false
  /** Accessible name. */
  label?: string
  className?: string
}

/** PresetPicker chooses a ready-made look. Every choice is a small picture in its own colours. */
export function PresetPicker(given: PresetPickerProps) {
  const [custom, { value, onValueChange, presets = allPresets, own = 'Default', label = 'Theme' }] = splitParts(useComponentProps('PresetPicker', given))
  const part = useParts<PresetPickerPart, { selected: boolean }>('PresetPicker', custom, { selected: false })
  const name = React.useId()
  const item = (id: string | undefined, title: string, choose: () => void, colors?: ThemePreset['colors']) => (
    <React.Fragment key={id ?? ''}>
      {part(
        'item',
        'label',
        { className: 'group relative flex cursor-pointer flex-col gap-1.5 rounded-lg border border-default bg-surface p-1.5 hover:border-strong has-checked:border-accent has-checked:ring-1 has-checked:ring-accent has-focus-visible:ring-[3px] has-focus-visible:ring-accent/40' },
        <input key="i" type="radio" name={name} className="sr-only" checked={value === id} onChange={choose} />,
        part(
          'swatch',
          'span',
          { 'aria-hidden': true, className: cn('flex h-12 flex-col justify-between rounded-md border border-subtle p-2', !colors && 'bg-canvas'), style: colors && { background: colors.canvas } },
          <span key="t" className={cn('block h-1 w-3/5 rounded-full', !colors && 'bg-(--text-primary)')} style={colors && { background: colors.text }} />,
          <span key="d" className="flex gap-1">
            {(colors ? [colors.accent, colors.green, colors.yellow, colors.red, colors.blue] : ['var(--accent-primary)', 'var(--accent-success)', 'var(--accent-warning)', 'var(--accent-danger)', 'var(--accent-info)']).map((c, i) => (
              <span key={i} className={cn('h-2.5 rounded-full', i === 0 ? 'w-5' : 'w-2.5')} style={{ background: c }} />
            ))}
          </span>,
        ),
        part('name', 'span', { className: 'flex items-center justify-between gap-1 px-1 text-meta text-secondary group-has-checked:text-primary' }, <span key="n" className="truncate">{title}</span>, value === id ? <Check key="c" className="size-3.5 shrink-0 text-accent-fg" aria-hidden="true" /> : null),
      )}
    </React.Fragment>
  )
  const group = (mode: 'dark' | 'light', title: string) => {
    const some = presets.filter((p) => p.mode === mode)
    return some.length === 0
      ? null
      : part(
          'group',
          'div',
          { key: mode },
          part('groupLabel', 'p', { className: 'mb-2 text-micro text-muted' }, title),
          part('grid', 'div', { className: grid }, ...some.map((p) => item(p.id, p.name, () => onValueChange(p), p.colors))),
        )
  }
  return part(
    'root',
    'div',
    { role: 'radiogroup', 'aria-label': label, className: 'flex flex-col gap-5' },
    own === false ? null : <div key="own" className={grid}>{item(undefined, own, () => onValueChange(undefined))}</div>,
    <React.Fragment key="dark">{group('dark', 'Dark')}</React.Fragment>,
    <React.Fragment key="light">{group('light', 'Light')}</React.Fragment>,
  )
}
const grid = 'grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,8.5rem),1fr))]'

export interface AccentPickerProps {
  /** The chosen colour; undefined is the theme's own. */
  value: string | undefined
  onValueChange: (color: string | undefined) => void
  accents?: readonly { name: string; color: string }[]
  own?: string
  label?: string
  className?: string
}

/** AccentPicker chooses one colour for buttons, links and selection: give it to createTheme as `brand`. */
export function AccentPicker({ value, onValueChange, accents = allAccents, own = "The theme's own", label = 'Accent', className }: AccentPickerProps) {
  const name = React.useId()
  const all: { name: string; color: string | undefined }[] = [{ name: own, color: undefined }, ...accents]
  return (
    <div role="radiogroup" aria-label={label} className={cn('flex flex-wrap gap-2', className)}>
      {all.map((a) => (
        <label key={a.name} title={a.name} className="grid size-8 cursor-pointer place-items-center rounded-full border border-default has-checked:ring-2 has-checked:ring-(--text-primary) has-checked:ring-offset-2 has-checked:ring-offset-(--bg-canvas) has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-accent" style={{ background: a.color ?? 'conic-gradient(#e94686, #ffc600, #79cb60, #00bcd4, #7e57c2, #e94686)' }}>
          <input type="radio" name={name} aria-label={a.name} className="sr-only" checked={value === a.color} onChange={() => onValueChange(a.color)} />
        </label>
      ))}
    </div>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    PresetPicker: ComponentTheme<PresetPickerProps, PresetPickerPart>
  }
}
