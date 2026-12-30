import { Trans, useLingui } from '@lingui/react'
import { Link } from '@tanstack/react-router'
import { ListFilter, LoaderCircle, Plus, Tag, Wand2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { FolderDialog } from './folder-dialog'
import { DensityControl, LocaleControl, ReadingPaneControl, ShortcutsControl, ThemeControl } from './preference-controls'
import { PushToggle } from './push-toggle'
import type { Status } from './section-ui'
import { DeleteButton, EditButton, EmptyState, Field, FormActions, List, ListItem, Loading, MailboxTabs, Section, SectionHeader, SelectField, SettingRow, StatusBanner, TextAreaField, useMailboxChoice } from './section-ui'
import { Button } from './ui/button'
import { Switch } from './ui/checkbox'
import { Dialog } from './ui/dialog'
import { Input } from './ui/input'
import { api, sendJson } from '@/lib/api'
import { authClient } from '@/lib/auth-client'
import { cn } from '@/lib/utils'

type Rule = { id: string; mailboxId: string | null; name: string | null; matchField: string; matchOperator: string; matchValue: string; action: string; folderId: string | null }
type MailboxSettings = { id: string; displayName: string | null; localPart: string; hostname: string; signature: string | null; autoReplyEnabled: boolean; autoReplySubject: string; autoReplyBody: string }
type FolderSettings = { id: string; mailboxId: string; name: string; color: string }
type Settings = {
  profile: { name: string; email: string; resetEmail: string | null; forwardingEmail: string | null; role: string }
  mailboxes: Array<MailboxSettings>
  folders: Array<FolderSettings>
  rules: Array<Rule>
}

export type SettingsSection = 'profile' | 'appearance' | 'mailboxes' | 'folders' | 'rules'

const sectionDetails: Record<SettingsSection, { title: string; description: string }> = {
  profile: { title: 'Profile', description: 'Your name, recovery email and password.' },
  appearance: { title: 'Appearance and notifications', description: 'How QiberMail looks and behaves on this device.' },
  mailboxes: { title: 'Signature and auto-reply', description: 'What your mail says about you, and what it answers while you are away.' },
  folders: { title: 'Custom folders', description: 'Organize mail into your own folders.' },
  rules: { title: 'Inbox rules', description: 'Automatically sort incoming mail.' },
}

/** `rule` pre-fills a new rule, for a sender picked in the mail. */
export function SettingsApp({ section, rule }: { section: SettingsSection; rule?: { sender: string; mailboxId?: string } }) {
  const { i18n } = useLingui()
  const [data, setData] = useState<Settings | null>(null)
  const [status, setStatus] = useState<Status>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const response = await api('/api/settings')
    if (response.ok) setData(await response.json<Settings>())
  }, [])
  useEffect(() => { void load() }, [load])
  useEffect(() => { setStatus(null) }, [section])

  async function update(body: unknown) {
    setBusy(true)
    setStatus(null)
    const response = await sendJson('PATCH', '/api/settings', body)
    const result = await response?.json<{ error?: string }>().catch(() => null)
    setBusy(false)
    setStatus(response?.ok ? { tone: 'success', text: i18n._('Saved') } : { tone: 'error', text: result?.error || i18n._('Save failed') })
    if (response?.ok) await load()
    return Boolean(response?.ok)
  }

  async function remove(kind: 'folder' | 'rule', id: string) {
    const response = await api(`/api/settings?kind=${kind}&id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => null)
    if (response?.ok) await load()
    else setStatus({ tone: 'error', text: i18n._('Could not delete it.') })
  }

  const details = sectionDetails[section]
  if (section === 'appearance') return <><SectionHeader {...details} /><Appearance /></>
  if (!data) return <Loading />
  if (section === 'profile') return <><SectionHeader {...details} /><StatusBanner status={status} /><Profile profile={data.profile} busy={busy} update={update} /></>
  const boxes = data.mailboxes.map((mailbox) => ({ ...mailbox, address: `${mailbox.localPart}@${mailbox.hostname}` }))
  if (!boxes.length) return <><SectionHeader {...details} /><EmptyState icon={Tag}><Trans id="You have no mailbox of your own yet. An administrator can create one." /></EmptyState></>
  if (section === 'mailboxes') return <MailboxPage boxes={boxes} busy={busy} status={status} update={update} />
  if (section === 'folders') return <FolderPage boxes={boxes} folders={data.folders} rules={data.rules} status={status} reload={async () => { setStatus({ tone: 'success', text: i18n._('Saved') }); await load() }} remove={(id) => remove('folder', id)} />
  return <RulePage key={rule?.sender} boxes={boxes} folders={data.folders} rules={data.rules} status={status} busy={busy} prefill={rule} update={update} remove={(id) => remove('rule', id)} />
}

type Update = (body: unknown) => Promise<boolean>
type Box = MailboxSettings & { address: string }

function Profile({ profile, busy, update }: { profile: Settings['profile']; busy: boolean; update: Update }) {
  return <>
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); void update({ type: 'profile', name: form.get('name'), resetEmail: form.get('resetEmail'), forwardingEmail: form.get('forwardingEmail') }) }}>
      <Field label="Name" name="name" defaultValue={profile.name} required autoComplete="name" />
      <Field label="Sign-in email" name="email" value={profile.email} readOnly />
      <Field label="Recovery email" name="resetEmail" type="email" defaultValue={profile.resetEmail ?? profile.email} required hint="Password reset links go here." />
      <Field label="Forward all mail to" name="forwardingEmail" type="email" defaultValue={profile.forwardingEmail ?? ''} hint="Leave it empty to keep mail here only." />
      <FormActions busy={busy} label="Save" />
    </form>
    <Section title="Change password" description="Use at least 12 characters."><PasswordForm /></Section>
  </>
}

function PasswordForm() {
  const { i18n } = useLingui()
  const [status, setStatus] = useState<Status>(null)
  const [busy, setBusy] = useState(false)
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const element = event.currentTarget
    const form = new FormData(element)
    setBusy(true)
    const result = await authClient.changePassword({ currentPassword: String(form.get('currentPassword')), newPassword: String(form.get('newPassword')), revokeOtherSessions: true })
    setBusy(false)
    setStatus(result.error ? { tone: 'error', text: i18n._('Password change failed') } : { tone: 'success', text: i18n._('Password changed') })
    if (!result.error) element.reset()
  }
  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
      <Field label="Current password" name="currentPassword" type="password" required minLength={12} autoComplete="current-password" />
      <Field label="New password" name="newPassword" type="password" required minLength={12} autoComplete="new-password" />
      <StatusBanner status={status} className="sm:col-span-full" />
      <FormActions busy={busy} label="Change password" />
    </form>
  )
}

function Appearance() {
  return (
    <div className="divide-y border-y">
      <SettingRow title="Theme"><ThemeControl /></SettingRow>
      <SettingRow title="Language"><LocaleControl /></SettingRow>
      <SettingRow title="Density" description="How tightly the conversations are packed in the list."><DensityControl /></SettingRow>
      <SettingRow title="Reading pane" description="Open conversations over the list, or beside it on wide screens."><ReadingPaneControl /></SettingRow>
      <SettingRow title="Keyboard shortcuts" description="The same keys as in Gmail. Press ? in the mailbox to see them all."><ShortcutsControl /></SettingRow>
      <SettingRow title="Push notifications" description="New mail on this device, even while QiberMail is closed."><PushToggle /></SettingRow>
    </div>
  )
}

function MailboxPage({ boxes, busy, status, update }: { boxes: Array<Box>; busy: boolean; status: Status; update: Update }) {
  const [mailboxId, setMailboxId] = useMailboxChoice(boxes)
  const mailbox = boxes.find((box) => box.id === mailboxId)!
  return <>
    <SectionHeader {...sectionDetails.mailboxes} />
    <MailboxTabs mailboxes={boxes} value={mailboxId} onChange={setMailboxId} />
    <StatusBanner status={status} />
    <MailboxForm key={mailbox.id} mailbox={mailbox} busy={busy} update={update} />
  </>
}

function MailboxForm({ mailbox, busy, update }: { mailbox: Box; busy: boolean; update: Update }) {
  const [autoReply, setAutoReply] = useState(mailbox.autoReplyEnabled)
  return (
    <form className="grid gap-5" onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); void update({ type: 'mailbox', mailboxId: mailbox.id, displayName: form.get('displayName'), signature: form.get('signature'), autoReplyEnabled: autoReply, autoReplySubject: form.get('autoReplySubject'), autoReplyBody: form.get('autoReplyBody') }) }}>
      <Field label="Display name" name="displayName" defaultValue={mailbox.displayName ?? ''} hint="Recipients see this name next to your address." />
      <TextAreaField label="Signature" name="signature" defaultValue={mailbox.signature ?? ''} />
      <div className="grid gap-4 border-t pt-5">
        <label className="flex cursor-pointer items-center gap-4"><span className="min-w-0 flex-1"><span className="block text-sm font-medium"><Trans id="Automatic reply" /></span><span className="block text-[13px] text-pretty text-muted-foreground"><Trans id="Answers incoming mail by itself, for example during a holiday." /></span></span><Switch checked={autoReply} onChange={(event) => setAutoReply(event.target.checked)} /></label>
        {/* Hidden rather than removed: the text is kept, and saved, while the reply is switched off. */}
        <div className={cn('grid gap-4', !autoReply && 'hidden')}>
          <Field label="Automatic reply subject" name="autoReplySubject" defaultValue={mailbox.autoReplySubject} />
          <TextAreaField label="Automatic reply message" name="autoReplyBody" defaultValue={mailbox.autoReplyBody} />
        </div>
      </div>
      <FormActions busy={busy} label="Save" />
    </form>
  )
}

function FolderPage({ boxes, folders, rules, status, reload, remove }: { boxes: Array<Box>; folders: Array<FolderSettings>; rules: Array<Rule>; status: Status; reload: () => Promise<void>; remove: (id: string) => Promise<void> }) {
  const [mailboxId, setMailboxId] = useMailboxChoice(boxes)
  const [editing, setEditing] = useState<FolderSettings | 'new' | null>(null)
  const own = folders.filter((folder) => folder.mailboxId === mailboxId)
  const create = <Button onClick={() => setEditing('new')}><Plus /><Trans id="New folder" /></Button>
  return <>
    <SectionHeader {...sectionDetails.folders} count={own.length}>{create}</SectionHeader>
    <MailboxTabs mailboxes={boxes} value={mailboxId} onChange={setMailboxId} />
    <StatusBanner status={status} />
    {own.length === 0
      ? <EmptyState icon={Tag}><Trans id="Folders show up in the sidebar. Move mail into them by hand, or let an inbox rule do it." /></EmptyState>
      : <List>{own.map((folder) => {
        const filled = rules.filter((rule) => rule.folderId === folder.id).length
        return <ListItem
          key={folder.id}
          leading={<Tag aria-hidden="true" className="size-5 shrink-0" style={{ color: folder.color, fill: folder.color }} />}
          title={<Link to="/folders/$folderId" params={{ folderId: folder.id }} className="outline-none hover:underline focus-visible:underline">{folder.name}</Link>}
          description={filled ? <Trans id="{count, plural, one {Filled by # rule} other {Filled by # rules}}" values={{ count: filled }} /> : undefined}
          actions={<><EditButton onClick={() => setEditing(folder)} /><DeleteButton question="Delete this folder? The mail in it is kept." onClick={() => void remove(folder.id)} /></>}
        />
      })}</List>}
    <FolderDialog open={editing !== null} mailboxId={mailboxId} folder={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload() }} />
  </>
}

const fieldLabels: Record<string, string> = { sender: 'Sender', recipient: 'Recipient', title: 'Subject', content: 'Message text' }
const operatorLabels: Record<string, string> = { contains: 'contains', exact: 'is exactly', starts_with: 'starts with', ends_with: 'ends with', regex: 'matches the pattern' }
const actionLabels: Record<string, string> = { store: 'Put it in a folder', spam: 'Mark as spam', trash: 'Move to the trash' }

type RuleDraft = Omit<Rule, 'mailboxId'>
const blankRule: RuleDraft = { id: '', name: '', matchField: 'sender', matchOperator: 'contains', matchValue: '', action: 'store', folderId: null }

function RulePage({ boxes, folders, rules, status, busy, prefill, update, remove }: { boxes: Array<Box>; folders: Array<FolderSettings>; rules: Array<Rule>; status: Status; busy: boolean; prefill?: { sender: string; mailboxId?: string }; update: Update; remove: (id: string) => Promise<void> }) {
  const { i18n } = useLingui()
  const [mailboxId, setMailboxId] = useMailboxChoice(boxes, prefill?.mailboxId)
  // Mail in a mailbox shared by someone else: its rules are up to the owner, and must not end up in another mailbox.
  const foreign = Boolean(prefill?.mailboxId) && !boxes.some((box) => box.id === prefill?.mailboxId)
  const [editing, setEditing] = useState<RuleDraft | null>(() => prefill && !foreign ? { ...blankRule, name: prefill.sender, matchValue: prefill.sender } : null)
  const own = rules.filter((rule) => rule.mailboxId === mailboxId)
  const boxFolders = folders.filter((folder) => folder.mailboxId === mailboxId)
  const label = (labels: Record<string, string>, key: string) => i18n._(labels[key] ?? key)
  return <>
    <SectionHeader {...sectionDetails.rules} count={own.length}><Button onClick={() => setEditing(blankRule)}><Plus /><Trans id="New rule" /></Button></SectionHeader>
    <MailboxTabs mailboxes={boxes} value={mailboxId} onChange={setMailboxId} />
    <RuleDrafter mailboxId={mailboxId} onDraft={(draft) => setEditing({ ...blankRule, ...draft })} />
    {!editing && <StatusBanner status={status ?? (foreign ? { tone: 'error', text: i18n._('Only the owner of that mailbox can create rules for it.') } : null)} />}
    {own.length === 0
      ? <EmptyState icon={ListFilter}><Trans id="A rule files, flags or bins matching mail the moment it arrives." /></EmptyState>
      : <List>{own.map((rule) => {
        const folder = folders.find((item) => item.id === rule.folderId)
        return <ListItem
          key={rule.id}
          icon={ListFilter}
          title={rule.name}
          description={<>{label(fieldLabels, rule.matchField)} {label(operatorLabels, rule.matchOperator)}: {i18n.locale === 'hu' ? `„${rule.matchValue}”` : `“${rule.matchValue}”`}</>}
          badges={<span className="text-[13px] text-muted-foreground">→ {rule.action === 'store' ? folder ? <span style={{ color: `color-mix(in oklab, ${folder.color} 62%, var(--foreground))` }} className="font-medium">{folder.name}</span> : <Trans id="stays in the inbox" /> : <Trans id={rule.action === 'spam' ? 'Spam' : 'Trash'} />}</span>}
          actions={<><EditButton onClick={() => setEditing(rule)} /><DeleteButton question="Delete this rule?" onClick={() => void remove(rule.id)} /></>}
        />
      })}</List>}
    <Dialog open={editing !== null} onClose={() => setEditing(null)} title={i18n._(editing?.id ? 'Edit rule' : 'New rule')} description="Applies to mail that arrives from now on.">
      {editing && <>
        {status?.tone === 'error' && <StatusBanner status={status} />}
        <RuleForm rule={editing} folders={boxFolders} busy={busy} onCancel={() => setEditing(null)} onSave={async (body) => { if (await update({ type: editing.id ? 'rule:update' : 'rule', ...(editing.id ? { ruleId: editing.id } : {}), mailboxId, ...body })) setEditing(null) }} />
      </>}
    </Dialog>
  </>
}

function RuleForm({ rule, folders, busy, onCancel, onSave }: { rule: RuleDraft; folders: Array<FolderSettings>; busy: boolean; onCancel: () => void; onSave: (body: Record<string, unknown>) => void }) {
  const { i18n } = useLingui()
  const [action, setAction] = useState(rule.action)
  const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, text]): [string, string] => [value, i18n._(text)])
  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); onSave({ name: form.get('name') || form.get('matchValue'), matchField: form.get('matchField'), matchOperator: form.get('matchOperator'), matchValue: form.get('matchValue'), action, folderId: form.get('folderId') || null }) }}>
      <SelectField label="If this part" name="matchField" defaultValue={rule.matchField} options={options(fieldLabels)} />
      <SelectField label="Condition" name="matchOperator" defaultValue={rule.matchOperator} options={options(operatorLabels)} />
      <Field label="Value" name="matchValue" defaultValue={rule.matchValue} required maxLength={500} autoFocus={!rule.matchValue} className="sm:col-span-full" />
      <SelectField label="Then" name="action" value={action} onChange={(event) => setAction(event.target.value)} options={options(actionLabels)} className={cn(action !== 'store' && 'sm:col-span-full')} />
      {action === 'store' && <SelectField label="Folder" name="folderId" defaultValue={rule.folderId ?? ''} options={[['', i18n._('None, keep it in the inbox')], ...folders.map((folder) => [folder.id, folder.name] as [string, string])]} />}
      <Field label="Rule name" name="name" defaultValue={rule.name ?? ''} maxLength={100} hint="Optional. Without one the value is used." className="sm:col-span-full" />
      <FormActions busy={busy} onCancel={onCancel} label={rule.id ? 'Save rule' : 'Add rule'} />
    </form>
  )
}

/** Describe a rule in a sentence; the draft opens in the form for review. */
function RuleDrafter({ mailboxId, onDraft }: { mailboxId: string; onDraft: (draft: { matchField: string; matchOperator: string; matchValue: string; action: string; folderId: string | null }) => void }) {
  const { i18n } = useLingui()
  const [sentence, setSentence] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <form className="grid gap-1.5" onSubmit={(event) => {
      event.preventDefault()
      if (!sentence.trim() || busy) return
      setBusy(true)
      setFailed(false)
      void fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mailboxId, sentence }) })
        .then(async (response) => {
          if (!response.ok) return setFailed(true)
          onDraft(await response.json())
          setSentence('')
        })
        .catch(() => setFailed(true))
        .finally(() => setBusy(false))
    }}>
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-field p-1.5 pl-4">
        <Wand2 aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <Input className="h-9 min-w-40 flex-1 border-0 px-1 focus-visible:ring-0" value={sentence} onChange={(event) => setSentence(event.target.value)} placeholder={i18n._('Describe a rule, for example: file Stripe receipts into Accounting')} aria-label={i18n._('Describe a rule')} />
        <Button type="submit" variant="secondary" disabled={busy || !sentence.trim()}>{busy && <LoaderCircle className="animate-spin" />}<Trans id="Draft rule" /></Button>
      </div>
      {failed && <p role="alert" className="px-4 text-[13px] text-danger"><Trans id="Could not turn that into a rule. Add it by hand with “New rule”." /></p>}
    </form>
  )
}
