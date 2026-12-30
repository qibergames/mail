import { Trans, useLingui } from '@lingui/react'
import { Link } from '@tanstack/react-router'
import { AtSign, ChevronRight, Globe2, Mail, MailCheck, Plus, RotateCcw, Route as RouteIcon, ScrollText, TriangleAlert, UserRoundCog } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { Status } from './section-ui'
import { AddressFields, Badge, CheckboxField, DeleteButton, EditButton, EmptyState, Field, FilterInput, FormActions, InfoNote, List, ListItem, Loading, SectionHeader, SelectField, StatusBanner } from './section-ui'
import { Avatar } from './ui/avatar'
import { Button, IconButton } from './ui/button'
import { Switch } from './ui/checkbox'
import { Dialog } from './ui/dialog'
import { api, sendJson } from '@/lib/api'

type User = { id: string; name: string; email: string; role: 'admin' | 'user'; banned: boolean }
type AdminMailbox = { id: string; userId: string; domainId: string; localPart: string; hostname: string; displayName: string | null; type: 'personal' | 'shared'; disabled: boolean }
type Alias = { id: string; mailboxId: string; domainId: string; localPart: string }
type Access = { id: string; mailboxId: string; userId: string; permission: string }
type Rule = { id: string; domainId: string; mailboxId: string | null; name: string | null; action: string; pattern: string; forwardTo: string | null; keepCopy: boolean; enabled: boolean; matchCount: number }
type AdminData = {
  users: Array<User>
  domains: Array<{ id: string; hostname: string; status: string; routingEnabled: boolean; sendingEnabled: boolean }>
  mailboxes: Array<AdminMailbox>
  aliases: Array<Alias>
  access: Array<Access>
  rules: Array<Rule>
  logs: Array<{ id: string; actorUserId: string | null; action: string; metadata: string | null; createdAt: string }>
  failures: Array<{ id: string; kind: string; payload: string; attempts: number; createdAt: string }>
  forwardDestinations: Record<string, 'verified' | 'pending' | 'missing'> | null
}

type AdminResult = { error?: string; warning?: string; destination?: { email: string; verified: boolean; sent: boolean } }

export type AdminSection = 'accounts' | 'audit' | 'failures' | 'domains' | 'mailboxes' | 'aliases' | 'access' | 'routing'

const sectionDetails: Record<AdminSection, { title: string; description: string }> = {
  accounts: { title: 'Accounts', description: 'Everyone who can sign in, and what they may do.' },
  audit: { title: 'Audit log', description: 'Administrative activity across QiberMail.' },
  failures: { title: 'Failed jobs', description: 'Mail and events that failed every retry. Retry one after fixing the cause.' },
  domains: { title: 'Domains', description: 'Domains this QiberMail receives and sends mail for.' },
  mailboxes: { title: 'Mailboxes', description: 'Personal mailboxes belong to one account, shared ones can be opened to several.' },
  aliases: { title: 'Aliases', description: 'Additional addresses for a mailbox' },
  access: { title: 'Shared access', description: 'Delegate a mailbox with explicit permissions.' },
  routing: { title: 'Domain routing', description: 'What happens to mail for addresses that have no mailbox of their own.' },
}

export const roleLabels: Record<string, string> = { admin: 'Administrator', user: 'User' }
export const typeLabels: Record<string, string> = { personal: 'Personal', shared: 'Shared' }
export const permissionLabels: Record<string, string> = { read_only: 'Read only', send_as: 'Send as the mailbox', send_on_behalf: 'Send on its behalf', full_access: 'Full access' }

const pairs = (labels: Record<string, string>, translate: (id: string) => string) => Object.entries(labels).map(([value, label]): [string, string] => [value, translate(label)])
const mailboxOptions = (data: AdminData) => data.mailboxes.map((mailbox): [string, string] => [mailbox.id, `${mailbox.localPart}@${mailbox.hostname}`])
const userOptions = (data: AdminData) => data.users.map((user): [string, string] => [user.id, `${user.name} (${user.email})`])
const hostname = (data: AdminData, id: string) => data.domains.find((domain) => domain.id === id)?.hostname ?? ''

function mailboxAddress(data: AdminData, id: string) {
  const mailbox = data.mailboxes.find((item) => item.id === id)
  return mailbox ? `${mailbox.localPart}@${mailbox.hostname}` : id
}

