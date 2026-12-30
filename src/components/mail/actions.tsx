import { Trans, useLingui } from '@lingui/react'
import type { LucideIcon } from 'lucide-react'
import { Archive, CalendarClock, Clock3, FolderInput, FolderPlus, FolderX, Inbox, Mail, MailOpen, OctagonAlert, Tag, Trash2 } from 'lucide-react'
import { createContext, useContext, useState } from 'react'
import { Button, IconButton } from '../ui/button'
import { Dialog } from '../ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuHint, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu'
import { Input } from '../ui/input'
import type { Folder } from './types'
import { snoozePresets, toLocalInput } from '@/lib/mail-dates'
import type { ActionKind, MailAction } from '@/lib/mail-actions'
import type { ConversationRow } from '@/lib/mail-rows'
import type { ListView } from '@/lib/mail-views'

/** What every toolbar, row and menu needs to act on mail. */
export type MailActions = {
  view: ListView
  /** The folder being looked at, if any. */
  folderId?: string
  /** Whether the open mailbox is the user's own. How it treats a sender is up to its owner. */
  owned: boolean
  folders: Array<Folder>
  /** The name and address behind a header value, with the name looked up when only the address was given. */
  person: (value: string) => { name: string; address: string }
  act: (rows: Array<ConversationRow>, action: MailAction) => void
  /** Opens the snooze dialog, for a date the menu does not offer. */
  pickSnooze: (rows: Array<ConversationRow>) => void
  createFolder: (rows: Array<ConversationRow>) => void
}

const MailActionsContext = createContext<MailActions | null>(null)
export const MailActionsProvider = MailActionsContext

export function useMailActions() {
  const context = useContext(MailActionsContext)
  if (!context) throw new Error('useMailActions must be used inside MailActionsProvider')
  return context
}

/** Taking mail out of a view is named after the view it leaves. */
const returnLabels: Partial<Record<ListView, string>> = { snoozed: 'Unsnooze', spam: 'Not spam' }

/** Icon, wording and key of an action, the same wherever it is offered. */
export function describeAction(kind: ActionKind, view: ListView, unread: boolean): { icon: LucideIcon; label: string; shortcut?: string } {
  switch (kind) {
    case 'archive': return { icon: Archive, label: 'Archive', shortcut: 'e' }
    case 'inbox': return { icon: Inbox, label: returnLabels[view] ?? 'Move to inbox' }
    case 'spam': return { icon: OctagonAlert, label: 'Report spam', shortcut: '!' }
    case 'trash': return { icon: Trash2, label: view === 'drafts' ? 'Discard draft' : 'Delete', shortcut: '#' }
    case 'read': return unread ? { icon: MailOpen, label: 'Mark read', shortcut: 'Shift+I' } : { icon: Mail, label: 'Mark unread', shortcut: 'Shift+U' }
    case 'snooze': return { icon: Clock3, label: 'Snooze', shortcut: 'b' }
    case 'folder': return { icon: FolderInput, label: 'Move to' }
  }
}

export function ActionButton({ kind, rows, className }: { kind: ActionKind; rows: Array<ConversationRow>; className?: string }) {
  const { i18n } = useLingui()
  const { view, act } = useMailActions()
  const unread = rows.some((row) => row.unread)
  const { icon: Icon, label, shortcut } = describeAction(kind, view, unread)
  if (kind === 'snooze') return <SnoozeMenu rows={rows} className={className} />
  if (kind === 'folder') return <MoveMenu rows={rows} className={className} />
  return <IconButton label={i18n._(label)} shortcut={shortcut} className={className} onClick={() => act(rows, { type: kind === 'read' ? (unread ? 'read' : 'unread') : kind })}><Icon /></IconButton>
}

function SnoozeMenu({ rows, className }: { rows: Array<ConversationRow>; className?: string }) {
  const { i18n } = useLingui()
  const { act, pickSnooze } = useMailActions()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<IconButton label={i18n._('Snooze')} shortcut="b" className={className} />}><Clock3 /></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {snoozePresets().map((preset) => <DropdownMenuItem key={preset.id} onClick={() => act(rows, { type: 'snooze', until: preset.at.toISOString() })}><Trans id={preset.label} /><DropdownMenuHint>{formatChoice(preset.at, i18n.locale)}</DropdownMenuHint></DropdownMenuItem>)}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => pickSnooze(rows)}><CalendarClock /><Trans id="Pick date and time" /></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const formatChoice = (date: Date, locale: string) => date.toLocaleString(locale, { weekday: 'short', hour: '2-digit', minute: '2-digit' })

function MoveMenu({ rows, className }: { rows: Array<ConversationRow>; className?: string }) {
  const { i18n } = useLingui()
  const { act, folders, createFolder } = useMailActions()
  const outside = !rows.some((row) => row.messages.some((message) => message.status === 'received'))
  const current = new Set(rows.flatMap((row) => row.messages.map((message) => message.folderId)))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<IconButton label={i18n._('Move to')} className={className} />}><FolderInput /></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {outside && <DropdownMenuItem onClick={() => act(rows, { type: 'inbox' })}><Inbox /><Trans id="Inbox" /></DropdownMenuItem>}
        {folders.map((folder) => <DropdownMenuItem key={folder.id} disabled={current.size === 1 && current.has(folder.id)} onClick={() => act(rows, { type: 'folder', folderId: folder.id })}><Tag style={{ color: folder.color, fill: folder.color }} /><span className="truncate">{folder.name}</span></DropdownMenuItem>)}
        {(folders.length > 0 || outside) && <DropdownMenuSeparator />}
        {[...current].some(Boolean) && <DropdownMenuItem onClick={() => act(rows, { type: 'folder', folderId: null })}><FolderX /><Trans id="Remove from folder" /></DropdownMenuItem>}
        <DropdownMenuItem onClick={() => createFolder(rows)}><FolderPlus /><Trans id="New folder" /></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Every snooze choice at once, plus a date of one's own. */
export function SnoozeDialog({ rows, onClose }: { rows: Array<ConversationRow> | null; onClose: () => void }) {
  const { i18n } = useLingui()
  const { act } = useMailActions()
  const [custom, setCustom] = useState('')
  const snooze = (until: Date) => { if (rows) act(rows, { type: 'snooze', until: until.toISOString() }); onClose() }
  return (
    <Dialog open={rows !== null} onClose={onClose} title={i18n._('Snooze until')} className="w-[min(24rem,calc(100%-2rem))]" dismissible>
      <div className="-mx-6 grid">
        {snoozePresets().map((preset) => <button key={preset.id} type="button" onClick={() => snooze(preset.at)} className="flex h-11 items-center px-6 text-sm outline-none hover:bg-accent focus-visible:bg-accent"><Trans id={preset.label} /><span className="ml-auto text-muted-foreground">{formatChoice(preset.at, i18n.locale)}</span></button>)}
      </div>
      <form className="flex items-end gap-2 border-t pt-4" onSubmit={(event) => { event.preventDefault(); if (custom) snooze(new Date(custom)) }}>
        <label className="grid min-w-0 flex-1 gap-1.5 text-sm font-medium"><Trans id="Pick date and time" /><Input type="datetime-local" value={custom} min={toLocalInput(new Date())} onChange={(event) => setCustom(event.target.value)} /></label>
        <Button className="h-10" disabled={!custom}><Trans id="Snooze" /></Button>
      </form>
    </Dialog>
  )
}
