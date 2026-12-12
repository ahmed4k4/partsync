// TEAM P03 | STEP P03-034 | Review this file, then remove this marker only.
import * as React from 'react';
import * as LabelPrimitive from '@radix-ui/react-label';
import { cn } from '@/lib/utils';
const Label = React.forwardRef(({ className, ...props }, ref) => (<LabelPrimitive.Root ref={ref} className={cn('text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground', 'peer-disabled:cursor-not-allowed peer-disabled:opacity-70', className)} {...props}/>));
Label.displayName = 'Label';
export { Label };
