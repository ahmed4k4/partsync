import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react';
import { BUDGET_PRESETS, USE_CASES } from '@/lib/constants';
import { cn, formatCurrency } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';

const RESOLUTIONS = ['1080p', '1440p', '4k'];
const PREFERENCE_KEYS = ['quiet', 'wifi', 'rgb', 'upgrade', 'compact'];
const STEP_KEYS = ['budget', 'resolution', 'preferences', 'details'];

function clampBudget(value) {
  return Math.min(1_000_000, Math.max(10_000, Math.round(Number(value) || 10_000)));
}

/**
 * Four-step brief for the Smart Builder.
 *
 * The slider is bounded to a realistic Egyptian range, while the text field stays
 * a plain integer entry: the user can type any budget, and the value is clamped
 * only when they leave the field.
 */
export function SmartBuildWizard({ onSubmit, busy = false }) {
  const { t } = useTranslation();
  const [step, setStep] = useState(0);
  const [budget, setBudget] = useState(60_000);
  const [budgetInput, setBudgetInput] = useState('60000');
  const [useCase, setUseCase] = useState('gaming');
  const [resolution, setResolution] = useState('1440p');
  const [preferences, setPreferences] = useState([]);
  const [notes, setNotes] = useState('');
  const stepKey = STEP_KEYS[step];

  function togglePreference(key) {
    setPreferences((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );
  }

  function next() {
    setStep((current) => Math.min(STEP_KEYS.length - 1, current + 1));
  }

  function back() {
    setStep((current) => Math.max(0, current - 1));
  }

  function submit() {
    onSubmit?.({ budget: clampBudget(budget), useCase, resolution, preferences, notes: notes.trim() });
  }

  return (
    <div className="partsync-panel rounded-2xl p-5">
      <div className="flex items-center gap-1.5">
        {STEP_KEYS.map((key, index) => (
          <span
            key={key}
            className={cn(
              'h-1 flex-1 rounded-full transition-colors',
              index <= step ? 'bg-primary' : 'bg-surface-elevated',
            )}
          />
        ))}
      </div>
      <p className="mt-3 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
        {t('smartBuilder.stepOf', {
          current: step + 1,
          total: STEP_KEYS.length,
          label: t(`smartBuilder.steps.${stepKey}`),
        })}
      </p>

      {step === 0 ? (
        <div className="mt-4 space-y-4">
          <div className="space-y-2">
            <label htmlFor="smart-budget" className="text-xs font-medium text-muted-foreground">
              {t('smartBuilder.budgetLabel')}
            </label>
            <Input
              id="smart-budget"
              type="text"
              inputMode="numeric"
              value={budgetInput}
              onChange={(event) => setBudgetInput(event.target.value.replace(/[^0-9]/g, ''))}
              onBlur={() => {
                const nextValue = clampBudget(budgetInput);
                setBudget(nextValue);
                setBudgetInput(String(nextValue));
              }}
            />
            <input
              type="range"
              min={10_000}
              max={1_000_000}
              step={5_000}
              value={Math.min(1_000_000, Math.max(10_000, budget))}
              onChange={(event) => {
                const nextValue = clampBudget(event.target.value);
                setBudget(nextValue);
                setBudgetInput(String(nextValue));
              }}
              aria-label={t('smartBuilder.budgetSlider')}
              className="w-full accent-primary"
            />
            <div className="flex flex-wrap gap-2">
              {BUDGET_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setBudget(preset);
                    setBudgetInput(String(preset));
                  }}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-[11px] transition-colors',
                    budget === preset
                      ? 'border-primary/40 bg-primary/10 text-primary-glow'
                      : 'border-border-strong text-muted-foreground hover:text-foreground',
                  )}
                >
                  {formatCurrency(preset, 'EGP', true)}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">{t('smartBuilder.purpose')}</p>
            <div className="flex flex-wrap gap-2">
              {USE_CASES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setUseCase(item.id)}
                  className={cn(
                    'rounded-lg border px-3 py-1.5 text-xs transition-colors',
                    useCase === item.id
                      ? 'border-primary/40 bg-primary/10 text-primary-glow'
                      : 'border-border-strong text-muted-foreground hover:text-foreground',
                  )}
                >
                  {t(`builder.useCases.${item.id}`)}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="mt-4 space-y-3">
          <div>
            <p className="text-sm font-medium">{t('smartBuilder.resolutionTitle')}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t('smartBuilder.resolutionHint')}</p>
          </div>
          <div className="grid gap-2">
            {RESOLUTIONS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setResolution(item)}
                className={cn(
                  'rounded-lg border px-3 py-2 text-start text-xs transition-colors',
                  resolution === item
                    ? 'border-primary/40 bg-primary/10 text-primary-glow'
                    : 'border-border-strong text-muted-foreground hover:text-foreground',
                )}
              >
                {t(`smartBuilder.resolution.${item}`)}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="mt-4 space-y-3">
          <div>
            <p className="text-sm font-medium">{t('smartBuilder.preferencesTitle')}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t('smartBuilder.preferencesHint')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {PREFERENCE_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => togglePreference(key)}
                aria-pressed={preferences.includes(key)}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-xs transition-colors',
                  preferences.includes(key)
                    ? 'border-primary/40 bg-primary/10 text-primary-glow'
                    : 'border-border-strong text-muted-foreground hover:text-foreground',
                )}
              >
                {t(`smartBuilder.preferences.${key}`)}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="mt-4 space-y-3">
          <div>
            <p className="text-sm font-medium">{t('smartBuilder.notesLabel')}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t('smartBuilder.notesHint')}</p>
          </div>
          <Textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder={t('smartBuilder.notesPlaceholder')}
            rows={4}
          />
        </div>
      ) : null}

      <div className="mt-5 flex items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={back} disabled={step === 0 || busy}>
          <ArrowLeft className="rtl:rotate-180" /> {t('common.back')}
        </Button>
        {step < STEP_KEYS.length - 1 ? (
          <Button type="button" size="sm" onClick={next} disabled={busy}>
            {t('common.next')} <ArrowRight className="rtl:rotate-180" />
          </Button>
        ) : (
          <Button type="button" size="sm" onClick={submit} disabled={busy}>
            <Sparkles /> {busy ? t('smartBuilder.generating') : t('smartBuilder.generate')}
          </Button>
        )}
      </div>
    </div>
  );
}
