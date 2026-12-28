import * as React from 'react'
import { Button, Dialog, DialogContent, Drawer, DrawerContent, Field, holdIncomplete, NumberInput, RadioGroup } from '@aurimasniekis/ts-x-ui'
import { ApiProvider } from '@aurimasniekis/ts-x-ui/api'
import { useAppForm } from '@aurimasniekis/ts-x-ui/forms'
import { AccessProvider } from '@aurimasniekis/ts-x-ui/permissions'
import { SectionForm, SettingsField, SettingsTextField, useSettings } from '@aurimasniekis/ts-x-ui/settings'
import { createFileRoute } from '@tanstack/react-router'
import { mock, mockClient } from '../mock'

mock('GET /settings/reveal', () => ({ last: 'x', plan: 'small' }))

/** Long forms whose wrong field is near the end, for the browser tests: its message has to come into view. */
export const Route = createFileRoute('/screens/reveal')({
  component: () => (
    <ApiProvider client={mockClient}>
      <AccessProvider value={{ grants: [{ object: '*', action: '*' }], features: {} }}>
        <Reveal />
      </AccessProvider>
    </ApiProvider>
  ),
})

const lines = (n: number) => Array.from({ length: n }, (_, i) => <p key={i}>Line {i + 1}</p>)

function Reveal() {
  const [open, setOpen] = React.useState<'form' | 'own' | 'drawer' | 'choice' | 'page'>()
  const settings = useSettings<{ last: string; plan: string }>('reveal')
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <div className="flex gap-2">
        <Button onClick={() => setOpen('form')}>Form</Button>
        <Button onClick={() => setOpen('own')}>Own</Button>
        <Button onClick={() => setOpen('drawer')}>Drawer</Button>
        <Button onClick={() => setOpen('choice')}>Choice</Button>
        <Button onClick={() => setOpen('page')}>Page choice</Button>
      </div>
      <Dialog open={open === 'form'} onOpenChange={() => setOpen(undefined)}>
        <DialogContent title="Long form">
          <LongForm />
        </DialogContent>
      </Dialog>
      <Dialog open={open === 'own'} onOpenChange={() => setOpen(undefined)}>
        <OwnDialog />
      </Dialog>
      <Drawer open={open === 'drawer'} onOpenChange={() => setOpen(undefined)}>
        <DrawerContent title="Long drawer">
          <LongForm />
        </DrawerContent>
      </Drawer>
      <Dialog open={open === 'choice'} onOpenChange={() => setOpen(undefined)}>
        <DialogContent title="Long choice">
          <ChoiceForm />
        </DialogContent>
      </Dialog>
      {open === 'page' ? (
        <ChoiceForm />
      ) : (
        <SectionForm settings={settings} noun="The settings" validate={(d): Record<string, string> => (d.last === '' ? { last: 'Enter a name.' } : {})}>
          {lines(30)}
          <SettingsTextField name="last" label="Last name" />
          {lines(20)}
        </SectionForm>
      )}
    </main>
  )
}

function ChoiceForm() {
  const settings = useSettings<{ last: string; plan: string }>('reveal')
  return (
    <SectionForm settings={settings} noun="The settings" validate={(d): Record<string, string> => (d.plan === 'large' ? { plan: 'Choose a smaller plan.' } : {})}>
      {lines(30)}
      <SettingsField<string> name="plan" label="Plan">
        {({ value, set, props }) => <RadioGroup {...props} label="Plan" value={value} onValueChange={set} options={[{ value: 'small', label: 'Small' }, { value: 'large', label: 'Large' }]} />}
      </SettingsField>
      {lines(20)}
    </SectionForm>
  )
}

function LongForm() {
  const form = useAppForm({ defaultValues: { seats: 4 as number | undefined } })
  return (
    <form.AppForm>
      <form.FormRoot>
        {lines(30)}
        <form.AppField name="seats">{(f) => <f.NumberField label="Seats" />}</form.AppField>
        {lines(20)}
        <form.SubmitButton />
      </form.FormRoot>
    </form.AppForm>
  )
}

/** No form, and a message that is not a Field's. */
function OwnDialog() {
  const [value, setValue] = React.useState<number | undefined>(4)
  const body = React.useRef<HTMLDivElement>(null)
  return (
    <DialogContent
      ref={body}
      title="Own check"
      footer={
        <Button onClick={() => void holdIncomplete(body.current!)}>Check</Button>
      }
    >
      {lines(30)}
      <Field label="Count">{(p) => <NumberInput {...p} value={value} onValueChange={setValue} />}</Field>
      {lines(20)}
    </DialogContent>
  )
}
