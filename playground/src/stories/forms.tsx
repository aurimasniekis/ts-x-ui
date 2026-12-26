import * as React from 'react'
import { Field } from '@aurimasniekis/ts-x-ui'
import * as F from '@aurimasniekis/ts-x-ui/forms'
import * as I from '@aurimasniekis/ts-x-ui/inputs'
import { Stack, story } from '../story'

export default [
  story({
    id: 'form',
    group: 'Forms',
    title: 'Forms on TanStack Form',
    from: 'forms',
    description: 'Bound fields, validation, server errors and unsaved changes.',
    render: function FormStory() {
      const form = F.useAppForm({
        defaultValues: { name: '', interval: 3600 as number | undefined, tags: ['nightly'], enabled: true },
        onSubmit: () => new Promise<void>((r) => setTimeout(r, 400)),
      })
      return (
        <Stack>
          <form.AppForm>
            <F.FormRoot>
              <F.FormSection title="Schedule" description="When the agent runs.">
                <form.AppField name="name" validators={{ onSubmit: ({ value }) => (value ? undefined : 'Enter a name.') }}>{(f) => <f.TextField label="Name" required />}</form.AppField>
                <form.AppField name="interval">{(f) => <f.DurationField label="Every" />}</form.AppField>
                <form.AppField name="tags">{(f) => <f.TagsField label="Tags" />}</form.AppField>
                <form.AppField name="enabled">{(f) => <f.SwitchField label="Enabled" />}</form.AppField>
              </F.FormSection>
              <F.FormActions>
                <F.ResetButton />
                <F.SubmitButton>Save</F.SubmitButton>
              </F.FormActions>
            </F.FormRoot>
          </form.AppForm>
        </Stack>
      )
    },
  }),
  story({
    id: 'schema-form',
    group: 'Forms',
    title: 'SchemaForm',
    from: 'forms',
    description: 'A form from a JSON Schema.',
    render: function Schema() {
      const [value, setValue] = React.useState<unknown>({ repository: 'ts-x-ui', depth: 3, mode: 'fast' })
      return (
        <Stack>
          <F.SchemaForm
            schema={{
              type: 'object',
              required: ['repository'],
              properties: {
                repository: { type: 'string', title: 'Repository', description: 'Name without the owner' },
                depth: { type: 'integer', title: 'Depth', minimum: 1, maximum: 10 },
                mode: { type: 'string', title: 'Mode', enum: ['fast', 'careful'] },
                dry_run: { type: 'boolean', title: 'Dry run' },
              },
            }}
            value={value}
            onChange={setValue}
          />
        </Stack>
      )
    },
  }),
  story({
    id: 'inputs-more',
    group: 'Inputs',
    title: 'Special inputs',
    from: 'inputs',
    description: 'Search, several values, time, cron, secrets and files.',
    render: function More() {
      const [region, setRegion] = React.useState<string | null>('eu')
      const [langs, setLangs] = React.useState(['go', 'ts'])
      const [cron, setCron] = React.useState('0 3 * * 1-5')
      const [duration, setDuration] = React.useState<number | undefined>(5400)
      const [secret, setSecret] = React.useState<I.SecretValue>(I.keepSecret)
      const languages = [
        { value: 'go', label: 'Go' },
        { value: 'ts', label: 'TypeScript' },
        { value: 'rs', label: 'Rust' },
      ]
      return (
        <Stack>
          <Field label="Region">{(f) => <I.Combobox {...f} value={region} onValueChange={setRegion} options={[{ value: 'eu', label: 'Europe' }, { value: 'us', label: 'United States' }]} />}</Field>
          <Field label="Languages">{(f) => <I.MultiSelect {...f} value={langs} onValueChange={setLangs} options={languages} />}</Field>
          <Field label="Repeat">{(f) => <I.CronInput {...f} value={cron} onValueChange={setCron} />}</Field>
          <Field label="Timeout">{(f) => <I.DurationInput {...f} value={duration} onValueChange={setDuration} />}</Field>
          <Field label="API key">{(f) => <I.SecretInput {...f} stored value={secret} onValueChange={setSecret} />}</Field>
          <I.FileDropzone title="Drop attachments here" onFiles={() => {}} />
        </Stack>
      )
    },
  }),
]
