import { expect, test } from 'bun:test'
import { groupThreads } from './email/threads'
import { conversationRows } from './mail-rows'
import type { MessageSummary } from './mail-store'
import { suggestRows } from './mail-suggest'

const message = (id: string, fromAddr: string, subject: string): MessageSummary => ({ id, mailboxId: 'mbx', direction: 'inbound', folderId: null, fromAddr, toAddr: 'me@example.com', subject, snippet: null, status: 'received', read: true, starred: false, snoozedUntil: null, threadId: null, createdAt: `2026-09-0${id}T08:00:00.000Z`, updatedAt: '2026-09-05T08:00:00.000Z' })

test('finds every word anywhere in the conversation, whatever the accents', () => {
  const rows = conversationRows(groupThreads([message('1', 'Szolgáltató <szamla@example.com>', 'Decemberi számla'), message('2', 'Anna <anna@example.com>', 'Számla kérdés'), message('3', 'Péter <peter@example.com>', 'Ebéd')]), () => true, 'search')
  const subjects = (query: string, limit = 5) => suggestRows(rows, query, limit).map((row) => row.latest.subject)
  expect(subjects('szamla')).toEqual(['Számla kérdés', 'Decemberi számla'])
  expect(subjects('SZÁMLA anna')).toEqual(['Számla kérdés'])
  expect(subjects('szamla', 1)).toEqual(['Számla kérdés'])
  expect(subjects('  ')).toEqual([])
})