type PageProps = {
  data: AdminData
  busy: boolean
  status: Status
  /** Resolves to whether it was saved. */
  post: (body: unknown) => Promise<boolean>
}

export function AdminApp({ section }: { section: AdminSection }) {
  const { i18n } = useLingui()
  const [data, setData] = useState<AdminData | null>(null)
  const [status, setStatus] = useState<Status>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const response = await api('/api/admin')
    if (response.ok) setData(await response.json<AdminData>())
  }, [])
  useEffect(() => { void load() }, [load])
  useEffect(() => { setStatus(null) }, [section])

  async function post(body: unknown) {
    setBusy(true)
    setStatus(null)
    const response = await sendJson('POST', '/api/admin', body)
    const result = await response?.json<AdminResult>().catch(() => null)
    setStatus(!response?.ok ? { tone: 'error', text: result?.error || i18n._('Save failed') }
      : result?.warning ? { tone: 'error', text: result.warning }
        : result?.destination?.sent ? { tone: 'success', text: i18n._('Saved. Cloudflare sent a confirmation link to {email}; forwarding starts once it is opened.', { email: result.destination.email }) }
          : result?.destination && !result.destination.verified ? { tone: 'error', text: i18n._('Saved, but {email} has not confirmed the Cloudflare link yet, so nothing is forwarded to it.', { email: result.destination.email }) }
            : { tone: 'success', text: i18n._('Saved') })
    setBusy(false)
    if (response?.ok) await load()
    return Boolean(response?.ok)
  }

  if (!data) return <Loading />
  const page: PageProps = { data, busy, status, post }
  switch (section) {
    case 'accounts': return <Accounts {...page} />
    case 'domains': return <Domains {...page} />
    case 'mailboxes': return <Mailboxes {...page} />
    case 'aliases': return <Aliases {...page} />
    case 'access': return <SharedAccess {...page} />
    case 'routing': return <Routing {...page} />
    case 'failures': return <Failures {...page} />
    case 'audit': return <AuditLog {...page} />
  }
}

/** The form for a new or an existing entry. A failure is reported inside, where the form still is. */
function EntryDialog({ title, description, open, onClose, status, children }: { title: string; description?: string; open: boolean; onClose: () => void; status: Status; children: React.ReactNode }) {
  const { i18n } = useLingui()
  return <Dialog open={open} onClose={onClose} title={i18n._(title)} description={description}>{status?.tone === 'error' && <StatusBanner status={status} />}{children}</Dialog>
}

function Accounts({ data, busy, status, post }: PageProps) {
  const { i18n } = useLingui()
  const [creating, setCreating] = useState(false)
  return <>
    <SectionHeader {...sectionDetails.accounts} count={data.users.length}><Button onClick={() => setCreating(true)}><Plus /><Trans id="Create account" /></Button></SectionHeader>
    {!creating && <StatusBanner status={status} />}
    <List>{data.users.map((user) => <ListItem
      key={user.id}
      leading={<Avatar name={user.name} address={user.email} className="size-8 text-sm" />}
      title={<Link to="/admin/accounts/$userId" params={{ userId: user.id }} className="outline-none after:absolute after:inset-0 focus-visible:underline">{user.name}</Link>}
      description={user.email}
      badges={<>{user.role === 'admin' && <Badge active><Trans id="Administrator" /></Badge>}{user.banned && <Badge danger><Trans id="Disabled" /></Badge>}</>}
      actions={<ChevronRight aria-hidden="true" className="mr-1.5 size-4 text-muted-foreground" />}
    />)}</List>
    <EntryDialog open={creating} title="Create account" description="Create a sign-in account and, optionally, its first mailbox." status={status} onClose={() => setCreating(false)}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); if (await post({ action: 'user:create', name: form.get('name'), localPart: form.get('localPart'), domainId: form.get('domainId'), password: form.get('password'), role: form.get('role'), createMailbox: form.get('createMailbox') === 'on' })) setCreating(false) }}>
        <Field label="Name" name="name" required autoFocus className="sm:col-span-full" />
        <AddressFields label="Address" domains={data.domains} placeholder="info" className="sm:col-span-full" />
        <Field label="Temporary password" name="password" type="password" minLength={12} required autoComplete="new-password" hint="Use at least 12 characters." />
        <SelectField label="Role" name="role" options={[['user', i18n._('User')], ['admin', i18n._('Administrator')]]} />
        <CheckboxField label="Create a mailbox for this address" name="createMailbox" defaultChecked className="sm:col-span-full" />
        <FormActions busy={busy} disabled={!data.domains.length} onCancel={() => setCreating(false)} label="Create account" />
      </form>
    </EntryDialog>
  </>
}

