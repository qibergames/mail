import { Trans, useLingui } from '@lingui/react'
import type { LucideIcon } from 'lucide-react'
import { Archive, Check, Copy, Inbox, Star, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { showSnackbar } from '../snackbar'
import { IconButton } from '../ui/button'
import { Avatar } from '../ui/avatar'
import { Checkbox } from '../ui/checkbox'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '../ui/context-menu'
import { ActionButton, describeAction, useMailActions } from './actions'
import { senderParts } from '@/lib/avatar'
import { actionsFor } from '@/lib/mail-actions'
import type { ActionKind } from '@/lib/mail-actions'
import { formatListDate } from '@/lib/mail-dates'
import type { ConversationRow } from '@/lib/mail-rows'
import { isSurfaced, isUnread, readInsight } from '@/lib/mail-store'
import type { MessageSummary } from '@/lib/mail-store'
import type { Density } from '@/lib/preferences'
import { cn } from '@/lib/utils'

export type RowLayout = 'line' | 'stacked'

/** Whom a conversation is with: everyone who wrote in it, or the recipient when only we did. */
function useParticipants(row: ConversationRow) {
  const { i18n } = useLingui()
  const { view, person } = useMailActions()
  if (view === 'drafts') return [{ name: i18n._('Draft'), unread: false, draft: true }]
  if (view === 'sent' || !row.messages.some((message) => message.direction === 'inbound')) return [{ name: `${i18n._('To')}: ${person(row.latest.toAddr).name || '—'}`, unread: false, draft: false }]
  const people = new Map<string, { name: string; unread: boolean; draft: boolean }>()
  for (const message of row.messages) {
    const draft = message.status === 'draft'
    const name = draft ? i18n._('Draft') : message.direction === 'outbound' ? i18n._('me') : senderParts(message.fromAddr).name
    people.set(name, { name, unread: Boolean(people.get(name)?.unread) || isUnread(message), draft })
  }
  return [...people.values()]
}

function Participants({ row }: { row: ConversationRow }) {
  const people = useParticipants(row)
  return <>
    <span className="truncate">{people.map((person, index) => <span key={person.name} className={cn(person.draft ? 'text-danger' : person.unread && row.unread ? 'font-bold' : 'font-normal')}>{index > 0 && ', '}{person.name}</span>)}</span>
    {row.messages.length > 1 && <span className="ml-1.5 shrink-0 text-xs font-normal text-muted-foreground tabular-nums">{row.messages.length}</span>}
  </>
}

const chip = 'mr-1.5 inline-flex h-5 max-w-36 shrink-0 items-center gap-1 rounded px-1.5 text-xs font-medium'

/** The small marks before a subject: where the mail is filed, and what to know before opening it. */
function Chips({ row }: { row: ConversationRow }) {
  const { i18n } = useLingui()
  const { view, folders, folderId } = useMailActions()
  const filed = new Set(row.messages.map((message) => message.folderId))
  const code = readInsight(row.latest)?.loginCode
  const sending: Record<string, string> = { scheduled: 'Scheduled', queued: 'Sending', failed: 'Not delivered' }
  const state = row.latest.direction === 'outbound' ? sending[row.latest.status] : undefined
  return <>
    {view === 'inbox' && row.category === 'primary' && row.matching.some(isSurfaced) && <span className={cn(chip, 'bg-warning/12 text-warning')} title={i18n._('Shown here from another tab because it needs your attention')}><Trans id="Important" /></span>}
    {state && <span className={cn(chip, row.latest.status === 'failed' ? 'bg-danger/12 text-danger' : 'bg-field text-muted-foreground')}><Trans id={state} /></span>}
    {(view === 'search' || view === 'starred') && row.messages.some((message) => message.status === 'received') && <span className={cn(chip, 'bg-field text-muted-foreground')}><Trans id="Inbox" /></span>}
    {folders.filter((folder) => filed.has(folder.id) && folder.id !== folderId).map((folder) => <FolderChip key={folder.id} name={folder.name} color={folder.color} />)}
    {code && <button type="button" onClick={() => void copyCode(code, i18n._('Code copied.'))} title={i18n._('Copy code')} aria-label={`${i18n._('Copy code')}: ${code}`} className={cn(chip, 'pointer-events-auto relative z-10 bg-secondary font-mono text-secondary-foreground outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring')}>{code}<Copy className="size-3" /></button>}
  </>
}

export function FolderChip({ name, color, children }: { name: string; color: string; children?: React.ReactNode }) {
  return <span className={chip} style={{ backgroundColor: `color-mix(in oklab, ${color} 16%, transparent)`, color: `color-mix(in oklab, ${color} 62%, var(--foreground))` }}><span className="truncate">{name}</span>{children}</span>
}

export async function copyCode(code: string, done: string) {
  try { await navigator.clipboard.writeText(code); showSnackbar(done) } catch { /* no clipboard access: the code is still there to read */ }
}

export function StarButton({ row, className }: { row: ConversationRow; className?: string }) {
  const { i18n } = useLingui()
  const { act } = useMailActions()
  return <IconButton label={i18n._(row.starred ? 'Unstar' : 'Star')} shortcut="s" aria-pressed={row.starred} onClick={() => act([row], { type: row.starred ? 'unstar' : 'star' })} className={className}><Star className={cn(row.starred && 'fill-star text-star')} /></IconButton>
}

const swipeActions: Partial<Record<ActionKind, { icon: LucideIcon; className: string }>> = {
  archive: { icon: Archive, className: 'bg-success' },
  inbox: { icon: Inbox, className: 'bg-primary' },
  trash: { icon: Trash2, className: 'bg-danger' },
}

/**
 * Touch gestures of a row: swiping sideways runs the view's first action, holding selects. The pointer events only
 * arrive for sideways movement, because the browser keeps vertical scrolling to itself (touch-action: pan-y).
 */
function useTouchGestures({ enabled, swipe, hold }: { enabled: boolean; swipe?: () => void; hold: () => void }) {
  const surface = useRef<HTMLDivElement>(null)
  const gesture = useRef<{ x: number; y: number; moved: boolean; timer: ReturnType<typeof setTimeout> } | null>(null)
  const swallowClick = useRef(false)
  const [side, setSide] = useState<'left' | 'right' | null>(null)
  const settle = (offset: string) => {
    if (!surface.current) return
    surface.current.style.transition = 'transform 160ms cubic-bezier(0.2, 0, 0, 1)'
    surface.current.style.transform = offset
  }
  const end = () => { if (gesture.current) clearTimeout(gesture.current.timer); gesture.current = null }
  if (!enabled) return { surface, side: null, handlers: {} }
  return {
    surface,
    side,
    handlers: {
      onPointerDown: (event: ReactPointerEvent) => {
        if (event.pointerType !== 'touch') return
        swallowClick.current = false
        gesture.current = { x: event.clientX, y: event.clientY, moved: false, timer: setTimeout(() => { swallowClick.current = true; end(); hold() }, 450) }
      },
      onPointerMove: (event: ReactPointerEvent) => {
        const current = gesture.current
        if (!current || !surface.current) return
        const dx = event.clientX - current.x
        if (!current.moved) {
          if (Math.abs(event.clientY - current.y) > 10) return end()
          if (Math.abs(dx) < 12) return
          clearTimeout(current.timer)
          if (!swipe) return end()
          current.moved = true
          swallowClick.current = true
          event.currentTarget.setPointerCapture(event.pointerId)
          surface.current.style.transition = 'none'
        }
        setSide(dx > 0 ? 'right' : 'left')
        surface.current.style.transform = `translateX(${dx}px)`
      },
      onPointerUp: (event: ReactPointerEvent) => {
        const current = gesture.current
        end()
        if (!current?.moved || !surface.current) return
        const dx = event.clientX - current.x
        if (Math.abs(dx) < surface.current.offsetWidth * 0.32) { settle(''); setSide(null); return }
        settle(`translateX(${dx > 0 ? 100 : -100}%)`)
        setTimeout(() => { swipe?.(); settle(''); setSide(null) }, 150)
      },
      onPointerCancel: () => { end(); settle(''); setSide(null) },
      onClickCapture: (event: React.MouseEvent) => { if (swallowClick.current) { event.preventDefault(); event.stopPropagation(); swallowClick.current = false } },
    },
  }
}

export function MessageRow({ row, layout, density, touch, selected, selecting, open, onOpen, onToggle }: {
  row: ConversationRow
  layout: RowLayout
  density: Density
  /** Phones get gestures where a mouse gets hover buttons and a right-click menu. */
  touch: boolean
  selected: boolean
  selecting: boolean
  open: boolean
  onOpen: () => void
  onToggle: (range: boolean) => void
}) {
  const { i18n } = useLingui()
  const { view, act } = useMailActions()
  const people = useParticipants(row)
  const kinds = actionsFor(view, [row])
  const first = kinds.find((kind) => swipeActions[kind])
  const swipe = first && swipeActions[first] ? { ...swipeActions[first], run: () => act([row], { type: first as 'archive' | 'inbox' | 'trash' }) } : undefined
  const { surface, side, handlers } = useTouchGestures({ enabled: touch, swipe: swipe?.run, hold: () => onToggle(false) })

  const subject = row.latest.subject || i18n._('(No subject)')
  const snoozed = view === 'snoozed' && row.latest.snoozedUntil
  const date = snoozed
    ? new Date(row.latest.snoozedUntil!).toLocaleString(i18n.locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : formatListDate(row.latest.createdAt, i18n.locale)
  const fullDate = new Date(row.latest.createdAt).toLocaleString(i18n.locale, { dateStyle: 'long', timeStyle: 'short' })
  const label = [row.unread ? i18n._('Unread') : '', people.map((person) => person.name).join(', '), subject, date].filter(Boolean).join(', ')
  // The whole line opens the conversation; the controls lie on top of this button instead of inside it.
  const openButton = <button type="button" data-open-row onClick={onOpen} aria-label={label} className="absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" />
  const background = selected ? 'bg-row-selected' : open ? 'bg-secondary' : row.unread ? 'bg-background' : 'bg-row-read'
  const checkbox = <Checkbox checked={selected} onChange={(event) => onToggle((event.nativeEvent as MouseEvent).shiftKey)} aria-label={`${i18n._('Select')}: ${subject}`} />

  const content = layout === 'line' ? (
    <div className={cn('group/row relative flex items-center border-b border-border/70 pr-4 pl-3 text-sm select-none hover:shadow-row', density === 'compact' ? 'h-8' : 'h-10', background)}>
      {openButton}
      <label className="relative z-10 grid h-full w-9 shrink-0 cursor-pointer place-items-center">{checkbox}</label>
      <StarButton row={row} className="relative z-10 size-8" />
      <span className="pointer-events-none flex w-40 shrink-0 items-baseline pr-4 pl-1.5 lg:w-52"><Participants row={row} /></span>
      <span className="pointer-events-none flex min-w-0 flex-1 items-center">
        <Chips row={row} />
        <span className="truncate"><span className={cn(row.unread && 'font-bold')}>{subject}</span>{row.latest.snippet && <span className="text-muted-foreground"> – {row.latest.snippet}</span>}</span>
      </span>
      <span title={fullDate} className={cn('relative z-10 ml-4 min-w-14 shrink-0 text-right text-xs tabular-nums group-hover/row:invisible group-has-[[data-popup-open]]/row:invisible', snoozed ? 'text-warning' : row.unread ? 'font-bold' : 'text-muted-foreground')}>{date}</span>
      <span className={cn('absolute right-2 z-20 hidden items-center pl-2 group-hover/row:flex group-has-[[data-popup-open]]/row:flex', background)}>
        {kinds.filter((kind) => kind !== 'spam' && kind !== 'folder').map((kind) => <ActionButton key={kind} kind={kind} rows={[row]} className="size-8" />)}
      </span>
    </div>
  ) : (
    <div className="relative overflow-hidden">
      {swipe && side && <div className={cn('absolute inset-0 flex items-center px-6 text-white dark:text-background', side === 'left' && 'justify-end', swipe.className)}><swipe.icon className="size-6" /></div>}
      <div ref={surface} className={cn('group/row relative flex gap-3 border-b border-border/70 py-2.5 pr-3 pl-3 text-sm select-none md:pl-2.5 md:hover:shadow-row', density === 'compact' && 'py-1.5', background)}>
        {openButton}
        {touch
          ? <button type="button" onClick={() => onToggle(false)} aria-pressed={selected} aria-label={`${i18n._('Select')}: ${subject}`} className="relative z-10 mt-0.5 size-10 shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {selected ? <span className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-5" /></span> : <RowAvatar row={row} />}
          </button>
          : <label className="relative z-10 grid size-8 shrink-0 cursor-pointer place-items-center">
            <span className={cn('col-start-1 row-start-1 group-hover/row:invisible', (selected || selecting) && 'invisible')}><RowAvatar row={row} className="size-8 text-sm" /></span>
            <span className={cn('invisible col-start-1 row-start-1 grid group-hover/row:visible', (selected || selecting) && 'visible')}>{checkbox}</span>
          </label>}
        <span className="pointer-events-none grid min-w-0 flex-1 content-center gap-0.5">
          <span className="flex items-baseline gap-2 text-[15px] md:text-sm"><span className="flex min-w-0 flex-1 items-baseline"><Participants row={row} /></span><span className={cn('shrink-0 text-xs tabular-nums', snoozed ? 'text-warning' : row.unread ? 'font-bold text-primary' : 'text-muted-foreground')}>{date}</span></span>
          <span className="flex items-center gap-1">
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="flex min-w-0 items-center"><Chips row={row} /><span className="truncate"><span className={cn(row.unread && 'font-bold')}>{subject}</span>{density === 'compact' && row.latest.snippet && <span className="text-muted-foreground"> – {row.latest.snippet}</span>}</span></span>
              {density === 'comfortable' && <span className="truncate text-[13px] text-muted-foreground">{row.latest.snippet || '\u00a0'}</span>}
            </span>
            <StarButton row={row} className="pointer-events-auto relative z-10 -mr-1.5 size-8 self-end" />
          </span>
        </span>
      </div>
    </div>
  )

  if (touch) return <div className="touch-pan-y" {...handlers}>{content}</div>
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild><div>{content}</div></ContextMenuTrigger>
      <ContextMenuContent>
        {kinds.filter((kind) => kind !== 'snooze' && kind !== 'folder').map((kind) => {
          const { icon: Icon, label: text } = describeAction(kind, view, row.unread)
          return <ContextMenuItem key={kind} onSelect={() => act([row], { type: kind === 'read' ? (row.unread ? 'read' : 'unread') : kind })}><Icon /><Trans id={text} /></ContextMenuItem>
        })}
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => act([row], { type: row.starred ? 'unstar' : 'star' })}><Star className={cn(row.starred && 'fill-star text-star')} /><Trans id={row.starred ? 'Unstar' : 'Star'} /></ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** The person to picture: the last one who wrote to us, or whom we wrote to. */
function RowAvatar({ row, className }: { row: ConversationRow; className?: string }) {
  const { person } = useMailActions()
  const other: MessageSummary = [...row.messages].reverse().find((message) => message.direction === 'inbound') ?? row.latest
  return <Avatar {...person(other.direction === 'inbound' ? other.fromAddr : other.toAddr)} className={className} />
}
