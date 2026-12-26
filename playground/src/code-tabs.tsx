import * as React from 'react'
import { CodeBlock, Skeleton, Tabs } from '@aurimasniekis/ts-x-ui'
import { writeCode } from './code'

/** Shows an example, or the code that makes it. `values` are what the controls say now. */
export function CodeTabs({ id, title, values = {}, children }: { id: string; title: string; values?: Record<string, unknown>; children: React.ReactNode }) {
  return (
    <Tabs defaultValue="preview" className="min-w-0">
      <Tabs.List aria-label={`${title}: view`}>
        <Tabs.Trigger value="preview">Preview</Tabs.Trigger>
        <Tabs.Trigger value="code">Code</Tabs.Trigger>
      </Tabs.List>
      {/* It stays in the page, so that a look at the code does not reset the example. */}
      <Tabs.Content value="preview" forceMount className="data-[state=inactive]:hidden">
        {children}
      </Tabs.Content>
      <Tabs.Content value="code">
        <React.Suspense fallback={<Skeleton className="h-60" />}>
          <Code id={id} values={values} />
        </React.Suspense>
      </Tabs.Content>
    </Tabs>
  )
}

const Code = React.lazy(async () => {
  const { default: code } = await import('virtual:example-code')
  return {
    default: ({ id, values }: { id: string; values: Record<string, unknown> }) => <CodeBlock caption="example.tsx" language="ts" code={writeCode(code[id] ?? [], values).trimEnd()} />,
  }
})
