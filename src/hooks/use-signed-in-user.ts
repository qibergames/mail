import { useState } from 'react'
import { authClient } from '@/lib/auth-client'
import type { SignedInUser } from '@/lib/session'

/** The account, known from the first paint: what the route found out on the way in, until the session itself has loaded. */
export function useSignedInUser(fromRoute: SignedInUser | undefined): SignedInUser | undefined {
  const [initial] = useState(fromRoute)
  const { data } = authClient.useSession()
  if (!data) return initial
  const { name, email } = data.user
  return { name, email, role: 'role' in data.user && typeof data.user.role === 'string' ? data.user.role : null }
}
