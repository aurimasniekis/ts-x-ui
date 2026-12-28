# Theming

Components only use semantic CSS variables: "surface", "muted text", "accent".
A theme gives those variables other values. Nothing is compiled per theme, so
themes can change while the application runs.

## One colour

```ts
import { createTheme } from '@aurimasniekis/ts-x-ui/theme'

export const theme = createTheme({ name: 'harbour', brand: '#0ea5e9' })
```

`brand` drives primary buttons, links, selection, focus and active navigation.
The shades for filled buttons and for text are derived in each mode so that
they keep a contrast of 4.5:1. Give `{ dark, light }` for two colours. Colours
are written as hex, `rgb()` or `oklch()`.

## More

```ts
createTheme({
  name: 'harbour',
  extends: base, // another theme
  brand: '#0ea5e9',
  colors: { success: '#22c55e' }, // both modes
  dark: { colors: { canvas: '#06121a', surface: '#0d1c26' } },
  light: { colors: { canvas: '#f3f8fb' } },
  typography: { sans: '"IBM Plex Sans", sans-serif', title: { size: '24px', weight: 700 } },
  spacing: { card: '20px' },
  dimensions: { sidebarWidth: '260px' },
  radius: 'large', // none, small, default, large, or single values
  tokens: { '--harbour-tide': '#0369a1' }, // variables of your own
  components: {
    Button: { defaultProps: { size: 'sm' } },
    Card: { classNames: { title: 'uppercase' }, variants: { variant: { ticket: 'border-dashed' } } },
  },
})
```

Unknown token names are refused by TypeScript and at run time. The names are in
`colorTokens`, `spacingTokens`, `dimensionTokens`, `radiusTokens`,
`shadowTokens` and `motionTokens`; the playground's theme editor shows the
colours and exports either this code or plain CSS. `themeToCSS(theme)` writes a
stylesheet for a page without the provider.

Three layers, from raw to specific:

1. **Primitive**: Tailwind's palette, off by default. Import `palette.css` to
   use it in the application.
2. **Semantic**: `--bg-surface`, `--text-muted`, `--accent-primary`…
3. **Component**: `--field-bg`, `--dialog-bg`, `--nav-item-height`… These
   follow a semantic one until a theme sets them.

With Tailwind they are utilities: `bg-surface`, `text-muted`, `border-default`,
`text-accent-fg`, `h-(--control-md)`.

## Modes and density

```tsx
<ThemeProvider theme={theme} defaultMode="system" defaultDensity="compact">
```

`useTheme()` returns `mode` (dark or light, what is shown), `preference` (with
`system`), `setMode`, `density` and `setDensity`. The outermost provider keeps
the choice in localStorage; pass `storage` to keep it elsewhere or `false` for
nowhere. `mode` and `density` as props make them controlled.

To avoid a flash of the wrong mode, the Vite plugin `themeInit` (part of
`createSPAConfig`) puts a small script file in the page's head. It works with a
Content-Security-Policy without `unsafe-inline`. Without Vite, serve the string
that `themeInitScript()` returns.

## A theme that people choose

`createApplication` accepts a hook that returns the theme's props:

```tsx
function useChosenTheme() {
  return { theme: themes[usePreferences(prefs, (p) => p.theme)] }
}

createApplication({ theme: useChosenTheme, … })
```

`AppearancePage` from `/settings` shows the choices.

## Scopes

A nested `ThemeProvider` changes only what is inside it, including the menus and
dialogs opened from there:

```tsx
<ThemeProvider theme={print} mode="light" density="compact">
  <Preview />
</ThemeProvider>
```

It wraps its children in an element. To change the theme of the whole document,
change the outermost provider.

## Motion and contrast

Animations stop under `prefers-reduced-motion`: every element gets a transition
of 1 ms there, and `body` none. So a size or position that your code sets may
not be in effect when it reads it right after; give such an element the class
`transition-none`. The library's tests hold the
default text colours at 4.5:1 on every surface; check your own colours in the
theme editor.

## Presets

`/presets` has ready-made looks, dark and light, and a list of accents:

```tsx
import { presetTheme } from '@aurimasniekis/ts-x-ui/presets'

<ThemeProvider theme={presetTheme('palenight')} mode="dark">
```

A preset names seven colours. `presetColors` derives the surfaces, borders and
text from them and moves text until it reaches 4.5:1 on every surface, so your
own can be made the same way:

```ts
createTheme({ name: 'harbour', brand: p.colors.accent, dark: { colors: presetColors(p) } })
```

A preset is made for one mode. In the other mode only its accent applies.

`PresetPicker` and `AccentPicker` let people choose. In the settings, pass them
as the section `theme` of `AppearancePage`; the template's `web/src/theme.ts`
keeps the choice and gives it to `createApplication`. Presets cost about 3 kB,
and only applications that import them pay it.

## Code

`<CodeBlock caption="main.tf" language="hcl" code={code} />` colours `json`, `yaml`, `hcl`, `shell`, `http`, `css` and `ts` with the theme's `syntaxKeyword`, `syntaxString`, `syntaxNumber`, `syntaxProperty`, `syntaxComment` and `syntaxLink`. Presets bring their own. `HighlightedCode` is the same without the frame, and fenced code in `Markdown` uses it.
