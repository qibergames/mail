import { scopeOf } from '@/lib/mail-rows'
import type { ConversationRow } from '@/lib/mail-rows'
import { isUnread } from '@/lib/mail-store'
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
  const wake = (message: MessageSummary): MessageChanges => (message.snoozedUntil ? { snoozedUntil: null } : {})

  switch (action.type) {
    // Replies sent from here stay under Sent when the conversation is archived. Nothing archived comes back by itself.
    case 'archive': return each((message) => message.status === 'received' || (message.status === 'archived' && Boolean(message.snoozedUntil)), (message) => ({ status: 'archived', ...wake(message) }))
    case 'spam': return each((message) => inbound(message) && message.status !== 'spam', () => ({ status: 'spam' }))
    case 'trash': return each((message) => message.status !== 'trash' && !isWaitingToSend(message), () => ({ status: 'trash' }))
    case 'inbox': return each(
      (message) => ['archived', 'spam', 'trash'].includes(message.status) || Boolean(message.snoozedUntil),
      (message) => ({ ...(message.status === 'received' ? {} : { status: inbound(message) ? 'received' : 'sent' }), ...wake(message) }),
    )
    case 'read': return each(isUnread, () => ({ read: true }))
    // Like Gmail: only the newest one turns unread, so reopening lands on it instead of unfolding everything.
    case 'unread': { const last = newest(messages.filter(inbound)); return last ? [[last, { read: false }]] : [] }
    // Not a reply still being written: sending replaces the draft with another message, and the star would go with it.
    case 'star': { const last = newest(messages.filter((message) => message.status !== 'draft')) ?? newest(messages); return last ? [[last, { starred: true }]] : [] }
    case 'unstar': return each((message) => message.starred, () => ({ starred: false }))
    case 'snooze': return each((message) => inbound(message) && ['received', 'archived'].includes(message.status), (message) => ({ snoozedUntil: action.until, ...(message.status === 'archived' ? { status: 'received' } : {}) }))
    // Filing takes a message out of the inbox, the way Gmail's "Move to" does.
    case 'folder': {
      const target = messages.some(inbound) ? inbound : () => true
      return each(
        (message) => target(message) && message.status !== 'draft' && (action.from === undefined || message.folderId === action.from),
        (message) => ({ folderId: action.folderId, ...(action.folderId && inbound(message) ? { ...(message.status === 'archived' ? {} : { status: 'archived' }), ...wake(message) } : {}) }),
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

/** Which messages of a conversation an action is about: all its line stands for, except that waking concerns the snoozed ones only. */
export function actionScope(row: Pick<ConversationRow, 'messages' | 'matching'>, action: MailAction, view: ListView) {
  return view === 'snoozed' && action.type === 'inbox' ? row.matching : scopeOf(row, view)
}

export type ActionKind = 'archive' | 'inbox' | 'spam' | 'trash' | 'read' | 'snooze' | 'folder'

/** What can be done with these conversations, in Gmail's toolbar order. */
export function actionsFor(view: ListView, rows: Array<Pick<ConversationRow, 'messages' | 'matching'>>): Array<ActionKind> {
  const has = (matches: (message: MessageSummary) => boolean) => rows.some((row) => scopeOf(row, view).some(matches))
  const received = has((message) => message.direction === 'inbound')
  if (view === 'drafts') return ['trash']
  if (view === 'trash') return received ? ['inbox', 'read'] : ['inbox']
  if (view === 'spam') return ['inbox', 'trash', 'read']
  // Mail only we wrote has never been in the inbox, so there is nothing to archive, report or snooze.
  if (view === 'sent' || !received) return ['trash', 'folder']
  if (view === 'snoozed') return ['inbox', 'archive', 'trash', 'read', 'snooze', 'folder']
  const archivable = view !== 'archived' && has((message) => message.status === 'received')
  return [archivable ? 'archive' : 'inbox', 'spam', 'trash', 'read', 'snooze', 'folder']
}
