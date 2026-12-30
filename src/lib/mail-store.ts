import { groupThreads } from '@/lib/email/threads'
import type { Thread } from '@/lib/email/threads'
import { MAIL_CATEGORIES } from '@/lib/email/typesafe'
import type { MailCategory, StoredCategory } from '@/lib/email/typesafe'
import type { MailView } from '@/lib/mail-views'

export type MessageSummary = {
  id: string
  mailboxId: string | null
  direction: 'inbound' | 'outbound'
  folderId: string | null
  fromAddr: string
  toAddr: string
  subject: string | null
  snippet: string | null
  status: string
  read: boolean
  starred: boolean
  snoozedUntil: string | null
  threadId: string | null
  /** Why an outbound message bounced; absent on summaries cached before this was synced. */
  deliveryError?: string | null
  /** Inbox tab, attention level and smaller findings; absent until a message has been judged. */
  category?: StoredCategory | null
  importance?: number | null
  insight?: string | null
  createdAt: string
  updatedAt: string
}

export type CachedBody<TAttachment, TSecurity> = { id: string; textBody: string | null; htmlBody: string | null; attachments: Array<TAttachment>; security: TSecurity | null; cachedAt: number }
export type MessageChanges = { read?: boolean; starred?: boolean; status?: string; snoozedUntil?: string | null; folderId?: string | null }

type SyncPayload = { now: number; messages: Array<MessageSummary>; deleted: Array<string>; full: boolean; truncated: boolean; mailboxIds: Array<string> }
type OutboxEntry = { key?: number; ids: Array<string>; changes: MessageChanges; createdAt: number }

const DB_NAME = 'qibermail'
const DB_VERSION = 1

/** Ids per request. D1 binds at most 100 values to a statement, and the mailbox ids share that room. */
const BATCH_SIZE = 50
/** Statuses the server takes as given. Any other one only it can vouch for, so it is asked to put the message back. */
const SETTABLE_STATUSES = ['received', 'archived', 'spam', 'trash']

function openDatabase() {
  return new Promise<IDBDatabase | null>((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null)
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('messages')) db.createObjectStore('messages', { keyPath: 'id' }).createIndex('mailboxId', 'mailboxId')
      if (!db.objectStoreNames.contains('bodies')) db.createObjectStore('bodies', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' })
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'key', autoIncrement: true })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
    request.onblocked = () => resolve(null)
  })
}

