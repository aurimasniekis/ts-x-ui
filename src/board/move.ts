/** Ids of the cards by column. */
export type Placement = Readonly<Record<string, readonly string[]>>

export const columnOf = (p: Placement, id: string) => Object.keys(p).find((k) => p[k]!.includes(id))

/** place takes a card out of its column and puts it into another, or the same, at an index. */
export function place(p: Placement, id: string, column: string, index: number): Placement {
  const out: Record<string, readonly string[]> = {}
  for (const k of Object.keys(p)) out[k] = p[k]!.filter((x) => x !== id)
  const to = [...(out[column] ?? [])]
  to.splice(Math.max(0, Math.min(index, to.length)), 0, id)
  out[column] = to
  return out
}