function Domains({ data, busy, status, post }: PageProps) {
  const { i18n } = useLingui()
  const [creating, setCreating] = useState(false)
  return <>
    <SectionHeader {...sectionDetails.domains} count={data.domains.length}><Button onClick={() => setCreating(true)}><Plus /><Trans id="Add domain" /></Button></SectionHeader>
    {!creating && <StatusBanner status={status} />}
    {data.domains.length === 0
      ? <EmptyState icon={Globe2}><Trans id="Connect a Cloudflare zone and provision routing automatically." /></EmptyState>
      : <List>{data.domains.map((domain) => <ListItem
        key={domain.id}
        icon={Globe2}
        title={<Link to="/admin/domains/$domainId" params={{ domainId: domain.id }} className="outline-none after:absolute after:inset-0 focus-visible:underline">{domain.hostname}</Link>}
        description={i18n._(domain.status)}
        badges={<><Badge active={domain.routingEnabled}><Trans id={domain.routingEnabled ? 'Receives' : 'Does not receive'} /></Badge><Badge active={domain.sendingEnabled}><Trans id={domain.sendingEnabled ? 'Sends' : 'Does not send'} /></Badge></>}
        actions={<ChevronRight aria-hidden="true" className="mr-1.5 size-4 text-muted-foreground" />}
      />)}</List>}
    <EntryDialog open={creating} title="Add domain" description="Connect a Cloudflare zone and provision routing automatically." status={status} onClose={() => setCreating(false)}>
      <form className="grid gap-4" onSubmit={async (event) => { event.preventDefault(); if (await post({ action: 'domain:create', hostname: new FormData(event.currentTarget).get('hostname') })) setCreating(false) }}>
        <Field label="Domain" name="hostname" placeholder="example.com" required autoFocus autoCapitalize="none" inputMode="url" />
        <FormActions busy={busy} onCancel={() => setCreating(false)} label="Add domain" />
      </form>
    </EntryDialog>
  </>
}

function Mailboxes({ data, busy, status, post }: PageProps) {
  const [editing, setEditing] = useState<AdminMailbox | 'new' | null>(null)
  const [query, setQuery] = useState('')
  const owner = (mailbox: AdminMailbox) => data.users.find((user) => user.id === mailbox.userId)?.name ?? '—'
  const shown = data.mailboxes.filter((mailbox) => `${mailbox.localPart}@${mailbox.hostname} ${mailbox.displayName ?? ''} ${owner(mailbox)}`.toLowerCase().includes(query.trim().toLowerCase()))
  return <>
    <SectionHeader {...sectionDetails.mailboxes} count={data.mailboxes.length}><Button onClick={() => setEditing('new')}><Plus /><Trans id="Create mailbox" /></Button></SectionHeader>
    {editing === null && <StatusBanner status={status} />}
    {data.mailboxes.length > 8 && <div className="flex"><FilterInput value={query} onChange={setQuery} label="Find a mailbox" /></div>}
    {shown.length === 0
      ? <EmptyState icon={Mail}><Trans id={data.mailboxes.length ? 'No mailbox matches.' : 'Add an address and provision its routing rule automatically.'} /></EmptyState>
      : <List>{shown.map((mailbox) => <ListItem
        key={mailbox.id}
        icon={Mail}
        title={`${mailbox.localPart}@${mailbox.hostname}`}
        description={[mailbox.displayName, owner(mailbox)].filter((value, index, all) => value && all.indexOf(value) === index).join(' · ')}
        badges={<>{mailbox.type === 'shared' && <Badge><Trans id="Shared" /></Badge>}{mailbox.disabled && <Badge danger><Trans id="Disabled" /></Badge>}</>}
        actions={<><EditButton label="Edit mailbox" disabled={busy} onClick={() => setEditing(mailbox)} /><DeleteButton label="Delete mailbox" disabled={busy} question="Delete this mailbox? Its aliases and routing are removed and its messages become inaccessible." onClick={() => void post({ action: 'mailbox:delete', mailboxId: mailbox.id })} /></>}
      />)}</List>}
    <EntryDialog open={editing !== null} title={editing === 'new' ? 'Create mailbox' : 'Edit mailbox'} status={status} onClose={() => setEditing(null)}>
      {editing && <MailboxForm data={data} mailbox={editing === 'new' ? null : editing} busy={busy} onCancel={() => setEditing(null)} onSave={async (body) => { if (await post(body)) setEditing(null) }} />}
    </EntryDialog>
  </>
}

