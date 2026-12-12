// TEAM P04 | STEP P04-013 | Review this file, then remove this marker only.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { EASE_OUT } from '@/lib/motion';
export function MobileFilterSheet({ open, onClose, children }) {
    const { t } = useTranslation();
    const reduce = useReducedMotion();
    // Scroll lock + Escape. One effect, cleaned up together.
    useEffect(() => {
        if (!open)
            return;
        const onKeyDown = (event) => {
            if (event.key === 'Escape')
                onClose();
        };
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        window.addEventListener('keydown', onKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [open, onClose]);
    return (<AnimatePresence>
      {open && (<>
          <motion.div key="filter-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.2 }} onClick={onClose} aria-hidden className="fixed inset-0 z-50 bg-background/70 backdrop-blur-sm md:hidden"/>

          <motion.div key="filter-sheet" role="dialog" aria-modal="true" aria-label={t('search.filtersTitle')} initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={reduce ? { duration: 0 } : { duration: 0.28, ease: EASE_OUT }} drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.4 }} onDragEnd={(_, info) => {
                // Released a real distance downward, or flung: dismiss.
                if (info.offset.y > 120 || info.velocity.y > 600)
                    onClose();
            }} style={{ pointerEvents: open ? 'auto' : 'none' }} className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-hidden rounded-t-2xl border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
            {/* Grab handle: signals draggability and gives the drag a target. */}
            <div className="flex cursor-grab justify-center py-2.5 active:cursor-grabbing">
              <span className="h-1 w-10 rounded-full bg-border-strong" aria-hidden/>
            </div>

            <div className="flex items-center justify-between px-4 pb-2">
              <h2 className="text-sm font-semibold">{t('search.filtersTitle')}</h2>
              <button type="button" onClick={onClose} aria-label={t('common.close')} className="grid size-11 place-items-center rounded-lg text-muted-foreground hover:bg-surface-elevated hover:text-foreground">
                <X className="size-4"/>
              </button>
            </div>

            <div className="max-h-[70dvh] overflow-y-auto px-4 pb-6">{children}</div>
          </motion.div>
        </>)}
    </AnimatePresence>);
}
export default MobileFilterSheet;
