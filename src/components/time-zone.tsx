import * as React from 'react'
import { timeFormat, type TimeFormat } from '../core/format.js'

interface Around {
  /** Undefined is the browser's own. */
  timeZone: string | undefined
  /** Set by the application, and not by what the server says. */
  explicit: boolean
}

const Context = React.createContext<Around>({ timeZone: undefined, explicit: false })

function Provide({ timeZone: name, explicit, children }: { timeZone: string | undefined; explicit: boolean; children: React.ReactNode }) {
  const { timeZone } = timeFormat(name)
  const value = React.useMemo(() => ({ timeZone, explicit }), [timeZone, explicit])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export interface TimeZoneProviderProps {
  /** IANA name. Empty or unknown is the browser's own zone; undefined keeps the zone around, such as while a preference is loaded. */
  timeZone: string | undefined
  children: React.ReactNode
}

/**
 * TimeZoneProvider sets the zone in which everything inside shows times. It
 * wins over the server's zone, whether it is outside or inside AuthProvider.
 * Providers nest, for a part that shows another place.
 */
export function TimeZoneProvider({ timeZone, children }: TimeZoneProviderProps) {
  const around = React.useContext(Context)
  return (
    <Provide timeZone={timeZone ?? around.timeZone} explicit={timeZone !== undefined || around.explicit}>
      {children}
    </Provide>
  )
}

/** ServerTimeZone is the zone the server names, for where the application did not set one. AuthProvider uses it. */
export function ServerTimeZone({ timeZone, children }: TimeZoneProviderProps) {
  const around = React.useContext(Context)
  return (
    <Provide timeZone={around.explicit ? around.timeZone : timeZone} explicit={around.explicit}>
      {children}
    </Provide>
  )
}

/** useTimeZone is the zone times are shown in; undefined is the browser's own. Give it a component's own `timeZone` prop, which wins. */
export function useTimeZone(own?: string): string | undefined {
  const { timeZone } = React.useContext(Context)
  return own === undefined ? timeZone : timeFormat(own).timeZone
}

/** useTimeFormat has formatDate, formatDateTime, formatTime and formatExact in the zone around the component, or in its own. */
export function useTimeFormat(own?: string): TimeFormat {
  return timeFormat(useTimeZone(own))
}
