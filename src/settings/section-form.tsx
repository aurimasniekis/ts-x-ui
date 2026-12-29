import * as React from 'react'
import { hashKey, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { ApiError, errorMessage, type Versioned } from '../api/client.js'
import { useAppMutation } from '../api/mutation.js'
import { claimLapse } from '../api/session-lapse.js'
import { Button } from '../components/button.js'
import { ConfirmDialog } from '../components/dialog.js'
import { ErrorState, Notice, Skeleton } from '../components/feedback.js'
import { useWatchSend } from '../core/focus-after-send.js'
import { holdIncomplete, restoreIncomplete } from '../core/incomplete.js'
import { keepSecret, secretFields, type SecretValue } from '../inputs/index.js'
import { useNavigation } from '../navigation/adapter.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import type { SettingsResource } from './use-settings.js'
import { ShowsContext } from './shows.js'

/** The values of a form by field name. Secrets are SecretValue. */
export type Draft = Record<string, unknown>
export type FormErrors = Record<string, string>

/** Blocker is a navigation that waits for an answer. */
export interface Blocker {
  blocked: boolean
  proceed: () => void
  reset: () => void
}
/** UseBlocker is a hook that holds navigation back while `dirty`. With TanStack Router it wraps useBlocker with `withResolver`. */
export type UseBlocker = (dirty: boolean) => Blocker | undefined

/** Without a router the browser itself asks before the page is left. */
export const useUnloadBlocker: UseBlocker = (dirty) => {
  React.useEffect(() => {
    if (!dirty) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [dirty])
  return undefined
}

/** SectionState is the form around a field. */
export interface SectionState {
  draft: Draft
  set: (name: string, value: unknown) => void
  errors: FormErrors
  dirty: boolean
  saving: boolean
  /** Nothing can be changed here. */
  readOnly: boolean
  /** Why a single field cannot be changed, such as "Set by STARTER_URL"; undefined when it can. */
  managedBy: (name: string) => string | undefined
  /** The value as the server has it. */
  stored: Record<string, unknown>
}

const Context = React.createContext<SectionState | undefined>(undefined)

/**
 * The problems that nothing in the form shows, as text for above it. A field of
 * the library says which it shows; a field of an application that reads them
 * itself is known by its message being in the form.
 */
function useUnshown(form: React.RefObject<HTMLFormElement | null>, errors: FormErrors) {
  const names = React.useRef(new Map<string, number>())
  const shows = React.useCallback((name: string) => {
    names.current.set(name, (names.current.get(name) ?? 0) + 1)
    return () => void names.current.set(name, names.current.get(name)! - 1)
  }, [])
  const [text, setText] = React.useState<string>()
  React.useLayoutEffect(() => {
    const look = () => {
      // Not the notice that says them.
      const page = Array.from(form.current?.children ?? [], (c) => (c.hasAttribute('data-tsxui-unshown') ? '' : c.textContent)).join('\n')
      const entries = Object.entries(errors)
      // How often each message stands in the form without a field of the library to account for it.
      const spare = new Map<string, number>()
      for (const [, message] of entries) spare.set(message, page.split(message).length - 1)
      for (const [name, message] of entries) if (names.current.get(name)) spare.set(message, spare.get(message)! - 1)
      const others = entries.filter(([name]) => !names.current.get(name))
      // Where it cannot be told which of two is shown, both are said: rather twice than not at all.
      const lost = others.filter(([, message]) => spare.get(message)! < others.filter((o) => o[1] === message).length)
      setText(lost.map(([name, message]) => `${name}: ${message}`).join('; ') || undefined)
    }
    look()
    if (!form.current || Object.keys(errors).length === 0) return
    // A field may come or go without this form being drawn again.
    const watcher = new MutationObserver(look)
    watcher.observe(form.current, { childList: true, subtree: true, characterData: true })
    return () => watcher.disconnect()
  })
  return [text, shows] as const
}

/** useSectionForm is the SectionForm around a component, for fields of your own. */
export function useSectionForm(): SectionState {
  const s = React.useContext(Context)
  if (!s) throw new Error('ts-x-ui: settings fields belong in a <SectionForm>')
  return s
}

export type SectionFormPart = 'root' | 'bar' | 'barText' | 'barActions'

export interface SectionFormProps<T extends object, D extends Draft> extends Customizable<SectionFormPart, { dirty: boolean }> {
  settings: SettingsResource<T>
  /** What is changed, for messages, such as "The Pulse settings". */
  noun: string
  /** Names of the secrets: `credentials` stands for credentials, has_credentials and clear_credentials. */
  secrets?: readonly string[]
  /** The values the form edits (default: the stored object). */
  toDraft?: (value: T) => D
  /** The object to store (default: the stored one with the draft over it). */
  fromDraft?: (draft: D, stored: T) => T
  /** Problems by field name; none lets the form be saved. */
  validate?: (draft: D, stored: T) => FormErrors | undefined
  /** Fields the server names, such as defaults.memory_mb, and the form field that shows their problems. */
  fields?: Record<string, string>
  /** Fields that are set elsewhere, with the reason: they are shown, but cannot be changed. */
  managed?: Record<string, string>
  /** More query keys to fetch again after a save. */
  invalidate?: QueryKey[]
  onSaved?: (value: T) => void
  readOnly?: boolean
  /** Shown above a form that is read-only; null leaves it out. */
  readOnlyNotice?: React.ReactNode
  /** Holds navigation back while there are changes. Default: the navigation adapter's useBlocker, or the browser's own question. Must stay the same hook. */
  useBlocker?: UseBlocker
  saveLabel?: string
  discardLabel?: string
  className?: string
  children: React.ReactNode | ((draft: D, form: SectionState) => React.ReactNode)
}

/**
 * SectionForm edits one settings section. Changes stay in the page until
 * saved; a save names the version it was based on, so two people cannot
 * overwrite each other unnoticed. Problems the server finds appear next to
 * their fields.
 */
export function SectionForm<T extends object, D extends Draft = Draft>(props: SectionFormProps<T, D>) {
  const { query } = props.settings
  // Placeholder data stands in for what is still loading: nothing to edit.
  const placeholder = 'isPlaceholderData' in query && query.isPlaceholderData === true
  // Another resource starts a new form.
  if (query.data && !placeholder) return <Editor key={hashKey(props.settings.queryKey)} {...props} current={query.data} />
  if (query.isError) return <ErrorState title={`${props.noun} could not be loaded`} error={query.error} onRetry={() => void query.refetch()} />
  return <Skeleton className="h-48 rounded-lg" />
}

/** fieldFor finds the form field for a field the server names: without list positions, then its parents. */
export function fieldFor(name: string, draft: Draft, fields: Record<string, string>): string | undefined {
  let k = name.replace(/\[\d+\]/g, '')
  for (;;) {
    if (fields[k]) return fields[k]
    if (k in draft) return k
    const dot = k.lastIndexOf('.')
    if (dot < 0) return undefined
    k = k.slice(0, dot)
  }
}

const namesOf = (name: string) => [name, `has_${name}`, `clear_${name}`]

function Editor<T extends object, D extends Draft>(given: SectionFormProps<T, D> & { current: Versioned<T> }) {
  const [
    custom,
    { settings, noun, secrets = [], toDraft, fromDraft, validate, fields = {}, managed = {}, invalidate = [], onSaved, readOnly = !settings.canManage, readOnlyNotice = 'You can see these settings, but not change them.', useBlocker: ownBlocker, saveLabel = 'Save', discardLabel = 'Discard', children, current },
  ] = splitParts(useComponentProps('SectionForm', given as unknown as SectionFormProps<object, Draft>) as unknown as typeof given)
  const { query, queryKey, put } = settings
  const adapter = useNavigation()
  const useBlocker = ownBlocker ?? adapter.useBlocker ?? useUnloadBlocker
  const qc = useQueryClient()
  const form = React.useRef<HTMLFormElement>(null)
  const watch = useWatchSend()

  const read = (v: T): D => {
    const d: Draft = { ...((toDraft ? toDraft(v) : v) as Draft) }
    for (const name of secrets) {
      for (const k of namesOf(name)) delete d[k]
      d[name] = keepSecret
    }
    return d as D
  }
  /** The request: the form's values, and of secrets only what changes them. */
  const write = (d: D, stored: T): T => {
    const values = { ...d } as Draft
    const kept = { ...stored } as Draft
    for (const name of secrets)
      for (const k of namesOf(name)) {
        delete values[k]
        delete kept[k]
      }
    const body = fromDraft ? fromDraft(values as D, kept as T) : { ...kept, ...values }
    return Object.assign({}, body, ...secrets.map((n) => secretFields(n, d[n] as SecretValue))) as T
  }

  const [base, setBase] = React.useState(current)
  const [initial, setInitial] = React.useState(() => read(current.data))
  const [draft, setDraft] = React.useState(initial)
  const [errors, setErrors] = React.useState<FormErrors>({})
  const [formError, setFormError] = React.useState<string>()
  const [conflict, setConflict] = React.useState(false)
  const [unshown, shows] = useUnshown(form, errors)
  const said = [formError, unshown].filter(Boolean).join('; ')
  const dirty = React.useMemo(() => JSON.stringify(draft) !== JSON.stringify(initial), [draft, initial])
  // The version this page saved itself, which is no news.
  const ours = React.useRef('')

  const take = (v: Versioned<T>) => {
    const d = read(v.data)
    setBase(v)
    setInitial(d)
    setDraft(d)
    setErrors({})
    setFormError(undefined)
    setConflict(false)
  }

  // Someone else saved: take their version while nothing is changed here.
  React.useEffect(() => {
    if (current.etag === base.etag || current.etag === ours.current) return
    if (dirty) setConflict(true)
    else take(current)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new version from the server matters
  }, [current.etag])

  const set = React.useCallback((name: string, value: unknown) => {
    setDraft((d) => ({ ...d, [name]: value }))
    setErrors((e) => (e[name] ? Object.fromEntries(Object.entries(e).filter(([k]) => k !== name)) : e))
  }, [])

  const save = useAppMutation({
    mutationFn: async ({ value, etag }: { value: T; etag: string }) => {
      const saved = await put(value, etag)
      ours.current = saved.etag
      qc.setQueryData(queryKey, saved)
      return saved
    },
    invalidate,
    silentErrors: true,
    forget: secrets.length > 0,
    success: `${noun} ${/s$/.test(noun) ? 'were' : 'was'} saved.`,
  })

  const submit = async () => {
    if (readOnly || save.isPending) return
    setFormError(undefined)
    const problems = validate?.(draft, base.data)
    // A partly filled field takes the focus itself, or an earlier wrong one.
    if (form.current && holdIncomplete(form.current)) return setErrors(problems ?? {})
    // The first field with a problem takes the focus, so it is seen and read out.
    const answer = form.current ? watch(form.current) : undefined
    if (problems && Object.keys(problems).length) {
      setErrors(problems)
      return answer?.(true)
    }
    try {
      const saved = await save.mutateAsync({ value: write(draft, base.data), etag: base.etag })
      answer?.(false)
      take(saved)
      onSaved?.(saved.data)
    } catch (e) {
      // Signed in again: the draft is still there, to be saved.
      if (await claimLapse(e)) return answer?.(false)
      if (e instanceof ApiError && e.status === 412) {
        setConflict(true)
        setFormError(`Someone else changed ${noun.charAt(0).toLowerCase() + noun.slice(1)} after you opened this page. Reload to see their version, then make your change again.`)
      } else if (e instanceof ApiError && e.fields.length) {
        const mapped: FormErrors = {}
        const rest: string[] = []
        for (const [k, message] of Object.entries(e.fieldErrors())) {
          const f = fieldFor(k, draft, fields)
          if (f) mapped[f] ??= message
          else rest.push(`${k}: ${message}`)
        }
        if (rest.length) setFormError(rest.join('; '))
        setErrors(mapped)
        return answer?.(true)
      } else setFormError(errorMessage(e))
      answer?.(false)
    }
  }

  const reload = async () => {
    const fresh = await query.refetch()
    if (fresh.data) take(fresh.data)
  }
  const discard = () => {
    // After a conflict, discarding takes the newer version.
    if (conflict) return take(query.data ?? base)
    if (form.current) restoreIncomplete(form.current)
    setDraft(initial)
    setErrors({})
    setFormError(undefined)
  }

  const blocker = useBlocker(dirty && !save.isPending)
  const state: SectionState = { draft, set, errors, dirty, saving: save.isPending, readOnly, managedBy: (name) => managed[name], stored: base.data as Record<string, unknown> }
  const part = useParts<SectionFormPart, { dirty: boolean }>('SectionForm', custom, { dirty })
  const reloadButton = (
    <Button size="sm" onClick={() => void reload()}>
      Reload
    </Button>
  )

  return (
    <Context.Provider value={state}>
      <ShowsContext.Provider value={shows}>
      {part(
        'root',
        'form',
        {
          ref: form,
          noValidate: true,
          autoComplete: 'off',
          onSubmit: (e: React.FormEvent) => {
            e.preventDefault()
            e.stopPropagation()
            void submit()
          },
          className: 'flex flex-col gap-(--space-section)',
        },
        readOnly && readOnlyNotice ? <Notice key="ro">{readOnlyNotice}</Notice> : null,
        conflict && !formError ? (
          <Notice key="conflict" tone="warning" actions={reloadButton}>
            Someone else saved a newer version. Saving yours will be refused until you reload.
          </Notice>
        ) : null,
        said ? (
          <Notice key="error" tone="danger" actions={conflict ? reloadButton : undefined} data-tsxui-unshown="">
            {said}
          </Notice>
        ) : null,
        <React.Fragment key="fields">{typeof children === 'function' ? children(draft, state) : children}</React.Fragment>,
        !readOnly && dirty
          ? part(
              'bar',
              'div',
              // Sticks to the bottom of the window, above the tab bar on phones.
              { role: 'group', 'aria-label': 'Unsaved changes', className: 'sticky bottom-[calc(var(--tabbar-height,0px)+env(safe-area-inset-bottom)+8px)] z-30 -mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-default bg-elevated px-4 py-3 shadow-float md:bottom-4' },
              part('barText', 'span', { role: 'status', className: 'text-[13px] text-secondary' }, 'Unsaved changes'),
              part(
                'barActions',
                'div',
                { className: 'ml-auto flex gap-(--space-inline)' },
                <Button key="discard" disabled={save.isPending} onClick={discard}>
                  {discardLabel}
                </Button>,
                <Button key="save" type="submit" variant="primary" loading={save.isPending}>
                  {saveLabel}
                </Button>,
              ),
            )
          : null,
      )}
      </ShowsContext.Provider>
      {blocker?.blocked && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && blocker.reset()}
          tone="danger"
          title="Leave without saving?"
          description={`Your changes to ${noun.charAt(0).toLowerCase() + noun.slice(1)} have not been saved.`}
          confirmLabel="Leave"
          onConfirm={() => blocker.proceed()}
        />
      )}
    </Context.Provider>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    SectionForm: ComponentTheme<SectionFormProps<object, Draft>, SectionFormPart>
  }
}
