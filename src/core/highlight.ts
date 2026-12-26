export type CodeLanguage = 'json' | 'yaml' | 'hcl' | 'shell' | 'http' | 'css' | 'ts'
export type CodeTokenKind = 'keyword' | 'string' | 'number' | 'property' | 'comment' | 'link'
export interface CodeToken {
  /** Undefined for text without a colour of its own. */
  kind?: CodeTokenKind
  text: string
}

type Rule = readonly [CodeTokenKind | undefined, RegExp]

const doubleQuoted = /"(?:\\[^]|[^"\\\n])*"?/y
// Not an apostrophe.
const singleQuoted = /(?<!\w)'(?:\\[^]|[^'\\\n])*'?/y
const number = /-?\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?\b/y
const hash = /(?<![^\s])#.*/y
const slashes = /\/\/.*|\/\*[^]*?(?:\*\/|$)/y
// Whole words are taken at once, so that no rule matches in the middle of one.
const word: Rule = [undefined, /[\w$]+|\s+/y]

// The first rule that matches at a position wins.
const languages: Record<CodeLanguage, readonly Rule[]> = {
  json: [['comment', slashes], ['property', /"(?:\\[^]|[^"\\\n])*"(?=\s*:)/y], ['string', doubleQuoted], ['number', number], ['keyword', /\b(?:true|false|null)\b/y], word],
  yaml: [
    ['comment', hash],
    ['property', /(?<=^[ \t]*(?:- +){0,4})[\w./-]+(?=:(?:\s|$))/my],
    ['string', doubleQuoted],
    ['string', singleQuoted],
    ['keyword', /\b(?:true|false|null)\b/y],
    ['number', number],
    word,
  ],
  hcl: [
    ['comment', hash],
    ['comment', slashes],
    ['string', doubleQuoted],
    ['keyword', /\b(?:true|false|null|for|in|if)\b/y],
    ['property', /[\w-]+(?=\s*=(?![=>]))/y],
    ['keyword', /(?<=^[ \t]*)[\w-]+(?=[ \t]+["{])/my],
    ['link', /[\w-]+(?=\()|\b(?:string|number|bool|any|list|set|map|object|tuple)\b/y],
    ['number', number],
    [undefined, /[\w-]+|\s+/y],
  ],
  shell: [
    ['comment', hash],
    ['string', doubleQuoted],
    ['string', /'[^']*'?/y],
    ['number', /\$(?:\w+|\{[^}\n]*\}?)/y],
    ['property', /(?<=\s)--?[A-Za-z][\w-]*/y],
    // The first word of a command, but not of a line that continues one.
    ['keyword', /(?<=(?:^|(?<!\\)\n|&&|\|\|?|;)[ \t]*)[\w./-]+(?![\w=])/y],
    [undefined, /[\w./:@-]+|\s+/y],
  ],
  http: [['property', /^[\w-]+(?=:)/my], ['string', /(?<=^[\w-]+:).+/my], word],
  css: [['comment', slashes], ['string', doubleQuoted], ['string', singleQuoted], ['keyword', /@[\w-]+/y], ['property', /[\w-]+(?=\s*:\s)/y], ['number', /#[\da-fA-F]{3,8}\b|-?(?:\d*\.)?\d+(?:%|[a-z]+)?/y], [undefined, /[\w-]+|\s+/y]],
  ts: [
    ['comment', slashes],
    ['string', doubleQuoted],
    ['string', singleQuoted],
    ['string', /`(?:\\[^]|[^`\\])*`?/y],
    // JSX: tags and attributes.
    ['link', /(?<=<\/?)[A-Za-z][\w.]*/y],
    ['property', /(?<![\w-])[\w-]+(?==["{])/y],
    ['keyword', /(?<!\.)\b(?:import|export|from|default|const|let|var|function|return|if|else|for|of|in|while|new|class|extends|type|interface|as|async|await|try|catch|finally|throw|typeof|satisfies|true|false|null|undefined)\b/y],
    ['property', /[\w$]+(?=\??:)/y],
    ['link', /[\w$]+(?=\()/y],
    ['number', number],
    word,
  ],
}

const aliases: Record<string, CodeLanguage> = { jsonc: 'json', yml: 'yaml', tf: 'hcl', terraform: 'hcl', sh: 'shell', bash: 'shell', zsh: 'shell', console: 'shell', js: 'ts', jsx: 'ts', tsx: 'ts', javascript: 'ts', typescript: 'ts' }

/** codeLanguage finds a language by its name or a common short form, such as `tf` or `bash`. */
export function codeLanguage(name: string | undefined): CodeLanguage | undefined {
  const n = name?.toLowerCase() ?? ''
  return Object.hasOwn(languages, n) ? (n as CodeLanguage) : Object.hasOwn(aliases, n) ? aliases[n] : undefined
}

const LIMIT = 50_000

/**
 * highlightCode splits code into coloured pieces; joined they are the code
 * again. It knows enough of each language for samples and configuration, not
 * all of its grammar. Very long code stays plain.
 */
export function highlightCode(code: string, language?: CodeLanguage): CodeToken[] {
  if (!language || code.length > LIMIT) return code ? [{ text: code }] : []
  const out: CodeToken[] = []
  const push = (kind: CodeTokenKind | undefined, text: string) => {
    const last = out.at(-1)
    if (last && last.kind === kind) last.text += text
    else out.push({ kind, text })
  }
  const variables = language === 'hcl' || language === 'shell'
  for (let i = 0; i < code.length; ) {
    let kind: CodeTokenKind | undefined
    let text = code[i]!
    for (const [k, re] of languages[language]) {
      re.lastIndex = i
      const m = re.exec(code)?.[0]
      if (!m) continue
      kind = k
      text = m
      break
    }
    if (variables && kind === 'string' && text[0] === '"') for (const p of text.split(/(\$\{[^}]*\}|\$\w+)/).filter(Boolean)) push(/^\$[\w{]/.test(p) ? 'number' : 'string', p)
    else push(kind, text)
    i += text.length
  }
  return out
}
