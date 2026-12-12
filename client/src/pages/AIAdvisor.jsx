import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Send, Sparkles, Square } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { AIStatusPanel } from '@/components/domain/AIStatusPanel';
import { StreamingMessage } from '@/components/shared/StreamingMessage';
import { CategoryIcon } from '@/components/domain/CategoryIcon';
import { ComponentName } from '@/components/shared/ComponentName';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { BUILD_ORDER } from '@/lib/navigation';
import { formatCurrency } from '@/lib/utils';
import { useBuildStore, useBuildTotals } from '@/store/useBuildStore';
import { useComponents } from '@/hooks/useComponents';
import { useCompatibilityRules } from '@/hooks/useCatalogue';
import { askAdvisor } from '@/services/geminiService';

function newId() {
    return typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function AIAdvisor() {
    const { t } = useTranslation();
    const { data: catalogue = [] } = useComponents();
    const { data: rules = [] } = useCompatibilityRules();
    const items = useBuildStore((state) => state.items);
    const useCase = useBuildStore((state) => state.useCase);
    const budget = useBuildStore((state) => state.budget);
    const buildTotals = useBuildTotals();

    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const pendingTokensRef = useRef('');
    const frameRef = useRef(0);
    const activeIdRef = useRef(null);
    const abortRef = useRef(null);

    const hasBuild = Object.keys(items).length > 0;
    const selected = useMemo(
        () => BUILD_ORDER.map((category) => items[category]).filter(Boolean),
        [items],
    );

    const flush = useCallback(() => {
        frameRef.current = 0;
        const chunk = pendingTokensRef.current;
        if (!chunk)
            return;
        pendingTokensRef.current = '';
        const id = activeIdRef.current;
        setMessages((current) => current.map((message) => (
            message.id === id ? { ...message, content: message.content + chunk } : message
        )));
    }, []);

    const schedule = useCallback(() => {
        if (frameRef.current)
            return;
        frameRef.current = requestAnimationFrame(flush);
    }, [flush]);

    useEffect(() => () => {
        if (frameRef.current)
            cancelAnimationFrame(frameRef.current);
        abortRef.current?.abort();
    }, []);

    async function send() {
        const text = input.trim();
        if (!text || busy)
            return;
        setInput('');
        setError('');
        setBusy(true);

        const assistantId = newId();
        activeIdRef.current = assistantId;
        pendingTokensRef.current = '';
        setMessages((current) => [
            ...current,
            { id: newId(), role: 'user', content: text },
            { id: assistantId, role: 'assistant', content: '' },
        ]);

        const controller = new AbortController();
        abortRef.current = controller;
        const build = {
            items,
            useCase,
            budget,
            totalPrice: buildTotals.totalPrice,
            totalWatts: buildTotals.totalWatts,
            priceComplete: buildTotals.priceComplete,
        };

        try {
            const result = await askAdvisor({
                message: text,
                build,
                catalogue,
                rules,
                onToken: (chunk) => {
                    pendingTokensRef.current += chunk;
                    schedule();
                },
                signal: controller.signal,
            });
            if (frameRef.current) {
                cancelAnimationFrame(frameRef.current);
                frameRef.current = 0;
            }
            flush();
            if (!result.text)
                setError(t('advisor.errors.generic'));
        }
        catch (failure) {
            if (frameRef.current) {
                cancelAnimationFrame(frameRef.current);
                frameRef.current = 0;
            }
            flush();
            if (failure?.name === 'AbortError')
                setError(t('advisor.cancelled'));
            else
                setError(failure?.message || t('advisor.errors.generic'));
        }
        finally {
            setBusy(false);
            abortRef.current = null;
        }
    }

    function stop() {
        abortRef.current?.abort();
    }

    function onKeyDown(event) {
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
        }
    }

    return (
        <div className="container py-8 lg:py-10">
            <PageHeader
                title={t('advisor.title')}
                description={hasBuild
                    ? t('advisor.descriptionBuild', { count: buildTotals.selectedCount })
                    : t('advisor.descriptionGeneral')}
            />

            <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
                <Card className="flex min-h-[62vh] flex-col overflow-hidden p-0">
                    <div className="flex-1 space-y-4 overflow-y-auto p-5">
                        {messages.length === 0 ? (
                            <div className="flex h-full min-h-64 flex-col items-center justify-center gap-3 text-center">
                                <span className="grid size-12 place-items-center rounded-2xl border border-primary/25 bg-primary/10 text-primary-glow">
                                    <Sparkles className="size-5" />
                                </span>
                                <div className="max-w-md space-y-1.5">
                                    <h2 className="text-base font-semibold">{t('advisor.welcomeTitle')}</h2>
                                    <p className="text-sm leading-relaxed text-muted-foreground">{t('advisor.welcome')}</p>
                                </div>
                            </div>
                        ) : messages.map((message) => (
                            <StreamingMessage
                                key={message.id}
                                message={message}
                                streaming={busy && message.id === activeIdRef.current}
                            />
                        ))}
                        {error ? <p className="text-xs text-danger">{error}</p> : null}
                    </div>

                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            void send();
                        }}
                        className="border-t border-border p-4"
                    >
                        <Textarea
                            value={input}
                            onChange={(event) => setInput(event.target.value)}
                            onKeyDown={onKeyDown}
                            placeholder={hasBuild ? t('advisor.placeholderBuild') : t('advisor.placeholderGeneral')}
                            rows={2}
                            disabled={busy}
                        />
                        <div className="mt-2 flex items-center justify-between gap-3">
                            <p className="hidden text-[10.5px] text-muted-foreground sm:block">{t('advisor.composerHint')}</p>
                            {busy ? (
                                <Button type="button" variant="outline" size="sm" onClick={stop}>
                                    <Square /> {t('advisor.stop')}
                                </Button>
                            ) : (
                                <Button type="submit" size="sm" disabled={!input.trim()}>
                                    <Send className="rtl:-scale-x-100" /> {t('advisor.send')}
                                </Button>
                            )}
                        </div>
                    </form>
                </Card>

                <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
                    <AIStatusPanel />
                    <Card className="p-4">
                        <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{t('advisor.currentBuild')}</p>
                        {selected.length === 0 ? (
                            <p className="mt-2 text-xs text-muted-foreground">{t('advisor.welcomeBody')}</p>
                        ) : (
                            <>
                                <ul className="mt-3 space-y-2">
                                    {selected.map((component) => (
                                        <li key={component.id} className="flex items-center gap-2">
                                            <CategoryIcon category={component.category} size="sm" />
                                            <span className="min-w-0 flex-1 truncate text-xs">
                                                <ComponentName component={component} />
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                                <p className="mt-3 border-t border-border pt-2 font-mono text-xs">
                                    {buildTotals.priceComplete ? formatCurrency(buildTotals.totalPrice) : t('builder.summary.priceUnavailable')}
                                </p>
                            </>
                        )}
                        <Button asChild variant="ghost" size="sm" className="mt-3 w-full">
                            <Link to="/builder">{t('dashboard.openBuilder')}</Link>
                        </Button>
                    </Card>
                </aside>
            </div>
        </div>
    );
}
