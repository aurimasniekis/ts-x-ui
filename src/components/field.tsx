import * as React from 'react'
import { Label as L } from 'radix-ui'
import { cn } from '../core/cn.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'

export function Label({ className, ...props }: React.ComponentProps<typeof L.Root>) {
  return <L.Root className={cn('text-meta text-secondary', className)} {...props} />
}

export interface FieldControlProps {
  id: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
  required?: boolean
}

export type FieldPart = 'root' | 'label' | 'aside' | 'hint' | 'error'

export interface FieldProps extends Customizable<FieldPart, { invalid: boolean }> {
  label: React.ReactNode
  /** Error text; tied to the control through aria-describedby. */
  error?: string | undefined
  hint?: React.ReactNode
  required?: boolean
  /** The right end of the label's row, such as a "Forgot?" link. */
  aside?: React.ReactNode
  /** Label beside the control from the md width on, for settings. */
  orientation?: 'vertical' | 'horizontal'
  className?: string
  style?: React.CSSProperties
  /** The control: a function that spreads the props it is given, or one element that gets them. */
  children: ((props: FieldControlProps) => React.ReactNode) | React.ReactElement
}

/** Field ties label, hint and error to its control. */
export function Field(given: FieldProps) {
  const [custom, { label, error, hint, required, aside, orientation = 'vertical', children }] = splitParts(useComponentProps('Field', given))
  const part = useParts<FieldPart, { invalid: boolean }>('Field', custom, { invalid: !!error }, { orientation })
  const id = React.useId()
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined
  const control: FieldControlProps = { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy, required }
  const horizontal = orientation === 'horizontal'
  const name = part(
    'label',
    Label,
    { htmlFor: id },
    label,
    required ? (
      <span aria-hidden="true" className="text-danger-fg">
        {' *'}
      </span>
    ) : null,
  )
  const below = (
    <>
      {hint && !error && part('hint', 'p', { id: `${id}-hint`, className: 'text-meta font-normal text-muted' }, hint)}
      {error && part('error', 'p', { id: `${id}-err`, className: 'text-meta font-normal text-danger-fg' }, error)}
    </>
  )
  const body = typeof children === 'function' ? children(control) : React.cloneElement(children, control)
  if (horizontal)
    return part(
      'root',
      'div',
      { className: 'grid gap-x-8 gap-y-(--space-field) md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]' },
      <div key="l" className="flex flex-col gap-1 md:pt-1.5">
        {name}
        {aside}
      </div>,
      <div key="c" className="flex min-w-0 flex-col gap-(--space-field)">
        {body}
        {below}
      </div>,
    )
  return part('root', 'div', { className: 'flex min-w-0 flex-col gap-(--space-field)' }, <div key="l" className="flex items-baseline justify-between gap-2">{name}{aside ? part('aside', 'div', {}, aside) : null}</div>, body, below)
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Field: ComponentTheme<FieldProps, FieldPart>
  }
}
