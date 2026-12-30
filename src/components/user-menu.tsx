import { Trans, useLingui } from '@lingui/react'
import { Link } from '@tanstack/react-router'
import { CalendarDays, ContactRound, LogOut, Settings, ShieldCheck } from 'lucide-react'
import { AppVersion } from './app-version'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuLinkItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from './ui/dropdown-menu'
import { avatarHue } from '@/lib/avatar'
import { authClient } from '@/lib/auth-client'
import { cn } from '@/lib/utils'

type Mailbox = { id: string; name: string | null; address: string }

/** Initials for the avatar: first letters of the first two words of the name, or the address's first letter. */
export function initialsOf(name: string | null | undefined, fallback: string) {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean)
  const letters = words.length ? words.slice(0, 2).map((word) => word[0]) : [fallback.trim().charAt(0) || '?']
  return letters.join('').toUpperCase()
}

function Initials({ name, address, className }: { name: string; address: string; className?: string }) {
  return <span aria-hidden="true" className={cn('grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-medium text-white', className)} style={{ backgroundColor: `oklch(0.54 0.125 ${avatarHue(address)})` }}>{initialsOf(name, address)}</span>
}

async function signOut() {
  await authClient.signOut()
  location.assign('/login')
}

/**
 * The avatar in the corner stands for the open mailbox, as in Gmail. Its menu switches between mailboxes and leads
 * to everything that is not mail.
 */
export function UserMenu({ user, mailboxes = [], mailboxId = '', unread, onSwitchMailbox }: {
  user: { name: string; email: string; role?: string | null } | undefined
  mailboxes?: Array<Mailbox>
  mailboxId?: string
  /** Unread conversations waiting per mailbox. */
  unread?: Map<string, number>
  onSwitchMailbox?: (id: string) => void
}) {
  const { i18n } = useLingui()
  const mailbox = mailboxes.find((box) => box.id === mailboxId)
  const name = mailbox?.name || user?.name || mailbox?.address || ''
  const address = mailbox?.address ?? user?.email ?? ''
  const elsewhere = mailboxes.some((box) => box.id !== mailboxId && unread?.get(box.id))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`${i18n._('Account menu')}: ${address}`} title={address} className="flex items-center gap-2.5 rounded-full p-1 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[popup-open]:bg-accent">
        {/* With several mailboxes it has to be clear at a glance whose mail this is. */}
        {mailboxes.length > 1 && <span className="hidden max-w-56 truncate pl-3 text-[13px] text-muted-foreground lg:block">{address}</span>}
        <span className="relative"><Initials name={name} address={address} />{elsewhere && <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-canvas bg-primary" />}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <div className="flex items-center gap-3 px-4 pt-1.5 pb-2.5">
          <Initials name={name} address={address} className="size-11 text-base" />
          <span className="grid min-w-0 leading-snug"><span className="truncate text-[15px] font-medium">{name}</span><span className="truncate text-[13px] text-muted-foreground">{address}</span></span>
        </div>
        {mailboxes.length > 1 && <>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel><Trans id="Switch mailbox" /></DropdownMenuLabel>
            <DropdownMenuRadioGroup value={mailboxId} onValueChange={(value) => onSwitchMailbox?.(String(value))}>
              {mailboxes.map((box) => (
                <DropdownMenuRadioItem key={box.id} value={box.id} closeOnClick>
                  <Initials name={box.name ?? ''} address={box.address} className="size-7 text-[11px]" />
                  <span className="grid min-w-0 flex-1 leading-tight">{box.name && <span className="truncate">{box.name}</span>}<span className={box.name ? 'truncate text-xs text-muted-foreground' : 'truncate'}>{box.address}</span></span>
                  {box.id !== mailboxId && Boolean(unread?.get(box.id)) && <span className="absolute right-4 text-xs font-medium tabular-nums">{unread?.get(box.id)}</span>}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        </>}
        <DropdownMenuSeparator />
        <DropdownMenuLinkItem closeOnClick render={<Link to="/tools/$section" params={{ section: 'contacts' }} />}><ContactRound /><Trans id="Contacts" /></DropdownMenuLinkItem>
        <DropdownMenuLinkItem closeOnClick render={<Link to="/tools/$section" params={{ section: 'calendar' }} />}><CalendarDays /><Trans id="Calendar" /></DropdownMenuLinkItem>
        <DropdownMenuLinkItem closeOnClick render={<Link to="/settings/$section" params={{ section: 'profile' }} />}><Settings /><Trans id="Settings" /></DropdownMenuLinkItem>
        {user?.role === 'admin' && <DropdownMenuLinkItem closeOnClick render={<Link to="/admin/$section" params={{ section: 'accounts' }} />}><ShieldCheck /><Trans id="Administration" /></DropdownMenuLinkItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void signOut()}><LogOut /><Trans id="Sign out" /></DropdownMenuItem>
        <AppVersion className="px-4 pt-1.5 pb-1" />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
