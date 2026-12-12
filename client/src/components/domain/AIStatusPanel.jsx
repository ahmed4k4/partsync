import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, Loader2, Wifi } from 'lucide-react';
import { testAiConnection } from '@/services/geminiService';
import { MODEL_ROUTES } from '@/services/ai/models';
import { aiErrorCode, isAIError } from '@/lib/aiError';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/**
 * Small, honest connectivity card.
 *
 * It never claims the AI is "ready" until the proxy actually answered a request,
 * and it distinguishes a quota cooldown from a configuration failure.
 */
export function AIStatusPanel({ className }) {
    const { t } = useTranslation();
    const [state, setState] = useState('idle');
    const [latency, setLatency] = useState(null);
    const [diagnostic, setDiagnostic] = useState(null);

    async function runTest() {
        setState('testing');
        const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
        try {
            const result = await testAiConnection();
            const finished = typeof performance !== 'undefined' ? performance.now() : Date.now();
            setLatency(Math.round(finished - started));
            setDiagnostic(null);
            setState(result === 'rate_limited' ? 'rate_limited' : 'ready');
        }
        catch (error) {
            setLatency(null);
            setDiagnostic(isAIError(error) ? aiErrorCode(error) : null);
            setState('error');
        }
    }

    const badge = state === 'ready'
        ? { variant: 'success', label: t('aiStatus.ready') }
        : state === 'rate_limited'
            ? { variant: 'warning', label: t('aiStatus.cooldown', { seconds: 30 }) }
            : state === 'error'
                ? { variant: 'danger', label: t('aiStatus.notConfigured') }
                : { variant: 'default', label: t('aiStatus.test') };

    return (
        <div className={cn('rounded-xl border border-border bg-surface-elevated/40 p-4', className)}>
            <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 text-xs font-medium">
                    <Activity className="size-3.5 text-primary-glow" />
                    {t('aiStatus.title')}
                </p>
                <Badge variant={badge.variant}>{badge.label}</Badge>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                <dt className="text-muted-foreground">{t('aiStatus.transport')}</dt>
                <dd className="truncate text-end font-mono">/api/ai</dd>
                <dt className="text-muted-foreground">{t('aiStatus.model')}</dt>
                <dd className="text-end font-mono break-all">{MODEL_ROUTES.chat[0]}</dd>
                <dt className="text-muted-foreground">{t('aiStatus.latency')}</dt>
                <dd className="text-end font-mono">{latency == null ? '—' : t('aiStatus.latencyMs', { ms: latency })}</dd>
            </dl>
            {diagnostic ? <p className="mt-2 font-mono text-[11px] text-danger" dir="ltr">{diagnostic}</p> : null}
            <Button size="sm" variant="outline" className="mt-3 w-full" onClick={runTest} disabled={state === 'testing'}>
                {state === 'testing' ? <Loader2 className="animate-spin" /> : <Wifi />}
                {state === 'testing' ? t('aiStatus.testing') : t('aiStatus.test')}
            </Button>
        </div>
    );
}
