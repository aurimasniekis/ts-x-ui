import * as React from 'react'
import { useMutation, useQueryClient, type MutateOptions, type QueryKey } from '@tanstack/react-query'
import { announce } from '../core/announce.js'
import { ApiError, errorMessage } from './client.js'
import { LateAnswer, useSender } from './sender.js'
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
 *
 * Its answer is for the person who sent it. When somebody else or nobody is
 * signed in by then, nothing is announced, onSuccess and onError are not
 * called, the mutation is as if it had not run and mutateAsync fails with the
 * code `sender_gone`.
 */
export function useAppMutation<V = void, D = unknown>(o: AppMutationOptions<V, D>) {
  const qc = useQueryClient()
  const guard = React.useContext(MutationGuardContext)
  const sender = useSender()
  const invalidate = () => Promise.all((o.invalidate ?? []).map((queryKey) => qc.invalidateQueries({ queryKey })))
  const mutation = useMutation<D, Error, V, () => boolean>({
    gcTime: o.forget ? 0 : undefined,
    onMutate: () => sender(),
    mutationFn: async (v) => {
      const stillThere = sender()
      let data: D
      try {
        data = await guard(() => o.mutationFn(v))
      } catch (e) {
        // That a change was not made for somebody else, and that a session ended, is said as before.
        if (stillThere() || (e instanceof ApiError && e.code === 'user_changed') || claimLapse(e)) throw e
        throw new LateAnswer()
      }
      if (stillThere()) return data
      // The change was made, so what is loaded may be out of date for whoever is here.
      void invalidate()
      throw new LateAnswer()
    },
    onSuccess: async (data, vars, stillThere) => {
      await invalidate()
      // Somebody else may have come while that was loading. onError gets this one.
      if (!stillThere()) throw new LateAnswer()
      if (o.success) announce(typeof o.success === 'function' ? o.success(data, vars) : o.success, 'success')
      o.onSuccess?.(data, vars)
    },
    onError: (e, vars) => {
      if (e instanceof LateAnswer) return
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
  const send = mutation.mutate
  // What is given to mutate() itself hears nothing of a late answer either.
  const mutate = React.useCallback(
    (vars: V, own?: MutateOptions<D, Error, V, () => boolean>) =>
      send(
        vars,
        own && {
          ...own,
          onError: (...a) => void (a[0] instanceof LateAnswer || own.onError?.(...a)),
          onSettled: (...a) => void (a[1] instanceof LateAnswer || own.onSettled?.(...a)),
        },
      ),
    [send],
  ) as typeof send
  if (!lapsed) return { ...mutation, mutate }
  return { ...mutation, mutate, status: 'idle', isIdle: true, isError: false, error: null, failureCount: 0, failureReason: null } as typeof mutation
}
