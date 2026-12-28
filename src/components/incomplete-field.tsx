import * as React from 'react'
import { composeRefs } from '../core/compose.js'
import { HELD, incompleteText } from '../core/incomplete.js'

/** Where the inputs inside a field, or inside a group of them, send what is unfinished about them. */
export interface Problems {
  /** The id of the element that shows it. */
  errorId: string
  report: (key: string, message: string | undefined) => void
}
export const ProblemContext = React.createContext<Problems | undefined>(undefined)

/** useProblems collects for one such place; give `problems` to the ProblemContext. */
export function useProblems(errorId: string): { problem: string | undefined; problems: Problems } {
  const [all, setAll] = React.useState<Record<string, string>>({})
  const report = React.useCallback((key: string, message: string | undefined) => {
    setAll((now) => {
      if (now[key] === message) return now
      const { [key]: _, ...rest } = now
      return message ? { ...rest, [key]: message } : rest
    })
  }, [])
  return { problem: Object.values(all)[0], problems: React.useMemo(() => ({ errorId, report }), [errorId, report]) }
}

/** Whether something can be pressed that sends the form, and would move away under a message that appears. */
const canBeSent = (form: HTMLFormElement | null) => !!form?.querySelector(':is(button:not([type]), button[type=submit], input[type=submit]):not(:disabled)')

type Given = React.ComponentProps<'input'> & { 'data-incomplete'?: string | undefined }

/**
 * useIncomplete says below a partly filled input that it is one. In a form it
 * does so when the form is sent or Enter is pressed, as other errors appear;
 * where nothing sends, when the field is left. The message goes as soon as the
 * field is complete or empty.
 */
export function useIncomplete({ ref, onBlur, onInput, onKeyDown, onKeyUp, 'data-incomplete': own, 'aria-invalid': invalid, 'aria-describedby': describedBy }: Given) {
  const inner = React.useRef<HTMLInputElement>(null)
  const around = React.useContext(ProblemContext)
  const key = React.useId()
  const [said, setSaid] = React.useState<string>()

  // So a form that the browser checks refuses it too.
  React.useLayoutEffect(() => {
    const el = inner.current
    if (!el || !own) return
    el.setCustomValidity(own)
    return () => el.setCustomValidity('')
  }, [own])

  const say = () => inner.current && setSaid(incompleteText(inner.current))
  /** Only changes or takes away a message that is shown: none appears while somebody types. */
  const look = () => {
    if (said) say()
  }
  // A value from outside, such as the one a form is reset to, fills or empties the field.
  React.useEffect(look)
  React.useEffect(() => {
    const el = inner.current
    if (!el) return
    const held = (e: Event) => {
      e.preventDefault()
      setSaid(incompleteText(el))
    }
    el.addEventListener(HELD, held)
    return () => el.removeEventListener(HELD, held)
  }, [])

  const report = around?.report
  React.useEffect(() => {
    report?.(key, said)
  }, [report, key, said])
  React.useEffect(() => () => report?.(key, undefined), [report, key])

  const errorId = around?.errorId ?? `${key}-err`
  return {
    props: {
      ref: React.useMemo(() => composeRefs(inner, ref), [ref]) as React.Ref<HTMLInputElement>,
      'data-incomplete': own,
      'aria-invalid': said ? true : invalid,
      'aria-describedby': said && !describedBy?.split(' ').includes(errorId) ? [describedBy, errorId].filter(Boolean).join(' ') : describedBy,
      // Emptying a half-filled field changes no value, so no event of a change comes: the keys tell.
      onKeyUp: (e: React.KeyboardEvent<HTMLInputElement>) => {
        look()
        onKeyUp?.(e)
      },
      onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') say()
        onKeyDown?.(e)
      },
      onInput: (e: React.InputEvent<HTMLInputElement>) => {
        look()
        onInput?.(e)
      },
      onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
        if (canBeSent(e.target.form)) look()
        else say()
        onBlur?.(e)
      },
    },
    /** Inside a field or a group, that shows it. */
    message:
      said && !around ? (
        <p id={errorId} role="alert" className="text-meta font-normal break-words text-danger-fg">
          {said}
        </p>
      ) : null,
  }
}
