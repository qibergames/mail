import { useLingui } from '@lingui/react'
import { X } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'

type Notice = { id: number; message: string; action?: { label: string; run: () => void } }

const listeners = new Set<() => void>()
let current: Notice | null = null
let count = 0

function publish(notice: Notice | null) {
  current = notice
  for (const listener of listeners) listener()
}

/** Says what just happened, with a way to take it back. A newer notice replaces the one on screen. */
export function showSnackbar(message: string, action?: Notice['action']) {
  publish({ id: ++count, message, action })
}

/** Runs the action of the notice on screen, so a key press can undo as well. */
export function runSnackbarAction() {
  const action = current?.action
  if (!action) return
  publish(null)
  action.run()
}

const DURATION = 7000

export function Snackbar() {
  const { i18n } = useLingui()
  const notice = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener) } }, () => current, () => null)
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (!notice || held) return
    const timer = setTimeout(() => publish(null), DURATION)
    return () => clearTimeout(timer)
  }, [notice, held])
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-20 z-50 flex md:inset-x-auto md:bottom-6 md:left-6">
      {notice && (
        <div
          key={notice.id}
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          className="pointer-events-auto flex min-h-12 w-full items-center gap-1 rounded-lg bg-snackbar py-1 pr-1.5 pl-4 text-sm text-snackbar-foreground shadow-window duration-200 animate-in fade-in-0 slide-in-from-bottom-3 md:w-auto md:max-w-lg md:min-w-72"
        >
          <span className="min-w-0 flex-1 py-1.5 pr-3">{notice.message}</span>
          {notice.action && <button type="button" onClick={runSnackbarAction} className="h-9 rounded-full px-3 font-medium text-snackbar-action outline-none hover:bg-snackbar-action/15 focus-visible:ring-2 focus-visible:ring-snackbar-action">{notice.action.label}</button>}
          <button type="button" onClick={() => publish(null)} aria-label={i18n._('Close')} className="grid size-9 place-items-center rounded-full outline-none hover:bg-snackbar-foreground/15 focus-visible:ring-2 focus-visible:ring-snackbar-action"><X className="size-4" /></button>
        </div>
      )}
    </div>
  )
}
