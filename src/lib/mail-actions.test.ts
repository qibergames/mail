import { describe, expect, test } from 'bun:test'
import { actionScope, actionsFor, planAction } from './mail-actions'
import type { MailAction } from './mail-actions'
import type { MessageSummary } from './mail-store'

function message(id: string, overrides: Partial<MessageSummary> = {}): MessageSummary {
  return { id, mailboxId: 'mbx', direction: 'inbound', folderId: null, fromAddr: 'a@example.com', toAddr: 'b@example.com', subject: 'Hi', snippet: null, status: 'received', read: true, starred: false, snoozedUntil: null, threadId: null, createdAt: `2026-09-01T00:00:0${id.length}.000Z`, updatedAt: '2026-09-01T00:00:00.000Z', ...overrides }
}
const sent = message('sent', { direction: 'outbound', status: 'sent' })
const plan = (messages: Array<MessageSummary>, action: MailAction) => planAction([messages], action)

describe('planAction', () => {
  test('archiving leaves the replies sent from here under Sent', () => {
    expect(plan([message('a'), sent], { type: 'archive' })).toEqual({
      apply: [{ ids: ['a'], changes: { status: 'archived' } }],
      undo: [{ ids: ['a'], changes: { status: 'received' } }],
    })
  })

  test('deleting takes the whole conversation, and undo puts every message back where it was', () => {
    const { apply, undo } = plan([message('a'), message('bb', { status: 'archived' }), sent], { type: 'trash' })
    expect(apply).toEqual([{ ids: ['a', 'bb', 'sent'], changes: { status: 'trash' } }])
    expect(undo).toEqual([
      { ids: ['a'], changes: { status: 'received' } },
      { ids: ['bb'], changes: { status: 'archived' } },
      { ids: ['sent'], changes: { status: 'sent' } },
    ])
  })

  test('mail still waiting to go out is never put in the trash, because it would be sent anyway', () => {
    expect(plan([message('a', { direction: 'outbound', status: 'scheduled' })], { type: 'trash' }).apply).toEqual([])
  })

  test('back to the inbox separates received mail from our own and wakes snoozed mail', () => {
    expect(plan([message('a', { status: 'trash' }), message('sent', { direction: 'outbound', status: 'trash' })], { type: 'inbox' }).apply).toEqual([
      { ids: ['a'], changes: { status: 'received' } },
      { ids: ['sent'], changes: { status: 'sent' } },
    ])
    expect(plan([message('a', { snoozedUntil: '2026-09-09T06:00:00.000Z' })], { type: 'inbox' })).toEqual({
      apply: [{ ids: ['a'], changes: { snoozedUntil: null } }],
      undo: [{ ids: ['a'], changes: { snoozedUntil: '2026-09-09T06:00:00.000Z' } }],
    })
  })

  test('marking unread touches only the newest received message', () => {
    expect(plan([message('a'), message('bb'), sent], { type: 'unread' }).apply).toEqual([{ ids: ['bb'], changes: { read: false } }])
  })

  test('unstarring clears every star in the conversation, starring sets one', () => {
    expect(plan([message('a', { starred: true }), message('bb')], { type: 'unstar' }).apply).toEqual([{ ids: ['a'], changes: { starred: false } }])
    expect(plan([message('a'), message('bb')], { type: 'star' }).apply).toEqual([{ ids: ['bb'], changes: { starred: true } }])
  })

  test('moving to a folder files received mail out of the inbox; leaving a folder keeps its place', () => {
    expect(plan([message('a'), sent], { type: 'folder', folderId: 'f1' })).toEqual({
      apply: [{ ids: ['a'], changes: { folderId: 'f1', status: 'archived' } }],
      undo: [{ ids: ['a'], changes: { status: 'received', folderId: null } }],
    })
    expect(plan([message('a', { folderId: 'f1' })], { type: 'folder', folderId: null }).apply).toEqual([{ ids: ['a'], changes: { folderId: null } }])
    expect(plan([message('a', { folderId: 'f1' }), message('bb', { folderId: 'f2' })], { type: 'folder', folderId: null, from: 'f2' }).apply).toEqual([{ ids: ['bb'], changes: { folderId: null } }])
  })

  test('one patch covers the same change across conversations', () => {
    expect(planAction([[message('a', { read: false })], [message('bb', { read: false })]], { type: 'read' }).apply).toEqual([{ ids: ['a', 'bb'], changes: { read: true } }])
  })
})

test('actionScope takes the whole conversation, but only the draft, spam or trash a view is about', () => {
  const draft = message('d', { status: 'draft', direction: 'outbound' })
  const row = { messages: [message('a'), draft], matching: [draft] }
  expect(actionScope(row, { type: 'trash' }, 'inbox')).toEqual(row.messages)
  expect(actionScope(row, { type: 'trash' }, 'drafts')).toEqual([draft])
  expect(actionScope(row, { type: 'inbox' }, 'snoozed')).toEqual([draft])
})

test('actionsFor offers the inbox to mail that has left it, and nothing pointless for mail we sent', () => {
  expect(actionsFor('search', [{ messages: [message('a')] }])[0]).toBe('archive')
  expect(actionsFor('search', [{ messages: [message('a', { status: 'archived' })] }])[0]).toBe('inbox')
  expect(actionsFor('archived', [{ messages: [message('a'), message('b', { status: 'archived' })] }])[0]).toBe('inbox')
  expect(actionsFor('starred', [{ messages: [sent] }])).toEqual(['trash', 'folder'])
})
