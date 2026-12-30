import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { getDb } from '@/db'
import { requireSession } from '@/lib/api-auth'
import { changeMessages, messageChangesSchema } from '@/lib/email/message-changes'
import { accessibleMailboxIds } from '@/lib/email/outbound'
import { notifyRealtime } from '@/lib/email/sync'
import { env } from 'cloudflare:workers'

const schema = messageChangesSchema.extend({ ids: z.array(z.string()).min(1).max(100) })

export const Route = createFileRoute('/api/messages/bulk')({ server: { handlers: { PATCH: async ({ request }) => {
  const session = await requireSession(request)
  const input = schema.safeParse(await request.json().catch(() => null))
  if (!input.success) return Response.json({ error: 'Invalid bulk action' }, { status: 400 })
  const mailboxIds = await accessibleMailboxIds(session.user.id)
  if (!mailboxIds.length) return new Response(null, { status: 204 })
  const { ids, ...changes } = input.data
  if (!(await changeMessages(getDb(), mailboxIds, ids, changes))) return Response.json({ error: 'Invalid bulk action' }, { status: 400 })
  await notifyRealtime(env, [session.user.id], { type: 'message:update' })
  return new Response(null, { status: 204 })
} } } })
