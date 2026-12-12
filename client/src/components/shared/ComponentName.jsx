// TEAM P03 | STEP P03-020 | Review this file, then remove this marker only.
import { useTranslation } from 'react-i18next';
import { localisedName } from '@/lib/i18nContent';
/**
 * Renders a component's display name in the active UI language.
 *
 * Centralising this keeps the fallback rule (Arabic when available, otherwise the
 * English catalogue name) out of every card, table row and toast.
 */
export function ComponentName({ component, className }) {
    const { i18n } = useTranslation();
    return <span className={className}>{localisedName(component, i18n.language)}</span>;
}
export default ComponentName;
