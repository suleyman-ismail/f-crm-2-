import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';
import { Badge } from '@/components/ui/Badge/Badge';
import { Button } from '@/components/ui/Button/Button';
import type { FeatureTourStep, TourTargetTab } from '@/domain/featureTour';

interface FeatureTourProps {
  open: boolean;
  steps: FeatureTourStep[];
  onClose: () => void;
  onComplete: () => void;
  onNavigateTab?: (tab: TourTargetTab) => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function FeatureTour({
  open,
  steps,
  onClose,
  onComplete,
  onNavigateTab,
}: FeatureTourProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);

  const currentStep = steps[stepIndex] ?? null;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex >= steps.length - 1;
  const placeCardAtTop = Boolean(
    rect &&
      typeof window !== 'undefined' &&
      rect.top + rect.height > window.innerHeight * 0.56 &&
      rect.top > 180,
  );

  useEffect(() => {
    if (open) {
      setStepIndex(0);
    } else {
      setRect(null);
    }
  }, [open]);

  const measureTarget = useCallback(() => {
    if (!open || !currentStep?.targetSelector) {
      setRect(null);
      return;
    }
    const el = document.querySelector(currentStep.targetSelector);
    if (!(el instanceof HTMLElement)) {
      setRect(null);
      return;
    }
    const box = el.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) {
      setRect(null);
      return;
    }
    const pad = 6;
    setRect({
      top: Math.max(4, box.top - pad),
      left: Math.max(4, box.left - pad),
      width: Math.min(window.innerWidth - 8, box.width + pad * 2),
      height: Math.min(window.innerHeight - 8, box.height + pad * 2),
    });
  }, [open, currentStep]);

  useEffect(() => {
    if (!open || !currentStep) return;
    if (currentStep.navigateTab && onNavigateTab) {
      onNavigateTab(currentStep.navigateTab);
    }
    const timer = window.setTimeout(() => {
      if (currentStep.targetSelector) {
        const el = document.querySelector(currentStep.targetSelector);
        if (el instanceof HTMLElement && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      measureTarget();
    }, 120);
    const remeasureTimer = window.setTimeout(measureTarget, 380);
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(remeasureTimer);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [open, currentStep, onNavigateTab, measureTarget]);

  const handleNext = useCallback(() => {
    if (isLast) {
      onComplete();
    } else {
      setStepIndex((i) => Math.min(steps.length - 1, i + 1));
    }
  }, [isLast, onComplete, steps.length]);

  const handleBack = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1));
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft' && !isFirst) {
        e.preventDefault();
        handleBack();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, handleNext, handleBack, isFirst]);

  return (
    <AnimatePresence>
      {open && currentStep && (
        <div
          className="fixed inset-0 z-[80]"
          role="dialog"
          aria-modal="false"
          aria-label={currentStep.title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className={
              rect
                ? 'absolute inset-0 bg-transparent'
                : 'absolute inset-0 bg-black/55 backdrop-blur-[1px]'
            }
          />

          {rect && (
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{
                opacity: 1,
                top: rect.top,
                left: rect.left,
                width: rect.width,
                height: rect.height,
              }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="pointer-events-none fixed z-[81] rounded-2xl ring-4 ring-[#F37321] shadow-[0_0_0_9999px_rgba(0,0,0,0.58)]"
            />
          )}

          <div
            className={`pointer-events-none fixed inset-x-0 z-[82] flex justify-center px-4 ${
              placeCardAtTop ? 'top-4 sm:top-6' : 'bottom-5 sm:bottom-8'
            }`}
          >
            <motion.div
              key={currentStep.id}
              initial={{ opacity: 0, y: 14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={{ duration: 0.2 }}
              className="pointer-events-auto w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-5 shadow-[var(--shadow-elevated)] dark:border-zinc-700 dark:bg-zinc-950"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Badge variant="default">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    {currentStep.badge}
                  </Badge>
                  <span className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                    {stepIndex + 1} / {steps.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Затвори обиколката"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-[#F37321] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <h3 className="mt-3 text-base font-extrabold tracking-tight text-zinc-900 dark:text-white">
                {currentStep.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                {currentStep.description}
              </p>

              <div className="mt-4 flex items-center justify-between gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                  Пропусни
                </Button>

                <div className="flex items-center gap-2">
                  {!isFirst && (
                    <Button type="button" variant="outline" size="sm" onClick={handleBack}>
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      Назад
                    </Button>
                  )}
                  <Button type="button" size="sm" onClick={handleNext}>
                    {isLast ? 'Завърши' : 'Напред'}
                    {!isLast && <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
                  </Button>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
}
