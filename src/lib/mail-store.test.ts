import { describe, expect, test } from 'bun:test'
import { conversationRows } from './mail-rows'
import { categoryOf, mailStore, matchesView } from './mail-store'
import type { MessageSummary } from './mail-store'

function message(overrides: Partial<MessageSummary>): MessageSummary {
  return { id: 'm1', mailboxId: 'mbx', direction: 'inbound', folderId: null, fromAddr: 'a@example.com', toAddr: 'b@example.com', subject: 'Hi', snippet: null, status: 'received', read: false, starred: false, snoozedUntil: null, threadId: null, createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-01T00:00:00.000Z', ...overrides }
}

describe('matchesView', () => {
  const now = '2026-09-05T00:00:00.000Z'
  test('inbox hides snoozed and non-received mail', () => {
    expect(matchesView(message({}), 'inbox', undefined, now)).toBe(true)
    expect(matchesView(message({ snoozedUntil: '2026-09-06T00:00:00.000Z' }), 'inbox', undefined, now)).toBe(false)
    expect(matchesView(message({ snoozedUntil: '2026-09-04T00:00:00.000Z' }), 'inbox', undefined, now)).toBe(true)
    expect(matchesView(message({ status: 'archived' }), 'inbox', undefined, now)).toBe(false)
  })
  test('folder view filters by folder, sent by direction and status', () => {
    expect(matchesView(message({ folderId: 'f1', status: 'received' }), 'inbox', 'f1', now)).toBe(true)
    expect(matchesView(message({ folderId: null }), 'inbox', 'f1', now)).toBe(false)
    expect(matchesView(message({ direction: 'outbound', status: 'sent' }), 'sent', undefined, now)).toBe(true)
    expect(matchesView(message({ direction: 'outbound', status: 'draft' }), 'sent', undefined, now)).toBe(false)
    expect(matchesView(message({ direction: 'outbound', status: 'draft' }), 'drafts', undefined, now)).toBe(true)
  })
  test('what was thrown away is found under Spam and Trash only', () => {
    const marked = { starred: true, snoozedUntil: '2026-09-06T00:00:00.000Z', folderId: 'f1' }
    const listedIn = (status: string) => [...(['starred', 'snoozed', 'archived', 'spam', 'trash'] as const).filter((view) => matchesView(message({ ...marked, status }), view, undefined, now)), ...(matchesView(message({ ...marked, status }), 'inbox', 'f1', now) ? ['folder'] : [])]
    expect(listedIn('archived')).toEqual(['starred', 'snoozed', 'archived', 'folder'])
    expect(listedIn('trash')).toEqual(['trash'])
    expect(listedIn('spam')).toEqual(['spam'])
  })
})

describe('categoryOf', () => {
  test('important mail from another tab is shown on the main tab', () => {
    expect(categoryOf(message({ category: 'forums', importance: 1.6 }))).toBe('primary')
    expect(categoryOf(message({ category: 'promotions', importance: 1 }))).toBe('primary')
  })
  test('routine and unjudged mail keeps its tab', () => {
    expect(categoryOf(message({ category: 'forums', importance: 0.4 }))).toBe('forums')
    expect(categoryOf(message({ category: 'social', importance: null }))).toBe('social')
    expect(categoryOf(message({}))).toBe('primary')
  })
  test('mail filed under the removed Updates tab is shown on the main tab', () => {
    expect(categoryOf(message({ category: 'updates', importance: 0.2 }))).toBe('primary')
  })
})

describe('mailStore', () => {
  test('merges deltas, honours tombstones and applies optimistic updates', async () => {
    const calls: Array<string> = []
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      if (url.startsWith('/api/messages/sync')) {
        const since = new URL(url, 'https://x').searchParams.get('since')
        const payload = since
          ? { now: 200, messages: [message({ id: 'm1', read: true, updatedAt: '2026-09-02T00:00:00.000Z' })], deleted: ['m2'], full: false, truncated: false, mailboxIds: ['mbx'] }
          : { now: 100, messages: [message({ id: 'm1' }), message({ id: 'm2', createdAt: '2026-09-02T00:00:00.000Z' })], deleted: [], full: true, truncated: false, mailboxIds: ['mbx'] }
        return new Response(JSON.stringify(payload), { headers: { 'Content-Type': 'application/json' } })
      }
      return new Response(null, { status: 204 })
    }) as typeof fetch

    const listed = (view: 'inbox' | 'starred') => conversationRows(mailStore.threads('mbx'), (row) => matchesView(row, view, undefined, '2026-09-05T00:00:00.000Z'), view).flatMap((row) => row.matching.map((item) => item.id))
    await mailStore.start()
    expect(listed('inbox')).toEqual(['m1', 'm2'])

    await mailStore.update(['m2'], { starred: true })
    expect(mailStore.get('m2')?.starred).toBe(true)
    expect(calls).toContain('PATCH /api/messages/m2')

    await mailStore.sync()
    expect(listed('inbox')).toEqual(['m1'])
    expect(mailStore.get('m1')?.read).toBe(true)
    expect(listed('starred')).toEqual([])
  })

  test('sends every change, also one made while another is under way, in batches the server accepts', async () => {
    const sent: Array<{ ids?: Array<string>; status?: string }> = []
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'PATCH') sent.push(JSON.parse(String(init.body)))
      await new Promise((resolve) => setTimeout(resolve, 1))
      return new Response(null, { status: 204 })
    }) as typeof fetch
    const many = Array.from({ length: 120 }, (_, index) => `old-${index}`)
    await Promise.all([mailStore.update(many, { status: 'trash' }), mailStore.update(['m1'], { status: 'sent' })])
    expect(sent.map((body) => body.ids?.length ?? 1)).toEqual([50, 50, 20, 1])
    // Only the server knows what became of mail sent from here, so it is asked to restore it.
    expect(sent.at(-1)).toEqual({ status: 'restore' })
  })

  test('an answer from before a change does not undo it, and the sync goes again', async () => {
    const answers: Array<() => void> = []
    let status = 'archived'
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'PATCH') { status = (JSON.parse(String(init.body)) as { status: string }).status; return new Response(null, { status: 204 }) }
      if (!String(input).startsWith('/api/messages/sync')) return new Response(null, { status: 204 })
      const answer = new Response(JSON.stringify({ now: 300, messages: [message({ id: 'm1', status, updatedAt: '2030-01-01T00:00:00.000Z' })], deleted: [], full: false, truncated: false, mailboxIds: ['mbx'] }), { headers: { 'Content-Type': 'application/json' } })
      await new Promise<void>((resolve) => answers.push(resolve))
      return answer
    }) as typeof fetch
    const synced = mailStore.sync()
    while (answers.length < 1) await new Promise((resolve) => setTimeout(resolve, 1))
    await mailStore.update(['m1'], { status: 'received' })
    void mailStore.sync()
    answers[0]()
    while (answers.length < 2) await new Promise((resolve) => setTimeout(resolve, 1))
    expect(mailStore.get('m1')?.status).toBe('received')
    answers[1]()
    await synced
    expect(mailStore.get('m1')?.status).toBe('received')
  })

  test('takes in search results the sync never reached', async () => {
    await mailStore.remember([message({ id: 'ancient', createdAt: '2019-01-01T00:00:00.000Z' })])
    expect(mailStore.get('ancient')?.id).toBe('ancient')
  })
})
