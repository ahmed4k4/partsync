import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';

function safeReturnTo(value) {
    if (!value || !value.startsWith('/') || value.startsWith('//'))
        return '/dashboard';
    return value;
}

export default function Auth() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const { user, isLoading, available, signIn, signUp, signOut } = useAuth();
    const returnTo = safeReturnTo(params.get('returnTo'));

    const [mode, setMode] = useState('signin');
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    async function submit(event) {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
            if (mode === 'signin')
                await signIn({ username, password });
            else
                await signUp({ username, password });
            toast.success(t('auth.success'));
            navigate(returnTo, { replace: true });
        }
        catch (failure) {
            // Show the localised sentence for the server's code; fall back to the
            // server's own message only when the code is unknown to the UI.
            const code = failure?.code;
            const key = code ? `auth.errors.${code}` : '';
            const localised = key && t(key) !== key ? t(key) : failure?.message;
            setError(localised || t('auth.requestFailed'));
        }
        finally {
            setBusy(false);
        }
    }

    if (isLoading) {
        return (
            <div className="container py-16">
                <p className="text-center text-sm text-muted-foreground">{t('common.loading')}</p>
            </div>
        );
    }

    if (!available) {
        return (
            <div className="container py-8 lg:py-10">
                <PageHeader title={t('auth.accountsUnavailableTitle')} description={t('auth.accountsUnavailableBody')} />
                <Card className="mx-auto mt-8 max-w-lg p-6">
                    <p className="text-sm leading-relaxed text-muted-foreground">{t('auth.noSupabaseBody')}</p>
                    <div className="mt-5 flex flex-wrap gap-2">
                        <Button asChild size="sm" variant="outline">
                            <Link to="/builder">{t('auth.backToBuilder')}</Link>
                        </Button>
                        <Button asChild size="sm" variant="ghost">
                            <Link to="/">{t('auth.backHome')}</Link>
                        </Button>
                    </div>
                </Card>
            </div>
        );
    }

    if (user) {
        const name = user.user_metadata?.username || user.email || '';
        return (
            <div className="container py-8 lg:py-10">
                <PageHeader title={t('account.signedIn')} description={t('auth.optionalNote')} />
                <Card className="mx-auto mt-8 max-w-lg p-6">
                    <p className="flex items-center gap-2 text-sm font-medium">
                        <ShieldCheck className="size-4 text-success" /> {name}
                    </p>
                    <div className="mt-5 flex flex-wrap gap-2">
                        <Button asChild size="sm">
                            <Link to="/dashboard">{t('nav.dashboard')}</Link>
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => void signOut()}>
                            {t('account.signOut')}
                        </Button>
                    </div>
                </Card>
            </div>
        );
    }

    return (
        <div className="container py-8 lg:py-10">
            <PageHeader
                title={mode === 'signin' ? t('auth.title') : t('auth.signUpTitle')}
                description={mode === 'signin' ? t('auth.body') : t('auth.signUpBody')}
            />
            <Card className="mx-auto mt-8 max-w-lg p-6">
                <div className="flex items-center gap-2">
                    <span className="grid size-9 place-items-center rounded-lg border border-primary/25 bg-primary/10 text-primary-glow">
                        {mode === 'signin' ? <LogIn className="size-4" /> : <UserPlus className="size-4" />}
                    </span>
                    <div>
                        <p className="text-sm font-semibold">{mode === 'signin' ? t('auth.signIn') : t('auth.signUp')}</p>
                        <p className="text-[11px] text-muted-foreground">{t('auth.noEmail')}</p>
                    </div>
                </div>

                <form onSubmit={submit} className="mt-5 space-y-4">
                    <div className="space-y-1.5">
                        <Label htmlFor="auth-username">{t('auth.username')}</Label>
                        <Input
                            id="auth-username"
                            type="text"
                            autoComplete="username"
                            value={username}
                            onChange={(event) => setUsername(event.target.value)}
                            required
                            minLength={3}
                            maxLength={24}
                        />
                        <p className="text-[10.5px] text-muted-foreground">{t('auth.usernameHint')}</p>
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="auth-password">{t('auth.password')}</Label>
                        <Input
                            id="auth-password"
                            type="password"
                            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            required
                            minLength={8}
                            maxLength={72}
                        />
                        <p className="text-[10.5px] text-muted-foreground">{t('auth.passwordHint')}</p>
                    </div>

                    {error ? <p className="rounded-lg border border-danger/25 bg-danger/5 px-3 py-2 text-xs text-danger">{error}</p> : null}

                    <Button type="submit" className="w-full" disabled={busy}>
                        {busy
                            ? (mode === 'signin' ? t('auth.signingIn') : t('auth.creatingAccount'))
                            : (mode === 'signin' ? t('auth.signIn') : t('auth.signUp'))}
                    </Button>
                </form>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            setMode((current) => (current === 'signin' ? 'signup' : 'signin'));
                            setError('');
                        }}
                        className="text-xs text-primary-glow hover:underline"
                    >
                        {mode === 'signin' ? t('auth.switchToSignUp') : t('auth.switchToSignIn')}
                    </button>
                    <Link to="/builder" className="text-xs text-muted-foreground hover:text-foreground">
                        {t('auth.backToBuilder')}
                    </Link>
                </div>
            </Card>
        </div>
    );
}
