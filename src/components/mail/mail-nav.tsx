import { Trans, useLingui } from '@lingui/react'
import { Link } from '@tanstack/react-router'
import type { LucideIcon } from 'lucide-react'
import { Archive, Clock3, File, Inbox, OctagonAlert, Pencil, Plus, Send, Settings, Star, Tag, Trash2 } from 'lucide-react'
import { NavHeading, NavItemContent, NavPrimary, navItemClass } from '../app-shell'
import { IconButton } from '../ui/button'
import type { Folder } from './types'
import type { MailCounts } from '@/lib/mail-rows'
import { MAIL_VIEWS } from '@/lib/mail-views'
import type { MailLocation, MailView } from '@/lib/mail-views'

export const viewIcons: Record<MailView, LucideIcon> = { inbox: Inbox, starred: Star, snoozed: Clock3, sent: Send, drafts: File, archived: Archive, spam: OctagonAlert, trash: Trash2 }

/** The mailbox: its views, then the folders of the open mailbox. `active` is null while search results are shown. */
export function MailNav({ active, folders, counts, onCompose, onCreateFolder }: { active: MailLocation | null; folders: Array<Folder>; counts: MailCounts; onCompose: () => void; onCreateFolder: () => void }) {
  const { i18n } = useLingui()
  const isActive = (view: MailView) => active !== null && !active.folderId && active.view === view
  return <>
    <NavPrimary icon={Pencil} label="Compose" onClick={onCompose} />
    <nav className="mr-4 rail:mr-0" aria-label={i18n._('Mail folders')}>
      {MAIL_VIEWS.map(({ view, href, label }) => (
        <Link key={view} to={href} title={i18n._(label)} aria-current={isActive(view) ? 'page' : undefined} className={navItemClass(isActive(view))}>
          {/* Unread mail stands out; a number of drafts is only worth knowing. */}
          <NavItemContent icon={viewIcons[view]} label={i18n._(label)} count={counts.views[view]} strong={view === 'inbox' && Boolean(counts.views.inbox)} />
        </Link>
      ))}
    </nav>
    <NavHeading action={<IconButton label={i18n._('New folder')} data-close-drawer onClick={onCreateFolder} className="size-7"><Plus /></IconButton>}><Trans id="Custom folders" /></NavHeading>
    <nav className="mr-4 rail:mr-0" aria-label={i18n._('Custom folders')}>
      {folders.map((folder) => (
        <Link key={folder.id} to="/folders/$folderId" params={{ folderId: folder.id }} title={folder.name} aria-current={folder.id === active?.folderId ? 'page' : undefined} className={navItemClass(folder.id === active?.folderId)}>
          <NavItemContent label={folder.name} count={counts.folders.get(folder.id)} strong={Boolean(counts.folders.get(folder.id))}><Tag aria-hidden="true" style={{ color: folder.color, fill: folder.color }} /></NavItemContent>
        </Link>
      ))}
    </nav>
    <nav className="mt-3 mr-4 border-t pt-2 md:hidden" aria-label={i18n._('Settings')}>
      <Link to="/settings/$section" params={{ section: 'profile' }} className={navItemClass(false)}><NavItemContent icon={Settings} label={i18n._('Settings')} /></Link>
    </nav>
  </>
}
