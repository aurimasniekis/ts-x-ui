import { closestCorners, DndContext, DragOverlay, useDroppable, type DragEndEvent, type DragOverEvent } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowRightLeft } from 'lucide-react'
import * as React from 'react'
import { IconButton } from '../components/button.js'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../components/menu.js'
import { cn } from '../core/cn.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { columnOf, place, type Placement } from './move.js'
import { useDragSensors } from './sensors.js'

export interface BoardColumn<T> {
  id: string
  title: string
  /** Before the title, such as a dot or an icon. */
  icon?: React.ReactNode
  cards: readonly T[]
  /** Cards can not be dropped here. */
  locked?: boolean
}

export interface BoardMove<T> {
  card: T
  from: string
  to: string
  /** Its place in the column it was dropped into. */
  index: number
}

export type BoardPart = 'root' | 'column' | 'columnHeader' | 'columnTitle' | 'cards' | 'card'

export interface BoardProps<T> extends Customizable<BoardPart> {
  columns: readonly BoardColumn<T>[]
  cardId: (card: T) => string
  /** The name of a card, for its menu and for what is announced. */
  cardLabel: (card: T) => string
  renderCard: (card: T) => React.ReactNode
  /** Without it cards can not be moved. The board shows the move at once, until `columns` change; when a returned promise fails, the card goes back. */
  onMove?: (move: BoardMove<T>) => unknown
  /** Under the cards of a column, such as a button for a new one. */
  renderFooter?: (column: BoardColumn<T>) => React.ReactNode
  /** Accessible name. */
  label: string
  className?: string
}

const COLUMN = 'column:'
const placementOf = <T,>(columns: readonly BoardColumn<T>[], id: (c: T) => string): Placement => Object.fromEntries(columns.map((c) => [c.id, c.cards.map(id)]))

/**
 * Board has cards in columns that are moved by mouse, by a long press, with
 * the keyboard, or from the menu of a card, which needs no dragging.
 */
