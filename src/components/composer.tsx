import { Trans, useLingui } from '@lingui/react'
import { CalendarClock, ChevronDown, CornerUpLeft, FileText, LoaderCircle, Maximize2, Minimize2, Minus, Paperclip, PictureInPicture2, SendHorizontal, Trash2, TriangleAlert, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, IconButton } from './ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuHint, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from './ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'
import type { ComposerLayout } from '@/lib/composer-dock'
import { DraftSaver } from '@/lib/draft-saver'
import type { DraftState } from '@/lib/draft-saver'
import { schedulePresets, toLocalInput } from '@/lib/mail-dates'
import { mailStore } from '@/lib/mail-store'
import { cn, formatSize } from '@/lib/utils'

export type Draft = {
  id?: string
  to?: string
  subject?: string
  text?: string
  /** The message being answered, kept folded below the reply until it is asked for. */
  quoted?: string
  replyTo?: string
  fromAddress?: string
  files?: Array<File>
  /** Brought back after it was discarded, so it has to be saved again. */
  restored?: boolean
}
type ComposerMailbox = { id: string; address: string; name: string | null; aliases?: Array<{ id: string; address: string }> }
/** One entry of the From list: a mailbox, or one of its aliases. */
type Identity = { key: string; mailboxId: string; aliasId?: string; address: string; name: string | null }
type Template = { id: string; name: string; subject: string; textBody: string }
type Contact = { email: string; displayName: string | null; blocked: boolean; undeliverableAt: string | null; undeliverableReason: string | null }

const MAX_FILES = 10

async function encodeFile(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return { filename: file.name, type: file.type || 'application/octet-stream', content: btoa(binary) }
}

/**
 * Renders into an element of its own that is moved between the conversation and the page, so popping a reply out of
 * the conversation keeps everything in it: the text, the attachments, the caret.
 */
function Movable({ slot, children }: { slot: HTMLElement | null; children: React.ReactNode }) {
  const [host] = useState(() => document.createElement('div'))
  useLayoutEffect(() => {
    const focused = host.contains(document.activeElement) ? document.activeElement as HTMLElement : null
    const parent = slot ?? document.body
    parent.appendChild(host)
    focused?.focus({ preventScroll: true })
  }, [host, slot])
  useEffect(() => () => { host.remove() }, [host])
  return createPortal(children, host)
}

