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
its button, and for the command palette where the palette was opened from. The
command palette also returns the focus there when it closes itself. The page is
not scrolled to it.

It returns there also when only the query or the hash of the address has changed
meanwhile. After a change of the path, also a path that a router keeps in the
hash (`#/…`), the focus is left where the browser puts it. "Stay" after the
browser's Back or Forward is not such a change: with `RouterNavigation`, the
focus returns once the address is back.

When that element is gone with its row (`<tr>` or `<li>`), such as the row that
was just deleted, the focus moves to the control at the same position of the
next row, or of the one before. It only does so when all of this holds:

- the address is the same, also its query and hash,
- the other row has as many controls, and the one there is the same kind of
  element,
- its label says the same: it is the same text, or the same once the text that
  its row shows elsewhere is taken out. "Delete Alice" is followed by "Delete
  Bob" in rows that show the names, and "Delete selected" is not followed by
  "Archive everything". A control named by `aria-labelledby`, or with no label,
  is never chosen.

While the dialog or popover around the lost or disabled element is still open,
and there is no such control, the focus goes to the dialog or popover itself,
never to something under it.

In every other case the focus is left where the browser puts it, for example
when:

- none of the rows are left, or the element was not in a row,
- the element is still there but disabled,
- the focus was on `<main>`, where Safari leaves it when a button is clicked.

A list is often loaded again only after the dialog has closed. So for 5 seconds
the focus can still move on when its element goes, also to the next row. A key,
a click, the wheel, a finger or another focus ends that. A screen reader's own
keys and a script that scrolls are not seen: the focus can then move, and take
the reader's position with it.

When the row also shows the action's word, a label can match a control of
another row: "Pause job alpha" in a row that shows "Pause" and "Delete job beta"
in a row that shows "Delete" both come down to "job". The focus then moves to
the other action, but nothing runs.

Limits:

- Two questions one after the other, such as the password and then the code,
  lose the place after the second.
- A button that is disabled while its request runs does not get the focus back.
  `SessionExpiredDialog` is the exception: after a sign-in the focus returns to
  what had it as the dialog opened, or, when nothing did, to what was last
  focused or pressed on the page, also to such a button, once it is enabled
  again.

To send it elsewhere, take over:

```tsx
<Dialog.Content title="Upload" onCloseAutoFocus={(e) => { e.preventDefault(); search.current?.focus() }} />
```

The title and description stay as they were while the dialog fades out.

A dialog with `dismissible={false}` also keeps the focus when somebody clicks
beside it.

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
