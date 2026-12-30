import { eq, inArray } from 'drizzle-orm'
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

/** D1 binds at most 100 values to a statement. */
const BATCH_SIZE = 50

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
    const folder = (await db.select({ mailboxId: folders.mailboxId }).from(folders).where(eq(folders.id, input.folderId)).limit(1)).at(0)
    if (!folder || !mailboxIds.includes(folder.mailboxId)) return false
    within = [folder.mailboxId]
  }
  for (let start = 0; start < ids.length; start += BATCH_SIZE) {
    const found = await db.select({ id: messages.id, mailboxId: messages.mailboxId, status: messages.status, direction: messages.direction, providerMessageId: messages.providerMessageId, deliveryError: messages.deliveryError })
      .from(messages).where(inArray(messages.id, ids.slice(start, start + BATCH_SIZE)))
    const own = found.filter((message) => message.mailboxId !== null && within.includes(message.mailboxId))
    if (!own.length) continue
    if (Object.keys(changes).length) await db.update(messages).set(changes).where(inArray(messages.id, own.map((message) => message.id)))
    if (status === 'restore') await restore(db, own.filter((message) => ['archived', 'spam', 'trash'].includes(message.status)))
  }
  return true
}

async function restore(db: AppDatabase, aside: Array<Sendable & { id: string }>) {
  if (!aside.length) return
  const jobs = await db.select({ messageId: outboundJobs.messageId, status: outboundJobs.status, scheduledAt: outboundJobs.scheduledAt })
    .from(outboundJobs).where(inArray(outboundJobs.messageId, aside.map((message) => message.id)))
  const byStatus = new Map<string, Array<string>>()
  for (const message of aside) {
    const home = homeStatus(message, jobs.find((job) => job.messageId === message.id))
    byStatus.set(home, [...(byStatus.get(home) ?? []), message.id])
  }
  for (const [home, ids] of byStatus) await db.update(messages).set({ status: home }).where(inArray(messages.id, ids))
}
