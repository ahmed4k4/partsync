// TEAM P04 | STEP P04-050 | Review this file, then remove this marker only.
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Check, Copy, Layers, Pencil, Share2, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { BuildScoreRing } from '@/components/domain/BuildScoreRing';
import { CategoryIcon } from '@/components/domain/CategoryIcon';
import { CompatibilityBadge } from '@/components/domain/CompatibilityBadge';
import { PriceTag } from '@/components/shared/PriceTag';
import { ComponentName } from '@/components/shared/ComponentName';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CATEGORY_MAP, USE_CASE_MAP } from '@/lib/constants';
import { BUILD_ORDER } from '@/lib/navigation';
import { buildPrebuilts } from '@/lib/prebuiltFromCatalogue';
import { useComponents } from '@/hooks/useComponents';
import { useCompatibilityRules } from '@/hooks/useCatalogue';
import { useUIStore } from '@/store/useUIStore';
import { formatCurrency, formatSpecValue, formatWatts } from '@/lib/utils';
import { absoluteUrl } from '@/lib/appUrl';
import { makeStagger, staggerItem } from '@/lib/motion';
import { useBuildStore } from '@/store/useBuildStore';
import { getBuildBySlug } from '@/services/buildsService';
import { calculateBuildTotals } from '@/lib/buildTotals';
import { evaluateCompatibility } from '@/lib/compatibility/engine';
import { displayableSpecs } from '@/lib/specDisplay';
import { isValidComponentPrice } from '@/lib/offerRanking';

const stagger = makeStagger(0.05, 0.05);

