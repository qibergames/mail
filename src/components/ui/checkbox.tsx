import { Check, Minus } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export function Checkbox({ indeterminate = false, className, ...props }: Omit<ComponentProps<'input'>, 'type' | 'ref'> & { indeterminate?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  // Only settable from script, and the browser clears it on every click.
  useEffect(() => { if (ref.current) ref.current.indeterminate = indeterminate })
  return (
    <span className={cn('relative inline-grid size-[1.125rem] shrink-0 place-items-center', className)}>
      <input
        ref={ref}
        type="checkbox"
        className="peer size-full cursor-pointer appearance-none rounded-[0.1875rem] border-2 border-muted-foreground/70 bg-transparent transition-colors outline-none checked:border-primary checked:bg-primary indeterminate:border-primary indeterminate:bg-primary hover:border-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background checked:hover:border-primary disabled:cursor-default disabled:opacity-50"
        {...props}
      />
      <Check className="pointer-events-none absolute size-3.5 text-primary-foreground opacity-0 peer-checked:opacity-100 peer-indeterminate:opacity-0" strokeWidth={3.5} />
      <Minus className="pointer-events-none absolute size-3.5 text-primary-foreground opacity-0 peer-indeterminate:opacity-100" strokeWidth={3.5} />
    </span>
  )
}

/** An on/off setting that takes effect right away. */
export function Switch({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return (
    <span className={cn('relative inline-flex h-6 w-10 shrink-0', className)}>
      <input type="checkbox" role="switch" className="peer size-full cursor-pointer appearance-none rounded-full border-2 border-muted-foreground/70 bg-field transition-colors outline-none checked:border-primary checked:bg-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50" {...props} />
      <span className="pointer-events-none absolute top-1/2 left-1.5 size-3 -translate-y-1/2 rounded-full bg-muted-foreground transition-[translate,scale,background-color] peer-checked:translate-x-4 peer-checked:scale-125 peer-checked:bg-primary-foreground" />
    </span>
  )
}