export function Board<T>(given: BoardProps<T>) {
  const [custom, { columns, cardId, cardLabel, renderCard, onMove, renderFooter, label }] = splitParts(useComponentProps('Board', given as unknown as BoardProps<unknown>)) as unknown as [Customizable<BoardPart>, BoardProps<T>]
  const part = useParts<BoardPart, object>('Board', custom)
  const sensors = useDragSensors()
  const [seen, setSeen] = React.useState(columns)
  const [placement, setPlacement] = React.useState(() => placementOf(columns, cardId))
  const [active, setActive] = React.useState<string>()
  if (seen !== columns && !active) {
    setSeen(columns)
    setPlacement(placementOf(columns, cardId))
  }
  const cards = new Map(columns.flatMap((c) => c.cards.map((x) => [cardId(x), x] as const)))
  const from = active === undefined ? undefined : columns.find((c) => c.cards.some((x) => cardId(x) === active))?.id
  const movable = !!onMove
  const targets = columns.filter((c) => !c.locked)

  const over = (id: string | number) => (String(id).startsWith(COLUMN) ? String(id).slice(COLUMN.length) : columnOf(placement, String(id)))
  const nameOf = (id: string | number) => (cards.has(String(id)) ? cardLabel(cards.get(String(id))!) : 'The card')
  const titleOf = (id?: string) => columns.find((c) => c.id === id)?.title ?? 'the board'
  const reset = () => setPlacement(placementOf(columns, cardId))

  const move = (id: string, start: string, to: string, index: number) => {
    const card = cards.get(id)
    if (card === undefined) return
    const next = place(placement, id, to, index)
    setPlacement(next)
    const at = next[to]!.indexOf(id)
    if (start === to && columns.find((c) => c.id === to)!.cards.findIndex((c) => cardId(c) === id) === at) return
    void Promise.resolve(onMove?.({ card, from: start, to, index: at })).catch(reset)
  }

  const onDragOver = ({ active: a, over: o }: DragOverEvent) => {
    const to = o && over(o.id)
    if (!to || to === columnOf(placement, String(a.id)) || (to !== from && columns.find((c) => c.id === to)?.locked)) return
    const at = placement[to]!.indexOf(String(o.id))
    setPlacement(place(placement, String(a.id), to, at < 0 ? placement[to]!.length : at))
  }
  const onDragEnd = ({ active: a, over: o }: DragEndEvent) => {
    const start = from
    setActive(undefined)
    const to = columnOf(placement, String(a.id))
    if (!o || !start || !to) return reset()
    const at = placement[to]!.indexOf(String(o.id))
    move(String(a.id), start, to, at < 0 ? placement[to]!.indexOf(String(a.id)) : at)
  }

  const card = (id: string, column: string, overlay = false) => {
    const c = cards.get(id)
    if (c === undefined) return null
    const others = targets.filter((t) => t.id !== column)
    return part(
      'card',
      'div',
      { className: cn('group/card relative rounded-lg border border-card-line bg-card p-3', overlay && 'cursor-grabbing shadow-lg', !overlay && id === active && 'opacity-40') },
      <div key="content" className={cn(movable && 'pr-7')}>
        {renderCard(c)}
      </div>,
      movable && others.length > 0 ? (
        <DropdownMenu key="move">
          <DropdownMenuTrigger asChild>
            <IconButton label={`Move ${cardLabel(c)} to…`} icon={<ArrowRightLeft />} size="icon-sm" className="absolute top-1.5 right-1.5 text-muted" onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {others.map((t) => (
              <DropdownMenuItem key={t.id} onSelect={() => move(id, column, t.id, placement[t.id]!.length)}>
                {t.icon} {t.title}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null,
    )
  }

  const root = part(
    'root',
    'div',
    { role: 'region', 'aria-label': label, tabIndex: 0, className: 'flex snap-x snap-mandatory items-start gap-3 overflow-x-auto pb-3 -outline-offset-2 md:snap-none' },
    ...columns.map((c) => {
      const ids = placement[c.id] ?? []
      return part(
        'column',
        'section',
        { key: c.id, 'aria-label': c.title, className: 'flex w-72 max-w-[85%] shrink-0 snap-start flex-col rounded-xl border border-subtle bg-surface/60' },
        part(
          'columnHeader',
          'header',
          { key: 'header', className: 'flex h-11 items-center gap-2 px-3' },
          c.icon,
          part('columnTitle', 'h2', { key: 'title', className: 'min-w-0 flex-1 truncate text-section text-primary' }, c.title),
          <span key="count" className="tabular rounded-full bg-elevated px-1.5 font-mono text-micro leading-5 text-secondary">
            {ids.length}
            <span className="sr-only">{ids.length === 1 ? ' card' : ' cards'}</span>
          </span>,
        ),
        <Drop key="cards" id={COLUMN + c.id} disabled={!movable || c.locked} part={part}>
          <SortableContext id={c.id} items={[...ids]} strategy={verticalListSortingStrategy} disabled={!movable}>
            {ids.map((id) => (
              <Sortable key={id} id={id} label={nameOf(id)} disabled={!movable}>
                {card(id, c.id)}
              </Sortable>
            ))}
          </SortableContext>
          {ids.length === 0 && <p className="flex h-16 items-center justify-center rounded-md border border-dashed border-default text-meta font-normal text-muted">{movable && !c.locked ? 'Drop cards here' : 'Nothing here'}</p>}
          {renderFooter?.(c)}
        </Drop>,
      )
    }),
  )

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={({ active: a }) => setActive(String(a.id))}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setActive(undefined)
        reset()
      }}
      accessibility={{
        screenReaderInstructions: { draggable: 'Press Space to pick the card up, the arrow keys to move it between places and columns, Space to drop it, and Escape to cancel.' },
        announcements: {
          onDragStart: ({ active: a }) => `Picked up ${nameOf(a.id)} in ${titleOf(columnOf(placement, String(a.id)))}.`,
          onDragOver: ({ active: a, over: o }) => (o ? `${nameOf(a.id)} is over ${titleOf(over(o.id))}.` : undefined),
          onDragEnd: ({ active: a, over: o }) => (o ? `${nameOf(a.id)} was dropped in ${titleOf(over(o.id))}.` : `${nameOf(a.id)} was not moved.`),
          onDragCancel: ({ active: a }) => `Moving ${nameOf(a.id)} was cancelled.`,
        },
      }}
    >
      {root}
      <DragOverlay>{active === undefined ? null : card(active, '', true)}</DragOverlay>
    </DndContext>
  )
}

function Drop({ id, disabled, part, children }: { id: string; disabled?: boolean; part: ReturnType<typeof useParts<BoardPart, object>>; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled })
  return part('cards', 'div', { ref: setNodeRef, className: cn('flex min-h-24 flex-1 flex-col gap-2 rounded-b-xl px-2 pb-2 transition-colors', isOver && 'bg-accent-soft') }, children)
}

/** The whole card drags with a pointer. The keyboard has a handle that shows on focus, so that links in the card are not inside a button. */
function Sortable({ id, label, disabled, children }: { id: string; label: string; disabled?: boolean; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition } = useSortable({ id, disabled })
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} {...listeners} className={cn('relative rounded-lg [touch-action:manipulation] motion-reduce:transition-none', !disabled && 'cursor-grab')}>
      {children}
      {!disabled && (
        <button ref={setActivatorNodeRef} type="button" {...attributes} className="sr-only rounded-md bg-elevated px-2 text-meta text-primary shadow-md focus-visible:not-sr-only focus-visible:absolute focus-visible:right-2 focus-visible:bottom-2 focus-visible:z-10 focus-visible:h-7">
          Move<span className="sr-only"> {label}</span>
        </button>
      )}
    </div>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Board: ComponentTheme<BoardProps<unknown>, BoardPart>
  }
}
