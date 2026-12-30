import { Trans, useLingui } from '@lingui/react'
import { Search, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import type { Ref } from 'react'
import { Avatar } from '../ui/avatar'
import { IconButton } from '../ui/button'
import { formatListDate } from '@/lib/mail-dates'
import type { ConversationRow } from '@/lib/mail-rows'
import { cn } from '@/lib/utils'

/** The search field. While typing it already lists matches from this device; Enter searches everything on the server. */
export function SearchBar({ ref, query, suggest, person, onSearch, onOpen }: {
  ref: Ref<HTMLInputElement>
  query: string
  suggest: (text: string) => Array<ConversationRow>
  person: (value: string) => { name: string; address: string }
  onSearch: (query: string) => void
  onOpen: (row: ConversationRow) => void
}) {
  const { i18n } = useLingui()
  const listId = useId()
  const [text, setText] = useState(query)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  useEffect(() => { setText(query); setOpen(false) }, [query])

  const typed = text.trim()
  const rows = open && typed ? suggest(typed) : []
  const showing = open && Boolean(typed)
  const submit = () => { setOpen(false); onSearch(typed) }
  const choose = (index: number) => { if (index > 0 && rows[index - 1]) { setOpen(false); onOpen(rows[index - 1]) } else submit() }
  const option = (index: number) => ({ id: `${listId}-${index}`, role: 'option', 'aria-selected': active === index, onPointerMove: () => setActive(index), onClick: () => choose(index) })

  return (
    <form
      role="search"
      className="relative w-full min-w-0 md:max-w-[45rem]"
      onSubmit={(event) => { event.preventDefault(); if (showing) choose(active); else submit() }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}
    >
      <div className={cn('flex h-12 items-center rounded-full transition-colors md:bg-field md:pr-1.5 md:pl-1.5 md:focus-within:bg-popover md:focus-within:shadow-menu', showing && 'md:rounded-b-none md:rounded-t-3xl')}>
        <IconButton type="submit" label={i18n._('Search')} className="size-9 max-md:hidden"><Search /></IconButton>
        <input
          ref={ref}
          type="search"
          enterKeyHint="search"
          role="combobox"
          aria-label={i18n._('Search mail')}
          aria-expanded={showing}
          aria-controls={listId}
          aria-activedescendant={showing ? `${listId}-${active}` : undefined}
          autoComplete="off"
          value={text}
          placeholder={i18n._('Search mail')}
          onChange={(event) => { setText(event.target.value); setActive(0); setOpen(true) }}
          onFocus={() => setOpen(Boolean(typed) && typed !== query)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { event.preventDefault(); if (showing) setOpen(false); else event.currentTarget.blur() }
            if (!showing || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
            event.preventDefault()
            const count = rows.length + 1
            setActive((current) => (current + (event.key === 'ArrowDown' ? 1 : count - 1)) % count)
          }}
          className="h-full min-w-0 flex-1 bg-transparent px-2 text-base outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
        />
        {text && <IconButton label={i18n._('Clear search')} onClick={() => { setText(''); setOpen(false); if (query) onSearch('') }} className="size-9"><X /></IconButton>}
      </div>
      {showing && (
        // Keeps focus in the field, so the click that picks an entry is not lost to the list closing first.
        <ul id={listId} role="listbox" aria-label={i18n._('Search mail')} onPointerDown={(event) => event.preventDefault()} className="absolute inset-x-0 top-full z-50 overflow-hidden rounded-b-3xl bg-popover py-2 text-sm shadow-menu max-md:-inset-x-11 max-md:top-[calc(100%+0.25rem)] max-md:rounded-2xl md:border-t">
          <li {...option(0)} className={cn('flex h-11 cursor-pointer items-center gap-4 px-4.5', active === 0 && 'bg-accent')}><Search className="size-5 shrink-0 text-muted-foreground" /><span className="truncate"><Trans id="Search all mail for" /> <strong className="font-semibold">{typed}</strong></span></li>
          {rows.map((row, index) => {
            const inbound = row.messages.filter((message) => message.direction === 'inbound').at(-1)
            const other = person(inbound ? inbound.fromAddr : row.latest.toAddr)
            return (
              <li key={row.id} {...option(index + 1)} className={cn('flex h-12 cursor-pointer items-center gap-3 px-4', active === index + 1 && 'bg-accent')}>
                <Avatar {...other} className="size-7 text-xs" />
                <span className="grid min-w-0 flex-1 leading-tight"><span className="truncate">{row.latest.subject || i18n._('(No subject)')}</span><span className="truncate text-xs text-muted-foreground">{other.name}</span></span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatListDate(row.latest.createdAt, i18n.locale)}</span>
              </li>
            )
          })}
        </ul>
      )}
    </form>
  )
}
