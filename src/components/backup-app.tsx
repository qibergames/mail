import { Trans, useLingui } from '@lingui/react'
import { AlertCircle, CheckCircle2, Clock3, DatabaseBackup, Download, LoaderCircle, Upload } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Status } from './section-ui'
import { Badge, CheckboxField, EmptyState, Field, FormActions, List, ListItem, Loading, Section, SectionHeader, SelectField, StatusBanner } from './section-ui'
import { Button } from './ui/button'
import { Switch } from './ui/checkbox'
import { api, sendJson } from '@/lib/api'
import { cn, formatSize } from '@/lib/utils'

type Backup = { id: string; status: 'queued' | 'running' | 'completed' | 'failed'; trigger: 'manual' | 'scheduled'; filename: string | null; size: number | null; error: string | null; createdAt: string }
type BackupSettings = { enabled: boolean; scheduleType: 'daily' | 'weekly' | 'monthly'; scheduleValue: number | null; retentionEnabled: boolean; retentionDays: number }
type BackupData = { settings: BackupSettings | null; backups: Array<Backup> }

const statusLabels: Record<Backup['status'], string> = { queued: 'Queued', running: 'Running', completed: 'Completed', failed: 'Failed' }

export function BackupApp() {
  const { i18n } = useLingui()
  const restoreInput = useRef<HTMLInputElement>(null)
  const [data, setData] = useState<BackupData | null>(null)
  const [status, setStatus] = useState<Status>(null)
  const [busy, setBusy] = useState<'create' | 'restore' | 'settings' | null>(null)

  const load = useCallback(async () => {
    const response = await api('/api/backups').catch(() => null)
    const result = await response?.json<BackupData & { error?: string }>().catch(() => null)
    if (!response?.ok || !result) return setStatus({ tone: 'error', text: result?.error || i18n._('Failed to load backups') })
    setData(result)
  }, [i18n])
  useEffect(() => { void load() }, [load])

  const running = data?.backups.some((backup) => backup.status === 'queued' || backup.status === 'running')
  useEffect(() => {
    if (!running) return
    const timer = setTimeout(() => void load(), 3000)
    return () => clearTimeout(timer)
  }, [data, running, load])

  async function run(kind: 'create' | 'restore' | 'settings', request: () => Promise<Response | null>, failure: string) {
    setBusy(kind)
    setStatus(null)
    const response = await request()
    const result = await response?.json<{ error?: string }>().catch(() => null)
    setBusy(null)
    if (!response?.ok) setStatus({ tone: 'error', text: result?.error || i18n._(failure) })
    return Boolean(response?.ok)
  }

  async function createBackup() {
    if (!(await run('create', () => api('/api/backups', { method: 'POST' }).catch(() => null), 'Backup failed'))) return
    setStatus({ tone: 'success', text: i18n._('Backup started') })
    await load()
  }

  async function restore(file: File) {
    if (!confirm(i18n._('Restore this backup? Current data will be replaced.'))) return
    if (await run('restore', () => api('/api/backups', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: file }).catch(() => null), 'Restore failed')) location.assign('/login')
  }

  async function saveSettings(settings: BackupSettings) {
    if (!(await run('settings', () => sendJson('PATCH', '/api/backups', settings), 'Save failed'))) return
    setStatus({ tone: 'success', text: i18n._('Saved') })
    await load()
  }

  if (!data && !status) return <Loading />
  return <>
    <SectionHeader title="Backup and restore" description="D1 backups are encrypted in transit and stored in the configured private R2 bucket.">
      <input ref={restoreInput} className="sr-only" type="file" tabIndex={-1} aria-hidden="true" accept="application/json,.json" onChange={(event) => { const file = event.target.files?.[0]; event.currentTarget.value = ''; if (file) void restore(file) }} />
      <Button variant="outline" disabled={busy !== null} onClick={() => restoreInput.current?.click()}>{busy === 'restore' ? <LoaderCircle className="animate-spin" /> : <Upload />}<Trans id="Restore backup" /></Button>
      <Button disabled={busy !== null} onClick={() => void createBackup()}>{busy === 'create' && <LoaderCircle className="animate-spin" />}<Trans id="Create backup" /></Button>
    </SectionHeader>
    <StatusBanner status={status} />

    {data && <>
      {data.backups.length === 0
        ? <EmptyState icon={DatabaseBackup}><Trans id="No backups yet." /></EmptyState>
        : <List label={i18n._('Backup history')}>{data.backups.map((backup) => <ListItem
          key={backup.id}
          leading={backup.status === 'completed' ? <CheckCircle2 className="size-5 shrink-0 text-success" /> : backup.status === 'failed' ? <AlertCircle className="size-5 shrink-0 text-danger" /> : <Clock3 className={cn('size-5 shrink-0 text-muted-foreground', backup.status === 'running' && 'animate-pulse')} />}
          title={new Date(backup.createdAt).toLocaleString(i18n.locale, { dateStyle: 'long', timeStyle: 'short' })}
          description={[i18n._(backup.trigger === 'manual' ? 'Manual' : 'Scheduled'), backup.size === null ? null : formatSize(backup.size), backup.filename].filter(Boolean).join(' · ')}
          meta={backup.error && <p className="text-xs break-words text-danger">{backup.error}</p>}
          badges={backup.status !== 'completed' && <Badge danger={backup.status === 'failed'}><Trans id={statusLabels[backup.status]} /></Badge>}
          actions={backup.status === 'completed' && <Button asChild variant="ghost" size="sm"><a href={`/api/backups/${backup.id}`}><Download /><Trans id="Download" /></a></Button>}
        />)}</List>}
      <Section title="Backup settings" description="Automatic backups run at 02:00 UTC."><BackupForm settings={data.settings} busy={busy !== null} onSave={saveSettings} /></Section>
    </>}
  </>
}

