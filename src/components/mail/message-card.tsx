import { Trans, useLingui } from '@lingui/react'
import { Link } from '@tanstack/react-router'
import type { LucideIcon } from 'lucide-react'
import { Ban, CalendarPlus, ChevronDown, CloudOff, Copy, CornerUpLeft, Download, EllipsisVertical, File, FileArchive, FileImage, FileMusic, FileSpreadsheet, FileText, FileVideoCamera, Forward, Info, ListFilter, LoaderCircle, LockKeyhole, LockKeyholeOpen, OctagonAlert, Star, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { showSnackbar } from '../snackbar'
import { Avatar } from '../ui/avatar'
import { Button, IconButton } from '../ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLinkItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu'
import { useMailActions } from './actions'
import { MessageFrame } from './message-frame'
import { copyCode } from './message-row'
import type { Attachment, MessageDetail } from './types'
import { senderParts } from '@/lib/avatar'
import { resolveInlineImages } from '@/lib/email/html'
import { collapseQuotedHtml, splitQuotedText } from '@/lib/email/quote'
import type { SecurityDetails } from '@/lib/email/security'
import { isWaitingToSend } from '@/lib/mail-actions'
import { formatListDate, relativeTime } from '@/lib/mail-dates'
import { isUnread, mailStore, readInsight } from '@/lib/mail-store'
import type { CachedBody, MessageSummary } from '@/lib/mail-store'
import { cn, formatSize } from '@/lib/utils'

type Body = CachedBody<Attachment, SecurityDetails>

/** A message as the server has it now. */
export async function fetchMessage(id: string): Promise<MessageDetail | null> {
  const response = await fetch(`/api/messages/${encodeURIComponent(id)}`)
  return response.ok ? response.json<MessageDetail>() : null
}

export async function fetchBody(id: string): Promise<Body | null> {
  const detail = await fetchMessage(id)
  if (!detail) return null
  const { message, attachments, security } = detail
  return { id, textBody: message.textBody, htmlBody: message.htmlBody, attachments, security, cachedAt: Date.now() }
}

/** The body from the local cache at once, then the server's copy. */
function useBody(message: MessageSummary) {
  const [body, setBody] = useState<Body | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const guard = { cancelled: false }
    const isCancelled = () => guard.cancelled
    void (async () => {
      const cached = await mailStore.getBody<Attachment, SecurityDetails>(message.id)
      if (isCancelled()) return
      if (cached) setBody(cached)
      const fresh = await fetchBody(message.id).catch(() => null)
      if (isCancelled()) return
      if (fresh) { setBody(fresh); void mailStore.putBody(fresh) }
      setFailed(!fresh && !cached)
    })()
    return () => { guard.cancelled = true }
  }, [message.id, attempt])
  return { body: body?.id === message.id ? body : null, failed, retry: () => { setFailed(false); setAttempt((value) => value + 1) } }
}

export type MessageCallbacks = {
  reply: (message: MessageSummary) => void
  forward: (message: MessageSummary) => void
  star: (message: MessageSummary) => void
  trash: (message: MessageSummary) => void
  spam: (message: MessageSummary) => void
}

/** A message inside a conversation, folded to one line. */
export function FoldedMessage({ message, onOpen }: { message: MessageSummary; onOpen: () => void }) {
  const { i18n } = useLingui()
  const draft = message.status === 'draft'
  const from = senderParts(message.fromAddr)
  return (
    <button type="button" onClick={onOpen} aria-expanded={false} className="flex w-full items-center gap-4 border-b px-4 py-2.5 text-left text-sm outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
      <Avatar {...from} className="mx-0.5 size-9 text-sm" />
      <span className="flex min-w-0 flex-1 flex-col md:flex-row md:items-baseline md:gap-3">
        <span className={cn('truncate md:w-44 md:shrink-0', draft ? 'text-danger' : isUnread(message) ? 'font-bold' : 'font-medium')}>{draft ? i18n._('Draft') : message.direction === 'outbound' ? i18n._('me') : from.name}</span>
        <span className="min-w-0 truncate text-muted-foreground">{message.snippet}</span>
      </span>
      {message.starred && <Star aria-hidden="true" className="size-4 shrink-0 fill-star text-star" />}
      <span className="shrink-0 text-xs text-muted-foreground">{formatListDate(message.createdAt, i18n.locale)}</span>
    </button>
  )
}

