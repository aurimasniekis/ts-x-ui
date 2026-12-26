import { RangeSetBuilder, type Extension } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { highlightCode, type CodeLanguage, type CodeTokenKind } from '../core/highlight.js'

const kinds: CodeTokenKind[] = ['keyword', 'string', 'number', 'property', 'comment', 'link']
const marks = Object.fromEntries(kinds.map((k) => [k, Decoration.mark({ class: `cm-x-${k}` })])) as Record<CodeTokenKind, Decoration>
const colours = EditorView.theme(Object.fromEntries(kinds.map((k) => [`.cm-x-${k}`, { color: `var(--syntax-${k})` }])))

/** The colours of CodeBlock, for languages without a CodeMirror grammar here. It reads the text again on every change, which its size limit allows. */
export function coloured(language: CodeLanguage): Extension {
  const decorate = (view: EditorView) => {
    const out = new RangeSetBuilder<Decoration>()
    let at = 0
    for (const t of highlightCode(view.state.doc.toString(), language)) {
      if (t.kind && t.text) out.add(at, at + t.text.length, marks[t.kind])
      at += t.text.length
    }
    return out.finish()
  }
  return [
    colours,
    ViewPlugin.fromClass(
      class {
        decorations: DecorationSet
        constructor(view: EditorView) {
          this.decorations = decorate(view)
        }
        update(u: ViewUpdate) {
          if (u.docChanged) this.decorations = decorate(u.view)
        }
      },
      { decorations: (p) => p.decorations },
    ),
  ]
}
