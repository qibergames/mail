import { describe, expect, test } from 'bun:test'
import { groupThreads } from './email/threads'
import { conversationRows, foldMiddle, knownNames, mailCounts } from './mail-rows'
import { matchesView } from './mail-store'
import type { MessageSummary } from './mail-store'

const now = '2026-09-05T12:00:00.000Z'
function message(id: string, overrides: Partial<MessageSummary>): MessageSummary {
  return { id, mailboxId: 'mbx', direction: 'inbound', folderId: null, fromAddr: 'anna@example.com', toAddr: 'me@example.com', subject: 'Plan', snippet: null, status: 'received', read: true, starred: false, snoozedUntil: null, threadId: 't1', createdAt: '2026-09-05T08:00:00.000Z', updatedAt: '2026-09-05T08:00:00.000Z', ...overrides }
}
const reply = message('reply', { direction: 'outbound', status: 'sent', fromAddr: 'me@example.com', toAddr: 'anna@example.com', createdAt: '2026-09-05T09:00:00.000Z' })
const rowsOf = (messages: Array<MessageSummary>, view: Parameters<typeof matchesView>[1], folderId?: string) =>
  conversationRows(groupThreads(messages), (item) => matchesView(item, view, folderId, now), folderId ? 'folder' : view)

describe('conversationRows', () => {
  test('lists a conversation once, whole, dated by its newest message in the view', () => {
    const [row, ...rest] = rowsOf([message('first', {}), reply], 'inbox')
    expect(rest).toEqual([])
    expect(row.messages.map((item) => item.id)).toEqual(['first', 'reply'])
    expect(row.latest.id).toBe('first')
  })

  test('sorts by what the view shows, not by a later reply of ours', () => {
    const rows = rowsOf([message('first', {}), reply, message('other', { threadId: 't2', subject: 'News', createdAt: '2026-09-05T08:30:00.000Z' })], 'inbox')
    expect(rows.map((row) => row.latest.id)).toEqual(['other', 'first'])
  })

  test('keeps thrown-away messages out of the conversation, except where they are the point', () => {
    const messages = [message('first', {}), message('gone', { status: 'trash', createdAt: '2026-09-05T08:10:00.000Z' })]
    expect(rowsOf(messages, 'inbox')[0].messages.map((item) => item.id)).toEqual(['first'])
    expect(rowsOf(messages, 'trash')[0].messages.map((item) => item.id)).toEqual(['first', 'gone'])
  })

  test('a deleted message leaves its folder, an archived one stays', () => {
    const messages = [message('kept', { folderId: 'f1', status: 'archived' }), message('gone', { folderId: 'f1', status: 'trash', threadId: 't2', subject: 'Old' })]
    expect(rowsOf(messages, 'inbox', 'f1').map((row) => row.latest.id)).toEqual(['kept'])
  })

  test('a star anywhere in the conversation shows, also on a reply of ours the inbox does not list by itself', () => {
    const messages = [message('first', {}), { ...reply, starred: true }]
    expect(rowsOf(messages, 'inbox')[0].starred).toBe(true)
    expect(rowsOf([...messages, message('gone', { status: 'trash' })], 'trash')[0].starred).toBe(false)
  })

  test('mail we sent is never unread, and one unread message makes the conversation unread', () => {
    const ours = { ...reply, read: false }
    expect(rowsOf([ours], 'sent')[0].unread).toBe(false)
    expect(rowsOf([message('first', { starred: true }), ours], 'starred')[0].unread).toBe(false)
    expect(rowsOf([message('first', { folderId: 'f1' }), message('later', { read: false, createdAt: '2026-09-05T10:00:00.000Z' })], 'inbox', 'f1')[0].unread).toBe(true)
  })

  test('one message that belongs on the main tab keeps the conversation there', () => {
    const promo = message('promo', { category: 'promotions', createdAt: '2026-09-05T10:00:00.000Z' })
    expect(rowsOf([promo], 'inbox')[0].category).toBe('promotions')
    expect(rowsOf([message('person', { category: 'primary' }), promo], 'inbox')[0].category).toBe('primary')
  })
})

test('mailCounts counts unread conversations, not messages, and every draft', () => {
  const counts = mailCounts(groupThreads([
    message('a', { read: false }), message('b', { read: false }),
    message('promo', { read: false, category: 'promotions', threadId: 't2', subject: 'Sale' }),
    message('filed', { read: false, folderId: 'f1', status: 'archived', threadId: 't3', subject: 'Invoice' }),
    message('junk', { read: false, status: 'spam', threadId: 't4', subject: 'Spins' }),
    message('draft', { direction: 'outbound', status: 'draft', read: false, threadId: 't5', subject: 'Idea' }),
    message('ours', { direction: 'outbound', status: 'sent', read: false, folderId: 'f2', threadId: 't6', subject: 'Offer' }),
  ]), now)
  expect(counts.views).toEqual({ inbox: 1, drafts: 1, spam: 1 })
  expect([...counts.folders]).toEqual([['f1', 1]])
})

describe('foldMiddle', () => {
  const messages = ['1', '2', '3', '4', '5', '6'].map((id) => message(id, {}))
  const shape = (open: Array<string>) => foldMiddle(messages, new Set(open)).map((item) => 'hidden' in item ? item.hidden.length : item.message.id)
  test('folds a long middle between the first message and the open end', () => {
    expect(shape(['6'])).toEqual(['1', 4, '6'])
  })
  test('leaves a few messages alone, and never hides one that is open', () => {
    expect(shape(['5', '6'])).toEqual(['1', '2', '3', '4', '5', '6'])
  })
})

test('knownNames learns names from the mail people send', () => {
  const names = knownNames(groupThreads([message('a', { fromAddr: 'Anna Nagy <Anna@example.com>' }), message('b', { fromAddr: 'bare@example.com', threadId: 't2', subject: 'x' }), reply]))
  expect([...names]).toEqual([['anna@example.com', 'Anna Nagy']])
})
