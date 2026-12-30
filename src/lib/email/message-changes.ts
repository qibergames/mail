import { and, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import type { AppDatabase } from '@/db'
import { folders, messages, outboundJobs } from '@/db/schema'

/** What a client may change about messages it already has. `restore` takes one back out of the archive, spam or trash. */
export const messageChangesSchema = z.object({
  read: z.boolean().optional(),
  starred: z.boolean().optional(),
  status: z.enum(['received', 'archived', 'spam', 'trash', 'restore']).optional(),
  snoozedUntil: z.iso.datetime().nullable().optional(),
  folderId: z.string().nullable().optional(),
})
export type MessageChangesInput = z.infer<typeof messageChangesSchema>

type Sendable = { direction: 'inbound' | 'outbound'; providerMessageId: string | null; deliveryError: string | null }
type SendJob = { status: 'queued' | 'processing' | 'sent' | 'failed'; scheduledAt: Date | null }

/** The status a message had before it was put aside: the archive, spam and trash overwrite it, but it can be told again. */
export function homeStatus(message: Sendable, job: SendJob | undefined) {
  if (message.direction === 'inbound') return 'received'
  if (message.deliveryError || job?.status === 'failed') return 'failed'
  if (message.providerMessageId || job?.status === 'sent') return 'sent'
  // Nothing was ever queued for it, so it is still being written.
  if (!job) return 'draft'
  return job.scheduledAt ? 'scheduled' : 'queued'
}

/** Applies one change to the messages of the given mailboxes. Returns false when the folder is not one of theirs. */
export async function changeMessages(db: AppDatabase, mailboxIds: Array<string>, ids: Array<string>, input: MessageChangesInput) {
  const { status, snoozedUntil, ...plain } = input
  const changes = {
    ...plain,
    ...(snoozedUntil === undefined ? {} : { snoozedUntil: snoozedUntil ? new Date(snoozedUntil) : null }),
    ...(status && status !== 'restore' ? { status } : {}),
  }
  let within = mailboxIds
  if (input.folderId) {
    const folder = (await db.select({ mailboxId: folders.mailboxId }).from(folders).where(and(eq(folders.id, input.folderId), inArray(folders.mailboxId, mailboxIds))).limit(1)).at(0)
    if (!folder) return false
    within = [folder.mailboxId]
  }
  const targets = and(inArray(messages.id, ids), inArray(messages.mailboxId, within))
  if (Object.keys(changes).length) await db.update(messages).set(changes).where(targets)
  if (status !== 'restore') return true

  const aside = await db.select({ id: messages.id, direction: messages.direction, providerMessageId: messages.providerMessageId, deliveryError: messages.deliveryError })
    .from(messages).where(and(targets, inArray(messages.status, ['archived', 'spam', 'trash'])))
  if (!aside.length) return true
  const jobs = await db.select({ messageId: outboundJobs.messageId, status: outboundJobs.status, scheduledAt: outboundJobs.scheduledAt })
    .from(outboundJobs).where(inArray(outboundJobs.messageId, aside.map((message) => message.id)))
  const byStatus = new Map<string, Array<string>>()
  for (const message of aside) {
    const home = homeStatus(message, jobs.find((job) => job.messageId === message.id))
    byStatus.set(home, [...(byStatus.get(home) ?? []), message.id])
  }
  for (const [home, homeIds] of byStatus) await db.update(messages).set({ status: home }).where(inArray(messages.id, homeIds))
  return true
}
