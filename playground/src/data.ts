export interface Run {
  id: string
  agent: string
  status: 'done' | 'failed' | 'running'
  tokens: number
  started: string
}
const agents = ['reviewer', 'librarian', 'gardener', 'translator']
/** The same rows every time, so pictures do not change. */
export const runs: Run[] = Array.from({ length: 48 }, (_, i) => ({
  id: `run-${String(i + 1).padStart(3, '0')}`,
  agent: agents[i % 4]!,
  status: i % 9 === 0 ? 'running' : i % 7 === 0 ? 'failed' : 'done',
  tokens: 1200 + ((i * 7919) % 40_000),
  started: new Date(Date.UTC(2026, 0, 5, 8, 0) + i * 3_600_000).toISOString(),
}))
export const statusTone = { done: 'success', failed: 'danger', running: 'accent' } as const
