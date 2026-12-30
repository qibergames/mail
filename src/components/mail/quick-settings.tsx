import { Trans, useLingui } from '@lingui/react'
import { Link } from '@tanstack/react-router'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { DensityControl, LocaleControl, ReadingPaneControl, ShortcutsControl, ThemeControl } from '../preference-controls'
import { PushToggle } from '../push-toggle'
import { Button, IconButton } from '../ui/button'
import { Dialog } from '../ui/dialog'
import { SHORTCUT_HELP } from '@/lib/shortcuts'

/** The settings worth changing without leaving the mail, behind the gear. */
export function QuickSettings({ onClose, onShowShortcuts }: { onClose: () => void; onShowShortcuts: () => void }) {
  const { i18n } = useLingui()
  return (
    <aside aria-label={i18n._('Quick settings')} className="mr-4 mb-4 hidden w-80 shrink-0 flex-col overflow-y-auto rounded-2xl bg-background [scrollbar-width:thin] md:flex">
      <div className="flex h-14 shrink-0 items-center justify-between pr-2 pl-5"><h2 className="text-base"><Trans id="Quick settings" /></h2><IconButton label={i18n._('Close')} onClick={onClose}><X /></IconButton></div>
      <div className="px-5 pb-2"><Button asChild variant="outline" className="w-full"><Link to="/settings/$section" params={{ section: 'profile' }}><Trans id="See all settings" /></Link></Button></div>
      <Group title="Density"><DensityControl className="flex w-full" /></Group>
      <Group title="Reading pane"><ReadingPaneControl className="flex w-full" /></Group>
      <Group title="Theme"><ThemeControl className="flex w-full" /></Group>
      <Group title="Language"><LocaleControl className="flex w-full" /></Group>
      <Group title="Keyboard shortcuts" control={<ShortcutsControl />}><button type="button" onClick={onShowShortcuts} className="w-fit rounded text-[13px] text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"><Trans id="Show the list" /></button></Group>
      <Group title="Push notifications"><PushToggle /></Group>
    </aside>
  )
}

function Group({ title, control, children }: { title: string; control?: ReactNode; children: ReactNode }) {
  return <section className="grid gap-2.5 border-t px-5 py-4 first-of-type:border-t-0"><div className="flex items-center justify-between"><h3 className="text-[13px] font-medium"><Trans id={title} /></h3>{control}</div>{children}</section>
}

export function ShortcutHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { i18n } = useLingui()
  return (
    <Dialog open={open} onClose={onClose} title={i18n._('Keyboard shortcuts')} description="The same keys as in Gmail." className="w-[min(52rem,calc(100%-2rem))]" dismissible>
      <div className="grid gap-x-10 gap-y-6 md:grid-cols-3">
        {SHORTCUT_HELP.map((group) => (
          <section key={group.title}>
            <h3 className="mb-2 text-[13px] font-medium text-muted-foreground"><Trans id={group.title} /></h3>
            <dl className="grid gap-1.5 text-sm">
              {group.items.map((item) => <div key={item.label} className="flex items-center justify-between gap-3"><dt><Trans id={item.label} /></dt><dd className="flex shrink-0 gap-1">{item.keys.map((key) => <kbd key={key} className="min-w-6 rounded border bg-muted px-1.5 py-0.5 text-center font-sans text-xs">{key}</kbd>)}</dd></div>)}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  )
}