function MailboxForm({ data, mailbox, busy, onCancel, onSave }: { data: AdminData; mailbox: AdminMailbox | null; busy: boolean; onCancel: () => void; onSave: (body: unknown) => Promise<void> }) {
  const { i18n } = useLingui()
  const [type, setType] = useState(mailbox?.type ?? 'personal')
  const shared = type === 'shared'
  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const body = { userId: form.get('userId'), domainId: form.get('domainId'), localPart: form.get('localPart'), displayName: form.get('displayName'), mailboxType: type }; void onSave(mailbox ? { action: 'mailbox:update', mailboxId: mailbox.id, disabled: form.get('disabled') === 'on', ...body } : { action: 'mailbox:create', ...body }) }}>
      <AddressFields label="Address" domains={data.domains} defaultValue={mailbox?.localPart} defaultDomain={mailbox?.domainId} placeholder={shared ? 'support' : 'name'} className="sm:col-span-full" />
      <SelectField label="Type" name="mailboxType" value={type} onChange={(event) => setType(event.target.value as 'personal' | 'shared')} options={[['personal', i18n._('Personal inbox')], ['shared', i18n._('Shared inbox')]]} />
      <SelectField label={shared ? 'Owner' : 'Account'} name="userId" defaultValue={mailbox?.userId} options={userOptions(data)} />
      <Field label="Display name" name="displayName" defaultValue={mailbox?.displayName ?? ''} placeholder={shared ? i18n._('Support team') : ''} className="sm:col-span-full" />
      {shared && !mailbox && <InfoNote><Trans id="After creating the shared inbox, choose which accounts can access it under Shared access." /></InfoNote>}
      {mailbox && <><InfoNote><Trans id="Changing the address moves the Cloudflare route to the new address. If the owner signs in with the old address, the sign-in email follows." /></InfoNote><CheckboxField label="Disabled" name="disabled" defaultChecked={mailbox.disabled} className="sm:col-span-full" /></>}
      <FormActions busy={busy} disabled={!mailbox && !data.domains.length} onCancel={onCancel} label={mailbox ? 'Save' : 'Create mailbox'} />
    </form>
  )
}

function Aliases({ data, busy, status, post }: PageProps) {
  const [editing, setEditing] = useState<Alias | 'new' | null>(null)
  const alias = editing === 'new' ? null : editing
  return <>
    <SectionHeader {...sectionDetails.aliases} count={data.aliases.length}><Button onClick={() => setEditing('new')}><Plus /><Trans id="Add alias" /></Button></SectionHeader>
    {editing === null && <StatusBanner status={status} />}
    {data.aliases.length === 0
      ? <EmptyState icon={AtSign}><Trans id="Route an additional address to an existing mailbox." /></EmptyState>
      : <List>{data.aliases.map((item) => <ListItem key={item.id} icon={AtSign} title={`${item.localPart}@${hostname(data, item.domainId)}`} description={`→ ${mailboxAddress(data, item.mailboxId)}`} actions={<><EditButton label="Edit alias" disabled={busy} onClick={() => setEditing(item)} /><DeleteButton label="Delete alias" disabled={busy} question="Delete this alias?" onClick={() => void post({ action: 'alias:delete', aliasId: item.id })} /></>} />)}</List>}
    <EntryDialog open={editing !== null} title={alias ? 'Edit alias' : 'Add alias'} status={status} onClose={() => setEditing(null)}>
      <form className="grid gap-4" onSubmit={async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const body = { mailboxId: form.get('mailboxId'), domainId: form.get('domainId'), localPart: form.get('localPart') }; if (await post(alias ? { action: 'alias:update', aliasId: alias.id, ...body } : { action: 'alias:create', ...body })) setEditing(null) }}>
        <AddressFields label="Alias address" domains={data.domains} defaultValue={alias?.localPart} defaultDomain={alias?.domainId} placeholder="hello" />
        <SelectField label="Deliver to mailbox" name="mailboxId" defaultValue={alias?.mailboxId} options={mailboxOptions(data)} />
        <FormActions busy={busy} disabled={!data.mailboxes.length} onCancel={() => setEditing(null)} label={alias ? 'Save' : 'Add alias'} />
      </form>
    </EntryDialog>
  </>
}

