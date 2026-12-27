import { queryOptions, useQuery } from '@tanstack/react-query'
import { Boxes, ChevronDown } from 'lucide-react'
import * as React from 'react'
import type { BaseClient } from '../api/client.js'
import { useClient } from '../api/context.js'
import { QueryBoundary } from '../api/query.js'
import { Badge } from '../components/badge.js'
import { CodeBlock } from '../components/code-block.js'
import { KVList } from '../components/data-list.js'
import { EmptyState, Notice } from '../components/feedback.js'
import { Code } from '../components/typography.js'
import { cn } from '../core/cn.js'
import { NavLink } from '../navigation/adapter.js'
import { Facts, SectionedPage, SettingsList, SettingsRow, SettingsSection, type PageProps, type SettingsSectionProps } from '../settings/page.js'

/** TerraLinkAttribute is one attribute of a type. One that is neither required nor optional can only be read. */
export interface TerraLinkAttribute {
  /** Attributes of nested objects have their parent's name in front: `parent.name`. */
  name: string
  /** Type in Terraform, such as `set(string)`. */
  type: string
  description?: string
  required?: boolean
  optional?: boolean
  /** Terraform hides the value. */
  sensitive?: boolean
  /** Sent, but never stored by Terraform. */
  write_only?: boolean
  /** A change makes a new instance. */
  replaces?: boolean
  /** As written in Terraform. */
  default?: string
  /** The allowed values. */
  values?: string[] | null
  min?: number
  max?: number
  min_length?: number
  max_length?: number
}
export interface TerraLinkType {
  /** Type in Terraform. */
  name: string
  summary: string
  /** Paragraphs, with `code` in backticks. */
  description?: string
  notes?: string[] | null
  attributes?: TerraLinkAttribute[] | null
  /** A configuration that uses it. */
  example?: string
  /** What the ID of an import is; missing when it cannot be imported. */
  import_id?: string
}
/** TerraLinkInfo is what the server offers to Terraform. */
export interface TerraLinkInfo {
  id: string
  name: string
  /** Version of the contract. */
  version: string
  /** URL for the provider block. */
  endpoint: string
  resources: TerraLinkType[] | null
  data_sources: TerraLinkType[] | null
}

export const terralinkQuery = (client: BaseClient) => queryOptions({ queryKey: ['terralink'], queryFn: ({ signal }) => client.request<TerraLinkInfo>('/terralink', { signal }), staleTime: 5 * 60_000 })

/** terralinkConfig is the start of a Terraform configuration. The token comes from a variable, never from the file. */
export const terralinkConfig = (i: Pick<TerraLinkInfo, 'endpoint'>) => `terraform {
  required_providers {
    tl = {
      source = "aurimasniekis/terralink"
    }
  }
}

variable "api_token" {
  type      = string
  sensitive = true
}

provider "tl" {
  endpoint = "${i.endpoint}"
  headers  = { Authorization = "Bearer \${var.api_token}" }
}`

export interface TerraLinkConnectProps extends Partial<SettingsSectionProps> {
  /** Makes the example configuration. */
  config?: (info: TerraLinkInfo) => string
  /** Where API tokens are made (default /settings/tokens). */
  tokensPath?: string
}

/** TerraLinkConnect says how to manage the server with Terraform. */
export function TerraLinkConnect({ config = terralinkConfig, tokensPath = '/settings/tokens', children, ...props }: TerraLinkConnectProps) {
  const q = useQuery(terralinkQuery(useClient()))
  return (
    <SettingsSection
      title="Connect"
      description={
        <>
          Terraform signs in with an{' '}
          <NavLink to={tokensPath} className="text-accent-fg underline underline-offset-4">
            API token
          </NavLink>
          , and may do what it allows.
        </>
      }
      bare
      {...props}
    >
      <QueryBoundary query={q} title="The Link could not be described">
        {(i) => (
          <div className="flex flex-col gap-4">
            <KVList
              items={[
                { label: 'Address', value: i.endpoint, mono: true },
                { label: 'Link', value: i.name },
                { label: 'Contract', value: i.version, mono: true },
              ]}
            />
            <CodeBlock caption="main.tf" language="hcl" code={config(i)} copyLabel="Copy" />
          </div>
        )}
      </QueryBoundary>
      {children}
    </SettingsSection>
  )
}

