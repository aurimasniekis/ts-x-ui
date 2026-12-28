import * as React from 'react'
import { ArrowLeft, KeyRound } from 'lucide-react'
import { ApiError, errorMessage } from '../api/client.js'
import { Button } from '../components/button.js'
import { Field } from '../components/field.js'
import { renderIcon, Notice, type IconLike } from '../components/feedback.js'
import { Input, PasswordInput } from '../components/input.js'
import { useWatchSend } from '../core/focus-after-send.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { safeNext, stepFor, type Me } from './adapter.js'
import { useAuth } from './context.js'
import { PageSessionContext } from './page.js'

export type LoginStep = 'password' | 'code' | 'recovery'

export interface UseLoginFormOptions {
  /** Where single sign-on comes back to. */
  next?: string
  /** Called when the session is complete. */
  onDone?: (me: Me) => void
  /** An error to start with, such as of a failed single sign-on. */
  error?: string
  /** Starts with the password, whatever the session says. */
  fresh?: boolean
}

export interface LoginFormState {
  step: LoginStep
  /** Goes to another step and forgets the errors. */
  show: (step: LoginStep) => void
  error: string | undefined
  /** Problems by field name. */
  fields: Record<string, string>
  busy: boolean
  /** Sends the values of the current step. Empty required ones are refused here. */
  send: (values: Record<string, string>) => Promise<void>
  /** For <form>: reads the named fields as they are, since password managers do not always fire change events. */
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void
  /** Ends the half-finished session and asks for the password again. */
  startOver: () => Promise<void>
  /** Single sign-on, with the address that starts it. */
  providers: { id: string; label: string; href: string }[]
}

