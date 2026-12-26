import * as React from 'react'

export interface AppInfo {
  /** Shown in titles, messages and next to the logo. */
  name: string
  version?: string
  description?: string
  /** The mark alone, about 24 px high, and optionally the mark with the name. */
  logo?: React.ReactNode
  logoFull?: React.ReactNode
}

const Context = React.createContext<AppInfo>({ name: 'Application' })
/** AppInfoProvider names the application once, for everything that shows its name. */
export const AppInfoProvider = ({ app, children }: { app: AppInfo; children: React.ReactNode }) => <Context.Provider value={app}>{children}</Context.Provider>
export const useAppInfo = (): AppInfo => React.useContext(Context)

/** useDocumentTitle writes "Title · App" into the tab. */
export function useDocumentTitle(title: string | undefined): void {
  const { name } = useAppInfo()
  React.useEffect(() => {
    document.title = title ? `${title} · ${name}` : name
  }, [title, name])
}
