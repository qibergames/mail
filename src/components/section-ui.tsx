import { Trans, useLingui } from '@lingui/react'
import { Link } from '@tanstack/react-router'
import type { LucideIcon } from 'lucide-react'
import { AlertCircle, ArrowLeft, CheckCircle2, ChevronDown, Info, LoaderCircle, Pencil, Search, Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { Button, IconButton } from './ui/button'
import { Checkbox } from './ui/checkbox'
import { Input } from './ui/input'
import { cn } from '@/lib/utils'

export type Status = { tone: 'success' | 'error'; text: string } | null

export function Loading() {
  return (
    <div role="status" className="animate-pulse">
      <span className="sr-only"><Trans id="Loading…" /></span>
      <div className="mb-6 grid gap-2.5"><span className="h-5 w-48 rounded-full bg-muted" /><span className="h-3 w-72 max-w-full rounded-full bg-muted" /></div>
      <div className="divide-y rounded-xl border">{[44, 60, 52, 38].map((width) => <div key={width} className="flex h-14 items-center gap-3 px-4"><span className="size-5 rounded bg-muted" /><span className="h-3 rounded-full bg-muted" style={{ width: `${width}%` }} /></div>)}</div>
    </div>
  )
}

export function StatusBanner({ status, className }: { status: Status; className?: string }) {
  if (!status) return null
  const failed = status.tone === 'error'
  const Icon = failed ? AlertCircle : CheckCircle2
  return <p role={failed ? 'alert' : 'status'} className={cn('flex items-start gap-2.5 rounded-lg px-4 py-2.5 text-sm break-words', failed ? 'bg-danger/10 [&>svg]:text-danger' : 'bg-success/10 [&>svg]:text-success', className)}><Icon className="mt-0.5 size-4 shrink-0" /><span className="min-w-0">{status.text}</span></p>
}

/** The top of a page: what it is, and the one thing people come here to do. */
export function SectionHeader({ title, literal, description, count, back, children }: {
  title: string
  /** The title is a name rather than a phrase to translate. */
  literal?: boolean
  description?: React.ReactNode
  count?: number
  back?: { to: '/admin/$section'; section: string; label: string }
  children?: React.ReactNode
}) {
  const { i18n } = useLingui()
  return (
    <header className="flex flex-wrap items-start gap-x-4 gap-y-3">
      {back && <Link to={back.to} params={{ section: back.section }} aria-label={i18n._(back.label)} title={i18n._(back.label)} className="-mr-2 -ml-2 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"><ArrowLeft className="size-5" /></Link>}
      <div className="min-w-0 flex-1 basis-60">
        <h1 className="text-[1.375rem] leading-9 break-words">{literal ? title : <Trans id={title} />}{count !== undefined && count > 0 && <span className="ml-2 text-base text-muted-foreground tabular-nums">{count}</span>}</h1>
        {description && <p className="text-sm text-pretty text-muted-foreground">{typeof description === 'string' ? <Trans id={description} /> : description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  )
}

/** A named part of a page, set apart by space and a line rather than another box. */
export function Section({ title, description, count, actions, children }: { title: string; description?: string; count?: number; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 border-t pt-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1"><h2 className="text-base font-medium"><Trans id={title} />{Boolean(count) && <span className="ml-2 text-sm font-normal text-muted-foreground tabular-nums">{count}</span>}</h2>{description && <p className="text-sm text-pretty text-muted-foreground"><Trans id={description} /></p>}</div>
        {actions}
      </div>
      {children}
    </section>
  )
}

export function EmptyState({ icon: Icon, children, action }: { icon: LucideIcon; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="grid justify-items-center gap-3 rounded-xl border border-dashed px-6 py-12 text-center text-sm text-pretty text-muted-foreground">
      <Icon aria-hidden="true" className="size-9 opacity-60" strokeWidth={1.25} />
      <div className="max-w-sm">{children}</div>
      {action}
    </div>
  )
}

export function Badge({ children, active, danger }: { children: React.ReactNode; active?: boolean; danger?: boolean }) {
  return <span className={cn('inline-flex h-5 items-center rounded px-1.5 text-xs font-medium whitespace-nowrap', active ? 'bg-success/12 text-success' : danger ? 'bg-danger/12 text-danger' : 'bg-field text-muted-foreground')}>{children}</span>
}

/** Rows of one kind of thing. Every list on these pages looks and behaves the same. */
export function List({ children, label }: { children: React.ReactNode; label?: string }) {
  return <ul aria-label={label} className="divide-y overflow-hidden rounded-xl border">{children}</ul>
}

export function ListItem({ icon: Icon, leading, title, description, meta, badges, actions, highlighted }: {
  icon?: LucideIcon
  leading?: React.ReactNode
  title: React.ReactNode
  description?: React.ReactNode
  meta?: React.ReactNode
  badges?: React.ReactNode
  actions?: React.ReactNode
  highlighted?: boolean
}) {
  return (
    <li className={cn('relative flex min-h-14 items-center gap-3.5 py-2 pr-2.5 pl-4 transition-colors hover:bg-accent/40', highlighted && 'bg-secondary/40')}>
      {leading ?? (Icon && <Icon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.75} />)}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
        <div className="min-w-0 flex-1 basis-52">
          <p className="truncate text-sm font-medium">{title}</p>
          {description && <p className="truncate text-[13px] text-muted-foreground">{description}</p>}
          {meta}
        </div>
        {badges && <div className="flex flex-wrap items-center gap-1.5">{badges}</div>}
      </div>
      {actions && <div className="relative flex shrink-0 items-center gap-0.5">{actions}</div>}
    </li>
  )
}

export function EditButton({ onClick, disabled, label = 'Edit' }: { onClick: () => void; disabled?: boolean; label?: string }) {
  const { i18n } = useLingui()
  return <IconButton label={i18n._(label)} disabled={disabled} onClick={onClick}><Pencil className="size-4!" /></IconButton>
}

/** Deleting asks first, saying what goes with it. */
export function DeleteButton({ onClick, disabled, question, label = 'Delete' }: { onClick: () => void; disabled?: boolean; question: string; label?: string }) {
  const { i18n } = useLingui()
  return <IconButton label={i18n._(label)} disabled={disabled} onClick={() => { if (confirm(i18n._(question))) onClick() }} className="hover:bg-danger/10 hover:text-danger"><Trash2 className="size-4!" /></IconButton>
}

/** Narrows a long list while typing. */
export function FilterInput({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  const { i18n } = useLingui()
  return <span className="relative min-w-0 flex-1 basis-52"><Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" /><Input type="search" value={value} onChange={(event) => onChange(event.target.value)} aria-label={i18n._(label)} placeholder={i18n._(label)} className="h-9 rounded-full border-transparent bg-field pl-10 hover:border-transparent" /></span>
}

const fieldLabel = 'grid content-start gap-1.5 text-sm font-medium'

export function Field({ label, icon: Icon, hint, className, ...props }: React.ComponentProps<typeof Input> & { label: string; icon?: LucideIcon; hint?: string }) {
  const hintId = useId()
  const input = <Input aria-describedby={hint ? hintId : undefined} className={Icon && 'pl-9'} {...props} />
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <label className={fieldLabel}>
        <Trans id={label} />
        {Icon ? <span className="relative"><Icon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />{input}</span> : input}
      </label>
      {/* Beside the label, not in it: a screen reader would read the hint as part of the field's name. */}
      {hint && <p id={hintId} className="text-xs text-pretty text-muted-foreground"><Trans id={hint} /></p>}
    </div>
  )
}

export function SelectField({ label, options, className, ...props }: React.ComponentProps<'select'> & { label: string; options: Array<string | [string, string]> }) {
  return (
    <label className={cn(fieldLabel, className)}>
      <Trans id={label} />
      <span className="relative">
        <select className="h-10 w-full appearance-none truncate rounded-lg border border-input bg-popover px-3 pr-9 text-base outline-none md:text-sm transition-colors hover:border-muted-foreground focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary disabled:opacity-60" {...props}>
          {options.map((option) => { const [value, text] = Array.isArray(option) ? option : [option, option]; return <option key={value} value={value}>{text}</option> })}
        </select>
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
      </span>
    </label>
  )
}

export function TextAreaField({ label, className, ...props }: React.ComponentProps<'textarea'> & { label: string }) {
  return <label className={cn(fieldLabel, className)}><Trans id={label} /><textarea className="field-sizing-content max-h-80 min-h-24 rounded-lg border border-input bg-transparent px-3 py-2 text-base font-normal outline-none md:text-sm transition-colors placeholder:text-muted-foreground hover:border-muted-foreground focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary" {...props} /></label>
}

export function CheckboxField({ label, className, ...props }: Omit<React.ComponentProps<'input'>, 'type' | 'ref'> & { label: string }) {
  return <label className={cn('flex w-fit cursor-pointer items-center gap-2.5 text-sm', className)}><Checkbox {...props} /><Trans id={label} /></label>
}

/** An e-mail address in two halves: the name typed, the domain picked. */
export function AddressFields({ label, name = 'localPart', domains, defaultValue, defaultDomain, placeholder, className }: { label: string; name?: string; domains: Array<{ id: string; hostname: string }>; defaultValue?: string; defaultDomain?: string; placeholder?: string; className?: string }) {
  return (
    <div className={cn('grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2', className)}>
      <Field label={label} name={name} placeholder={placeholder} defaultValue={defaultValue} required autoCapitalize="none" autoComplete="off" />
      <span className="pb-2.5 text-sm text-muted-foreground">@</span>
      <SelectField label="Domain" name="domainId" defaultValue={defaultDomain} options={domains.map((domain) => [domain.id, domain.hostname] as [string, string])} />
    </div>
  )
}

export function InfoNote({ children }: { children: React.ReactNode }) {
  return <p className="flex gap-2.5 rounded-lg bg-field px-4 py-2.5 text-[13px] text-pretty sm:col-span-full"><Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><span>{children}</span></p>
}

export function FormActions({ busy, disabled, onCancel, label }: { busy?: boolean; disabled?: boolean; onCancel?: () => void; label: string }) {
  return <div className="flex justify-end gap-2 pt-1 sm:col-span-full">{onCancel && <Button type="button" variant="ghost" onClick={onCancel}><Trans id="Cancel" /></Button>}<Button disabled={busy || disabled}>{busy && <LoaderCircle className="animate-spin" />}<Trans id={label} /></Button></div>
}

/** One setting per line: what it does on the left, its control on the right. */
export function SettingRow({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
      <div className="min-w-0 flex-1 basis-60"><h2 className="text-sm font-medium"><Trans id={title} /></h2>{description && <p className="text-[13px] text-pretty text-muted-foreground"><Trans id={description} /></p>}</div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/** Picks which mailbox a page is about. With a single one there is nothing to pick. */
export function MailboxTabs({ mailboxes, value, onChange }: { mailboxes: Array<{ id: string; address: string }>; value: string; onChange: (id: string) => void }) {
  const { i18n } = useLingui()
  if (mailboxes.length < 2) return null
  return (
    <div role="tablist" aria-label={i18n._('Mailbox')} className="flex gap-1 overflow-x-auto border-b [scrollbar-width:none]">
      {mailboxes.map((mailbox) => <button key={mailbox.id} type="button" role="tab" aria-selected={mailbox.id === value} onClick={() => onChange(mailbox.id)} className={cn('relative h-10 shrink-0 px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', mailbox.id === value ? 'text-primary' : 'text-muted-foreground hover:text-foreground')}>{mailbox.address}{mailbox.id === value && <span className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-full bg-primary" />}</button>)}
    </div>
  )
}

/** Keeps the picked mailbox while the page reloads its data, falling back to the first one. */
export function useMailboxChoice(mailboxes: Array<{ id: string }>, preferred?: string) {
  const [choice, setChoice] = useState(preferred ?? '')
  return [mailboxes.some((mailbox) => mailbox.id === choice) ? choice : mailboxes[0]?.id ?? '', setChoice] as const
}