/** useLoginForm is signing in without any look: steps, errors, second factor and single sign-on. */
export function useLoginForm({ next, onDone, error: initialError, fresh }: UseLoginFormOptions = {}): LoginFormState {
  const { adapter, me, store, retry } = useAuth()
  // Over a held page `me` is still the user before, and only the second factor may be owed.
  const owed = React.useContext(PageSessionContext).half
  const half = !fresh && (owed || stepFor(me) === 'code')
  const [chosen, setStep] = React.useState<LoginStep>()
  const step = chosen ?? (half ? 'code' : 'password')
  const [error, setError] = React.useState(initialError)
  const [fields, setFields] = React.useState<Record<string, string>>({})
  const [busy, setBusy] = React.useState(false)
  const running = React.useRef(false)
  // Whether the server refused the last send.
  const refused = React.useRef(false)
  const watch = useWatchSend()
  // The password can be given elsewhere, such as in another tab, also after "Start over". The
  // form then goes on to the code, and what it said about the password is over.
  const [was, setWas] = React.useState(half)
  if (half !== was) {
    setWas(half)
    if (half && (chosen ?? 'password') === 'password') {
      setStep(undefined)
      setError((e) => (e === initialError ? e : undefined))
      setFields({})
    }
  }
  const show = (s: LoginStep) => {
    setError(undefined)
    setFields({})
    setStep(s)
  }

  const send = async (values: Record<string, string>) => {
    if (running.current) return
    refused.current = false
    const required = step === 'password' ? ['username', 'password'] : [step === 'code' ? 'code' : 'recovery_code']
    const missing = Object.fromEntries(required.filter((k) => !values[k]?.trim()).map((k) => [k, 'This is required']))
    setFields(missing)
    setError(undefined)
    if (Object.keys(missing).length) return
    running.current = true
    setBusy(true)
    try {
      const now = await (step === 'password' ? adapter.signIn(values) : adapter.secondFactor(step === 'code' ? { code: values.code!.replace(/\s/g, '') } : { recovery_code: values.recovery_code!.trim() }))
      store(now)
      if (stepFor(now) === 'done') onDone?.(now)
      else show('code')
    } catch (err) {
      refused.current = true
      setError(errorMessage(err))
      if (err instanceof ApiError) setFields(err.fieldErrors())
      // The half-finished session expired: start again.
      if (step !== 'password' && adapter.isExpired(err)) setStep('password')
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return {
    step,
    show,
    error,
    fields,
    busy,
    send,
    onSubmit: (e) => {
      e.preventDefault()
      e.stopPropagation()
      const values: Record<string, string> = {}
      new FormData(e.currentTarget).forEach((v, k) => typeof v === 'string' && (values[k] = v))
      // A send that is still going is not asked again, and stays the one watched.
      if (running.current) return
      const answer = watch(e.currentTarget)
      // The busy button has lost the focus, and on the page body nobody can go on: whatever the reason,
      // it goes to the password or code. The field is not tied to the message, an alert that was just read.
      void send(values).finally(() => answer(true, refused.current ? '[name=password], [name=code], [name=recovery_code]' : undefined))
    },
    startOver: async () => {
      await adapter.signOut().catch(() => {}) // the half session expires on its own
      show('password')
      retry()
    },
    providers: (me?.providers ?? []).map((p) => ({ ...p, href: adapter.ssoHref(p.id, { next: safeNext(next) }) })),
  }
}

/** A way to sign in that the server does not list. */
export interface ExtraProvider {
  id: string
  label: string
  icon?: IconLike
  href?: string
  onSelect?: () => void
}

/** ProviderButtons are the buttons of single sign-on. */
export function ProviderButtons({ providers, extra = [], className }: { providers: readonly { id: string; label: string; href: string }[]; extra?: readonly ExtraProvider[]; className?: string }) {
  if (!providers.length && !extra.length) return null
  const content = (p: ExtraProvider) => (
    <>
      {renderIcon(p.icon ?? KeyRound, {})} Continue with {p.label}
    </>
  )
  return (
    <div className={className ?? 'flex flex-col gap-2'}>
      {[...providers, ...extra].map((p: ExtraProvider) =>
        p.href ? (
          <Button key={p.id} asChild size="lg" block>
            <a href={p.href}>{content(p)}</a>
          </Button>
        ) : (
          <Button key={p.id} size="lg" block onClick={p.onSelect}>
            {content(p)}
          </Button>
        ),
      )}
    </div>
  )
}

interface StepProps {
  form: LoginFormState
  /** More named fields; the adapter's signIn gets their values. */
  children?: React.ReactNode
  submitLabel?: string
}

function StepForm({ form, submitLabel = 'Continue', children }: StepProps) {
  return (
    <form key={form.step} onSubmit={form.onSubmit} className="flex flex-col gap-(--space-form)" noValidate>
      {children}
      <Button type="submit" variant="primary" size="lg" block loading={form.busy}>
        {submitLabel}
      </Button>
    </form>
  )
}

/** PasswordStep asks for username and password. */
export function PasswordStep({ form, children, submitLabel = 'Sign in' }: StepProps) {
  return (
    <StepForm form={form} submitLabel={submitLabel}>
      <Field label="Username" error={form.fields.username}>
        { }
        {(p) => <Input {...p} name="username" inputSize="lg" autoFocus autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />}
      </Field>
      <Field label="Password" error={form.fields.password}>
        {(p) => <PasswordInput {...p} name="password" inputSize="lg" autoComplete="current-password" />}
      </Field>
      {children}
    </StepForm>
  )
}

/** TwoFactorForm asks for the code of the authenticator app. */
export function TwoFactorForm({ form, children, submitLabel }: StepProps) {
  return (
    <StepForm form={form} submitLabel={submitLabel}>
      <Field label="Authentication code" hint="The 6 digits your authenticator app shows." error={form.fields.code}>
        { }
        {(p) => <Input {...p} name="code" inputSize="lg" autoFocus inputMode="numeric" autoComplete="one-time-code" placeholder="123 456" className="font-mono tracking-[0.2em]" />}
      </Field>
      {children}
    </StepForm>
  )
}

/** RecoveryCodeForm asks for one of the recovery codes. */
export function RecoveryCodeForm({ form, children, submitLabel }: StepProps) {
  return (
    <StepForm form={form} submitLabel={submitLabel}>
      <Field label="Recovery code" hint="One of the codes you saved. It works once." error={form.fields.recovery_code}>
        { }
        {(p) => <Input {...p} name="recovery_code" inputSize="lg" autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} className="font-mono" />}
      </Field>
      {children}
    </StepForm>
  )
}

export type LoginFormPart = 'root' | 'error' | 'actions' | 'providers'

export interface LoginFormProps extends Customizable<LoginFormPart, { step: LoginStep }> {
  form: LoginFormState
  /** More named fields below the password. */
  fields?: React.ReactNode
  /** More ways to sign in. */
  extraProviders?: readonly ExtraProvider[]
  className?: string
}

/** LoginForm draws what useLoginForm knows: the current step, its errors and single sign-on. */
export function LoginForm(given: LoginFormProps) {
  // It draws every step, so only it says that the code can be asked for.
  const { steps } = React.useContext(PageSessionContext)
  React.useEffect(() => steps(), [steps])
  const [custom, { form, fields, extraProviders = [] }] = splitParts(useComponentProps('LoginForm', given))
  const part = useParts<LoginFormPart, { step: LoginStep }>('LoginForm', custom, { step: form.step })
  const Step = { password: PasswordStep, code: TwoFactorForm, recovery: RecoveryCodeForm }[form.step]
  return part(
    'root',
    'div',
    { className: 'flex flex-col gap-4' },
    form.error ? part('error', Notice, { tone: 'danger' }, form.error) : null,
    <Step key={form.step} form={form}>
      {form.step === 'password' && fields}
    </Step>,
    form.step !== 'password'
      ? part(
          'actions',
          'div',
          { className: 'flex flex-wrap items-center justify-between' },
          <Button key="back" variant="ghost" size="sm" onClick={() => void form.startOver()} className="-ml-2.5 pointer-coarse:h-11">
            <ArrowLeft aria-hidden="true" /> Start over
          </Button>,
          <Button key="other" variant="ghost" size="sm" onClick={() => form.show(form.step === 'code' ? 'recovery' : 'code')} className="-mr-2.5 ml-auto h-auto min-h-(--control-sm) shrink py-0.5 text-right whitespace-normal pointer-coarse:h-auto pointer-coarse:min-h-11">
            {form.step === 'code' ? 'Use a recovery code' : 'Use your app'}
          </Button>,
        )
      : null,
    form.step === 'password' && form.providers.length + extraProviders.length > 0 ? part('providers', 'div', { className: 'border-t border-subtle pt-4' }, <ProviderButtons key="p" providers={form.providers} extra={extraProviders} />) : null,
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    LoginForm: ComponentTheme<LoginFormProps, LoginFormPart>
  }
}
