import * as React from 'react'
import { File as FileIcon, RotateCw, Upload, X } from 'lucide-react'
import { cn } from '../core/cn.js'
import { formatBytes } from '../core/format.js'
import { errorMessage, userChanged } from '../api/client.js'
import { useClient } from '../api/context.js'
import { failsFor, SentContext } from '../api/sender.js'
import { claimLapse } from '../api/session-lapse.js'
import { SessionUserContext } from '../api/session-user.js'
import { announceUserChanged } from '../api/user-changed.js'
import { Button, IconButton } from '../components/button.js'
import { Progress } from '../components/feedback.js'
import type { ControlProps } from './lists.js'

export interface UploadItem<T = unknown> {
  id: string
  file: File
  status: 'waiting' | 'uploading' | 'done' | 'failed'
  /** 0 to 1. */
  progress: number
  error?: string
  result?: T
}

export type UploadFn<T> = (file: File, o: { onProgress: (share: number) => void; signal: AbortSignal }) => Promise<T>

export interface UploadsOptions<T> {
  upload: UploadFn<T>
  /** As for <input accept>: ".zip,image/*". Checked for dropped files too. */
  accept?: string
  /** Bytes. */
  maxSize?: number
  multiple?: boolean
  /** Uploads at once (default 3). */
  concurrency?: number
  /** Wait for start() (default: files are sent when they are added). */
  manual?: boolean
  onDone?: (result: T, file: File) => void
}

/** accepts checks a file against an accept list. */
export function accepts(file: Pick<File, 'name' | 'type'>, accept: string | undefined): boolean {
  const rules = (accept ?? '').split(',').map((r) => r.trim().toLowerCase()).filter(Boolean)
  return !rules.length || rules.some((r) => (r.startsWith('.') ? file.name.toLowerCase().endsWith(r) : r.endsWith('/*') ? file.type.startsWith(r.slice(0, -1)) : file.type === r))
}

let nextId = 1
const refusal = (file: File, { accept, maxSize }: { accept?: string; maxSize?: number }) =>
  !accepts(file, accept) ? 'This kind of file is not accepted.' : maxSize && file.size > maxSize ? `Larger than ${formatBytes(maxSize)}.` : undefined

/** useUploads is a list of files being sent by any function. */
export function useUploads<T = unknown>(options: UploadsOptions<T>) {
  const [items, setItems] = React.useState<UploadItem<T>[]>([])
  const list = React.useRef(items)
  const running = React.useRef(new Map<string, AbortController>())
  const latest = React.useRef(options)
  React.useEffect(() => {
    latest.current = options
  })
  const sessionUser = React.useContext(SessionUserContext)
  const send = React.useContext(SentContext)
  // Who added each file: it is not sent for somebody else.
  const owners = React.useRef(new Map<string, string | undefined>())
  // The list left the page: what still waits is not sent.
  const gone = React.useRef(false)
  React.useEffect(() => {
    gone.current = false
    const all = running.current
    return () => {
      gone.current = true
      all.forEach((c) => c.abort())
    }
  }, [])

  const update = React.useCallback((fn: (all: UploadItem<T>[]) => UploadItem<T>[]) => {
    list.current = fn(list.current)
    setItems(list.current)
  }, [])
  const patch = React.useCallback((id: string, p: Partial<UploadItem<T>>) => update((all) => all.map((i) => (i.id === id ? { ...i, ...p } : i))), [update])

  const start = React.useCallback(() => {
    const { upload, concurrency = 3 } = latest.current
    if (gone.current) return
    for (const item of list.current) {
      if (running.current.size >= concurrency) return
      if (item.status !== 'waiting' || running.current.has(item.id)) continue
      const owner = owners.current.get(item.id)
      const now = sessionUser()
      if (owner !== undefined && now !== undefined && owner !== now) {
        patch(item.id, { status: 'failed', error: userChanged().message })
        announceUserChanged()
        continue
      }
      const ctl = new AbortController()
      running.current.set(item.id, ctl)
      patch(item.id, { status: 'uploading', progress: 0, error: undefined })
      const sent = send()
      upload(item.file, { signal: ctl.signal, onProgress: (progress) => patch(item.id, { progress }) })
        .then(
          async (result) => {
            const still = await sent.settled()
            patch(item.id, { status: 'done', progress: 1, result: still ? result : undefined })
            // Somebody else is not told of it.
            if (still) latest.current.onDone?.(result, item.file)
          },
          async (e: unknown) => {
            if (ctl.signal.aborted) return
            const claim = claimLapse(e, true)
            const shown = !claim && (await failsFor(sent, e))
            if (ctl.signal.aborted) return
            patch(item.id, { status: 'failed', error: shown ? errorMessage(e) : undefined })
            void claim?.then((answered) => patch(item.id, { error: answered ? 'May not have been uploaded. Check, then try again.' : errorMessage(e) }))
          },
        )
        .finally(() => {
          running.current.delete(item.id)
          start()
        })
    }
  }, [patch, sessionUser, send])

  const add = React.useCallback(
    (files: Iterable<File>) => {
      const { accept, maxSize, multiple, manual } = latest.current
      const next = [...files].slice(0, multiple ? undefined : 1).map((file): UploadItem<T> => {
        const error = refusal(file, { accept, maxSize })
        const id = `f${nextId++}`
        owners.current.set(id, sessionUser())
        return { id, file, status: error ? 'failed' : 'waiting', progress: 0, error }
      })
      if (!multiple) running.current.forEach((c) => c.abort())
      update((all) => (multiple ? [...all, ...next] : next))
      if (!manual) start()
    },
    [start, update, sessionUser],
  )
  const remove = React.useCallback(
    (id: string) => {
      running.current.get(id)?.abort()
      update((all) => all.filter((i) => i.id !== id))
    },
    [update],
  )
  const retry = React.useCallback(
    (id: string) => {
      const item = list.current.find((i) => i.id === id)
      // A file that was refused here is refused again.
      if (!item || refusal(item.file, latest.current)) return
      patch(id, { status: 'waiting', error: undefined })
      start()
    },
    [patch, start],
  )
  return { items, add, remove, retry, start, clear: () => (running.current.forEach((c) => c.abort()), update(() => [])), busy: items.some((i) => i.status === 'uploading' || i.status === 'waiting') }
}

