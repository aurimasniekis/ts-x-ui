import { Check, Minus } from 'lucide-react'
import { QueryBoundary } from '../api/query.js'
import { useRoles, type AccessInfo, type RoleInfo } from '../auth/access.js'
import { allows } from '../permissions/index.js'
import { SectionedPage, SettingsList, SettingsRow, SettingsSection, type PageProps, type SettingsSectionProps } from '../settings/page.js'

/** roleAllows says whether a role holds a permission, wildcards included. */
export function roleAllows(role: RoleInfo, permission: string): boolean {
  const grants = (role.permissions ?? []).map((p) => {
    const i = p.lastIndexOf(':')
    return { object: p.slice(0, i), action: p.slice(i + 1) }
  })
  return allows({ grants }, permission)
}

/** RoleList describes the roles, weakest first. */
export function RoleList(props: Partial<SettingsSectionProps>) {
  const { query } = useRoles()
  return (
    <SettingsSection title="Roles" bare {...props}>
      <QueryBoundary query={query} title="The roles could not be loaded">
        {(a) => (
          <SettingsList label="Roles">
            {a.roles.map((r) => (
              <SettingsRow key={r.id} title={r.label} description={r.description} />
            ))}
          </SettingsList>
        )}
      </QueryBoundary>
    </SettingsSection>
  )
}

/** PermissionMatrix shows what each role may do in the end, wildcards resolved. */
export function PermissionMatrix(props: Partial<SettingsSectionProps>) {
  const { query } = useRoles()
  return (
    <SettingsSection title="Effective permissions" description="What each role may do in the end." bare {...props}>
      <QueryBoundary query={query} title="The permissions could not be loaded">
        {(a) => <Matrix access={a} />}
      </QueryBoundary>
    </SettingsSection>
  )
}

function Matrix({ access: { roles, permissions } }: { access: AccessInfo }) {
  return (
    // The table scrolls sideways on phones; tabIndex makes that reachable by keyboard.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div role="region" aria-label="Permissions of the roles" tabIndex={0} className="overflow-x-auto rounded-lg border border-card-line bg-card">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-b border-subtle text-meta text-muted">
            <th scope="col" className="px-4 py-2 text-left font-medium">
              Permission
            </th>
            {roles.map((r) => (
              <th key={r.id} scope="col" className="px-3 py-2 text-center font-medium">
                {r.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-subtle">
          {permissions.map((p) => (
            <tr key={p.id}>
              <th scope="row" className="px-4 py-2 text-left font-normal text-primary">
                {p.label} <span className="block font-mono text-micro font-normal text-muted">{p.id}</span>
              </th>
              {roles.map((r) => (
                <td key={r.id} className="px-3 py-2">
                  {roleAllows(r, p.id) ? <Check className="mx-auto size-4 text-success-fg" role="img" aria-label="Yes" /> : <Minus className="mx-auto size-4 text-faint" role="img" aria-label="No" />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** RolesPage explains the roles. They are part of the server and cannot be changed. */
export function RolesPage(page: PageProps<'roles' | 'permissions'>) {
  return <SectionedPage title="Roles" description="Roles are fixed. Each one includes what the ones above it may do." page={page} sections={{ roles: <RoleList />, permissions: <PermissionMatrix /> }} />
}
