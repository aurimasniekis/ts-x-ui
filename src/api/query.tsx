import * as React from 'react'
import { QueryClient, type InfiniteData, type UseInfiniteQueryResult, type UseQueryResult } from '@tanstack/react-query'
import { Button } from '../components/button.js'
import { ErrorState, Skeleton } from '../components/feedback.js'
import { ApiError } from './client.js'

/** createQueryClient has the defaults the applications share: no retry of what the server refused, and data that stays fresh for 30 s. */
export function createQueryClient(config: ConstructorParameters<typeof QueryClient>[0] = {}): QueryClient {
  return new QueryClient({
    ...config,
    defaultOptions: {
      ...config.defaultOptions,
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: (failures, e) => failures < 2 && (!(e instanceof ApiError) || e.status === 0 || e.status >= 500),
        ...config.defaultOptions?.queries,
      },
    },
  })
}

/** A page of a list with a cursor, as the server answers. */
export interface CursorPage<T> {
  items: T[] | null
  next_cursor?: string
}

/** cursorPaging are the options every infinite query over CursorPage shares. */
export const cursorPaging = {
  initialPageParam: undefined as string | undefined,
  getNextPageParam: (last: { next_cursor?: string }): string | undefined => last.next_cursor || undefined,
}

export const flatPages = <T,>(data: InfiniteData<CursorPage<T>> | undefined): T[] | undefined => data?.pages.flatMap((p) => p.items ?? [])

export interface QueryBoundaryProps<T> {
  query: Pick<UseQueryResult<T>, 'data' | 'error' | 'isError' | 'refetch'>
  /** Title of the error, such as "The users could not be loaded". */
  title?: string
  loading?: React.ReactNode
  empty?: React.ReactNode
  isEmpty?: (data: T) => boolean
  children: (data: T) => React.ReactNode
}

/** QueryBoundary shows loading, error with a retry, empty or the data. Data that is there stays while it is fetched again. */
export function QueryBoundary<T>({ query, title, loading = <Skeleton className="h-24 rounded-lg" />, empty, isEmpty = (d) => Array.isArray(d) && d.length === 0, children }: QueryBoundaryProps<T>) {
  if (query.data === undefined) return query.isError ? <ErrorState title={title} error={query.error} onRetry={() => void query.refetch()} /> : <>{loading}</>
  if (empty !== undefined && isEmpty(query.data)) return <>{empty}</>
  return <>{children(query.data)}</>
}

/** LoadMore is the button below a list with a cursor. */
export function LoadMore({ query, children = 'Load more', className }: { query: Pick<UseInfiniteQueryResult, 'hasNextPage' | 'isFetchingNextPage' | 'fetchNextPage'>; children?: React.ReactNode; className?: string }) {
  if (!query.hasNextPage) return null
  return (
    <Button className={className ?? 'mx-auto'} loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
      {children}
    </Button>
  )
}
