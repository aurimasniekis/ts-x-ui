import * as React from 'react'
import { cn } from '../core/cn.js'
import { useIsMobile } from '../core/platform.js'
import { createPreferences, usePreferenceKey, usePreferences } from '../preferences/index.js'

export interface ResizablePanelProps {
  children: React.ReactNode
  /** Accessible name of the panel. */
  label: string
  /** The panel is on this side of what it is next to; its handle is on the other. */
  side?: 'left' | 'right'
  defaultWidth?: number
  minWidth?: number
  maxWidth?: number
  /** Keeps the width under this name. */
  saveAs?: string
  className?: string
}

/** ResizablePanel is a column whose width the user drags, or changes with the arrow keys on its handle. */
export function ResizablePanel({ children, label, side = 'left', defaultWidth = 280, minWidth = 180, maxWidth = 640, saveAs, className }: ResizablePanelProps) {
  const key = usePreferenceKey(`panel.${saveAs ?? ''}`)
  const store = React.useMemo(() => createPreferences({ key, version: 1, defaults: { width: defaultWidth }, storage: saveAs ? undefined : { load: () => null, save: () => {} } }), [key, defaultWidth, saveAs])
  const stored = usePreferences(store, (s) => s.width)
  const [live, setLive] = React.useState<number>()
  const drag = React.useRef<{ x: number; width: number } | null>(null)
  const clamp = (w: number) => Math.round(Math.min(maxWidth, Math.max(minWidth, w)))
  const width = clamp(live ?? stored)
  const sign = side === 'left' ? 1 : -1
  const at = (e: React.PointerEvent) => clamp(drag.current!.width + sign * (e.clientX - drag.current!.x))
  const handle = (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- a focusable separator is a widget (ARIA window splitter)
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${label}`}
      aria-valuenow={width}
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- see above
      tabIndex={0}
      className={cn('absolute inset-y-0 z-10 w-2 cursor-col-resize touch-none after:absolute after:inset-y-0 after:left-1/2 after:w-px after:bg-transparent after:transition-colors hover:after:bg-accent focus-visible:outline-none focus-visible:after:w-0.5 focus-visible:after:bg-accent', side === 'left' ? '-right-1' : '-left-1')}
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, width }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => drag.current && setLive(at(e))}
      onPointerUp={(e) => {
        if (!drag.current) return
        store.set({ width: at(e) })
        drag.current = null
        setLive(undefined)
      }}
      onPointerCancel={() => {
        drag.current = null
        setLive(undefined)
      }}
      onDoubleClick={() => store.reset()}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -16 * sign, ArrowRight: 16 * sign }[e.key]
        if (step === undefined && e.key !== 'Home') return
        e.preventDefault()
        store.set({ width: step === undefined ? defaultWidth : clamp(width + step) })
      }}
    />
  )
  return (
    <section aria-label={label} className={cn('relative shrink-0', className)} style={{ width }}>
      <div className="h-full overflow-y-auto">{children}</div>
      {handle}
    </section>
  )
}

export interface SplitLayoutProps {
  list: React.ReactNode
  /** undefined shows `placeholder`; on phones the list. */
  detail?: React.ReactNode
  placeholder?: React.ReactNode
  listLabel: string
  detailLabel: string
  listWidth?: number
  saveAs?: string
  className?: string
}

/** List and detail side by side; phones show one of the two. Both scroll on their own. */
export function SplitLayout({ list, detail, placeholder, listLabel, detailLabel, listWidth = 360, saveAs, className }: SplitLayoutProps) {
  const mobile = useIsMobile()
  if (mobile) return <div className={className}>{detail ?? list}</div>
  return (
    <div data-fill="" className={cn('flex h-[calc(100dvh-var(--shell-top,0px))] min-h-0', className)}>
      <ResizablePanel label={listLabel} defaultWidth={listWidth} minWidth={240} saveAs={saveAs} className="border-r border-subtle">
        {list}
      </ResizablePanel>
      <section aria-label={detailLabel} className="min-w-0 flex-1 overflow-y-auto">
        {detail ?? placeholder}
      </section>
    </div>
  )
}

/** Up to three resizable columns: explorer, work area and inspector. The outer ones leave on narrow screens. */
export function WorkspaceLayout({ explorer, children, inspector, saveAs = 'workspace', className }: { explorer?: React.ReactNode; children: React.ReactNode; inspector?: React.ReactNode; saveAs?: string; className?: string }) {
  return (
    <div data-fill="" className={cn('flex h-[calc(100dvh-var(--shell-top,0px))] min-h-0 max-md:[[data-bottom-bar]>&]:h-[calc(100dvh-var(--shell-top,0px)-var(--tabbar-height)-var(--shell-above-tabs,0px)-env(safe-area-inset-bottom))]', className)}>
      {explorer && (
        <ResizablePanel label="Explorer" saveAs={`${saveAs}.explorer`} className="border-r border-subtle bg-sidebar max-md:hidden">
          {explorer}
        </ResizablePanel>
      )}
      <div className="min-w-0 flex-1 overflow-y-auto">{children}</div>
      {inspector && (
        <ResizablePanel label="Inspector" side="right" defaultWidth={340} saveAs={`${saveAs}.inspector`} className="border-l border-subtle bg-surface max-lg:hidden">
          {inspector}
        </ResizablePanel>
      )}
    </div>
  )
}
