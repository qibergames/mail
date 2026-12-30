import { Trans, useLingui } from '@lingui/react'
import { Check, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from './ui/button'
import { Dialog } from './ui/dialog'
import { Input } from './ui/input'

const COLORS = ['#1a73e8', '#0b8043', '#f09300', '#d93025', '#8430ce', '#009688', '#d01884', '#5f6368']

/** Creates a folder, or renames and recolours one. */
export function FolderDialog({ open, mailboxId, folder, onClose, onSaved }: { open: boolean; mailboxId: string; folder?: { id: string; name: string; color: string } | null; onClose: () => void; onSaved: (name: string) => void }) {
  const { i18n } = useLingui()
  return <Dialog open={open} onClose={onClose} title={i18n._(folder ? 'Edit folder' : 'New folder')} className="w-[min(26rem,calc(100%-2rem))]"><FolderForm mailboxId={mailboxId} folder={folder} onClose={onClose} onSaved={onSaved} /></Dialog>
}

function FolderForm({ mailboxId, folder, onClose, onSaved }: { mailboxId: string; folder?: { id: string; name: string; color: string } | null; onClose: () => void; onSaved: (name: string) => void }) {
  const { i18n } = useLingui()
  const [name, setName] = useState(folder?.name ?? '')
  const [color, setColor] = useState(folder?.color ?? COLORS[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const colors = COLORS.includes(color.toLowerCase()) ? COLORS : [...COLORS, color]

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const response = await fetch('/api/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(folder ? { type: 'folder:update', mailboxId, folderId: folder.id, name, color } : { type: 'folder', mailboxId, name, color }) }).catch(() => null)
    setBusy(false)
    if (response?.ok) onSaved(name.trim())
    // Only the owner of a shared mailbox can organise it, and two folders cannot share a name.
    else setError(i18n._(response?.status === 403 ? 'Only the owner of this mailbox can create folders in it.' : 'Could not save the folder. Is there already one with this name?'))
  }

  return (
    <form className="grid gap-4" onSubmit={save}>
      <label className="grid gap-1.5 text-sm font-medium"><Trans id="Folder name" /><Input value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} autoFocus /></label>
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 text-sm font-medium"><Trans id="Color" /></legend>
        <div className="flex flex-wrap gap-2">
          {colors.map((option) => (
            <label key={option} className="grid size-8 cursor-pointer place-items-center rounded-full text-white ring-offset-2 ring-offset-popover has-checked:ring-2 has-checked:ring-current has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-ring" style={{ backgroundColor: option }}>
              <input type="radio" name="color" value={option} checked={option === color} onChange={() => setColor(option)} className="peer sr-only" aria-label={option} />
              <Check className="size-4 opacity-0 peer-checked:opacity-100" strokeWidth={3} />
            </label>
          ))}
          <label title={i18n._('Custom color')} className="grid size-8 cursor-pointer place-items-center rounded-full border border-dashed border-input text-muted-foreground hover:bg-accent has-focus-visible:ring-2 has-focus-visible:ring-ring">
            <Plus className="size-4" /><span className="sr-only"><Trans id="Custom color" /></span>
            <input type="color" value={color} onChange={(event) => setColor(event.target.value)} className="sr-only" />
          </label>
        </div>
      </fieldset>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}><Trans id="Cancel" /></Button><Button disabled={busy || !name.trim()}><Trans id={folder ? 'Save' : 'Create folder'} /></Button></div>
    </form>
  )
}
