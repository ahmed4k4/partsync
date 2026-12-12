// TEAM P03 | STEP P03-031 | Review this file, then remove this marker only.
import * as React from 'react';
import { cn } from '@/lib/utils';
const Card = React.forwardRef(({ className, interactive, ...props }, ref) => (<div ref={ref} className={cn('rounded-xl border border-border bg-surface shadow-card', interactive &&
        'transition-[transform,border-color,box-shadow] duration-300 ease-nexus hover:-translate-y-1 hover:border-primary/25 hover:shadow-glow-sm', className)} {...props}/>));
Card.displayName = 'Card';
const CardHeader = React.forwardRef(({ className, ...props }, ref) => (<div ref={ref} className={cn('flex flex-col gap-1.5 p-6', className)} {...props}/>));
CardHeader.displayName = 'CardHeader';
const CardTitle = React.forwardRef(({ className, ...props }, ref) => (<h3 ref={ref} className={cn('text-base font-semibold leading-none tracking-tight', className)} {...props}/>));
CardTitle.displayName = 'CardTitle';
const CardDescription = React.forwardRef(({ className, ...props }, ref) => (<p ref={ref} className={cn('text-sm leading-relaxed text-muted-foreground', className)} {...props}/>));
CardDescription.displayName = 'CardDescription';
const CardContent = React.forwardRef(({ className, ...props }, ref) => <div ref={ref} className={cn('p-6 pt-0', className)} {...props}/>);
CardContent.displayName = 'CardContent';
const CardFooter = React.forwardRef(({ className, ...props }, ref) => (<div ref={ref} className={cn('flex items-center p-6 pt-0', className)} {...props}/>));
CardFooter.displayName = 'CardFooter';
export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter };
