import { Trans, useLingui } from '@lingui/react'
import { ArrowLeft, ChevronLeft, ChevronRight, ChevronsDownUp, ChevronsUpDown, CornerUpLeft, EllipsisVertical, Forward, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode, Ref } from 'react'
import { Button, IconButton } from '../ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu'
import { ActionButton, describeAction, useMailActions } from './actions'
import { FoldedMessage, OpenMessage } from './message-card'
import type { MessageCallbacks } from './message-card'
import { FolderChip, StarButton } from './message-row'
import { actionsFor } from '@/lib/mail-actions'
import { foldMiddle } from '@/lib/mail-rows'
import type { ConversationItem, ConversationRow } from '@/lib/mail-rows'
import { isUnread, mailStore } from '@/lib/mail-store'
import type { MessageSummary } from '@/lib/mail-store'
import { cn } from '@/lib/utils'

/** Which messages open unfolded: the newest one, the one that was asked for, and whatever has not been read. */
const initiallyOpen = (messages: Array<MessageSummary>, askedFor: string) => new Set(messages.filter((message, index) => message.status !== 'draft' && (index === messages.length - 1 || message.id === askedFor || isUnread(message))).map((message) => message.id))

export function Conversation({ row, askedFor, split, position, ownAddresses, openDrafts, replying, replySlot, onClose, onStep, onReply, onForward, onEditDraft }: {
  row: ConversationRow
  /** The message the conversation was opened with. */
  askedFor: string
  /** Shown beside the list rather than over it. */
  split: boolean
  position: { index: number; total: number } | null
  ownAddresses: Array<string>
  /** Drafts being written in a composer, which would only repeat themselves here. */
  openDrafts: ReadonlySet<string | undefined>
  replying: boolean
  /** Where an inline reply is placed. */
  replySlot: Ref<HTMLDivElement>
  onClose: () => void
  onStep: (step: 1 | -1) => void
  onReply: (message?: MessageSummary) => void
  onForward: (message?: MessageSummary) => void
  onEditDraft: (message: MessageSummary) => void
}) {
  const { i18n } = useLingui()
  const { view, folders, act } = useMailActions()
  const [open, setOpen] = useState(() => initiallyOpen(row.messages, askedFor))
  const [unfolded, setUnfolded] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const messages = row.messages.filter((message) => !openDrafts.has(message.id))
  const readable = messages.filter((message) => message.status !== 'draft')
  const allOpen = readable.every((message) => open.has(message.id))

  // A message that arrives while the conversation is open unfolds by itself.
  const ids = row.messages.map((message) => message.id).join()
  const known = useRef(ids)
  useEffect(() => {
    if (known.current === ids) return
    const before = new Set(known.current.split(','))
    known.current = ids
    const arrived = row.messages.filter((message) => !before.has(message.id) && message.status !== 'draft')
    if (arrived.length) setOpen((current) => new Set([...current, ...arrived.map((message) => message.id)]))
  }, [ids])

  // Opening a message reads it. Only opening does: "mark unread" must not be undone while the conversation closes.
  const openIds = [...open].join()
  useEffect(() => {
    const unread = [...open].filter((id) => { const message = mailStore.get(id); return message && isUnread(message) })
    if (unread.length) void mailStore.update(unread, { read: true })
  }, [openIds])

  // Start at the first message worth reading when a long history stands before it, and let the keyboard scroll.
  useEffect(() => {
    const first = scroller.current?.querySelector<HTMLElement>('[data-open-message]')
    if (first && scroller.current && first.offsetTop > scroller.current.clientHeight * 0.4) scroller.current.scrollTop = first.offsetTop - 96
    scroller.current?.focus({ preventScroll: true })
  }, [])

  const toggle = (id: string) => setOpen((current) => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next })
  const only = (message: MessageSummary): ConversationRow => ({ ...row, messages: [message], matching: [message], latest: message, starred: message.starred })
  const callbacks: MessageCallbacks = {
    reply: onReply,
    forward: onForward,
    star: (message) => void mailStore.update([message.id], { starred: !message.starred }),
    trash: (message) => act([only(message)], { type: 'trash' }),
    spam: (message) => act([only(message)], { type: 'spam' }),
  }
  const items: Array<ConversationItem> = unfolded ? messages.map((message) => ({ message })) : foldMiddle(messages, open)
  const filed = folders.filter((folder) => row.messages.some((message) => message.folderId === folder.id))

  return (
    <section aria-label={row.latest.subject || i18n._('(No subject)')} className="flex h-full min-h-0 flex-col bg-background">
      <div role="toolbar" aria-label={i18n._('Conversation actions')} className="hidden h-12 shrink-0 items-center gap-0.5 border-b pr-3 pl-2 md:flex">
        <IconButton label={i18n._(split ? 'Close' : 'Back to message list')} shortcut="u" onClick={onClose}>{split ? <X /> : <ArrowLeft />}</IconButton>
        <span className="mx-1.5 h-5 w-px bg-border" />
        <ConversationActions row={row} />
        <span className="ml-auto" />
        {position && <>
          <span className="px-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums">{position.index + 1} / {position.total}</span>
          <IconButton label={i18n._('Newer')} shortcut="k" disabled={position.index === 0} onClick={() => onStep(-1)}><ChevronLeft /></IconButton>
          <IconButton label={i18n._('Older')} shortcut="j" disabled={position.index >= position.total - 1} onClick={() => onStep(1)}><ChevronRight /></IconButton>
        </>}
      </div>

      <div ref={scroller} tabIndex={-1} className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain outline-none [scrollbar-width:thin]">
        <div>
          <header className="flex items-start gap-2 pt-4 pr-3 pb-1 pl-4 md:pt-5 md:pl-[4.5rem]">
            <h2 className="min-w-0 flex-1 text-xl leading-7 text-pretty break-words md:text-[1.375rem]">
              <span className="mr-2.5">{row.latest.subject || i18n._('(No subject)')}</span>
              <span className="inline-flex flex-wrap gap-0.5 align-middle">
                {row.messages.some((message) => message.status === 'received') && view !== 'inbox' && <FolderChip name={i18n._('Inbox')} color="var(--muted-foreground)" />}
                {filed.map((folder) => <FolderChip key={folder.id} name={folder.name} color={folder.color}><button type="button" onClick={() => act([row], { type: 'folder', folderId: null, from: folder.id })} aria-label={`${i18n._('Remove from folder')}: ${folder.name}`} title={i18n._('Remove from folder')} className="-mr-1 grid size-4 place-items-center rounded outline-none hover:bg-current/20 focus-visible:ring-2 focus-visible:ring-ring"><X className="size-3" /></button></FolderChip>)}
              </span>
            </h2>
            {messages.length > 2 && <IconButton label={i18n._(allOpen ? 'Collapse all' : 'Expand all')} onClick={() => { setUnfolded(!allOpen); setOpen(allOpen ? initiallyOpen(row.messages, '') : new Set(readable.map((message) => message.id))) }} className="-mt-1 max-md:hidden">{allOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}</IconButton>}
            <StarButton row={row} className="-mt-1 md:hidden" />
          </header>

          {items.map((item) => 'hidden' in item
            ? <button key={item.hidden[0]} type="button" onClick={() => setUnfolded(true)} className="flex w-full items-center gap-4 border-b px-4 py-1.5 text-left text-sm text-muted-foreground outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"><span className="mx-0.5 grid size-9 place-items-center rounded-full border text-xs font-medium tabular-nums">{item.hidden.length}</span><Trans id="{count, plural, one {Show # earlier message} other {Show # earlier messages}}" values={{ count: item.hidden.length }} /></button>
            : open.has(item.message.id)
              ? <div key={item.message.id} data-open-message><OpenMessage message={item.message} single={messages.length === 1} ownAddresses={ownAddresses} callbacks={callbacks} onFold={() => toggle(item.message.id)} /></div>
              : <FoldedMessage key={item.message.id} message={item.message} onOpen={() => { if (item.message.status === 'draft') onEditDraft(item.message); else toggle(item.message.id) }} />)}

          <div className={cn('px-4 pb-10 md:pl-[4.5rem]', !replying && 'max-md:hidden')}>
            <div ref={replySlot} className={cn(replying && 'pt-3')} />
            {!replying && readable.length > 0 && <ReplyButtons onReply={() => onReply()} onForward={() => onForward()} className="pt-2" />}
          </div>
        </div>
      </div>
      {readable.length > 0 && <ReplyButtons onReply={() => onReply()} onForward={() => onForward()} className="shrink-0 border-t px-4 py-2.5 md:hidden [&>button]:h-11 [&>button]:flex-1" />}
    </section>
  )
}

