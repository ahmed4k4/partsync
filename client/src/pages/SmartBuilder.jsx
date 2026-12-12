import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, RefreshCw, Save, Sparkles, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { SmartBuildWizard } from '@/components/domain/SmartBuildWizard';
import { AIStatusPanel } from '@/components/domain/AIStatusPanel';
import { AIThinkingPanel } from '@/components/shared/AIThinkingPanel';
import { BuildScoreRing } from '@/components/domain/BuildScoreRing';
import { CategoryIcon } from '@/components/domain/CategoryIcon';
import { ComponentName } from '@/components/shared/ComponentName';
import { PriceTag } from '@/components/shared/PriceTag';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { BUILD_ORDER } from '@/lib/navigation';
import { calculateBuildTotals } from '@/lib/buildTotals';
import { calculateBuildScore } from '@/lib/scoring/buildScore';
import { evaluateCompatibility } from '@/lib/compatibility/engine';
import { estimatePerformanceFromParts } from '@/lib/performance/estimator';
import { parseBuildConstraints, unmetConstraints } from '@/lib/buildConstraints';
import { formatWatts } from '@/lib/utils';
import { useComponents } from '@/hooks/useComponents';
import { useCompatibilityRules } from '@/hooks/useCatalogue';
import { useBuildStore } from '@/store/useBuildStore';
import { useAuth } from '@/hooks/useAuth';
import { generateBuild } from '@/services/geminiService';
import { saveBuild } from '@/services/buildsService';