/** Prose shows paragraphs with `code` in backticks, which is all the descriptions need of Markdown. */
function Prose({ text }: { text: string }) {
  return text.split(/\n{2,}/).map((p, i) => <p key={i}>{p.split(/`([^`]+)`/).map((s, j) => (j % 2 ? <Code key={j}>{s}</Code> : s))}</p>)
}

const range = (min: number | undefined, max: number | undefined, unit = '') =>
  min !== undefined && max !== undefined ? `${min} to ${max}${unit}` : min !== undefined ? `At least ${min}${unit}` : max !== undefined ? `At most ${max}${unit}` : undefined

function Attribute({ a }: { a: TerraLinkAttribute }) {
  const facts = [
    a.default !== undefined && (
      <>
        Default <Code>{a.default}</Code>
      </>
    ),
    a.values?.length ? `One of ${a.values.join(', ')}` : null,
    range(a.min, a.max),
    range(a.min_length, a.max_length, ' characters'),
  ].filter(Boolean)
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-1 px-3 py-2.5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
      <dt className="min-w-0 font-mono text-[12.5px] leading-5 break-words">
        <span className="text-primary">{a.name}</span> <span className="text-muted">{a.type}</span>
      </dt>
      <dd className="flex min-w-0 flex-col gap-1 text-[13px] break-words leading-5 text-secondary">
        {a.description && <span>{a.description}</span>}
        {facts.length > 0 && <Facts items={facts} className="text-meta font-normal text-muted" />}
        {(a.sensitive || a.write_only || a.replaces) && (
          <span className="flex flex-wrap gap-1.5">
            {a.sensitive && <Badge tone="warning">Sensitive</Badge>}
            {a.write_only && <Badge>Not stored in state</Badge>}
            {a.replaces && <Badge>A change replaces it</Badge>}
          </span>
        )}
      </dd>
    </div>
  )
}

/** TerraLinkSchema documents one type: its attributes, an example and how to import it. */
export function TerraLinkSchema({ type }: { type: TerraLinkType }) {
  const all = type.attributes ?? []
  const groups = [
    { title: 'Required', items: all.filter((a) => a.required) },
    { title: 'Optional', items: all.filter((a) => a.optional && !a.required) },
    { title: 'Read-only', items: all.filter((a) => !a.required && !a.optional) },
  ].filter((g) => g.items.length)
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {type.description && (
        <div className="flex max-w-prose flex-col gap-2 text-[13px] leading-5 text-secondary">
          <Prose text={type.description} />
        </div>
      )}
      {type.notes?.map((n) => (
        <Notice key={n} tone="warning">
          <Prose text={n} />
        </Notice>
      ))}
      {type.example && <CodeBlock caption="Example" language="hcl" code={type.example} copyLabel="Copy example" />}
      {groups.map((g) => (
        <section key={g.title} aria-label={`${g.title} attributes`}>
          <h3 className="mb-1.5 text-micro text-muted">{g.title}</h3>
          <dl className="divide-y divide-subtle rounded-md border border-subtle">
            {g.items.map((a) => (
              <Attribute key={a.name} a={a} />
            ))}
          </dl>
        </section>
      ))}
      {type.import_id && <CodeBlock caption={`Import, by ${type.import_id}`} language="shell" code={`terraform import ${type.name}.example "<id>"`} copyLabel="Copy command" />}
    </div>
  )
}

function TypeRow({ type }: { type: TerraLinkType }) {
  const [open, setOpen] = React.useState(false)
  const id = React.useId()
  const name = <span className="font-mono text-[12.5px]">{type.name}</span>
  if (!type.attributes?.length && !type.example) return <SettingsRow title={name} description={type.summary} />
  return (
    <li>
      {/* The list cuts off what is outside it, so the focus ring is inside. */}
      <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left -outline-offset-2 transition-colors hover:bg-surface-hover">
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium break-words text-primary">{name}</span>
          <span className="mt-0.5 block text-meta font-normal text-muted">{type.summary}</span>
        </span>
        <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={id} className="px-4 pt-1 pb-4">
          <TerraLinkSchema type={type} />
        </div>
      )}
    </li>
  )
}

/** TerraLinkTypes lists the resource types, or the data sources. Each opens to its schema, when the server describes it. */
export function TerraLinkTypes({ kind, ...props }: Partial<SettingsSectionProps> & { kind: 'resources' | 'data_sources' }) {
  const q = useQuery(terralinkQuery(useClient()))
  const title = kind === 'resources' ? 'Resources' : 'Data sources'
  if (kind === 'data_sources' && !q.data?.data_sources?.length) return null
  return (
    <SettingsSection title={title} bare {...props}>
      <QueryBoundary query={q} title="The Link could not be described" isEmpty={(i) => !i[kind]?.length} empty={<EmptyState icon={Boxes} title="Nothing to manage" />}>
        {(i) => (
          <SettingsList label={title}>
            {i[kind]?.map((t) => (
              <TypeRow key={t.name} type={t} />
            ))}
          </SettingsList>
        )}
      </QueryBoundary>
    </SettingsSection>
  )
}

export interface TerraLinkPageProps extends PageProps<'connect' | 'resources' | 'dataSources'>, Pick<TerraLinkConnectProps, 'config' | 'tokensPath'> {}

/** TerraLinkPage shows what Terraform can manage here. */
export function TerraLinkPage({ config, tokensPath, ...page }: TerraLinkPageProps) {
  return (
    <SectionedPage
      title="Terraform"
      description="Manage this server with Terraform, through the TerraLink provider."
      page={page}
      sections={{ connect: <TerraLinkConnect {...{ config, tokensPath }} />, resources: <TerraLinkTypes kind="resources" />, dataSources: <TerraLinkTypes kind="data_sources" /> }}
    />
  )
}
