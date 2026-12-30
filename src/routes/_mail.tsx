import { createFileRoute } from '@tanstack/react-router'
import { MailApp } from '@/components/mail/mail-app'
import { parseMailSearch } from '@/lib/mail-views'
import { ensureSignedIn } from '@/lib/session'
import type { SignedInUser } from '@/lib/session'

/**
 * Every mail view shares this route, so the mailbox stays mounted while moving between them. The session is checked
 * on the way in only: switching views needs no server, which keeps it instant and working offline.
 */
export const Route = createFileRoute('/_mail')({
  validateSearch: parseMailSearch,
  beforeLoad: async ({ cause }): Promise<{ user?: SignedInUser }> => cause === 'enter' ? { user: await ensureSignedIn() } : {},
  component: MailApp,
})
