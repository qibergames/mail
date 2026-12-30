import { Trans, useLingui } from '@lingui/react'
import { Link, useNavigate } from '@tanstack/react-router'
import { AlertCircle, ArrowLeft, AtSign, CheckCircle2, CircleDashed, Globe2, LoaderCircle, Mail, RefreshCw, Route as RouteIcon, TriangleAlert, Wrench } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { Status } from './section-ui'
import { Badge, DeleteButton, EmptyState, List, ListItem, Loading, Section, SectionHeader, StatusBanner } from './section-ui'
import { Button } from './ui/button'
import { api, sendJson } from '@/lib/api'
import type { DomainInspection } from '@/lib/cloudflare-api'
import { cn } from '@/lib/utils'

type DomainDetailsData = {
  domain: { id: string; hostname: string; zoneId: string; status: 'pending' | 'active' | 'error'; routingStatus: string | null; routingEnabled: boolean; sendingEnabled: boolean; sendingSubdomainTag: string | null; createdAt: string }
  mailboxes: Array<{ id: string; localPart: string; displayName: string | null; type: 'personal' | 'shared'; disabled: boolean; owner: string }>
  aliases: Array<{ id: string; localPart: string; mailboxId: string }>
  rules: Array<{ id: string; name: string | null; pattern: string; action: string; forwardTo: string | null; enabled: boolean; matchCount: number }>
  stats: { inbound: number; outbound: number; failedJobs: number; lastInboundAt: string | null; lastOutboundAt: string | null }
  cloudflare: DomainInspection | null
  cloudflareError: string | null
}

const checkLabels: Record<DomainInspection['checks'][number]['kind'], string> = { mx: 'MX (inbound mail)', spf: 'SPF (sender policy)', dkim: 'DKIM (signing key)', dmarc: 'DMARC (policy)' }

