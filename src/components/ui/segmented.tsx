import type { LucideIcon } from 'lucide-react'
import { useId } from 'react'
import { cn } from '@/lib/utils'

/** A short list of alternatives with all of them in sight. */
export function Segmented<T extends string>({ label, value, options, onChange, className }: {
  label: string
  value: T
  options: Array<{ value: T; label: string; icon?: LucideIcon }>
  onChange: (value: T) => void
  className?: string
}) {
  const name = useId()
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex rounded-full bg-field p-0.5', className)}>
      {options.map(({ value: option, label: text, icon: Icon }) => (
        <label key={option} className="flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground has-checked:bg-background has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-2 has-focus-visible:ring-ring">
          <input type="radio" name={name} value={option} checked={value === option} onChange={() => onChange(option)} className="sr-only" />
          {Icon && <Icon className="size-4" />}{text}
        </label>
      ))}
    </div>
  )
}
