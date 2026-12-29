import * as React from 'react'

/** How a field of the library says that it shows the messages of a name. Returns its end. */
export const ShowsContext = React.createContext<(name: string) => () => void>(() => () => {})
