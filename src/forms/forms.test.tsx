import * as React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client.js'
import { keepSecret, type SecretValue } from '../inputs/text.js'
import { checkValue, cleanValue, FieldArray, fieldPath, initialValue, kindOf, resolveSchema, SchemaForm, serverErrors, serverSubmit, useAppForm, useSchemaForm, useUnsavedChanges, type Schema, type SchemaWidgets } from './index.js'

describe('useAppForm', () => {
  interface Values {
    name: string
    size: number | undefined
    on: boolean
    kind: string | undefined
    steps: { name: string }[]
    token: SecretValue
  }
  function Demo({ send, done }: { send: (v: Values) => Promise<unknown>; done: () => void }) {
    const defaultValues: Values = { name: '', size: 1, on: false, kind: undefined, steps: [{ name: 'first' }], token: keepSecret }
    const form = useAppForm({ defaultValues, ...serverSubmit(send, ['name']), onSubmit: done })
    return (
      <form.AppForm>
        <form.FormRoot aria-label="Demo">
          <form.FormErrors />
          <form.AppField name="name" validators={{ onSubmit: ({ value }) => (value ? undefined : 'A name is needed') }}>
            {(f) => <f.TextField label="Name" required />}
          </form.AppField>
          <form.AppField name="size">{(f) => <f.NumberField label="Size" integer />}</form.AppField>
          <form.AppField name="on">{(f) => <f.SwitchField label="Enabled" hint="Starts at once" />}</form.AppField>
          <form.AppField name="kind">{(f) => <f.RadioField label="Kind" options={[{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }]} />}</form.AppField>
          <form.AppField name="token">{(f) => <f.SecretField label="Token" stored />}</form.AppField>
          <form.AppField name="steps" mode="array">
            {(f) => (
              <FieldArray field={f} noun="step" newItem={() => ({ name: '' })}>
                {(i) => <form.AppField name={`steps[${i}].name`}>{(s) => <s.TextField label={`Step ${i + 1}`} />}</form.AppField>}
              </FieldArray>
            )}
          </form.AppField>
          <form.ResetButton />
          <form.SubmitButton requireChanges />
        </form.FormRoot>
      </form.AppForm>
    )
  }

  it('binds fields, validates, sends and shows what the server refused', async () => {
    const user = userEvent.setup()
    const send = vi.fn<(v: Values) => Promise<unknown>>(async () => {
      throw new ApiError(422, 'validation_failed', 'Not valid', { fields: [{ field: 'body.name', message: 'already used' }, { field: 'body.other', message: 'odd' }] })
    })
    const done = vi.fn()
    render(<Demo send={send} done={done} />)
    const save = screen.getByRole('button', { name: 'Save' })
    expect(save).toBeDisabled()
    await user.click(screen.getByRole('switch', { name: 'Enabled' }))
    expect(screen.getByRole('switch')).toHaveAccessibleDescription('Starts at once')
    await user.click(save)
    expect(await screen.findByText('A name is needed')).toBeInTheDocument()
    expect(send).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText(/^Name/), 'box')
    await user.click(screen.getByRole('radio', { name: 'Y' }))
    expect(screen.getByRole('radiogroup', { name: 'Kind' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add step' }))
    await user.type(screen.getByLabelText('Step 2'), 'second')
    await user.click(save)
    expect(await screen.findByText('already used')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Name/)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('other: odd')
    expect(done).not.toHaveBeenCalled()

    send.mockResolvedValue(undefined)
    await user.type(screen.getByLabelText(/^Name/), '2')
    await user.click(save)
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1))
    expect(send).toHaveBeenLastCalledWith({ name: 'box2', size: 1, on: true, kind: 'y', token: { action: 'keep' }, steps: [{ name: 'first' }, { name: 'second' }] })
  })

  it('discards changes and removes rows', async () => {
    const user = userEvent.setup()
    render(<Demo send={async () => {}} done={() => {}} />)
    await user.type(screen.getByLabelText(/^Name/), 'x')
    await user.click(screen.getByRole('button', { name: 'Remove step 1' }))
    expect(screen.queryByLabelText('Step 1')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Discard' }))
    expect(screen.getByLabelText(/^Name/)).toHaveValue('')
    expect(screen.getByLabelText('Step 1')).toHaveValue('first')
  })
})

it('serverErrors puts unknown fields above the form', () => {
  const e = new ApiError(422, 'x', 'Bad', { fields: [{ field: 'body.a', message: 'a: no' }, { field: 'b', message: 'why' }] })
  expect(serverErrors(e, ['a'])).toEqual({ fields: { a: 'no' }, form: 'b: why' })
  expect(serverErrors(new Error('secret detail'), ['a']).form).toBe('Something went wrong. Try again.')
})

it('useUnsavedChanges asks before leaving, only while something changed', () => {
  const blocker = vi.fn()
  function Demo({ changed }: { changed: boolean }) {
    useUnsavedChanges(changed, blocker)
    return null
  }
  const leave = () => {
    const e = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(e)
    return e.defaultPrevented
  }
  const { rerender } = render(<Demo changed={false} />)
  expect(leave()).toBe(false)
  rerender(<Demo changed />)
  expect(leave()).toBe(true)
  expect(blocker).toHaveBeenLastCalledWith(true)
})

const schema: Schema = {
  type: 'object',
  required: ['name', 'mode'],
  $defs: { step: { type: 'object', title: 'step', required: ['run'], properties: { run: { type: 'string' }, retries: { type: 'integer', default: 2 } } } },
  properties: {
    name: { type: 'string', minLength: 2 },
    mode: { type: 'string', enum: ['simple', 'full'], default: 'simple', 'x-labels': { full: 'Everything' } },
    steps: { type: 'array', items: { $ref: '#/$defs/step' }, maxItems: 2 },
    proxy: { type: 'string', format: 'uri' },
    id: { type: 'string', readOnly: true },
  },
  if: { properties: { mode: { const: 'full' } }, required: ['mode'] },
  then: { properties: { level: { type: 'integer', minimum: 1, default: 3 } }, required: ['level'] },
  dependentRequired: { proxy: ['id'] },
}

describe('schema helpers', () => {
  it('chooses controls', () => {
    expect(kindOf({ type: ['string', 'null'] })).toBe('string')
    expect(kindOf({ type: 'string', writeOnly: true })).toBe('secret')
    expect(kindOf({ type: 'array', items: { enum: ['a'] } })).toBe('choices')
    expect(kindOf({ type: 'object' })).toBe('json')
    expect(kindOf({ anyOf: [{ type: 'string' }] })).toBe('json')
  })
  it('applies conditions, defaults and cleaning', () => {
    expect(initialValue(schema)).toEqual({ mode: 'simple' })
    expect(Object.keys(resolveSchema(schema, { mode: 'full' }).properties!)).toContain('level')
    expect(resolveSchema(schema, { proxy: 'x' }).required).toContain('id')
    expect(cleanValue({ name: '', mode: 'simple', level: 4, proxy: '', extra: 1 }, schema)).toEqual({ name: '', mode: 'simple', extra: 1 })
    expect(cleanValue({ name: 'a', mode: 'full', level: 4 }, schema)).toEqual({ name: 'a', mode: 'full', level: 4 })
  })
  it('checks nested values', () => {
    expect(checkValue({ name: 'a', mode: 'full', level: 0, steps: [{ retries: 1.5 }] }, schema)).toEqual({ name: 'At least 2 characters', level: 'At least 1', 'steps.0.run': 'Required', 'steps.0.retries': 'Must be a whole number' })
    expect(checkValue({ mode: false }, { type: 'object', required: ['mode'], properties: { mode: { type: 'boolean' } } })).toEqual({})
  })
  it('reads paths of server errors', () => {
    expect(fieldPath('body.input.repo.branch', 'input')).toBe('repo.branch')
    expect(fieldPath('/input/steps/0/run', 'input')).toBe('steps.0.run')
    expect(fieldPath('steps[1].run')).toBe('steps.1.run')
  })
})

describe('SchemaForm', () => {
  function Demo({ send, ...p }: { send: (v: unknown) => void } & Partial<React.ComponentProps<typeof SchemaForm>>) {
    const form = useSchemaForm({ schema, validate: (v) => ((v as { name?: string }).name === 'root' ? { name: 'Reserved' } : undefined) })
    return (
      <>
        <SchemaForm {...form.props} {...p} />
        <button onClick={() => void form.check().then((v) => v !== undefined && send(v))}>Send</button>
      </>
    )
  }
  it('edits conditional fields and lists of objects', async () => {
    const user = userEvent.setup()
    const send = vi.fn()
    render(<Demo send={send} />)
    expect(screen.queryByLabelText(/Level/)).toBeNull()
    expect(screen.getByLabelText(/^Id/)).toBeDisabled()
    await user.selectOptions(screen.getByLabelText(/^Mode/), 'Everything')
    await user.type(screen.getByLabelText(/^Level/), '5')
    await user.click(screen.getByRole('button', { name: 'Add step' }))
    expect(screen.getByLabelText('Retries')).toHaveValue('2')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findAllByText('Required')).toHaveLength(2)
    await user.type(screen.getByLabelText(/^Name/), 'root')
    await user.type(screen.getByLabelText(/^Run/), 'go')
    expect(screen.queryByText('Required')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText('Reserved')).toBeInTheDocument()
    await user.type(screen.getByLabelText(/^Name/), '2')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(send).toHaveBeenCalledWith({ name: 'root2', mode: 'full', level: 5, steps: [{ run: 'go', retries: 2 }] }))
  })
  it('takes widgets, renderers and hints', async () => {
    const user = userEvent.setup()
    const send = vi.fn()
    render(<Demo send={send} widgets={{ shout: ({ value, onChange, field }) => <input {...field} data-testid="shout" value={String(value ?? '')} onChange={(e) => onChange(e.target.value.toUpperCase())} /> }} hints={{ name: { 'x-widget': 'shout', title: 'Loud name' }, id: { 'x-hidden': true } }} fields={{ mode: ({ children, label }) => <div data-testid={`own-${label}`}>{children}</div> }} />)
    await user.type(screen.getByLabelText(/Loud name/), 'ab')
    expect(screen.getByTestId('shout')).toHaveValue('AB')
    expect(screen.queryByLabelText(/^Id/)).toBeNull()
    expect(screen.getByTestId('own-Mode')).toContainElement(screen.getByLabelText(/^Mode/))
  })
})

