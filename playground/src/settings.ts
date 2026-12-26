import { createSettingsRegistry } from '@aurimasniekis/ts-x-ui/settings'
import { Blocks, HardDrive, Palette } from 'lucide-react'

/** The settings of the playground: a few built-in pages with made-up answers. ⌘K finds them and their sections. */
export const settings = createSettingsRegistry({
  groups: [{ id: 'you', label: 'You' }, { id: 'server', label: 'Server' }],
  pages: [
    { id: 'appearance', group: 'you', to: '/settings/appearance', label: 'Appearance', icon: Palette, description: 'Dark or light, and how dense', sections: ['Mode', 'Density'] },
    { id: 'storage', group: 'server', to: '/settings/storage', label: 'Storage', icon: HardDrive, description: 'What takes up space', sections: ['Usage', 'Clean up storage'] },
    { id: 'terraform', group: 'server', to: '/settings/terraform', label: 'Terraform', icon: Blocks, description: 'Resources open to their schema', sections: ['Connect', 'Resources'] },
  ],
})
