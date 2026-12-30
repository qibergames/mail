import { createFileRoute, redirect } from '@tanstack/react-router'
import { SectionShell } from '@/components/section-shell'
import { ensureSignedIn } from '@/lib/session'
import type { SignedInUser } from '@/lib/session'

export const Route = createFileRoute('/settings')({
  beforeLoad: async ({ location, cause }): Promise<{ user?: SignedInUser }> => {
    const user = cause === 'enter' ? await ensureSignedIn() : undefined
    if (location.pathname === '/settings') throw redirect({ to: '/settings/$section', params: { section: 'profile' } })
    return { user }
  },
  component: () => <SectionShell user={Route.useRouteContext().user} />,
})
