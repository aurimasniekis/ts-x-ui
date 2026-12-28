import * as React from 'react'
import { Button, Dialog, DialogContent, Field, holdIncomplete, Tabs, TabsContent, TabsList, TabsTrigger } from '@aurimasniekis/ts-x-ui'
import { useAppForm } from '@aurimasniekis/ts-x-ui/forms'
import { DateInput, DateRangeInput, type DateRange } from '@aurimasniekis/ts-x-ui/inputs'
import { createFileRoute } from '@tanstack/react-router'

/** Where a partly filled field has been in the way or got lost, for the browser tests. */
export const Route = createFileRoute('/screens/incomplete-places')({ component: Places })

const day = '2030-01-15'

function Places() {
  const [clicks, setClicks] = React.useState(0)
  const [range, setRange] = React.useState<DateRange>({ from: '2030-01-01', to: '2030-01-31' })
  const [open, setOpen] = React.useState(false)
  const [sent, setSent] = React.useState('')
  const form = useAppForm({ defaultValues: { name: 'Review', day }, onSubmit: ({ value }) => setSent(JSON.stringify(value)) })
  const count = () => setClicks((n) => n + 1)
  const [alone, setAlone] = React.useState<string | undefined>(day)
  const [away, setAway] = React.useState<string | undefined>(day)
  const [picked, setPicked] = React.useState<string | undefined>(day)
  return (
    <main className="flex max-w-md flex-col items-start gap-4 p-6">
      <output aria-label="Clicks">{clicks}</output>
      <section aria-label="Alone" className="flex flex-col items-start gap-2">
        <DateInput aria-label="Alone day" value={alone} onValueChange={setAlone} />
        <Button onClick={count}>Count</Button>
      </section>
      <section aria-label="Away" className="flex flex-col items-start gap-2">
        <form id="away" noValidate onSubmit={(e) => e.preventDefault()}>
          <DateInput aria-label="Away day" value={away} onValueChange={setAway} />
        </form>
        <Button type="submit" form="away" onClick={count}>
          Send away
        </Button>
      </section>
      <form
        noValidate
        aria-label="Range"
        className="flex flex-col items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          holdIncomplete(e.currentTarget)
        }}
      >
        <Field label="Period">{(p) => <DateRangeInput {...p} value={range} onValueChange={setRange} />}</Field>
        <Button type="submit">Check period</Button>
      </form>
      <Field label="Around">
        <div>
          <Button onClick={() => setOpen(true)}>Pick</Button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent title="Pick a day">
              <DateInput aria-label="Picked" value={picked} onValueChange={setPicked} />
            </DialogContent>
          </Dialog>
        </div>
      </Field>
      <form.AppForm>
        <form.FormRoot aria-label="Tabbed">
          <Tabs defaultValue="when">
            <TabsList>
              <TabsTrigger value="when">When</TabsTrigger>
              <TabsTrigger value="what">What</TabsTrigger>
            </TabsList>
            <TabsContent value="when">
              <form.AppField name="day">{(f) => <f.DateField label="Tabbed day" />}</form.AppField>
            </TabsContent>
            <TabsContent value="what">
              <form.AppField name="name">{(f) => <f.TextField label="Name" />}</form.AppField>
            </TabsContent>
          </Tabs>
          <form.SubmitButton />
        </form.FormRoot>
      </form.AppForm>
      <output aria-label="Sent">{sent}</output>
    </main>
  )
}