function ReplyButtons({ onReply, onForward, className }: { onReply: () => void; onForward: () => void; className?: string }): ReactNode {
  return (
    <div className={cn('flex gap-2', className)}>
      <Button variant="outline" onClick={onReply}><CornerUpLeft /><Trans id="Reply" /></Button>
      <Button variant="outline" onClick={onForward}><Forward /><Trans id="Forward" /></Button>
    </div>
  )
}

function ConversationActions({ row, className }: { row: ConversationRow; className?: string }) {
  const { view } = useMailActions()
  return <>{actionsFor(view, [row]).map((kind) => <ActionButton key={kind} kind={kind} rows={[row]} className={className} />)}</>
}

/** The bar over an open conversation on phones: back, the usual actions, and the rest behind a menu. */
export function ConversationBar({ row, onClose }: { row: ConversationRow; onClose: () => void }) {
  const { i18n } = useLingui()
  const { view, act } = useMailActions()
  const kinds = actionsFor(view, [row])
  const direct = kinds.filter((kind) => kind !== 'spam')
  return (
    <div className="flex h-14 items-center gap-0.5 border-b px-2">
      <IconButton label={i18n._('Back to message list')} onClick={onClose} className="size-10"><ArrowLeft /></IconButton>
      <span className="flex-1" />
      {direct.map((kind) => <ActionButton key={kind} kind={kind} rows={[row]} className="size-10" />)}
      {kinds.includes('spam') && <DropdownMenu>
        <DropdownMenuTrigger render={<IconButton label={i18n._('More')} className="size-10" />}><EllipsisVertical /></DropdownMenuTrigger>
        <DropdownMenuContent align="end"><DropdownMenuItem onClick={() => act([row], { type: 'spam' })}>{(() => { const { icon: Icon, label } = describeAction('spam', view, row.unread); return <><Icon /><Trans id={label} /></> })()}</DropdownMenuItem></DropdownMenuContent>
      </DropdownMenu>}
    </div>
  )
}

export function ConversationSkeleton() {
  return (
    <div aria-hidden="true" className="grid h-full animate-pulse content-start gap-4 p-6 md:pl-[4.5rem]">
      <span className="h-6 w-2/5 rounded-full bg-muted" />
      <span className="mt-4 flex items-center gap-4"><span className="size-10 rounded-full bg-muted" /><span className="h-3 w-44 rounded-full bg-muted" /></span>
      {[86, 94, 72, 40].map((width) => <span key={width} className="h-3 max-w-2xl rounded-full bg-muted" style={{ width: `${width}%` }} />)}
    </div>
  )
}
