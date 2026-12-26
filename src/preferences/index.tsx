import * as React from 'react'
import { Store, useStore } from '../core/store.js'

/** Where preferences are kept. `load` may be asynchronous, for preferences on the server. */
export interface PreferenceStorage {
  load: (key: string) => unknown | Promise<unknown>
  save: (key: string, value: unknown) => void | Promise<void>
}

export const localPreferences: PreferenceStorage = {
  load: (key) => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null')
    } catch {
      return null // storage is off, or holds something else
    }
  },
  save: (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // The preference then lasts until the page is closed.
    }
  },
}

export interface PreferencesOptions<T extends object> {
  /** Unique per application and purpose, such as "starter.ui". */
  key: string
  version: number
  defaults: T
  /** Turns a value of an older version into this one; without it older values are dropped. */
  migrate?: (old: unknown, version: number) => Partial<T>
  storage?: PreferenceStorage
}

/** A store of preferences: `state`, `set` for some of them, `reset`. */
export class Preferences<T extends object> extends Store<T> {
  /** Settles when an asynchronous storage has answered. */
  readonly ready: Promise<void>

  constructor(private readonly options: PreferencesOptions<T>) {
    super(options.defaults)
    const { key, storage = localPreferences } = options
    const loaded = storage.load(key)
    if (loaded instanceof Promise)
      // A change made before the answer arrives wins over what was stored.
      this.ready = loaded.then((v) => void (this.state === options.defaults && this.setState(() => this.read(v)))).catch(() => undefined)
    else {
      this.setState(() => this.read(loaded))
      this.ready = Promise.resolve()
    }
  }

  private read(stored: unknown): T {
    const { version, defaults, migrate } = this.options
    if (!stored || typeof stored !== 'object') return defaults
    const { v, value } = stored as { v?: number; value?: Partial<T> }
    if (v === version) return { ...defaults, ...value }
    return migrate ? { ...defaults, ...migrate(value ?? stored, v ?? 0) } : defaults
  }

  set(patch: Partial<T>): void {
    this.setState((s) => ({ ...s, ...patch }))
    void (this.options.storage ?? localPreferences).save(this.options.key, { v: this.options.version, value: this.state })
  }

  reset(): void {
    this.set(this.options.defaults)
  }
}

/** createPreferences makes a versioned store that survives a reload. */
export const createPreferences = <T extends object>(options: PreferencesOptions<T>): Preferences<T> => new Preferences(options)

/** usePreferences re-renders when the selected part changes. */
export const usePreferences = <T extends object, S = T>(p: Preferences<T>, select?: (s: T) => S): S => useStore(p, select)

const KeyContext = React.createContext('app')
/** Prefix of the keys that components choose themselves, such as the columns of a table. */
export const PreferencesNamespace = ({ name, children }: { name: string; children: React.ReactNode }) => <KeyContext.Provider value={name}>{children}</KeyContext.Provider>
export const usePreferenceKey = (name: string): string => `${React.useContext(KeyContext)}.${name}`
