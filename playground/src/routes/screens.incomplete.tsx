import * as React from 'react'
import { Button, Dialog, DialogContent, Field, holdIncomplete } from '@aurimasniekis/ts-x-ui'
import { useAppForm } from '@aurimasniekis/ts-x-ui/forms'
import { DateInput, DateRangeInput, type DateRange } from '@aurimasniekis/ts-x-ui/inputs'
import { createFileRoute } from '@tanstack/react-router'

/** Forms with stored dates and times, for the browser tests: a partly filled field must not be sent. */
export const Route = createFileRoute('/screens/incomplete')({ component: Incomplete })

interface Meeting {
  name: string
  starts: string | undefined
  day: string | undefined
  clock: string | undefined
  reminder: string | undefined
  seats: number | undefined
}

function Incomplete() {
  const [stored, setStored] = React.useState<Meeting>({ name: 'Review', starts: '2030-01-15T05:30:00.000Z', day: '2030-01-15', clock: '05:30', reminder: undefined, seats: 4 })
  const [open, setOpen] = React.useState(false)
  const [range, setRange] = React.useState<DateRange>({ from: '2030-01-01', to: '2030-01-31' })
  const [due, setDue] = React.useState<string | undefined>('2030-01-15')
  const [sent, setSent] = React.useState(0)
  return (
    <main className="flex max-w-md flex-col items-start gap-4 p-6">
      <Button onClick={() => setOpen(true)}>Change</Button>
      <output aria-label="Stored">{JSON.stringify(stored)}</output>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Change the meeting">
          <Edit
            start={stored}
            onSave={(v) => {
              setStored(v)
              setOpen(false)
            }}
          />
        </DialogContent>
      </Dialog>
      <DateRangeInput aria-label="Period" value={range} onValueChange={setRange} />
      <form
        noValidate
        aria-label="Own form"
        className="flex flex-col items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!holdIncomplete(e.currentTarget)) setSent((n) => n + 1)
        }}
      >
        <Field label="Due">{(p) => <DateInput {...p} value={due} onValueChange={setDue} />}</Field>
        <Button type="submit">Send</Button>
        <output aria-label="Sent">{sent}</output>
      </form>
    </main>
  )
}

function Edit({ start, onSave }: { start: Meeting; onSave: (v: Meeting) => void }) {
  const form = useAppForm({ defaultValues: start, onSubmit: ({ value }) => onSave(value) })
  // As an application does it: Ctrl+S saves, and something arrives while somebody types.
  const [updates, setUpdates] = React.useState(0)
  React.useEffect(() => {
    const save = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.key !== 's') return
      e.preventDefault()
      document.querySelector<HTMLFormElement>('[role=dialog] form')?.requestSubmit()
    }
    const update = () => setUpdates((n) => n + 1)
    window.addEventListener('keydown', save)
    window.addEventListener('update', update)
    return () => {
      window.removeEventListener('keydown', save)
      window.removeEventListener('update', update)
    }
  }, [])
  return (
    <form.AppForm>
      <form.FormRoot>
        <form.AppField name="name">{(f) => <f.TextField label="Name" />}</form.AppField>
        <form.AppField name="starts">{(f) => <f.DateTimeField label="Starts" hint={updates ? `Updated ${updates} times` : undefined} />}</form.AppField>
        <form.AppField name="day">{(f) => <f.DateField label="Day" />}</form.AppField>
        <form.AppField name="clock">{(f) => <f.TimeField label="Clock" />}</form.AppField>
        <form.AppField name="reminder">{(f) => <f.DateTimeField label="Reminder" />}</form.AppField>
        <form.AppField name="seats">{(f) => <f.NumberField label="Seats" integer />}</form.AppField>
        <form.SubmitButton />
      </form.FormRoot>
    </form.AppForm>
  )
}
