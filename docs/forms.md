# Forms

Four entries, so that an application only loads what it uses:

| Entry | Holds | Needs |
| --- | --- | --- |
| `@aurimasniekis/ts-x-ui/inputs` | Combobox, dates, durations, secrets, uploads and other richer inputs | nothing more |
| `@aurimasniekis/ts-x-ui/forms` | TanStack Form with bound fields, server errors, SchemaForm | `@tanstack/react-form` |
| `@aurimasniekis/ts-x-ui/editor` | CodeEditor, JSONEditor, MarkdownEditor | the CodeMirror packages |
| `@aurimasniekis/ts-x-ui/markdown` | Markdown, sanitised | `react-markdown`, `rehype-sanitize`, `remark-gfm` |

All inputs are controlled with `value` and `onValueChange` (the plain text
inputs of `components` keep the native `onChange`). None of the inputs know
about forms, so they also work with plain state.

## A form

```tsx
import { FormActions, serverSubmit, useAppForm } from '@aurimasniekis/ts-x-ui/forms'

const form = useAppForm({
  defaultValues: { name: '', url: '' },
  ...serverSubmit((v: Values) => save.mutateAsync(v), ['name', 'url']),
  onSubmit: close, // only once the server accepted
})

<form.AppForm>
  <form.FormRoot>
    <form.FormErrors />
    <form.AppField name="name">{(f) => <f.TextField label="Name" required />}</form.AppField>
    <form.AppField name="url">{(f) => <f.URLField label="Address" />}</form.AppField>
    <FormActions>
      <form.ResetButton />
      <form.SubmitButton requireChanges />
    </FormActions>
  </form.FormRoot>
</form.AppForm>
```

