// TEAM P04 | STEP P04-005 | Review this file, then remove this marker only.
import { CATEGORY_MAP } from '@/lib/constants';
import { cn } from '@/lib/utils';
const tones = {
    primary: 'border-primary/25 bg-primary/10 text-primary-glow',
    accent: 'border-secondary/25 bg-secondary/10 text-secondary',
    secondary: 'border-secondary/25 bg-secondary/10 text-secondary',
    success: 'border-success/25 bg-success/10 text-success',
    warning: 'border-warning/25 bg-warning/10 text-warning',
    danger: 'border-danger/25 bg-danger/10 text-danger',
};
const sizes = {
    sm: 'size-8 rounded-md [&_svg]:size-4',
    md: 'size-10 rounded-lg [&_svg]:size-5',
    lg: 'size-12 rounded-xl [&_svg]:size-6',
};
export function CategoryIcon({ category, size = 'md', className }) {
    const meta = CATEGORY_MAP[category];
    const Icon = meta.icon;
    return (<span aria-hidden className={cn('grid shrink-0 place-items-center border', sizes[size], tones[meta.tone], className)}>
      <Icon />
    </span>);
}
