import React from 'react';
import { Check } from 'lucide-react';

export interface FormStepItem {
  id: string;
  label: string;
  shortLabel?: string;
}

export const FORM_LABEL_CLASS =
  'mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200';

export const FORM_INPUT_CLASS =
  'min-h-[44px] w-full rounded-xl border border-[#DCE3EE] bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-pintu-primary focus:ring-2 focus:ring-pintu-primary/15 focus:outline-none sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-pintu-accent dark:focus:ring-pintu-accent/20';

export const FORM_SELECT_CLASS =
  'min-h-[44px] w-full rounded-xl border border-[#DCE3EE] bg-white px-3 text-sm text-slate-900 transition focus:border-pintu-primary focus:ring-2 focus:ring-pintu-primary/15 focus:outline-none sm:min-h-[40px] dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:focus:border-pintu-accent dark:focus:ring-pintu-accent/20';

export const FORM_TEXTAREA_CLASS =
  'w-full rounded-xl border border-[#DCE3EE] bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-pintu-primary focus:ring-2 focus:ring-pintu-primary/15 focus:outline-none dark:border-[#243B61] dark:bg-[#0A162B] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-pintu-accent dark:focus:ring-pintu-accent/20';

function getGridColsClass(count: number): string {
  if (count <= 2) return 'grid-cols-2';
  if (count === 3) return 'grid-cols-3';
  return 'grid-cols-4';
}

interface FormStepperProps {
  steps: FormStepItem[];
  currentStep: number; // 0-indexed
  onStepChange?: (nextStep: number) => void;
  /** Allow jumping to any step freely (ideal for Edit mode) */
  allowJump?: boolean;
  /** Highest step index unlocked so far in Create mode */
  maxUnlockedStep?: number;
}

/**
 * Lightweight, zero-bloat stepper for hybrid multi-step forms in PWA & Web.
 * Fits cleanly inside a ModalShell sticky header or inline page form.
 */
export const FormStepper: React.FC<FormStepperProps> = ({
  steps,
  currentStep,
  onStepChange,
  allowJump = false,
  maxUnlockedStep,
}) => {
  const effectiveUnlocked = allowJump
    ? steps.length - 1
    : Math.max(currentStep, maxUnlockedStep ?? currentStep);
  const progressPct = steps.length > 1 ? Math.round(((currentStep + 1) / steps.length) * 100) : 100;

  return (
    <div className="space-y-2.5" aria-label="Tahapan formulir">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-mono-tabular font-semibold text-pintu-ink dark:text-pintu-accent-dark">
          Langkah {currentStep + 1} dari {steps.length}
        </span>
        <span className="truncate text-slate-500 dark:text-slate-400">
          {allowJump ? 'Mode edit: bisa lompat langkah' : steps[currentStep]?.label}
        </span>
      </div>

      {/* Hairline progress rail */}
      <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-[#1A3154]">
        <div
          className="h-full rounded-full bg-pintu-primary transition-all duration-300 dark:bg-pintu-accent"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className={`grid gap-1.5 ${getGridColsClass(steps.length)}`} role="tablist">
        {steps.map((step, idx) => {
          const isCurrent = idx === currentStep;
          const isDone = idx < currentStep;
          const canClick = Boolean(onStepChange) && idx <= effectiveUnlocked;

          return (
            <button
              key={step.id}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              disabled={!canClick}
              onClick={() => canClick && onStepChange?.(idx)}
              className={`flex min-h-[36px] min-w-0 items-center justify-center gap-1.5 rounded-lg border px-2 text-[11px] font-semibold transition sm:min-h-[32px] ${
                isCurrent
                  ? 'border-pintu-primary bg-pintu-primary/8 text-pintu-ink dark:border-pintu-accent dark:bg-pintu-accent/15 dark:text-pintu-accent-dark'
                  : isDone
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800/60 dark:bg-emerald-950/35 dark:text-emerald-300'
                    : 'border-transparent bg-slate-100/80 text-slate-400 dark:bg-[#0D1E38] dark:text-slate-500'
              } ${canClick && !isCurrent ? 'cursor-pointer' : isCurrent ? 'cursor-default' : 'cursor-not-allowed'}`}
            >
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                  isCurrent
                    ? 'bg-pintu-primary text-pintu-on-primary dark:bg-pintu-accent dark:text-pintu-on-accent'
                    : isDone
                      ? 'bg-emerald-600 text-white dark:bg-emerald-500'
                      : 'bg-slate-300/80 text-slate-600 dark:bg-[#1E3557] dark:text-slate-400'
                }`}
              >
                {isDone ? <Check className="h-2.5 w-2.5" /> : idx + 1}
              </span>
              <span className="truncate">{step.shortLabel || step.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
  dotClass?: string;
  activeClass?: string;
}

interface SegmentedChoiceProps<T extends string> {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
}

/**
 * 1-tap choice control ideal for 2–4 options on mobile PWA instead of native dropdowns.
 */
export function SegmentedChoice<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: SegmentedChoiceProps<T>): React.ReactElement {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`grid gap-2 ${getGridColsClass(options.length)}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        const activeCls =
          opt.activeClass ||
          'border-pintu-primary bg-pintu-primary text-pintu-on-primary shadow-xs dark:border-pintu-accent dark:bg-pintu-accent dark:text-pintu-on-accent';
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-center transition sm:min-h-[40px] ${
              active
                ? activeCls
                : 'border-[#DCE3EE] bg-white text-slate-700 hover:bg-slate-50 dark:border-[#243B61] dark:bg-[#0A162B] dark:text-slate-200 dark:hover:bg-[#132645]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold leading-tight">
              {opt.dotClass && (
                <span className={`h-2 w-2 shrink-0 rounded-full ${active ? 'bg-white/90 dark:bg-current' : opt.dotClass}`} />
              )}
              <span>{opt.label}</span>
            </span>
            {opt.hint && (
              <span
                className={`mt-0.5 text-[10px] leading-tight ${
                  active ? 'opacity-85' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {opt.hint}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
