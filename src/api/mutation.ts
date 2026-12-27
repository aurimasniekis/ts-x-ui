import * as React from 'react'
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { announce } from '../core/announce.js'
import { ApiError, errorMessage } from './client.js'
import { claimLapse, showUnlessLapsed, useLapsed } from './session-lapse.js'
import { announceUserChanged } from './user-changed.js'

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

/**
 * useAppMutation is useMutation with an announcement and invalidation. A request
 * that the session dialog takes over is not an error of the mutation.
 */
export function useAppMutation<V = void, D = unknown>(o: AppMutationOptions<V, D>) {
  const qc = useQueryClient()
  const guard = React.useContext(MutationGuardContext)
  const mutation = useMutation<D, Error, V>({
    gcTime: o.forget ? 0 : undefined,
    mutationFn: (v) => guard(() => o.mutationFn(v)),
    onSuccess: async (data, vars) => {
      await Promise.all((o.invalidate ?? []).map((queryKey) => qc.invalidateQueries({ queryKey })))
      if (o.success) announce(typeof o.success === 'function' ? o.success(data, vars) : o.success, 'success')
      o.onSuccess?.(data, vars)
    },
    onError: (e, vars) => {
      // Asked before the mutation holds the error, so it is never drawn.
      claimLapse(e)
      if (!o.silentErrors) {
        if (e instanceof ApiError && e.code === 'user_changed') announceUserChanged()
        else showUnlessLapsed(e, () => announce(errorMessage(e), 'error'))
      }
      o.onError?.(e, vars)
    },
  })
  const lapsed = useLapsed(mutation.error)
  if (!lapsed) return mutation
  return { ...mutation, status: 'idle', isIdle: true, isError: false, error: null, failureCount: 0, failureReason: null } as typeof mutation
}
