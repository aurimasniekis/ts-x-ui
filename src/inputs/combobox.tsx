import * as React from 'react'
import { Popover as P } from 'radix-ui'
import { Check, ChevronDown, Plus, X } from 'lucide-react'
import { cn } from '../core/cn.js'
import { composeRefs } from '../core/compose.js'
import { usePortalContainer } from '../theme/context.js'
import { splitParts, useComponentProps, useParts, type Customizable, type PartRenderer } from '../theme/parts.js'
import { inputClass, inputSizes, type InputSize } from '../components/input.js'
import { Spinner } from '../components/spinner.js'

export interface ComboboxOption {
  value: string
  label: string
  description?: React.ReactNode
  icon?: React.ReactNode
  /** Options with the same group are shown under it. */
  group?: string
  /** More words to find the option by. */
  keywords?: readonly string[]
  disabled?: boolean
}

/** Finds options for a text, usually on the server. The signal is aborted when the text changes again. */
export type LoadOptions<O> = (query: string, signal: AbortSignal) => Promise<readonly O[]>

export interface UseComboboxOptions<O extends ComboboxOption> {
  /** All options (filtered here), or those shown before anything is typed when `load` is given. */
  options?: readonly O[]
  load?: LoadOptions<O>
  /** Wait after the last key before `load` runs (default 200 ms). */
  debounceMs?: number
  /** Shortest text that `load` is asked for (default 0). */
  minChars?: number
  /** The values that are chosen. */
  selected: readonly string[]
  /** An option was picked. */
  onPick: (option: O) => void
  /** Offers to create what was typed when no option has that label. */
  onCreate?: (query: string) => void
  filter?: (option: O, query: string) => boolean
  /** Keep the list open after a pick (for several values). */
  keepOpen?: boolean
  disabled?: boolean
}

export type ComboboxItem<O> = { kind: 'option'; option: O } | { kind: 'create'; query: string }

/** matchesQuery is the default filter: every word appears in the label, value or keywords. */
export function matchesQuery(o: ComboboxOption, query: string): boolean {
  const hay = [o.label, o.value, ...(o.keywords ?? [])].join(' ').toLowerCase()
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w))
}

/**
 * useCombobox is the behaviour of a text field with a list: filtering, loading,
 * the keyboard and the ARIA attributes. Spread the getters on your own elements.
 */
