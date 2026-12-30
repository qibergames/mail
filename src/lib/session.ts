import { isRedirect, redirect } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { auth } from './auth'

/** Who is signed in, as far as the pages need to know. */
export type SignedInUser = { name: string; email: string; role: string | null }

export const getSignedInUser = createServerFn({ method: 'GET' }).handler(async (): Promise<SignedInUser | null> => {
  const session = await auth.api.getSession({ headers: getRequest().headers })
  return session ? { name: session.user.name, email: session.user.email, role: session.user.role ?? null } : null
})

/**
 * Redirects to /login when there is no session. If the session check itself fails (offline, server
 * unreachable) the cached app shell is allowed to load so mail can still be read from the local cache.
 */
export async function ensureSignedIn() {
  try {
    const user = await getSignedInUser()
    if (!user) throw redirect({ to: '/login' })
    return user
  } catch (error) {
    if (isRedirect(error)) throw error
    if (typeof navigator !== 'undefined' && !navigator.onLine) return undefined
    throw error
  }
}