/** A message opened up: who wrote it, what to be careful about, and the message itself. */
export function OpenMessage({ message, single, ownAddresses, callbacks, onFold }: { message: MessageSummary; single: boolean; ownAddresses: Array<string>; callbacks: MessageCallbacks; onFold: () => void }) {
  const { i18n } = useLingui()
  const { body, failed, retry } = useBody(message)
  const insight = readInsight(message)
  const text = body && !body.htmlBody ? splitQuotedText(body.textBody ?? '') : null
  // Images the message shows in place are not attachments to whoever reads it.
  const attachments = (body?.attachments ?? []).filter((attachment) => !attachment.contentId || !body?.htmlBody?.includes(`cid:${attachment.contentId.replace(/^<|>$/g, '')}`))
  const invited = body?.attachments.some((attachment) => attachment.contentType === 'text/calendar')
  const suspicious = (insight?.phishing ?? 0) >= 0.7
  const unverified = body?.security && [body.security.spf, body.security.dkim, body.security.dmarc].includes('fail')

  return (
    <article className="border-b px-4 pt-3 pb-5 last:border-b-0">
      <MessageHeader message={message} security={body?.security ?? null} ownAddresses={ownAddresses} callbacks={callbacks} onFold={single ? undefined : onFold} />
      <div className="mt-2 md:pl-14">
        {suspicious && <Banner tone="danger" icon={OctagonAlert} title="This message asks for credentials or payment in a way that looks deceptive." action={message.status !== 'spam' && <Button size="sm" variant="outline" onClick={() => callbacks.spam(message)}><Trans id="Report spam" /></Button>}><Trans id="Check the sender address before you act on it." /></Banner>}
        {!suspicious && unverified && <Banner tone="warning" icon={TriangleAlert} title="This message failed sender verification. Be careful with links and attachments." />}
        {message.direction === 'outbound' && message.deliveryError && <Banner tone="danger" icon={TriangleAlert} title="This message could not be delivered.">{message.deliveryError}</Banner>}
        {isWaitingToSend(message) && <Banner tone="info" icon={Info} title={message.status === 'scheduled' ? 'This message is scheduled and goes out at the time you set.' : 'This message is being sent.'} />}
        {insight?.loginCode && <p className="mt-2 flex w-fit items-center gap-3 rounded-lg bg-secondary py-1 pr-1 pl-4 text-secondary-foreground"><span className="font-mono text-lg font-medium tracking-widest">{insight.loginCode}</span><Button size="sm" variant="ghost" onClick={() => void copyCode(insight.loginCode!, i18n._('Code copied.'))}><Copy /><Trans id="Copy code" /></Button></p>}

        {body
          ? body.htmlBody
            ? <MessageFrame key={message.id} title={i18n._('Message content')} html={collapseQuotedHtml(resolveInlineImages(body.htmlBody, message.id, body.attachments))} />
            : <div className="mt-3 text-sm leading-relaxed">
              <pre className="max-w-[80ch] font-sans break-words whitespace-pre-wrap">{text?.visible || (text?.quoted ? '' : i18n._('This message has no plain-text body.'))}</pre>
              {text?.quoted && <details className="mt-3"><summary title={i18n._('Show quoted text')} className="inline-block list-none rounded-full bg-field px-2.5 text-xs font-bold tracking-widest text-muted-foreground select-none hover:bg-accent">···</summary><pre className="mt-2 max-w-[80ch] border-l-2 pl-3 font-sans break-words whitespace-pre-wrap text-muted-foreground">{text.quoted}</pre></details>}
            </div>
          : failed
            ? <p role="alert" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">{mailStore.offline ? <><CloudOff className="size-4" /><Trans id="This message is not available offline yet." /></> : <><Trans id="This message could not be loaded." /><Button size="sm" variant="outline" onClick={retry}><Trans id="Try again" /></Button></>}</p>
            : <div aria-hidden="true" className="mt-4 grid max-w-xl animate-pulse gap-2.5">{[92, 100, 84, 46].map((width) => <span key={width} className="h-3 rounded-full bg-muted" style={{ width: `${width}%` }} />)}</div>}

        {(invited || (insight?.meeting ?? 0) >= 0.6) && <AddToCalendar messageId={message.id} />}
        {attachments.length > 0 && <Attachments messageId={message.id} attachments={attachments} />}
      </div>
    </article>
  )
}