function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transactionDone(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

/** Runs something in one tab at a time, where the browser can arrange that. `work` handles its own failures. */
async function exclusively(name: string, work: () => Promise<void>) {
  if (typeof navigator === 'undefined' || !('locks' in navigator)) return work()
  // So only the lock itself can fail, for example in a page that is being put away. Then it goes without.
  await navigator.locks.request(name, work).catch(work)
}

class MailStore {
  private messages = new Map<string, MessageSummary>()
  private listeners = new Set<() => void>()
  private database: Promise<IDBDatabase | null> | null = null
  private cursor: number | null = null
  private syncPromise: Promise<void> | null = null
  private syncRequests = 0
  private flushing: Promise<void> | null = null
  private flushRequests = 0
  /** Messages being changed right now, whose change has not made it into the outbox yet. */
  private changing = new Map<string, number>()
  /** Counts the changes that reached the server, and which of them concerned a message last. */
  private sentCount = 0
  private lastSent = new Map<string, number>()
  private started = false
  private threadCache = new Map<string, Array<Thread<MessageSummary>>>()
  version = 0
  ready = false
  syncing = false
  offline = false
  /** The server no longer accepts this session. */
  signedOut = false
  lastSyncedAt: number | null = null

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  getVersion = () => this.version

  private emit() {
    this.version += 1
    for (const listener of this.listeners) listener()
  }

  private db() {
    this.database ??= openDatabase()
    return this.database
  }

  /** Loads the local cache, then pulls a delta from the server. Safe to call repeatedly. */
  async start() {
    if (this.started) return this.sync()
    this.started = true
    const db = await this.db()
    if (db) {
      try {
        const transaction = db.transaction(['messages', 'meta'], 'readonly')
        const rows = await requestToPromise(transaction.objectStore('messages').getAll() as IDBRequest<Array<MessageSummary>>)
        const meta = await requestToPromise(transaction.objectStore('meta').get('cursor') as IDBRequest<{ key: string; value: number } | undefined>)
        for (const row of rows) this.messages.set(row.id, row)
        this.threadCache.clear()
        this.cursor = meta?.value ?? null
      } catch (error) {
        console.warn('Mail cache unavailable', error)
      }
    }
    this.ready = true
    this.emit()
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => { this.offline = false; this.emit(); void this.sync() })
      window.addEventListener('offline', () => { this.offline = true; this.emit() })
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void this.sync() })
      this.offline = !navigator.onLine
    }
    await this.sync()
  }

  get(id: string) {
    return this.messages.get(id) ?? null
  }

  /** Pulls what changed on the server. Asked for while already running, it goes again, since the answer may predate the reason. */
  sync() {
    this.syncRequests += 1
    this.syncPromise ??= this.runSyncs()
    return this.syncPromise
  }

  private async runSyncs() {
    let handled: number
    do {
      handled = this.syncRequests
      await this.runSync()
    } while (handled !== this.syncRequests)
    this.syncPromise = null
  }

  private async runSync() {
    if (typeof fetch === 'undefined') return
    this.syncing = true
    this.emit()
    try {
      // Local changes go first, so the delta already includes them.
      await this.flushOutbox()
      const sentBefore = this.sentCount
      const response = await fetch(`/api/messages/sync${this.cursor ? `?since=${this.cursor}` : ''}`)
      if (response.status === 401) this.signedOut = true
      if (!response.ok) return
      const payload = await response.json<SyncPayload>()
      const accessible = new Set(payload.mailboxIds)
      const removed: Array<string> = []
      if (payload.full) {
        for (const [id, row] of this.messages) if (!row.mailboxId || !accessible.has(row.mailboxId)) { this.messages.delete(id); removed.push(id) }
      }
      for (const id of payload.deleted) if (this.messages.delete(id)) removed.push(id)
      const waiting = new Set((await this.readOutbox()).flatMap((entry) => entry.ids))
      const changed: Array<MessageSummary> = []
      let outdated = false
      for (const row of payload.messages) {
        // The server had not heard of the latest change here when it answered, so what is on screen is newer.
        if (waiting.has(row.id) || this.changing.has(row.id) || (this.lastSent.get(row.id) ?? 0) > sentBefore) { outdated = true; continue }
        this.messages.set(row.id, row)
        changed.push(row)
      }
      // What was passed over has to come again, so the next question starts from the same point.
      if (!outdated) this.cursor = payload.now
      this.lastSyncedAt = Date.now()
      this.offline = false
      if (changed.length || removed.length) this.threadCache.clear()
      await this.persist(changed, removed)
      if (payload.truncated && !payload.full && !outdated) void this.sync()
    } catch (error) {
      this.offline = typeof navigator !== 'undefined' && !navigator.onLine
      console.warn('Mail sync failed', error)
    } finally {
      this.syncing = false
      this.emit()
    }
  }

  private async persist(changed: Array<MessageSummary>, removed: Array<string>) {
    const db = await this.db()
    if (!db) return
    try {
      const transaction = db.transaction(['messages', 'meta'], 'readwrite')
      const store = transaction.objectStore('messages')
      for (const row of changed) store.put(row)
      for (const id of removed) store.delete(id)
      transaction.objectStore('meta').put({ key: 'cursor', value: this.cursor })
      await transactionDone(transaction)
    } catch (error) {
      console.warn('Mail cache write failed', error)
    }
  }

  /** Takes in messages found by a server search, which reaches further back than the synced ones. */
  async remember(rows: Array<MessageSummary>) {
    const added = rows.filter((row) => !this.messages.has(row.id))
    if (!added.length) return
    for (const row of added) this.messages.set(row.id, row)
    this.threadCache.clear()
    this.emit()
    await this.persist(added, [])
  }

  /** Applies a change locally right away and queues it for the server. */
  async update(ids: Array<string>, changes: MessageChanges) {
    const updatedAt = new Date().toISOString()
    const changed: Array<MessageSummary> = []
    for (const id of ids) {
      this.changing.set(id, (this.changing.get(id) ?? 0) + 1)
      const current = this.messages.get(id)
      if (!current) continue
      const next: MessageSummary = { ...current, ...changes, updatedAt }
      this.messages.set(id, next)
      changed.push(next)
    }
    this.threadCache.clear()
    this.emit()
    await this.persist(changed, [])
    await this.enqueue({ ids, changes, createdAt: Date.now() })
    // From here on the outbox tells that the change is waiting.
    for (const id of ids) {
      const others = this.changing.get(id)! - 1
      if (others) this.changing.set(id, others)
      else this.changing.delete(id)
    }
    await this.flushOutbox()
  }

  private async enqueue(entry: OutboxEntry) {
    const db = await this.db()
    if (!db) { this.memoryOutbox.push(entry); return }
    try {
      const transaction = db.transaction('outbox', 'readwrite')
      transaction.objectStore('outbox').add(entry)
      await transactionDone(transaction)
    } catch {
      this.memoryOutbox.push(entry)
    }
  }

  private memoryOutbox: Array<OutboxEntry> = []

  /** Sends queued changes in order, including any made while this runs. What fails stays queued for the next time. */
  flushOutbox() {
    this.flushRequests += 1
    // The outbox is shared by every open tab. Two of them sending the same entries could overtake each other.
    this.flushing ??= exclusively('qibermail:outbox', () => this.runFlush())
    return this.flushing
  }

  private async runFlush() {
    try {
      const db = await this.db()
      let handled: number
      do {
        handled = this.flushRequests
        for (const entry of await this.readOutbox()) {
          if (!(await this.send(entry))) { this.offline = true; this.emit(); return }
          this.sentCount += 1
          for (const id of entry.ids) this.lastSent.set(id, this.sentCount)
          if (entry.key !== undefined && db) {
            const transaction = db.transaction('outbox', 'readwrite')
            transaction.objectStore('outbox').delete(entry.key)
            await transactionDone(transaction).catch(() => undefined)
          } else {
            this.memoryOutbox = this.memoryOutbox.filter((item) => item !== entry)
          }
        }
      } while (handled !== this.flushRequests)
    } catch (error) {
      console.warn('Queued changes could not be sent', error)
    } finally {
      // In the same breath as the last look at flushRequests, so no request falls between two rounds.
      this.flushing = null
    }
  }

  private async readOutbox() {
    const db = await this.db()
    const stored: Array<OutboxEntry> = db ? await requestToPromise(db.transaction('outbox', 'readonly').objectStore('outbox').getAll() as IDBRequest<Array<OutboxEntry>>).catch(() => []) : []
    return [...stored, ...this.memoryOutbox]
  }

  private async send({ ids, changes: { status, ...rest } }: OutboxEntry) {
    if (typeof fetch === 'undefined') return false
    const changes = status ? { ...rest, status: SETTABLE_STATUSES.includes(status) ? status : 'restore' } : rest
    try {
      for (let start = 0; start < ids.length; start += BATCH_SIZE) {
        const batch = ids.slice(start, start + BATCH_SIZE)
        const single = batch.length === 1
        const response = await fetch(single ? `/api/messages/${batch[0]}` : '/api/messages/bulk', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(single ? changes : { ids: batch, ...changes }),
          // A request that hangs would hold up the outbox in every tab.
          signal: AbortSignal.timeout(30_000),
        })
        // 4xx means the server rejected it for good (e.g. message gone); drop rather than retry forever. A session
        // that has run out is no verdict: the change waits for the next sign-in.
        if (response.status >= 500 || response.status === 401) return false
      }
      return true
    } catch {
      return false
    }
  }

  /** Every conversation of a mailbox, assembled across its views. Regrouped only when a message has changed. */
  threads(mailboxId: string) {
    const cached = this.threadCache.get(mailboxId)
    if (cached) return cached
    const threads = groupThreads([...this.messages.values()].filter((message) => message.mailboxId === mailboxId))
    this.threadCache.set(mailboxId, threads)
    return threads
  }

  async getBody<TAttachment, TSecurity>(id: string): Promise<CachedBody<TAttachment, TSecurity> | null> {
    const db = await this.db()
    if (!db) return null
    try {
      return (await requestToPromise(db.transaction('bodies', 'readonly').objectStore('bodies').get(id) as IDBRequest<CachedBody<TAttachment, TSecurity> | undefined>)) ?? null
    } catch {
      return null
    }
  }

  async putBody<TAttachment, TSecurity>(body: CachedBody<TAttachment, TSecurity>) {
    const db = await this.db()
    if (!db) return
    try {
      const transaction = db.transaction('bodies', 'readwrite')
      transaction.objectStore('bodies').put(body)
      await transactionDone(transaction)
    } catch (error) {
      console.warn('Body cache write failed', error)
    }
  }

  async hasBody(id: string) {
    const db = await this.db()
    if (!db) return false
    try {
      return Boolean(await requestToPromise(db.transaction('bodies', 'readonly').objectStore('bodies').getKey(id)))
    } catch {
      return false
    }
  }

  async readMeta<T>(key: string): Promise<T | null> {
    const db = await this.db()
    if (!db) return null
    try {
      const row = await requestToPromise(db.transaction('meta', 'readonly').objectStore('meta').get(key) as IDBRequest<{ key: string; value: T } | undefined>)
      return row?.value ?? null
    } catch {
      return null
    }
  }

  async writeMeta<T>(key: string, value: T) {
    const db = await this.db()
    if (!db) return
    try {
      const transaction = db.transaction('meta', 'readwrite')
      transaction.objectStore('meta').put({ key, value })
      await transactionDone(transaction)
    } catch { /* cache only */ }
  }
}