export default function SmartBuilder() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { data: catalogue = [] } = useComponents();
    const { data: rules = [] } = useCompatibilityRules();
    const hydrate = useBuildStore((state) => state.hydrateFromSelection);
    const { user } = useAuth();

    const [result, setResult] = useState(null);
    const [request, setRequest] = useState(null);
    const [busy, setBusy] = useState(false);
    const [saving, setSaving] = useState(false);
    const [narration, setNarration] = useState('');
    const [error, setError] = useState('');
    /**
     * Seconds spent so far, while the agent works.
     *
     * A spinner with no number reads as a hang — measured on the live site,
     * where a saturated model route left "Designing your build…" on screen for
     * minutes with nothing else changing. The number says it is alive, and the
     * hint says what happens if it does not answer.
     */
    const [elapsed, setElapsed] = useState(0);
    useEffect(() => {
        if (!busy) {
            setElapsed(0);
            return undefined;
        }
        const startedAt = Date.now();
        const timer = setInterval(() => setElapsed(Math.round((Date.now() - startedAt) / 1000)), 1000);
        return () => clearInterval(timer);
    }, [busy]);

    const selection = useMemo(() => {
        if (!result)
            return {};
        if (result.selection && Object.keys(result.selection).length > 0)
            return result.selection;
        const byId = new Map((catalogue ?? []).map((component) => [component.id, component]));
        const mapped = {};
        for (const item of result.items ?? []) {
            const component = byId.get(item.componentId);
            if (component)
                mapped[item.category] = component;
        }
        return mapped;
    }, [result, catalogue]);

    const components = useMemo(
        () => BUILD_ORDER.map((category) => selection[category]).filter(Boolean),
        [selection],
    );
    const quantities = useMemo(() => {
        const next = {};
        for (const item of result?.items ?? [])
            next[item.category] = item.quantity ?? 1;
        return next;
    }, [result]);
    const totals = useMemo(() => calculateBuildTotals(components, quantities), [components, quantities]);
    const compatibility = useMemo(() => evaluateCompatibility(selection, rules), [selection, rules]);
    const score = useMemo(() => calculateBuildScore({
        items: selection,
        compatibility,
        totalPrice: totals.totalPrice,
        totalWatts: totals.totalWatts,
        useCase: request?.useCase,
        budget: request?.budget,
    }), [selection, compatibility, totals.totalPrice, totals.totalWatts, request]);
    const fps = useMemo(
        () => estimatePerformanceFromParts(selection, { resolution: request?.resolution }),
        [selection, request],
    );

    /**
     * Anything the notes asked for that the build could not deliver.
     *
     * Shown on the result instead of being silently dropped: a build that
     * quietly breaks the one requirement the user wrote down is worse than one
     * that says which part had to differ.
     */
    const constraintNotes = useMemo(
        () => (result ? unmetConstraints(parseBuildConstraints(request?.notes, catalogue), selection, catalogue) : []),
        [result, request, catalogue, selection],
    );
    const priceIncomplete = Boolean(result) && (totals.itemCount !== components.length || !totals.priceComplete);
    const hasErrors = compatibility.errors.length > 0;

    async function handleGenerate(brief) {
        setBusy(true);
        setError('');
        setNarration('');
        setResult(null);
        setRequest(brief);
        try {
            const next = await generateBuild({
                budget: brief.budget,
                useCase: brief.useCase,
                resolution: brief.resolution,
                preferences: brief.preferences,
                notes: brief.notes,
            }, {
                catalogue,
                rules,
                onNarration: (text) => setNarration((current) => current + text),
            });
            if (!next || !Array.isArray(next.items) || next.items.length === 0)
                throw new Error(t('smartBuilder.errors.empty'));
            setResult(next);
        }
        catch (failure) {
            setError(failure?.message || t('smartBuilder.errors.generic'));
        }
        finally {
            setBusy(false);
        }
    }

    async function handleSave() {
        if (priceIncomplete) {
            toast.error(t('smartBuilder.errors.invalidPrice'));
            return;
        }
        if (!user) {
            toast.error(t('errors.signInToSave'));
            navigate('/auth?returnTo=%2Fbuilder%2Fai');
            return;
        }
        setSaving(true);
        try {
            await saveBuild({
                // The generated build is often unnamed; give it the localised
                // default instead of letting the insert write a null name.
                name: (result?.name ?? '').trim() || t('builder.untitled'),
                items: selection,
                quantities,
                useCase: request?.useCase ?? 'gaming',
                budget: request?.budget ?? 0,
                user,
            });
            toast.success(t('smartBuilder.saved'));
        }
        catch (failure) {
            // Never swallow the reason: a bare "could not save" leaves the user with
            // nothing to act on (a null build name and a missing column both looked
            // like a dead button). The provider message is shown underneath.
            toast.error(t('smartBuilder.saveFailed'), {
                description: failure?.message ? String(failure.message).slice(0, 200) : undefined,
            });
        }
        finally {
            setSaving(false);
        }
    }

    function handleOpen() {
        hydrate(selection, result?.name ?? '', quantities);
        toast.success(t('smartBuilder.loaded'), { description: t('smartBuilder.loadedHint') });
        navigate('/builder');
    }

    return (
        <div className="container py-8 lg:py-10">
            <PageHeader
                eyebrow={t('smartBuilder.breadcrumb')}
                title={t('smartBuilder.title')}
                description={t('smartBuilder.description')}
                actions={(
                    <Button variant="outline" size="sm" onClick={() => navigate('/builder')}>
                        {t('smartBuilder.manual')} <ArrowRight className="rtl:rotate-180" />
                    </Button>
                )}
            />

            <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
                <div className="space-y-6">
                    <SmartBuildWizard onSubmit={handleGenerate} busy={busy} />

                    {busy || narration || error ? (
                        <AIThinkingPanel
                            narration={narration}
                            steps={busy ? [{ name: 'generate', summary: t('smartBuilder.working', { seconds: elapsed }), done: false }] : []}
                            phase={error ? 'error' : busy ? 'thinking' : 'complete'}
                            error={error}
                        />
                    ) : null}

                    {busy ? (
                        <p className="-mt-3 text-xs text-muted-foreground">{t('smartBuilder.workingHint')}</p>
                    ) : null}

                    {result ? (
                        <Card className="p-5">
                            <div className="flex flex-wrap items-start justify-between gap-4">
                                <div className="min-w-0">
                                    <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                                        {t('smartBuilder.resultTitle')}
                                    </p>
                                    <h2 className="mt-1 truncate text-lg font-semibold">
                                        {result.name || t('builder.untitled')}
                                    </h2>
                                    <div className="mt-2 flex flex-wrap items-center gap-2">
                                        <Badge variant={result.source === 'ai' ? 'primary' : 'default'}>
                                            {result.source === 'ai' ? t('smartBuilder.sourceAi') : t('smartBuilder.sourceFallback')}
                                        </Badge>
                                        <Badge variant={hasErrors ? 'danger' : 'success'}>
                                            {hasErrors
                                                ? t('builder.banner.errors', { count: compatibility.errors.length })
                                                : t('smartBuilder.compatible')}
                                        </Badge>
                                    </div>
                                </div>
                                <BuildScoreRing score={priceIncomplete ? null : score.total} size={76} strokeWidth={5} label={t('builder.buildScore.label')} />
                            </div>

                            {constraintNotes.length > 0 ? (
                                <div className="mt-4 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2">
                                    <p className="text-[10px] uppercase tracking-[0.16em] text-warning">{t('smartBuilder.constraintNotes')}</p>
                                    {constraintNotes.map((note) => (
                                        <p key={`${note.code}-${JSON.stringify(note.params)}`} className="mt-1 text-xs text-muted-foreground">
                                            {t(`smartBuilder.notes.${note.code}`, note.params)}
                                        </p>
                                    ))}
                                </div>
                            ) : null}

                            <div className="mt-5 space-y-2">
                                {components.map((component) => (
                                    <div key={component.id} className="flex items-center gap-3 rounded-lg border border-border bg-background/40 px-3 py-2">
                                        <CategoryIcon category={component.category} size="sm" />
                                        <div className="min-w-0 flex-1">
                                            <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                                                {t(`builder.categories.${component.category}`)}
                                            </p>
                                            <p className="truncate text-xs font-medium">
                                                <ComponentName component={component} />
                                            </p>
                                        </div>
                                        <PriceTag value={component.price * (quantities[component.category] ?? 1)} size="sm" animate={false} />
                                    </div>
                                ))}
                            </div>

                            <div className="mt-4 grid grid-cols-3 gap-3 rounded-xl border border-border bg-background/40 p-4">
                                <div>
                                    <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{t('smartBuilder.peakDraw')}</p>
                                    <p className="mt-1 flex items-center gap-1 font-mono text-xs">
                                        <Zap className="size-3 text-warning" /> {formatWatts(totals.totalWatts)}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{t('smartBuilder.estFps')}</p>
                                    <p className="mt-1 font-mono text-xs">{fps || '—'}</p>
                                </div>
                                <div>
                                    <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{t('common.parts', { count: components.length })}</p>
                                    <p className="mt-1 font-mono text-xs">{components.length}</p>
                                </div>
                            </div>

                            {priceIncomplete ? (
                                <p className="mt-3 rounded-lg border border-warning/25 bg-warning/5 px-3 py-2 text-xs leading-relaxed text-warning">
                                    {t('smartBuilder.errors.invalidPrice')}
                                </p>
                            ) : null}

                            <div className="mt-4 flex flex-wrap gap-2">
                                <Button size="sm" onClick={handleSave} disabled={saving || priceIncomplete}>
                                    <Save /> {saving ? t('smartBuilder.saving') : t('smartBuilder.save')}
                                </Button>
                                <Button size="sm" variant="outline" onClick={handleOpen}>
                                    {t('smartBuilder.openInBuilder')}
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => request && handleGenerate(request)} disabled={busy}>
                                    <RefreshCw /> {t('smartBuilder.regenerate')}
                                </Button>
                            </div>
                        </Card>
                    ) : (
                        <EmptyState
                            icon={Sparkles}
                            title={t('smartBuilder.emptyTitle')}
                            description={t('smartBuilder.emptyBody')}
                        />
                    )}
                </div>

                <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
                    <AIStatusPanel />
                    <p className="rounded-xl border border-dashed border-border-strong p-4 text-[11px] leading-relaxed text-muted-foreground">
                        {t('smartBuilder.description')}
                    </p>
                </aside>
            </div>
        </div>
    );
}
