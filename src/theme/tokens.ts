/**
 * The names createTheme() accepts and the CSS variables they set. The values
 * live in styles/tokens.css. Components read the variables, mostly through the
 * Tailwind utilities of styles/tailwind.css.
 */

/** Semantic colours; each mode has its own values. */
export const colorTokens = {
  canvas: '--bg-canvas',
  sidebar: '--bg-sidebar',
  surface: '--bg-surface',
  surfaceHover: '--bg-surface-hover',
  elevated: '--bg-elevated',
  elevatedHover: '--bg-elevated-hover',
  borderSubtle: '--border-subtle',
  border: '--border-default',
  borderStrong: '--border-strong',
  text: '--text-primary',
  textSecondary: '--text-secondary',
  textMuted: '--text-muted',
  textFaint: '--text-faint',
  textOnAccent: '--text-on-accent',
  accent: '--accent-primary',
  accentSolid: '--accent-primary-solid',
  accentSolidHover: '--accent-primary-solid-hover',
  accentText: '--accent-primary-fg',
  accentSoft: '--accent-primary-bg',
  success: '--accent-success',
  successText: '--accent-success-fg',
  successSoft: '--accent-success-bg',
  warning: '--accent-warning',
  warningText: '--accent-warning-fg',
  warningSoft: '--accent-warning-bg',
  danger: '--accent-danger',
  dangerText: '--accent-danger-fg',
  dangerSoft: '--accent-danger-bg',
  info: '--accent-info',
  infoText: '--accent-info-fg',
  infoSoft: '--accent-info-bg',
  mcp: '--accent-mcp',
  mcpText: '--accent-mcp-fg',
  mcpSoft: '--accent-mcp-bg',
  focusRing: '--focus-ring',
  selection: '--selection-bg',
  selectionText: '--selection-text',
  sidebarBackground: '--sidebar-bg',
  sidebarBorder: '--sidebar-border',
  headerBackground: '--header-bg',
  navText: '--nav-item-text',
  navHover: '--nav-item-hover-bg',
  navActive: '--nav-item-active-bg',
  navActiveText: '--nav-item-active-text',
  navActiveIcon: '--nav-item-active-icon',
  cardBackground: '--card-bg',
  cardBorder: '--card-border',
  fieldBackground: '--field-bg',
  fieldReadOnly: '--field-bg-readonly',
  fieldBorder: '--field-border',
  fieldBorderHover: '--field-border-hover',
  fieldBorderFocus: '--field-border-focus',
  fieldBorderInvalid: '--field-border-invalid',
  tableBackground: '--table-bg',
  tableHeader: '--table-header-bg',
  tableHeaderText: '--table-header-text',
  tableRowHover: '--table-row-hover-bg',
  tableRowSelected: '--table-row-selected-bg',
  popover: '--popover-bg',
  tooltip: '--tooltip-bg',
  tooltipText: '--tooltip-text',
  dialog: '--dialog-bg',
  code: '--code-bg',
  terminal: '--terminal-bg',
  terminalText: '--terminal-text',
  chart1: '--chart-1',
  chart2: '--chart-2',
  chart3: '--chart-3',
  chart4: '--chart-4',
  chart5: '--chart-5',
  chart6: '--chart-6',
  chart7: '--chart-7',
  chartOther: '--chart-other',
  chartAxis: '--chart-axis',
  chartGrid: '--chart-grid',
  chartBand: '--chart-band',
  syntaxKeyword: '--syntax-keyword',
  syntaxString: '--syntax-string',
  syntaxNumber: '--syntax-number',
  syntaxProperty: '--syntax-property',
  syntaxComment: '--syntax-comment',
  syntaxLink: '--syntax-link',
  diffAdd: '--diff-add',
  diffAddMark: '--diff-add-mark',
  diffRemove: '--diff-del',
  diffRemoveMark: '--diff-del-mark',
  scrim: '--scrim',
  shadow: '--shadow-color',
} as const

/** Sizes that depend on the density. */
export const spacingTokens = {
  controlSmall: '--control-sm',
  control: '--control-md',
  controlLarge: '--control-lg',
  controlPadding: '--control-px',
  navItemHeight: '--nav-item-height',
  menuItemHeight: '--menu-item-height',
  tableRowHeight: '--table-row-height',
  tableHeaderHeight: '--table-header-height',
  tableCellPaddingX: '--table-cell-x',
  tableCellPaddingY: '--table-cell-y',
  inlineGap: '--space-inline',
  fieldGap: '--space-field',
  formGap: '--space-form',
  sectionGap: '--space-section',
  cardPadding: '--space-card',
  pagePadding: '--space-page-x',
  pageTop: '--space-page-top',
} as const

export const dimensionTokens = {
  sidebarWidth: '--sidebar-width',
  railWidth: '--rail-width',
  secondarySidebarWidth: '--secondary-sidebar-width',
  topbarHeight: '--topbar-height',
  tabbarHeight: '--tabbar-height',
  pageWidth: '--page-width',
  pageWidthWide: '--page-width-wide',
  settingsNavWidth: '--settings-nav-width',
  dialogSmall: '--dialog-width-sm',
  dialog: '--dialog-width-md',
  dialogLarge: '--dialog-width-lg',
  dialogExtraLarge: '--dialog-width-xl',
  drawerWidth: '--drawer-width',
  popoverWidth: '--popover-width',
  menuMinWidth: '--menu-min-width',
} as const

export const radiusTokens = { xs: '--radius-xs', sm: '--radius-sm', md: '--radius-md', lg: '--radius-lg', xl: '--radius-xl' } as const
export const shadowTokens = { card: '--elevation-card', float: '--elevation-float' } as const
export const motionTokens = { fast: '--motion-fast', base: '--motion-base', sheet: '--motion-sheet', easing: '--motion-ease' } as const
export const fontTokens = { sans: '--font-sans', mono: '--font-mono' } as const
export const textRoles = ['large-title', 'title', 'section', 'item', 'body', 'meta', 'micro'] as const

/** Widths at which the shell and the tables change. Tailwind's md and lg; media queries cannot read variables. */
export const breakpoints = { sm: 640, md: 768, lg: 1024, xl: 1280 } as const

export type ColorToken = keyof typeof colorTokens
export type SpacingToken = keyof typeof spacingTokens
export type DimensionToken = keyof typeof dimensionTokens
export type TextRole = 'largeTitle' | 'title' | 'section' | 'item' | 'body' | 'meta' | 'micro'
