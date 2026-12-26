import { autocompletion, completeFromList, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import type { Extension } from '@codemirror/state'

export interface CompletionOption {
  label: string
  /** Short, beside the label, such as a type. */
  detail?: string
  /** Longer, in a box of its own. */
  info?: string
  /** What is inserted when it is not the label. */
  apply?: string
}

/** A list, or a function that gets the word before the cursor and all text before it. */
export type Completions = readonly CompletionOption[] | ((word: string, before: string) => readonly CompletionOption[] | Promise<readonly CompletionOption[]>)

// Dots belong to the word: paths such as event.payload.id are completed as one.
const WORD = /[\w$][\w$.-]*$/

export function completion(options: Completions): Extension {
  const source =
    typeof options !== 'function'
      ? async (c: CompletionContext) => {
          const word = c.matchBefore(WORD)
          if (!word && !c.explicit) return null
          const r = await completeFromList(options)(c)
          return r && { ...r, from: word?.from ?? c.pos, validFor: /^[\w$.-]*$/ }
        }
      : async (c: CompletionContext): Promise<CompletionResult | null> => {
          const word = c.matchBefore(WORD)
          if (!word && !c.explicit) return null
          const found = await options(word?.text ?? '', c.state.doc.sliceString(0, c.pos))
          return found.length ? { from: word?.from ?? c.pos, options: found } : null
        }
  return autocompletion({ override: [source], icons: false })
}
