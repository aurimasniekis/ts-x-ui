import * as React from 'react'
import { Badge, Button, Card, CodeBlock, Field, Grid, Input, MetricCard, NativeSelect, Notice, Segmented, Tabs } from '@aurimasniekis/ts-x-ui'
import { Page } from '@aurimasniekis/ts-x-ui/layouts'
import { colorTokens, contrast, themeToCSS, toHex, parseColor, useTheme, type ColorToken } from '@aurimasniekis/ts-x-ui/theme'
import { createFileRoute } from '@tanstack/react-router'
import { emptyDraft, setDraft, usePlaygroundTheme, type Draft } from '../theme-state'

export const Route = createFileRoute('/theme')({ component: ThemeEditor })

const presets: Record<string, Partial<Draft>> = {
  Default: {},
  Indigo: { brand: '#6366f1' },
  Forest: { brand: '#16a34a', dark: { colors: { canvas: '#0b0f0c', sidebar: '#0f1511', surface: '#141c16' } } },
  Amber: { brand: '#f59e0b', radius: 'large' },
  Graphite: { brand: '#737373', radius: 'none' },
}

function readable(css: string): string | undefined {
  try {
    return toHex(parseColor(css))
  } catch {
    return undefined
  }
}

function ThemeEditor() {
  const { draft } = usePlaygroundTheme()
  const { mode: resolvedMode, setMode } = useTheme()
  const colors = draft[resolvedMode]?.colors ?? {}
  // The values in force now, read from the page.
  const [current, setCurrent] = React.useState<Record<string, string>>({})
  // After the ThemeProvider above has written them.
  React.useEffect(() => {
    const s = getComputedStyle(document.documentElement)
    setCurrent(Object.fromEntries(Object.entries(colorTokens).map(([k, v]) => [k, s.getPropertyValue(v).trim()])))
  }, [draft, resolvedMode])
  const setColor = (k: ColorToken, v: string | undefined) => {
    const next = { ...colors }
    if (v) next[k] = v
    else delete next[k]
    setDraft({ [resolvedMode]: { ...draft[resolvedMode], colors: next } })
  }
  const { density, ...options } = draft
  const code = `import { createTheme } from '@aurimasniekis/ts-x-ui/theme'\n\nexport const theme = createTheme(${JSON.stringify(options, null, 2).replace(/"(\w+)":/g, '$1:')})`
  const pairs: [string, ColorToken, ColorToken][] = [
    ['Text on canvas', 'text', 'canvas'],
    ['Muted text on a surface', 'textMuted', 'surface'],
    ['Button label', 'textOnAccent', 'accentSolid'],
    ['Accent text on a surface', 'accentText', 'surface'],
  ]
  const { theme } = usePlaygroundTheme()
  return (
    <Page wide>
      <Page.Header title="Theme editor" description="Changes apply to the whole playground at once. Copy the result into your application." actions={<Button onClick={() => setDraft({ ...emptyDraft, brand: undefined, radius: undefined, dark: undefined, light: undefined })}>Reset</Button>} />
      <div className="grid items-start gap-4 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <Card title="Basics" level={2}>
          <div className="flex flex-col gap-(--space-form)">
            <Field label="Start from">
              {(f) => (
                <NativeSelect {...f} defaultValue="" onChange={(e) => setDraft({ brand: undefined, radius: undefined, dark: undefined, light: undefined, ...presets[e.target.value] })}>
                  <option value="" disabled>
                    Choose a preset
                  </option>
                  {Object.keys(presets).map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </NativeSelect>
              )}
            </Field>
            <Field label="Name">{(f) => <Input {...f} value={draft.name} onChange={(e) => setDraft({ name: e.target.value })} />}</Field>
            <Field label="Brand colour" hint="Buttons, selection, focus and navigation follow it">
              {(f) => (
                <div className="flex gap-2">
                  <input type="color" aria-label="Pick the brand colour" value={readable(typeof draft.brand === 'string' ? draft.brand : '') ?? '#338ced'} onChange={(e) => setDraft({ brand: e.target.value })} className="h-(--control-md) w-12 rounded-md border border-default bg-input" />
                  <Input {...f} value={typeof draft.brand === 'string' ? draft.brand : ''} placeholder="#338ced" onChange={(e) => setDraft({ brand: e.target.value || undefined })} />
                </div>
              )}
            </Field>
            <Segmented label="Mode" value={resolvedMode} onValueChange={setMode} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} />
            <Segmented label="Density" value={density} onValueChange={(d) => setDraft({ density: d })} options={[{ value: 'compact', label: 'Compact' }, { value: 'normal', label: 'Normal' }, { value: 'comfortable', label: 'Comfortable' }]} />
            <Segmented label="Corners" value={(draft.radius as string | undefined) ?? 'default'} onValueChange={(r) => setDraft({ radius: r === 'default' ? undefined : (r as Draft['radius']) })} options={[{ value: 'none', label: 'Square' }, { value: 'default', label: 'Normal' }, { value: 'large', label: 'Round' }]} />
          </div>
        </Card>
        <div className="flex min-w-0 flex-col gap-4">
          <Card title="Preview" level={2}>
            <Grid columns="13rem">
              <MetricCard label="Runs" value="1 284" trend={{ direction: 'up', label: '+12 %', good: true }} />
              <div className="flex flex-col items-start gap-3">
                <div className="flex gap-2">
                  <Button variant="primary">Primary</Button>
                  <Button>Secondary</Button>
                </div>
                <div className="flex gap-2">
                  <Badge tone="accent">Accent</Badge>
                  <Badge tone="success">Success</Badge>
                  <Badge tone="danger">Danger</Badge>
                </div>
              </div>
              <Input aria-label="Example" placeholder="Focus me" />
            </Grid>
            <ul className="mt-4 grid gap-1 text-[13px] sm:grid-cols-2">
              {pairs.map(([label, a, b]) => {
                const [x, y] = [readable(current[a] ?? ''), readable(current[b] ?? '')]
                const c = x && y ? contrast(x, y) : 0
                return (
                  <li key={label} className="flex items-center justify-between gap-2">
                    <span className="text-secondary">{label}</span>
                    <Badge tone={c >= 4.5 ? 'success' : 'danger'}>{c.toFixed(1)} : 1</Badge>
                  </li>
                )
              })}
            </ul>
          </Card>
          <Tabs defaultValue="colors">
            <Tabs.List aria-label="Details">
              <Tabs.Trigger value="colors">Colours</Tabs.Trigger>
              <Tabs.Trigger value="ts">createTheme</Tabs.Trigger>
              <Tabs.Trigger value="css">CSS</Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content value="colors" className="pt-4">
              <Notice className="mb-4">These are the {resolvedMode} colours. Switch the mode to change the others.</Notice>
              <Grid columns="15rem" gap={2}>
                {(Object.keys(colorTokens) as ColorToken[]).map((k) => (
                  <label key={k} className="flex items-center gap-2 text-[13px]">
                    <input type="color" value={readable(current[k] ?? '') ?? '#000000'} onChange={(e) => setColor(k, e.target.value)} className="size-7 shrink-0 rounded-sm border border-default bg-input" />
                    <span className="min-w-0 flex-1 truncate">{k}</span>
                    {colors[k] && (
                      <Button size="sm" variant="ghost" onClick={() => setColor(k, undefined)} aria-label={`Reset ${k}`}>
                        Reset
                      </Button>
                    )}
                  </label>
                ))}
              </Grid>
            </Tabs.Content>
            <Tabs.Content value="ts" className="pt-4">
              <CodeBlock caption="theme.ts" code={code} />
            </Tabs.Content>
            <Tabs.Content value="css" className="pt-4">
              <CodeBlock caption="theme.css" code={themeToCSS(theme) || '/* the default theme */'} />
            </Tabs.Content>
          </Tabs>
        </div>
      </div>
    </Page>
  )
}