const tones = { danger: 'bg-danger/10 [&>svg]:text-danger', warning: 'bg-warning/12 [&>svg]:text-warning', info: 'bg-field [&>svg]:text-muted-foreground' }

function Banner({ tone, icon: Icon, title, action, children }: { tone: keyof typeof tones; icon: LucideIcon; title: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <div role={tone === 'info' ? undefined : 'alert'} className={cn('mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-4 py-3 text-sm', tones[tone])}>
      <Icon className="size-5 shrink-0" />
      <div className="min-w-48 flex-1"><p className="font-medium"><Trans id={title} /></p>{children && <p className="text-xs break-words text-muted-foreground">{children}</p>}</div>
      {action}
    </div>
  )
}

const fileKinds: Array<{ matches: RegExp; icon: LucideIcon; color: string }> = [
  { matches: /^image\//, icon: FileImage, color: 'oklch(0.6 0.15 150)' },
  { matches: /^video\//, icon: FileVideoCamera, color: 'oklch(0.58 0.18 300)' },
  { matches: /^audio\//, icon: FileMusic, color: 'oklch(0.62 0.16 60)' },
  { matches: /pdf$/, icon: FileText, color: 'oklch(0.58 0.2 27)' },
  { matches: /sheet|excel|csv/, icon: FileSpreadsheet, color: 'oklch(0.56 0.13 155)' },
  { matches: /zip|compressed|tar|rar|7z/, icon: FileArchive, color: 'oklch(0.6 0.1 75)' },
  { matches: /^text\/|word|document/, icon: FileText, color: 'oklch(0.56 0.16 255)' },
]

function Attachments({ messageId, attachments }: { messageId: string; attachments: Array<Attachment> }) {
  return (
    <section className="mt-5 border-t pt-4">
      <h3 className="mb-2.5 text-[13px] font-medium"><Trans id="{count, plural, one {# attachment} other {# attachments}}" values={{ count: attachments.length }} /></h3>
      <ul className="flex flex-wrap gap-2">
        {attachments.map((attachment) => {
          const kind = fileKinds.find(({ matches }) => matches.test(attachment.contentType))
          const Icon = kind?.icon ?? File
          return (
            <li key={attachment.id} className="max-w-full">
              <a href={`/api/messages/${messageId}/attachments/${attachment.id}`} title={attachment.filename} className="group/file flex h-12 max-w-72 items-center gap-2.5 rounded-xl border pr-3 pl-3 text-sm transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
                <Icon aria-hidden="true" className="size-6 shrink-0" strokeWidth={1.5} style={{ color: kind?.color }} />
                <span className="grid min-w-0 leading-tight"><span className="truncate font-medium">{attachment.filename}</span><span className="text-xs text-muted-foreground">{formatSize(attachment.size)}</span></span>
                <Download aria-hidden="true" className="ml-1 size-4 shrink-0 text-muted-foreground opacity-50 group-hover/file:opacity-100" />
              </a>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Offers the appointment a message proposes as a calendar entry. */
function AddToCalendar({ messageId }: { messageId: string }) {
  const { i18n } = useLingui()
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  if (state === 'saved') return <p className="mt-4 flex items-center gap-2 text-sm text-success"><CalendarPlus className="size-4" /><Trans id="Added to your calendar." /></p>
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <Button variant="outline" size="sm" disabled={state === 'saving'} onClick={() => {
        setState('saving')
        void fetch(`/api/messages/${encodeURIComponent(messageId)}/calendar`, { method: 'POST' })
          .then((response) => setState(response.ok ? 'saved' : 'failed'))
          .catch(() => setState('failed'))
      }}>{state === 'saving' ? <LoaderCircle className="animate-spin" /> : <CalendarPlus />}<Trans id="Add to calendar" /></Button>
      {state === 'failed' && <span role="alert" className="text-xs text-muted-foreground">{i18n._('No appointment found in this message.')}</span>}
    </div>
  )
}

function MessageHeader({ message, security, ownAddresses, callbacks, onFold }: { message: MessageSummary; security: SecurityDetails | null; ownAddresses: Array<string>; callbacks: MessageCallbacks; onFold?: () => void }) {
  const { i18n } = useLingui()
  const { owned } = useMailActions()
  const [open, setOpen] = useState(false)
  const from = senderParts(message.fromAddr)
  const to = senderParts(message.toAddr)
  const inbound = message.direction === 'inbound'
  // Like Gmail: the recipient line reflects the To/Cc headers, and a message that reached us without
  // naming our address in either was sent as a blind copy. Until the body loads we only know the envelope.
  const own = new Set(ownAddresses.map((address) => address.toLowerCase()))
  const headerTo = (security?.addresses?.to ?? []).map(senderParts)
  const headerCc = (security?.addresses?.cc ?? []).map(senderParts)
  const namedInHeaders = [...headerTo, ...headerCc].some((entry) => own.has(entry.address.toLowerCase()))
  const blindCopy = security?.addresses ? !namedInHeaders : false
  const replyTo = security?.addresses?.replyTo ? senderParts(security.addresses.replyTo) : null
  const summaryRecipient = security?.addresses
    ? namedInHeaders ? i18n._('me') : headerTo[0] ? headerTo[0].name : i18n._('me')
    : own.has(to.address.toLowerCase()) ? i18n._('me') : to.address
  const summaryPrefix = blindCopy && !headerTo.length ? `${i18n._('Bcc').toLowerCase()}: ` : ''
  const listAddresses = (entries: Array<{ name: string; address: string }>) => entries.map((entry, index) => (
    <span key={`${entry.address}-${index}`} className="break-words">{entry.name !== entry.address && <>{entry.name} </>}<span className="text-muted-foreground">&lt;{entry.address}&gt;</span>{index < entries.length - 1 && ', '}</span>
  ))
  const parsedDate = security?.date ? Date.parse(security.date) : Number.NaN
  const date = Number.isNaN(parsedDate) ? new Date(message.createdAt) : new Date(parsedDate)
  const dateLabel = date.toLocaleString(i18n.locale, { dateStyle: 'long', timeStyle: 'short' })
  const label = (id: string) => <dt className="text-right text-muted-foreground lowercase"><Trans id={id} />:</dt>
  return (
    <header className="flex items-start gap-4">
      <Avatar {...from} className="mt-0.5" />
      <div className="relative min-w-0 flex-1">
        <div className="flex items-center gap-1">
          {/* The name folds the message away again, as in Gmail. */}
          <button type="button" onClick={onFold} disabled={!onFold} title={onFold && i18n._('Collapse message')} aria-expanded={onFold ? true : undefined} className="flex min-w-0 flex-1 items-baseline gap-2 rounded text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-text disabled:select-text">
            <strong className="truncate font-semibold">{from.name}</strong>
            {from.address !== from.name && <span className="truncate text-xs text-muted-foreground max-sm:hidden">&lt;{from.address}&gt;</span>}
          </button>
          <time dateTime={date.toISOString()} title={dateLabel} className="shrink-0 pr-1 text-xs whitespace-nowrap text-muted-foreground"><span className="max-md:hidden">{date.toLocaleString(i18n.locale, { dateStyle: 'medium', timeStyle: 'short' })} ({relativeTime(date, i18n.locale)})</span><span className="md:hidden">{formatListDate(date.toISOString(), i18n.locale)}</span></time>
          <IconButton label={i18n._(message.starred ? 'Unstar' : 'Star')} aria-pressed={message.starred} onClick={() => callbacks.star(message)} className="-my-1 size-8 max-md:hidden"><Star className={cn(message.starred && 'fill-star text-star')} /></IconButton>
          {message.status !== 'draft' && <IconButton label={i18n._('Reply to this message')} onClick={() => callbacks.reply(message)} className="-my-1 size-8"><CornerUpLeft /></IconButton>}
          <DropdownMenu>
            <DropdownMenuTrigger render={<IconButton label={i18n._('More')} className="-my-1 -mr-2 size-8" />}><EllipsisVertical /></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => callbacks.reply(message)}><CornerUpLeft /><Trans id="Reply" /></DropdownMenuItem>
              <DropdownMenuItem onClick={() => callbacks.forward(message)}><Forward /><Trans id="Forward" /></DropdownMenuItem>
              <DropdownMenuItem className="md:hidden" onClick={() => callbacks.star(message)}><Star /><Trans id={message.starred ? 'Unstar' : 'Star'} /></DropdownMenuItem>
              <DropdownMenuSeparator />
              {message.status !== 'trash' && !isWaitingToSend(message) && <DropdownMenuItem onClick={() => callbacks.trash(message)}><Trash2 /><Trans id="Delete this message" /></DropdownMenuItem>}
              {/* Incoming mail is checked against the blocklist of the mailbox's owner, which nobody else can change. */}
              {inbound && owned && <DropdownMenuItem onClick={() => void blockSender(from, i18n)}><Ban /><span className="max-w-64 truncate">{i18n._('Block {name}', { name: from.name })}</span></DropdownMenuItem>}
              {inbound && <DropdownMenuLinkItem render={<Link to="/settings/$section" params={{ section: 'rules' }} search={{ sender: from.address, mailbox: message.mailboxId ?? undefined }} />}><ListFilter /><Trans id="Create a rule for this sender" /></DropdownMenuLinkItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} title={i18n._('Message details')} className="flex max-w-full items-center gap-0.5 rounded text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <span className="truncate"><span className="lowercase"><Trans id="To" /></span>: {summaryPrefix}{summaryRecipient}</span>
          <ChevronDown className="size-3.5 shrink-0" />
        </button>
        {open && <button type="button" tabIndex={-1} aria-label={i18n._('Close')} className="fixed inset-0 z-20 cursor-default" onClick={() => setOpen(false)} />}
        {open && (
          <dl className="absolute top-full left-0 z-30 mt-1 grid w-full max-w-md grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 rounded-xl bg-popover p-4 text-sm text-popover-foreground shadow-menu max-md:-left-14 max-md:w-[calc(100%+3.5rem)]">
            {label('From')}
            <dd className="min-w-0 break-words"><strong className="font-semibold">{from.name}</strong>{from.address !== from.name && <span className="text-muted-foreground"> &lt;{from.address}&gt;</span>}</dd>
            {replyTo && replyTo.address.toLowerCase() !== from.address.toLowerCase() && <>{label('Reply to')}<dd className="min-w-0 break-words">{replyTo.address}</dd></>}
            {(headerTo.length > 0 || !security?.addresses) && <>{label('To')}<dd className="min-w-0 break-words">{headerTo.length ? listAddresses(headerTo) : to.address}</dd></>}
            {headerCc.length > 0 && <>{label('Cc')}<dd className="min-w-0 break-words">{listAddresses(headerCc)}</dd></>}
            {blindCopy && <>{label('Bcc')}<dd className="min-w-0 break-words">{to.address}</dd></>}
            {label('Date')}
            <dd>{dateLabel}</dd>
            {label('Subject')}
            <dd className="min-w-0 break-words">{message.subject || i18n._('(No subject)')}</dd>
            {security?.mailedBy && <>{label('Mailed by')}<dd className="min-w-0 break-words">{security.mailedBy}</dd></>}
            {security?.signedBy && <>{label('Signed by')}<dd className="min-w-0 break-words">{security.signedBy}</dd></>}
            {security && (
              <>
                {label('Security')}
                <dd className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  {security.encryption === 'tls' && <><LockKeyhole className="size-3.5 shrink-0 text-muted-foreground" /><Trans id="Standard encryption (TLS)" /></>}
                  {security.encryption === 'none' && <><LockKeyholeOpen className="size-3.5 shrink-0 text-danger" /><Trans id="No encryption" /></>}
                  {security.encryption === 'unknown' && <><Info className="size-3.5 shrink-0 text-muted-foreground" /><Trans id="Encryption not recorded" /></>}
                  <a href={`https://support.google.com/mail/answer/6330403?hl=${i18n.locale}#tls`} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground"><Trans id="Learn more" /></a>
                </dd>
              </>
            )}
          </dl>
        )}
      </div>
    </header>
  )
}

/** Sends the sender's future mail to spam, through the blocklist under Contacts. */
async function blockSender(sender: { name: string; address: string }, i18n: ReturnType<typeof useLingui>['i18n']) {
  const save = async (blocked: boolean) => {
    try {
      // Someone already among the contacts keeps the name they were given there.
      const { contacts } = await fetch('/api/tools').then((response) => response.json<{ contacts: Array<{ id: string; email: string }> }>())
      const known = contacts.find((contact) => contact.email === sender.address.toLowerCase())
      const body = known ? { action: 'contact:block', id: known.id, blocked } : { action: 'contact:create', email: sender.address, displayName: sender.name === sender.address ? '' : sender.name.slice(0, 100), blocked }
      return (await fetch('/api/tools', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).ok
    } catch { return false }
  }
  if (await save(true)) showSnackbar(i18n._('{name} is blocked. New mail from them goes to spam.', { name: sender.name }), { label: i18n._('Undo'), run: () => void save(false) })
  else showSnackbar(i18n._('Could not block this sender.'))
}
