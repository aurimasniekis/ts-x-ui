import * as React from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EditorView } from '@codemirror/view'
import { expect, it, vi } from 'vitest'
import { CodeEditor, JSONEditor, MarkdownEditor } from './index.js'

// jsdom has no layout, which CodeMirror measures.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList

const viewOf = (name: string) => EditorView.findFromDOM(screen.getByRole('textbox', { name, hidden: true }))!
const type = (name: string, text: string) => act(() => viewOf(name).dispatch({ changes: { from: 0, to: viewOf(name).state.doc.length, insert: text } }))

it('CodeEditor reports changes and follows its value', () => {
  const change = vi.fn()
  const { rerender } = render(<CodeEditor label="Code" value="a" onChange={change} />)
  type('Code', 'b')
  expect(change).toHaveBeenLastCalledWith('b')
  rerender(<CodeEditor label="Code" value="c" onChange={change} readOnly />)
  expect(viewOf('Code').state.doc.toString()).toBe('c')
  expect(viewOf('Code').state.readOnly).toBe(true)
})

it('JSONEditor keeps the last valid value while the text is broken', () => {
  const seen = vi.fn()
  function Demo() {
    const [v, setV] = React.useState<unknown>({ a: 1 })
    return <JSONEditor label="Data" value={v} onValueChange={(x, error) => (seen(x, error), setV(x))} />
  }
  render(<Demo />)
  type('Data', '{"a":')
  expect(seen).toHaveBeenLastCalledWith({ a: 1 }, expect.any(String))
  expect(viewOf('Data').state.doc.toString()).toBe('{"a":')
  expect(screen.getByRole('status')).toHaveTextContent('Not valid JSON')
  type('Data', '{"a":2}')
  expect(seen).toHaveBeenLastCalledWith({ a: 2 }, undefined)
})

it('MarkdownEditor previews, without raw HTML and remote images', async () => {
  const user = userEvent.setup()
  render(<MarkdownEditor label="Notes" value={'# Hi\n\n<script>x</script>\n\n![pic](https://example.com/a.png)'} onChange={() => {}} />)
  await user.click(screen.getByRole('radio', { name: 'Preview' }))
  expect(await screen.findByRole('heading', { name: 'Hi' })).toBeInTheDocument()
  expect(document.querySelector('script, img')).toBeNull()
  expect(screen.getByRole('link', { name: 'pic' })).toHaveAttribute('rel', expect.stringContaining('noopener'))
})
