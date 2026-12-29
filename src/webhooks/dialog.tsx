import * as React from 'react'
import { useForm } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { ApiError, type Versioned } from '../api/client.js'
import { useClient } from '../api/context.js'
import { useAppMutation } from '../api/mutation.js'
import { QueryBoundary } from '../api/query.js'
import { Button } from '../components/button.js'
import { Checkbox, SwitchRow } from '../components/choice.js'
import { Chip } from '../components/chip.js'
import { Dialog, DialogContent, DialogFooter } from '../components/dialog.js'
import { Notice } from '../components/feedback.js'
import { Field } from '../components/field.js'
import { Input, NumberInput } from '../components/input.js'
import { useWatchSend } from '../core/focus-after-send.js'
import { askAgain, leaveField } from '../core/refusal.js'
import { holdIncomplete } from '../core/incomplete.js'
import { cn } from '../core/cn.js'
import { useAlive } from '../core/form-record.js'
import { firstError, submitTo } from '../forms/index.js'
import { useFormErrorText } from '../forms/unshown.js'
import { eventTypesQuery, matchesPattern, type Webhook, type WebhookInput, type WebhookWithSecret } from './queries.js'

/** EventTypePicker chooses event names, or patterns such as user.*. */
export function EventTypePicker({ value, onChange, error }: { value: readonly string[]; onChange: (v: string[]) => void; error?: string }) {
  const types = useQuery(eventTypesQuery(useClient()))
  const [pattern, setPattern] = React.useState('')
  const id = React.useId()
  const names = (types.data ?? []).map((t) => t.name).filter((n) => n !== 'webhook.test')
  const patterns = value.filter((v) => !names.includes(v))
  const groups = [...new Set(names.map((n) => n.split('.')[0]!))]
  const draft = pattern.trim()
  const matched = draft ? names.filter((n) => matchesPattern(draft, n)) : []
  const covered = (n: string) => !value.includes(n) && patterns.some((p) => matchesPattern(p, n))
  const add = () => {
    if (!matched.length) return
    if (!value.includes(draft)) onChange([...value, draft])
    setPattern('')
  }
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-meta text-secondary">Events</legend>
      <div className="rounded-md border border-default px-3 py-2">
        <QueryBoundary query={types} title="The event types could not be loaded">
          {() => (
            <div className="grid max-h-64 grid-cols-1 gap-x-6 overflow-y-auto sm:grid-cols-2">
              {groups.map((g) => (
                <div key={g} className="py-1">
                  <p id={`${id}-${g}`} className="py-0.5 text-micro break-words text-muted capitalize">
                    {g}
                  </p>
                  <ul aria-labelledby={`${id}-${g}`}>
                    {names
                      .filter((n) => n.split('.')[0] === g)
                      .map((n) => (
                        <li key={n} className="flex items-center gap-2 py-0.5">
                          <Checkbox id={`${id}-t-${n}`} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined} checked={value.includes(n)} onCheckedChange={(on) => onChange(on === true ? [...value, n] : value.filter((x) => x !== n))} />
                          <label htmlFor={`${id}-t-${n}`} className={cn('truncate font-mono text-[12.5px]', covered(n) ? 'text-muted' : 'text-primary')}>
                            {n}
                            {covered(n) && <span className="font-sans text-micro"> (by pattern)</span>}
                          </label>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </QueryBoundary>
        <div className="mt-1.5 flex flex-col gap-1.5 border-t border-subtle pt-2">
          {patterns.length > 0 && (
            <ul aria-label="Patterns" className="flex flex-wrap gap-1.5">
              {patterns.map((c) => (
                <li key={c}>
                  <Chip removeLabel={`Remove ${c}`} onRemove={() => onChange(value.filter((x) => x !== c))}>
                    <span className="font-mono">{c}</span>
                  </Chip>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-1.5">
            <Input
              aria-label="Pattern"
              // Without a box to tick, this is where an error is put right.
              aria-invalid={error && !names.length ? true : undefined}
              aria-describedby={error && !names.length ? `${id}-err ${id}-hint` : `${id}-hint`}
              inputSize="sm"
              className="min-w-0 flex-1 font-mono"
              placeholder="Pattern, such as user.*"
              spellCheck={false}
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                add()
              }}
            />
            <Button size="sm" onClick={add} disabled={matched.length === 0}>
              <Plus aria-hidden="true" /> Add
            </Button>
          </div>
          <p id={`${id}-hint`} className="text-micro font-normal text-muted" aria-live="polite">
            {draft ? (matched.length ? `Matches ${matched.join(', ')}.` : 'Matches no event.') : '* matches any characters, ? one.'}
          </p>
        </div>
      </div>
      <p id={`${id}-err`} className={cn('mt-1.5 text-meta font-normal', error ? 'text-danger-fg' : 'text-muted')}>
        {error ?? (value.length === 0 ? 'None chosen: every event.' : `${value.length} chosen.`)}
      </p>
    </fieldset>
  )
}

const FIELDS = ['name', 'url', 'event_types', 'timeout_seconds', 'max_attempts'] as const
const between = (min: number, max: number) => ({ value: v }: { value: number | undefined }) => (v !== undefined && (v < min || v > max) ? `From ${min} to ${max}` : undefined)

export interface WebhookDialogProps {
  /** The webhook to change, with its version; without one a webhook is created. */
  webhook?: Versioned<Webhook>
  onClose: () => void
  /** Gets the signing secret of a new webhook, to be shown once. */
  onCreated: (webhook: WebhookWithSecret) => void
}

/** WebhookDialog creates or changes a webhook. It keeps the webhook it was opened for, with its version; another webhook starts it again. */
export function WebhookDialog(props: WebhookDialogProps) {
  return <OpenWebhookDialog key={props.webhook?.data.id ?? ''} {...props} />
}

function OpenWebhookDialog({ webhook: given, onClose, onCreated }: WebhookDialogProps) {
  const [webhook] = React.useState(given)
  const alive = useAlive()
  const watch = useWatchSend()
  const client = useClient()
  const w = webhook?.data
  const save = useAppMutation({
    mutationFn: (body: WebhookInput) => client.request<Webhook & { secret?: string }>(w ? `/webhooks/${encodeURIComponent(w.id)}` : '/webhooks', w ? { method: 'PUT', body, ifMatch: webhook.etag } : { method: 'POST', body }),
    invalidate: [['webhooks']],
    silentErrors: true,
    forget: true,
    success: (r) => `${r.name} was ${w ? 'saved' : 'created'}.`,
    // A secret is shown once, so it is passed on also from a dialog that is gone. Such a dialog closes nothing.
    onSuccess: (r) => {
      if (!w && r.secret) onCreated(r as WebhookWithSecret)
      else if (alive.current) onClose()
    },
  })
  const form = useForm({
    defaultValues: { name: w?.name ?? '', url: w?.url ?? '', event_types: w?.event_types ?? ([] as string[]), enabled: w?.enabled ?? true, timeout_seconds: w?.timeout_seconds as number | undefined, max_attempts: w?.max_attempts as number | undefined },
    canSubmitWhenInvalid: true,
    validators: { onSubmitAsync: ({ value }) => submitTo(() => save.mutateAsync({ ...value, name: value.name.trim(), url: value.url.trim() }), FIELDS) },
  })
  const conflict = save.error instanceof ApiError && save.error.status === 412
  const said = useFormErrorText(form)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={w ? `Change ${w.name}` : 'New webhook'} description="The address gets a signed POST for every matching event." size="lg">
        <form
          noValidate
          className="flex flex-col gap-(--space-form)"
          onSubmit={(e) => {
            e.preventDefault()
            if (holdIncomplete(e.currentTarget)) return
            const answer = watch(e.currentTarget)
            void askAgain(form).finally(() => answer(!form.state.isValid))
          }}
        >
          {conflict ? (
            <Notice tone="danger">Someone else changed this webhook after you opened it. Close the dialog and open it again to see their version.</Notice>
          ) : (
            said && <Notice tone="danger">{said}</Notice>
          )}
          <form.Field name="name" validators={{ onSubmit: ({ value }) => (value.trim() ? undefined : 'Enter a name') }}>
            {(f) => (
              <Field label="Name" required error={firstError(f.state.meta.errors)}>
                {(p) => <Input {...p} autoComplete="off" value={f.state.value} onBlur={() => leaveField(f)} onChange={(e) => f.handleChange(e.target.value)} />}
              </Field>
            )}
          </form.Field>
          <form.Field name="url" validators={{ onSubmit: ({ value }) => (/^https?:\/\/[^\s/@]+(\/\S*)?$/.test(value.trim()) ? undefined : 'An address without a password, such as https://example.com/hook') }}>
            {(f) => (
              <Field label="Address" required hint="Private addresses are refused unless their network is allowed." error={firstError(f.state.meta.errors)}>
                {(p) => <Input {...p} type="url" autoComplete="off" spellCheck={false} className="font-mono" placeholder="https://example.com/hook" value={f.state.value} onBlur={() => leaveField(f)} onChange={(e) => f.handleChange(e.target.value)} />}
              </Field>
            )}
          </form.Field>
          <form.Field name="event_types">{(f) => <EventTypePicker value={f.state.value} onChange={f.handleChange} error={firstError(f.state.meta.errors)} />}</form.Field>
          <div className="grid grid-cols-1 gap-(--space-form) sm:grid-cols-2">
            <form.Field name="timeout_seconds" validators={{ onSubmit: between(1, 60) }}>
              {(f) => (
                <Field label="Timeout" hint="10 by default." error={firstError(f.state.meta.errors)}>
                  {(p) => <NumberInput {...p} integer unit="s" placeholder="10" value={f.state.value} onValueChange={(v) => f.handleChange(v)} />}
                </Field>
              )}
            </form.Field>
            <form.Field name="max_attempts" validators={{ onSubmit: between(1, 20) }}>
              {(f) => (
                <Field label="Attempts" hint="Before giving up; 8 by default." error={firstError(f.state.meta.errors)}>
                  {(p) => <NumberInput {...p} integer placeholder="8" value={f.state.value} onValueChange={(v) => f.handleChange(v)} />}
                </Field>
              )}
            </form.Field>
          </div>
          <form.Field name="enabled">{(f) => <SwitchRow label="Enabled" checked={f.state.value} onCheckedChange={f.handleChange} />}</form.Field>
          <DialogFooter className="mt-2">
            <Button onClick={onClose}>Cancel</Button>
            <form.Subscribe selector={(s) => s.isSubmitting}>
              {(busy) => (
                <Button type="submit" variant="primary" loading={busy} disabled={conflict}>
                  {w ? 'Save' : 'Create webhook'}
                </Button>
              )}
            </form.Subscribe>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