export function DomainDetails({ domainId }: { domainId: string }) {
  const { i18n } = useLingui()
  const navigate = useNavigate()
  const [data, setData] = useState<DomainDetailsData | null>(null)
  const [missing, setMissing] = useState(false)
  const [status, setStatus] = useState<Status>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const response = await api(`/api/admin/domains/${domainId}`)
    if (response.ok) setData(await response.json<DomainDetailsData>())
    else setMissing(true)
  }, [domainId])
  useEffect(() => { void load() }, [load])

  async function sync(action: 'sync' | 'sending:enable' | 'routing:repair' = 'sync') {
    setBusy(true)
    setStatus(null)
    const response = await sendJson('POST', `/api/admin/domains/${domainId}`, { action })
    const result = await response?.json<DomainDetailsData & { error?: string }>().catch(() => null)
    if (response?.ok && result) { setData(result); setStatus({ tone: 'success', text: i18n._(action === 'sync' ? 'Synced from Cloudflare' : action === 'routing:repair' ? 'Routing rules repaired' : 'Email sending configured') }) }
    else setStatus({ tone: 'error', text: result?.error || i18n._('Sync failed') })
    setBusy(false)
  }

  async function remove() {
    setBusy(true)
    setStatus(null)
    const response = await api(`/api/admin/domains/${domainId}`, { method: 'DELETE' }).catch(() => null)
    const result = await response?.json<{ error?: string }>().catch(() => null)
    setBusy(false)
    if (response?.ok) { void navigate({ to: '/admin/$section', params: { section: 'domains' } }); return }
    setStatus({ tone: 'error', text: result?.error || i18n._('Save failed') })
  }

  if (missing) return <EmptyState icon={Globe2} action={<Button asChild variant="outline" size="sm"><Link to="/admin/$section" params={{ section: 'domains' }}><ArrowLeft /><Trans id="Back to domains" /></Link></Button>}><Trans id="Domain not found." /></EmptyState>
  if (!data) return <Loading />

  const { domain, cloudflare, stats } = data
  const format = (value: string | null | undefined) => value ? new Date(value).toLocaleString(i18n.locale, { dateStyle: 'medium', timeStyle: 'short' }) : '—'
  const healthy = cloudflare ? cloudflare.checks.filter((check) => check.ok).length : 0
  const misrouted = cloudflare?.rules.filter((rule) => !rule.ok) ?? []
  const sendingMissing = cloudflare?.sendingRecords.filter((record) => !record.present) ?? []
  const sendingReady = Boolean(cloudflare?.sending?.enabled) && sendingMissing.length === 0 && (cloudflare?.sendingRecords.length ?? 0) > 0
  const yesNo = (value: boolean) => i18n._(value ? 'Yes' : 'No')
  const spinner = busy && <LoaderCircle className="animate-spin" />

  return <>
    <SectionHeader back={{ to: '/admin/$section', section: 'domains', label: 'Back to domains' }} title={domain.hostname} literal description={<><Trans id="Added" /> {format(domain.createdAt)}</>}>
      {domain.status !== 'active' && <Badge danger={domain.status === 'error'}>{i18n._(domain.status)}</Badge>}
      <Button variant="outline" disabled={busy} onClick={() => void sync()}>{spinner || <RefreshCw />}<Trans id="Sync from Cloudflare" /></Button>
      <DeleteButton label="Delete domain" disabled={busy} question="Delete this domain? Routing rules on it are removed. Mailboxes and aliases must be deleted first." onClick={() => void remove()} />
    </SectionHeader>
    <StatusBanner status={status} />
    {data.cloudflareError && <StatusBanner status={{ tone: 'error', text: `${i18n._('Cloudflare check failed')}: ${data.cloudflareError}` }} />}
    {cloudflare?.errors.length ? <StatusBanner status={{ tone: 'error', text: cloudflare.errors.join(' · ') }} /> : null}

    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl bg-row-read px-5 py-4 md:grid-cols-4">
      <Figure label="Received" value={stats.inbound} hint={`${i18n._('Last')}: ${format(stats.lastInboundAt)}`} />
      <Figure label="Sent" value={stats.outbound} hint={stats.failedJobs ? `${stats.failedJobs} ${i18n._('failed')}` : `${i18n._('Last')}: ${format(stats.lastOutboundAt)}`} alert={stats.failedJobs > 0} />
      <Figure label="Mailboxes" value={data.mailboxes.length} hint={`${data.aliases.length} ${i18n._('aliases')}`} />
      <Figure label="DNS health" value={cloudflare ? `${healthy}/${cloudflare.checks.length}` : '—'} hint={i18n._('MX, SPF, DKIM, DMARC')} alert={Boolean(cloudflare) && healthy < (cloudflare?.checks.length ?? 0)} />
    </dl>

    <Section title="Email Routing" actions={cloudflare?.routing && <Badge active={cloudflare.routing.status === 'ready'} danger={cloudflare.routing.status?.includes('misconfigured')}>{cloudflare.routing.status ?? '—'}</Badge>}>
      {misrouted.length > 0 && <Problem tone="danger" title={<Trans id="Some addresses are routed to another worker, so their mail never reaches QiberMail." />} lines={misrouted.map((rule) => `${rule.matchers.join(', ')} → ${rule.actions.join(', ') || '—'}`)} action={<Button size="sm" disabled={busy} onClick={() => void sync('routing:repair')}>{spinner || <Wrench />}<Trans id="Repair routing" /></Button>} />}
      {cloudflare?.missingRecords.length ? <Problem tone="warning" title={<Trans id="Missing DNS records" />} lines={cloudflare.missingRecords.map((record) => `${record.type} ${record.name} → ${record.priority !== undefined ? `${record.priority} ` : ''}${record.content}`)} /> : null}
      {cloudflare?.routing
        ? <Terms items={[
          ['Enabled', yesNo(cloudflare.routing.enabled)],
          ['Catch-all', cloudflare.catchAll ? `${i18n._(cloudflare.catchAll.enabled ? 'Enabled' : 'Disabled')} · ${cloudflare.catchAll.actions.join(', ') || '—'}` : '—'],
          ['Cloudflare rules', cloudflare.rules.length],
          ['Last modified', format(cloudflare.routing.modified)],
          ['Zone', <code key="zone" className="text-xs">{domain.zoneId}</code>],
        ]} />
        : <Unavailable />}
      {cloudflare && <Records items={cloudflare.checks.map((check) => ({ ok: check.ok, title: i18n._(checkLabels[check.kind]), name: check.name, values: check.records.length ? check.records : [i18n._('No record found')] }))} />}
    </Section>

    <Section title="Email Sending" actions={cloudflare && <Badge active={sendingReady} danger={!cloudflare.sending?.enabled}>{i18n._(!cloudflare.sending ? 'not configured' : sendingReady ? 'ready' : cloudflare.sending.enabled ? 'DNS incomplete' : 'disabled')}</Badge>}>
      {cloudflare && !sendingReady && <Problem tone="warning" title={i18n._(!cloudflare.sending ? 'Email Sending is not set up for this domain, so mail cannot be sent from it.' : cloudflare.sending.enabled ? 'Some sending DNS records are missing, so outgoing mail may be rejected.' : 'Email Sending is registered but disabled for this domain.')} action={<Button size="sm" disabled={busy} onClick={() => void sync('sending:enable')}>{spinner || <Wrench />}<Trans id={cloudflare.sending?.enabled ? 'Repair sending DNS' : 'Enable sending'} /></Button>} />}
      <Terms items={[
        ['Enabled', yesNo(cloudflare?.sending?.enabled ?? domain.sendingEnabled)],
        ['DKIM selector', <code key="dkim" className="text-xs">{cloudflare?.sending?.dkimSelector ?? '—'}</code>],
        ['Return path', <code key="path" className="text-xs">{cloudflare?.sending?.returnPathDomain ?? '—'}</code>],
        ['Subdomain tag', <code key="tag" className="text-xs">{cloudflare?.sending?.tag ?? domain.sendingSubdomainTag ?? '—'}</code>],
      ]} />
      {cloudflare?.sendingRecords.length ? <Records items={cloudflare.sendingRecords.map((record) => ({ ok: record.present, title: record.type, name: record.name, values: [`${record.priority !== undefined ? `${record.priority} ` : ''}${record.content}`] }))} /> : null}
    </Section>

    <Section title="Mailboxes" count={data.mailboxes.length}>
      {data.mailboxes.length ? <List>{data.mailboxes.map((mailbox) => <ListItem key={mailbox.id} icon={Mail} title={`${mailbox.localPart}@${domain.hostname}`} description={mailbox.displayName || mailbox.owner} badges={<>{mailbox.type === 'shared' && <Badge><Trans id="Shared" /></Badge>}{mailbox.disabled && <Badge danger><Trans id="Disabled" /></Badge>}</>} />)}</List> : <None />}
    </Section>
    <Section title="Aliases" count={data.aliases.length}>
      {data.aliases.length ? <List>{data.aliases.map((alias) => { const target = data.mailboxes.find((mailbox) => mailbox.id === alias.mailboxId); return <ListItem key={alias.id} icon={AtSign} title={`${alias.localPart}@${domain.hostname}`} description={target ? `→ ${target.localPart}@${domain.hostname}` : alias.mailboxId} /> })}</List> : <None />}
    </Section>
    <Section title="Domain routing" count={data.rules.length}>
      {data.rules.length ? <List>{data.rules.map((rule) => <ListItem key={rule.id} icon={RouteIcon} title={rule.name || rule.pattern} description={`${rule.pattern} → ${rule.action}${rule.forwardTo ? ` (${rule.forwardTo})` : ''}`} badges={<><span className="text-xs text-muted-foreground tabular-nums">{rule.matchCount} {i18n._('matches')}</span>{!rule.enabled && <Badge danger><Trans id="Disabled" /></Badge>}</>} />)}</List> : <None />}
    </Section>
  </>
}

