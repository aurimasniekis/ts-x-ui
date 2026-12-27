import * as React from 'react'
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { announce } from '../core/announce.js'
import { ApiError, errorMessage } from './client.js'
import { SessionUserContext } from './session-user.js'
import { announceUserChanged, userChanged } from './user-changed.js'

export interface AppMutationOptions<V, D> {
  mutationFn: (vars: V) => Promise<D>
  /** Query key prefixes to fetch again after success. */
  invalidate?: QueryKey[]
  /** Announced once the server confirmed. */
  success?: string | ((data: D, vars: V) => string)
  /** The caller shows errors itself, next to the form. */
  silentErrors?: boolean
  onSuccess?: (data: D, vars: V) => void
  onError?: (error: Error, vars: V) => void
  /** The result holds a secret that is shown once: drop it from the cache. */
  forget?: boolean
}

/** Runs a request, and may repeat it, for example after asking for the password. */
export type MutationGuard = <T>(run: () => Promise<T>) => Promise<T>

/** The guard of every useAppMutation below. AuthProvider sets one that asks for a fresh sign-in. */
export const MutationGuardContext = React.createContext<MutationGuard>((run) => run())

/** useAppMutation is useMutation with an announcement and invalidation. */
export function useAppMutation<V = void, D = unknown>(o: AppMutationOptions<V, D>) {
  const qc = useQueryClient()
  const guard = React.useContext(MutationGuardContext)
  const sessionUser = React.useContext(SessionUserContext)
  // For whom each run was asked: one paused while offline starts later.
  const askedBy = React.useRef(new WeakMap<object, string>())
  return useMutation<D, Error, V>({
    gcTime: o.forget ? 0 : undefined,
    onMutate: (_, run) => {
      const user = sessionUser()
      if (user !== undefined) askedBy.current.set(run, user)
    },
    mutationFn: (v, run) => {
      const user = askedBy.current.get(run)
      if (user !== undefined && user !== sessionUser()) return Promise.reject(userChanged())
      return guard(() => o.mutationFn(v))
    },
    onSuccess: async (data, vars) => {
      await Promise.all((o.invalidate ?? []).map((queryKey) => qc.invalidateQueries({ queryKey })))
      if (o.success) announce(typeof o.success === 'function' ? o.success(data, vars) : o.success, 'success')
      o.onSuccess?.(data, vars)
    },
    onError: (e, vars) => {
      if (!o.silentErrors) {
        if (e instanceof ApiError && e.code === 'user_changed') announceUserChanged()
        else announce(errorMessage(e), 'error')
      }
      o.onError?.(e, vars)
    },
  })
}
