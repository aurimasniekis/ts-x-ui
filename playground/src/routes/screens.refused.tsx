import * as React from 'react'
import { Button, Dialog, DialogContent, Input } from '@aurimasniekis/ts-x-ui'
import { ApiError } from '@aurimasniekis/ts-x-ui/api'
import { serverSubmit, useAppForm } from '@aurimasniekis/ts-x-ui/forms'
import { createFileRoute } from '@tanstack/react-router'

/** Forms that a send finds wrong, for the browser tests: the focus goes to the first wrong field. */
export const Route = createFileRoute('/screens/refused')({ component: Refused })

const lines = (n: number) => Array.from({ length: n }, (_, i) => <p key={i}>Line {i + 1}</p>)

/** Answers after a moment: both fields refused, and one that the form does not have. */
const refuse = () =>
  new Promise<never>((_, no) =>
    setTimeout(() => no(new ApiError(422, 'validation_failed', 'Not valid', { fields: ['seats', 'name', 'plan'].map((field) => ({ field, message: 'Refused' })) })), 600),
  )

function Refused() {
  const [open, setOpen] = React.useState(false)
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <Button className="self-start" onClick={() => setOpen(true)}>
        In a dialog
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="New server">
          <Server />
        </DialogContent>
      </Dialog>
      {!open && <Server />}
    </main>
  )
}

function Server() {
  const [asked, setAsked] = React.useState(0)
  const [cancelled, setCancelled] = React.useState(0)
  const form = useAppForm({ defaultValues: { token: '', name: '', seats: '' }, ...serverSubmit(() => (setAsked((n) => n + 1), refuse()), ['name', 'seats']) })
  const [advanced, setAdvanced] = React.useState(false)
  return (
    <form.AppForm>
      <form.FormRoot>
        <form.FormErrors />
        {/* A section that is closed, but keeps its fields. */}
        <Button className="self-start" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
          Advanced
        </Button>
        <div hidden={!advanced}>
          <Input aria-label="Token" aria-invalid />
        </div>
        <form.AppField name="name">{(f) => <f.TextField label="Name" />}</form.AppField>
        {lines(30)}
        <form.AppField name="seats">{(f) => <f.TextField label="Seats" />}</form.AppField>
        <Input aria-label="Note" />
        <form.SubmitButton />
        <Button onClick={() => setCancelled((n) => n + 1)}>Cancel</Button>
        <p>
          Asked {asked}, cancelled {cancelled}
        </p>
      </form.FormRoot>
    </form.AppForm>
  )
}
