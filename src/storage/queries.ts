import { queryOptions } from '@tanstack/react-query'
import type { BaseClient } from '../api/client.js'

/** StorageCategory is one kind of data the server keeps. */
export interface StorageCategory {
  id: string
  label: string
  description: string
  count: number
  bytes: number
  oldest_at?: string
  /** Old entries can be removed. */
  cleanable: boolean
}

export interface StorageReport {
  database: { size_bytes: number; wal_bytes: number }
  disk: { total_bytes: number; free_bytes: number }
  categories: StorageCategory[] | null
  checked_at: string
}

export const storageQuery = (client: BaseClient) => queryOptions({ queryKey: ['storage'], queryFn: ({ signal }) => client.request<StorageReport>('/storage', { signal }) })
