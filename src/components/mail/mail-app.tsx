import { Trans, useLingui } from '@lingui/react'
import { getRouteApi, useLocation, useNavigate, useRouter } from '@tanstack/react-router'
import { CircleHelp, CloudOff, MailOpen, Pencil, Settings } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { AppShell } from '../app-shell'
import { Composer } from '../composer'
import type { Draft } from '../composer'
import { FolderDialog } from '../folder-dialog'
import { runSnackbarAction, showSnackbar } from '../snackbar'
import { IconButton } from '../ui/button'
import { UserMenu } from '../user-menu'
import { MailActionsProvider, SnoozeDialog } from './actions'
import type { MailActions } from './actions'
import { Conversation, ConversationBar, ConversationSkeleton } from './conversation'
import { ListToolbar, SelectionBar } from './list-toolbar'
import { MailNav } from './mail-nav'
import { fetchBody, fetchMessage } from './message-card'
import { CategoryTabs, EmptyList, ListSkeleton, MessageList } from './message-list'
import type { MessageListHandle } from './message-list'
import { QuickSettings, ShortcutHelp } from './quick-settings'
import { SearchBar } from './search-bar'
import type { Folder, Mailbox } from './types'
import { useIsDesktop } from '@/hooks/use-media-query'
import { usePreferences } from '@/hooks/use-preferences'
import { useRealtime } from '@/hooks/use-realtime'
import { useSignedInUser } from '@/hooks/use-signed-in-user'
import { senderParts } from '@/lib/avatar'
import { fitWindows, windowOffsets } from '@/lib/composer-dock'
import type { ComposerLayout } from '@/lib/composer-dock'
import { quoteForReply } from '@/lib/email/quote'
import { MAIL_CATEGORIES } from '@/lib/email/typesafe'
import type { MailCategory } from '@/lib/email/typesafe'
import { actionScope, actionsFor, isWaitingToSend, planAction } from '@/lib/mail-actions'
import type { MailAction } from '@/lib/mail-actions'
import { clampMessageListWidth } from '@/lib/mail-layout'
import { conversationRows, knownNames, mailCounts } from '@/lib/mail-rows'
import type { ConversationRow } from '@/lib/mail-rows'
import { isPutAside, mailStore, matchesView } from '@/lib/mail-store'
import type { MessageSummary } from '@/lib/mail-store'
import { suggestRows } from '@/lib/mail-suggest'
import { MAIL_VIEWS, mailLocation } from '@/lib/mail-views'
import type { ListView, MailSearch } from '@/lib/mail-views'
import { readShortcut } from '@/lib/shortcuts'
import type { ShortcutCommand } from '@/lib/shortcuts'
import { cn } from '@/lib/utils'

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Set on a conversation opened from the list, so closing it steps back there instead of piling up history. */
    fromList?: boolean
    /** Set while the full-screen composer is open on a phone, so the back gesture leaves the composer and not the app. */
    composing?: boolean
  }
}

const MAILBOX_STORAGE_KEY = 'qibermail:mailbox'
const LIST_WIDTH_KEY = 'qibermail-message-list-width'
const route = getRouteApi('/_mail')

function stored(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}
function store(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* storage unavailable */ }
}

type OpenComposer = {
  key: number
  draft: Draft
  /** The saved draft it writes to, once there is one. */
  draftId?: string
  layout: ComposerLayout
  /** The conversation an inline reply belongs to. */
  conversation?: string
}