function BackupForm({ settings, busy, onSave }: { settings: BackupSettings | null; busy: boolean; onSave: (settings: BackupSettings) => Promise<void> }) {
  const { i18n } = useLingui()
  const [enabled, setEnabled] = useState(settings?.enabled ?? false)
  const [schedule, setSchedule] = useState(settings?.scheduleType ?? 'daily')
  const [expire, setExpire] = useState(settings?.retentionEnabled ?? false)
  // 2024-01-07 was a Sunday, day 0 of the week for the scheduler too.
  const weekdays = Array.from({ length: 7 }, (_, day): [string, string] => [String(day), new Date(2024, 0, 7 + day).toLocaleDateString(i18n.locale, { weekday: 'long' })])
  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      void onSave({ enabled, scheduleType: schedule, scheduleValue: form.get('scheduleValue') ? Number(form.get('scheduleValue')) : null, retentionEnabled: expire, retentionDays: Number(form.get('retentionDays')) })
    }}>
      <label className="flex cursor-pointer items-center justify-between gap-4 text-sm font-medium sm:col-span-full"><Trans id="Scheduled backups" /><Switch checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /></label>
      <div className={cn('contents', !enabled && '[&>*]:hidden')}>
        <SelectField label="Schedule" name="scheduleType" value={schedule} onChange={(event) => setSchedule(event.target.value as BackupSettings['scheduleType'])} options={[['daily', i18n._('Daily')], ['weekly', i18n._('Weekly')], ['monthly', i18n._('Monthly')]]} />
        {schedule === 'weekly' && <SelectField label="Day" name="scheduleValue" defaultValue={String(settings?.scheduleValue ?? 1)} options={weekdays} />}
        {schedule === 'monthly' && <Field label="Day of the month" name="scheduleValue" type="number" min={1} max={31} defaultValue={settings?.scheduleValue || 1} />}
      </div>
      <CheckboxField label="Delete expired backups" checked={expire} onChange={(event) => setExpire(event.target.checked)} className="sm:col-span-full" />
      <Field label="Retention days" name="retentionDays" type="number" min={1} max={3650} defaultValue={settings?.retentionDays ?? 30} className={cn(!expire && 'hidden')} />
      <FormActions busy={busy} label="Save" />
    </form>
  )
}
