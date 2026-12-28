import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import * as React from 'react'
import { cn } from '../core/cn.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { useDragSensors } from './sensors.js'

export type SortableListPart = 'root' | 'item' | 'handle' | 'content'

export interface SortableListProps<T> extends Customizable<SortableListPart> {
  items: readonly T[]
  onReorder: (items: T[]) => void
  itemId: (item: T) => string
  /** The name of an item, for the handle and for what is announced. */
  itemLabel: (item: T) => string
  children: (item: T, index: number) => React.ReactNode
  /** Accessible name of the list. */
  label: string
  disabled?: boolean
  className?: string
}

/** SortableList puts things in order: drag the handle, or press Space on it and use the arrow keys. */
export function SortableList<T>(given: SortableListProps<T>) {
  const [custom, { items, onReorder, itemId, itemLabel, children, label, disabled }] = splitParts(useComponentProps('SortableList', given as unknown as SortableListProps<unknown>)) as unknown as [Customizable<SortableListPart>, SortableListProps<T>]
  const part = useParts<SortableListPart, object>('SortableList', custom)
  const sensors = useDragSensors()
  const ids = items.map(itemId)
  const name = (id: string | number) => {
    const item = items[ids.indexOf(String(id))]
    return item === undefined ? 'It' : itemLabel(item)
  }
  const place = (id: string | number) => ids.indexOf(String(id)) + 1
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && over.id !== active.id) onReorder(arrayMove([...items], place(active.id) - 1, place(over.id) - 1))
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{
        screenReaderInstructions: { draggable: 'Press Space to pick it up, the arrow keys to move it, Space to drop it, and Escape to cancel.' },
        announcements: {
          onDragStart: ({ active }) => `Picked up ${name(active.id)}, position ${place(active.id)} of ${ids.length}.`,
          onDragOver: ({ active, over }) => (over ? `${name(active.id)} is at position ${place(over.id)} of ${ids.length}.` : undefined),
          onDragEnd: ({ active, over }) => (over ? `${name(active.id)} was dropped at position ${place(over.id)}.` : `${name(active.id)} was not moved.`),
          onDragCancel: ({ active }) => `Moving ${name(active.id)} was cancelled.`,
        },
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy} disabled={disabled}>
        {part('root', 'ul', { 'aria-label': label, className: 'flex flex-col gap-1.5' }, ...items.map((item, i) => <Item key={ids[i]} id={ids[i]!} label={itemLabel(item)} disabled={disabled} part={part} content={children(item, i)} />))}
      </SortableContext>
    </DndContext>
  )
}

function Item({ id, label, disabled, part, content }: { id: string; label: string; disabled?: boolean; part: ReturnType<typeof useParts<SortableListPart, object>>; content: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled })
  return part(
    'item',
    'li',
    { ref: setNodeRef, style: { transform: CSS.Translate.toString(transform), transition }, className: cn('flex min-h-10 items-center gap-2 rounded-md border border-subtle bg-surface p-1 pr-3 motion-reduce:transition-none', isDragging && 'relative z-10 border-default bg-elevated shadow-md') },
    disabled
      ? null
      : part(
          'handle',
          'button',
          { key: 'handle', ref: setActivatorNodeRef, type: 'button', ...attributes, ...listeners, 'aria-label': `Move ${label}`, className: 'flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-sm text-muted hover:bg-surface-hover hover:text-primary active:cursor-grabbing pointer-coarse:size-11' },
          <GripVertical className="size-4" strokeWidth={1.75} aria-hidden="true" />,
        ),
    part('content', 'div', { key: 'content', className: cn('min-w-0 flex-1', disabled && 'pl-2') }, content),
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    SortableList: ComponentTheme<SortableListProps<unknown>, SortableListPart>
  }
}
