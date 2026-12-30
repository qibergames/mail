import { createFileRoute, redirect } from '@tanstack/react-router'
import { SectionShell } from '@/components/section-shell'
import { ensureSignedIn } from '@/lib/session'
import type { SignedInUser } from '@/lib/session'

export const Route = createFileRoute('/admin')({
  // Checked on every step, unlike the other pages: a role can be taken away while someone is looking around.
  beforeLoad: async ({ location, cause }): Promise<{ user?: SignedInUser }> => {
    const user = cause === 'preload' ? undefined : await ensureSignedIn()
    if (user && user.role !== 'admin') throw redirect({ to: '/inbox' })
    if (location.pathname === '/admin') throw redirect({ to: '/admin/$section', params: { section: 'accounts' } })
    return { user }
  },
  component: () => <SectionShell user={Route.useRouteContext().user} />,
})
