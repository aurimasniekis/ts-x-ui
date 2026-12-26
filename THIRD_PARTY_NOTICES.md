# Third-party notices

ts-x-ui is MIT licensed (see LICENSE). Its npm dependencies are installed
separately and keep their own licences. This file names what is included in, or
copied into, the package itself.

| What | Where | Licence |
| ---- | ----- | ------- |
| Tailwind CSS colour palette, © Tailwind Labs, Inc. | `src/theme/palette.ts`, `palette.css`, and the utilities compiled into `styles.css` | MIT |
| Sonner's stylesheet, © Emil Kowalski | compiled into `styles.css` | MIT |
| uPlot's stylesheet, © Leon Sorokin | compiled into `styles.css` | MIT |
| Syntax colours from Night Owl, © Sarah Drasner | `src/styles/tokens.css` | MIT |
| Inter, © The Inter Project Authors | loaded by `fonts.css` from `@fontsource-variable/inter` | SIL Open Font License 1.1 |
| JetBrains Mono, © The JetBrains Mono Project Authors | loaded by `fonts.css` from `@fontsource-variable/jetbrains-mono` | SIL Open Font License 1.1 |

## Theme presets

`src/presets/data.ts` holds a few colour values (canvas, text, accent and four
status colours) per preset, and their names. Everything else is derived by this
library; no file, picture or code was copied. The values were taken from:

- the public colour reference of Material Theme UI, © Elior Boukhobza
  (<https://material-theme.com/docs/reference/color-palette/>), which includes
  palettes by others: Dracula, GitHub, One Dark and One Light (Atom),
  Solarized (Ethan Schoonover), Night Owl (Sarah Drasner), Moonlight, Arc;
- the application Rex, © its makers (Superlogical): the presets with
  `source: 'rex'`.

Neither project is connected with this library or endorses it, and neither has
been asked. Names belong to their owners.

## Licence texts

The MIT licence of the works in the table has the same terms as the one in
LICENSE, with their own copyright lines as above.
