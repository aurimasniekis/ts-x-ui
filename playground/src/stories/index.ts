import type { Story } from '../story'

const files = import.meta.glob<{ default: Story[] }>('./*.tsx', { eager: true })
const order = ['Foundations', 'Actions', 'Display', 'Navigation', 'Layouts', 'Inputs', 'Forms', 'Overlays', 'Feedback', 'Tables', 'Charts', 'Technical', 'Editors', 'Terminal', 'Calendar', 'Lists and boards']
export const stories: Story[] = Object.values(files)
  .flatMap((f) => f.default)
  .sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group))
export const groups = [...new Set(stories.map((s) => s.group))]