export function Composer({ mailboxes, mailboxId, draft, layout, slot, offset, onLayout, onDirty, onDraftId, onClose, onDiscard, onSent }: {
  mailboxes: Array<ComposerMailbox>
  mailboxId: string
  draft: Draft
  layout: ComposerLayout
  /** Where the inline layout goes. */
  slot: HTMLElement | null
  /** Distance from the right edge, leaving room for the windows docked before this one. */
  offset: number
  onLayout: (layout: ComposerLayout) => void
  /** There is something in it now that must not be dropped unasked. */
  onDirty: () => void
  /** The draft now has an id on the server. */
  onDraftId: (id: string) => void
  /** `kept` tells whether a draft of it stays behind. */
  onClose: (kept: boolean) => void
  onDiscard: (draft: Draft) => void
  onSent: (messageId: string | undefined, scheduledAt: Date | null) => void
}) {
  const { i18n } = useLingui()
  // A mailbox and each of its aliases are separate identities to pick from; the key carries both ids.
  const identities: Array<Identity> = mailboxes.length ? mailboxes.flatMap((item) => [
    { key: item.id, mailboxId: item.id, address: item.address, name: item.name },
    ...(item.aliases ?? []).map((alias) => ({ key: `${item.id}:${alias.id}`, mailboxId: item.id, aliasId: alias.id, address: alias.address, name: item.name })),
  ]) : [{ key: mailboxId, mailboxId, address: '', name: null }]
  const [from, setFrom] = useState(() => identities.find((item) => item.address === draft.fromAddress?.toLowerCase())?.key ?? mailboxId)
  const identity = identities.find((item) => item.key === from) ?? identities.find((item) => item.mailboxId === mailboxId) ?? identities[0]
  const [to, setTo] = useState(draft.to ?? '')
  const [subject, setSubject] = useState(draft.subject ?? '')
  const [text, setText] = useState(draft.text ?? '')
  const [quoted, setQuoted] = useState(draft.quoted ?? '')
  const [files, setFiles] = useState<Array<File>>(draft.files ?? [])
  const [scheduledAt, setScheduledAt] = useState('')
  const [pickingTime, setPickingTime] = useState(false)
  const [templates, setTemplates] = useState<Array<Template>>([])
  const [contacts, setContacts] = useState<Array<Contact>>([])
  /** Until this is settled the window can be folded down, but not changed, closed or discarded. */
  const [busy, setBusy] = useState<'sending' | 'closing' | null>(null)
  const [saveState, setSaveState] = useState<DraftState | null>(null)
  const [saver] = useState(() => new DraftSaver(draft.id, { onCreated: onDraftId, onState: (state) => { setSaveState(state); if (state === 'saved') void mailStore.sync() } }))
  const [error, setError] = useState('')
  const contactsId = useId()
  const dirty = useRef(Boolean(draft.restored))
  const toRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  /** What had the focus before the window got busy, which takes it away. */
  const focused = useRef<Element | null>(null)
  const body = `${text}${quoted}`

  useEffect(() => {
    void fetch('/api/tools').then((response) => response.json<{ templates: Array<Template>; contacts: Array<Contact> }>()).then((data) => { setTemplates(data.templates); setContacts(data.contacts) }).catch(() => undefined)
  }, [])

  // Not autoFocus: that fires before the window is on the page. Answers start above the quoted text, not after it.
  useEffect(() => {
    if (!draft.to) { toRef.current?.focus(); return }
    bodyRef.current?.focus()
    if (!draft.id) bodyRef.current?.setSelectionRange(0, 0)
  }, [draft.to, draft.id])

  useEffect(() => {
    if (!dirty.current) return
    saver.write({ mailboxId: identity.mailboxId, to, subject, text: body })
    const timer = setTimeout(() => void saver.save(), 800)
    return () => clearTimeout(timer)
  }, [to, subject, body, identity.mailboxId])

  // What went wrong has to be seen, so a window folded down meanwhile opens again.
  useEffect(() => {
    if (!error) return
    if (layout === 'minimized') onLayout('docked')
    if (document.activeElement === document.body && focused.current instanceof HTMLElement) focused.current.focus()
  }, [error])

  function edit<T>(setter: (value: T) => void) {
    return (value: T) => { dirty.current = true; onDirty(); setter(value) }
  }

  function addFiles(picked: Array<File>) {
    if (!picked.length || busy) return
    onDirty()
    setFiles((current) => [...current, ...picked].slice(0, MAX_FILES))
  }

  function begin(work: 'sending' | 'closing') {
    focused.current = document.activeElement
    setBusy(work)
    setError('')
  }

  /** Something did not work out: the window stays as it was and says why. */
  function stay(reason: string) {
    setBusy(null)
    setError(reason)
  }

  async function close() {
    if (busy) return
    // Drafts hold the text only, so attachments would be gone without a word.
    if (files.length && !confirm(i18n._('The draft is kept, but its attachments are not. Close anyway?'))) return
    begin('closing')
    if (await saver.save()) onClose(dirty.current)
    else stay(i18n._('The draft could not be saved, so it stays open. Try again in a moment.'))
  }

  async function discard() {
    if (busy) return
    onDiscard({ ...draft, id: undefined, to, subject, text, quoted, files, fromAddress: identity.address, restored: true })
    await saver.discard()
    void mailStore.sync()
  }

  function insertTemplate(template: Template) {
    dirty.current = true
    onDirty()
    // A reply keeps its subject, or it would fall out of the conversation.
    if (!draft.replyTo && template.subject) setSubject(template.subject)
    const field = bodyRef.current
    const start = field?.selectionStart ?? text.length
    setText(text.trim() ? `${text.slice(0, start)}${template.textBody}${text.slice(field?.selectionEnd ?? start)}` : template.textBody)
    field?.focus()
  }

  async function send() {
    const attachments = await Promise.all(files.map(encodeFile))
    return fetch('/api/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mailboxId: identity.mailboxId, aliasId: identity.aliasId, draftId: saver.id, inReplyTo: draft.replyTo, to, subject, text: body, scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined, attachments }),
    })
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    begin('sending')
    // Whoever moves on meanwhile must still find it here if sending fails.
    onDirty()
    await saver.stop()
    const response = await send().catch(() => null)
    const result = await response?.json<{ error?: string; messageId?: string }>().catch(() => null)
    if (response?.ok) return onSent(result?.messageId, scheduledAt ? new Date(scheduledAt) : null)
    saver.resume()
    stay(result?.error ?? i18n._('Send failed'))
  }

  const recipient = to.trim().replace(/^.*<([^>]+)>.*$/, '$1').toLowerCase()
  const bounced = contacts.find((contact) => contact.undeliverableAt && contact.email === recipient)
  const title = subject || i18n._('New message')
  const inline = layout === 'inline' && slot !== null
  const sending = busy === 'sending'
  const minimized = layout === 'minimized'
  const expanded = layout === 'expanded'
  const fieldRow = 'flex min-h-10 items-center gap-3 border-b px-4 text-sm'
  const fieldLabel = 'shrink-0 text-muted-foreground'
  const input = 'min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm'
  const sendLabel = <Trans id={scheduledAt ? 'Schedule' : 'Send'} />
  const attach = (className: string) => (
    <label title={i18n._('Attach files')} className={cn('grid cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring', className)}>
      <Paperclip className="size-[1.15rem]" /><span className="sr-only"><Trans id="Attach files" /></span>
      <input className="sr-only" type="file" multiple onChange={(event) => { addFiles([...(event.target.files ?? [])]); event.target.value = '' }} />
    </label>
  )

  return <Movable slot={inline ? slot : null}>
    {expanded && <button type="button" aria-label={i18n._('Exit full screen')} className="fixed inset-0 z-40 bg-black/45 max-md:hidden" onClick={() => onLayout('docked')} />}
    <form
      onSubmit={submit}
      onKeyDown={(event) => {
        // A list open on top of the window takes the key for itself.
        if (event.defaultPrevented) return
        if (event.key === 'Escape') { event.preventDefault(); void close() }
        else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); event.currentTarget.requestSubmit() }
      }}
      onPaste={(event) => { const pasted = [...event.clipboardData.files]; if (pasted.length) { event.preventDefault(); addFiles(pasted) } }}
      onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault() }}
      onDrop={(event) => { const dropped = [...event.dataTransfer.files]; if (dropped.length) { event.preventDefault(); addFiles(dropped) } }}
      role={inline ? 'group' : 'dialog'}
      aria-modal={inline ? undefined : expanded}
      aria-label={title}
      style={inline || expanded ? undefined : { right: offset }}
      className={cn(
        'flex flex-col overflow-hidden bg-popover text-popover-foreground',
        inline ? 'rounded-2xl border shadow-row' : 'fixed z-40 shadow-window max-md:inset-0! max-md:z-50 max-md:h-dvh',
        layout === 'docked' && 'bottom-0 h-[min(34rem,calc(100dvh-5rem))] w-[min(35rem,calc(100vw-2rem))] rounded-t-xl max-md:w-full max-md:rounded-none',
        expanded && 'inset-x-0 inset-y-[5dvh] mx-auto w-[min(60rem,calc(100%-4rem))] rounded-xl max-md:w-full max-md:rounded-none',
        // For the moment between leaving a conversation and being folded down.
        layout === 'inline' && !inline && 'hidden',
        minimized && 'bottom-0 h-10 w-64 rounded-t-xl max-md:inset-x-3! max-md:top-auto! max-md:bottom-0! max-md:h-12 max-md:w-auto',
      )}
    >
      {!inline && (
        <header className="flex h-10 shrink-0 items-center gap-0.5 bg-field pr-1.5 pl-4 max-md:h-14 max-md:bg-transparent max-md:pl-1.5">
          <IconButton label={i18n._('Close')} disabled={busy !== null} onClick={() => void close()} className={cn('size-10 md:hidden', minimized && 'hidden')}><X /></IconButton>
          <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium outline-none max-md:pl-2 max-md:text-lg max-md:font-normal" onClick={() => { if (minimized) onLayout('docked') }}>{title}</button>
          {!minimized && <span inert={busy !== null} className="flex items-center gap-1 md:hidden">{attach('size-10')}<Button type="submit" size="icon" className="size-10" disabled={sending} aria-label={i18n._(scheduledAt ? 'Schedule' : 'Send')}>{sending ? <LoaderCircle className="animate-spin" /> : scheduledAt ? <CalendarClock /> : <SendHorizontal />}</Button></span>}
          <IconButton label={i18n._(minimized ? 'Restore' : 'Minimize')} onClick={() => onLayout(minimized ? 'docked' : 'minimized')} className="size-7 rounded-md max-md:hidden">{minimized ? <Maximize2 className="size-3.5!" /> : <Minus className="size-4!" />}</IconButton>
          {!minimized && <IconButton label={i18n._(expanded ? 'Exit full screen' : 'Expand')} onClick={() => onLayout(expanded ? 'docked' : 'expanded')} className="size-7 rounded-md max-md:hidden">{expanded ? <Minimize2 className="size-3.5!" /> : <Maximize2 className="size-3.5!" />}</IconButton>}
          <IconButton label={i18n._('Close')} disabled={busy !== null} onClick={() => void close()} className={cn('size-7 rounded-md', !minimized && 'max-md:hidden')}><X className="size-4!" /></IconButton>
        </header>
      )}

      <div inert={busy !== null} className={cn('flex min-h-0 flex-1 flex-col', minimized && 'hidden')}>
        <div className="shrink-0">
          {identities.length > 1 && !inline && (
            <div className={fieldRow}>
              <span className={fieldLabel}><Trans id="From" /></span>
              <Select value={identity.key} onValueChange={edit(setFrom)}>
                <SelectTrigger aria-label={i18n._('From')} className="-ml-1.5 h-8 min-w-0 justify-start border-0 px-1.5 hover:bg-accent [&>span]:truncate"><SelectValue /></SelectTrigger>
                <SelectContent align="start">{identities.map((item) => <SelectItem key={item.key} value={item.key}>{item.name || item.address}{item.name && <span className="ml-2 text-muted-foreground">{item.address}</span>}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className={fieldRow}>
            <label className="flex min-w-0 flex-1 items-center gap-3">
              <span className={fieldLabel}>{inline ? <CornerUpLeft className="size-4" /> : <Trans id="To" />}{inline && <span className="sr-only"><Trans id="To" /></span>}</span>
              <input ref={toRef} name="to" type="email" list={contactsId} autoComplete="off" value={to} onChange={(event) => edit(setTo)(event.target.value)} required className={input} />
            </label>
            {inline && <IconButton label={i18n._('Pop out reply')} onClick={() => onLayout('docked')} className="-mr-2 size-8"><PictureInPicture2 className="size-4!" /></IconButton>}
          </div>
          <datalist id={contactsId}>{contacts.filter((contact) => !contact.blocked && !contact.undeliverableAt).map((contact) => <option key={contact.email} value={contact.email}>{contact.displayName ?? undefined}</option>)}</datalist>
          {!inline && <label className={fieldRow}><span className="sr-only"><Trans id="Subject" /></span><input name="subject" value={subject} onChange={(event) => edit(setSubject)(event.target.value)} placeholder={i18n._('Subject')} className={input} /></label>}
        </div>
        <textarea ref={bodyRef} name="text" value={text} onChange={(event) => edit(setText)(event.target.value)} required aria-label={i18n._('Message')} className={cn('min-h-0 flex-1 resize-none bg-transparent px-4 pt-3 pb-1 text-base leading-relaxed outline-none md:text-sm', inline && 'field-sizing-content max-h-[45dvh] min-h-28 flex-none')} />
        {quoted && <div className="shrink-0 px-4 pb-2"><button type="button" title={i18n._('Show quoted text')} aria-label={i18n._('Show quoted text')} onClick={() => { setText(body); setQuoted('') }} className="rounded-full bg-field px-2.5 text-xs font-bold tracking-widest text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">···</button></div>}

        {files.length > 0 && <ul className="flex max-h-32 shrink-0 flex-wrap gap-2 overflow-y-auto px-4 py-2">
          {files.map((file, index) => <li key={`${file.name}-${index}`} className="flex max-w-full items-center gap-2 rounded-lg bg-field py-0.5 pr-0.5 pl-3 text-[13px]">
            <span className="truncate font-medium">{file.name}</span><span className="shrink-0 text-xs text-muted-foreground">{formatSize(file.size)}</span>
            <IconButton label={`${i18n._('Remove')}: ${file.name}`} className="size-7" onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}><X className="size-3.5!" /></IconButton>
          </li>)}
        </ul>}
        {pickingTime && <div className="flex shrink-0 items-center gap-2 border-t px-4 py-2 text-sm"><CalendarClock className="size-4 shrink-0 text-muted-foreground" /><input type="datetime-local" autoFocus aria-label={i18n._('Pick date and time')} value={scheduledAt} min={toLocalInput(new Date())} onChange={(event) => setScheduledAt(event.target.value)} className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-transparent px-2.5 outline-none focus-visible:border-primary" /><Button type="button" size="sm" variant="ghost" onClick={() => { setPickingTime(false); setScheduledAt('') }}><Trans id="Cancel" /></Button></div>}
        {scheduledAt && !pickingTime && <p className="flex shrink-0 items-center gap-2 border-t bg-secondary px-4 py-1.5 text-[13px] text-secondary-foreground"><CalendarClock className="size-4" /><span><Trans id="Scheduled for" /> {new Date(scheduledAt).toLocaleString(i18n.locale, { dateStyle: 'medium', timeStyle: 'short' })}</span><button type="button" className="ml-auto rounded font-medium underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setScheduledAt('')}><Trans id="Cancel" /></button></p>}
        {bounced && <p role="status" className="flex shrink-0 items-start gap-2 border-t bg-warning/10 px-4 py-2 text-xs"><TriangleAlert className="mt-px size-3.5 shrink-0 text-warning" /><span><Trans id="Earlier mail to this address could not be delivered." />{bounced.undeliverableReason && <span className="block break-words text-muted-foreground">{bounced.undeliverableReason}</span>}</span></p>}
        {error && <p role="alert" className="shrink-0 border-t bg-danger/10 px-4 py-2 text-xs text-danger">{error}</p>}

        <footer className="flex shrink-0 items-center gap-1 px-3 py-2.5 max-md:border-t">
          <div className="flex max-md:hidden">
            <Button type="submit" className="rounded-r-none pr-4" disabled={sending}>{sending && <LoaderCircle className="animate-spin" />}{sendLabel}</Button>
            <ScheduleMenu onPick={(at) => { setPickingTime(false); setScheduledAt(toLocalInput(at)) }} onCustom={() => setPickingTime(true)} trigger={<Button type="button" className="ml-px rounded-l-none px-2" disabled={sending} aria-label={i18n._('Schedule send')} title={i18n._('Schedule send')} />}><ChevronDown /></ScheduleMenu>
          </div>
          <span className="md:hidden"><ScheduleMenu onPick={(at) => { setPickingTime(false); setScheduledAt(toLocalInput(at)) }} onCustom={() => setPickingTime(true)} trigger={<IconButton label={i18n._('Schedule send')} />}><CalendarClock /></ScheduleMenu></span>
          {attach('ml-1 size-9 max-md:hidden')}
          {templates.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger render={<IconButton label={i18n._('Insert template')} />}><FileText /></DropdownMenuTrigger>
              <DropdownMenuContent side="top" className="w-72">{templates.map((template) => <DropdownMenuItem key={template.id} onClick={() => insertTemplate(template)}><span className="grid min-w-0"><span className="truncate">{template.name}</span>{template.subject && <span className="truncate text-xs text-muted-foreground">{template.subject}</span>}</span></DropdownMenuItem>)}</DropdownMenuContent>
            </DropdownMenu>
          )}
          <span className={cn('ml-auto truncate px-2 text-xs', saveState === 'failed' ? 'text-danger' : 'text-muted-foreground')} aria-live="polite">{saveState && i18n._({ saving: 'Saving…', saved: 'Draft saved', failed: 'Not saved' }[saveState])}</span>
          <IconButton label={i18n._('Discard draft')} onClick={() => void discard()}><Trash2 /></IconButton>
        </footer>
      </div>
    </form>
  </Movable>
}

function ScheduleMenu({ trigger, onPick, onCustom, children }: { trigger: React.ReactElement; onPick: (at: Date) => void; onCustom: () => void; children: React.ReactNode }) {
  const { i18n } = useLingui()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={trigger}>{children}</DropdownMenuTrigger>
      <DropdownMenuContent side="top" className="w-80">
        {schedulePresets().map((preset) => <DropdownMenuItem key={preset.label} onClick={() => onPick(preset.at)}><Trans id={preset.label} /><DropdownMenuHint>{preset.at.toLocaleString(i18n.locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</DropdownMenuHint></DropdownMenuItem>)}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onCustom}><CalendarClock /><Trans id="Pick date and time" /></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
