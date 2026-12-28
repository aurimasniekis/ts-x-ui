import wasm from 'ghostty-web/ghostty-vt.wasm?url'
import { setTerminalWasm, type TerminalSink, type TerminalSource } from '@aurimasniekis/ts-x-ui/terminal'

setTerminalWasm(wasm)

const E = '\u001b['
const step = (n: number, text: string) => `${E}36m[${n}/4]${E}0m ${text}\r\n`

/** A recorded build, as `asciinema rec` writes it. */
export const recording = [
  { version: 2, width: 92, height: 18, title: 'Build' },
  [0.2, 'o', `${E}32mharbour@build${E}0m:${E}34m~/app${E}0m$ `],
  ...[...'docker build -t harbour .'].map((c, i) => [0.6 + i * 0.06, 'o', c]),
  [2.4, 'o', '\r\n'],
  [2.5, 'm', 'Build'],
  [2.6, 'o', step(1, 'FROM golang:1.27')],
  [3.4, 'o', step(2, 'COPY . .')],
  [3.8, 'o', step(3, 'RUN go build ./cmd/harbour')],
  ...Array.from({ length: 21 }, (_, i) => [4 + i * 0.12, 'o', `\r      compiling ${E}33m${'█'.repeat(i)}${'░'.repeat(20 - i)}${E}0m ${i * 5}%`]),
  [7, 'o', '\r\n'],
  [19, 'm', 'Tests'],
  [19.1, 'o', step(4, 'RUN go test ./...')],
  [20, 'o', `      ${E}32mok${E}0m   harbour/internal/store   0.412s\r\n`],
  [20.7, 'o', `      ${E}32mok${E}0m   harbour/internal/httpapi 1.038s\r\n`],
  [21.3, 'o', `      ${E}33m?${E}0m    harbour/cmd/harbour      no test files\r\n`],
  [22, 'o', `\r\n${E}1;32mBuilt harbour:latest${E}0m in 19.4 s\r\n`],
  [22.4, 'x', '0'],
]
  .map((l) => JSON.stringify(l))
  .join('\n')

const prompt = `${E}32mroot@web-1${E}0m:${E}34m/app${E}0m# `
const answers: Record<string, string> = {
  help: 'Try: ls, whoami, uptime, clear',
  ls: `${E}34mbin${E}0m  config.yaml  ${E}34mdata${E}0m  ${E}32mharbour${E}0m`,
  whoami: 'root',
  uptime: ' 09:30:00 up 12 days,  3:14,  load average: 0.08, 0.03, 0.01',
}

/** A shell in a container that is not there. `input` goes to it, output comes out of the source. */
export function fakeShell(): { source: TerminalSource; input: (data: string) => void } {
  let sink: TerminalSink | undefined
  let line = ''
  const write = (data: string) => sink?.push([{ at: 0, type: 'output', data }])
  return {
    source: (s) => {
      sink = s
      s.start({ cols: 80, rows: 14 })
      s.status('live')
      write(`Connected to ${E}1mweb-1${E}0m. Type ${E}36mhelp${E}0m.\r\n${prompt}`)
      return () => void (sink = undefined)
    },
    input: (data) => {
      for (const c of data) {
        if (c === '\r') {
          const cmd = line.trim()
          line = ''
          // `stty cols` changes the width, as a resized shell would.
          const cols = Number(/^stty cols (\d+)$/.exec(cmd)?.[1])
          if (cols) sink?.push([{ at: 0, type: 'resize', cols, rows: 14 }])
          write(cmd === 'clear' ? `${E}2J${E}H${prompt}` : `\r\n${cmd && !cols ? `${answers[cmd] ?? `sh: ${cmd}: not found`}\r\n` : ''}${prompt}`)
        } else if (c === '\u007f') {
          if (line) write('\b \b')
          line = line.slice(0, -1)
        } else if (c >= ' ') {
          line += c
          write(c)
        }
      }
    },
  }
}