function SharedAccess({ data, busy, status, post }: PageProps) {
  const { i18n } = useLingui()
  const [editing, setEditing] = useState<Access | 'new' | null>(null)
  const access = editing === 'new' ? null : editing
  return <>
    <SectionHeader {...sectionDetails.access} count={data.access.length}><Button onClick={() => setEditing('new')}><Plus /><Trans id="Grant access" /></Button></SectionHeader>
    {editing === null && <StatusBanner status={status} />}
    {data.access.length === 0
      ? <EmptyState icon={UserRoundCog}><Trans id="Let another account read or send from a mailbox." /></EmptyState>
      : <List>{data.access.map((item) => {
        const user = data.users.find((candidate) => candidate.id === item.userId)
        return <ListItem key={item.id} leading={<Avatar name={user?.name ?? item.userId} address={user?.email ?? item.userId} className="size-8 text-sm" />} title={user?.name || item.userId} description={`→ ${mailboxAddress(data, item.mailboxId)}`} badges={<Badge><Trans id={permissionLabels[item.permission] ?? item.permission} /></Badge>} actions={<><EditButton label="Edit access" disabled={busy} onClick={() => setEditing(item)} /><DeleteButton label="Revoke access" disabled={busy} question="Revoke this access?" onClick={() => void post({ action: 'access:delete', accessId: item.id })} /></>} />
      })}</List>}
    <EntryDialog open={editing !== null} title={access ? 'Edit access' : 'Grant access'} status={status} onClose={() => setEditing(null)}>
      <form className="grid gap-4" onSubmit={async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); if (await post({ action: 'access:set', mailboxId: access?.mailboxId ?? form.get('mailboxId'), userId: access?.userId ?? form.get('userId'), permission: form.get('permission') })) setEditing(null) }}>
        <SelectField label="Account" name="userId" defaultValue={access?.userId} disabled={Boolean(access)} options={userOptions(data)} />
        <SelectField label="Mailbox" name="mailboxId" defaultValue={access?.mailboxId} disabled={Boolean(access)} options={mailboxOptions(data)} />
        <SelectField label="Permission" name="permission" defaultValue={access?.permission} options={pairs(permissionLabels, (id) => i18n._(id))} />
        <FormActions busy={busy} disabled={!data.mailboxes.length} onCancel={() => setEditing(null)} label={access ? 'Save' : 'Grant access'} />
      </form>
    </EntryDialog>
  </>
}

function DestinationBadge({ status }: { status: 'verified' | 'pending' | 'missing' | undefined }) {
  if (!status) return null
  if (status === 'verified') return <Badge active><Trans id="Destination confirmed" /></Badge>
  return <Badge danger><Trans id={status === 'pending' ? 'Awaiting confirmation' : 'Destination not registered'} /></Badge>
}

