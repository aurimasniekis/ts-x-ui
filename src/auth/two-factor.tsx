import * as React from 'react'
import { Download } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { errorMessage } from '../api/client.js'
import { useAppMutation } from '../api/mutation.js'
import { Badge } from '../components/badge.js'
import { Button } from '../components/button.js'
import { Checkbox } from '../components/choice.js'
import { CopyButton } from '../components/code-block.js'
import { ConfirmDialog, Dialog, DialogContent } from '../components/dialog.js'
import { Field } from '../components/field.js'
import { Input } from '../components/input.js'
import { useWatchSend } from '../core/focus-after-send.js'
import { SettingsSection, type SettingsSectionProps } from '../settings/page.js'
import type { Enrollment } from './adapter.js'
import { useAuth } from './context.js'

export interface RecoveryCodesProps {
  codes: readonly string[]
  onDone: () => void
  /** Name of the downloaded file (default recovery-codes.txt). */
  filename?: string
}

/** RecoveryCodes shows new recovery codes once, with ways to keep them. */
export function RecoveryCodes({ codes, onDone, filename = 'recovery-codes.txt' }: RecoveryCodesProps) {
  const [saved, setSaved] = React.useState(false)
  const id = React.useId()
  const download = () => {
    const href = URL.createObjectURL(new Blob([`Recovery codes for ${location.host}\n\n${codes.join('\n')}\n`], { type: 'text/plain' }))
    Object.assign(document.createElement('a'), { href, download: filename }).click()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] leading-5 text-secondary">
        These codes are shown <strong className="font-semibold text-primary">only once</strong>. Each one signs you in once when you do not have your authenticator app.
      </p>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg border border-subtle bg-canvas p-4 font-mono text-[13px] text-primary" aria-label="Recovery codes">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={codes.join('\n')} label="Copy" done="Recovery codes copied" />
        <Button size="sm" onClick={download}>
          <Download aria-hidden="true" /> Download
        </Button>
      </div>
      <div className="flex items-center gap-2.5 text-[13px] text-secondary">
        <Checkbox id={id} checked={saved} onCheckedChange={(v) => setSaved(v === true)} />
        <label htmlFor={id}>I have saved these codes</label>
      </div>
      <Button variant="primary" disabled={!saved} onClick={onDone} className="self-start max-sm:w-full">
        Done
      </Button>
    </div>
  )
}

/** TOTPEnrollment adds the account to an authenticator app and confirms it with a first code. */
export function TOTPEnrollment({ enrollment, onEnabled, onCancel }: { enrollment: Enrollment; onEnabled: (recoveryCodes: string[]) => void; onCancel: () => void }) {
  const { adapter, store } = useAuth()
  const [code, setCode] = React.useState('')
  const watch = useWatchSend()
  const digits = code.replace(/\s/g, '')
  const confirm = useAppMutation({
    mutationFn: () => adapter.confirmEnrollment(digits),
    silentErrors: true,
    forget: true,
    onSuccess: (r) => {
      if (r.me) store(r.me)
      onEnabled(r.recovery_codes ?? [])
    },
  })
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!/^\d{6}$/.test(digits)) return
        const answer = watch(e.currentTarget)
        confirm.mutate(undefined, { onSuccess: () => answer(false), onError: () => answer(true) })
      }}
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col gap-5 sm:flex-row">
        {/* Always dark on white: scanners need it, in every theme. */}
        <QRCodeSVG value={enrollment.otpauth_uri} size={168} marginSize={2} bgColor="#ffffff" fgColor="#000000" title="QR code for your authenticator app" className="shrink-0 self-start rounded-lg" />
        <div className="flex min-w-0 flex-col gap-3 text-[13px] leading-5 text-secondary">
          <p>Scan the code with an authenticator app, or enter this key by hand:</p>
          <code className="rounded-md border border-default bg-canvas px-3 py-2 font-mono text-[13px] tracking-wide break-words text-primary" aria-label="Setup key">
            {enrollment.secret.replace(/(.{4})(?=.)/g, '$1 ')}
          </code>
          <div className="flex flex-wrap items-center gap-3">
            <CopyButton text={enrollment.secret} label="Copy key" done="Setup key copied" />
            <a href={enrollment.otpauth_uri} className="text-accent-fg underline-offset-4 hover:underline">
              Open in an app on this device
            </a>
          </div>
        </div>
      </div>
      <Field label="Code from the app" error={confirm.error ? errorMessage(confirm.error) : undefined} className="max-w-60">
        {(p) => <Input {...p} inputMode="numeric" autoComplete="one-time-code" placeholder="123 456" className="font-mono tracking-widest" value={code} onChange={(e) => setCode(e.target.value)} />}
      </Field>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" loading={confirm.isPending} disabled={!/^\d{6}$/.test(digits)}>
          Turn on
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}

/** TwoFactorSettings turns the second factor on and off and makes new recovery codes. */
export function TwoFactorSettings(props: Partial<SettingsSectionProps>) {
  const { adapter, me } = useAuth()
  const [enrollment, setEnrollment] = React.useState<Enrollment>()
  const [codes, setCodes] = React.useState<string[]>()
  const [ask, setAsk] = React.useState<'off' | 'codes'>()
  const enroll = useAppMutation({ mutationFn: () => adapter.enroll(), forget: true, onSuccess: setEnrollment })
  const disable = useAppMutation({ mutationFn: () => adapter.disableTwoFactor(), invalidate: [['session'], ['sessions']], success: 'Two-factor authentication is off.' })
  const renew = useAppMutation({ mutationFn: () => adapter.newRecoveryCodes(), forget: true, onSuccess: (r) => setCodes(r.recovery_codes ?? []) })
  const on = me?.two_factor_enabled === true
  return (
    <SettingsSection title="Two-factor authentication" description="A code from an authenticator app, besides your password." {...props}>
      {enrollment && !codes ? (
        <TOTPEnrollment
          enrollment={enrollment}
          onCancel={() => setEnrollment(undefined)}
          onEnabled={(c) => {
            setCodes(c)
            setEnrollment(undefined)
          }}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-1 items-center gap-2 text-[13px] text-secondary">
            <Badge tone={on ? 'success' : 'neutral'}>{on ? 'On' : 'Off'}</Badge>
            {on ? 'Signing in needs a code.' : 'Your password alone signs you in.'}
          </div>
          {on ? (
            <>
              <Button onClick={() => setAsk('codes')}>New recovery codes</Button>
              <Button variant="danger" onClick={() => setAsk('off')}>
                Turn off
              </Button>
            </>
          ) : (
            <Button variant="primary" loading={enroll.isPending} onClick={() => enroll.mutate()}>
              Set up
            </Button>
          )}
        </div>
      )}
      <ConfirmDialog
        open={ask === 'off'}
        onOpenChange={(o) => !o && setAsk(undefined)}
        tone="danger"
        title="Turn off two-factor authentication?"
        description="Your password alone will then sign you in, and your recovery codes stop working."
        confirmLabel="Turn off"
        onConfirm={() => disable.mutateAsync()}
      />
      <ConfirmDialog open={ask === 'codes'} onOpenChange={(o) => !o && setAsk(undefined)} title="Make new recovery codes?" description="The codes you have stop working at once." confirmLabel="Make new codes" onConfirm={() => renew.mutateAsync()} />
      <Dialog open={!!codes}>
        <DialogContent title="Save your recovery codes" dismissible={false}>
          {codes && <RecoveryCodes codes={codes} onDone={() => setCodes(undefined)} />}
        </DialogContent>
      </Dialog>
    </SettingsSection>
  )
}
