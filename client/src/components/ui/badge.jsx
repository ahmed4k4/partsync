// TEAM P03 | STEP P03-029 | Review this file, then remove this marker only.
// import * as React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';
const badgeVariants = cva('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide transition-colors', {
    variants: {
        variant: {
            default: 'border-border-strong bg-surface-elevated text-muted-foreground',
            primary: 'border-primary/30 bg-primary/10 text-primary-glow',
            accent: 'border-accent/30 bg-accent/10 text-accent',
            secondary: 'border-secondary/30 bg-secondary/10 text-secondary',
            success: 'border-success/25 bg-success/10 text-success',
            warning: 'border-warning/25 bg-warning/10 text-warning',
            danger: 'border-danger/25 bg-danger/10 text-danger',
            outline: 'border-border-strong bg-transparent text-foreground',
        },
    },
    defaultVariants: { variant: 'default' },
});
function Badge({ className, variant, ...props }) {
    return <div className={cn(badgeVariants({ variant }), className)} {...props}/>;
}
export { Badge, badgeVariants };
