import { Trans, useLingui } from '@lingui/react'
import { Link, ScriptOnce } from '@tanstack/react-router'
import type { LucideIcon } from 'lucide-react'
import { Menu, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { Snackbar } from './snackbar'
import { IconButton } from './ui/button'
import { useIsDesktop } from '@/hooks/use-media-query'
import { cn } from '@/lib/utils'

const SIDEBAR_KEY = 'qibermail:sidebar'
const sidebarScript = `(function(){try{if(localStorage.getItem('${SIDEBAR_KEY}')==='collapsed')document.documentElement.dataset.sidebar='collapsed'}catch(e){}})();`

function toggleSidebar() {
  const root = document.documentElement
  const collapsed = root.dataset.sidebar !== 'collapsed'
  if (collapsed) root.dataset.sidebar = 'collapsed'
  else delete root.dataset.sidebar
  try { localStorage.setItem(SIDEBAR_KEY, collapsed ? 'collapsed' : 'open') } catch { /* storage unavailable */ }
}

function Logo() {
  return <Link to="/inbox" className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"><img src="/icon.svg" alt="" className="size-8" /><span className="text-[1.375rem] tracking-tight text-muted-foreground">QiberMail</span></Link>
}

/**
 * The frame every signed-in page sits in: a top bar, a sidebar that becomes a drawer on phones, and one white work
 * surface. Mail and settings only differ in what they put into it.
 */
export function AppShell({ nav, bar, actions, account, overlayBar, panel, children }: {
  nav: ReactNode
  /** What stands in the middle of the top bar: the search field, or a title. */
  bar: ReactNode
  actions?: ReactNode
  account: ReactNode
  /** Replaces the top bar on phones, for a selection or an open conversation. */
  overlayBar?: ReactNode
  /** A panel docked to the right of the work surface. */
  panel?: ReactNode
  children: ReactNode
}) {
  const { i18n } = useLingui()
  const isDesktop = useIsDesktop()
  const [drawer, setDrawer] = useState(false)
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas">
      <ScriptOnce>{sidebarScript}</ScriptOnce>
      {overlayBar && <div className="shrink-0 md:hidden">{overlayBar}</div>}
      <header className={cn('mx-3 mt-2 flex h-12 shrink-0 items-center gap-1 rounded-full bg-field px-1.5 md:m-0 md:h-16 md:gap-2 md:rounded-none md:bg-transparent md:px-4', overlayBar && 'max-md:hidden')}>
        <div className="flex shrink-0 items-center gap-1 md:w-[14.5rem]">
          <IconButton label={i18n._('Main menu')} onClick={() => { if (isDesktop) toggleSidebar(); else setDrawer(true) }} className="md:size-10"><Menu /></IconButton>
          <div className="hidden md:block"><Logo /></div>
        </div>
        <div className="flex min-w-0 flex-1 items-center">{bar}</div>
        {actions && <div className="hidden shrink-0 items-center gap-1 md:flex">{actions}</div>}
        <div className="shrink-0">{account}</div>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-64 shrink-0 overflow-x-hidden overflow-y-auto pb-4 [scrollbar-width:thin] md:block rail:w-[4.5rem]">{nav}</aside>
        <main className="flex min-h-0 min-w-0 flex-1 flex-col md:pr-4 md:pb-4">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background md:rounded-2xl">{children}</div>
        </main>
        {panel}
      </div>
      {drawer && <Drawer close={() => setDrawer(false)}>{nav}</Drawer>}
      <Snackbar />
    </div>
  )
}

function Drawer({ close, children }: { close: () => void; children: ReactNode }) {
  const { i18n } = useLingui()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog
      ref={ref}
      aria-label={i18n._('Main menu')}
      onCancel={close}
      onClick={(event) => { if (event.target === ref.current || (event.target as Element).closest('a, [data-close-drawer]')) close() }}
      className="m-0 h-dvh max-h-none w-[min(18.5rem,85vw)] max-w-none overflow-y-auto rounded-r-2xl bg-popover p-0 pb-6 text-foreground shadow-window duration-200 animate-in slide-in-from-left backdrop:bg-black/45"
    >
      <div className="flex h-16 items-center justify-between pr-2 pl-4"><Logo /><IconButton label={i18n._('Close menu')} onClick={close}><X /></IconButton></div>
      {children}
    </dialog>
  )
}

const navItem = 'group/nav relative flex h-8 items-center gap-4 rounded-r-full pr-3 pl-6 text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:h-11 max-md:text-[15px] rail:mx-auto rail:w-12 rail:justify-center rail:rounded-full rail:px-0 [&_svg]:size-[1.15rem] [&_svg]:shrink-0'

/** Classes of one sidebar entry; `active` is the page being looked at. */
export const navItemClass = (active: boolean) => cn(navItem, active && 'bg-secondary font-semibold text-secondary-foreground hover:bg-secondary')

/** Icon, label and count of a sidebar entry. Collapsed, it keeps the icon and a dot when something waits. */
export function NavItemContent({ icon: Icon, label, count, strong, children }: { icon?: LucideIcon; label: string; count?: number; strong?: boolean; children?: ReactNode }) {
  return <>
    {Icon ? <Icon aria-hidden="true" /> : children}
    <span className={cn('min-w-0 flex-1 truncate rail:sr-only', strong && 'font-semibold')}>{label}</span>
    {Boolean(count) && <span className={cn('text-xs tabular-nums rail:hidden', strong && 'font-semibold')}>{count!.toLocaleString()}</span>}
    {Boolean(count) && strong && <span className="absolute top-1 right-2.5 hidden size-2 rounded-full bg-primary rail:block" />}
  </>
}

export function NavHeading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="mt-3 mb-0.5 flex h-8 items-center justify-between pr-2 pl-6 text-[13px] font-medium text-muted-foreground rail:mx-auto rail:my-2 rail:h-px rail:w-8 rail:bg-border rail:p-0"><h2 className="truncate rail:sr-only">{children}</h2>{action && <span className="rail:hidden">{action}</span>}</div>
}

/** The large button at the top of a sidebar. */
export function NavPrimary({ icon: Icon, label, className, ...props }: ComponentProps<'button'> & { icon: LucideIcon; label: string }) {
  return (
    <button type="button" data-close-drawer title={label} className={cn('mt-1 mb-4 ml-3 flex h-14 items-center gap-3 rounded-2xl bg-compose pr-6 pl-4.5 text-sm font-medium text-compose-foreground transition-shadow outline-none hover:shadow-menu focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas rail:mx-auto rail:w-12 rail:justify-center rail:px-0 [&_svg]:size-5 [&_svg]:shrink-0', className)} {...props}>
      <Icon aria-hidden="true" /><span className="rail:sr-only"><Trans id={label} /></span>
    </button>
  )
}
