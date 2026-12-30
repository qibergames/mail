import { Trans, useLingui } from '@lingui/react'
import { Link, Outlet, useLocation } from '@tanstack/react-router'
import type { LucideIcon } from 'lucide-react'
import { ArrowLeft, AtSign, CalendarDays, ContactRound, DatabaseBackup, FileText, Folder, Globe2, Import, KeyRound, ListFilter, Mail, Palette, PenLine, Route as RouteIcon, ScrollText, TriangleAlert, UserRound, UserRoundCog, Users, Webhook } from 'lucide-react'
import { AppShell, NavHeading, NavItemContent, navItemClass } from './app-shell'
import { AppVersion } from './app-version'
import { UserMenu } from './user-menu'
import { useSignedInUser } from '@/hooks/use-signed-in-user'
import type { SignedInUser } from '@/lib/session'

type Area = 'settings' | 'tools' | 'admin'
type NavItem = { area: Area; section: string; label: string; icon: LucideIcon }

/** Everything that is not mail, in one list, whichever of the three addresses a page lives under. */
const groups: Array<{ title: string; admin?: boolean; items: Array<NavItem> }> = [
  { title: 'Account', items: [
    { area: 'settings', section: 'profile', label: 'Profile', icon: UserRound },
    { area: 'settings', section: 'appearance', label: 'Appearance and notifications', icon: Palette },
  ] },
  { title: 'Mail', items: [
    { area: 'settings', section: 'mailboxes', label: 'Signature, auto-reply', icon: PenLine },
    { area: 'settings', section: 'folders', label: 'Custom folders', icon: Folder },
    { area: 'settings', section: 'rules', label: 'Inbox rules', icon: ListFilter },
    { area: 'tools', section: 'templates', label: 'Templates', icon: FileText },
    { area: 'tools', section: 'contacts', label: 'Contacts and blocklist', icon: ContactRound },
    { area: 'tools', section: 'calendar', label: 'Calendar', icon: CalendarDays },
    { area: 'tools', section: 'import-export', label: 'Import and export', icon: Import },
  ] },
  { title: 'Integrations', items: [
    { area: 'tools', section: 'api-keys', label: 'API keys', icon: KeyRound },
    { area: 'tools', section: 'webhooks', label: 'Webhooks', icon: Webhook },
  ] },
  { title: 'Administration', admin: true, items: [
    { area: 'admin', section: 'accounts', label: 'Accounts', icon: Users },
    { area: 'admin', section: 'domains', label: 'Domains', icon: Globe2 },
    { area: 'admin', section: 'mailboxes', label: 'Mailboxes', icon: Mail },
    { area: 'admin', section: 'aliases', label: 'Aliases', icon: AtSign },
    { area: 'admin', section: 'access', label: 'Shared access', icon: UserRoundCog },
    { area: 'admin', section: 'routing', label: 'Domain routing', icon: RouteIcon },
    { area: 'admin', section: 'backups', label: 'Backups', icon: DatabaseBackup },
    { area: 'admin', section: 'failures', label: 'Failed jobs', icon: TriangleAlert },
    { area: 'admin', section: 'audit', label: 'Audit log', icon: ScrollText },
  ] },
]

const areaPaths = { settings: '/settings/$section', tools: '/tools/$section', admin: '/admin/$section' } as const

export function SectionShell({ user: fromRoute }: { user?: SignedInUser }) {
  const { i18n } = useLingui()
  const user = useSignedInUser(fromRoute)
  const pathname = useLocation({ select: (location) => location.pathname })
  const isActive = (item: NavItem) => pathname === `/${item.area}/${item.section}` || pathname.startsWith(`/${item.area}/${item.section}/`)
  const admin = user?.role === 'admin'
  const nav = <>
    <Link to="/inbox" title={i18n._('Back to inbox')} className="mt-1 mb-3 ml-3 flex h-11 w-fit items-center gap-3 rounded-2xl bg-compose pr-5 pl-4 text-sm font-medium text-compose-foreground outline-none transition-shadow hover:shadow-menu focus-visible:ring-2 focus-visible:ring-ring rail:mx-auto rail:w-12 rail:justify-center rail:px-0 [&_svg]:size-5"><ArrowLeft aria-hidden="true" /><span className="rail:sr-only"><Trans id="Back to inbox" /></span></Link>
    {groups.filter((group) => !group.admin || admin).map((group) => (
      <nav key={group.title} aria-label={i18n._(group.title)} className="mr-4 rail:mr-0">
        <NavHeading><Trans id={group.title} /></NavHeading>
        {group.items.map((item) => <Link key={item.section + item.area} to={areaPaths[item.area]} params={{ section: item.section }} title={i18n._(item.label)} aria-current={isActive(item) ? 'page' : undefined} className={navItemClass(isActive(item))}><NavItemContent icon={item.icon} label={i18n._(item.label)} /></Link>)}
      </nav>
    ))}
    <AppVersion className="mt-4 px-6 rail:hidden" />
  </>
  return (
    <AppShell nav={nav} bar={<p className="truncate px-2 text-base md:hidden"><Trans id="Settings" /></p>} account={<UserMenu user={user} />}>
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
        <div className="mx-auto grid max-w-4xl content-start gap-5 px-4 pt-5 pb-16 md:px-8 md:pt-7"><Outlet /></div>
      </div>
    </AppShell>
  )
}
