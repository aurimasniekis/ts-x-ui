import { toast } from 'sonner'
import { userChanged } from './client.js'

export const USER_CHANGED_TOAST = 'ts-x-ui-user-changed'

/** Says it once, however many ask for it. */
export const announceUserChanged = (text = userChanged().message) => void toast.error(text, { id: USER_CHANGED_TOAST, duration: 10_000 })