/** The mailbox. One instance stays mounted across all views, so a half-written message survives moving between them. */
export function MailApp() {
  const { i18n } = useLingui()
  const navigate = useNavigate()
  const router = useRouter()
  const pathname = useLocation({ select: (location) => location.pathname })
  const fromList = useLocation({ select: (location) => Boolean(location.state.fromList) })
  const composing = useLocation({ select: (location) => Boolean(location.state.composing) })
  const { message: openId, mailbox: linkedMailbox, q: query } = route.useSearch()
  const { view, folderId } = mailLocation(pathname)
  const listView: ListView = query ? 'search' : folderId ? 'folder' : view
  const user = useSignedInUser(route.useRouteContext().user)
  const { density, readingPane, shortcuts } = usePreferences()
  const isDesktop = useIsDesktop()
  const split = readingPane === 'right' && isDesktop
  const layout = isDesktop && !split ? 'line' : 'stacked'

  const [mailboxes, setMailboxes] = useState<Array<Mailbox>>([])
  const [mailboxId, setMailboxId] = useState('')
  const [allFolders, setFolders] = useState<Array<Folder>>([])
  const storeVersion = useSyncExternalStore(mailStore.subscribe, mailStore.getVersion, () => 0)
  const [found, setFound] = useState<{ query: string; ids: Array<string> } | null>(null)
  const [tab, setTab] = useState<MailCategory>('primary')
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set())
  const [composers, setComposers] = useState<Array<OpenComposer>>([])
  const [replySlot, setReplySlot] = useState<HTMLDivElement | null>(null)
  const [quickSettings, setQuickSettings] = useState(false)
  const [help, setHelp] = useState(false)
  const [snoozing, setSnoozing] = useState<Array<ConversationRow> | null>(null)
  /** Conversations to file once the new folder exists; empty when it is only being created. */
  const [folderFor, setFolderFor] = useState<Array<ConversationRow> | null>(null)
  const [scrolled, setScrolled] = useState(false)
  const composerKey = useRef(0)
  const edited = useRef(new Set<number>())
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<MessageListHandle>(null)
  const rangeAnchor = useRef<string | null>(null)

  useRealtime()

  const loadFolders = useCallback(async () => {
    const rows = await fetch('/api/folders').then((response) => response.json<Array<Folder>>())
    setFolders(rows)
    void mailStore.writeMeta('folders', rows)
    return rows
  }, [])

  useEffect(() => {
    const apply = (rows: Array<Mailbox>) => {
      setMailboxes(rows)
      const preferred = linkedMailbox ?? stored(MAILBOX_STORAGE_KEY)
      setMailboxId((current) => current || (preferred && rows.some((row) => row.id === preferred) ? preferred : rows[0]?.id || ''))
    }
    void mailStore.readMeta<Array<Mailbox>>('mailboxes').then((cached) => { if (cached?.length) apply(cached) })
    void fetch('/api/mailboxes').then((response) => response.json<Array<Mailbox>>()).then((rows) => { apply(rows); void mailStore.writeMeta('mailboxes', rows) }).catch(() => undefined)
    void mailStore.readMeta<Array<Folder>>('folders').then((cached) => { if (cached) setFolders(cached) })
    void loadFolders().catch(() => undefined)
    void mailStore.start()
  }, [])

  useEffect(() => { if (mailboxId) store(MAILBOX_STORAGE_KEY, mailboxId) }, [mailboxId])
  useEffect(() => { if (linkedMailbox && mailboxes.some((mailbox) => mailbox.id === linkedMailbox)) setMailboxId(linkedMailbox) }, [linkedMailbox, mailboxes])
  useEffect(() => { if (mailStore.signedOut) location.assign('/login') }, [storeVersion])

  // A folder belongs to one mailbox, and so does a message reached by a link: the switcher follows both.
  useEffect(() => {
    const folder = allFolders.find((item) => item.id === folderId)
    if (folder) setMailboxId(folder.mailboxId)
  }, [folderId, allFolders])
  const openMailbox = openId ? mailStore.get(openId)?.mailboxId : undefined
  useEffect(() => { if (openMailbox && mailboxes.some((mailbox) => mailbox.id === openMailbox)) setMailboxId(openMailbox) }, [openMailbox, mailboxes])

  // A tapped notification hands the message to this window instead of reloading it.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent<{ type?: string; messageId?: string | null; mailboxId?: string | null } | null>) => {
      if (event.data?.type !== 'open-message' || !event.data.messageId) return
      void navigate({ to: '/inbox', search: { message: event.data.messageId, mailbox: event.data.mailboxId ?? undefined } })
      void mailStore.sync()
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [navigate])

  const now = useMemo(() => new Date().toISOString(), [storeVersion])
  const threads = mailboxId ? mailStore.threads(mailboxId) : []
  const folders = useMemo(() => allFolders.filter((folder) => folder.mailboxId === mailboxId), [allFolders, mailboxId])
  // An alias is one of our own addresses too, so mail sent to it still reads as "me".
  const ownAddresses = useMemo(() => mailboxes.flatMap((mailbox) => [mailbox.address, ...(mailbox.aliases ?? []).map((alias) => alias.address)]), [mailboxes])
  const names = useMemo(() => knownNames(threads), [threads])
  const counts = useMemo(() => mailCounts(threads, now), [threads, now])
  const unreadElsewhere = useMemo(() => new Map(mailboxes.length > 1 ? mailboxes.map((mailbox) => [mailbox.id, mailCounts(mailStore.threads(mailbox.id), now).views.inbox ?? 0]) : []), [mailboxes, now])

  // A search looks through all mail on the server, bodies included. Offline it falls back to what is on this device.
  const everything = useMemo(() => conversationRows(threads, (message) => !isPutAside(message), 'search'), [threads])
  useEffect(() => {
    if (!mailboxId || !query) { setFound(null); return }
    const controller = new AbortController()
    void fetch(`/api/messages?${new URLSearchParams({ view: 'all', mailboxId, q: query })}`, { signal: controller.signal })
      .then((response) => response.ok ? response.json<Array<MessageSummary>>() : Promise.reject(new Error(`Search responded ${response.status}`)))
      .then(async (rows) => { await mailStore.remember(rows); return rows.map((row) => row.id) })
      .catch(() => suggestRows(everything, query, 100).flatMap((row) => row.messages.map((message) => message.id)))
      .then((ids) => { if (!controller.signal.aborted) setFound({ query, ids }) })
    return () => controller.abort()
  }, [mailboxId, query])

  const listed = useMemo(() => {
    if (!query) return conversationRows(threads, (message) => matchesView(message, view, folderId, now), listView)
    if (found?.query !== query) return []
    // The server may have ranked the matches by meaning, so its order is kept.
    const rank = new Map(found.ids.map((id, index) => [id, index]))
    const best = (row: ConversationRow) => Math.min(...row.matching.map((message) => rank.get(message.id)!))
    // What has been thrown away since the search leaves the results, as the search itself leaves it out.
    return conversationRows(threads, (message) => rank.has(message.id) && !isPutAside(message), 'search').sort((a, b) => best(a) - best(b))
  }, [threads, query, found, view, folderId, now])
  // Tabs appear only once something has actually been categorised, so an install without a judgment model
  // keeps a single plain inbox. Mail judged before categories existed counts as primary.
  const tabbed = listView === 'inbox' && listed.some((row) => row.matching.some((message) => message.category))
  const rows = useMemo(() => tabbed ? listed.filter((row) => row.category === tab) : listed, [listed, tab, tabbed])
  const tabUnread = useMemo(() => new Map(MAIL_CATEGORIES.map((category) => [category, listed.filter((row) => row.unread && row.category === category).length])), [listed])
  const loading = !mailStore.ready || (query ? found?.query !== query : !listed.length && mailStore.lastSyncedAt === null && mailStore.syncing)
  const selected = rows.filter((row) => selectedIds.has(row.id))

  const openRow = useMemo(() => {
    if (!openId) return null
    const holds = (candidate: { messages: Array<MessageSummary> }) => candidate.messages.some((message) => message.id === openId)
    const thread = threads.find(holds)
    const own = thread?.messages.find((message) => message.id === openId)
    if (!thread || !own) return null
    const aside = isPutAside(own)
    return listed.find(holds) ?? conversationRows([thread], (message) => message.id === openId || (aside && message.status === own.status), listView)[0]
  }, [openId, threads, listed, listView])
  const openIndex = openRow ? rows.findIndex((row) => row.id === openRow.id) : -1
  /** The conversation on screen right now, for work that finishes after someone may have moved on. */
  const shownConversation = useRef<string | undefined>(undefined)
  shownConversation.current = openRow?.id

  // A list of its own starts from the top with nothing selected.
  const listKey = [mailboxId, view, folderId, query].join()
  useEffect(() => { setSelectedIds(new Set()); setTab('primary'); setScrolled(false) }, [listKey])

  // Warm the body cache for the newest conversations in view so they open instantly and read offline.
  const newest = rows.slice(0, 20).map((row) => row.latest).filter((message) => message.status !== 'draft').map((message) => message.id).join()
  useEffect(() => {
    if (!newest || query || mailStore.offline) return
    const guard = { cancelled: false }
    const isCancelled = () => guard.cancelled
    const timer = setTimeout(async () => {
      for (const id of newest.split(',')) {
        if (isCancelled()) return
        if (await mailStore.hasBody(id)) continue
        try {
          const body = await fetchBody(id)
          if (body) await mailStore.putBody(body)
        } catch { return }
      }
    }, 1500)
    return () => { guard.cancelled = true; clearTimeout(timer) }
  }, [newest, query])

  const title = query ? i18n._('Search results') : folderId ? folders.find((folder) => folder.id === folderId)?.name ?? '' : i18n._(MAIL_VIEWS.find((item) => item.view === view)!.label)
  useEffect(() => {
    document.title = `${counts.views.inbox ? `(${counts.views.inbox}) ` : ''}${title} – QiberMail`
    return () => { document.title = 'QiberMail' }
  }, [title, counts.views.inbox])

  function openMessage(id: string, replace = false) {
    void navigate({ to: '.', search: (previous: MailSearch) => ({ ...previous, message: id }), state: { fromList: replace ? fromList : true }, replace })
  }
  function closeConversation() {
    if (fromList) router.history.back()
    else void navigate({ to: '.', search: { q: query }, replace: true })
  }
  function open(row: ConversationRow) {
    if (row.latest.status === 'draft') void editDraft(row.latest)
    else openMessage(row.latest.id, Boolean(openRow))
  }
  function step(direction: number) {
    const next = openIndex >= 0 ? rows.at(openIndex + direction) : undefined
    if (next && openIndex + direction >= 0) openMessage(next.latest.id, true)
  }
  function switchMailbox(id: string) {
    setMailboxId(id)
    void navigate({ to: '/inbox' })
  }

  // --- acting on mail ---

  function describe(action: MailAction, count: number, wholeConversation: boolean) {
    switch (action.type) {
      case 'archive': return i18n._('{count, plural, one {Conversation archived.} other {# conversations archived.}}', { count })
      case 'trash': return wholeConversation ? i18n._('{count, plural, one {Conversation moved to the trash.} other {# conversations moved to the trash.}}', { count }) : i18n._('Message moved to the trash.')
      case 'spam': return i18n._('{count, plural, one {Reported as spam.} other {# conversations reported as spam.}}', { count })
      case 'inbox': return i18n._('{count, plural, one {Conversation moved to the inbox.} other {# conversations moved to the inbox.}}', { count })
      case 'read': return i18n._('{count, plural, one {Marked as read.} other {# conversations marked as read.}}', { count })
      case 'unread': return i18n._('{count, plural, one {Marked as unread.} other {# conversations marked as unread.}}', { count })
      case 'snooze': return i18n._('Snoozed until {date}.', { date: new Date(action.until).toLocaleString(i18n.locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) })
      case 'folder': return action.folderId ? i18n._('Moved to {folder}.', { folder: allFolders.find((folder) => folder.id === action.folderId)?.name ?? '' }) : i18n._('Removed from the folder.')
      default: return null
    }
  }

  function act(targets: Array<ConversationRow>, action: MailAction) {
    const { apply, undo } = planAction(targets.map((row) => actionScope(row, action, listView)), action)
    if (!apply.length) {
      if (action.type === 'trash' && targets.some((row) => row.messages.some(isWaitingToSend))) showSnackbar(i18n._('This message is on its way out and cannot be deleted.'))
      return
    }
    const quiet = action.type === 'star' || action.type === 'unstar'
    // A single message can be acted on from inside its conversation; the rest of it then stays.
    const shown = openRow && targets.find((row) => row.id === openRow.id)
    const rest = shown ? openRow.messages.filter((message) => message.status !== 'draft' && !shown.messages.some((item) => item.id === message.id)) : []
    const removes = !quiet && action.type !== 'read' && !(action.type === 'folder' && !action.folderId)
    const next = split && action.type !== 'unread' ? rows.at(openIndex + 1) ?? (openIndex > 0 ? rows[openIndex - 1] : undefined) : undefined
    for (const patch of apply) void mailStore.update(patch.ids, patch.changes)
    if (!quiet) setSelectedIds((current) => new Set([...current].filter((id) => !targets.some((row) => row.id === id))))
    if (shown && removes) {
      if (!rest.length) { if (next) openMessage(next.latest.id, true); else closeConversation() }
      // The address must not go on naming a message that has just been thrown away.
      else if (shown.messages.some((message) => message.id === openId)) openMessage(rest.at(-1)!.id, true)
    }
    const message = describe(action, targets.length, !rest.length)
    if (message) showSnackbar(message, { label: i18n._('Undo'), run: () => { for (const patch of undo) void mailStore.update(patch.ids, patch.changes) } })
  }

  const person = (value: string) => { const { name, address } = senderParts(value); return { name: name === address ? names.get(address.toLowerCase()) ?? address : name, address } }
  const owned = mailboxes.find((mailbox) => mailbox.id === mailboxId)?.owned ?? false
  const actions: MailActions = { view: listView, folderId, owned, folders, person, act, pickSnooze: setSnoozing, createFolder: setFolderFor }

  async function folderCreated(name: string) {
    const targets = folderFor ?? []
    setFolderFor(null)
    const created = (await loadFolders().catch(() => [])).find((folder) => folder.mailboxId === mailboxId && folder.name === name)
    if (created && targets.length) act(targets, { type: 'folder', folderId: created.id })
  }

  function toggle(row: ConversationRow, range: boolean) {
    const from = rows.findIndex((item) => item.id === rangeAnchor.current)
    const to = rows.findIndex((item) => item.id === row.id)
    const select = !selectedIds.has(row.id)
    const touched = range && from >= 0 ? rows.slice(Math.min(from, to), Math.max(from, to) + 1) : [row]
    rangeAnchor.current = row.id
    setSelectedIds((current) => { const next = new Set(current); for (const item of touched) if (select) next.add(item.id); else next.delete(item.id); return next })
  }

  // --- writing mail ---

  /** Puts one composer in front; the others make room for it. */
  const arrange = (windows: Array<OpenComposer>, front: number) => fitWindows(windows, front, window.innerWidth)
  function compose(draft: Draft, conversation?: string) {
    const key = ++composerKey.current
    setComposers((current) => {
      // A draft takes a moment to load, long enough to ask for it twice.
      if (draft.id && current.some((item) => item.draftId === draft.id)) return current
      const others = current
        // A reply nobody has touched gives way to the next one; one with text moves out of the conversation.
        .filter((item) => !(conversation && item.layout === 'inline' && !edited.current.has(item.key)))
        .map((item): OpenComposer => (conversation && item.layout === 'inline') || item.layout === 'expanded' ? { ...item, layout: 'docked' } : item)
      return arrange([...others, { key, draft, draftId: draft.id, conversation, layout: conversation && isDesktop ? 'inline' : 'docked' }], key)
    })
  }
  const setLayout = (key: number, next: ComposerLayout) => setComposers((current) => arrange(current.map((item) => item.key === key ? { ...item, layout: next } : item), key))

  // On a phone the composer covers everything, so it gets a place in the history: back folds it down to a bar.
  const covering = !isDesktop && composers.some((item) => item.layout === 'docked' || item.layout === 'expanded')
  const covered = useRef(false)
  useEffect(() => {
    if (covering && !covered.current) void navigate({ to: '.', search: (previous: MailSearch) => previous, state: { fromList, composing: true } })
    if (!covering && covered.current && composing) router.history.back()
    covered.current = covering
  }, [covering])
  useEffect(() => {
    if (!composing && covered.current) setComposers((current) => current.filter((item) => edited.current.has(item.key) || item.layout === 'minimized').map((item): OpenComposer => ({ ...item, layout: 'minimized' })))
  }, [composing])
  const dropComposer = (key: number) => { edited.current.delete(key); setComposers((current) => current.filter((item) => item.key !== key)) }

  // Back in the list, the keyboard goes on from the conversation that was just read.
  const lastOpen = useRef<string | null>(null)
  useEffect(() => {
    if (openRow) lastOpen.current = openRow.id
    else if (lastOpen.current) { if (isDesktop && !split) listRef.current?.focus(lastOpen.current); lastOpen.current = null }
  }, [openRow?.id])

  // Leaving a conversation takes its reply along if anything was written, instead of losing it.
  useEffect(() => {
    setComposers((current) => {
      const left = (item: OpenComposer) => item.layout === 'inline' && item.conversation !== openRow?.id
      if (!current.some(left)) return current
      return current.filter((item) => !left(item) || edited.current.has(item.key)).map((item): OpenComposer => left(item) ? { ...item, layout: 'minimized' } : item)
    })
  }, [openRow?.id])

  async function bodyText(id: string) {
    const cached = await mailStore.getBody(id)
    return (cached ?? await fetchBody(id).catch(() => null))?.textBody ?? null
  }

  // Answers the newest message of the conversation, or the one given, so a reply can go to any earlier message.
  async function respond(mode: 'reply' | 'forward', target?: MessageSummary) {
    const message = target ?? openRow?.messages.filter((item) => item.status !== 'draft').at(-1)
    if (!message) return
    const conversation = openRow?.id
    const quote = quoteForReply({ fromAddr: message.fromAddr, createdAt: message.createdAt, textBody: await bodyText(message.id) }, i18n.locale)
    const subject = message.subject ?? ''
    const outbound = message.direction === 'outbound'
    if (mode === 'forward') return compose({ subject: /^fwd?:/i.test(subject) ? subject : `Fwd: ${subject}`, text: quote })
    compose({
      to: senderParts(outbound ? message.toAddr : message.fromAddr).address,
      subject: /^re:/i.test(subject) ? subject : `Re: ${subject}`,
      quoted: quote,
      replyTo: message.id,
      // Reply from the address the message reached, so a conversation on an alias stays on that alias.
      fromAddress: senderParts(outbound ? message.fromAddr : message.toAddr).address,
      // Someone who has moved on while the quote was loading gets the reply in a window of its own.
    }, conversation === shownConversation.current ? conversation : undefined)
  }

  async function editDraft(message: MessageSummary) {
    const already = composers.find((item) => item.draftId === message.id)
    if (already) return setLayout(already.key, already.layout === 'inline' ? 'inline' : 'docked')
    // Always as the server has it: what this device remembers may be an older version, which the autosave would write back.
    const draft = (await fetchMessage(message.id).catch(() => null))?.message
    if (!draft) return showSnackbar(i18n._('The draft could not be loaded.'), { label: i18n._('Try again'), run: () => void editDraft(message) })
    // A draft does not store what it answers. Its conversation tells, but only mail exchanged with the same person counts:
    // the answer names the message it replies to, and that is nobody else's business.
    const to = senderParts(draft.toAddr).address.toLowerCase()
    const answered = /^re:/i.test(draft.subject ?? '')
      ? threads.find((thread) => thread.messages.some((item) => item.id === message.id))?.messages.filter((item) => item.status !== 'draft' && senderParts(item.direction === 'inbound' ? item.fromAddr : item.toAddr).address.toLowerCase() === to).at(-1)
      : undefined
    compose({ id: draft.id, to: draft.toAddr, subject: draft.subject ?? '', text: draft.textBody ?? '', replyTo: answered?.id })
  }

  function sent(key: number, messageId: string | undefined, scheduledAt: Date | null) {
    dropComposer(key)
    void mailStore.sync()
    if (scheduledAt) showSnackbar(i18n._('Scheduled for {date}.', { date: scheduledAt.toLocaleString(i18n.locale, { dateStyle: 'medium', timeStyle: 'short' }) }))
    else showSnackbar(i18n._('Message sent.'), messageId ? { label: i18n._('View'), run: () => void navigate({ to: '/sent', search: { message: messageId } }) } : undefined)
  }
  function closed(key: number, kept: boolean) {
    dropComposer(key)
    if (kept) showSnackbar(i18n._('Draft saved'), { label: i18n._('View'), run: () => void navigate({ to: '/drafts' }) })
  }
  function discarded(key: number, draft: Draft) {
    dropComposer(key)
    if (draft.text?.trim() || draft.files?.length || (draft.subject && !draft.replyTo)) showSnackbar(i18n._('Draft discarded.'), { label: i18n._('Undo'), run: () => compose(draft) })
  }

  // --- keyboard ---

  const pendingJump = useRef(false)
  const onKey = useRef<(event: KeyboardEvent) => void>(() => undefined)
  useEffect(() => {
    onKey.current = (event) => {
      if (!shortcuts || event.defaultPrevented || event.isComposing) return
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('input:not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable=true], [role=menu], dialog') || document.querySelector('dialog[open], [role=menu]')) return
      const { shortcut, pending } = readShortcut(event, pendingJump.current)
      pendingJump.current = pending
      if (!shortcut) return
      if ('go' in shortcut) { event.preventDefault(); void navigate({ to: MAIL_VIEWS.find((item) => item.view === shortcut.go)!.href }); return }
      if (runShortcut(shortcut.command, event.key.startsWith('Arrow'))) event.preventDefault()
    }
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey.current(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  /** Returns whether the key did something, so it is kept from the browser only then. */
  function runShortcut(command: ShortcutCommand, arrow: boolean): boolean {
    const cursor = listRef.current?.current()
    const targets = openRow ? [openRow] : selected.length ? selected : cursor ? [cursor] : []
    const run = (action: () => void) => { action(); return true }
    switch (command) {
      case 'compose': return run(() => compose({}))
      case 'search': return run(() => searchRef.current?.focus())
      case 'help': return run(() => setHelp(true))
      case 'undo': return run(runSnackbarAction)
      case 'next':
      case 'previous': {
        // Arrows scroll the message that is being read.
        if (openRow && arrow) return false
        const direction = command === 'next' ? 1 : -1
        return run(() => { if (openRow) step(direction); else listRef.current?.move(direction) })
      }
      case 'back':
        if (openRow) return run(closeConversation)
        if (selectedIds.size) return run(() => setSelectedIds(new Set()))
        return false
      case 'reply':
      case 'forward': return openRow ? run(() => void respond(command)) : false
      case 'select': return targets.length && !openRow && cursor ? run(() => toggle(cursor, false)) : false
      case 'star': return targets.length ? run(() => act(targets, { type: targets.every((row) => row.starred) ? 'unstar' : 'star' })) : false
      case 'snooze': return targets.length && actionsFor(listView, targets).includes('snooze') ? run(() => setSnoozing(targets)) : false
      default: {
        const kind = command === 'unread' ? 'read' : command
        if (!targets.length || !actionsFor(listView, targets).includes(kind)) return false
        const inList = !openRow
        return run(() => {
          act(targets, { type: command })
          // The next conversation has moved up under the cursor; keep the keyboard on it.
          if (inList && kind !== 'read') requestAnimationFrame(() => listRef.current?.move(0))
        })
      }
    }
  }

  // --- the split view's divider ---

  const splitRef = useRef<HTMLDivElement>(null)
  const [listWidth, setListWidth] = useState(416)
  const fitList = (width: number) => { const fitted = clampMessageListWidth(width, splitRef.current?.getBoundingClientRect().width ?? window.innerWidth); setListWidth(fitted); return fitted }
  useEffect(() => {
    if (!split) return
    const wanted = Number(stored(LIST_WIDTH_KEY) ?? 416) || 416
    const fit = () => fitList(wanted)
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [split])

  const waiting = Boolean(openId) && !openRow && !mailStore.lastSyncedAt && !mailStore.offline
  const conversation = openRow
    ? <Conversation
      key={openRow.id}
      row={openRow}
      askedFor={openId!}
      split={split}
      position={openIndex >= 0 ? { index: openIndex, total: rows.length } : null}
      ownAddresses={ownAddresses}
      openDrafts={new Set(composers.map((item) => item.draftId))}
      replying={composers.some((item) => item.layout === 'inline' && item.conversation === openRow.id)}
      replySlot={setReplySlot}
      onClose={closeConversation}
      onStep={step}
      onReply={(message) => void respond('reply', message)}
      onForward={(message) => void respond('forward', message)}
      onEditDraft={(message) => void editDraft(message)}
    />
    : waiting ? <ConversationSkeleton /> : null

  const offsets = windowOffsets(composers)

  return (
    <MailActionsProvider value={actions}>
      <AppShell
        nav={<MailNav active={query ? null : { view, folderId }} folders={folders} counts={counts} onCompose={() => compose({})} onCreateFolder={() => setFolderFor([])} />}
        bar={<SearchBar ref={searchRef} query={query ?? ''} suggest={(text) => suggestRows(everything, text, 6)} onSearch={(q) => void navigate({ to: '.', search: q ? { q } : {} })} person={person} onOpen={(row) => openMessage(row.latest.id)} />}
        actions={<>
          <IconButton label={i18n._('Keyboard shortcuts')} shortcut="?" onClick={() => setHelp(true)} className="size-10 [&_svg]:size-5"><CircleHelp /></IconButton>
          <IconButton label={i18n._('Quick settings')} aria-expanded={quickSettings} onClick={() => setQuickSettings(!quickSettings)} className={cn('mr-1 size-10 [&_svg]:size-5', quickSettings && 'bg-accent')}><Settings /></IconButton>
        </>}
        account={<UserMenu user={user} mailboxes={mailboxes} mailboxId={mailboxId} unread={unreadElsewhere} onSwitchMailbox={switchMailbox} />}
        overlayBar={openRow ? <ConversationBar row={openRow} onClose={closeConversation} /> : selected.length > 0 ? <SelectionBar selected={selected} onClear={() => setSelectedIds(new Set())} /> : undefined}
        panel={quickSettings && <QuickSettings onClose={() => setQuickSettings(false)} onShowShortcuts={() => setHelp(true)} />}
      >
        {mailStore.offline && <p role="status" className="flex shrink-0 items-center gap-2 bg-warning/12 px-4 py-1.5 text-xs"><CloudOff className="size-3.5 text-warning" /><Trans id="You are offline. Mail saved on this device is shown, and your changes are sent once you are back." /></p>}
        <div ref={splitRef} className="relative flex min-h-0 flex-1" style={{ '--list-width': `${listWidth}px` } as React.CSSProperties}>
          <div inert={!split && Boolean(conversation)} className={cn('flex min-w-0 flex-col', split ? 'w-(--list-width) shrink-0' : 'flex-1')}>
            <ListToolbar rows={rows} selected={selected} title={listView === 'search' || listView === 'folder' ? title : undefined} onSelect={(next) => setSelectedIds(new Set(next.map((row) => row.id)))} />
            <h1 className="sr-only">{title}</h1>
            {!tabbed && <p aria-hidden="true" className="shrink-0 px-5 pt-3 pb-1.5 text-[13px] font-medium text-muted-foreground md:hidden">{title}</p>}
            {tabbed && <CategoryTabs value={tab} unread={tabUnread} onChange={(next) => { setTab(next); setSelectedIds(new Set()) }} />}
            {loading
              ? <ListSkeleton />
              : rows.length
                ? <MessageList key={`${listKey}:${tab}:${layout}`} ref={listRef} rows={rows} layout={layout} density={density} touch={!isDesktop} selected={selectedIds} openId={openRow?.id ?? null} onOpen={open} onToggle={toggle} onScrolled={setScrolled} />
                : <EmptyList view={listView} category={tabbed ? tab : undefined} />}
          </div>
          {split
            ? <>
              <Divider width={listWidth} onResize={(clientX) => fitList(clientX - (splitRef.current?.getBoundingClientRect().left ?? 0))} onStep={(delta) => store(LIST_WIDTH_KEY, String(fitList(listWidth + delta)))} onDone={() => store(LIST_WIDTH_KEY, String(listWidth))} />
              <div className="min-w-0 flex-1">{conversation ?? <div className="grid h-full place-content-center justify-items-center gap-3 text-sm text-muted-foreground"><MailOpen className="size-12 opacity-60" strokeWidth={1.25} /><Trans id="Select a message to read it." /></div>}</div>
            </>
            : conversation && <div className="absolute inset-0 z-20">{conversation}</div>}
        </div>
      </AppShell>

      {!openRow && !selected.length && <button type="button" onClick={() => compose({})} className={cn('fixed right-4 z-30 flex h-14 items-center rounded-2xl bg-compose px-4 text-[15px] font-medium text-compose-foreground shadow-menu outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden [&_svg]:size-6', composers.length ? 'bottom-16' : 'bottom-5')}><Pencil aria-hidden="true" /><span className={cn('grid transition-[grid-template-columns,margin,opacity] duration-200', scrolled ? 'ml-0 grid-cols-[0fr] opacity-0' : 'ml-3 grid-cols-[1fr]')}><span className="overflow-hidden whitespace-nowrap"><Trans id="Compose" /></span></span></button>}

      {composers.map((item, index) => (
        <Composer
          key={item.key}
          mailboxes={mailboxes}
          mailboxId={mailboxId}
          draft={item.draft}
          layout={item.layout}
          slot={item.conversation === openRow?.id ? replySlot : null}
          offset={offsets[index]}
          onLayout={(next) => setLayout(item.key, next)}
          onDirty={() => edited.current.add(item.key)}
          onDraftId={(draftId) => setComposers((current) => current.map((other) => other.key === item.key ? { ...other, draftId } : other))}
          onClose={(kept) => closed(item.key, kept)}
          onDiscard={(draft) => discarded(item.key, draft)}
          onSent={(messageId, scheduledAt) => sent(item.key, messageId, scheduledAt)}
        />
      ))}
      <SnoozeDialog rows={snoozing} onClose={() => setSnoozing(null)} />
      <FolderDialog open={folderFor !== null} mailboxId={mailboxId} onClose={() => setFolderFor(null)} onSaved={(name) => void folderCreated(name)} />
      <ShortcutHelp open={help} onClose={() => setHelp(false)} />
    </MailActionsProvider>
  )
}

/** The bar between the list and the reading pane; drag it, or use the arrow keys. */
function Divider({ width, onResize, onStep, onDone }: { width: number; onResize: (clientX: number) => void; onStep: (delta: number) => void; onDone: () => void }) {
  const { i18n } = useLingui()
  return (
    <button
      type="button"
      role="separator"
      aria-label={i18n._('Resize message list')}
      aria-orientation="vertical"
      aria-valuemin={288}
      aria-valuemax={1600}
      aria-valuenow={Math.round(width)}
      className="group relative z-10 -mx-1.5 w-3 shrink-0 cursor-col-resize touch-none outline-none"
      onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) onResize(event.clientX) }}
      onPointerUp={(event) => { event.currentTarget.releasePointerCapture(event.pointerId); onDone() }}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        event.stopPropagation()
        onStep(event.key === 'ArrowLeft' ? -24 : 24)
      }}
    ><span className="absolute inset-y-0 left-1/2 w-px bg-border transition-colors group-hover:w-0.5 group-hover:bg-primary group-focus-visible:w-0.5 group-focus-visible:bg-primary" /></button>
  )
}
