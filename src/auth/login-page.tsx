import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { errorMessage, ApiError } from '../api/client.js'
import { useAppMutation } from '../api/mutation.js'
import { Button } from '../components/button.js'
import { Field } from '../components/field.js'
import { ErrorState, Notice, Skeleton } from '../components/feedback.js'
import { Input, PasswordInput } from '../components/input.js'
import { useWatchSend } from '../core/focus-after-send.js'
import { NavLink, useNavigation } from '../navigation/adapter.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { safeNext, setupQuery, ssoErrorText, stepFor, type SetupInput } from './adapter.js'
import { useAuth } from './context.js'
import { PageSessionContext } from './page.js'
import { LoginForm, useLoginForm, type ExtraProvider, type LoginFormState } from './login-form.js'

export type AuthScreenPart = 'root' | 'background' | 'side' | 'main' | 'column' | 'header' | 'logo' | 'title' | 'description' | 'card' | 'footer'

export interface AuthScreenProps extends Customizable<AuthScreenPart> {
  title: React.ReactNode
  description?: React.ReactNode
  logo?: React.ReactNode
  /** Behind everything: an image, a gradient, a canvas. */
  background?: React.ReactNode
  /** Beside the form from the lg width on, such as a picture or what the product does. */
  left?: React.ReactNode
  right?: React.ReactNode
  /** Above and below the card. */
  before?: React.ReactNode
  after?: React.ReactNode
  footer?: React.ReactNode
  className?: string
  children?: React.ReactNode
}

/** AuthScreen is the frame of the pages outside the application: sign-in and setup. */
export function AuthScreen(given: AuthScreenProps) {
  const [custom, { title, description, logo, background, left, right, before, after, footer, children }] = splitParts(useComponentProps('AuthScreen', given))
  const part = useParts<AuthScreenPart, object>('AuthScreen', custom)
  const side = (content: React.ReactNode, name: string) => (content ? <React.Fragment key={name}>{part('side', 'aside', { 'data-side': name, className: 'relative hidden min-w-0 flex-1 lg:flex lg:flex-col' }, content)}</React.Fragment> : null)
  return part(
    'root',
    'div',
    { className: 'relative isolate flex min-h-dvh bg-canvas' },
    background ? part('background', 'div', { 'aria-hidden': true, className: 'absolute inset-0 -z-10 overflow-hidden' }, background) : null,
    side(left, 'left'),
    part(
      'main',
      'main',
      { id: 'main', className: 'flex min-w-0 flex-1 flex-col items-center px-4 pt-[max(14vh,48px)] pb-[max(2rem,env(safe-area-inset-bottom))]' },
      part(
        'column',
        'div',
        { className: 'flex w-full max-w-[360px] flex-col gap-6' },
        part(
          'header',
          'header',
          { className: 'flex items-center gap-3' },
          logo ? part('logo', 'span', { className: 'shrink-0' }, logo) : null,
          <div key="text" className="min-w-0">
            {part('title', 'h1', { className: 'text-title text-primary' }, title)}
            {description ? part('description', 'p', { className: 'mt-0.5 text-[13px] leading-5 text-muted' }, description) : null}
          </div>,
        ),
        before,
        part('card', 'div', { className: 'rounded-lg border border-card-line bg-card p-5' }, children),
        after,
        footer ? part('footer', 'footer', { className: 'text-center text-meta font-normal text-muted' }, footer) : null,
      ),
    ),
    side(right, 'right'),
  )
}

export interface LoginPageProps extends Partial<Omit<AuthScreenProps, 'children' | 'title'>> {
  /** Text or a function of the step. */
  title?: React.ReactNode | ((step: LoginFormState['step']) => React.ReactNode)
  /** Named in the default title. */
  appName?: string
  /** Where to go after signing in (default: ?next= of the address). */
  next?: string
  /** What a failed single sign-on brought back (default: ?sso_error= of the address). */
  ssoError?: string
  /** Where a failed single sign-on of somebody who is signed in is shown, since it was started there (default /settings/security). */
  securityPath?: string
  /** The page that makes the first administrator, opened while there is none (default /setup); false never opens it. */
  setupPath?: string | false
  /** Leaves this page (default: the navigation adapter). */
  onDone?: (next: string) => void
  extraProviders?: readonly ExtraProvider[]
  /** More named fields below the password; the adapter's signIn gets their values. */
  fields?: React.ReactNode
  /** Draws the form itself: gets the logic and the default form. */
  children?: (form: LoginFormState, own: React.ReactNode) => React.ReactNode
}

const param = (name: string) => (typeof window === 'undefined' ? undefined : (new URLSearchParams(window.location.search).get(name) ?? undefined))

/**
 * LoginPage signs in with a password, a second factor or single sign-on.
 * Everything around the logic can change: logo, background, content beside
 * the form, more fields and providers, and the form itself.
 */
