import * as React from 'react'

/** Who the changes of useAppMutation are made for. AuthProvider sets it. Not part of the package's API. */
export const SessionUserContext = React.createContext<() => string | undefined>(() => undefined)