export interface FileUploadOptions<T> extends Omit<UploadsOptions<T>, 'upload'> {
  /** Path of the API below the client's prefix. */
  path: string
  method?: string
  /** Sends multipart/form-data with the file in this field; without it the file is the body. */
  field?: string
  /** More fields of the form. */
  data?: Record<string, string>
}

/** useFileUpload sends files with the application's API client, with progress. */
export function useFileUpload<T = unknown>({ path, method, field, data, ...o }: FileUploadOptions<T>) {
  const client = useClient()
  return useUploads<T>({
    ...o,
    upload: (file, { onProgress, signal }) => {
      let body: Blob | FormData = file
      if (field) {
        body = new FormData()
        for (const [k, v] of Object.entries(data ?? {})) body.append(k, v)
        body.append(field, file)
      }
      return client.upload<T>(path, body, { method, onProgress, signal, headers: field ? undefined : { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) } })
    },
  })
}

export interface FileInputProps extends ControlProps {
  onFiles: (files: File[]) => void
  accept?: string
  multiple?: boolean
  children?: React.ReactNode
  className?: string
}

/** FileInput is a button that chooses files. */
export function FileInput({ onFiles, accept, multiple, children = 'Choose a file…', className, disabled, ...aria }: FileInputProps) {
  const input = React.useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        {...aria}
        ref={input}
        type="file"
        tabIndex={-1}
        className="sr-only"
        aria-label={aria['aria-label'] ?? (typeof children === 'string' ? children : 'Choose files')}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])])
          e.target.value = '' // so that the same file can be chosen again
        }}
      />
      <Button className={className} disabled={disabled} onClick={() => input.current?.click()}>
        <Upload aria-hidden="true" /> {children}
      </Button>
    </>
  )
}

export interface FileDropzoneProps extends FileInputProps {
  title?: React.ReactNode
  hint?: React.ReactNode
  /** What useFileUpload returns, to list the files below. */
  uploads?: Pick<ReturnType<typeof useUploads>, 'items' | 'remove' | 'retry'>
}

/** FileDropzone takes dropped or chosen files and can show how their upload goes. */
export function FileDropzone({ title = 'Drop files here', hint, uploads, onFiles, className, ...props }: FileDropzoneProps) {
  const [over, setOver] = React.useState(false)
  const depth = React.useRef(0)
  const leave = () => {
    depth.current = 0
    setOver(false)
  }
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div
        role="group"
        aria-label={typeof title === 'string' ? title : 'Upload'}
        data-over={over || undefined}
        onDragEnter={(e) => {
          e.preventDefault()
          depth.current++
          if (!props.disabled) setOver(true)
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => --depth.current <= 0 && leave()}
        onDrop={(e) => {
          e.preventDefault()
          leave()
          if (!props.disabled) onFiles([...e.dataTransfer.files])
        }}
        className={cn('flex flex-col items-center gap-2 rounded-lg border border-dashed border-strong px-6 py-8 text-center transition-colors data-[over]:border-accent data-[over]:bg-accent-soft', props.disabled && 'opacity-50')}
      >
        <Upload className="size-5 text-muted" strokeWidth={1.75} aria-hidden="true" />
        <p className="text-item text-primary">{title}</p>
        {hint && <p className="text-meta font-normal text-muted">{hint}</p>}
        <FileInput {...props} onFiles={onFiles} />
      </div>
      {!!uploads?.items.length && (
        <ul aria-label="Files" className="flex flex-col gap-2">
          {uploads.items.map((i) => (
            <li key={i.id} className="flex items-center gap-3 rounded-md border border-subtle bg-surface px-3 py-2 text-[13px]">
              <FileIcon className="size-4 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="flex justify-between gap-3">
                  <span className="truncate text-primary">{i.file.name}</span>
                  <span className="shrink-0 text-muted tabular-nums">{i.status === 'uploading' ? `${Math.round(i.progress * 100)} %` : i.status === 'done' ? 'Done' : formatBytes(i.file.size)}</span>
                </p>
                {i.status === 'uploading' && <Progress className="mt-1.5" label={`Upload of ${i.file.name}`} value={Math.round(i.progress * 100)} />}
                {i.error && (
                  <p role="alert" className="text-meta font-normal text-danger-fg">
                    {i.error}
                  </p>
                )}
              </div>
              {i.status === 'failed' && <IconButton size="icon-sm" label={`Try ${i.file.name} again`} icon={<RotateCw />} onClick={() => uploads.retry(i.id)} tooltip={false} />}
              <IconButton size="icon-sm" label={`Remove ${i.file.name}`} icon={<X />} onClick={() => uploads.remove(i.id)} tooltip={false} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
