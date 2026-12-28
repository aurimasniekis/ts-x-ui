import * as React from 'react'
import { Label as L } from 'radix-ui'
import { cn } from '../core/cn.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { ProblemContext, useProblems } from './incomplete-field.js'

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
  /** Label beside the control where the field is at least 32rem wide, for settings. */
  orientation?: 'vertical' | 'horizontal'
  className?: string
  style?: React.CSSProperties
  /** The control: a function that spreads the props it is given, or one element that gets them. */
  children: ((props: FieldControlProps) => React.ReactNode) | React.ReactElement
}

/** Field ties label, hint and error to its control. */
export function Field(given: FieldProps) {
  const [custom, { label, error: other, hint, required, aside, orientation = 'vertical', children }] = splitParts(useComponentProps('Field', given))
  const id = React.useId()
  // What is unfinished in the control is newer than any other error.
  const { problem, problems } = useProblems(`${id}-err`)
  const error = problem ?? other
  const part = useParts<FieldPart, { invalid: boolean }>('Field', custom, { invalid: !!error }, { orientation })
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined
  // An unfinished input marks itself: the other controls of the field are not wrong.
  const control: FieldControlProps = { id, 'aria-invalid': other ? true : undefined, 'aria-describedby': describedBy, required }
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
      {hint && !error && part('hint', 'p', { id: `${id}-hint`, className: 'text-meta font-normal break-words text-muted' }, hint)}
      {error && part('error', 'p', { id: `${id}-err`, role: problem ? 'alert' : undefined, className: 'text-meta font-normal break-words text-danger-fg' }, error)}
    </>
  )
  const body = (
    <ProblemContext key="control" value={problems}>
      {typeof children === 'function' ? children(control) : React.cloneElement(children, control)}
    </ProblemContext>
  )
  if (horizontal)
    return part(
      'root',
      'div',
      // Follows its own width, not the window's: a field in a narrow card stays stacked.
      { className: '@container min-w-0' },
      <div key="row" className="grid grid-cols-1 gap-x-8 gap-y-(--space-field) @lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-1 @lg:pt-1.5">
          {name}
          {aside}
        </div>
        <div className="flex min-w-0 flex-col gap-(--space-field)">
          {body}
          {below}
        </div>
      </div>,
    )
  return part('root', 'div', { className: 'flex min-w-0 flex-col gap-(--space-field)' }, <div key="l" className="flex items-baseline justify-between gap-2">{name}{aside ? part('aside', 'div', {}, aside) : null}</div>, body, below)
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Field: ComponentTheme<FieldProps, FieldPart>
  }
}
