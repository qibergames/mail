import { Trans, useLingui } from '@lingui/react'
import { CalendarDays, ContactRound, Copy, Download, FileText, FolderOpen, KeyRound, LoaderCircle, Lock, Play, Plus, Server, ShieldCheck, Upload, User, Webhook } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { Status } from './section-ui'
import { Badge, CheckboxField, DeleteButton, EditButton, EmptyState, Field, FilterInput, FormActions, List, ListItem, Loading, Section, SectionHeader, SelectField, StatusBanner, TextAreaField } from './section-ui'
import { Avatar } from './ui/avatar'
import { Button, IconButton } from './ui/button'
import { Dialog } from './ui/dialog'
import { Segmented } from './ui/segmented'
import { api, sendJson } from '@/lib/api'
import { createImportBatches } from '@/lib/email/import-client'
import { toLocalInput } from '@/lib/mail-dates'
import { plain } from '@/lib/mail-suggest'

type Contact = { id: string; email: string; displayName: string | null; blocked: boolean; undeliverableAt: string | null; undeliverableReason: string | null }
type Template = { id: string; name: string; subject: string; textBody: string }
type CalendarEvent = { id: string; mailboxId: string | null; title: string; description: string; location: string; attendees: string; startsAt: string; endsAt: string }
type ApiKey = { id: string; name: string; prefix: string; scopes: string; lastUsedAt: string | null }
type Hook = { id: string; description: string | null; url: string; events: string; enabled: boolean; maxAttempts: number }
type ToolData = {
  contacts: Array<Contact>
  templates: Array<Template>
  events: Array<CalendarEvent>
  apiKeys: Array<ApiKey>
  webhooks: Array<Hook>
  deliveries: Array<{ id: string; webhookId: string; eventType: string; status: string; attempts: number; error: string | null }>
}
type Mailbox = { id: string; address: string }
export type ToolsSection = 'contacts' | 'templates' | 'calendar' | 'api-keys' | 'webhooks' | 'import-export'

const sectionDetails: Record<ToolsSection, { title: string; description: string }> = {
  contacts: { title: 'Contacts and blocklist', description: 'People you write with are remembered here. Mail from blocked senders goes to spam.' },
  templates: { title: 'Templates', description: 'Reusable drafts for common replies.' },
  calendar: { title: 'Calendar', description: 'Events with email invitations.' },
  'api-keys': { title: 'API keys', description: 'Use Bearer keys with the QiberMail v1 API.' },
  webhooks: { title: 'Webhooks', description: 'Signed delivery for received and sent messages.' },
  'import-export': { title: 'Mail import and export', description: 'Bring mail over from elsewhere, or take a copy with you.' },
}

const jsonList = (value: string) => { try { return JSON.parse(value || '[]') as Array<string> } catch { return [] } }

