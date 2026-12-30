import { createFileRoute, redirect } from '@tanstack/react-router'
import { SectionShell } from '@/components/section-shell'
import { ensureSignedIn } from '@/lib/session'
import type { SignedInUser } from '@/lib/session'

export const Route = createFileRoute('/tools')({
  beforeLoad: async ({ location, cause }): Promise<{ user?: SignedInUser }> => {
    const user = cause === 'enter' ? await ensureSignedIn() : undefined
    if (location.pathname === '/tools') throw redirect({ to: '/tools/$section', params: { section: 'contacts' } })
    return { user }
  },
  component: () => <SectionShell user={Route.useRouteContext().user} />,
})
