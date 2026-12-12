import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Star, Users, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { BuildScoreRing } from '@/components/domain/BuildScoreRing';
import { EmptyState } from '@/components/shared/EmptyState';
import { PriceTag } from '@/components/shared/PriceTag';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { buildPrebuilts, isBuildable } from '@/lib/prebuiltFromCatalogue';
import { cn } from '@/lib/utils';
import { useComponents } from '@/hooks/useComponents';
import { useCompatibilityRules } from '@/hooks/useCatalogue';
import { useAuth } from '@/hooks/useAuth';
import { listCommunityBuilds, rateBuild } from '@/services/buildsService';

export default function Community() {
    const { t, i18n } = useTranslation();
    const { user } = useAuth();
    const { data: catalogue = [] } = useComponents();
    const { data: rules = [] } = useCompatibilityRules();
    const [ratings, setRatings] = useState({});

    const buildsQuery = useQuery({
        queryKey: ['community-builds'],
        queryFn: () => listCommunityBuilds(),
        staleTime: 60_000,
        retry: 1,
    });

    /**
     * Only builds whose parts can be identified and priced appear here.
     *
     * The feed used to list seeded demo rows that carried a card price but no
     * component identity at all: the card said EGP 173,100 and the build page
     * said "Price unavailable" on all eight parts. A card that quotes a total the
     * build cannot back up is worse than no card.
     */
    const publicBuilds = (buildsQuery.data ?? []).filter((build) => build.priceComplete !== false);
    const samples = useMemo(
        () => (publicBuilds.length === 0
            ? buildPrebuilts(catalogue, rules, i18n.language).filter((build) => isBuildable(build, catalogue))
            : []),
        [publicBuilds.length, catalogue, rules, i18n.language],
    );
    const cards = publicBuilds.length > 0 ? publicBuilds : samples;

    async function rate(buildId, value) {
        if (!user) {
            toast.error(t('community.signInToRate'));
            return;
        }
        try {
            await rateBuild(buildId, value, user.id);
            setRatings((current) => ({ ...current, [buildId]: value }));
            toast.success(t('community.ratingSaved'));
        }
        catch {
            toast.error(t('community.rateFailed'));
        }
    }

    return (
        <div className="container py-8 lg:py-10">
            <PageHeader
                title={t('community.title')}
                description={t('community.description')}
                actions={(
                    <Button asChild size="sm">
                        <Link to="/dashboard">{t('community.publish')}</Link>
                    </Button>
                )}
            />

            {buildsQuery.isError ? (
                <p className="mt-5 rounded-lg border border-danger/25 bg-danger/5 px-4 py-3 text-xs text-danger">
                    {t('community.loadFailed')}
                </p>
            ) : null}

            {publicBuilds.length === 0 && samples.length > 0 ? (
                <p className="mt-5 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                    {t('community.prebuiltNote')}
                </p>
            ) : null}

            {cards.length === 0 ? (
                <div className="mt-8">
                    <EmptyState
                        icon={Users}
                        title={t('community.empty')}
                        description={t('community.emptyHint')}
                    />
                </div>
            ) : (
                <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {cards.map((build) => {
                        const isPublic = Boolean(build.id);
                        const name = build.name || t('builder.untitled');
                        const price = Number(build.total_price ?? build.totalPrice) || 0;
                        const score = build.build_score ?? build.buildScore ?? null;
                        const useCase = build.use_case ?? build.useCase ?? 'gaming';
                        const slug = build.slug;
                        const rating = ratings[build.id] ?? 0;
                        return (
                            <Card key={build.id ?? build.slug} className="flex flex-col gap-4 p-5">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <h3 className="truncate text-sm font-semibold">{name}</h3>
                                        <p className="mt-1 text-[11px] text-muted-foreground">
                                            {t('community.by')} {build.author_name || build.username || t('community.anonymous')}
                                        </p>
                                        <Badge variant="primary" className="mt-2">{t(`builder.useCases.${useCase}`)}</Badge>
                                    </div>
                                    <BuildScoreRing score={score} size={56} strokeWidth={5} label={t('doctor.buildScore')} className="shrink-0" />
                                </div>

                                <div className="flex items-center justify-between border-t border-border pt-3">
                                    {build.priceComplete === false || price <= 0 ? (
                                        <span className="text-xs text-muted-foreground">{t('search.priceUnavailable')}</span>
                                    ) : (
                                        <PriceTag value={price} size="sm" animate={false} />
                                    )}
                                    {isPublic ? (
                                        <div className="flex items-center gap-1" aria-label={t('community.rate')}>
                                            {[1, 2, 3, 4, 5].map((value) => (
                                                <button
                                                    key={value}
                                                    type="button"
                                                    onClick={() => void rate(build.id, value)}
                                                    aria-label={t('community.yourRating')}
                                                    className="rounded p-0.5 text-muted-foreground transition hover:text-warning"
                                                >
                                                    <Star className={cn('size-3.5', value <= rating && 'fill-warning text-warning')} />
                                                </button>
                                            ))}
                                        </div>
                                    ) : null}
                                </div>

                                <div className="mt-auto flex flex-wrap gap-2">
                                    {slug ? (
                                        <Button asChild size="sm" variant="outline">
                                            <Link to={`/b/${slug}`}>{t('community.open')}</Link>
                                        </Button>
                                    ) : null}
                                    {isPublic ? (
                                        <Button asChild size="sm">
                                            <Link to={`/dashboard/builds/${build.id}/doctor`}>
                                                <Wrench /> {t('dashboard.doctor')}
                                            </Link>
                                        </Button>
                                    ) : null}
                                </div>
                            </Card>
                        );
                    })}
                </div>
            )}

            <section className="mt-8 grid gap-4 lg:grid-cols-2">
                <Card className="p-5">
                    <h2 className="text-sm font-semibold">{t('community.guidelines')}</h2>
                    <ul className="mt-3 space-y-1.5">
                        {[t('community.guide1'), t('community.guide2'), t('community.guide3')].map((line) => (
                            <li key={line} className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
                                <span className="mt-1.5 size-1 shrink-0 rounded-full bg-primary" />
                                {line}
                            </li>
                        ))}
                    </ul>
                </Card>
                <Card className="p-5">
                    <h2 className="text-sm font-semibold">{t('community.trending')}</h2>
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{t('community.trendingNote')}</p>
                </Card>
            </section>
        </div>
    );
}
