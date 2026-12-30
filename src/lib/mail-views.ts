export type MailView = 'inbox' | 'sent' | 'drafts' | 'starred' | 'snoozed' | 'archived' | 'spam' | 'trash'

/** The mailbox views in sidebar order; each one lives at its own path. */
export const MAIL_VIEWS = [
  { view: 'inbox', href: '/inbox', label: 'Inbox' },
  { view: 'starred', href: '/starred', label: 'Starred' },
  { view: 'snoozed', href: '/snoozed', label: 'Snoozed' },
  { view: 'sent', href: '/sent', label: 'Sent' },
  { view: 'drafts', href: '/drafts', label: 'Drafts' },
  { view: 'archived', href: '/archived', label: 'Archived' },
  { view: 'spam', href: '/spam', label: 'Spam' },
  { view: 'trash', href: '/trash', label: 'Trash' },
] as const satisfies ReadonlyArray<{ view: MailView; href: string; label: string }>

export type MailLocation = { view: MailView; folderId?: string }
/** What a list is showing. Search results and folders mix mail from several views. */
export type ListView = MailView | 'folder' | 'search'

/** Which view a mail path shows. A folder is an inbox-like view narrowed to one folder. */
export function mailLocation(pathname: string): MailLocation {
  const folder = /^\/folders\/([^/]+)/.exec(pathname)?.[1]
  if (folder) return { view: 'inbox', folderId: decodeURIComponent(folder) }
  return { view: MAIL_VIEWS.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))?.view ?? 'inbox' }
}

export type MailSearch = { message?: string; mailbox?: string; q?: string }

/** The router parses `?q=2026` as a number, so every value is brought back to text. */
export function parseMailSearch(search: Record<string, unknown>): MailSearch {
  const text = (value: unknown) => {
    const result = typeof value === 'string' ? value : typeof value === 'number' || typeof value === 'boolean' ? String(value) : ''
    return result.trim() || undefined
  }
  return { message: text(search.message), mailbox: text(search.mailbox), q: text(search.q) }
}
