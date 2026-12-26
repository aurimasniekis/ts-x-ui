import * as React from 'react'
import { Select as S } from 'radix-ui'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '../core/cn.js'
import { cspNonce } from '../core/csp.js'
import { usePortalContainer } from '../theme/context.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { inputClass, inputSizes, type InputSize } from './input.js'

export interface SelectOption<V extends string = string> {
  value: V
  label: string
  description?: React.ReactNode
  icon?: React.ReactNode
  disabled?: boolean
  /** Options with the same group are shown under it. */
  group?: string
}

export type SelectPart = 'root' | 'content' | 'group' | 'option' | 'indicator'

export interface SelectProps<V extends string = string, O extends SelectOption<V> = SelectOption<V>> extends Customizable<SelectPart, { open: boolean }> {
  options: readonly O[]
  value: V | undefined
  onValueChange: (value: V) => void
  placeholder?: string
  size?: InputSize
  disabled?: boolean
  name?: string
  id?: string
  required?: boolean
  className?: string
  style?: React.CSSProperties
  'aria-label'?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
  /** Draws an option in the list; its label stays the accessible name. */
  renderOption?: (option: O) => React.ReactNode
  /** Draws the chosen option in the closed field. */
  renderValue?: (option: O) => React.ReactNode
}

/** Select chooses one of a few options. For many, or ones the server finds, use Combobox. */
export function Select<V extends string, O extends SelectOption<V> = SelectOption<V>>(given: SelectProps<V, O>) {
  const props = useComponentProps('Select', given as never) as SelectProps<V, O>
  const [custom, { options, value, onValueChange, placeholder = 'Choose…', size = 'md', disabled, name, required, renderOption, renderValue, ...rest }] = splitParts(props as SelectProps<V, O> & Customizable<never, never>)
  const [open, setOpen] = React.useState(false)
  const part = useParts<SelectPart, { open: boolean }>('Select', custom as Customizable<SelectPart, { open: boolean }>, { open }, { size })
  const container = usePortalContainer()
  const chosen = options.find((o) => o.value === value)
  const groups = [...new Set(options.map((o) => o.group))]
  const item = (o: O) =>
    part(
      'option',
      S.Item,
      {
        key: o.value,
        value: o.value,
        disabled: o.disabled,
        textValue: o.label,
        className:
          'relative flex min-h-(--menu-item-height) cursor-default items-center gap-2 rounded-sm py-1 pr-8 pl-2.5 text-[13px] text-secondary outline-none select-none data-[disabled]:opacity-45 data-[highlighted]:bg-elevated-hover data-[highlighted]:text-primary data-[state=checked]:text-primary pointer-coarse:min-h-11 [&_svg]:size-4',
      },
      renderOption ? (
        <>
          <span className="sr-only">
            <S.ItemText>{o.label}</S.ItemText>
          </span>
          <span className="min-w-0 flex-1" aria-hidden="true">
            {renderOption(o)}
          </span>
        </>
      ) : (
        <>
          {o.icon}
          <span className="min-w-0">
            <S.ItemText>{o.label}</S.ItemText>
            {o.description && <span className="block text-meta font-normal text-muted">{o.description}</span>}
          </span>
        </>
      ),
      <S.ItemIndicator key="i" className="absolute right-2.5">
        {part('indicator', Check, { className: 'size-3.5 text-accent-fg', 'aria-hidden': true })}
      </S.ItemIndicator>,
    )
  return (
    <S.Root value={value ?? ''} onValueChange={(v) => onValueChange(v as V)} open={open} onOpenChange={setOpen} disabled={disabled} name={name} required={required}>
      {part(
        'root',
        S.Trigger,
        { ...rest, className: cn(inputClass, inputSizes[size], 'flex items-center justify-between gap-2 text-left data-[placeholder]:text-muted') },
        <span key="v" className="flex min-w-0 items-center gap-2 truncate [&_svg]:size-4 [&_svg]:shrink-0">
          {chosen && !renderValue && chosen.icon}
          <S.Value placeholder={placeholder}>{chosen ? (renderValue ? renderValue(chosen) : chosen.label) : undefined}</S.Value>
        </span>,
        <S.Icon key="i" asChild>
          <ChevronDown className="size-4 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
        </S.Icon>,
      )}
      <S.Portal container={container}>
        {part(
          'content',
          S.Content,
          {
            position: 'popper',
            sideOffset: 6,
            className:
              'z-[70] max-h-[min(var(--radix-select-content-available-height),20rem)] min-w-(--radix-select-trigger-width) origin-(--radix-select-content-transform-origin) overflow-hidden rounded-lg bg-popover p-1 text-primary shadow-float data-[state=open]:animate-pop-in',
          },
          <S.Viewport nonce={cspNonce}>
            {groups.map((g) =>
              g ? (
                <S.Group key={g}>
                  {part('group', S.Label, { className: 'px-2.5 pt-1.5 pb-1 text-micro text-muted' }, g)}
                  {options.filter((o) => o.group === g).map(item)}
                </S.Group>
              ) : (
                options.filter((o) => !o.group).map(item)
              ),
            )}
          </S.Viewport>,
        )}
      </S.Portal>
    </S.Root>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Select: ComponentTheme<SelectProps, SelectPart>
  }
}
