import * as React from 'react'
import type { BaseClient } from './client.js'

const Context = React.createContext<BaseClient | undefined>(undefined)

/** ApiProvider gives the library's modules the application's client. */
export const ApiProvider = ({ client, children }: { client: BaseClient; children: React.ReactNode }) => <Context.Provider value={client}>{children}</Context.Provider>

export function useClient(): BaseClient {
  const c = React.useContext(Context)
  if (!c) throw new Error('ts-x-ui: this component calls the server; wrap the application in <ApiProvider client={createClient()}>')
  return c
}