function Routing({ data, busy, status, post }: PageProps) {
  const { i18n } = useLingui()
  const [editing, setEditing] = useState<Rule | 'new' | null>(null)
  /** Says in words what a rule does: which addresses, and what becomes of their mail. */
  const describe = (rule: Rule) => {
    const who = rule.pattern === '*' ? i18n._('every unmatched address') : rule.pattern
    const target = rule.action === 'forward' ? rule.forwardTo : rule.action === 'reject' ? i18n._('rejected') : rule.mailboxId ? mailboxAddress(data, rule.mailboxId) : '—'
    return `${hostname(data, rule.domainId)} · ${who} → ${target}`
  }
  const destination = (rule: Rule) => rule.action === 'forward' && rule.forwardTo ? data.forwardDestinations?.[rule.forwardTo.toLowerCase()] : undefined
  return <>
    <SectionHeader {...sectionDetails.routing} count={data.rules.length}><Button onClick={() => setEditing('new')}><Plus /><Trans id="Add rule" /></Button></SectionHeader>
    {editing === null && <StatusBanner status={status} />}
    {data.rules.length === 0
      ? <EmptyState icon={RouteIcon}><Trans id="Match recipients on a domain and store, forward or reject them." /></EmptyState>
      : <List>{data.rules.map((rule) => <ListItem
        key={rule.id}
        icon={RouteIcon}
        title={rule.name || rule.pattern}
        description={describe(rule)}
        badges={<><DestinationBadge status={destination(rule)} /><span className="text-xs text-muted-foreground tabular-nums">{rule.matchCount} <Trans id="matches" /></span></>}
        actions={<>
          {destination(rule) && destination(rule) !== 'verified' && <IconButton label={i18n._('Send confirmation link')} disabled={busy} onClick={() => void post({ action: 'rule:verify-destination', ruleId: rule.id })}><MailCheck className="size-4!" /></IconButton>}
          <EditButton label="Edit rule" disabled={busy} onClick={() => setEditing(rule)} />
          <DeleteButton label="Delete rule" disabled={busy} question="Delete this rule?" onClick={() => void post({ action: 'rule:delete', ruleId: rule.id })} />
          <Switch className="ml-2" checked={rule.enabled} disabled={busy} aria-label={`${i18n._('Rule enabled')}: ${rule.name || rule.pattern}`} onChange={(event) => void post({ action: 'rule:toggle', ruleId: rule.id, enabled: event.target.checked })} />
        </>}
      />)}</List>}
    <EntryDialog open={editing !== null} title={editing === 'new' ? 'Add rule' : 'Edit rule'} description="Applies to mail that arrives from now on." status={status} onClose={() => setEditing(null)}>
      {editing && <RoutingForm data={data} rule={editing === 'new' ? null : editing} busy={busy} onCancel={() => setEditing(null)} onSave={async (body) => { if (await post(body)) setEditing(null) }} />}
    </EntryDialog>
  </>
}

function RoutingForm({ data, rule, busy, onCancel, onSave }: { data: AdminData; rule: Rule | null; busy: boolean; onCancel: () => void; onSave: (body: unknown) => Promise<void> }) {
  const { i18n } = useLingui()
  const [mode, setMode] = useState<'catch_all' | 'pattern'>(rule && rule.pattern !== '*' ? 'pattern' : 'catch_all')
  const [action, setAction] = useState<'store' | 'forward' | 'reject'>(rule?.action === 'forward' || rule?.action === 'reject' ? rule.action : 'store')
  const catchAll = mode === 'catch_all'
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const body = { mailboxId: form.get('mailboxId') || null, name: form.get('name') || (catchAll ? 'Catch-all' : form.get('pattern')), pattern: catchAll ? '*' : form.get('pattern'), actionType: action, forwardTo: form.get('forwardTo') ?? '', keepCopy: form.get('keepCopy') === 'on' }
    void onSave(rule ? { action: 'rule:update', ruleId: rule.id, enabled: form.get('enabled') === 'on', ...body } : { action: 'rule:create', domainId: form.get('domainId'), ...body })
  }
  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
      {rule
        ? <Field label="Domain" name="domainLabel" value={hostname(data, rule.domainId)} readOnly />
        : <SelectField label="Domain" name="domainId" options={data.domains.map((domain): [string, string] => [domain.id, domain.hostname])} />}
      <SelectField label="Applies to" name="ruleMode" value={mode} onChange={(event) => setMode(event.target.value as 'catch_all' | 'pattern')} options={[['catch_all', i18n._('Every unmatched address (catch-all)')], ['pattern', i18n._('Addresses matching a pattern')]]} />
      {catchAll
        ? <InfoNote><Trans id="Mail sent to any address on this domain that has no mailbox or alias will be handled by this rule." /></InfoNote>
        : <Field label="Recipient pattern" name="pattern" placeholder="sales" defaultValue={rule && rule.pattern !== '*' ? rule.pattern : ''} required autoCapitalize="none" className="sm:col-span-full" />}
      <SelectField label="Action" name="actionType" value={action} onChange={(event) => setAction(event.target.value as 'store' | 'forward' | 'reject')} options={[['store', i18n._('Deliver to a mailbox')], ['forward', i18n._('Forward to an external address')], ['reject', i18n._('Reject the message')]]} />
      {action === 'store' && <SelectField label="Deliver to mailbox" name="mailboxId" required defaultValue={rule?.mailboxId ?? undefined} options={mailboxOptions(data)} />}
      {action === 'forward' && <>
        <Field label="Forward to" name="forwardTo" type="email" defaultValue={rule?.forwardTo ?? ''} required />
        <SelectField label="Keep a copy in" name="mailboxId" defaultValue={rule?.mailboxId ?? ''} options={[['', i18n._('No mailbox')], ...mailboxOptions(data)]} />
        <CheckboxField label="Keep a copy" name="keepCopy" defaultChecked={rule ? rule.keepCopy : true} className="self-end pb-2.5" />
        <InfoNote><Trans id="Cloudflare only forwards to confirmed addresses. Saving sends a confirmation link to a new address. If the address belongs to a mailbox here, a rule that keeps a copy also forwards its mail, and the copy stays in that mailbox." /></InfoNote>
      </>}
      {action === 'reject' && <InfoNote><Trans id="The sender receives a bounce and nothing is stored." /></InfoNote>}
      <Field label="Rule name" name="name" placeholder={catchAll ? 'Catch-all' : ''} defaultValue={rule?.name ?? ''} className="sm:col-span-full" />
      {rule && <CheckboxField label="Rule enabled" name="enabled" defaultChecked={rule.enabled} className="sm:col-span-full" />}
      <FormActions busy={busy} disabled={(!rule && !data.domains.length) || (action === 'store' && !data.mailboxes.length)} onCancel={onCancel} label={rule ? 'Save rule' : 'Add rule'} />
    </form>
  )
}

