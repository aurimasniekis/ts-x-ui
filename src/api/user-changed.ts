import { toast } from 'sonner'
import { ApiError } from './client.js'

const message = 'Somebody else is signed in now, so the change was not made.'

/** A change that was made for one user is not made once somebody else is signed in. */
export const userChanged = () => new ApiError(409, 'user_changed', message)

/** Says it once, however many ask for it. */
export const announceUserChanged = () => void toast.error(message, { id: 'ts-x-ui-user-changed', duration: 10_000 })
