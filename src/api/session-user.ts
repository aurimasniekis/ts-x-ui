import * as React from 'react'

/** Who is signed in, for work that is queued for them. AuthProvider sets it. Not part of the package's API. */
export const SessionUserContext = React.createContext<() => string | undefined>(() => undefined)
