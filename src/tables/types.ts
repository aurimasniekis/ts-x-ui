import type * as React from 'react'

export interface Column<T> {
  id: string
  header: React.ReactNode
  /** Name in menus and on phones' cards, when the header is not plain text. */
  label?: string
  cell: (row: T) => React.ReactNode
  /** What the column sorts, searches, filters and sums by. Default: the row's property with the column's id. */
  value?: (row: T) => unknown
  sortable?: boolean
  /** Orders rows itself, in the client mode; ascending. */
  compare?: (a: T, b: T) => number
  /** Decides whether a row passes this column's filter, in the client mode. */
  filter?: (row: T, wanted: unknown) => boolean
  /** false leaves the column out of the search, in the client mode. Columns that only filter are left out unless this is true. */
  searchable?: boolean
  align?: 'left' | 'center' | 'right'
  /** CSS width, such as '8rem'. Columns without one share the rest. */
  width?: string
  /** Least width while resizing, in px (default 60). */
  minWidth?: number
  /** Hide below this screen width. */
  from?: 'sm' | 'md' | 'lg' | 'xl'
  className?: string
  headerClassName?: string
  /** false: the column can be neither hidden nor moved. */
  hideable?: boolean
  /** Not shown until a person switches it on in the columns menu. Not with `hideable: false`: nobody could switch it on. */
  defaultHidden?: boolean
  /** Never shown, and not in the columns menu: it is there to filter by. Its `cell` is not called, so `() => null` will do. */
  filterOnly?: boolean
  resizable?: boolean
  pin?: 'start' | 'end'
  /** This cell names the row (a row header for screen readers). */
  rowHeader?: boolean
  /** Below the column: an aggregate of its values, or anything made from the rows. */
  footer?: 'sum' | 'average' | 'min' | 'max' | 'count' | ((rows: T[]) => React.ReactNode)
  /** Writes the aggregate, or the value on a card. */
  format?: (value: number) => React.ReactNode
}

/** Sort is a column and direction. */
export interface Sort {
  id: string
  desc: boolean
}

/** Wanted values by column id. undefined, '' and [] are no filter. */
export type Filters = Record<string, unknown>

export interface Page {
  /** From 0. */
  index: number
  size: number
}

/** ColumnLayout is what a person changed about the columns. */
export interface ColumnLayout {
  /** Shown or hidden, where it differs from the default. */
  visible: Record<string, boolean>
  /** Ids in order; columns that are not named follow in their own order. */
  order: string[]
  /** Widths in px. */
  widths: Record<string, number>
  /**
   * Room in px that a resize left empty after the last column (before those at
   * the end that are pinned there), and that is not spread over the columns. In
   * a wider area the columns and this room grow together.
   */
  spareWidth?: number
  pinned: Record<string, 'start' | 'end' | false>
}

export interface RowAction {
  label: string
  icon?: React.ReactNode
  onSelect: () => void
  destructive?: boolean
  disabled?: boolean
  shortcut?: string
  /** A line above this action. */
  separated?: boolean
}

export const isEmptyFilter = (v: unknown): boolean => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)

export const columnName = (c: { id: string; label?: string; header: unknown }): string => c.label ?? (typeof c.header === 'string' && c.header ? c.header : c.id)
