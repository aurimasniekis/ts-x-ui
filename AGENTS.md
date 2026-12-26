# Working on ts-x-ui

For people and coding agents. Read [docs/customization.md](docs/customization.md)
first: it is the contract that every component keeps.

## Where things go

- `src/core` has no React components and imports nothing from the other folders.
- `src/components` are the basics: no router, no API, no session.
- Every folder of `src` with an `index` is an entry of the package. The build
  writes them into `exports` in `package.json`; do not edit those by hand.
- Import from another folder with a relative path and `.js`:
  `'../components/button.js'`, the file and not the root index. This keeps
  bundles small and cycles out.
- Only `src/router` imports TanStack Router. Everything else uses `NavLink` and
  `useNavigation` from `src/navigation/adapter`.
- Something that only one application needs belongs in that application.

## A component

1. Several elements: `Customizable<Part, State>`, `useComponentProps` first,
   then `splitParts` and `useParts`. One element: `useThemeClasses`.
2. Pass on `ref`, `className`, `style` and native attributes.
3. State is controlled or uncontrolled through `useControlled`.
4. Register it: `declare module '../theme/registry.js'`. Do not import
   `ComponentTheme` there; it is in scope.
5. Only semantic utilities (`bg-surface`, `text-muted`, `text-body`). No
   palette colours and no hex values.
6. Colour is never the only sign. Icon buttons need a label. Everything works
   with the keyboard. Touch targets are 44 px for coarse pointers.
7. No inline `<style>` and nothing that needs `unsafe-inline`.
8. A second special case for one application is a sign to add a slot, not a prop.

The Code tab of a story is cut out of its source by `playground/example-code.ts`,
with helpers and data written out. A test compiles every one, so keep stories as
something worth copying.

Then: a unit test for its behaviour, a story in `playground/src/stories` (the
browser tests find it by its id), a line in the docs, and a line in the
changelog.

## Before you finish

`pnpm check` and `pnpm e2e`. CI compares the Linux pictures, so after a change
of looks also `pnpm e2e:linux --update-snapshots`. Writing pictures accepts
whatever is in them, so open the new ones. After a change of imports or
exports also `pnpm size` and `pnpm verify:consumer`.

## Writing

Plain, short sentences. Interface text says what happened and what to do next.
Comments say why, not what.