export function useCombobox<O extends ComboboxOption>(o: UseComboboxOptions<O>) {
  const id = React.useId()
  const [open, setOpenState] = React.useState(false)
  const [query, setQueryState] = React.useState('')
  const [active, setActive] = React.useState(-1)
  const [remote, setRemote] = React.useState<{ query: string; options: readonly O[]; error?: unknown }>()
  const { load, debounceMs = 200, minChars = 0, filter = matchesQuery } = o
  const text = query.trim()
  const asks = !!load && open && text.length >= minChars
  const latest = React.useRef(load)
  React.useEffect(() => {
    latest.current = load
  })

  React.useEffect(() => {
    if (!asks) return
    const ctl = new AbortController()
    const t = setTimeout(
      () =>
        latest.current!(text, ctl.signal).then(
          (options) => !ctl.signal.aborted && setRemote({ query: text, options }),
          (error: unknown) => !ctl.signal.aborted && setRemote({ query: text, options: [], error }),
        ),
      text ? debounceMs : 0,
    )
    return () => {
      clearTimeout(t)
      ctl.abort()
    }
  }, [asks, text, debounceMs])

  const loading = asks && remote?.query !== text
  // While the next answer is on its way the last one stays, so the list does not flicker.
  const shown: readonly O[] = load ? (text.length >= minChars && remote ? remote.options : (o.options ?? [])) : (o.options ?? []).filter((x) => !text || filter(x, text))
  const items: ComboboxItem<O>[] = shown.map((option) => ({ kind: 'option', option }))
  // Grouped options are drawn together, so the arrow keys follow the same order.
  const order = [...new Set(shown.map((x) => x.group))].sort((a, b) => Number(!!a) - Number(!!b))
  items.sort((a, b) => order.indexOf((a as { option: O }).option.group) - order.indexOf((b as { option: O }).option.group))
  if (o.onCreate && text && !loading && !shown.some((x) => x.label.toLowerCase() === text.toLowerCase())) items.push({ kind: 'create', query: text })

  const setOpen = (next: boolean) => {
    if (o.disabled && next) return
    setOpenState(next)
    if (!next) {
      setQueryState('')
      setActive(-1)
    }
  }
  const setQuery = (q: string) => {
    setQueryState(q)
    setActive(q.trim() ? 0 : -1)
    if (!open && q) setOpen(true)
  }
  const pick = (item: ComboboxItem<O> | undefined) => {
    if (!item || (item.kind === 'option' && item.option.disabled)) return
    if (item.kind === 'create') o.onCreate?.(item.query)
    else o.onPick(item.option)
    setQueryState('')
    if (!o.keepOpen) setOpen(false)
  }
  const usable = (i: number) => {
    const it = items[i]
    return !!it && (it.kind === 'create' || !it.option.disabled)
  }
  const move = (from: number, by: 1 | -1) => {
    for (let n = 1; n <= items.length; n++) {
      const i = (from + by * n + items.length * 2) % items.length
      if (usable(i)) return setActive(i)
    }
  }
  const current = Math.min(active, items.length - 1)
  const optionId = (i: number) => `${id}-o${i}`
  React.useEffect(() => {
    if (open && current >= 0) document.getElementById(`${id}-o${current}`)?.scrollIntoView({ block: 'nearest' })
  }, [open, current, id])

  return {
    open,
    setOpen,
    query,
    setQuery,
    items,
    /** Index in `items` of the highlighted one, or -1. */
    active: current,
    setActive,
    pick,
    loading,
    error: loading ? undefined : remote?.error,
    /** The text is still shorter than minChars. */
    tooShort: !!load && text.length < minChars,
    getInputProps: () => ({
      role: 'combobox' as const,
      autoComplete: 'off',
      autoCorrect: 'off',
      spellCheck: false,
      disabled: o.disabled,
      'aria-autocomplete': 'list' as const,
      'aria-haspopup': 'listbox' as const,
      'aria-expanded': open,
      'aria-controls': open ? `${id}-list` : undefined,
      'aria-activedescendant': open && current >= 0 ? optionId(current) : undefined,
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.nativeEvent.isComposing) return
        switch (e.key) {
          case 'ArrowDown':
          case 'ArrowUp':
            e.preventDefault()
            if (!open) setOpen(true)
            move(open ? current : e.key === 'ArrowDown' ? -1 : 0, e.key === 'ArrowDown' ? 1 : -1)
            break
          case 'Enter':
            // An open list takes Enter, so that it does not submit the form.
            if (!open) return
            e.preventDefault()
            pick(items[current])
            break
          case 'Escape':
            if (!open) return
            e.preventDefault()
            e.stopPropagation()
            setOpen(false)
            break
          case 'Tab':
            setOpen(false)
        }
      },
    }),
    getListProps: (label?: string) => ({ id: `${id}-list`, role: 'listbox' as const, 'aria-label': label ?? 'Options', 'aria-multiselectable': o.keepOpen || undefined, 'aria-busy': loading || undefined }),
    getItemProps: (i: number) => {
      const it = items[i]!
      const disabled = it.kind === 'option' && !!it.option.disabled
      return {
        id: optionId(i),
        role: 'option' as const,
        'aria-selected': it.kind === 'option' && o.selected.includes(it.option.value),
        'aria-disabled': disabled || undefined,
        'data-active': i === current || undefined,
        onPointerMove: () => !disabled && i !== current && setActive(i),
        // The focus stays in the text field.
        onPointerDown: (e: React.PointerEvent) => e.preventDefault(),
        onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
        onClick: () => pick(it),
      }
    },
  }
}

