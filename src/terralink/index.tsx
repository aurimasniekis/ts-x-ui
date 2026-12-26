import { queryOptions, useQuery } from '@tanstack/react-query'
import { Boxes } from 'lucide-react'
import type { BaseClient } from '../api/client.js'
import { useClient } from '../api/context.js'
import { QueryBoundary } from '../api/query.js'
import { CodeBlock } from '../components/code-block.js'
import { KVList } from '../components/data-list.js'
import { EmptyState } from '../components/feedback.js'
import { NavLink } from '../navigation/adapter.js'
import { SectionedPage, SettingsList, SettingsRow, SettingsSection, type PageProps, type SettingsSectionProps } from '../settings/page.js'

export interface TerraLinkType {
  /** Type in Terraform. */
  name: string
  summary: string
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
          <NavLink to={tokensPath} className="text-accent-fg underline-offset-4 hover:underline">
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
            <CodeBlock caption="main.tf" code={config(i)} copyLabel="Copy" />
          </div>
        )}
      </QueryBoundary>
      {children}
    </SettingsSection>
  )
}

/** TerraLinkTypes lists the resource types, or the data sources. */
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
              <SettingsRow key={t.name} title={<span className="font-mono text-[12.5px]">{t.name}</span>} description={t.summary} />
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