export function LoginPage({ title, appName, next = param('next'), ssoError = param('sso_error'), securityPath = '/settings/security', setupPath = '/setup', onDone, extraProviders, fields, children, ...screen }: LoginPageProps) {
  const { adapter, me, status, error, retry } = useAuth()
  const { held } = React.useContext(PageSessionContext)
  const { navigate } = useNavigation()
  // Not while the page of an ended session is still held: that is nobody to go on as.
  const done = stepFor(me) === 'done' && !held
  const setup = useQuery({ ...setupQuery(adapter), enabled: status === 'signed-out' && !!adapter.setup && setupPath !== false })
  const form = useLoginForm({ next, error: ssoErrorText(ssoError) })
  const leave = React.useEffectEvent(() => {
    // A failed link comes back here signed in; its error belongs where the link was started.
    const to = ssoError ? `${securityPath}?sso_error=${encodeURIComponent(ssoError)}` : safeNext(next)
    if (onDone) onDone(to)
    else navigate(to, { replace: true })
  })
  React.useEffect(() => {
    if (done) leave()
  }, [done])
  const needsSetup = setup.data?.required === true
  React.useEffect(() => {
    if (needsSetup && setupPath) navigate(setupPath, { replace: true })
  }, [needsSetup, setupPath, navigate])

  const text = typeof title === 'function' ? title(form.step) : (title ?? (form.step === 'password' ? (appName ? `Sign in to ${appName}` : 'Sign in') : 'Two-factor authentication'))
  const own = <LoginForm form={form} fields={fields} extraProviders={extraProviders} />
  return (
    <AuthScreen {...screen} title={text}>
      {status === 'error' ? <ErrorState title="The server did not answer" error={error} onRetry={retry} /> : status === 'loading' || needsSetup ? <Skeleton className="h-48" /> : children ? children(form, own) : own}
    </AuthScreen>
  )
}

export interface BootstrapPageProps extends Partial<Omit<AuthScreenProps, 'children'>> {
  /** The one-time token (default: #token= of the address, which servers do not log). */
  token?: string
  minPassword?: number
  onDone?: () => void
}

const hashToken = () => (typeof window === 'undefined' ? '' : (new URLSearchParams(window.location.hash.slice(1)).get('token') ?? ''))

/** BootstrapPage makes the first administrator, with the one-time token from the server's log, and signs them in. */
export function BootstrapPage({ token = hashToken(), minPassword = 12, onDone, title = 'Set up the first administrator', description = 'The server has no accounts yet.', ...screen }: BootstrapPageProps) {
  const { adapter, store, loginPath } = useAuth()
  const { navigate } = useNavigation()
  const setup = useQuery({ ...setupQuery(adapter), enabled: !!adapter.setup })
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const watch = useWatchSend()
  const create = useAppMutation({
    mutationFn: async (v: SetupInput) => {
      await adapter.completeSetup!(v)
      return adapter.signIn({ username: v.username, password: v.password })
    },
    silentErrors: true,
    forget: true,
    invalidate: [['setup']],
    onSuccess: (me) => {
      store(me)
      if (onDone) onDone()
      else navigate('/', { replace: true })
    },
    onError: (e) => setErrors(e instanceof ApiError ? e.fieldErrors() : {}),
  })
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const text = (k: string) => String(f.get(k) ?? '')
    const v = { token: text('token').trim(), username: text('username').trim().toLowerCase(), display_name: text('display_name').trim(), password: text('password') }
    const bad: Record<string, string> = {}
    if (!v.token) bad.token = 'Enter the token from the log'
    if (!v.username) bad.username = 'Enter a username'
    if (v.password.length < minPassword) bad.password = `At least ${minPassword} characters`
    else if (v.password !== text('repeat')) bad.repeat = 'The passwords are not the same'
    setErrors(bad)
    const answer = watch(e.currentTarget)
    if (Object.keys(bad).length > 0) return answer(true)
    create.mutate(v, { onSuccess: () => answer(false), onError: () => answer(true) })
  }
  // What the server says of a field this form does not have goes above it.
  const rest = Object.entries(errors).filter(([k]) => !['token', 'username', 'display_name', 'password', 'repeat'].includes(k))
  const message = rest.length ? rest.map(([k, m]) => `${k}: ${m}`).join('; ') : create.error && Object.keys(errors).length === 0 ? errorMessage(create.error) : undefined
  return (
    <AuthScreen {...screen} title={title} description={setup.data?.required ? description : undefined}>
      {setup.isPending && adapter.setup ? (
        <Skeleton className="h-64" />
      ) : setup.isError ? (
        <ErrorState title="The server did not answer" error={setup.error} onRetry={() => void setup.refetch()} />
      ) : !setup.data?.required ? (
        <div className="flex flex-col gap-4">
          <p className="text-[13px] leading-5 text-secondary">This server is already set up.</p>
          <Button asChild variant="primary" block>
            <NavLink to={loginPath}>Sign in</NavLink>
          </Button>
        </div>
      ) : (
        <form noValidate onSubmit={submit} className="flex flex-col gap-(--space-form)">
          {message && <Notice tone="danger">{message}</Notice>}
          <Field label="Setup token" required hint="The server writes it to its log while it has no accounts." error={errors.token}>
            {(p) => <Input {...p} name="token" defaultValue={token} autoComplete="off" spellCheck={false} className="font-mono" />}
          </Field>
          <Field label="Username" required error={errors.username}>
            {(p) => <Input {...p} name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} />}
          </Field>
          <Field label="Name" error={errors.display_name}>
            {(p) => <Input {...p} name="display_name" autoComplete="name" />}
          </Field>
          <Field label="Password" required hint={`At least ${minPassword} characters.`} error={errors.password}>
            {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" />}
          </Field>
          <Field label="Repeat the password" required error={errors.repeat}>
            {(p) => <PasswordInput {...p} name="repeat" autoComplete="new-password" />}
          </Field>
          <Button type="submit" variant="primary" size="lg" block loading={create.isPending}>
            Create administrator
          </Button>
        </form>
      )}
    </AuthScreen>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    AuthScreen: ComponentTheme<AuthScreenProps, AuthScreenPart>
  }
}
