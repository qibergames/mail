import { Trans, useLingui } from '@lingui/react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { LucideIcon } from 'lucide-react'
import { Inbox, MailOpen, MessagesSquare, Search, Tag, Users } from 'lucide-react'
import { useEffect, useImperativeHandle, useRef } from 'react'
import type { Ref } from 'react'
import { viewIcons } from './mail-nav'
import { MessageRow } from './message-row'
import type { RowLayout } from './message-row'
import { MAIL_CATEGORIES } from '@/lib/email/typesafe'
import type { MailCategory } from '@/lib/email/typesafe'
import type { ConversationRow } from '@/lib/mail-rows'
import type { ListView } from '@/lib/mail-views'
import type { Density } from '@/lib/preferences'
import { cn } from '@/lib/utils'

/** Keyboard movement through the list. The focused row is the cursor, so Enter opens it without any extra code. */
export type MessageListHandle = { move: (step: number) => void; focus: (id: string) => void; current: () => ConversationRow | null }

const rowHeights: Record<RowLayout, Record<Density, number>> = { line: { comfortable: 40, compact: 32 }, stacked: { comfortable: 84, compact: 57 } }

export function MessageList({ ref, rows, layout, density, touch, selected, openId, onOpen, onToggle, onScrolled }: {
  ref: Ref<MessageListHandle>
  rows: Array<ConversationRow>
  layout: RowLayout
  density: Density
  touch: boolean
  selected: ReadonlySet<string>
  openId: string | null
  onOpen: (row: ConversationRow) => void
  onToggle: (row: ConversationRow, range: boolean) => void
  /** Whether the list has moved away from its top. */
  onScrolled: (scrolled: boolean) => void
}) {
  const { i18n } = useLingui()
  const scroller = useRef<HTMLDivElement>(null)
  /** Where the cursor was last, so it holds its place when that row has just been archived. */
  const cursor = useRef(-1)
  const height = rowHeights[layout][density]
  const virtualizer = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => height, getItemKey: (index) => rows[index].id, overscan: 10 })
  useEffect(() => virtualizer.measure(), [virtualizer, height])

  const focused = () => {
    const id = document.activeElement?.closest<HTMLElement>('[data-row-id]')?.dataset.rowId
    return id === undefined ? -1 : rows.findIndex((row) => row.id === id)
  }
  useImperativeHandle(ref, () => ({
    current: () => { const index = focused(); return index >= 0 ? rows[index] : null },
    focus: (id) => {
      const index = rows.findIndex((row) => row.id === id)
      if (index < 0) return
      cursor.current = index
      scroller.current?.querySelector<HTMLElement>(`[data-index="${index}"] [data-open-row]`)?.focus({ preventScroll: true })
    },
    move: (step) => {
      if (!rows.length) return
      const from = focused()
      // After an action the row under the cursor is gone and the next one has taken its place.
      const target = from >= 0 ? from + step : cursor.current >= 0 ? cursor.current + (step < 0 ? -1 : 0) : openId ? rows.findIndex((row) => row.id === openId) + step : 0
      const index = Math.min(Math.max(target, 0), rows.length - 1)
      cursor.current = index
      virtualizer.scrollToIndex(index, { align: 'auto' })
      // The row may only be rendered once the scroll has happened.
      requestAnimationFrame(() => requestAnimationFrame(() => scroller.current?.querySelector<HTMLElement>(`[data-index="${index}"] [data-open-row]`)?.focus()))
    },
  }))

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]" onScroll={(event) => onScrolled(event.currentTarget.scrollTop > 24)} onFocus={() => { const index = focused(); if (index >= 0) cursor.current = index }}>
      <div role="list" aria-label={i18n._('Conversations')} className="relative w-full max-md:mb-24" style={{ height: `${virtualizer.getTotalSize()}px` }}>
        {virtualizer.getVirtualItems().map((item) => {
          const row = rows[item.index]
          return (
            <div key={item.key} role="listitem" aria-setsize={rows.length} aria-posinset={item.index + 1} data-index={item.index} data-row-id={row.id} ref={virtualizer.measureElement} style={{ transform: `translateY(${item.start}px)` }} className="absolute inset-x-0 top-0 hover:z-10 has-data-popup-open:z-10">
              <MessageRow row={row} layout={layout} density={density} touch={touch} selected={selected.has(row.id)} selecting={selected.size > 0} open={row.id === openId} onOpen={() => onOpen(row)} onToggle={(range) => onToggle(row, range)} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Stands in for the list while the cache loads. Laid out in CSS alone, because the server renders it without knowing the screen. */
export function ListSkeleton() {
  return (
    <div aria-hidden="true" className="min-h-0 flex-1 animate-pulse overflow-hidden">
      {Array.from({ length: 16 }, (_, index) => (
        <div key={index} className="flex h-21 items-center gap-4 border-b border-border/70 px-4 md:h-10">
          <span className="size-10 shrink-0 rounded-full bg-muted md:size-4 md:rounded" />
          <span className="grid flex-1 gap-2 md:flex md:gap-6"><span className="h-3 w-2/5 rounded-full bg-muted md:w-36" /><span className="h-3 rounded-full bg-muted" style={{ width: `${40 + (index * 17) % 36}%` }} /></span>
        </div>
      ))}
    </div>
  )
}

const categories: Record<MailCategory, { label: string; icon: LucideIcon; color: string }> = {
  primary: { label: 'Primary', icon: Inbox, color: 'var(--primary)' },
  promotions: { label: 'Promotions', icon: Tag, color: 'var(--promotions)' },
  social: { label: 'Social', icon: Users, color: 'var(--social)' },
  forums: { label: 'Forums', icon: MessagesSquare, color: 'var(--forums)' },
}

export function CategoryTabs({ value, unread, onChange }: { value: MailCategory; unread: Map<MailCategory, number>; onChange: (category: MailCategory) => void }) {
  const { i18n } = useLingui()
  return (
    <div role="tablist" aria-label={i18n._('Categories')} className="flex shrink-0 overflow-x-auto border-b [scrollbar-width:none]">
      {MAIL_CATEGORIES.map((name) => {
        const { label, icon: Icon, color } = categories[name]
        const count = unread.get(name) ?? 0
        const active = value === name
        return (
          <button key={name} type="button" role="tab" aria-selected={active} onClick={() => onChange(name)} style={{ '--tab': color } as React.CSSProperties} className={cn('relative flex h-11 shrink-0 items-center gap-3 px-4 text-sm font-medium whitespace-nowrap transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:w-52 [&_svg]:size-[1.1rem]', active ? 'text-(--tab)' : 'text-muted-foreground')}>
            <Icon aria-hidden="true" /><Trans id={label} />
            {count > 0 && !active && <span className="rounded-full bg-(--tab) px-1.5 py-px text-xs text-white dark:text-background">{count} <span className="max-md:sr-only"><Trans id="new" /></span></span>}
            {active && <span className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-full bg-(--tab)" />}
          </button>
        )
      })}
    </div>
  )
}

const emptyTexts: Record<ListView, [string, string]> = {
  inbox: ['Nothing new here', 'New mail shows up here as soon as it arrives.'],
  starred: ['No starred conversations', 'Star the ones you want to find again quickly.'],
  snoozed: ['Nothing is snoozed', 'Snoozed mail waits here and returns to the inbox at the time you pick.'],
  sent: ['No sent mail yet', 'What you send is kept here.'],
  drafts: ['No drafts', 'Anything you start writing is saved here by itself.'],
  archived: ['The archive is empty', 'Archived mail leaves the inbox but stays searchable.'],
  spam: ['No spam', 'Suspicious mail is held back here.'],
  trash: ['The trash is empty', 'Deleted conversations land here.'],
  folder: ['This folder is empty', 'Move mail here by hand, or let an inbox rule do it.'],
  search: ['No matches', 'Try fewer or different words.'],
}

/** Says what a view is for while there is nothing in it. */
export function EmptyList({ view, category }: { view: ListView; category?: MailCategory }) {
  const Icon = view === 'search' ? Search : view === 'folder' ? Tag : view === 'inbox' ? (category && category !== 'primary' ? categories[category].icon : MailOpen) : viewIcons[view]
  const [title, hint] = emptyTexts[view]
  return (
    <div className="grid min-h-0 flex-1 place-content-center justify-items-center gap-1 p-8 pb-24 text-center">
      <Icon aria-hidden="true" className="mb-3 size-12 text-muted-foreground/60" strokeWidth={1.25} />
      <p className="text-lg"><Trans id={title} /></p>
      <p className="max-w-xs text-sm text-pretty text-muted-foreground"><Trans id={hint} /></p>
    </div>
  )
}
