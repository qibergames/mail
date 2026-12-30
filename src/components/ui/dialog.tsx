import { Trans, useLingui } from '@lingui/react'
import { X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { IconButton } from './button'
import { cn } from '@/lib/utils'

/** A native modal dialog, so focus stays inside and Escape closes it. Its content is mounted only while it is open. */
export function Dialog({ open, onClose, title, description, className, dismissible = false, children }: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  className?: string
  /** Close on a click outside too. Leave it off for forms, where a stray click would lose what was typed. */
  dismissible?: boolean
  children: React.ReactNode
}) {
  const { i18n } = useLingui()
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal()
    if (!open && ref.current?.open) ref.current.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onClick={(event) => { if (dismissible && event.target === ref.current) onClose() }}
      className={cn('m-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100%-2rem))] overflow-hidden rounded-2xl bg-popover p-0 text-popover-foreground shadow-window backdrop:bg-black/45 open:flex open:animate-in open:flex-col open:duration-150 open:fade-in-0 open:zoom-in-95', className)}
    >
      {open && <>
        <div className="flex shrink-0 items-start gap-3 px-6 pt-5 pb-3">
          <div className="min-w-0 flex-1">
            <h2 id={id} className="text-lg font-medium text-balance">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-pretty text-muted-foreground"><Trans id={description} /></p>}
          </div>
          <IconButton label={i18n._('Close')} onClick={onClose} className="-mt-1 -mr-3"><X /></IconButton>
        </div>
        <div className="grid min-h-0 gap-4 overflow-y-auto px-6 pt-1 pb-6">{children}</div>
      </>}
    </dialog>
  )
}
