import type { ConversationRow } from '@/lib/mail-rows'
import type { MessageChanges, MessageSummary } from '@/lib/mail-store'
import type { ListView } from '@/lib/mail-views'

export type MailAction =
  | { type: 'archive' | 'spam' | 'trash' | 'inbox' | 'read' | 'unread' | 'star' | 'unstar' }
  | { type: 'snooze'; until: string }
  /** `from` limits it to the messages of one folder, for a conversation spread over several. */
  | { type: 'folder'; folderId: string | null; from?: string }

/** The same change for a set of messages, which is what one request to the server carries. */
export type MailPatch = { ids: Array<string>; changes: MessageChanges }

/** Mail still waiting in the outbound queue goes out whatever its status says, so it cannot be put aside. */
export const isWaitingToSend = (message: MessageSummary) => message.status === 'scheduled' || message.status === 'queued'

/** What an action means for one conversation, message by message. */
function changesFor(messages: Array<MessageSummary>, action: MailAction): Array<[MessageSummary, MessageChanges]> {
  const each = (matches: (message: MessageSummary) => boolean, changes: (message: MessageSummary) => MessageChanges) =>
    messages.filter(matches).map((message): [MessageSummary, MessageChanges] => [message, changes(message)])
  const inbound = (message: MessageSummary) => message.direction === 'inbound'
  const newest = (rows: Array<MessageSummary>) => rows.reduce<MessageSummary | null>((last, row) => (last && last.createdAt >= row.createdAt ? last : row), null)

  switch (action.type) {
    // Replies sent from here stay under Sent when the conversation is archived.
    case 'archive': return each((message) => message.status === 'received', () => ({ status: 'archived' }))
    case 'spam': return each((message) => inbound(message) && message.status !== 'spam', () => ({ status: 'spam' }))
    case 'trash': return each((message) => message.status !== 'trash' && !isWaitingToSend(message), () => ({ status: 'trash' }))
    case 'inbox': return each(
      (message) => ['archived', 'spam', 'trash'].includes(message.status) || Boolean(message.snoozedUntil),
      (message) => ({ ...(message.status === 'received' ? {} : { status: inbound(message) ? 'received' : 'sent' }), ...(message.snoozedUntil ? { snoozedUntil: null } : {}) }),
    )
    case 'read': return each((message) => !message.read, () => ({ read: true }))
    // Like Gmail: only the newest one turns unread, so reopening lands on it instead of unfolding everything.
    case 'unread': { const last = newest(messages.filter(inbound)) ?? newest(messages); return last ? [[last, { read: false }]] : [] }
    case 'star': { const last = newest(messages); return last ? [[last, { starred: true }]] : [] }
    case 'unstar': return each((message) => message.starred, () => ({ starred: false }))
    case 'snooze': return each((message) => inbound(message) && ['received', 'archived'].includes(message.status), (message) => ({ snoozedUntil: action.until, ...(message.status === 'archived' ? { status: 'received' } : {}) }))
    // Filing takes a message out of the inbox, the way Gmail's "Move to" does.
    case 'folder': {
      const target = messages.some(inbound) ? inbound : () => true
      return each(
        (message) => target(message) && message.status !== 'draft' && (action.from === undefined || message.folderId === action.from),
        (message) => ({ folderId: action.folderId, ...(action.folderId && inbound(message) && message.status !== 'archived' ? { status: 'archived' } : {}) }),
      )
    }
  }
}

function group(entries: Array<[MessageSummary, MessageChanges]>) {
  const patches = new Map<string, MailPatch>()
  for (const [message, changes] of entries) {
    const key = JSON.stringify(changes)
    const patch = patches.get(key) ?? { ids: [], changes }
    patch.ids.push(message.id)
    patches.set(key, patch)
  }
  return [...patches.values()]
}

/** Turns an action on any number of conversations into as few patches as possible, plus the ones that take it back. */
export function planAction(conversations: Array<Array<MessageSummary>>, action: MailAction): { apply: Array<MailPatch>; undo: Array<MailPatch> } {
  const entries = conversations.flatMap((messages) => changesFor(messages, action))
  const before = entries.map(([message, changes]): [MessageSummary, MessageChanges] => [message, {
    ...('read' in changes ? { read: message.read } : {}),
    ...('starred' in changes ? { starred: message.starred } : {}),
    ...('status' in changes ? { status: message.status } : {}),
    ...('snoozedUntil' in changes ? { snoozedUntil: message.snoozedUntil } : {}),
    ...('folderId' in changes ? { folderId: message.folderId } : {}),
  }])
  return { apply: group(entries), undo: group(before) }
}

/**
 * Which messages of a conversation an action is about. Usually all of it, but a draft, spam, trash or a snoozed
 * message being woken is dealt with on its own.
 */
export function actionScope(row: Pick<ConversationRow, 'messages' | 'matching'>, action: MailAction, view: ListView) {
  return ['drafts', 'spam', 'trash'].includes(view) || (view === 'snoozed' && action.type === 'inbox') ? row.matching : row.messages
}

export type ActionKind = 'archive' | 'inbox' | 'spam' | 'trash' | 'read' | 'snooze' | 'folder'

/** What can be done with these conversations, in Gmail's toolbar order. */
export function actionsFor(view: ListView, rows: Array<Pick<ConversationRow, 'messages'>>): Array<ActionKind> {
  if (view === 'drafts') return ['trash']
  if (view === 'trash') return ['inbox', 'read']
  if (view === 'spam') return ['inbox', 'trash', 'read']
  const has = (matches: (message: MessageSummary) => boolean) => rows.some((row) => row.messages.some(matches))
  // Mail only we wrote has never been in the inbox, so there is nothing to archive, report or snooze.
  if (view === 'sent' || !has((message) => message.direction === 'inbound')) return ['trash', 'folder']
  if (view === 'snoozed') return ['inbox', 'archive', 'trash', 'read', 'snooze', 'folder']
  const archivable = view !== 'archived' && has((message) => message.status === 'received')
  return [archivable ? 'archive' : 'inbox', 'spam', 'trash', 'read', 'snooze', 'folder']
}
