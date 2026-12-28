import * as React from 'react'
import { ApiError } from '@aurimasniekis/ts-x-ui/api'
import { SchemaForm, serverSubmit, useAppForm, type Schema } from '@aurimasniekis/ts-x-ui/forms'
import { DateRangeInput, type DateRange, type KeyValue } from '@aurimasniekis/ts-x-ui/inputs'
import { Button, Dialog, DialogContent, Field, Input } from '@aurimasniekis/ts-x-ui'
import { createFileRoute } from '@tanstack/react-router'

/** Fields of several parts that a send refuses, and a field under the sticky head of a table, for the browser tests. */
export const Route = createFileRoute('/screens/groups')({ component: Groups })

const lines = (n: number) => Array.from({ length: n }, (_, i) => <p key={i}>Line {i + 1}</p>)

interface Values {
  tags: string[]
  env: KeyValue[]
  headers: KeyValue[]
  level: number
  keep: number | null | undefined
  secret: { action: 'keep' }
  period: DateRange
  plan: string | undefined
  forever: number | null | undefined
  steps: unknown[]
}

const schema: Schema = { type: 'object', properties: { steps: { type: 'array', title: 'Steps', items: { type: 'object', title: 'step', properties: { run: { type: 'string' } } } } } }

type Wrong = keyof Values | 'table' | 'boxed'

function Groups() {
  const [wrong, setWrong] = React.useState<Wrong>('tags')
  const [open, setOpen] = React.useState(false)
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <label>
        Refuse{' '}
        <select value={wrong} onChange={(e) => setWrong(e.target.value as Wrong)}>
          {['tags', 'env', 'headers', 'level', 'keep', 'secret', 'period', 'plan', 'forever', 'steps', 'table', 'boxed'].map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <Button className="self-start" onClick={() => setOpen(true)}>
        In a dialog
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Long form">
          <Form key={wrong} wrong={wrong} />
        </DialogContent>
      </Dialog>
      {!open && (wrong === 'table' || wrong === 'boxed' ? <Table key={wrong} boxed={wrong === 'boxed'} /> : <Form key={wrong} wrong={wrong} />)}
    </main>
  )
}

function Form({ wrong }: { wrong: Wrong }) {
  const form = useAppForm({
    defaultValues: { tags: [], env: [{ key: 'HOME', value: '/srv' }], headers: [], level: 3, keep: 30, secret: { action: 'keep' }, period: {}, plan: undefined, forever: null, steps: [] } as Values,
    ...serverSubmit(() => Promise.reject(new ApiError(422, 'validation_failed', 'Not valid', { fields: [{ field: wrong, message: 'Refused' }] })), [wrong as keyof Values]),
  })
  return (
    <form.AppForm>
      <form.FormRoot>
        {lines(30)}
        <form.AppField name="tags">
          {(f) => <f.CheckboxGroupField label="Tell by" options={[{ value: 'post', label: 'Post', disabled: true }, { value: 'mail', label: 'Mail' }, { value: 'push', label: 'Push' }]} />}
        </form.AppField>
        <form.AppField name="env">{(f) => <f.KeyValueField label="Environment" />}</form.AppField>
        <form.AppField name="headers">{(f) => <f.KeyValueField label="Headers" />}</form.AppField>
        <form.AppField name="level">{(f) => <f.SliderField label="Level" />}</form.AppField>
        <form.AppField name="keep">{(f) => <f.RetentionField label="Retention" />}</form.AppField>
        <form.AppField name="secret">{(f) => <f.SecretField label="Key" stored />}</form.AppField>
        <form.AppField name="period">
          {(f) => (
            <Field label="Period" error={f.state.meta.errors.length ? 'Refused' : undefined}>
              {(p) => <DateRangeInput {...p} value={f.state.value} onValueChange={f.handleChange} />}
            </Field>
          )}
        </form.AppField>
        <form.AppField name="plan">{(f) => <f.RadioField label="Plan" options={[{ value: 'one', label: 'One' }, { value: 'two', label: 'Two' }]} />}</form.AppField>
        <form.AppField name="forever">{(f) => <f.RetentionField label="Archive" />}</form.AppField>
        <form.AppField name="steps">
          {(f) => <SchemaForm schema={schema} value={{ steps: f.state.value }} onChange={(v) => f.handleChange((v as { steps: unknown[] }).steps)} errors={f.state.meta.errors.length ? { steps: 'Refused' } : {}} />}
        </form.AppField>
        {lines(20)}
        <form.SubmitButton />
      </form.FormRoot>
    </form.AppForm>
  )
}

/**
 * A table that is longer than the window, whose head cells stick and not the head. In a box that
 * scrolls sideways they stick to the box, and cover nothing of the page.
 */
function Table({ boxed }: { boxed: boolean }) {
  const form = useAppForm({
    defaultValues: { note: '' },
    ...serverSubmit(() => Promise.reject(new ApiError(422, 'validation_failed', 'Not valid', { fields: [{ field: 'note', message: 'Refused' }] })), ['note']),
  })
  return (
    <form.AppForm>
      <form.FormRoot>
        <form.SubmitButton />
        <div className={boxed ? 'overflow-x-auto' : undefined}>
        <table className="w-full">
          <thead>
            <tr>
              <th className="sticky top-0 h-32 border-b border-default bg-surface text-left">Sticky head</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 60 }, (_, i) => (
              <tr key={i}>
                <td className="h-10">
                  {i === 30 ? (
                    <form.AppField name="note">
                      {(f) => <Input aria-label="Note" aria-invalid={f.state.meta.errors.length ? true : undefined} value={f.state.value} onChange={(e) => f.handleChange(e.target.value)} />}
                    </form.AppField>
                  ) : (
                    `Row ${i + 1}`
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </form.FormRoot>
    </form.AppForm>
  )
}