function Failures({ data, busy, status, post }: PageProps) {
  const { i18n } = useLingui()
  return <>
    <SectionHeader {...sectionDetails.failures} count={data.failures.length} />
    <StatusBanner status={status} />
    {data.failures.length === 0
      ? <EmptyState icon={TriangleAlert}><Trans id="Nothing has failed. Jobs that give up show up here." /></EmptyState>
      : <List>{data.failures.map((failure) => <ListItem
        key={failure.id}
        icon={TriangleAlert}
        title={failure.kind}
        description={`${new Date(failure.createdAt).toLocaleString(i18n.locale)} · ${i18n._('Attempts')}: ${failure.attempts}`}
        meta={<p className="mt-1 line-clamp-2 font-mono text-xs break-all text-muted-foreground">{failure.payload.slice(0, 300)}</p>}
        actions={<><Button size="sm" variant="outline" disabled={busy} onClick={() => void post({ action: 'failure:retry', failureId: failure.id })}><RotateCcw /><Trans id="Retry" /></Button><DeleteButton disabled={busy} question="Delete this failed job? It will not be retried." onClick={() => void post({ action: 'failure:delete', failureId: failure.id })} /></>}
      />)}</List>}
  </>
}

function AuditLog({ data }: PageProps) {
  const { i18n } = useLingui()
  const [query, setQuery] = useState('')
  const actor = (id: string | null) => data.users.find((user) => user.id === id)?.name
  const shown = data.logs.filter((log) => `${log.action} ${log.metadata ?? ''} ${actor(log.actorUserId) ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()))
  return <>
    <SectionHeader {...sectionDetails.audit} />
    {data.logs.length > 0 && <div className="flex"><FilterInput value={query} onChange={setQuery} label="Filter the log" /></div>}
    {shown.length === 0
      ? <EmptyState icon={ScrollText}><Trans id="No records yet." /></EmptyState>
      : <List>{shown.map((log) => <ListItem
        key={log.id}
        title={<span className="font-mono text-[13px]">{log.action}</span>}
        description={[actor(log.actorUserId), new Date(log.createdAt).toLocaleString(i18n.locale)].filter(Boolean).join(' · ')}
        meta={log.metadata && <p className="line-clamp-2 font-mono text-xs break-all text-muted-foreground">{log.metadata}</p>}
      />)}</List>}
  </>
}
