# Customization

Take the smallest step that does the job. Forking, selectors into the library
and `!important` should never be needed; if they are, that is a missing feature.

1. **Props and variants**: `<Button variant="ghost" size="sm">`
2. **Theme**: the same change everywhere, see [Theming](theming.md)
3. **`className` and `style`** on one use
4. **Parts**: `classNames`, `styles`, `slotProps`
5. **Slots and render functions**: another element for a part
6. **Composition**: the pieces in your own order
7. **Hooks**: the logic without any markup

## Parts

Every component made of several elements names them, and takes the same four
props. TypeScript lists the names.

```tsx
<Card
  title="Backups"
  className="max-w-md"                                     // the root
  classNames={{ title: 'font-mono', footer: 'justify-start' }}
  styles={{ content: { paddingBlock: 0 } }}
  slotProps={{ content: { 'data-testid': 'backups' } }}
  slots={{ header: MyHeader }}                             // gets the part's props and children
/>
```

A value in `classNames` and `slotProps` can be a function of the component's
state:

```tsx
<AppShell classNames={{ navItem: ({ collapsed }) => (collapsed ? 'rounded-full' : undefined) }} />
```

A component in `slots` must pass on the props it gets, or the behaviour that
hangs on them (roles, handlers, refs) is lost.

## Who wins

From weakest to strongest:

1. Tokens of the library, then the active theme, then nested scopes
2. The component's own classes for its variant and size
3. The theme's `components[Name].classNames`, then its `variants`
4. `className` (root)
5. `classNames[part]`
6. `slotProps[part].className`

Props follow the same idea: the component's defaults, the theme's
`defaultProps`, then the props of the use. Classes are merged with
tailwind-merge, so `p-2` replaces `p-4` instead of competing with it. Inline
`style` and `styles` win over classes, as in CSS.

## Events

Handlers in `slotProps`, on compound parts and on `asChild` children are called
**before** the library's own. `event.preventDefault()` stops the library's:

```tsx
<Dialog.Content title="Upload" onEscapeKeyDown={(e) => busy && e.preventDefault()} />
```

`composeHandlers`, `composeRefs` and `mergeProps` in `/hooks` do the same for
your components.

## Where the focus goes

When a `Dialog` or `Drawer` with a `Trigger` closes, the focus returns to the
trigger. One that is opened by state returns it to what had it when it opened.
For an item of a `DropdownMenu` that is the button of the menu, for a
`ContextMenu` what had the focus when it opened, for a `Popover` that has closed
its button, and for the command palette where the palette was opened from.

When that element is gone with its row (`<tr>` or `<li>`), such as the row that
was just deleted, the focus moves to the control at the same position of the
next row, or of the one before. If no row has one, it goes to the `<main>` or
dialog around the list.

Where that would not certainly help, the focus is left where the browser puts
it:

- the address has changed (also only its query or hash), or none of the rows
  are left on the page,
- the element was not in a row, or is still there but disabled,
- the focus was on `<main>`, where Safari leaves it when a button is clicked,
- the row goes more than 5 seconds after the dialog closed, or after somebody
  has pressed a key, clicked or scrolled with the wheel or a finger.

To send it elsewhere, take over:

```tsx
<Dialog.Content title="Upload" onCloseAutoFocus={(e) => { e.preventDefault(); search.current?.focus() }} />
```

The title and description stay as they were while the dialog fades out.

## Another element

`asChild` gives the look and behaviour to the child:

```tsx
<Button asChild variant="primary">
  <Link to="/new">New</Link>
</Button>
```

## New variants

Declare the name for TypeScript and give it classes in a theme:

```ts
declare module '@aurimasniekis/ts-x-ui' {
  interface ButtonVariants {
    brand: true
  }
}

createTheme({ name: 'x', components: { Button: { variants: { variant: { brand: 'border-accent text-accent-fg' } } } } })
```

`ButtonSizes`, `CardVariants` and `BadgeTones` extend the same way.

## Compound components

```tsx
<Card>
  <Card.Header>
    <Card.Title>Backups</Card.Title>
    <Card.Actions>…</Card.Actions>
  </Card.Header>
  <Card.Content>…</Card.Content>
</Card>
```

Also `Dialog`, `Drawer`, `Tabs`, `DropdownMenu`, `ContextMenu`, `Popover`,
`HoverCard`, `DataTable`, `AppShell` and `Page`.

## Hooks

`useDataTable`, `useCombobox`, `useLoginForm`, `useSectionForm`, `useFileUpload`,
`useSidebar`, `useCommandPalette`, `useDisclosure`, `useControlled` and others
have the logic without markup. The playground's customization page builds a list
of cards from `useDataTable`.

## State of your own

Components that hold state follow React's pattern: `value` with a change
handler for controlled, `defaultValue` for uncontrolled (`open`/`defaultOpen`,
`sort`/`defaultSort`, `collapsed`/`defaultCollapsed`…).

## How far it reaches

All components take `className` and the theme's tokens. The parts contract
(`classNames`, `slots`…) is on the components with several elements in the root
entry, `/layouts`, `/tables`, `/charts`, `/auth` and `/settings`, and on
`Combobox` and `MultiSelect`. The other inputs, the form components and the
editors take `className` and their documented props only.
