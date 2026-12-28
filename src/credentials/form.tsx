import * as React from 'react'
import { hashKey } from '@tanstack/react-query'
import { ApiError, errorMessage, type Versioned } from '../api/client.js'
import { useAppMutation } from '../api/mutation.js'
import { Button } from '../components/button.js'
import { SwitchRow } from '../components/choice.js'
import { Dialog, DialogContent, DialogFooter } from '../components/dialog.js'
import { Notice } from '../components/feedback.js'
import { Field } from '../components/field.js'
import { Input, NativeSelect, NumberInput, Textarea } from '../components/input.js'
import { holdIncomplete } from '../core/incomplete.js'
import { useWatchSend } from '../core/focus-after-send.js'
import { useAlive, useFormRecord } from '../core/form-record.js'
import { hasSecret, keepSecret, SecretInput, secretFields, type SecretValue } from '../inputs/index.js'
import type { Credential, CredentialField, CredentialProvider, CredentialSource } from './types.js'

type Values = Record<string, unknown>
const isSecret = (f: CredentialField) => f.type === 'secret' || f.type === 'secret-text'

function initialValues(p: CredentialProvider, c?: Credential): Values {
  return Object.fromEntries(p.fields.map((f) => [f.name, isSecret(f) ? keepSecret : (c?.[f.name] ?? f.initial ?? (f.type === 'switch' ? false : f.type === 'number' ? undefined : f.type === 'select' ? (f.options?.[0]?.value ?? '') : ''))]))
}

/** credentialBody makes the request of a form. A secret that was not touched is left out, which keeps it. */
export function credentialBody(provider: CredentialProvider, name: string, values: Values): Record<string, unknown> {
  const body: Record<string, unknown> = { name: name.trim(), provider: provider.id }
  for (const f of provider.fields) {
    const v = values[f.name]
    if (isSecret(f)) Object.assign(body, secretFields(f.name, v as SecretValue))
    else body[f.name] = typeof v === 'string' ? v.trim() : v
  }
  return body
}

function problems(p: CredentialProvider, name: string, values: Values, c?: Credential): Record<string, string> {
  const out: Record<string, string> = {}
  if (!name.trim()) out.name = 'Enter a name'
  for (const f of p.fields) {
    const v = values[f.name]
    if (isSecret(f)) {
      const s = v as SecretValue
      const kept = s.action === 'keep' || (s.action === 'replace' && s.value === '')
      if (f.required && (s.action === 'clear' || (kept && !hasSecret(c, f.name)))) out[f.name] = 'This is required'
      else if (s.action === 'replace' && s.value) {
        const bad = f.validate?.(s.value)
        if (bad) out[f.name] = bad
      }
    } else if (v === undefined || v === '') {
      if (f.required) out[f.name] = 'This is required'
    } else {
      const bad = f.validate?.(v as string | number | boolean)
      if (bad) out[f.name] = bad
    }
  }
  return out
}

/** CredentialFieldControl draws one field of a provider. */
export function CredentialFieldControl({ field: f, value, onChange, error, stored }: { field: CredentialField; value: unknown; onChange: (v: unknown) => void; error?: string; stored: boolean }) {
  if (f.type === 'switch') return <SwitchRow label={f.label} description={f.hint} checked={value === true} onCheckedChange={onChange} />
  const text = { autoComplete: 'off', placeholder: f.placeholder, value: typeof value === 'string' ? value : '' }
  const secret = isSecret(f) ? (value as SecretValue) : keepSecret
  return (
    <Field label={f.label} required={f.required} hint={f.hint} error={error}>
      {(p) => {
        if (f.type === 'secret-text' && (!stored || secret.action === 'replace'))
          return <Textarea {...p} {...text} mono spellCheck={false} value={secret.action === 'replace' ? secret.value : ''} onChange={(e) => onChange(e.target.value === '' ? keepSecret : { action: 'replace', value: e.target.value })} />
        switch (f.type) {
          case 'secret-text':
          case 'secret':
            return <SecretInput {...p} placeholder={f.placeholder} stored={stored} clearable={!f.required} value={secret} onValueChange={onChange} />
          case 'number':
            return <NumberInput {...p} placeholder={f.placeholder} value={typeof value === 'number' ? value : undefined} onValueChange={onChange} />
          case 'textarea':
            return <Textarea {...p} {...text} onChange={(e) => onChange(e.target.value)} />
          case 'select':
            return (
              <NativeSelect {...p} value={text.value} onChange={(e) => onChange(e.target.value)}>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
            )
          default:
            return <Input {...p} {...text} type={f.type === 'url' ? 'url' : 'text'} spellCheck={false} onChange={(e) => onChange(e.target.value)} />
        }
      }}
    </Field>
  )
}

export interface CredentialFormProps {
  source: CredentialSource
  provider: CredentialProvider
  /** The credential to change, with its version; without one a credential is created. */
  credential?: Versioned<Credential>
  onSaved: () => void
  onCancel: () => void
}