function Figure({ label, value, hint, alert }: { label: string; value: number | string; hint: string; alert?: boolean }) {
  return <div className="min-w-0"><dt className="text-[13px] text-muted-foreground"><Trans id={label} /></dt><dd className="text-xl tabular-nums">{value}<span className={cn('block truncate text-xs', alert ? 'text-danger' : 'text-muted-foreground')}>{hint}</span></dd></div>
}

function Terms({ items }: { items: Array<[string, React.ReactNode]> }) {
  return <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-sm">{items.map(([label, value]) => <div key={label} className="contents"><dt className="text-muted-foreground"><Trans id={label} /></dt><dd className="break-all">{value}</dd></div>)}</dl>
}

/** Something that keeps mail from working, what exactly, and the button that repairs it. */
function Problem({ tone, title, lines = [], action }: { tone: 'danger' | 'warning'; title: React.ReactNode; lines?: Array<string>; action?: React.ReactNode }) {
  return (
    <div role="alert" className={cn('flex flex-wrap items-center gap-3 rounded-lg px-4 py-3 text-sm', tone === 'danger' ? 'bg-danger/10' : 'bg-warning/12')}>
      <TriangleAlert className={cn('size-5 shrink-0', tone === 'danger' ? 'text-danger' : 'text-warning')} />
      <div className="min-w-0 flex-1 basis-60"><p className="font-medium text-pretty">{title}</p>{lines.map((line) => <p key={line} className="font-mono text-xs break-all text-muted-foreground">{line}</p>)}</div>
      {action}
    </div>
  )
}

/** DNS records with a mark for the ones that are in place. */
function Records({ items }: { items: Array<{ ok: boolean; title: string; name: string; values: Array<string> }> }) {
  return (
    <ul className="divide-y rounded-xl border">
      {items.map((item, index) => (
        <li key={index} className="flex gap-3 px-4 py-2.5 text-sm">
          {item.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <AlertCircle className="mt-0.5 size-4 shrink-0 text-warning" />}
          <div className="min-w-0 flex-1"><p className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="font-medium">{item.title}</span><span className="font-mono text-xs break-all text-muted-foreground">{item.name}</span></p>{item.values.map((value, line) => <p key={line} className="font-mono text-xs break-all text-muted-foreground">{value}</p>)}</div>
        </li>
      ))}
    </ul>
  )
}

function Unavailable() {
  return <p className="flex items-center gap-2 text-sm text-muted-foreground"><CircleDashed className="size-4" /><Trans id="Cloudflare data unavailable" /></p>
}

function None() {
  return <p className="text-sm text-muted-foreground"><Trans id="No records yet." /></p>
}