export type ComboboxPart = 'root' | 'input' | 'clear' | 'content' | 'list' | 'group' | 'option' | 'empty' | 'footer' | 'chip'
export interface ComboboxState {
  open: boolean
  loading: boolean
}

interface SharedProps<O extends ComboboxOption> extends Customizable<ComboboxPart, ComboboxState>, Pick<UseComboboxOptions<O>, 'options' | 'load' | 'debounceMs' | 'minChars' | 'filter'> {
  placeholder?: string
  size?: InputSize
  disabled?: boolean
  id?: string
  required?: boolean
  onBlur?: () => void
  className?: string
  style?: React.CSSProperties
  'aria-label'?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
  /** Offers what was typed as a new option; it should then choose it. */
  onCreate?: (query: string) => void
  createLabel?: (query: string) => React.ReactNode
  /** Draws an option in the list; its label stays the accessible name. */
  renderOption?: (option: O, state: { selected: boolean; active: boolean }) => React.ReactNode
  /** Shown when nothing matches. */
  renderEmpty?: (state: { query: string; tooShort: boolean; error: unknown }) => React.ReactNode
  /** Below the list, such as a link to manage the options. */
  renderFooter?: (api: { close: () => void; query: string }) => React.ReactNode
  /** Another busy sign than that of `load`. */
  loading?: boolean
}

const optionClass = 'relative flex min-h-(--menu-item-height) cursor-default items-center gap-2 rounded-sm py-1 pr-8 pl-2.5 text-[13px] text-secondary select-none aria-disabled:opacity-45 data-[active]:bg-elevated-hover data-[active]:text-primary aria-selected:text-primary pointer-coarse:min-h-11 [&_svg]:size-4 [&_svg]:shrink-0'

function List<O extends ComboboxOption>({ box, part, props, label, field }: { field: React.RefObject<HTMLElement | null>; box: ReturnType<typeof useCombobox<O>>; part: PartRenderer<ComboboxPart>; props: SharedProps<O>; label?: string }) {
  const container = usePortalContainer()
  const content = React.useRef<HTMLDivElement>(null)
  const { items } = box
  const groupOf = (i: ComboboxItem<O>) => (i.kind === 'option' ? i.option.group : undefined)
  const groups = [...new Set(items.map(groupOf))]
  const draw = (item: ComboboxItem<O>, i: number) => {
    const p = box.getItemProps(i)
    if (item.kind === 'create')
      return part('option', 'div', { key: 'create', ...p, className: optionClass }, <Plus key="i" aria-hidden="true" strokeWidth={1.75} />, <span key="l">{props.createLabel?.(item.query) ?? `Create “${item.query}”`}</span>)
    const { option: o } = item
    const selected = p['aria-selected']
    return part(
      'option',
      'div',
      { key: o.value, ...p, 'aria-label': props.renderOption ? o.label : undefined, className: optionClass },
      props.renderOption ? (
        <span key="c" className="min-w-0 flex-1">
          {props.renderOption(o, { selected, active: i === box.active })}
        </span>
      ) : (
        <React.Fragment key="c">
          {o.icon}
          <span className="min-w-0 flex-1">
            <span className="block truncate">{o.label}</span>
            {o.description && <span className="block text-meta font-normal text-muted">{o.description}</span>}
          </span>
        </React.Fragment>
      ),
      selected ? <Check key="k" className="absolute right-2.5 size-3.5! text-accent-fg" aria-hidden="true" /> : null,
    )
  }
  // A control in the list goes with it, so the field takes its focus. One outside, such as on a toast, keeps it.
  const keepFocus = () => {
    if (content.current?.contains(document.activeElement)) field.current?.querySelector<HTMLElement>('[role=combobox]')?.focus()
  }
  const close = () => {
    keepFocus()
    box.setOpen(false)
  }
  const busy = box.loading || props.loading
  const status = { query: box.query.trim(), tooShort: box.tooShort, error: box.error }
  const empty =
    props.renderEmpty?.(status) ?? (box.error ? 'The options could not be loaded.' : box.tooShort ? `Type at least ${props.minChars} characters.` : status.query ? 'No matches.' : 'No options.')
  return (
    <P.Portal container={container}>
      {part(
        'content',
        P.Content,
        {
          ref: content,
          align: 'start',
          sideOffset: 6,
          collisionPadding: 8,
          'aria-label': label,
          onOpenAutoFocus: (e: Event) => e.preventDefault(),
          onCloseAutoFocus: (e: Event) => e.preventDefault(),
          onEscapeKeyDown: (e: Event) => {
            // The field closes the list itself. With the focus elsewhere, it does not hear of the key.
            if (field.current?.contains(document.activeElement)) return e.preventDefault()
            keepFocus()
          },
          // A click on the field itself is not a click outside.
          onInteractOutside: (e: Event) => field.current?.contains(e.target as Node) && e.preventDefault(),
          // A modal dialog stops scrolling outside itself, and this list is a portal.
          onWheel: (e: React.WheelEvent) => e.stopPropagation(),
          onTouchMove: (e: React.TouchEvent) => e.stopPropagation(),
          className: 'z-[70] flex max-h-[min(var(--radix-popover-content-available-height),20rem)] w-(--radix-popover-trigger-width) min-w-48 flex-col overflow-hidden rounded-lg bg-popover text-primary shadow-float outline-none data-[state=open]:animate-pop-in',
        },
        items.length > 0
          ? part(
              'list',
              'div',
              { ...box.getListProps(label), className: 'min-h-0 flex-1 overflow-y-auto overscroll-contain p-1' },
              ...groups.map((g) => {
                const mine = items.map((it, i) => (groupOf(it) === g ? draw(it, i) : null))
                return g ? (
                  <div key={g} role="group" aria-label={g}>
                    {part('group', 'div', { 'aria-hidden': true, className: 'px-2.5 pt-1.5 pb-1 text-micro text-muted' }, g)}
                    {mine}
                  </div>
                ) : (
                  <React.Fragment key="none">{mine}</React.Fragment>
                )
              }),
            )
          : part('empty', 'div', { role: 'status', className: 'flex items-center justify-center gap-2 px-3 py-6 text-center text-[13px] text-muted' }, busy ? <Spinner key="s" /> : empty),
        props.renderFooter ? part('footer', 'div', { className: 'shrink-0 border-t border-subtle p-1' }, props.renderFooter({ close, query: box.query })) : null,
      )}
    </P.Portal>
  )
}

