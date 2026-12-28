import * as React from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { PasswordInput, SearchInput } from '@aurimasniekis/ts-x-ui'
import { Combobox } from '@aurimasniekis/ts-x-ui/inputs'

const long = 'A text that is much longer than the field it is in, up to its very end and beyond'

/** Fields with a button at their end and a text that reaches it, for the browser tests. */
function FieldEnds() {
  const [query, setQuery] = React.useState(long)
  const [chosen, setChosen] = React.useState<string | null>('long')
  return (
    <div className="flex max-w-80 flex-col gap-4 p-4">
      <PasswordInput aria-label="Password" defaultValue={long} />
      <SearchInput aria-label="Search" value={query} onValueChange={setQuery} />
      <Combobox aria-label="Choice" clearable value={chosen} onValueChange={setChosen} options={[{ value: 'long', label: long }]} />
    </div>
  )
}

export const Route = createFileRoute('/screens/field-ends')({ component: FieldEnds })
