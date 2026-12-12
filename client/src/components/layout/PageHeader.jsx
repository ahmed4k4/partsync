// TEAM P03 | STEP P03-012 | Review this file, then remove this marker only.
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import { fadeUp, makeStagger } from '@/lib/motion';
import { cn } from '@/lib/utils';
const stagger = makeStagger(0.05, 0.02);
/** Animated page heading used by every route. */
export function PageHeader({ title, description, breadcrumbs, actions, eyebrow, className, }) {
    return (<motion.header variants={stagger} initial="hidden" animate="visible" className={cn('flex flex-col gap-4 md:flex-row md:items-end md:justify-between', className)}>
      <div className="min-w-0 space-y-2">
        {breadcrumbs && breadcrumbs.length > 0 && (<motion.nav variants={fadeUp} aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs">
            {breadcrumbs.map((crumb, index) => (<span key={`${crumb.label}-${index}`} className="flex items-center gap-1.5">
                {crumb.to ? (<Link to={crumb.to} 
                /* inline-flex + min-h-11: a bare inline link is only 16px
                   tall, well under the 44px touch minimum. */
                className="inline-flex min-h-11 items-center text-muted-foreground transition-colors hover:text-foreground sm:min-h-0">
                    {crumb.label}
                  </Link>) : (<span className="text-foreground/80">{crumb.label}</span>)}
                {index < breadcrumbs.length - 1 && (<ChevronRight className="size-3 text-muted-foreground/50"/>)}
              </span>))}
          </motion.nav>)}

        {eyebrow && (<motion.p variants={fadeUp} className="technical-kicker">
            {eyebrow}
          </motion.p>)}

        <motion.h1 variants={fadeUp} className="text-2xl font-bold tracking-tight sm:text-3xl">
          {title}
        </motion.h1>

        {description && (<motion.p variants={fadeUp} className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {description}
          </motion.p>)}
      </div>

      {actions && (<motion.div variants={fadeUp} className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </motion.div>)}
    </motion.header>);
}
