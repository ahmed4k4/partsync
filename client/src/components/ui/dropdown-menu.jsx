// TEAM P03 | STEP P03-032 | Review this file, then remove this marker only.
import * as React from 'react';
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import { cn } from '@/lib/utils';
const DropdownMenu = DropdownMenuPrimitive.Root;
const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;
const DropdownMenuSeparator = React.forwardRef(({ className, ...props }, ref) => (<DropdownMenuPrimitive.Separator ref={ref} className={cn('-mx-1 my-1 h-px bg-border', className)} {...props}/>));
DropdownMenuSeparator.displayName = 'DropdownMenuSeparator';
const DropdownMenuContent = React.forwardRef(({ className, sideOffset = 8, ...props }, ref) => (<DropdownMenuPrimitive.Portal>
    <DropdownMenuPrimitive.Content ref={ref} sideOffset={sideOffset} className={cn('glass-strong z-50 min-w-48 overflow-hidden rounded-xl p-1 shadow-xl', 'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95', 'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95', className)} {...props}/>
  </DropdownMenuPrimitive.Portal>));
DropdownMenuContent.displayName = 'DropdownMenuContent';
const DropdownMenuItem = React.forwardRef(({ className, ...props }, ref) => (<DropdownMenuPrimitive.Item ref={ref} className={cn('relative flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none', 'text-muted-foreground transition-colors focus:bg-surface-elevated focus:text-foreground', 'data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:size-4', className)} {...props}/>));
DropdownMenuItem.displayName = 'DropdownMenuItem';
const DropdownMenuLabel = React.forwardRef(({ className, ...props }, ref) => (<DropdownMenuPrimitive.Label ref={ref} className={cn('px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/70', className)} {...props}/>));
DropdownMenuLabel.displayName = 'DropdownMenuLabel';
export { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, };
