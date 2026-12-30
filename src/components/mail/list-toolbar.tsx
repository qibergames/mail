import { Trans, useLingui } from '@lingui/react'
import { ChevronDown, EllipsisVertical, Info, RefreshCw, X } from 'lucide-react'
import { IconButton } from '../ui/button'
import { Checkbox } from '../ui/checkbox'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu'
import { ActionButton, useMailActions } from './actions'
import { actionsFor } from '@/lib/mail-actions'
import type { ConversationRow } from '@/lib/mail-rows'
import { mailStore } from '@/lib/mail-store'
import { cn } from '@/lib/utils'

type Pick = 'all' | 'none' | 'read' | 'unread' | 'starred' | 'unstarred'
const picks: Array<{ pick: Pick; label: string; matches: (row: ConversationRow) => boolean }> = [
  { pick: 'all', label: 'All', matches: () => true },
  { pick: 'none', label: 'None', matches: () => false },
  { pick: 'read', label: 'Read', matches: (row) => !row.unread },
  { pick: 'unread', label: 'Unread', matches: (row) => row.unread },
  { pick: 'starred', label: 'Starred', matches: (row) => row.starred },
  { pick: 'unstarred', label: 'Unstarred', matches: (row) => !row.starred },
]

/** Desktop toolbar above the list: selecting on the left, then whatever can be done with the selection. */
export function ListToolbar({ rows, selected, title, onSelect }: { rows: Array<ConversationRow>; selected: Array<ConversationRow>; title?: string; onSelect: (rows: Array<ConversationRow>) => void }) {
  const { i18n } = useLingui()
  const { view, act } = useMailActions()
  const all = rows.length > 0 && selected.length === rows.length
  const unread = rows.filter((row) => row.unread)
  return (
    <div role="toolbar" aria-label={i18n._('Conversations')} className="hidden h-12 shrink-0 items-center gap-0.5 border-b pr-4 pl-3 md:flex">
      <div className="flex h-8 items-center rounded-md hover:bg-accent has-data-popup-open:bg-accent">
        <label className="grid h-full w-9 cursor-pointer place-items-center"><Checkbox checked={all} indeterminate={selected.length > 0 && !all} disabled={!rows.length} onChange={() => onSelect(selected.length ? [] : rows)} aria-label={i18n._('Select all')} /></label>
        <DropdownMenu>
          <DropdownMenuTrigger disabled={!rows.length} render={<IconButton label={i18n._('Select…')} className="mr-0.5 -ml-1.5 h-full w-5 rounded-md hover:bg-transparent data-[popup-open]:bg-transparent" />}><ChevronDown className="size-3.5!" /></DropdownMenuTrigger>
          <DropdownMenuContent className="min-w-40">{picks.map(({ pick, label, matches }) => <DropdownMenuItem key={pick} onClick={() => onSelect(rows.filter(matches))}><Trans id={label} /></DropdownMenuItem>)}</DropdownMenuContent>
        </DropdownMenu>
      </div>
      {selected.length
        ? actionsFor(view, selected).map((kind) => <ActionButton key={kind} kind={kind} rows={selected} />)
        : <>
          <IconButton label={i18n._('Refresh')} onClick={() => void mailStore.sync()}><RefreshCw className={cn(mailStore.syncing && 'animate-spin')} /></IconButton>
          {view !== 'drafts' && <DropdownMenu>
            <DropdownMenuTrigger render={<IconButton label={i18n._('More')} />}><EllipsisVertical /></DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem disabled={!unread.length} onClick={() => act(unread, { type: 'read' })}><Trans id="Mark all as read" /></DropdownMenuItem>
              {rows.length > 0 && <p className="flex max-w-64 gap-2 px-4 py-1.5 text-xs text-muted-foreground"><Info className="size-3.5 shrink-0" /><Trans id="Select conversations to see more actions." /></p>}
            </DropdownMenuContent>
          </DropdownMenu>}
        </>}
      {title && <span aria-hidden="true" className="ml-2 min-w-0 truncate text-sm font-medium">{title}</span>}
      <span className="ml-auto shrink-0 pl-3 text-xs text-muted-foreground tabular-nums">
        {selected.length ? <Trans id="{selected} of {total} selected" values={{ selected: selected.length, total: rows.length }} /> : rows.length > 0 && <Trans id="{count, plural, one {# conversation} other {# conversations}}" values={{ count: rows.length }} />}
      </span>
    </div>
  )
}

/** Takes the place of the search bar on phones while something is selected. */
export function SelectionBar({ selected, onClear }: { selected: Array<ConversationRow>; onClear: () => void }) {
  const { i18n } = useLingui()
  const { view, act } = useMailActions()
  const kinds = actionsFor(view, selected)
  const starred = selected.every((row) => row.starred)
  return (
    <div className="flex h-14 items-center gap-0.5 bg-secondary px-2 text-secondary-foreground">
      <IconButton label={i18n._('Clear selection')} onClick={onClear} className="size-10 text-inherit"><X /></IconButton>
      <span className="flex-1 pl-1 text-lg tabular-nums">{selected.length}</span>
      {kinds.filter((kind) => kind !== 'spam').map((kind) => <ActionButton key={kind} kind={kind} rows={selected} className="size-10 text-inherit" />)}
      <DropdownMenu>
        <DropdownMenuTrigger render={<IconButton label={i18n._('More')} className="size-10 text-inherit" />}><EllipsisVertical /></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => act(selected, { type: starred ? 'unstar' : 'star' })}><Trans id={starred ? 'Unstar' : 'Star'} /></DropdownMenuItem>
          {kinds.includes('spam') && <DropdownMenuItem onClick={() => act(selected, { type: 'spam' })}><Trans id="Report spam" /></DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
