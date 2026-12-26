# ts-x-ui

React components, theming and application modules for small self-hosted web
applications: one server, one embedded frontend, a few users. It adds the parts
that such applications repeat (shell, tables, forms, sign-in, settings, audit,
webhooks…) around the TanStack libraries, and keeps their own APIs in reach.

It is the frontend half of a pair: [go-x](https://github.com/aurimasniekis/go-x)
has the Go packages, and
[go-x-small-spa-template](https://github.com/aurimasniekis/go-x-small-spa-template)
is a running application made of both.

> The library is young: while it is below 1.0, a minor version can break things.
> [Local development](docs/local-development.md) says how to use a checkout.

The [playground](https://aurimasniekis.github.io/ts-x-ui/) shows every component
with its code.

## Start

```sh
pnpm add @aurimasniekis/ts-x-ui react react-dom
pnpm add -D tailwindcss @tailwindcss/vite
```

```css
/* index.css */
@import 'tailwindcss';
@import '@aurimasniekis/ts-x-ui/fonts.css'; /* optional: Inter and JetBrains Mono, self-hosted */
@import '@aurimasniekis/ts-x-ui/tailwind.css';
```

```tsx
import { Button, Card } from '@aurimasniekis/ts-x-ui'
import { createTheme, ThemeProvider } from '@aurimasniekis/ts-x-ui/theme'

const theme = createTheme({ name: 'harbour', brand: '#0ea5e9' })

export const App = () => (
  <ThemeProvider theme={theme}>
    <Card title="Ships" footer={<Button variant="primary">Add</Button>}>
      Nothing in port.
    </Card>
  </ThemeProvider>
)
```

An application without Tailwind imports `styles.css` instead of the last two
lines. A whole application starts with
[`createApplication`](docs/application.md).

## Entries

Import from the entry that has the thing. What is not imported is not in the
bundle, and packages in the last column are only needed for that entry.

| Entry | What | Needs |
| ----- | ---- | ----- |
| (root) | Buttons, cards, inputs, dialogs, menus, tabs, states, typography | |
| `/theme` | `createTheme`, `ThemeProvider`, `useTheme`, the parts contract | |
| `/presets` | Ready-made themes and accents, `PresetPicker`, `AccentPicker` | |
| `/hooks` | `useControlled`, `useDisclosure`, `useDebounced`, `useShortcut`… | |
| `/permissions` | `PermissionGate`, `FeatureGate`, `usePermissions` | |
| `/preferences` | Versioned settings of the browser | |
| `/notifications` | `toast`, `Toaster`, `useConfirm` | |
| `/navigation` | Router adapter, command palette, shortcuts, breadcrumbs, stepper | |
| `/layouts` | `AppShell`, `Page` and its layouts, resizable panels, error pages | |
| `/inputs` | Combobox, multi-select, dates, durations, cron, secrets, files | |
| `/technical` | JSON, log and diff viewers, method and status badges | |
| `/charts` | Bars, donut, gauge, sparkline, heatmap | |
| `/charts-time` | `TimeChart` on uPlot | |
| `/editor`, `/markdown` | Code, JSON, Markdown and one-line expression editors with completion (CodeMirror); sanitised Markdown | |
| `/terminal` | Live terminals and players for recorded ones | ghostty-web |
| `/calendar` | Day, week, month and agenda views, a small month | |
| `/feed` | What an agent, a job or a deployment did, as it happens | |
| `/board` | Cards in columns, sortable lists | dnd-kit |
| `/api` | Typed client, `useAppMutation`, `QueryBoundary` | TanStack Query |
| `/realtime` | One event stream, `useLiveEvent` | TanStack Query |
| `/tables` | `DataTable`, `useDataTable` | TanStack Table, Virtual |
| `/forms` | `useAppForm`, bound fields, `SchemaForm` | TanStack Form |
| `/router` | TanStack Router adapter and defaults | TanStack Router |
| `/auth`, `/settings`, `/users`, `/tokens`, `/audit`, `/storage`, `/jobs`, `/credentials`, `/mcp`, `/pulse`, `/webhooks`, `/terralink` | Complete pages and their parts | TanStack Query |
| `/application` | `createApplication`, `ApplicationProviders` | TanStack Query |
| `/devtools` | One panel with all TanStack devtools | the devtools packages |
| `/vite`, `/eslint`, `/tsconfig/*.json` | Build configuration | Vite, ESLint |

## Documentation

- [Theming](docs/theming.md): tokens, brand colour, modes, density, scopes
- [Customization](docs/customization.md): the contract that every component follows
- [Application, shell and layouts](docs/application.md)
- [Tables](docs/tables.md), [Forms](docs/forms.md), [Charts](docs/charts.md)
- [Authentication](docs/auth.md), [Settings](docs/settings.md), [Integrations](docs/integrations.md)
- [Editors, terminals, calendars, feeds and boards](docs/work.md)
- [Data, realtime, preferences and permissions](docs/data.md)
- [Bundle sizes](docs/bundle-size.md), [Local development](docs/local-development.md)
- [AGENTS.md](AGENTS.md): rules for people and coding agents that change this repository

`pnpm dev` opens the playground: every component with controls, a theme editor
that exports code, and the customization scenarios.

## Requirements

React 19, TypeScript 5.9 or later for its types, and browsers with `oklch`,
`:has()` and nesting (from 2024 on). ESM only.

## Licence

[MIT](LICENSE). [Third-party notices](THIRD_PARTY_NOTICES.md).