export function ToolsApp({ section }: { section: ToolsSection }) {
  const { i18n } = useLingui()
  const [data, setData] = useState<ToolData | null>(null)
  const [mailboxes, setMailboxes] = useState<Array<Mailbox>>([])
  const [status, setStatus] = useState<Status>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [tools, boxes] = await Promise.all([api('/api/tools'), api('/api/mailboxes')])
    if (tools.ok) setData(await tools.json<ToolData>())
    if (boxes.ok) setMailboxes(await boxes.json<Array<Mailbox>>())
  }, [])
  useEffect(() => { void load() }, [load])
  useEffect(() => { setStatus(null) }, [section])

  async function post(body: unknown) {
    setBusy(true)
    setStatus(null)
    const response = await sendJson('POST', '/api/tools', body)
    const result = await response?.json<{ key?: string; error?: string }>().catch(() => null)
    setBusy(false)
    setStatus(response?.ok ? { tone: 'success', text: i18n._('Saved') } : { tone: 'error', text: result?.error || i18n._('Save failed') })
    if (response?.ok) await load()
    return response?.ok ? { key: result?.key } : null
  }
  async function remove(kind: string, id: string) {
    const response = await api(`/api/tools?kind=${kind}&id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => null)
    if (response?.ok) await load()
    else setStatus({ tone: 'error', text: i18n._('Could not delete it.') })
  }

  if (!data) return <Loading />
  const page: PageProps = { data, mailboxes, busy, status, post, remove }
  switch (section) {
    case 'contacts': return <Contacts {...page} />
    case 'templates': return <Templates {...page} />
    case 'calendar': return <Calendar {...page} />
    case 'api-keys': return <ApiKeys {...page} />
    case 'webhooks': return <Webhooks {...page} />
    case 'import-export': return <Transfer mailboxes={mailboxes} />
  }
}

type PageProps = {
  data: ToolData
  mailboxes: Array<Mailbox>
  busy: boolean
  status: Status
  /** Resolves to null when saving failed. */
  post: (body: unknown) => Promise<{ key?: string } | null>
  remove: (kind: string, id: string) => Promise<void>
}

/** The form for a new or an existing entry. A failure is reported inside, where the form still is. */
function EntryDialog({ title, description, open, onClose, status, children }: { title: string; description?: string; open: boolean; onClose: () => void; status: Status; children: React.ReactNode }) {
  const { i18n } = useLingui()
  return <Dialog open={open} onClose={onClose} title={i18n._(title)} description={description}>{status?.tone === 'error' && <StatusBanner status={status} />}{children}</Dialog>
}

type ContactFilter = 'all' | 'blocked' | 'undeliverable'

function Contacts({ data, busy, status, post, remove }: PageProps) {
  const { i18n } = useLingui()
  const [editing, setEditing] = useState<Contact | 'new' | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ContactFilter>('all')
  const contact = editing === 'new' ? null : editing
  const words = plain(query).split(/\s+/).filter(Boolean)
  const shown = data.contacts.filter((item) => (filter === 'all' || (filter === 'blocked' ? item.blocked : item.undeliverableAt)) && words.every((word) => plain(`${item.displayName ?? ''} ${item.email}`).includes(word)))
  return <>
    <SectionHeader {...sectionDetails.contacts} count={data.contacts.length}><Button onClick={() => setEditing('new')}><Plus /><Trans id="Add contact" /></Button></SectionHeader>
    {editing === null && <StatusBanner status={status} />}
    {data.contacts.length > 0 && <div className="flex flex-wrap items-center gap-3">
      <FilterInput value={query} onChange={setQuery} label="Find a contact" />
      <Segmented label={i18n._('Show')} value={filter} onChange={setFilter} options={[{ value: 'all', label: i18n._('All') }, { value: 'blocked', label: i18n._('Blocked') }, { value: 'undeliverable', label: i18n._('Undeliverable') }]} />
    </div>}
    {shown.length === 0
      ? <EmptyState icon={ContactRound}><Trans id={data.contacts.length ? 'No contact matches.' : 'Contacts appear by themselves as you send and receive mail.'} /></EmptyState>
      : <List>{shown.map((item) => <ListItem
        key={item.id}
        leading={<Avatar name={item.displayName || item.email} address={item.email} className="size-8 text-sm" />}
        title={item.displayName || item.email}
        description={item.displayName ? item.email : undefined}
        meta={item.undeliverableReason && <p className="truncate text-xs text-danger" title={item.undeliverableReason}>{item.undeliverableReason}</p>}
        badges={(item.blocked || item.undeliverableAt) && <>{item.blocked && <Badge danger><Trans id="Blocked" /></Badge>}{item.undeliverableAt && <Badge danger><Trans id="Undeliverable" /></Badge>}</>}
        actions={<>
          {item.undeliverableAt && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void post({ action: 'contact:deliverable', id: item.id })}><Trans id="Clear bounce" /></Button>}
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void post({ action: 'contact:block', id: item.id, blocked: !item.blocked })}><Trans id={item.blocked ? 'Unblock' : 'Block'} /></Button>
          <EditButton onClick={() => setEditing(item)} />
          <DeleteButton question="Delete this contact?" onClick={() => void remove('contact', item.id)} />
        </>}
      />)}</List>}
    <EntryDialog open={editing !== null} title={contact ? 'Edit contact' : 'Add contact'} status={status} onClose={() => setEditing(null)}>
      <form className="grid gap-4" onSubmit={async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const body = { email: form.get('email'), displayName: form.get('displayName') }; if (await post(contact ? { action: 'contact:update', id: contact.id, ...body } : { action: 'contact:create', blocked: false, ...body })) setEditing(null) }}>
        <Field label="Display name" name="displayName" defaultValue={contact?.displayName ?? ''} autoFocus />
        <Field label="Email" name="email" type="email" defaultValue={contact?.email ?? ''} required />
        <FormActions busy={busy} onCancel={() => setEditing(null)} label={contact ? 'Save' : 'Add contact'} />
      </form>
    </EntryDialog>
  </>
}

function Templates({ data, busy, status, post, remove }: PageProps) {
  const [editing, setEditing] = useState<Template | 'new' | null>(null)
  const template = editing === 'new' ? null : editing
  return <>
    <SectionHeader {...sectionDetails.templates} count={data.templates.length}><Button onClick={() => setEditing('new')}><Plus /><Trans id="New template" /></Button></SectionHeader>
    {editing === null && <StatusBanner status={status} />}
    {data.templates.length === 0
      ? <EmptyState icon={FileText}><Trans id="Write an answer once and insert it from the composer whenever you need it." /></EmptyState>
      : <List>{data.templates.map((item) => <ListItem key={item.id} icon={FileText} title={item.name} description={item.subject || item.textBody} actions={<><EditButton onClick={() => setEditing(item)} /><DeleteButton question="Delete this template?" onClick={() => void remove('template', item.id)} /></>} />)}</List>}
    <EntryDialog open={editing !== null} title={template ? 'Edit template' : 'New template'} status={status} onClose={() => setEditing(null)}>
      <form className="grid gap-4" onSubmit={async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const body = { name: form.get('name'), subject: form.get('subject'), textBody: form.get('textBody') }; if (await post(template ? { action: 'template:update', id: template.id, ...body } : { action: 'template:create', ...body })) setEditing(null) }}>
        <Field label="Template name" name="name" defaultValue={template?.name ?? ''} required autoFocus />
        <Field label="Subject" name="subject" defaultValue={template?.subject ?? ''} />
        <TextAreaField label="Message" name="textBody" defaultValue={template?.textBody ?? ''} className="[&>textarea]:min-h-40" />
        <FormActions busy={busy} onCancel={() => setEditing(null)} label={template ? 'Save' : 'Add template'} />
      </form>
    </EntryDialog>
  </>
}

function Calendar({ data, mailboxes, busy, status, post, remove }: PageProps) {
  const { i18n } = useLingui()
  const [editing, setEditing] = useState<CalendarEvent | 'new' | null>(null)
  const current = editing === 'new' ? null : editing
  const now = Date.now()
  const upcoming = data.events.filter((event) => Date.parse(event.endsAt) >= now)
  const past = data.events.filter((event) => Date.parse(event.endsAt) < now).reverse()
  // A new event starts at the next full hour and lasts one.
  const start = new Date(Math.ceil(now / 3_600_000) * 3_600_000)
  const row = (event: CalendarEvent) => {
    const starts = new Date(event.startsAt)
    const ends = new Date(event.endsAt)
    const time: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }
    const until = ends.toDateString() === starts.toDateString() ? ends.toLocaleTimeString(i18n.locale, time) : ends.toLocaleString(i18n.locale, { month: 'short', day: 'numeric', ...time })
    return <ListItem
      key={event.id}
      leading={<span className="grid w-10 shrink-0 text-center leading-none"><span className="text-[11px] font-medium text-muted-foreground uppercase">{starts.toLocaleDateString(i18n.locale, { month: 'short' }).replace('.', '')}</span><span className="mt-0.5 text-xl tabular-nums">{starts.getDate()}</span></span>}
      title={event.title}
      description={[`${starts.toLocaleDateString(i18n.locale, { weekday: 'long' })} ${starts.toLocaleTimeString(i18n.locale, time)} – ${until}`, event.location].filter(Boolean).join(' · ')}
      actions={<><EditButton onClick={() => setEditing(event)} /><DeleteButton question="Delete this event?" onClick={() => void remove('event', event.id)} /></>}
    />
  }
  return <>
    <SectionHeader {...sectionDetails.calendar}><Button onClick={() => setEditing('new')}><Plus /><Trans id="New event" /></Button></SectionHeader>
    {editing === null && <StatusBanner status={status} />}
    {upcoming.length === 0
      ? <EmptyState icon={CalendarDays}><Trans id="Nothing is coming up. Appointments found in your mail can be added with one click." /></EmptyState>
      : <List>{upcoming.map(row)}</List>}
    {past.length > 0 && <Section title="Past events"><List>{past.map(row)}</List></Section>}
    <EntryDialog open={editing !== null} title={current ? 'Edit event' : 'New event'} status={status} onClose={() => setEditing(null)}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const value = (name: string) => String(form.get(name)); const body = { mailboxId: value('mailboxId') || null, title: value('title'), description: value('description'), location: value('location'), attendees: value('attendees').split(',').map((item) => item.trim()).filter(Boolean), startsAt: new Date(value('startsAt')).toISOString(), endsAt: new Date(value('endsAt')).toISOString() }; if (await post(current ? { action: 'event:update', id: current.id, ...body } : { action: 'event:create', ...body })) setEditing(null) }}>
        <Field label="Title" name="title" defaultValue={current?.title ?? ''} required autoFocus className="sm:col-span-full" />
        <Field label="Starts" name="startsAt" type="datetime-local" defaultValue={toLocalInput(current?.startsAt ?? start)} required />
        <Field label="Ends" name="endsAt" type="datetime-local" defaultValue={toLocalInput(current?.endsAt ?? new Date(start.getTime() + 3_600_000))} required />
        <Field label="Location" name="location" defaultValue={current?.location ?? ''} className="sm:col-span-full" />
        <Field label="Attendees" name="attendees" placeholder="a@example.com, b@example.com" defaultValue={current ? jsonList(current.attendees).join(', ') : ''} className="sm:col-span-full" />
        <TextAreaField label="Description" name="description" defaultValue={current?.description ?? ''} className="sm:col-span-full" />
        <SelectField label="Mailbox" name="mailboxId" defaultValue={current?.mailboxId ?? ''} options={[['', '—'], ...mailboxes.map((mailbox) => [mailbox.id, mailbox.address] as [string, string])]} className="sm:col-span-full" />
        <FormActions busy={busy} onCancel={() => setEditing(null)} label={current ? 'Save' : 'Add event'} />
      </form>
    </EntryDialog>
  </>
}

function ApiKeys({ data, busy, status, post, remove }: PageProps) {
  const { i18n } = useLingui()
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState('')
  const [copied, setCopied] = useState(false)
  const close = () => { setCreating(false); setCreated(''); setCopied(false) }
  return <>
    <SectionHeader {...sectionDetails['api-keys']} count={data.apiKeys.length}><Button onClick={() => setCreating(true)}><Plus /><Trans id="Create key" /></Button></SectionHeader>
    {!creating && status?.tone === 'error' && <StatusBanner status={status} />}
    {data.apiKeys.length === 0
      ? <EmptyState icon={KeyRound}><Trans id="A key lets another program read or send your mail. Give each one its own." /></EmptyState>
      : <List>{data.apiKeys.map((key) => <ListItem key={key.id} icon={KeyRound} title={key.name} description={<><span className="font-mono">{key.prefix}…</span> · {key.lastUsedAt ? <Trans id="Last used {date}" values={{ date: new Date(key.lastUsedAt).toLocaleDateString(i18n.locale) }} /> : <Trans id="Never used" />}</>} badges={jsonList(key.scopes).map((scope) => <Badge key={scope}>{scope}</Badge>)} actions={<DeleteButton question="Delete this key? Programs using it stop working." onClick={() => void remove('key', key.id)} />} />)}</List>}
    <EntryDialog open={creating} title={created ? 'Copy this key now' : 'Create key'} description={created ? 'It is shown only this once.' : undefined} status={status} onClose={close}>
      {created
        ? <>
          <div className="flex items-center gap-2 rounded-lg bg-field py-1.5 pr-1.5 pl-4"><code className="min-w-0 flex-1 text-sm break-all select-all">{created}</code><IconButton label={i18n._('Copy')} onClick={() => void navigator.clipboard.writeText(created).then(() => setCopied(true)).catch(() => undefined)}><Copy /></IconButton></div>
          <div className="flex items-center justify-end gap-3"><span role="status" className="text-sm text-success">{copied && <Trans id="Copied" />}</span><Button onClick={close}><Trans id="Done" /></Button></div>
        </>
        : <form className="grid gap-4" onSubmit={async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const result = await post({ action: 'key:create', name: form.get('name'), scopes: form.getAll('scopes') }); if (result?.key) setCreated(result.key) }}>
          <Field label="Key name" name="name" required autoFocus />
          <fieldset className="grid gap-2.5"><legend className="mb-2 text-sm font-medium"><Trans id="What it may do" /></legend><CheckboxField label="Read messages" name="scopes" value="messages:read" defaultChecked /><CheckboxField label="Send messages" name="scopes" value="messages:send" /></fieldset>
          <FormActions busy={busy} onCancel={close} label="Create key" />
        </form>}
    </EntryDialog>
  </>
}

function Webhooks({ data, busy, status, post, remove }: PageProps) {
  const { i18n } = useLingui()
  const [editing, setEditing] = useState<Hook | 'new' | null>(null)
  const hook = editing === 'new' ? null : editing
  const events = hook ? jsonList(hook.events) : ['message.received', 'message.sent']
  return <>
    <SectionHeader {...sectionDetails.webhooks} count={data.webhooks.length}><Button onClick={() => setEditing('new')}><Plus /><Trans id="Add webhook" /></Button></SectionHeader>
    {editing === null && <StatusBanner status={status} />}
    {data.webhooks.length === 0
      ? <EmptyState icon={Webhook}><Trans id="A webhook tells your own service about mail the moment it arrives or leaves." /></EmptyState>
      : <List>{data.webhooks.map((item) => {
        const last = data.deliveries.find((delivery) => delivery.webhookId === item.id)
        return <ListItem
          key={item.id}
          icon={Webhook}
          title={item.description || item.url}
          description={item.description ? item.url : undefined}
          meta={last && <p className="truncate text-xs text-muted-foreground"><Trans id="Last delivery" />: {last.eventType}, {last.status} ({last.attempts}) {last.error}</p>}
          badges={<>{jsonList(item.events).map((name) => <Badge key={name}>{name}</Badge>)}{!item.enabled && <Badge danger><Trans id="Disabled" /></Badge>}</>}
          actions={<><IconButton label={i18n._('Test')} disabled={busy} onClick={() => void post({ action: 'webhook:test', id: item.id })}><Play className="size-4!" /></IconButton><EditButton onClick={() => setEditing(item)} /><DeleteButton question="Delete this webhook?" onClick={() => void remove('webhook', item.id)} /></>}
        />
      })}</List>}
    <EntryDialog open={editing !== null} title={hook ? 'Edit webhook' : 'Add webhook'} status={status} onClose={() => setEditing(null)}>
      <form className="grid gap-4" onSubmit={async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const body = { description: form.get('description'), url: form.get('url'), events: form.getAll('events'), maxAttempts: Number(form.get('maxAttempts')) }; if (await post(hook ? { action: 'webhook:update', id: hook.id, enabled: form.get('enabled') === 'on', ...body } : { action: 'webhook:create', ...body })) setEditing(null) }}>
        <Field label="HTTPS URL" name="url" type="url" placeholder="https://" defaultValue={hook?.url ?? ''} required autoFocus />
        <Field label="Description" name="description" defaultValue={hook?.description ?? ''} />
        <fieldset className="grid gap-2.5"><legend className="mb-2 text-sm font-medium"><Trans id="Call it for" /></legend><CheckboxField label="Received messages" name="events" value="message.received" defaultChecked={events.includes('message.received')} /><CheckboxField label="Sent messages" name="events" value="message.sent" defaultChecked={events.includes('message.sent')} /></fieldset>
        <Field label="Maximum attempts" name="maxAttempts" type="number" min={1} max={10} defaultValue={hook?.maxAttempts ?? 5} required className="w-44" />
        {hook && <CheckboxField label="Enabled" name="enabled" defaultChecked={hook.enabled} />}
        <FormActions busy={busy} onCancel={() => setEditing(null)} label={hook ? 'Save' : 'Add webhook'} />
      </form>
    </EntryDialog>
  </>
}

function Transfer({ mailboxes }: { mailboxes: Array<Mailbox> }) {
  const { i18n } = useLingui()
  const [picked, setPicked] = useState('')
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null)
  const [status, setStatus] = useState<Status>(null)
  const [imapStatus, setImapStatus] = useState<Status>(null)
  const [connecting, setConnecting] = useState(false)
  const mailboxId = picked || mailboxes[0]?.id || ''
  const options = mailboxes.map((mailbox) => [mailbox.id, mailbox.address] as [string, string])

  async function importFiles(files: Array<File>) {
    if (!mailboxId || !files.length) return
    setStatus(null)
    setProgress({ current: 0, total: 0 })
    try {
      const batches = await createImportBatches(files)
      let imported = 0
      let skipped = 0
      const errors: Array<string> = []
      for (const [index, batch] of batches.entries()) {
        setProgress({ current: index + 1, total: batches.length })
        const form = new FormData()
        form.set('mailboxId', mailboxId)
        batch.forEach((file) => form.append('files', file))
        const response = await api('/api/import', { method: 'POST', body: form })
        const result = await response.json<{ imported?: number; skipped?: number; errors?: Array<string>; error?: string }>().catch(() => null)
        if (!response.ok) throw new Error(result?.error ?? i18n._('Import failed'))
        imported += result?.imported ?? 0
        skipped += result?.skipped ?? 0
        errors.push(...(result?.errors ?? []))
      }
      setStatus({ tone: 'success', text: `${i18n._('Import complete')}: ${imported} · ${i18n._('Skipped')}: ${skipped}${errors.length ? ` · ${errors.slice(0, 3).join(' · ')}` : ''}` })
    } catch (error) {
      setStatus({ tone: 'error', text: error instanceof Error ? error.message : i18n._('Import failed') })
    } finally {
      setProgress(null)
    }
  }

  async function importImap(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const element = event.currentTarget
    const form = new FormData(element)
    setConnecting(true)
    setImapStatus(null)
    const response = await sendJson('POST', '/api/import/imap', { mailboxId: form.get('mailboxId'), host: form.get('host'), port: Number(form.get('port')), username: form.get('username'), password: form.get('password'), folder: form.get('folder'), limit: Number(form.get('limit')) })
    const result = await response?.json<{ imported?: number; error?: string }>().catch(() => null)
    setConnecting(false)
    setImapStatus(response?.ok ? { tone: 'success', text: `${i18n._('Import complete')}: ${result?.imported ?? 0}` } : { tone: 'error', text: result?.error || i18n._('Import failed') })
    if (response?.ok) element.reset()
  }

  return <>
    <SectionHeader {...sectionDetails['import-export']} />
    <Section title="Files" description="Import RFC 822 .eml or Unix .mbox files, or export accessible mailboxes as mbox.">
      <div className="flex flex-wrap items-end gap-3">
        <SelectField label="Mailbox" name="transferMailboxId" className="min-w-56 flex-1" value={mailboxId} onChange={(event) => setPicked(event.target.value)} options={options} />
        <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 has-disabled:pointer-events-none has-disabled:opacity-50 has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background [&_svg]:size-4">
          <Upload /><Trans id="Import EML or MBOX" />
          <input className="sr-only" type="file" accept=".eml,.mbox,.mbx,message/rfc822,application/mbox" multiple disabled={Boolean(progress)} onChange={(event) => { const files = [...(event.target.files ?? [])]; event.currentTarget.value = ''; void importFiles(files) }} />
        </label>
        <Button variant="outline" className="h-10" onClick={() => location.assign(`/api/export?mailboxId=${encodeURIComponent(mailboxId)}`)}><Download /><Trans id="Export MBOX" /></Button>
      </div>
      {progress ? <ImportProgress {...progress} /> : <StatusBanner status={status} />}
    </Section>

    <Section title="IMAP import" description="Copy messages from another account into your mailbox.">
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={importImap}>
        <div className="grid gap-4 sm:col-span-full sm:grid-cols-[minmax(0,1fr)_8rem]">
          <Field label="IMAP host" name="host" icon={Server} placeholder="imap.example.com" required autoCapitalize="none" />
          <Field label="Port" name="port" type="number" min={1} max={65535} defaultValue={993} required />
        </div>
        <Field label="Username" name="username" icon={User} autoComplete="off" autoCapitalize="none" required />
        <Field label="Password" name="password" icon={Lock} type="password" autoComplete="off" required />
        <div className="grid gap-4 sm:col-span-full sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem]">
          <SelectField label="Into mailbox" name="mailboxId" options={options} />
          <Field label="From folder" name="folder" icon={FolderOpen} defaultValue="INBOX" required />
          <Field label="Message limit" name="limit" type="number" min={1} max={200} defaultValue={50} required />
        </div>
        <StatusBanner status={imapStatus} className="sm:col-span-full" />
        <div className="flex flex-wrap items-center gap-3 sm:col-span-full">
          <p className="flex min-w-0 flex-1 basis-60 items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4 shrink-0 text-success" /><Trans id="Credentials are used only for this import and are never stored." /></p>
          <Button disabled={connecting}>{connecting && <LoaderCircle className="animate-spin" />}<Trans id="Start import" /></Button>
        </div>
      </form>
    </Section>
  </>
}

function ImportProgress({ current, total }: { current: number; total: number }) {
  const { i18n } = useLingui()
  const percent = total ? Math.round(current / total * 100) : 0
  return (
    <div role="status" className="grid gap-2.5 rounded-lg bg-secondary px-4 py-3 text-sm text-secondary-foreground">
      <div className="flex items-center gap-3"><LoaderCircle className="size-4 animate-spin" /><span className="font-medium">{total ? <><Trans id="Importing…" /> {current}/{total}</> : <Trans id="Preparing import…" />}</span>{total > 0 && <span className="ml-auto tabular-nums">{percent}%</span>}</div>
      <div role="progressbar" aria-label={i18n._('Importing…')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={total ? percent : undefined} className="h-1.5 overflow-hidden rounded-full bg-primary/20">
        <div className={`h-full rounded-full bg-primary transition-[width] duration-300 ${total ? '' : 'w-1/3 animate-pulse'}`} style={total ? { width: `${percent}%` } : undefined} />
      </div>
    </div>
  )
}
