import { describe, expect, test } from 'bun:test'
import { groupThreads } from './email/threads'
import { actionScope, actionsFor, planAction } from './mail-actions'
import type { MailAction } from './mail-actions'
import { conversationRows } from './mail-rows'
import { matchesView } from './mail-store'
import type { MessageSummary } from './mail-store'
import { MAIL_VIEWS } from './mail-views'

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

  test('what is archived or filed does not stay snoozed, until that is undone', () => {
    const until = '2026-09-09T06:00:00.000Z'
    expect(plan([message('a', { snoozedUntil: until })], { type: 'archive' })).toEqual({
      apply: [{ ids: ['a'], changes: { status: 'archived', snoozedUntil: null } }],
      undo: [{ ids: ['a'], changes: { status: 'received', snoozedUntil: until } }],
    })
    expect(plan([message('a', { snoozedUntil: until })], { type: 'folder', folderId: 'f1' })).toEqual({
      apply: [{ ids: ['a'], changes: { folderId: 'f1', status: 'archived', snoozedUntil: null } }],
      undo: [{ ids: ['a'], changes: { status: 'received', snoozedUntil: until, folderId: null } }],
    })
    // Archived before that was so: archiving once more takes it out of Snoozed.
    expect(plan([message('a', { status: 'archived', snoozedUntil: until })], { type: 'archive' }).apply).toEqual([{ ids: ['a'], changes: { status: 'archived', snoozedUntil: null } }])
  })

  test('reading and marking unread concern received mail, the latter only its newest message', () => {
    expect(plan([message('a'), message('bb'), sent], { type: 'unread' }).apply).toEqual([{ ids: ['bb'], changes: { read: false } }])
    expect(plan([sent], { type: 'unread' }).apply).toEqual([])
    expect(plan([message('a', { read: false }), { ...sent, read: false }], { type: 'read' }).apply).toEqual([{ ids: ['a'], changes: { read: true } }])
  })

  test('unstarring clears every star in the conversation, starring sets one', () => {
    expect(plan([message('a', { starred: true }), message('bb')], { type: 'unstar' }).apply).toEqual([{ ids: ['a'], changes: { starred: false } }])
    expect(plan([message('a'), message('bb')], { type: 'star' }).apply).toEqual([{ ids: ['bb'], changes: { starred: true } }])
  })

  test('a star does not go to a draft, which is gone once it is sent, unless there is nothing else', () => {
    const draft = message('draft', { direction: 'outbound', status: 'draft' })
    expect(plan([message('a'), draft], { type: 'star' }).apply).toEqual([{ ids: ['a'], changes: { starred: true } }])
    expect(plan([draft], { type: 'star' }).apply).toEqual([{ ids: ['draft'], changes: { starred: true } }])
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
  const row = (...messages: Array<MessageSummary>) => [{ messages, matching: messages }]
  expect(actionsFor('search', row(message('a')))[0]).toBe('archive')
  expect(actionsFor('search', row(message('a', { status: 'archived' })))[0]).toBe('inbox')
  expect(actionsFor('archived', row(message('a'), message('b', { status: 'archived' })))[0]).toBe('inbox')
  expect(actionsFor('starred', row(sent))).toEqual(['trash', 'folder'])
  const gone = message('gone', { direction: 'outbound', status: 'trash' })
  expect(actionsFor('trash', [{ messages: [message('a'), gone], matching: [gone] }])).toEqual(['inbox'])
})

test('starring and marking unread show in the line they were done from, and can be taken back there, in every view', () => {
  const conversation = [
    message('1', { starred: true, read: false }),
    message('22', { folderId: 'f1', status: 'archived' }),
    message('333', { snoozedUntil: '2026-09-09T06:00:00.000Z' }),
    message('4444', { status: 'spam' }),
    message('55555', { status: 'trash' }),
    message('666666', { direction: 'outbound', status: 'sent', fromAddr: 'b@example.com', toAddr: 'a@example.com', read: false }),
    message('7777777', { direction: 'outbound', status: 'draft', fromAddr: 'b@example.com', toAddr: 'a@example.com', read: false }),
  ]
  for (const { view, folderId } of [...MAIL_VIEWS.map((item) => ({ view: item.view, folderId: undefined })), { view: 'inbox' as const, folderId: 'f1' }]) {
    const listView = folderId ? 'folder' : view
    let messages = conversation
    const line = () => conversationRows(groupThreads(messages), (item) => matchesView(item, view, folderId, '2026-09-05T00:00:00.000Z'), listView).at(0)
    const act = (action: MailAction) => {
      const { apply } = planAction([actionScope(line()!, action, listView)], action)
      messages = messages.map((item) => Object.assign({}, item, ...apply.filter((patch) => patch.ids.includes(item.id)).map((patch) => patch.changes)))
    }
    if (actionsFor(listView, [line()!]).includes('read')) {
      act({ type: 'read' })
      expect([listView, line()?.unread]).toEqual([listView, false])
      act({ type: 'unread' })
      expect([listView, line()?.unread]).toEqual([listView, true])
    }
    if (view === 'starred') continue
    act({ type: 'unstar' })
    expect([listView, line()?.starred]).toEqual([listView, false])
    act({ type: 'star' })
    expect([listView, line()?.starred]).toEqual([listView, true])
  }
})
