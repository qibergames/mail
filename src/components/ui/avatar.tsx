import { avatarHue } from '@/lib/avatar'
import { cn } from '@/lib/utils'

/** The sender's initial on a colour of their own. Decorative: the name always stands next to it. */
export function Avatar({ name, address, className }: { name: string; address: string; className?: string }) {
  const initial = name.replace(/^[^\p{L}\p{N}]+/u, '').charAt(0) || address.charAt(0) || '?'
  return (
    <span aria-hidden="true" className={cn('grid size-10 shrink-0 place-items-center rounded-full text-base font-medium text-white select-none', className)} style={{ backgroundColor: `oklch(0.54 0.125 ${avatarHue(address)})` }}>
      {initial.toUpperCase()}
    </span>
  )
}