/** A schema with one property of this name, built from JSON so that a name such as __proto__ stays an own key. */
function schemaOf(name: string, prop: object): Schema {
  return JSON.parse(`{"type":"object","properties":{${JSON.stringify(name)}:${JSON.stringify(prop)}}}`) as Schema
}

describe('SchemaForm with names the schema does not use', () => {
  it.each(['__proto__', 'constructor'])('shows a value called %s by its own name when x-labels has none for it', (value) => {
    const schema: Schema = { type: 'object', properties: { one: { type: 'string', title: 'One', enum: [value], 'x-labels': {} }, many: { type: 'array', title: 'Many', items: { type: 'string', enum: [value], 'x-labels': {} } } } }
    render(<SchemaForm schema={schema} value={{}} onChange={() => {}} />)
    expect(screen.getByRole('option', { name: value })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: value })).toBeInTheDocument()
  })

  it.each(['__proto__', 'constructor'])('gives no value to the widget of a missing property called %s', (name) => {
    render(<SchemaForm schema={schemaOf(name, { type: 'object' })} value={{}} onChange={() => {}} widgets={{ json: ({ value }) => <output>{typeof value}</output> }} />)
    expect(screen.getByText('undefined')).toBeInTheDocument()
  })

  it('keeps the text field when a widget given by name is undefined', () => {
    // TypeScript refuses it, code without types can pass it.
    const widgets = { date: undefined } as unknown as SchemaWidgets
    render(<SchemaForm schema={schemaOf('day', { type: 'string', title: 'Day', format: 'date' })} value={{ day: '2026-01-02' }} onChange={() => {}} widgets={widgets} />)
    expect(screen.getByRole('textbox', { name: /Day/ })).toHaveValue('2026-01-02')
  })

  it.each(['__proto__', 'constructor'])('does not take %s from the schema as the widget of a format', (format) => {
    render(<SchemaForm schema={schemaOf('name', { type: 'string', title: 'Name', format })} value={{ name: 'Ada' }} onChange={() => {}} />)
    expect(screen.getByRole('textbox', { name: /Name/ })).toHaveValue('Ada')
  })

  it('shows no error and no field for a property called __proto__ that has none', () => {
    render(<SchemaForm schema={schemaOf('__proto__', { type: 'string', title: 'Proto' })} value={Object.create(null)} onChange={() => {}} />)
    expect(screen.getByRole('textbox', { name: /Proto/ })).toBeInTheDocument()
  })
})
