import { Trans, useLingui } from '@lingui/react'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Mail, Plus, Star, Users, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { permissionLabels, typeLabels } from './admin-app'
import type { Status } from './section-ui'
import { AddressFields, Badge, CheckboxField, EmptyState, Field, FormActions, List, ListItem, Loading, Section, SectionHeader, SelectField, StatusBanner } from './section-ui'
import { Button, IconButton } from './ui/button'
import { Dialog } from './ui/dialog'
import { api, sendJson } from '@/lib/api'
import { cn } from '@/lib/utils'

type UserDetailsData = {
  user: { id: string; name: string; email: string; resetEmail: string | null; forwardingEmail: string | null; role: 'admin' | 'user'; banned: boolean; canManageMailboxes: boolean; createdAt: string }
  mailboxes: Array<{ id: string; domainId: string; localPart: string; hostname: string; displayName: string | null; type: 'personal' | 'shared'; disabled: boolean; createdAt: string }>
  aliases: Array<{ id: string; mailboxId: string; localPart: string; hostname: string }>
  access: Array<{ id: string; mailboxId: string; permission: string; localPart: string; hostname: string }>
  domains: Array<{ id: string; hostname: string }>
  logs: Array<{ id: string; action: string; metadata: string | null; createdAt: string }>
}