const iconButton = 'relative inline-flex size-5 shrink-0 items-center justify-center rounded-xs text-muted hover:text-primary [&_svg]:size-3.5 pointer-coarse:before:absolute pointer-coarse:before:-inset-3 pointer-coarse:before:content-[""]'

export interface ComboboxProps<O extends ComboboxOption = ComboboxOption> extends SharedProps<O> {
  value?: string | null
  defaultValue?: string | null
  /** null when it was emptied. */
  onValueChange?: (value: string | null, option: O | undefined) => void
  /** The chosen option, when it may not be among those loaded so far. */
  selectedOption?: O
  clearable?: boolean
  /** Draws the chosen option in the closed field. */
  renderValue?: (option: O) => React.ReactNode
  ref?: React.Ref<HTMLInputElement>
}

/** Keeps the options seen so far, so that a chosen one still has its label after the list changed. */
function useSeen<O extends ComboboxOption>(...lists: (readonly O[] | undefined)[]) {
  const seen = React.useRef(new Map<string, O>())
  for (const l of lists) for (const o of l ?? []) seen.current.set(o.value, o)
  return seen.current
}

/** Combobox finds and chooses one of many options, here or on the server. */
export function Combobox<O extends ComboboxOption = ComboboxOption>(given: ComboboxProps<O>) {
  const all = useComponentProps('Combobox', given as never) as ComboboxProps<O>
  const [custom, props] = splitParts(all as ComboboxProps<O> & Customizable<never, never>) as unknown as [Customizable<ComboboxPart, ComboboxState>, ComboboxProps<O>]
  const { size = 'md', placeholder = 'Search…', clearable, renderValue, selectedOption, disabled, id, required, onBlur, ref } = props
  const [inner, setInner] = React.useState(props.defaultValue ?? null)
  const value = props.value === undefined ? inner : props.value
  const set = (v: string | null, o?: O) => {
    if (props.value === undefined) setInner(v)
    props.onValueChange?.(v, o)
  }
  const box = useCombobox<O>({ ...props, selected: value === null ? [] : [value], onPick: (o) => set(o.value, o) })
  const seen = useSeen(props.options, selectedOption && [selectedOption], box.items.flatMap((i) => (i.kind === 'option' ? [i.option] : [])))
  const chosen = value === null ? undefined : seen.get(value)
  const field = React.useRef<HTMLInputElement>(null)
  const root = React.useRef<HTMLDivElement>(null)
  const part = useParts<ComboboxPart, ComboboxState>('Combobox', custom, { open: box.open, loading: box.loading }, { size })
  const customValue = chosen && renderValue && !box.open
  // With the clear button the text ends further in on touch: before the 44 px that the button takes.
  const canClear = clearable && value !== null
  return (
    <P.Root open={box.open} onOpenChange={box.setOpen}>
      <P.Anchor asChild>
        {part(
          'root',
          'div',
          { ref: root, className: 'relative flex w-full min-w-0 items-center' },
          !box.open && chosen?.icon && !renderValue ? (
            <span key="icon" aria-hidden="true" className="pointer-events-none absolute left-2.5 text-muted [&_svg]:size-4">
              {chosen.icon}
            </span>
          ) : null,
          part('input', 'input', {
            ...box.getInputProps(),
            ref: composeRefs(field, ref),
            id,
            required,
            'aria-label': props['aria-label'],
            'aria-invalid': props['aria-invalid'],
            'aria-describedby': props['aria-describedby'],
            placeholder: chosen ? chosen.label : placeholder,
            value: box.open ? box.query : (chosen?.label ?? value ?? ''),
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => box.setQuery(e.target.value),
            onClick: () => box.setOpen(true),
            onBlur,
            className: cn(inputClass, inputSizes[size], 'truncate', canClear ? 'pr-14 pointer-coarse:pr-15' : 'pr-8', !box.open && chosen?.icon && !renderValue && 'pl-8.5', customValue && 'text-transparent'),
          }),
          customValue ? (
            <span key="value" aria-hidden="true" className={cn('pointer-events-none absolute right-14 left-(--control-px) truncate text-[14px] text-primary', canClear && 'pointer-coarse:right-15')}>
              {renderValue(chosen)}
            </span>
          ) : null,
          <span key="end" className="absolute right-2 flex items-center gap-1">
            {canClear && !disabled
              ? part('clear', 'button', { type: 'button', 'aria-label': 'Clear', className: iconButton, onClick: () => (set(null), field.current?.focus()) }, <X key="x" aria-hidden="true" />)
              : null}
            {box.loading ? <Spinner size={14} /> : <ChevronDown aria-hidden="true" className="pointer-events-none size-4 text-muted" strokeWidth={1.75} />}
          </span>,
        )}
      </P.Anchor>
      {box.open && <List field={root} box={box} part={part} props={props} label={props['aria-label']} />}
    </P.Root>
  )
}

