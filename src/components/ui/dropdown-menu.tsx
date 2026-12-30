import { Menu } from '@base-ui/react/menu'
import { Check } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export const DropdownMenu = Menu.Root
export const DropdownMenuTrigger = Menu.Trigger
export const DropdownMenuGroup = Menu.Group
export const DropdownMenuRadioGroup = Menu.RadioGroup

export function DropdownMenuContent({ className, side = 'bottom', align = 'start', sideOffset = 6, ...props }: ComponentProps<typeof Menu.Popup> & Pick<ComponentProps<typeof Menu.Positioner>, 'side' | 'align' | 'sideOffset'>) {
  return (
    <Menu.Portal>
      <Menu.Positioner side={side} align={align} sideOffset={sideOffset} className="z-50 outline-none">
        <Menu.Popup
          className={cn('max-h-[var(--available-height)] min-w-56 origin-[var(--transform-origin)] overflow-y-auto rounded-xl bg-popover py-1.5 text-popover-foreground shadow-menu outline-none transition-[transform,opacity] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0', className)}
          {...props}
        />
      </Menu.Positioner>
    </Menu.Portal>
  )
}

const itemClass = 'flex min-h-9 cursor-pointer select-none items-center gap-3 px-4 py-1.5 text-sm outline-none data-[highlighted]:bg-accent data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:size-[1.1rem] [&_svg]:shrink-0 [&_svg]:text-muted-foreground'

export function DropdownMenuItem({ className, ...props }: ComponentProps<typeof Menu.Item>) {
  return <Menu.Item className={cn(itemClass, className)} {...props} />
}

/** The quiet text at the end of an entry: a time, or the key that does the same. */
export function DropdownMenuHint({ children }: { children: ReactNode }) {
  return <span className="ml-auto pl-6 text-xs text-muted-foreground tabular-nums">{children}</span>
}

/** A menu entry that navigates: renders the given link (e.g. a router Link) with the item's behaviour. */
export function DropdownMenuLinkItem({ className, ...props }: ComponentProps<typeof Menu.LinkItem>) {
  return <Menu.LinkItem className={cn(itemClass, className)} {...props} />
}

export function DropdownMenuRadioItem({ className, children, ...props }: ComponentProps<typeof Menu.RadioItem>) {
  return (
    <Menu.RadioItem className={cn(itemClass, 'relative pr-11', className)} {...props}>
      {children}
      <Menu.RadioItemIndicator className="absolute right-4 grid size-4 place-items-center"><Check className="size-4" /></Menu.RadioItemIndicator>
    </Menu.RadioItem>
  )
}

export function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof Menu.GroupLabel>) {
  return <Menu.GroupLabel className={cn('px-4 pt-1.5 pb-1 text-xs font-medium text-muted-foreground', className)} {...props} />
}

export function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof Menu.Separator>) {
  return <Menu.Separator className={cn('my-1.5 h-px bg-border', className)} {...props} />
}
