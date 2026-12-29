import * as React from 'react'
import { useMutation, useQueryClient, type MutateOptions, type QueryKey, type UseMutationResult } from '@tanstack/react-query'
import { announce } from '../core/announce.js'
import { ApiError, errorMessage } from './client.js'
import { failsFor, LateAnswer, SentContext, type Sent } from './sender.js'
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
 * Its answer is for the person who sent it. An answer that comes while the
 * session dialog is open waits until that is done. When somebody else or nobody
 * is signed in then, nothing is announced, onSuccess and onError are not
 * called, the mutation is as if it had not run and mutateAsync fails with the
 * code `sender_gone`, also when the change was made.
 */
export function useAppMutation<V = void, D = unknown>(o: AppMutationOptions<V, D>): UseMutationResult<D, Error, V> {
  return useStoringMutation(o)
}

/**
 * useAppMutation for who writes the answer into the cache: `store` does that
 * before `invalidate` loads anything, which may be newer than the answer. Not
 * part of the package's API.
 */
export function useStoringMutation<V = void, D = unknown>(o: AppMutationOptions<V, D> & { store?: (data: D) => unknown }): UseMutationResult<D, Error, V> {
  const qc = useQueryClient()
  const guard = React.useContext(MutationGuardContext)
  const send = React.useContext(SentContext)
  const { retry, throwOnError } = qc.getDefaultOptions().mutations ?? {}
  const invalidate = () => Promise.all((o.invalidate ?? []).map((queryKey) => qc.invalidateQueries({ queryKey })))
  const mutation = useMutation<D, Error, V, Sent>({
    gcTime: o.forget ? 0 : undefined,
    // The application's defaults, but a late answer is not a failure: the change may have been made.
    retry: (failures, e) => !(e instanceof LateAnswer) && (typeof retry === 'function' ? retry(failures, e) : retry === true || failures < Number(retry ?? 0)),
    throwOnError: (e) => !(e instanceof LateAnswer) && (typeof throwOnError === 'function' ? throwOnError(e) : !!throwOnError),
    onMutate: () => send(),
    mutationFn: async (v) => {
      const sent = send()
      let data: D
      try {
        data = await guard(() => o.mutationFn(v))
      } catch (e) {
        if (await failsFor(sent, e)) throw e
        throw new LateAnswer()
      }
      if (await sent.settled()) return data
      // The change was made, so what is loaded may be out of date for whoever is here.
      void invalidate()
      throw new LateAnswer()
    },
    onSuccess: async (data, vars, sent) => {
      await o.store?.(data)
      await invalidate()
      // Somebody else may have come while that was loading. onError gets this one.
      if (!(await sent.settled())) throw new LateAnswer()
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
  const { mutate: plain, mutateAsync: plainAsync } = mutation
  const mutate = React.useCallback((vars: V, own?: Own<D, V>) => plain(vars, own && forSender(own)), [plain])
  const mutateAsync = React.useCallback((vars: V, own?: Own<D, V>) => plainAsync(vars, own && forSender(own)), [plainAsync])
  const idle = lapsed && { status: 'idle', isIdle: true, isError: false, error: null, failureCount: 0, failureReason: null }
  return { ...mutation, mutate, mutateAsync, ...idle } as UseMutationResult<D, Error, V>
}

type Own<D, V> = MutateOptions<D, Error, V>

/** What is given to mutate() itself hears nothing of a late answer either, only that the change is over. */
const forSender = <D, V>(own: Own<D, V>): MutateOptions<D, Error, V, Sent> => ({
  onSuccess: (data, vars, _, context) => own.onSuccess?.(data, vars, undefined, context),
  onError: (e, vars, _, context) => void (e instanceof LateAnswer || own.onError?.(e, vars, undefined, context)),
  onSettled: (data, e, vars, _, context) => own.onSettled?.(data, e instanceof LateAnswer ? null : e, vars, undefined, context),
})
