import type { ConversationRow } from '@/lib/mail-rows'

/** Lower case without accents, so "szamla" finds "Számla". */
export const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Conversations already on this device in which every typed word occurs, newest first. */
export function suggestRows(rows: Array<ConversationRow>, query: string, limit: number) {
  const words = plain(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const found: Array<ConversationRow> = []
  for (const row of rows) {
    const text = plain(row.messages.map((message) => `${message.fromAddr} ${message.toAddr} ${message.subject ?? ''} ${message.snippet ?? ''}`).join(' '))
    if (words.every((word) => text.includes(word))) found.push(row)
    if (found.length === limit) break
  }
  return found
}