/**
 * CredentialForm creates or changes a credential, with the fields its provider
 * needs. It keeps the credential it was opened for, with its version; another
 * source, credential or provider starts it again.
 */
export function CredentialForm(props: CredentialFormProps) {
  const [key, saved] = useFormRecord(JSON.stringify([hashKey(props.source.key), props.provider.id, props.credential?.data.id]), props.credential?.etag)
  return <OpenCredentialForm key={key} {...props} onVersionSaved={saved} />
}

function OpenCredentialForm({ source, provider, credential: given, onSaved, onCancel, onVersionSaved }: CredentialFormProps & { onVersionSaved: (version: string | undefined) => void }) {
  const [credential] = React.useState(given)
  const alive = useAlive()
  const watch = useWatchSend()
  const c = credential?.data
  const [name, setName] = React.useState(c?.name ?? '')
  const [values, setValues] = React.useState(() => initialValues(provider, c))
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  // After a save of its own, the form takes a newer version only while it holds what was sent.
  const typed = JSON.stringify([name, values])
  const [sent, setSent] = React.useState<string>()
  const [stored, setStored] = React.useState(false)
  React.useEffect(() => {
    if (stored) onVersionSaved(typed === sent ? credential?.etag : undefined)
  }, [stored, typed, sent, credential, onVersionSaved])
  const save = useAppMutation({
    mutationFn: (body: Record<string, unknown>) => (credential ? source.update(credential.data.id, body, credential.etag) : source.create(body)),
    invalidate: [source.key],
    silentErrors: true,
    forget: true,
    success: (_, b) => `${String(b.name)} was saved.`,
    onSuccess: () => {
      // A form that is gone closes nothing: another may be open by now.
      if (!alive.current) return
      setStored(true)
      onSaved()
    },
    onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors() : {}),
  })
  const known = ['name', ...provider.fields.map((f) => f.name)]
  const rest = Object.entries(errors).filter(([k]) => !known.includes(k))
  const conflict = save.error instanceof ApiError && save.error.status === 412
  const message = conflict ? 'Someone else changed this credential after you opened it. Close the dialog and open it again to see their version.' : rest.length ? rest.map(([k, m]) => `${k}: ${m}`).join('; ') : save.error && Object.keys(errors).length === 0 ? errorMessage(save.error) : undefined
  const forget = (key: string) => setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== key)))
  return (
    <form
      noValidate
      autoComplete="off"
      className="flex flex-col gap-(--space-form)"
      onSubmit={(e) => {
        e.preventDefault()
        const bad = problems(provider, name, values, c)
        setErrors(bad)
        if (holdIncomplete(e.currentTarget)) return
        const answer = watch(e.currentTarget)
        if (Object.keys(bad).length > 0) return answer(true)
        setSent(typed)
        setStored(false)
        onVersionSaved(undefined)
        save.mutate(credentialBody(provider, name, values), { onSuccess: () => answer(false), onError: () => answer(true) })
      }}
    >
      {message && <Notice tone="danger">{message}</Notice>}
      <Field label="Name" required error={errors.name}>
        {(p) => (
          <Input
            {...p}
            autoComplete="off"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              forget('name')
            }}
          />
        )}
      </Field>
      {provider.fields.map((f) => (
        <CredentialFieldControl
          key={f.name}
          field={f}
          value={values[f.name]}
          error={errors[f.name]}
          stored={hasSecret(c, f.name)}
          onChange={(v) => {
            setValues((x) => ({ ...x, [f.name]: v }))
            forget(f.name)
          }}
        />
      ))}
      {provider.help && <div className="text-meta font-normal text-muted">{provider.help}</div>}
      <DialogFooter className="mt-2">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" loading={save.isPending} disabled={conflict}>
          {credential ? 'Save' : 'Add credential'}
        </Button>
      </DialogFooter>
    </form>
  )
}

type DialogProps = { source: CredentialSource; providers: readonly CredentialProvider[]; credential?: Versioned<Credential>; onClose: () => void }

/** CredentialDialog holds the CredentialForm. For a new credential it first asks for the provider when there are several. */
export function CredentialDialog(props: DialogProps) {
  return <OpenCredentialDialog key={JSON.stringify([hashKey(props.source.key), props.credential?.data.id])} {...props} />
}

function OpenCredentialDialog({ source, providers, credential: given, onClose }: DialogProps) {
  const [credential] = React.useState(given)
  const [id, setID] = React.useState(credential?.data.provider ?? providers[0]?.id)
  const provider = providers.find((p) => p.id === id)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={credential ? `Change ${credential.data.name}` : 'New credential'} description={provider?.description} size="lg">
        <div className="flex flex-col gap-(--space-form)">
          {!credential && providers.length > 1 && (
            <Field label="Provider">
              {(p) => (
                <NativeSelect {...p} value={id} onChange={(e) => setID(e.target.value)}>
                  {providers.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
          )}
          {provider ? <CredentialForm key={provider.id} {...{ source, provider, credential }} onSaved={onClose} onCancel={onClose} /> : <Notice tone="warning">This application does not know the provider {id}.</Notice>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
