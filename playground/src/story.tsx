import * as React from 'react'
import { Card, Field, Label, Input, NativeSelect, NumberInput, Switch } from '@aurimasniekis/ts-x-ui'
import { CodeTabs } from './code-tabs'

export type Control = { type: 'boolean'; default: boolean } | { type: 'select'; options: readonly string[]; default: string } | { type: 'text'; default: string } | { type: 'number'; default: number }
type Value<C> = C extends { type: 'boolean' } ? boolean : C extends { type: 'number' } ? number : C extends { type: 'select'; options: readonly (infer O)[] } ? O : string

export interface Story {
  id: string
  group: string
  title: string
  description: string
  /** Where it is imported from. */
  from?: string
  controls?: Record<string, Control>
  render: (values: never) => React.ReactNode
}

/** story keeps the types of the controls for render. */
export function story<const C extends Record<string, Control>>(s: Omit<Story, 'controls' | 'render'> & { controls?: C; render: (values: { [K in keyof C]: Value<C[K]> }) => React.ReactNode }): Story {
  return s as unknown as Story
}

export const variants = <const O extends readonly string[]>(options: O, def: O[number] = options[0]!) => ({ type: 'select', options, default: def }) as { type: 'select'; options: O; default: string }
export const bool = (def = false) => ({ type: 'boolean', default: def }) as const
export const text = (def: string) => ({ type: 'text', default: def }) as const
export const number = (def: number) => ({ type: 'number', default: def }) as const

export function StoryView({ story: s }: { story: Story }) {
  const controls = Object.entries(s.controls ?? {})
  const [values, setValues] = React.useState<Record<string, unknown>>(() => Object.fromEntries(controls.map(([k, c]) => [k, c.default])))
  const set = (k: string, v: unknown) => setValues((old) => ({ ...old, [k]: v }))
  const Render = s.render as unknown as (v: Record<string, unknown>) => React.ReactNode
  return (
    <div className={controls.length ? 'grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_16rem]' : ''}>
      <CodeTabs id={s.id} title={s.title} values={values}>
        <div data-testid="stage" className="min-w-0 rounded-lg border border-subtle bg-canvas p-5">
          <Render {...values} />
        </div>
      </CodeTabs>
      {controls.length > 0 && (
        <Card title="Controls" level={2}>
          <div className="flex flex-col gap-3">
            {controls.map(([name, c]) =>
              c.type === 'boolean' ? (
                <div key={name} className="flex items-center justify-between gap-3">
                  <Label htmlFor={`control-${name}`}>{name}</Label>
                  <Switch id={`control-${name}`} checked={values[name] as boolean} onCheckedChange={(v) => set(name, v)} />
                </div>
              ) : (
                <Field key={name} label={name}>
                  {(f) =>
                    c.type === 'select' ? (
                      <NativeSelect {...f} value={values[name] as string} onChange={(e) => set(name, e.target.value)}>
                        {c.options.map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </NativeSelect>
                    ) : c.type === 'number' ? (
                      <NumberInput {...f} value={values[name] as number} onValueChange={(v) => set(name, v ?? 0)} />
                    ) : (
                      <Input {...f} value={values[name] as string} onChange={(e) => set(name, e.target.value)} />
                    )
                  }
                </Field>
              ),
            )}
          </div>
        </Card>
      )}
    </div>
  )
}

export const Row = ({ children }: { children: React.ReactNode }) => <div className="flex flex-wrap items-center gap-3">{children}</div>
export const Stack = ({ children }: { children: React.ReactNode }) => <div className="flex max-w-xl flex-col gap-5">{children}</div>