export interface MultiSelectProps<O extends ComboboxOption = ComboboxOption> extends SharedProps<O> {
  value: readonly string[]
  onValueChange: (value: string[], options: O[]) => void
  /** The chosen options, when they may not be among those loaded so far. */
  selectedOptions?: readonly O[]
  /** At most so many. */
  max?: number
  /** Draws a chosen option in its chip. */
  renderValue?: (option: O) => React.ReactNode
}

/** MultiSelect chooses several options; each is a chip in the field. Backspace removes the last one. */
export function MultiSelect<O extends ComboboxOption = ComboboxOption>(given: MultiSelectProps<O>) {
  const all = useComponentProps('Combobox', given as never) as MultiSelectProps<O>
  const [custom, props] = splitParts(all as MultiSelectProps<O> & Customizable<never, never>) as unknown as [Customizable<ComboboxPart, ComboboxState>, MultiSelectProps<O>]
  const { value, size = 'md', placeholder = 'Choose…', disabled, max = Infinity, renderValue, id, required, onBlur } = props
  const set = (v: string[]) => props.onValueChange(v, v.flatMap((x) => seen.get(x) ?? []))
  const box = useCombobox<O>({
    ...props,
    keepOpen: true,
    selected: value,
    onPick: (o) => (value.includes(o.value) ? set(value.filter((v) => v !== o.value)) : value.length < max && set([...value, o.value])),
  })
  const seen = useSeen(props.options, props.selectedOptions, box.items.flatMap((i) => (i.kind === 'option' ? [i.option] : [])))
  const field = React.useRef<HTMLInputElement>(null)
  const root = React.useRef<HTMLDivElement>(null)
  const part = useParts<ComboboxPart, ComboboxState>('Combobox', custom, { open: box.open, loading: box.loading }, { size })
  const { onKeyDown, ...inputProps } = box.getInputProps()
  return (
    <P.Root open={box.open} onOpenChange={box.setOpen}>
      <P.Anchor asChild>
        {part(
          'root',
          'div',
          {
            ref: root,
            // The whole field is a target for the mouse; the keyboard has the input.
            onClick: (e: React.MouseEvent) => {
              if (disabled || (e.target as HTMLElement).closest('button')) return
              field.current?.focus()
              box.setOpen(true)
            },
            'aria-invalid': undefined,
            'data-invalid': props['aria-invalid'] || undefined,
            className: cn(
              inputClass,
              'flex h-auto min-h-(--control-md) flex-wrap items-center gap-1 px-1 py-[3px] pr-8 focus-within:border-field-line-focus focus-within:ring-[3px] focus-within:ring-field-line-focus/25 data-[invalid]:border-field-line-invalid/70 pointer-coarse:min-h-11',
              'relative cursor-text',
              disabled && 'opacity-50',
            ),
          },
          ...value.map((v) => {
            const o = seen.get(v)
            const label = o?.label ?? v
            return part(
              'chip',
              'span',
              { key: `chip-${v}`, className: 'inline-flex h-[22px] max-w-full items-center gap-1 rounded-sm border border-subtle bg-elevated pl-1.5 text-meta text-secondary [&_svg]:size-3' },
              <span key="l" className="min-w-0 truncate">
                {o && renderValue ? renderValue(o) : label}
              </span>,
              <button key="x" type="button" disabled={disabled} aria-label={`Remove ${label}`} className={cn(iconButton, 'size-4 [&_svg]:size-3')} onClick={() => set(value.filter((x) => x !== v))}>
                <X aria-hidden="true" />
              </button>,
            )
          }),
          part('input', 'input', {
            // Chips come and go before it; without a key it would lose the focus.
            key: 'input',
            ...inputProps,
            ref: field,
            id,
            'aria-required': required,
            'aria-label': props['aria-label'],
            'aria-invalid': props['aria-invalid'],
            'aria-describedby': props['aria-describedby'],
            placeholder: value.length ? undefined : placeholder,
            value: box.query,
            onBlur,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => box.setQuery(e.target.value),
            onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
              if (e.key === 'Backspace' && !box.query && value.length) set(value.slice(0, -1))
              else onKeyDown(e)
            },
            className: 'h-6 min-w-20 flex-1 bg-transparent px-1.5 text-[14px] text-primary outline-none',
          }),
          <span key="end" className="absolute top-1/2 right-2 -translate-y-1/2">
            {box.loading ? <Spinner size={14} /> : <ChevronDown aria-hidden="true" className="pointer-events-none size-4 text-muted" strokeWidth={1.75} />}
          </span>,
        )}
      </P.Anchor>
      {box.open && <List field={root} box={box} part={part} props={props} label={props['aria-label']} />}
    </P.Root>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Combobox: ComponentTheme<ComboboxProps, ComboboxPart>
  }
}