**A send that is refused.** The focus goes to the first wrong field of the
page, the first with `aria-invalid`, which is scrolled into view with its label
and message. A [field of several parts](#fields-of-several-parts) is entered at
the first part to act on. This is so for the errors of a validator, also a slow one, and for
those of the server that are shown at fields. It does not move when:

- only `FormErrors` has something to say, which announces it;
- the form is checked while somebody types, or the send is accepted;
- the reader went on during a slow check: they pressed, typed or scrolled, or
  the focus went elsewhere. A dialog that the send itself opened, to confirm it
  or to ask for the password, does not count, and neither does the send button
  pressed again.

#### Fields of several parts

ARIA 1.2 deprecates `aria-invalid` on a group or a button. So the parts of a
field say that it is wrong, with its message:

| Field | Takes the focus |
| --- | --- |
| `CheckboxGroup`, the events of a webhook | the first box that is not disabled; each one is marked |
| `RadioGroup` | the chosen option, else the first; each one says the message |
| `KeyValueEditor` | a key used twice, else the first key, else the button that adds one |
| `DateRangeInput` | the first day; both are marked |
| `RetentionPolicyInput` | the number of days, else the chosen option |
| `Slider` | its thumb |
| `SecretInput` with a stored secret | "Replace", or "Keep it" |
| a list of objects in `SchemaForm` | the button that adds a row |

Where no part can take the focus, as with a list that is full or disabled, or
token permissions with none to choose, the message is an alert. `SchemaForm`
does not see a `<fieldset disabled>` of your own around it: give it `disabled`
too.

A button of a field of your own should not have `aria-invalid`: give it
`data-tsxui-wrong` and point its `aria-describedby` at the message.
`data-tsxui-wrong="false"` does not count, so `data-tsxui-wrong={!!error}` works.

On the sign-in form, a field that the server marks takes the focus, as in any
form. Else, when the send has lost the focus, it goes back to the password or
the code, whatever the reason: a wrong one, a server that cannot be reached,
too many attempts. Nothing is focused while the form cannot be sent again, as
with its button disabled.

A field in a part that is hidden cannot take the focus, and nothing opens the
part: the first wrong field that is shown gets it. A part that is not rendered
while closed, as tabs are by default, has no field to find.

A field that was set with `form.setFieldValue` and never shown is sent like any
other.

`FormRoot`, `SectionForm` and the library's own forms do this. A send that you
start yourself with `form.handleSubmit()`, from a button outside `FormRoot`,
does not. An application that moves the focus itself wins: a field that you
focus in TanStack's `onSubmitInvalid` keeps it. To keep it where it is, send the
form yourself:

```tsx
<form.FormRoot onSubmit={(e) => {
  e.preventDefault()
  e.stopPropagation()
  // TanStack does not send while a field holds what the last send said of it.
  form.setErrorMap({ onSubmit: { fields: {} } })
  void form.handleSubmit()
}}>
```

**The message of a refused send** stays until the value changes, also when the
field is left. The fields here and `useBoundField`'s `blur` do this. A field
that calls TanStack's `field.handleBlur()` itself loses the message on leaving,
and a press on a button can then miss it, as the button moves.

**The next send asks the server again**, also about a value that has not
changed: another field may have been what was wrong, or the name may be free by
now. With `FormRoot` and the library's own forms, what the server and the form's
`onSubmit` and `onSubmitAsync` validators said does not stop the send. The
message stays until the new answer, and a validator of the field itself runs
again. What the form's `onChange` and `onBlur` validators said stays and can
stop the send, until they run again.

After a refusal, a form with `serverSubmit` and a slow `onBlurAsync` or
`onChangeAsync` validator of the whole form can need one more press: such a
validator that answers after the server keeps the server's message as its own,
and the first press only clears it.

Messages that your own `onSubmit` set with `form.setErrorMap` are cleared by
the press, so set them again when they still hold. Without an `onSubmit` or
`onSubmitAsync` validator of the form, a message above it goes away for that
time and the buttons move, so a double click can hit another one. Prefer
`serverSubmit` or an `onSubmitAsync` validator, where the message stays in
place.

The messages at fields are not shown for a moment while a field's own
`onSubmitAsync` validator runs, or when an `onBlurAsync` or `onChangeAsync`
validator of the whole form already runs at the press. A field that is left
while its form waits for such a validator of a field can stop that send; the
next press sends.

TanStack's own `form.handleSubmit()` does not send while a field holds such an
error. If you call it yourself, from a button that is not of type `submit` or in
an `onSubmit` that prevents the default, clear them first with
`form.setErrorMap({ onSubmit: { fields: {} } })`.

`useAppForm` returns TanStack's own form: `form.Field`, `form.Subscribe`,
validators and `form.store` work as its documentation says. `withForm` and
`withFieldGroup` split large forms.

**Server errors.** `serverSubmit` sends the values as the submit validator.
Messages of an `ApiError` for the listed fields appear at those fields;
everything else appears in `FormErrors`.

**A field that is not shown.** When the server, or a validator of the form that
returns texts, refuses a field that is not on the page, such as one behind a
choice or a row that is not drawn, `FormErrors` says it above the form as
`name: message`, once a send was tried. A form without `FormErrors` says
nothing of it.

- A field takes its message while it is rendered with `form.Field` or
  `form.AppField`, also in a closed part that stays in the document, and also
  when it draws no message, such as a `mode="array"` field that only draws rows.
- Shown later, the field takes the message over. Hidden again, the message is
  gone, as TanStack forgets what was said of a field that leaves; the next send
  brings it back above the form.
- With React's `StrictMode` in development, TanStack also forgets the message
  as the field is shown.

A form of your own that prints `firstError(form.state.errors)` instead of using
`FormErrors` does not say these. A form that uses `FormErrors` and also prints
`fieldMeta.<name>.errors` itself, without a `form.Field` for that name, says the
message twice: remove its own print, or render the field.

**What it is made of.** `submitTo` and `serverErrors` are the parts
`serverSubmit` is made of. An unexpected error shows a general sentence, never
its own text. A request refused because the session ended is not shown while "Your
session has ended" handles it, see [Signing in](auth.md); `serverErrors`, which
you call yourself, does not wait for that. After signing in again
`form.state.errors` holds an empty entry for such a request, with nothing to
show: `FormErrors` and `firstError` leave it out, so use one of them rather
than printing the list yourself. Use the parsed values you send, not the raw ones, when a schema
library changes them.

**Bound fields.** Text, Password, Textarea, URL, Cron, Color, Number, Duration,
Date, Time, DateTime, NativeSelect, Select, Combobox, MultiSelect, Timezone,
Tags, KeyValue, Secret, Retention, Radio, CheckboxGroup, Slider, Checkbox and
Switch, each with `Field` at the end. They take `label`, `hint`, `required`
and the other props of their control; `controlClassName` reaches the control.

An unreadable duration is shown as wrong and its value is `undefined`. The forms
of the library do not send it, see [Partly filled fields](#partly-filled-fields);
add a validator that refuses `undefined` when the field may not be left out.

**Your own fields.** Wrap a control with `bindField` and make your own hook:

```tsx
const RegionField = bindField<string, RegionPickerProps>((control, props) => <RegionPicker {...props} {...control} />)

export const { useAppForm } = createFormHook({
  fieldContext, formContext, formComponents,
  fieldComponents: { ...fieldComponents, RegionField },
})
```

**Lists.** `FieldArray` draws the rows of a `mode="array"` field with buttons to
add, remove and (with `sortable`) move them.

**Unsaved changes.** `useUnsavedChanges(changed, useBlocker?)` asks before the
page closes. The library does not import a router; pass a hook that blocks
navigation. Define it outside the component, since it is called as a hook:

```tsx
const useRouteBlocker = (when: boolean) =>
  useBlocker({ shouldBlockFn: () => when && !window.confirm('Leave without saving?') })
```

## Secrets

The server never returns a secret, only `has_<name>`. `SecretInput` therefore
has three outcomes, and starts with the first:

| Value | Request | Effect |
| --- | --- | --- |
| `{ action: 'keep' }` | field left out | the stored secret stays |
| `{ action: 'replace', value }` | `<name>: value` | it is replaced |
| `{ action: 'clear' }` | `clear_<name>: true` | it is removed |

```tsx
<form.AppField name="token">{(f) => <f.SecretField label="Token" stored={hasSecret(hook, 'token')} />}</form.AppField>

const { token, ...rest } = value
send({ ...rest, ...secretFields('token', token) })
```

Replacing with an empty text keeps the secret: only the explicit "Remove"
erases it. The input never claims to know the stored value.

## Combobox

```tsx
<Combobox options={options} value={id} onValueChange={(id, option) => …} clearable />
<Combobox load={(q, signal) => search(q, signal)} minChars={2} selectedOption={current} />
```

`load` is debounced, and its signal is aborted when the text changes. Give
`selectedOption` when the chosen one may not be loaded yet. `renderOption`,
`renderValue`, `renderEmpty`, `renderFooter`, `onCreate`, `classNames`, `slots`
and `slotProps` change the look; `useCombobox` is the behaviour alone.
`MultiSelect` takes the same options for several values.

## Time zone names

`TimezoneSelect` and `TimezoneField` list the zones the browser knows, under
their current names. Browsers do not agree on these: Chromium has
`Asia/Katmandu`, Firefox and WebKit have `Asia/Kathmandu`. Either name finds
the zone, once. `TimezoneSelect` also ignores accents, so "São Paulo" finds
`America/Sao_Paulo`. `Etc/UTC` is the same zone as `UTC`. These are the renamed zones that a browser lists:

| Old name | Current name |
| --- | --- |
| `Africa/Asmera` | `Africa/Asmara` |
| `America/Buenos_Aires`, `Catamarca`, `Cordoba`, `Jujuy`, `Mendoza` | `America/Argentina/…` |
| `America/Coral_Harbour` | `America/Atikokan` |
| `America/Godthab` | `America/Nuuk` |
| `America/Indianapolis` | `America/Indiana/Indianapolis` |
| `America/Louisville` | `America/Kentucky/Louisville` |
| `Asia/Calcutta` | `Asia/Kolkata` |
| `Asia/Katmandu` | `Asia/Kathmandu` |
| `Asia/Rangoon` | `Asia/Yangon` |
| `Asia/Saigon` | `Asia/Ho_Chi_Minh` |
| `Atlantic/Faeroe` | `Atlantic/Faroe` |
| `Europe/Kiev` | `Europe/Kyiv` |
| `Pacific/Enderbury` | `Pacific/Kanton` |
| `Pacific/Ponape` | `Pacific/Pohnpei` |
| `Pacific/Truk` | `Pacific/Chuuk` |

- **The value of a zone you choose is its current name**, the same from every
  browser. A current time zone database always knows it, while some systems
  install the old names only as an extra, such as Debian's and Ubuntu's
  `tzdata-legacy`. A browser too old to know a new name gives the old one.
- **The value you have stays as it is**, under either name, until another zone
  is chosen. Saving a form without a change does not rename it.
- **Compare zones, not their names, on the server**: a stored value can have the
  old name. A server whose database is older than a rename knows only the old
  name: update its database.
- `timeZones(value)` gives the same list for a `Combobox` of your own, and
  `timeZones(values)` for a `MultiSelect`. Without them, an old name does not
  show as chosen.

## Dates and times

| Input | Value | Zone |
| --- | --- | --- |
| `DateInput`, `DateRangeInput` | days, `2026-11-15` | none |
| `TimeInput` | a time of day, `09:30` | none |
| `DateTimeInput` | an instant, `2026-11-15T07:30:00.000Z` | the one [around it](application.md#time-zone), else the browser's |

`DateTimeInput` shows its value, `min` and `max` in the zone, and what is typed is
read in it. When that is not the browser's zone, its name stands below the field
and in its description. `timeZone` sets another one for a single input, such as the
place of an event; `timeZone=""` is always the browser's.

- **A value nobody edits stays as it is**, with its seconds, also when it is the
  second of two equal times at the end of summer time.
- **Seconds** are shown when `step` asks for them, such as `step={1}`; a step
  below one second shows the fractions too. Without one the field has minutes; a
  `TimeInput` whose value has seconds shows them and stays valid. Until it is
  emptied, a time that had seconds is reported with seconds, also when they are
  `00`.
- **Steps count from `min`**, so give it a round time. Without `min` they count
  from midnight, and days from 1970-01-01, not from the value in the field. With
  `step={900}` 09:10 is therefore not valid: a plain `<form>` is not sent, and the
  arrow keys go to 09:15. Set `min` to count from another time or day.
- **A typed time that exists twice** is the first of the two. The text below the
  field tells them apart, such as `EEST` and `EET`.
- **A typed time that summer time skips** moves forward, 03:30 to 04:30.
  `onValueChange` gets the moved time at once; the field shows it when it is left,
  or when Enter or a shortcut with Ctrl or Command is pressed, or when it is
  disabled. A `fieldset` around it is noticed when the field renders again; to be
  sure, give the field `disabled` too. Until then the typed text stays, because half of a time can be in the
  skipped hour: the 2 of 20:45. So when something is saved while the field still
  has the focus, such as after a pause, the stored time can already be the moved
  one.
- **A value from outside** that is another instant replaces what is being typed.
- **A zone that arrives late**, such as with an answer of the server, does not
  touch a time that somebody typed before it: the time and its value stay, and the
  field names the browser's zone, in which it was typed, until it is emptied or gets
  another value. What was not typed is shown in the new zone. A changed `timeZone`
  prop applies to every time once the field is left. To avoid two zones in one form,
  show the form when the zone is known.
- **`min` and `max` are a help, not a check.** The browser compares clock times, so
  in the hour that exists twice it can refuse a right time or let a wrong one pass.
  The server must check the limits.

For an input of your own, `toZoneInput(iso, zone)` and `fromZoneInput(text, zone)`
are the two directions; use both with the same zone, from `useTimeZone()`.
`toLocalInput` knows only the browser's.

The date and time fields are the browser's own inputs, with its calendar button and
picker, but without its native look (`appearance: none`): with it, iOS makes a field
of full width wider than its container.

**Emptying them.** `clearable` puts a small button into `DateInput`, `TimeInput`,
`DateTimeInput` and both days of `DateRangeInput`, also as `DateField`, `TimeField`
and `DateTimeField`. It is off by default, shows while there is a value, and never
in a field that is `required`, `disabled` or `readOnly`. Name it with `clearLabel`
(`clearFromLabel` and `clearToLabel` in a range). Turn it on for a value that may
be empty: not every picker can empty a field. With the mouse or the keyboard the
focus stays in the field. After a tap it does not, nor with a screen reader on a
touch screen: a phone would open its picker, which can fill today or now into an
empty field.

The default value of these inputs stays empty, so that a picker whose "Reset" sets
the field back to it, as on iOS, empties the field. `onValueChange(undefined)` is
then called. A `reset()` of the form around them does not change them: they show
their value, so empty it in your state too. The value is back a moment after
`reset()`, not at once: code that reads the form in the same step finds an empty
text. In server-rendered HTML the value is in
the `value` attribute until React takes the page over.

The presets of `DateRangeInput` find today in the zone. `lastDays(7)` does; a preset
of your own gets the zone as the argument of `range`.

## Partly filled fields

A date or time with a part missing has no value, and neither has a number that is
only `-` or `.`. `DateInput`, `TimeInput`, `DateTimeInput` and `NumberInput`
do not report that: the value stays the last whole one until the field is
complete or empty. A plain `<Input type="date">`, or of another date or time
type, still gives its `onChange` an empty text. An unreadable duration is reported as
`undefined` with the reason, so sending it would remove what was stored.

`FormRoot`, `SectionForm` and the library's own forms therefore send nothing
while a field is like that, by the submit button or by Enter. The field says
what to do, such as "Complete the date and time, or clear it", the first wrong
field takes the focus, and what was typed stays. The message goes when the field
is complete or empty. Where nothing can send, such as a filter without a submit
button, the field says it as soon as it is left. This holds for every `Input`
with a type of date, time or number, and for `NumberInput` and
`DurationInput`.

The field that takes the focus is scrolled into view with its label and message,
in a page, a dialog or a drawer. The same holds for the first wrong field of a
`SectionForm`. What is in view already does not move. A footer or save bar with
`position: sticky` around the field counts as covering it. For a bar of your own with
`position: fixed` over a page, give the page room with `scroll-padding`, such as
`html { scroll-padding-bottom: 64px }`. Give it as a length, not a percentage.
A field of your own is included when its message is linked with
`aria-describedby`.

**In a form of your own**, or where you send without one, ask first:

```tsx
import { holdIncomplete } from '@aurimasniekis/ts-x-ui'

<form noValidate onSubmit={(e) => {
  e.preventDefault()
  if (!holdIncomplete(e.currentTarget)) send()
}}>
```

It takes a `<form>`, or any other element around the fields, such as the body of a
dialog that has no form: it shows the messages, moves the focus and returns `true`
when nothing may be sent. It also returns `true`,
once and without a message, when only now it finds that a date or time was
emptied, as by "Clear" in the browser's picker: the value is taken away, and the
next send goes without it. Call it also before
`form.handleSubmit()` from a button or a shortcut outside `FormRoot`. A
`<form>` without `noValidate` is refused by the browser itself, with its own
words.

**In a dialog** the fields are often not in a `<form>`. Pass the element
around them, such as the `DialogContent`, and call the check in each button that
sends. The dialog stands inside a `<Dialog>`:

```tsx
import { Button, Dialog, DialogContent, Field, holdIncomplete } from '@aurimasniekis/ts-x-ui'
import { DateInput } from '@aurimasniekis/ts-x-ui/inputs'

function DueDialog({ save }: { save: (due?: string) => void }) {
  const [due, setDue] = useState<string>()
  const body = useRef<HTMLDivElement>(null)

  return (
    <DialogContent title="Due date">
      <div ref={body}>
        <Field label="Due">
          <DateInput value={due} onValueChange={setDue} />
        </Field>
      </div>
      <Button onClick={() => { if (!holdIncomplete(body.current!)) save(due) }}>
        Save
      </Button>
    </DialogContent>
  )
}

<Dialog>
  <Dialog.Trigger>Set due date</Dialog.Trigger>
  <DueDialog save={save} />
</Dialog>
```

Every action that sends the values needs the call, not only the save: a **Try it**
button that sends them to a test endpoint calls it too.

**Steps, tabs and hidden fields.** Only fields that are on the page are asked. A
field that goes away before the send, in a tab, a step or a popover, leaves the
last whole value behind: what was partly typed is lost, and an unreadable
duration is sent as none. A field that stays but is hidden holds the form with
nothing to see. So check a part before you leave or hide it:

```tsx
<Button onClick={() => { if (!holdIncomplete(stepRef.current!)) setStep(step + 1) }}>
  Next
</Button>
```

For tabs, do the same in `onValueChange` of controlled `Tabs`. To check the whole
form at the end, keep its fields shown, or check each step as it is left.

**Without a send**, as when every change is saved or filters a list at once,
there is nothing to hold back. The value stays as it was while a field is partly
filled, and the input says why when it is left.

A message that comes from leaving a field waits until a press is over, so the
button being pressed does not move. An input in a `Dialog`, `Drawer`, `Popover`,
or `HoverCard` reports there, not to a `Field` around it. A portal of your
own should not hold inputs of an outer `Field`.

## Uploads

`useFileUpload({ path, field, accept, maxSize, multiple })` sends through the
API client of `ApiProvider` and gives `items`, `add`, `retry` and `remove`;
hand it to `FileDropzone` as `uploads` with `onFiles={uploads.add}`. Without
`field` the file itself is the body, with its name in `X-File-Name`
(URI-encoded). `useUploads` takes any upload function. Type and size are
checked for the user's sake; the server must check them again. Files that still
wait when the list leaves the page are not sent. With `AuthProvider`, a file is
also not sent once somebody else than the person who added it is signed in.

## SchemaForm

A form from a JSON Schema:

```tsx
const form = useSchemaForm({ schema, value, validate })
<SchemaForm {...form.props} />
const clean = await form.check() // undefined when errors are shown
```

- **Understood:** `type`, `enum`, `const`, `default`, `format`, ranges,
  `pattern`, `required`, `readOnly`, `writeOnly`, nested objects, arrays of
  scalars, enums and objects, local `$ref`, `allOf`, `if`/`then`/`else`,
  `dependentRequired`, `dependentSchemas`.
- **Edited as JSON in place:** everything else, such as `oneOf`. The editor is
  loaded only when such a field appears.
- **Validation:** `checkValue` finds what is plainly wrong. For a full check
  pass `validate`, which may use any validator and answers messages by path
  (`steps.0.name`). The server decides in the end; `fieldPath` turns its field
  names into form paths.
- **Hidden conditional fields** lose their value in `cleanValue`, so a field
  that no longer applies is not sent.

Hints in the schema, or by path in the `hints` prop when the schema is not
yours: `x-widget`, `x-multiline`, `x-placeholder`, `x-unit`, `x-labels`,
`x-hidden`, `x-order`, `x-columns` (on an object) and `x-span` (on a field).

Widgets are looked up by `x-widget`, then `format`, then the kind of the
schema. Built in: `string text secret number integer boolean enum choices list
tags json markdown duration date time date-time uri url color cron timezone`.
Add or replace them with the `widgets` prop, or for a whole application with
`SchemaWidgetsProvider`. The `fields` prop replaces or wraps a single field
by path (`steps.*.name` for any row) and gets the default as `children`.

A `writeOnly` text is a password field whose empty value is left out. For the
three outcomes of a stored secret, use `SecretInput` in a widget of your own.

## Editors

`CodeEditor` (`json`, `markdown`, `text`) takes its colours from CSS variables
and hands the page's CSP nonce to CodeMirror. `JSONEditor` holds a parsed value
and keeps the last valid one while the text is broken. `MarkdownEditor` loads
the renderer with the first preview. Load editors with `React.lazy` in routes
that are opened often; `@aurimasniekis/ts-x-ui/forms` already does.
