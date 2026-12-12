import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { BuildScoreRing } from '@/components/domain/BuildScoreRing';
import { CompatibilityBanner } from '@/components/domain/CompatibilityBanner';
import { CategoryIcon } from '@/components/domain/CategoryIcon';
import { PriceTag } from '@/components/shared/PriceTag';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { calculateBuildTotals } from '@/lib/buildTotals';
import { formatWatts } from '@/lib/utils';
import { useComponents } from '@/hooks/useComponents';
import { getBuildById } from '@/services/buildsService';
import { diagnoseBuild } from '@/services/geminiService';

const VERDICT_VARIANT = {
    excellent: 'success',
    good: 'primary',
    needs_work: 'warning',
    rebuild: 'danger',
};

export default function BuildDoctor() {
    const { t } = useTranslation();
    const { id } = useParams();
    const navigate = useNavigate();
    const { data: catalogue = [] } = useComponents();
    const [overrides, setOverrides] = useState({});

    const buildQuery = useQuery({
        queryKey: ['build-doctor', id],
        queryFn: () => getBuildById(id),
        enabled: Boolean(id),
        staleTime: 60_000,
        retry: 1,
    });

    const savedData = buildQuery.data ?? null;
    const build = savedData?.build ?? null;
    const missingItems = savedData?.missingItems ?? 0;
    const baseItems = useMemo(() => {
        const next = {};
        for (const item of savedData?.items ?? []) {
            if (item.component)
                next[item.component.category] = item.component;
        }
        return next;
    }, [savedData]);
    const items = useMemo(() => ({ ...baseItems, ...overrides }), [baseItems, overrides]);
    const totals = useMemo(() => calculateBuildTotals(items), [items]);
    const priceComplete = Boolean(build) && missingItems === 0 && totals.priceComplete;

    const diagnosisQuery = useQuery({
        queryKey: ['build-diagnosis', id, Object.values(items).map((item) => item.id).join(','), catalogue.length],
        queryFn: () => diagnoseBuild({
            items,
            useCase: build?.use_case ?? build?.useCase ?? 'gaming',
            budget: build?.budget ?? 0,
            catalogue,
            withNarrative: true,
        }),
        enabled: Boolean(build) && priceComplete,
        staleTime: 0,
        retry: 0,
    });

    const diagnosis = diagnosisQuery.data && !Array.isArray(diagnosisQuery.data) ? diagnosisQuery.data : null;
    const diagnosing = diagnosisQuery.isFetching || diagnosisQuery.isLoading;

    function applyUpgrade(upgrade) {
        const component = catalogue.find((item) => item.id === upgrade.componentId);
        if (!component)
            return;
        setOverrides((current) => ({ ...current, [upgrade.category]: component }));
        toast.success(t('doctor.applied', { name: component.name }), { description: t('doctor.appliedHint') });
    }

    if (buildQuery.isLoading) {
        return (
            <div className="container py-16">
                <p className="text-center text-sm text-muted-foreground">{t('common.loading')}</p>
            </div>
        );
    }

    if (!build) {
        return (
            <div className="container py-16">
                <EmptyState
                    icon={Wrench}
                    title={t('doctor.notFound')}
                    description={buildQuery.isError ? t('doctor.loadFailed') : t('doctor.notFound')}
                    actionLabel={t('doctor.backToDashboard')}
                    onAction={() => navigate('/dashboard')}
                />
            </div>
        );
    }

    return (
        <div className="container py-8 lg:py-10">
            <PageHeader
                eyebrow={t('doctor.eyebrow')}
                title={build.name || t('builder.untitled')}
                description={t('doctor.description')}
                breadcrumbs={[
                    { label: t('nav.workspace'), to: '/' },
                    { label: t('dashboard.myBuilds'), to: '/dashboard' },
                    { label: t('doctor.title') },
                ]}
                actions={(
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => diagnosisQuery.refetch()}
                        disabled={!priceComplete || diagnosing}
                    >
                        <RefreshCw className={diagnosing ? 'animate-spin' : undefined} />
                        {diagnosing ? t('doctor.reviewing') : t('doctor.rediagnose')}
                    </Button>
                )}
            />

            {missingItems > 0 ? (
                <p className="mt-5 rounded-lg border border-warning/25 bg-warning/5 px-4 py-3 text-xs leading-relaxed text-warning">
                    {t('doctor.missingParts', { count: missingItems })}
                </p>
            ) : null}

            {!priceComplete ? (
                <p className="mt-5 rounded-lg border border-warning/25 bg-warning/5 px-4 py-3 text-xs leading-relaxed text-warning">
                    {t('doctor.priceIncomplete')}
                </p>
            ) : null}

            {diagnosing && !diagnosis ? (
                <p className="mt-6 text-sm text-muted-foreground">{t('doctor.analysing')}</p>
            ) : null}

            {diagnosis ? (
                <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
                    <div className="space-y-4">
                        <CompatibilityBanner report={diagnosis.compatibility} />

                        {diagnosis.narrative ? (
                            <Card className="p-5">
                                <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                                    {diagnosis.narrative}
                                </p>
                            </Card>
                        ) : null}

                        <div className="grid gap-4 md:grid-cols-2">
                            <Card className="p-5">
                                <h2 className="text-sm font-semibold">{t('doctor.strengths')}</h2>
                                {diagnosis.strengths.length > 0 ? (
                                    <ul className="mt-3 space-y-1.5">
                                        {diagnosis.strengths.map((strength) => (
                                            <li key={strength} className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
                                                <span className="mt-1.5 size-1 shrink-0 rounded-full bg-success" />
                                                {strength}
                                            </li>
                                        ))}
                                    </ul>
                                ) : <p className="mt-2 text-xs text-muted-foreground">{t('doctor.awaiting')}</p>}
                            </Card>
                            <Card className="p-5">
                                <h2 className="text-sm font-semibold">{t('doctor.weaknesses')}</h2>
                                {diagnosis.weaknesses.length > 0 ? (
                                    <ul className="mt-3 space-y-1.5">
                                        {diagnosis.weaknesses.map((weakness) => (
                                            <li key={weakness} className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
                                                <span className="mt-1.5 size-1 shrink-0 rounded-full bg-warning" />
                                                {weakness}
                                            </li>
                                        ))}
                                    </ul>
                                ) : <p className="mt-2 text-xs text-muted-foreground">{t('doctor.awaiting')}</p>}
                            </Card>
                        </div>

                        <Card className="p-5">
                            <h2 className="text-sm font-semibold">{t('doctor.upgrades')}</h2>
                            <p className="mt-1 text-xs text-muted-foreground">{t('doctor.upgradesHint')}</p>
                            {diagnosis.upgrades.length === 0 ? (
                                <p className="mt-3 text-xs text-muted-foreground">{t('doctor.noUpgrades')}</p>
                            ) : (
                                <ul className="mt-3 space-y-2">
                                    {diagnosis.upgrades.map((upgrade) => (
                                        <li key={`${upgrade.category}-${upgrade.componentId}`} className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-background/40 px-3 py-2">
                                            <CategoryIcon category={upgrade.category} size="sm" />
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-xs font-medium">{upgrade.name}</p>
                                                <p className="text-[10.5px] text-muted-foreground">
                                                    +{Math.round(upgrade.gain)} · {t(`builder.categories.${upgrade.category}`)}
                                                </p>
                                            </div>
                                            <PriceTag value={upgrade.price} size="sm" animate={false} />
                                            <Button size="sm" variant="outline" onClick={() => applyUpgrade(upgrade)}>
                                                {t('doctor.apply')}
                                            </Button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Card>
                    </div>

                    <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
                        <Card className="p-5">
                            <div className="flex items-center justify-between gap-3">
                                <div>
                                    <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{t('doctor.buildScore')}</p>
                                    <Badge variant={VERDICT_VARIANT[diagnosis.verdict] ?? 'default'} className="mt-2">
                                        {t(`doctor.verdicts.${diagnosis.verdict}`)}
                                    </Badge>
                                </div>
                                <BuildScoreRing score={diagnosis.total} size={82} strokeWidth={6} label={t('doctor.buildScore')} />
                            </div>
                            <dl className="mt-5 space-y-2 border-t border-border pt-4 text-xs">
                                <div className="flex items-center justify-between">
                                    <dt className="text-muted-foreground">{t('doctor.total')}</dt>
                                    <dd><PriceTag value={diagnosis.totalPrice} size="sm" animate={false} /></dd>
                                </div>
                                <div className="flex items-center justify-between">
                                    <dt className="text-muted-foreground">{t('doctor.parts')}</dt>
                                    <dd className="font-mono">{Object.keys(items).length}</dd>
                                </div>
                                <div className="flex items-center justify-between">
                                    <dt className="text-muted-foreground">{t('buildDetail.draw')}</dt>
                                    <dd className="font-mono">{formatWatts(diagnosis.totalWatts)}</dd>
                                </div>
                            </dl>
                        </Card>
                        <p className="rounded-xl border border-dashed border-border-strong p-4 text-[10.5px] leading-relaxed text-muted-foreground">
                            {t('doctor.disclaimer')}
                        </p>
                        <Button asChild variant="ghost" size="sm" className="w-full">
                            <Link to="/dashboard">{t('doctor.backToDashboard')}</Link>
                        </Button>
                    </aside>
                </div>
            ) : null}
        </div>
    );
}
