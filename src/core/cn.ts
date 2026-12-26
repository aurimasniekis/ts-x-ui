import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/**
 * The type scale (text-meta, text-micro, …) is font sizes; without saying so,
 * tailwind-merge takes them for colours and drops the text colour next to
 * them, such as a badge's tone.
 */
const twMerge = extendTailwindMerge({
  extend: { classGroups: { 'font-size': [{ text: ['large-title', 'title', 'section', 'item', 'body', 'meta', 'micro'] }] } },
})

export type { ClassValue }

/** cn joins class names; a later Tailwind utility wins over an earlier one of the same kind. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