export default function BuildDetail() {
    const { t } = useTranslation();
    const { slug } = useParams();
    const language = useUIStore((state) => state.language);
    const hydrate = useBuildStore((state) => state.hydrateFromSelection);
    const [copied, setCopied] = useState(false);

    // Public prebuilt builds resolve locally from the bootstrap catalogue. A saved
    // build is loaded from Supabase only when no prebuilt slug matches.
    const { data: catalogue = [], isLoading: catalogueLoading } = useComponents();
    const { data: rules = [] } = useCompatibilityRules();
    const prebuilts = useMemo(() => buildPrebuilts(catalogue, rules, language), [catalogue, rules, language]);
    const prebuilt = prebuilts.find((item) => item.slug === slug) ?? null;
    const savedQuery = useQuery({
        queryKey: ['build-by-slug', slug],
        queryFn: () => getBuildBySlug(slug),
        enabled: Boolean(slug) && !prebuilt,
        staleTime: 60_000,
        retry: 1,
    });
    const savedData = savedQuery.data ?? null;
    const savedBuild = savedData?.build ?? null;
    const build = prebuilt ?? savedBuild;
    const isSavedBuild = !prebuilt && Boolean(savedBuild);

    const components = useMemo(() => {
        if (prebuilt) {
            return prebuilt.componentIds
                .map((id) => catalogue.find((component) => component.id === id))
                .filter(Boolean);
        }
        return (savedData?.items ?? []).map((item) => {
            const component = item.component;
            const hasSavedPrice = item.priceAtAdd !== null && item.priceAtAdd !== undefined && Number.isFinite(Number(item.priceAtAdd));
            return {
                ...component,
                price: hasSavedPrice ? Number(item.priceAtAdd) : component.price,
                quantity: item.quantity ?? 1,
            };
        });
    }, [prebuilt, catalogue, savedData]);

    const savedTotals = useMemo(() => isSavedBuild
        ? calculateBuildTotals(components)
        : null, [isSavedBuild, components]);
    const priceComplete = prebuilt
        ? true
        : savedBuild?.priceComplete === true && (savedData?.missingItems ?? 0) === 0 && Boolean(savedTotals?.priceComplete);
    const totalPrice = prebuilt
        ? prebuilt.totalPrice
        : priceComplete ? savedTotals?.totalPrice ?? null : null;
    // Saved-build watts are only trustworthy when every saved line item resolved.
    // Never show a partial power estimate as if it covered the complete build.
    const totalWatts = prebuilt
        ? prebuilt.totalPowerWatts ?? null
        : isSavedBuild ? savedBuild.totalPowerWatts ?? null : null;
    const missingItems = isSavedBuild ? (savedData?.missingItems ?? 0) : 0;
    const priceIsStale = prebuilt?.priceIsStale === true || savedBuild?.priceIsStale === true || components.some((component) => component.priceIsStale === true);
    const scoreBreakdown = build?.scoreBreakdown && typeof build.scoreBreakdown === 'object'
        ? build.scoreBreakdown
        : {};
    const orderedComponents = useMemo(() => [...components].sort((a, b) => {
        const aIndex = BUILD_ORDER.indexOf(a.category);
        const bIndex = BUILD_ORDER.indexOf(b.category);
        return (aIndex < 0 ? BUILD_ORDER.length : aIndex) - (bIndex < 0 ? BUILD_ORDER.length : bIndex);
    }), [components]);
    /**
     * The compatibility report this page prints.
     *
     * A generated configuration carries the report it was built with; a saved
     * build is re-evaluated against the same rules here. Every part badge is read
     * from this, so the page can no longer stamp "Verified fit" on a part the
     * engine flagged (it used to print that badge unconditionally on every row of
     * a build whose own compatibility score was 3/100).
     */
    const compatibility = useMemo(() => {
        if (prebuilt?.compatibility)
            return prebuilt.compatibility;
        const byCategory = Object.fromEntries(components.map((component) => [component.category, component]));
        const report = evaluateCompatibility(byCategory, rules);
        return {
            errors: report.errors,
            warnings: report.warnings,
            unverified: report.unverified ?? [],
        };
    }, [prebuilt, components, rules]);
    const issuesFor = (componentId) => [...compatibility.errors, ...compatibility.warnings, ...compatibility.unverified]
        .filter((issue) => issue.componentAId === componentId || issue.componentBId === componentId);

    if (!prebuilt && !savedBuild && (savedQuery.isLoading || (catalogueLoading && catalogue.length === 0))) {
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
                    icon={Layers}
                    title={t('buildDetail.notFoundTitle')}
                    description={savedQuery.isError ? t('buildDetail.loadFailed') : t('buildDetail.notFoundBody', { slug })}
                    actionLabel={t('buildDetail.browsePrebuilt')}
                    onAction={() => window.location.assign('/prebuilt')}
                />
            </div>
        );
    }

    const useCase = USE_CASE_MAP[build.useCase];
    const shareUrl = absoluteUrl(`/b/${build.slug}`);
    const copyShareLink = async () => {
        try {
            await navigator.clipboard.writeText(shareUrl);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
            toast.success(t('builder.share.copied'), { description: shareUrl });
        }
        catch {
            toast.error(t('builder.share.copyFailed'));
        }
    };
    const customiseBuild = () => {
        const selection = Object.fromEntries(components.map((component) => [component.category, component]));
        const quantities = Object.fromEntries(components.map((component) => [component.category, component.quantity ?? 1]));
        hydrate(selection, build.name, quantities);
        toast.success(t('buildDetail.loaded'), { description: t('buildDetail.loadedHint') });
        window.location.assign('/builder');
    };

    return (
        <div className="container py-8 lg:py-10">
            <PageHeader
                eyebrow={useCase?.label}
                title={build.name}
                description={build.description}
                breadcrumbs={[
                    { label: t('nav.workspace'), to: '/' },
                    { label: isSavedBuild ? t('dashboard.myBuilds') : t('nav.prebuilt'), to: isSavedBuild ? '/dashboard' : '/prebuilt' },
                    { label: build.name },
                ]}
                actions={(
                    <>
                        <Button variant="outline" size="sm" onClick={copyShareLink}>
                            {copied ? <Check /> : <Copy />} {copied ? t('buildDetail.copied') : t('buildDetail.copyLink')}
                        </Button>
                        <Button size="sm" onClick={customiseBuild} disabled={components.length === 0}>
                            <Pencil /> {t('buildDetail.customise')}
                        </Button>
                    </>
                )}
            />

            {missingItems > 0 ? (
                <p className="mt-5 rounded-lg border border-warning/25 bg-warning/5 px-4 py-3 text-xs leading-relaxed text-warning">
                    {t('buildDetail.missingParts', { count: missingItems })}
                </p>
            ) : null}
            {!priceComplete ? (
                <p className="mt-5 rounded-lg border border-warning/25 bg-warning/5 px-4 py-3 text-xs leading-relaxed text-warning">
                    {t('builder.summary.invalidPrices', { count: Math.max(1, savedTotals?.invalidPriceCount ?? 1) })}
                </p>
            ) : null}
            {priceIsStale ? (
                <p className="mt-3 rounded-lg border border-warning/25 bg-warning/5 px-4 py-3 text-xs leading-relaxed text-warning">
                    {t('builder.specs.priceStale')}
                </p>
            ) : null}

            <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
                <motion.div variants={stagger} initial="hidden" animate="visible" className="space-y-3">
                    {orderedComponents.map((component, index) => {
                        const meta = CATEGORY_MAP[component.category];
                        const specs = displayableSpecs(component.specs, 4);
                        const validPrice = isValidComponentPrice(component);
                        const quantity = component.quantity ?? 1;
                        const partIssues = issuesFor(component.id);
                        const partStatus = partIssues.some((issue) => issue.severity === 'error')
                            ? 'error'
                            : partIssues.some((issue) => issue.severity === 'warning')
                                ? 'warning'
                                : partIssues.length > 0 ? 'info' : 'ok';
                        return (
                            <motion.div key={`${component.id ?? component.category}-${index}`} variants={staggerItem}>
                                <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
                                    {meta ? <CategoryIcon category={component.category} size="lg" /> : null}
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                                                {meta?.label ?? component.category}
                                            </span>
                                            {partStatus === 'ok'
                                                ? <CompatibilityBadge status="ok" label={t('buildDetail.verified')} />
                                                : partStatus === 'error'
                                                    ? <CompatibilityBadge status="error" label={t('builder.specs.incompatible')} />
                                                    : partStatus === 'warning'
                                                        ? <CompatibilityBadge status="warning" label={t('builder.specs.review')} />
                                                        : <CompatibilityBadge status="info" label={t('builder.specs.unverified')} />}
                                            {quantity > 1 ? <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">× {quantity}</span> : null}
                                        </div>
                                        <p className="mt-1 truncate text-sm font-semibold">
                                            <ComponentName component={component} />
                                        </p>
                                        <div className="mt-2 flex flex-wrap gap-1.5">
                                            {specs.map(([key, value]) => (
                                                <span key={key} className="rounded border border-border bg-surface-elevated/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                                                    {key}: {formatSpecValue(value)}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="shrink-0 sm:text-end">
                                        {validPrice
                                            ? <PriceTag value={component.price * quantity} size="sm" animate={false} />
                                            : <span className="text-xs text-muted-foreground">{t('search.priceUnavailable')}</span>}
                                        {component.priceIsStale === true ? <p className="mt-1 text-[10px] text-warning">{t('builder.specs.priceStale')}</p> : null}
                                    </div>
                                </Card>
                            </motion.div>
                        );
                    })}
                </motion.div>

                <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
                    <Card className="p-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{t('buildDetail.overall')}</p>
                                <p className="mt-1 text-sm font-semibold">{t('buildDetail.scoreTitle')}</p>
                            </div>
                            <BuildScoreRing score={priceComplete ? build.buildScore : null} size={88} strokeWidth={6} />
                        </div>
                        {Object.keys(scoreBreakdown).length > 0 && priceComplete ? (
                            <dl className="mt-6 space-y-3">
                                {Object.entries(scoreBreakdown).map(([key, value]) => (
                                    <div key={key}>
                                        <div className="flex items-center justify-between text-[11.5px]">
                                            <dt className="text-muted-foreground">{t(`builder.buildScore.labels.${key}`, key)}</dt>
                                            <dd className="font-mono">{value}</dd>
                                        </div>
                                        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-elevated">
                                            <motion.div className="h-full rounded-full bg-primary-gradient" initial={{ width: 0 }} animate={{ width: `${value}%` }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
                                        </div>
                                    </div>
                                ))}
                            </dl>
                        ) : null}
                    </Card>

                    <Card className="p-6">
                        <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{t('buildDetail.totals')}</p>
                        <div className="mt-3 space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs text-muted-foreground">{t('buildDetail.priceLabel')}</span>
                                {priceComplete ? <PriceTag value={totalPrice} size="sm" /> : <span className="text-xs text-muted-foreground">{t('search.priceUnavailable')}</span>}
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-xs text-muted-foreground">{t('buildDetail.draw')}</span>
                                <span className="flex items-center gap-1 font-mono text-xs"><Zap className="size-3 text-warning" /> {totalWatts == null ? '—' : formatWatts(totalWatts)}</span>
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-xs text-muted-foreground">{t('buildDetail.partsCount')}</span>
                                <span className="font-mono text-xs">{components.length + missingItems}</span>
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-xs text-muted-foreground">{t('buildDetail.timeLabel')}</span>
                                <span className="font-mono text-xs">~2 h</span>
                            </div>
                        </div>
                    </Card>

                    <div className="rounded-xl border border-dashed border-border-strong p-4">
                        <p className="flex items-center gap-2 text-[11px] text-muted-foreground">
                            <Share2 className="size-3.5" />
                            {t('buildDetail.shareNote', { price: priceComplete ? formatCurrency(totalPrice) : t('search.priceUnavailable') })}
                        </p>
                    </div>

                    <Button asChild variant="ghost" size="sm" className="w-full">
                        <Link to={isSavedBuild ? '/dashboard' : '/prebuilt'}>{isSavedBuild ? `← ${t('dashboard.myBuilds')}` : t('buildDetail.back')}</Link>
                    </Button>
                </aside>
            </div>
        </div>
    );
}
