import { senderParts } from '@/lib/avatar'
import type { Thread } from '@/lib/email/threads'
import type { MailCategory } from '@/lib/email/typesafe'
import { categoryOf, isPutAside, isUnread, matchesView } from '@/lib/mail-store'
import type { MessageSummary } from '@/lib/mail-store'
import type { ListView, MailView } from '@/lib/mail-views'

/** One line of the list: a whole conversation, represented by what the open view shows of it. */
export type ConversationRow = {
  id: string
  /** The conversation as it reads when opened, oldest first. */
  messages: Array<MessageSummary>
  /** The part that puts it in this view. */
  matching: Array<MessageSummary>
  /** Newest matching message: what the line shows and what the list is sorted by. */
  latest: MessageSummary
  unread: boolean
  starred: boolean
  category: MailCategory
}

/** What a line of the view stands for: the whole conversation, but a draft, spam or trash is dealt with on its own. */
export const scopeOf = ({ messages, matching }: Pick<ConversationRow, 'messages' | 'matching'>, view: ListView) =>
  view === 'drafts' || view === 'spam' || view === 'trash' ? matching : messages

/**
 * The conversations a view lists. A conversation is always shown whole, with the replies sent from here, but
 * what was thrown away stays out of it unless the view is about exactly those messages.
 */
export function conversationRows(threads: Array<Thread<MessageSummary>>, matches: (message: MessageSummary) => boolean, view: ListView): Array<ConversationRow> {
  const rows: Array<ConversationRow> = []
  for (const thread of threads) {
    const matching = thread.messages.filter(matches)
    const latest = matching.at(-1)
    if (!latest) continue
    const shown = new Set(matching.map((message) => message.id))
    const messages = thread.messages.filter((message) => shown.has(message.id) || !isPutAside(message))
    // Told by the same messages the actions change, so that starring or marking unread shows and can be taken back.
    const scope = scopeOf({ messages, matching }, view)
    rows.push({
      id: thread.id,
      messages,
      matching,
      latest,
      unread: scope.some(isUnread),
      starred: scope.some((message) => message.starred),
      // One message that belongs on the main tab keeps the whole conversation there.
      category: matching.some((message) => categoryOf(message) === 'primary') ? 'primary' : categoryOf(latest),
    })
  }
  return rows.sort((a, b) => (a.latest.createdAt < b.latest.createdAt ? 1 : a.latest.createdAt > b.latest.createdAt ? -1 : 0))
}

/** What people call themselves, by address. Mail we send carries the bare address, so their own mail tells the name. */
export function knownNames(threads: Array<Thread<MessageSummary>>) {
  const names = new Map<string, string>()
  for (const thread of threads) for (const message of thread.messages) {
    if (message.direction !== 'inbound') continue
    const { name, address } = senderParts(message.fromAddr)
    if (name !== address && !names.has(address.toLowerCase())) names.set(address.toLowerCase(), name)
  }
  return names
}

export type MailCounts = { views: Partial<Record<MailView, number>>; folders: Map<string, number> }

/** The numbers beside the sidebar entries: conversations with something unread, and how many drafts wait. */
export function mailCounts(threads: Array<Thread<MessageSummary>>, now: string): MailCounts {
  const views = { inbox: 0, drafts: 0, spam: 0 }
  const folders = new Map<string, number>()
  for (const thread of threads) {
    // As in the lists, one unread message makes the whole conversation unread.
    const unread = thread.messages.some((message) => isUnread(message) && !isPutAside(message))
    const inFolders = new Set<string>()
    let inbox = false
    let spam = false
    for (const message of thread.messages) {
      if (message.status === 'draft') views.drafts += 1
      if (message.status === 'spam' && isUnread(message)) spam = true
      if (!unread) continue
      // The other inbox tabs carry a number of their own, and what is in them can wait.
      if (matchesView(message, 'inbox', undefined, now) && categoryOf(message) === 'primary') inbox = true
      if (message.folderId && matchesView(message, 'inbox', message.folderId, now)) inFolders.add(message.folderId)
    }
    if (inbox) views.inbox += 1
    if (spam) views.spam += 1
    for (const id of inFolders) folders.set(id, (folders.get(id) ?? 0) + 1)
  }
  return { views, folders }
}

/** Folded messages in a row beyond this many shrink to one line that says how many there are. */
const LONG_RUN = 3

export type ConversationItem = { message: MessageSummary } | { hidden: Array<string> }

/** Keeps the first message and the end of the conversation in sight and folds a long middle away. */
export function foldMiddle(messages: Array<MessageSummary>, open: ReadonlySet<string>): Array<ConversationItem> {
  const items: Array<ConversationItem> = []
  let run: Array<MessageSummary> = []
  const flush = () => {
    if (run.length > LONG_RUN) items.push({ hidden: run.map((message) => message.id) })
    else items.push(...run.map((message) => ({ message })))
    run = []
  }
  for (const [index, message] of messages.entries()) {
    if (index > 0 && index < messages.length - 1 && !open.has(message.id) && message.status !== 'draft') { run.push(message); continue }
    flush()
    items.push({ message })
  }
  flush()
  return items
}
