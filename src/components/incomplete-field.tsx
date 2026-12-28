import * as React from 'react'
import { composeRefs } from '../core/compose.js'
import { HELD, incompleteText, RESTORE } from '../core/incomplete.js'

/** Where the inputs inside a field, or inside a group of them, send what is unfinished about them. */
export interface Problems {
  /** The id of the element that shows it. */
  errorId: string
  report: (key: string, message: string | undefined) => void
}
export const ProblemContext = React.createContext<Problems | undefined>(undefined)

/** Around what is shown in a portal: its inputs belong to no field outside it. */
export function Apart({ children }: { children: React.ReactNode }) {
  return <ProblemContext value={undefined}>{children}</ProblemContext>
}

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

/** Whether something can be pressed that sends the form. A button outside it with `form` counts too. */
const canBeSent = (form: HTMLFormElement | null) => [...(form?.elements ?? [])].some((el) => el.matches(':is(button:not([type]), button[type=submit], input[type=submit]):not(:disabled)'))

interface Press {
  down: boolean
  waiting: (() => void)[]
}
const presses = new WeakMap<Document, Press>()
function pressIn(doc: Document): Press {
  const known = presses.get(doc)
  if (known) return known
  const press: Press = { down: false, waiting: [] }
  presses.set(doc, press)
  doc.addEventListener('pointerdown', () => (press.down = true), true)
  const up = () => {
    press.down = false
    for (const run of press.waiting.splice(0)) setTimeout(run)
  }
  for (const type of ['pointerup', 'pointercancel', 'contextmenu']) doc.addEventListener(type, up, true)
  return press
}

/**
 * Runs when no pointer is down and the click of a press has happened: a message
 * that appears earlier moves what is pressed, and the click is lost. A tap takes
 * the focus after the finger is lifted, so this always waits a turn.
 */
function afterPress(doc: Document, run: () => void) {
  const press = pressIn(doc)
  if (press.down) press.waiting.push(run)
  else setTimeout(run)
}

/** useRestore calls `restore` when a discard asks the input to show its value again. */
export function useRestore(ref: React.Ref<HTMLInputElement> | undefined, restore: () => void): { inner: React.RefObject<HTMLInputElement | null>; ref: React.RefCallback<HTMLInputElement> } {
  const inner = React.useRef<HTMLInputElement>(null)
  const latest = React.useRef(restore)
  React.useLayoutEffect(() => {
    latest.current = restore
  })
  React.useEffect(() => {
    const el = inner.current
    const run = () => latest.current()
    el?.addEventListener(RESTORE, run)
    return () => el?.removeEventListener(RESTORE, run)
  }, [])
  return { inner, ref: React.useMemo(() => composeRefs(inner, ref), [ref]) }
}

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
    // Before the first press, or it would not be known.
    pressIn(el.ownerDocument)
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
        const el = e.target
        afterPress(el.ownerDocument, () => {
          // Back in the field: nothing appears while somebody types.
          if ((el.getRootNode() as Document | ShadowRoot).activeElement === el) return
          // Where something can send, the message waits for that, as other errors do.
          setSaid((was) => (was || !canBeSent(el.form) ? incompleteText(el) : undefined))
        })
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
