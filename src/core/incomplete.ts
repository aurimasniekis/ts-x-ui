// A date, time or number field that is only partly filled has no value: the
// browser gives the same empty text as for an empty field. Sending it would take
// away what was stored, so a form asks here first.

import { focusWrong } from './focus-wrong.js'

/** Sent to an input that keeps a form back; one that shows the message itself cancels it. */
export const HELD = 'tsxui:incomplete'

const messages: Record<string, string> = {
  date: 'Complete the date, or clear it',
  time: 'Complete the time, or clear it',
  'datetime-local': 'Complete the date and time, or clear it',
  month: 'Complete the month, or clear it',
  week: 'Complete the week, or clear it',
  number: 'Complete the number, or clear it',
}

/** Sent to each input before a send. One cancels it that only now noticed that it was emptied. */
export const ASK = 'tsxui:ask'

/** Sent to an input to show its value again, in place of what was partly typed. */
export const RESTORE = 'tsxui:restore'

/** Does for partly filled fields what a discard does for the others, also where the value stays as it was. */
export function restoreIncomplete(container: HTMLElement) {
  for (const input of container.querySelectorAll('input')) input.dispatchEvent(new Event(RESTORE))
}

/** A date or time field with a part missing. */
export const partly = (input: HTMLInputElement) => !input.value && input.validity.badInput

/** What is unfinished about an input; undefined when it is complete or empty. */
export function incompleteText(input: HTMLInputElement): string | undefined {
  // Not what is disabled or read-only: nobody could finish it.
  if (!input.willValidate) return undefined
  // Set by the inputs of the library that read their own text.
  if (input.dataset.incomplete) return input.dataset.incomplete
  return input.validity.badInput ? (messages[input.type] ?? 'Complete this field, or clear it') : undefined
}

/**
 * holdIncomplete says whether a field in a form, or in another element, is only
 * partly filled. Then nothing may be sent: each such field shows why, and the
 * first wrong field takes the focus. FormRoot and SectionForm call it
 * themselves; call it first where you send in another way.
 */
export function holdIncomplete(container: HTMLElement): boolean {
  const all = [...(container instanceof HTMLFormElement ? container.elements : container.querySelectorAll('input'))]
  const inputs = all.filter((el): el is HTMLInputElement => el instanceof HTMLInputElement)
  // Every one is asked, so none is left to the next send.
  const late = inputs.filter((el) => !el.dispatchEvent(new Event(ASK, { cancelable: true }))).length > 0
  const held = inputs.filter((el) => !!incompleteText(el))
  if (!held.length) return late
  // An input that is not the library's cannot show the message, so the browser does.
  const silent = held.filter((el) => el.dispatchEvent(new Event(HELD, { cancelable: true })))
  // After the messages are shown, which also marks the fields as wrong.
  requestAnimationFrame(() => {
    const fields = [...container.querySelectorAll<HTMLElement>('input, select, textarea, button, [tabindex]')]
    const first = fields.find((el) => el.getAttribute('aria-invalid') === 'true' || el === held[0]) ?? held[0]!
    focusWrong(first)
    if (silent.includes(first as HTMLInputElement)) (first as HTMLInputElement).reportValidity()
  })
  return true
}
