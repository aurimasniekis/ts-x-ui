import { ApiError } from './client.js'

/** A change that was made for one user is not made once somebody else is signed in. */
export const userChanged = () => new ApiError(409, 'user_changed', 'Somebody else is signed in now, so the change was not made.')
