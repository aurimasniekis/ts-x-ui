import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SettingsSection } from './page.js'
import { createSettingsRegistry, sectionId, settingsPaletteEntries } from './registry.js'

const registry = createSettingsRegistry({
  groups: [{ id: 'system', label: 'System' }],
  pages: [
    { id: 'storage', to: '/settings/storage', label: 'Storage', group: 'system', permission: 'storage:read', sections: ['Usage', { label: 'Clean up storage', permission: 'storage:manage', keywords: ['prune'] }] },
    { id: 'about', to: '/settings/about', label: 'About', group: 'system' },
  ],
})
const grant = (p: string) => ({ object: p.split(':')[0]!, action: p.split(':')[1]! })
const ids = (permissions: string[]) => settingsPaletteEntries(registry, { grants: permissions.map(grant) }).map((e) => e.id)

afterEach(() => window.history.replaceState(null, '', '/'))

it('the palette finds the pages and sections somebody may open', () => {
  expect(ids([])).toEqual(['settings.about'])
  expect(ids(['storage:read'])).toEqual(['settings.storage', 'settings.about', 'settings.storage.usage'])
  expect(ids(['storage:read', 'storage:manage'])).toContain('settings.storage.clean-up-storage')
  const navigate = vi.fn()
  settingsPaletteEntries(registry, { grants: [grant('storage:read')] }).at(-1)!.perform({ navigate })
  expect(navigate).toHaveBeenCalledWith('/settings/storage#usage')
})

it('a section has an address and scrolls into view when it appears later', () => {
  const scroll = vi.fn()
  Element.prototype.scrollIntoView = scroll
  window.history.replaceState(null, '', '/#keep-history-for')
  render(<><SettingsSection title="Other">a</SettingsSection><SettingsSection title="Keep history for">b</SettingsSection></>)
  expect(screen.getByRole('region', { name: 'Keep history for' }).id).toBe('keep-history-for')
  expect(scroll).toHaveBeenCalledTimes(1)
  expect(sectionId('Two-factor (2FA)')).toBe('two-factor-2fa')
})
