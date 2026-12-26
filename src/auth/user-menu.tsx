import * as React from 'react'
import { Keyboard, LogOut, Monitor, Moon, ShieldCheck, Sun } from 'lucide-react'
import { Avatar } from '../components/avatar.js'
import { DropdownMenu } from '../components/menu.js'
import { renderIcon, type IconLike } from '../components/feedback.js'
import { cn } from '../core/cn.js'
import { openShortcutsHelp } from '../core/shortcuts.js'
import { useNavigation } from '../navigation/adapter.js'
import { usePermissions, type Requirement } from '../permissions/index.js'
import { useTheme, type ModePreference } from '../theme/context.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { useRoles } from './access.js'
import { displayName, useAuth } from './context.js'

/** UserMenuItem is a line of the UserMenu. It is left out when its requirement is not met. */
export interface UserMenuItem extends Requirement {
  id: string
  label?: string
  icon?: IconLike
  /** An address of the application. */
  to?: string
  onSelect?: () => void
  shortcut?: string
  destructive?: boolean
  className?: string
  /** Replaces the line, for example with a group of choices. */
  render?: () => React.ReactNode
}

/** Groups of items, with a line between them. */
export type UserMenuGroups = readonly (readonly UserMenuItem[])[]

export type UserMenuPart = 'root' | 'name' | 'role' | 'content' | 'header' | 'item'

export interface UserMenuProps extends Customizable<UserMenuPart, { compact: boolean }> {
  /** Shows only the avatar. */
  compact?: boolean
  side?: 'top' | 'right' | 'bottom' | 'left'
  align?: 'start' | 'end'
  /** Changes the items: gets the built-in groups (account, appearance, session). */
  items?: (own: UserMenuItem[][]) => UserMenuGroups
  /** Where the user's own security settings are (default /settings/security). */
  securityPath?: string
  avatar?: string
  className?: string
}

const MODES = [
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'system', label: 'System', icon: Monitor },
] as const

function ModeItems() {
  const { preference, setMode } = useTheme()
  return (
    <>
      <DropdownMenu.Label>Mode</DropdownMenu.Label>
      <DropdownMenu.RadioGroup value={preference} onValueChange={(v) => setMode(v as ModePreference)}>
        {MODES.map((m) => (
          <DropdownMenu.RadioItem key={m.value} value={m.value} onSelect={(e) => e.preventDefault()}>
            <m.icon strokeWidth={1.75} aria-hidden="true" /> {m.label}
          </DropdownMenu.RadioItem>
        ))}
      </DropdownMenu.RadioGroup>
    </>
  )
}

/**
 * UserMenu holds the user's own settings, the mode and sign out.
 *
 *   <UserMenu items={([account, ...rest]) => [[...account, { id: 'devices', label: 'Devices', to: '/devices' }], ...rest]} />
 */
export function UserMenu(given: UserMenuProps) {
  const [custom, { compact = false, side = 'top', align, items = (own: UserMenuItem[][]) => own, securityPath = '/settings/security', avatar }] = splitParts(useComponentProps('UserMenu', given))
  const part = useParts<UserMenuPart, { compact: boolean }>('UserMenu', custom, { compact })
  const { me, signOut } = useAuth()
  const { navigate } = useNavigation()
  const { meets } = usePermissions()
  const { roleLabel, strongest } = useRoles()
  const name = displayName(me) || 'Account'
  const groups = (items as (own: UserMenuItem[][]) => UserMenuGroups)([
    [
      { id: 'security', label: 'Password and two-factor', icon: ShieldCheck, to: securityPath },
      { id: 'shortcuts', label: 'Keyboard shortcuts', icon: Keyboard, onSelect: openShortcutsHelp, shortcut: '?', className: 'max-md:hidden' },
    ],
    [{ id: 'mode', render: () => <ModeItems /> }],
    [{ id: 'sign-out', label: 'Sign out', icon: LogOut, onSelect: () => void signOut() }],
  ])
    .map((g) => g.filter((i) => meets(i)))
    .filter((g) => g.length > 0)
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild>
        {part(
          'root',
          'button',
          {
            type: 'button',
            // Expanded, the visible name and role are the accessible name (WCAG 2.5.3).
            'aria-label': compact ? `Account menu for ${name}` : undefined,
            className: cn('flex min-w-0 items-center gap-2.5 rounded-md text-left transition-colors hover:bg-surface-hover data-[state=open]:bg-surface-hover', compact ? 'size-10 justify-center' : 'h-11 w-full px-2'),
          },
          <Avatar key="avatar" name={name} src={avatar} size="md" />,
          compact ? null : (
            <span key="text" className="min-w-0 flex-1">
              {part('name', 'span', { className: 'block truncate text-[13px] leading-[18px] font-medium text-primary' }, name)}
              {part('role', 'span', { className: 'block truncate text-micro font-normal text-muted' }, roleLabel(strongest(me?.roles)))}
              <span className="sr-only">, account menu</span>
            </span>
          ),
        )}
      </DropdownMenu.Trigger>
      {part(
        'content',
        DropdownMenu.Content,
        { side, align: align ?? (side === 'right' ? 'end' : 'start'), className: 'w-60' },
        part(
          'header',
          'div',
          { className: 'flex items-center gap-2.5 px-2.5 pt-2 pb-2.5' },
          <Avatar key="avatar" name={name} src={avatar} size="lg" />,
          <div key="text" className="min-w-0">
            <p className="truncate text-[13px] font-medium text-primary">{name}</p>
            <p className="truncate font-mono text-micro text-muted">@{me?.user?.username}</p>
          </div>,
        ),
        ...groups.map((g) => (
          <React.Fragment key={g.map((i) => i.id).join()}>
            <DropdownMenu.Separator />
            {g.map((i) => (
              <React.Fragment key={i.id}>
                {i.render
                  ? i.render()
                  : part('item', DropdownMenu.Item, { destructive: i.destructive, shortcut: i.shortcut, className: i.className, onSelect: () => (i.to ? navigate(i.to) : i.onSelect?.()) }, renderIcon(i.icon, {}), i.label)}
              </React.Fragment>
            ))}
          </React.Fragment>
        )),
      )}
    </DropdownMenu>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    UserMenu: ComponentTheme<UserMenuProps, UserMenuPart>
  }
}