export type MessageInsight = { loginCode?: string; phishing?: number; expectsReply?: number; meeting?: number }

/**
 * Attention score (0 routine, 1 worth attention, 2 time-critical) from which mail belongs on the main tab
 * whatever its category: a security alert or a failed payment filed under Updates is read too late there.
 */
export const SURFACE_IMPORTANCE = 1

/** Mail another tab would hide that needs attention, so it is shown on the main tab instead. */
export const isSurfaced = (message: MessageSummary) => storedTab(message) !== 'primary' && (message.importance ?? 0) >= SURFACE_IMPORTANCE

/** Unjudged, uncategorisable and legacy Updates mail all belong on the main tab. */
const storedTab = (message: MessageSummary): MailCategory =>
  MAIL_CATEGORIES.find((category) => category === message.category) ?? 'primary'

export const categoryOf = (message: MessageSummary): MailCategory => isSurfaced(message) ? 'primary' : storedTab(message)

export function readInsight(message: MessageSummary): MessageInsight | null {
  if (!message.insight) return null
  try {
    return JSON.parse(message.insight) as MessageInsight
  } catch {
    return null
  }
}

/** Thrown away: only its own view, Spam or Trash, shows it. */
export const isPutAside = (message: MessageSummary) => message.status === 'spam' || message.status === 'trash'

/** Only mail that reached us can be unread. What we wrote is stored as unread too, but that says nothing. */
export const isUnread = (message: MessageSummary) => message.direction === 'inbound' && !message.read

export function matchesView(message: MessageSummary, view: MailView, folderId: string | undefined, now: string) {
  if (view === 'sent') return message.direction === 'outbound' && ['queued', 'scheduled', 'sent', 'failed'].includes(message.status)
  if (view === 'drafts') return message.status === 'draft'
  if (view === 'archived' || view === 'spam' || view === 'trash') return message.status === view
  if (isPutAside(message)) return false
  if (view === 'starred') return message.starred
  if (view === 'snoozed') return Boolean(message.snoozedUntil && message.snoozedUntil > now)
  if (folderId) return message.folderId === folderId
  return message.status === 'received' && (!message.snoozedUntil || message.snoozedUntil <= now)
}

export const mailStore = new MailStore()
