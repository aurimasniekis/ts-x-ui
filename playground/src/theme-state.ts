import { createPreferences, usePreferences } from '@aurimasniekis/ts-x-ui/preferences'
import { createTheme, defaultTheme, type Density, type Theme, type ThemeOptions } from '@aurimasniekis/ts-x-ui/theme'

export interface Draft extends Omit<ThemeOptions, 'components' | 'extends'> {
  density: Density
}
export const emptyDraft: Draft = { name: 'my-theme', density: 'normal' }
export const draftStore = createPreferences<{ draft: Draft }>({ key: 'ts-x-ui.playground.theme', version: 1, defaults: { draft: emptyDraft } })
export const setDraft = (patch: Partial<Draft>) => draftStore.set({ draft: { ...draftStore.state.draft, ...patch } })

let last: { draft: Draft; theme: Theme } | undefined
export function usePlaygroundTheme(): { theme: Theme; density: Density; draft: Draft } {
  const draft = usePreferences(draftStore, (s) => s.draft)
  if (last?.draft !== draft) {
    const { density: _, ...options } = draft
    let theme = defaultTheme
    try {
      theme = createTheme(options)
    } catch {
      // A colour that is not finished yet; the previous look stays.
      theme = last?.theme ?? defaultTheme
    }
    last = { draft, theme }
  }
  return { theme: last!.theme, density: draft.density, draft }
}
