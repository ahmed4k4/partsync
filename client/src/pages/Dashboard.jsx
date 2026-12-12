import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Layers, Plus, Sparkles, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { EmptyState } from '@/components/shared/EmptyState';
import { PriceTag } from '@/components/shared/PriceTag';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatCurrency } from '@/lib/utils';
import { useBuildStore, useBuildTotals } from '@/store/useBuildStore';
import { useAuth } from '@/hooks/useAuth';
import { listMyBuilds, publishBuild } from '@/services/buildsService';

export default function Dashboard() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { user, available } = useAuth();
    const budget = useBuildStore((state) => state.budget);
    const buildName = useBuildStore((state) => state.buildName);
    const useCase = useBuildStore((state) => state.useCase);
    const totals = useBuildTotals();
    const [publishingId, setPublishingId] = useState(null);

    async function publish(id) {
        setPublishingId(id);
        try {
            await publishBuild(id, true);
            toast.success(t('dashboard.publishSuccess'));
        }
        catch {
            toast.error(t('dashboard.publishFailed'));
        }
        finally {
            setPublishingId(null);
        }
    }

    const buildsQuery = useQuery({
        queryKey: ['my-builds', user?.id ?? null],
        queryFn: () => listMyBuilds(user?.id),
        enabled: Boolean(user?.id),
        staleTime: 60_000,
        retry: 1,
    });

    const savedBuilds = buildsQuery.data ?? [];
    const hasDraft = totals.selectedCount > 0;
    const scored = savedBuilds.filter((build) => Number.isFinite(Number(build.build_score)));
    const averageScore = scored.length
        ? Math.round(scored.reduce((sum, build) => sum + Number(build.build_score), 0) / scored.length)
        : null;
    const spend = savedBuilds.reduce((sum, build) => sum + (Number(build.total_price) || 0), 0);
    // The stat counts SAVED builds only. It used to add the unsaved draft, so the
    // dashboard read "SAVED BUILDS 1" next to "My builds — 0 saved, no builds yet".
    // The draft has its own "in progress" card below.
    const savedCount = savedBuilds.length;

    return (
        <div className="container py-8 lg:py-10">
            <PageHeader
                title={t('dashboard.title')}
                description={t('dashboard.description')}
                actions={(
                    <Button size="sm" onClick={() => navigate('/builder/ai')}>
                        <Sparkles /> {t('dashboard.newBuild')}
                    </Button>
                )}
            />

            {!user && available ? (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3">
                    <p className="text-xs text-muted-foreground">{t('dashboard.localBanner')}</p>
                    <Button asChild size="sm" variant="outline">
                        <Link to="/auth?returnTo=%2Fdashboard">{t('dashboard.localBannerCta')}</Link>
                    </Button>
                </div>
            ) : null}

            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                    { label: t('dashboard.stats.saved'), value: savedCount },
                    { label: t('dashboard.stats.avgScore'), value: averageScore ?? '—' },
                    { label: t('dashboard.stats.alerts'), value: 0 },
                    { label: t('dashboard.stats.spend'), value: formatCurrency(spend) },
                ].map((stat) => (
                    <Card key={stat.label} className="p-4">
                        <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{stat.label}</p>
                        <p className="mt-1 font-mono text-lg font-semibold tabular-nums">{stat.value}</p>
                    </Card>
                ))}
            </div>

            {hasDraft ? (
                <Card className="mt-6 flex flex-wrap items-center justify-between gap-4 p-5">
                    <div className="min-w-0">
                        <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{t('dashboard.inProgress')}</p>
                        <h2 className="mt-1 truncate text-sm font-semibold">{buildName?.trim() || t('builder.untitled')}</h2>
                        <p className="mt-1 text-xs text-muted-foreground">
                            {t('dashboard.partsSelected', {
                                count: totals.selectedCount,
                                price: totals.priceComplete ? formatCurrency(totals.totalPrice) : t('builder.summary.priceUnavailable'),
                                budget: formatCurrency(budget),
                            })}
                        </p>
                        <Badge variant="primary" className="mt-2">{t(`builder.useCases.${useCase}`)}</Badge>
                    </div>
                    <Button size="sm" onClick={() => navigate('/builder')}>
                        {t('dashboard.resume')} <ArrowRight className="rtl:rotate-180" />
                    </Button>
                </Card>
            ) : null}

            <section className="mt-8">
                <div className="flex items-center justify-between gap-3">
                    <h2 className="text-sm font-semibold">{t('dashboard.myBuilds')}</h2>
                    <span className="text-xs text-muted-foreground">{t('dashboard.saved', { count: savedBuilds.length })}</span>
                </div>

                {buildsQuery.isError ? (
                    <p className="mt-4 rounded-lg border border-danger/25 bg-danger/5 px-4 py-3 text-xs text-danger">
                        {t('dashboard.loadFailed')}
                    </p>
                ) : null}

                {savedBuilds.length === 0 ? (
                    <div className="mt-4">
                        <EmptyState
                            icon={Layers}
                            title={t('dashboard.emptyTitle')}
                            description={t('dashboard.emptyBody')}
                            actionLabel={t('dashboard.openBuilder')}
                            onAction={() => navigate('/builder')}
                        />
                    </div>
                ) : (
                    <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                        {savedBuilds.map((build) => (
                            <Card key={build.id} className="flex flex-col gap-4 p-5">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <h3 className="truncate text-sm font-semibold">{build.name || t('builder.untitled')}</h3>
                                        <p className="mt-1 text-[11px] text-muted-foreground">
                                            {t(`builder.useCases.${build.use_case ?? 'gaming'}`)}
                                        </p>
                                    </div>
                                    <PriceTag value={Number(build.total_price) || 0} size="sm" animate={false} />
                                </div>
                                <div className="mt-auto flex flex-wrap gap-2">
                                    {build.slug ? (
                                        <Button asChild size="sm" variant="outline">
                                            <Link to={`/b/${build.slug}`}>{t('community.viewBuild')}</Link>
                                        </Button>
                                    ) : null}
                                    <Button asChild size="sm">
                                        <Link to={`/dashboard/builds/${build.id}/doctor`}>
                                            <Wrench /> {t('dashboard.doctor')}
                                        </Link>
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        disabled={Boolean(build.is_public) || publishingId === build.id}
                                        onClick={() => void publish(build.id)}
                                    >
                                        {t('dashboard.publish')}
                                    </Button>
                                </div>
                            </Card>
                        ))}
                    </div>
                )}
            </section>

            <section className="mt-8">
                <div className="flex items-center justify-between gap-3">
                    <h2 className="text-sm font-semibold">{t('dashboard.alertsTab')}</h2>
                </div>
                <Card className="mt-3 flex items-center justify-between gap-3 p-5">
                    <p className="text-xs text-muted-foreground">{t('dashboard.noAlerts')}</p>
                    <Button asChild size="sm" variant="ghost">
                        <Link to="/builder/ai"><Plus /> {t('dashboard.newBuild')}</Link>
                    </Button>
                </Card>
            </section>
        </div>
    );
}