export function UserDetails({ userId }: { userId: string }) {
  const { i18n } = useLingui()
  const navigate = useNavigate()
  const [data, setData] = useState<UserDetailsData | null>(null)
  const [missing, setMissing] = useState(false)
  const [status, setStatus] = useState<Status>(null)
  const [busy, setBusy] = useState(false)
  const [aliasFor, setAliasFor] = useState<UserDetailsData['mailboxes'][number] | null>(null)
  const [editing, setEditing] = useState<UserDetailsData['mailboxes'][number] | null>(null)

  const load = useCallback(async () => {
    const response = await api(`/api/admin/users/${userId}`)
    if (response.ok) setData(await response.json<UserDetailsData>())
    else setMissing(true)
  }, [userId])
  useEffect(() => { void load() }, [load])

  async function post(body: unknown) {
    setBusy(true)
    setStatus(null)
    const response = await sendJson('POST', `/api/admin/users/${userId}`, body)
    const result = await response?.json<UserDetailsData & { error?: string }>().catch(() => null)
    if (response?.ok && result) { setData(result); setStatus({ tone: 'success', text: i18n._('Saved') }); setAliasFor(null); setEditing(null) }
    else setStatus({ tone: 'error', text: result?.error || i18n._('Save failed') })
    setBusy(false)
  }

  async function account(body: { action: string; userId: string; [key: string]: unknown }) {
    setBusy(true)
    setStatus(null)
    const response = await sendJson('POST', '/api/admin', body)
    const result = await response?.json<{ error?: string }>().catch(() => null)
    setStatus(response?.ok ? { tone: 'success', text: i18n._('Saved') } : { tone: 'error', text: result?.error || i18n._('Save failed') })
    setBusy(false)
    if (response?.ok && body.action === 'user:delete') { void navigate({ to: '/admin/$section', params: { section: 'accounts' } }); return }
    if (response?.ok) await load()
  }

  if (missing) return <EmptyState icon={Users} action={<Button asChild variant="outline" size="sm"><Link to="/admin/$section" params={{ section: 'accounts' }}><ArrowLeft /><Trans id="Back to accounts" /></Link></Button>}><Trans id="Account not found." /></EmptyState>
  if (!data) return <Loading />

  const { user } = data
  const format = (value: string | null | undefined) => value ? new Date(value).toLocaleString(i18n.locale, { dateStyle: 'medium', timeStyle: 'short' }) : '—'
  const address = (item: { localPart: string; hostname: string }) => `${item.localPart}@${item.hostname}`
  const primary = data.mailboxes.find((mailbox) => address(mailbox) === user.email)

  return <>
    <SectionHeader back={{ to: '/admin/$section', section: 'accounts', label: 'Back to accounts' }} title={user.name} literal description={<>{user.email} · <Trans id="Added" /> {format(user.createdAt)}</>}>
      {user.role === 'admin' && <Badge active><Trans id="Administrator" /></Badge>}
      {user.banned && <Badge danger><Trans id="Disabled" /></Badge>}
    </SectionHeader>
    <StatusBanner status={status} />

    <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); void post({ action: 'profile', name: form.get('name'), email: form.get('email'), resetEmail: form.get('resetEmail'), forwardingEmail: form.get('forwardingEmail'), canManageMailboxes: form.get('canManageMailboxes') === 'on' }) }}>
      <Field label="Name" name="name" defaultValue={user.name} required />
      <Field key={user.email} label="Sign-in email" name="email" type="email" defaultValue={user.email} required hint="The sign-in email is the account's primary address. Pick a mailbox below to make it primary." />
      <Field label="Recovery email" name="resetEmail" type="email" defaultValue={user.resetEmail ?? ''} />
      <Field label="Forward all mail to" name="forwardingEmail" type="email" defaultValue={user.forwardingEmail ?? ''} />
      <CheckboxField label="Can manage mailboxes" name="canManageMailboxes" defaultChecked={user.canManageMailboxes} className="sm:col-span-full" />
      <FormActions busy={busy} label="Save" />
    </form>

    <Section title="Mailboxes" count={data.mailboxes.length}>
      {data.mailboxes.length === 0 ? <None /> : <List>
        {data.mailboxes.map((mailbox) => {
          const isPrimary = primary?.id === mailbox.id
          const aliases = data.aliases.filter((alias) => alias.mailboxId === mailbox.id)
          return <ListItem
            key={mailbox.id}
            highlighted={isPrimary}
            leading={<IconButton label={i18n._(isPrimary ? 'Primary address' : 'Make primary')} disabled={busy || isPrimary} onClick={() => void post({ action: 'primary', mailboxId: mailbox.id })} className="-ml-2 disabled:opacity-100"><Star className={cn(isPrimary && 'fill-star text-star')} /></IconButton>}
            title={address(mailbox)}
            description={[isPrimary ? i18n._('Primary address') : null, mailbox.displayName].filter(Boolean).join(' · ')}
            meta={<div className="mt-1 flex flex-wrap items-center gap-1.5">
              {aliases.map((alias) => <span key={alias.id} className="inline-flex h-6 items-center rounded bg-field pl-2 text-xs">{address(alias)}<button type="button" disabled={busy} onClick={() => { if (confirm(i18n._('Delete this alias?'))) void post({ action: 'alias:delete', aliasId: alias.id }) }} aria-label={`${i18n._('Delete alias')}: ${address(alias)}`} title={i18n._('Delete alias')} className="grid size-6 place-items-center rounded text-muted-foreground outline-none hover:text-danger focus-visible:ring-2 focus-visible:ring-ring"><X className="size-3" /></button></span>)}
              <button type="button" disabled={busy} onClick={() => setAliasFor(mailbox)} className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-xs font-medium text-primary outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"><Plus className="size-3" /><Trans id="Add alias" /></button>
            </div>}
            badges={<>{mailbox.type === 'shared' && <Badge><Trans id="Shared" /></Badge>}{mailbox.disabled && <Badge danger><Trans id="Disabled" /></Badge>}</>}
            actions={<Button size="sm" variant="ghost" onClick={() => setEditing(mailbox)}><Trans id="Edit" /></Button>}
          />
        })}
      </List>}
    </Section>

    <Section title="Shared access" count={data.access.length} description="Mailboxes of others this account can open.">
      {data.access.length ? <List>{data.access.map((item) => <ListItem key={item.id} icon={Mail} title={address(item)} badges={<Badge><Trans id={permissionLabels[item.permission] ?? item.permission} /></Badge>} />)}</List> : <p className="text-sm text-muted-foreground"><Trans id="No delegated mailboxes." /></p>}
    </Section>

    <Section title="Recent activity">
      {data.logs.length ? <ul className="grid gap-1 text-[13px]">{data.logs.slice(0, 8).map((log) => <li key={log.id} className="flex gap-4"><span className="w-40 shrink-0 text-muted-foreground tabular-nums">{format(log.createdAt)}</span><span className="truncate font-mono text-xs leading-5">{log.action}</span></li>)}</ul> : <None />}
    </Section>

    <Section title="Role and access" description="An administrator can manage every account, domain and mailbox.">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => void account({ action: 'user:role', userId: user.id, role: user.role === 'admin' ? 'user' : 'admin' })}><Trans id={user.role === 'admin' ? 'Make user' : 'Make admin'} /></Button>
        <Button variant="outline" disabled={busy} onClick={() => void account({ action: 'user:ban', userId: user.id, banned: !user.banned })}><Trans id={user.banned ? 'Enable account' : 'Disable account'} /></Button>
        <Button variant="outline" className="text-danger hover:bg-danger/10" disabled={busy} onClick={() => { if (confirm(i18n._('Delete this account, its mailboxes and all of their mail? This cannot be undone.'))) void account({ action: 'user:delete', userId: user.id }) }}><Trans id="Delete account" /></Button>
      </div>
    </Section>

    <Dialog open={aliasFor !== null} onClose={() => setAliasFor(null)} title={i18n._('Add alias')}>
      {aliasFor && <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); void post({ action: 'alias:create', mailboxId: aliasFor.id, domainId: form.get('domainId'), localPart: form.get('localPart') }) }}>
        {status?.tone === 'error' && <StatusBanner status={status} />}
        <AddressFields label="Alias address" domains={data.domains} defaultDomain={aliasFor.domainId} placeholder="hello" />
        <FormActions busy={busy} onCancel={() => setAliasFor(null)} label="Add alias" />
      </form>}
    </Dialog>
    <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing ? address(editing) : ''}>
      {editing && <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); void post({ action: 'mailbox:update', mailboxId: editing.id, displayName: form.get('displayName'), type: form.get('type'), disabled: form.get('disabled') === 'on' }) }}>
        {status?.tone === 'error' && <StatusBanner status={status} />}
        <Field label="Display name" name="displayName" defaultValue={editing.displayName ?? ''} />
        <SelectField label="Mailbox type" name="type" defaultValue={editing.type} options={Object.entries(typeLabels).map(([value, label]): [string, string] => [value, i18n._(label)])} />
        <CheckboxField label="Disabled" name="disabled" defaultChecked={editing.disabled} />
        <FormActions busy={busy} onCancel={() => setEditing(null)} label="Save" />
      </form>}
    </Dialog>
  </>
}

function None() {
  return <p className="text-sm text-muted-foreground"><Trans id="No records yet." /></p>
}
