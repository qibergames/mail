import type { SecurityDetails } from '@/lib/email/security'
import type { MessageSummary } from '@/lib/mail-store'

/** `owned` tells whether it is the user's own rather than shared with them; a list cached earlier may lack it. */
export type Mailbox = { id: string; name: string | null; address: string; type: string; owned?: boolean; aliases?: Array<{ id: string; address: string }> }
export type Folder = { id: string; mailboxId: string; name: string; color: string }
export type Attachment = { id: string; filename: string; contentType: string; size: number; contentId: string | null }
export type MessageDetail = { message: MessageSummary & { textBody: string | null; htmlBody: string | null }; attachments: Array<Attachment>; security: SecurityDetails | null }
