import { Check, RefreshCw, Sparkles, X } from 'lucide-react';
import type { ChangelogRelease } from '@/types/crm';
import { Modal } from '@/components/ui/Modal/Modal';

interface WhatsNewModalProps {
  release: ChangelogRelease | null;
  updateReady: boolean;
  onDismiss: () => void;
  onDismissBanner?: () => void;
  onApplyUpdate: () => void;
  onStartTour?: () => void;
}

export function WhatsNewModal({
  release,
  updateReady,
  onDismiss,
  onDismissBanner,
  onApplyUpdate,
  onStartTour,
}: WhatsNewModalProps) {
  return (
    <>
      {updateReady && (
        <div className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-2 bg-[#111827] px-4 py-2 text-xs text-white border-b border-[#F37321]/40">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#F37321]" />
            <span>Има нова актуализация за F CRM.</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onApplyUpdate}
              className="kcrm-orange-btn inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Обнови сега
            </button>
            {onDismissBanner && (
              <button
                type="button"
                onClick={onDismissBanner}
                aria-label="Затвори известието за актуализация"
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <Modal
        open={Boolean(release)}
        onClose={onDismiss}
        title={release?.title ?? 'F CRM е обновен'}
        subtitle={release ? `Версия v${release.version} · ${release.releasedAt}` : undefined}
        maxWidthClass="max-w-lg"
      >
        {release && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl bg-amber-50 p-3.5 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
              <img
                src="./icon-192.png"
                alt="F CRM"
                className="h-12 w-12 rounded-xl shadow-sm shrink-0"
              />
              <div>
                <p className="text-sm font-bold text-zinc-900 dark:text-white">
                  Нови функции
                </p>
                <p className="text-xs text-zinc-600 dark:text-zinc-300">
                  Flexi Home B2B F CRM беше автоматично обновен.
                </p>
              </div>
            </div>

            <ul className="space-y-2.5">
              {release.highlights.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 text-sm text-zinc-800 dark:text-zinc-200"
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F37321] text-[#111827]">
                    <Check className="h-3 w-3 stroke-[3]" />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              {onStartTour && (
                <button
                  type="button"
                  onClick={() => {
                    onDismiss();
                    onStartTour();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 px-4 py-2.5 text-sm font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
                >
                  <Sparkles className="h-4 w-4 text-[#F37321]" />
                  Стартирай обиколка
                </button>
              )}
              {updateReady && (
                <button
                  type="button"
                  onClick={onApplyUpdate}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 px-4 py-2.5 text-sm font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
                >
                  <RefreshCw className="h-4 w-4" />
                  Презареди
                </button>
              )}
              <button
                type="button"
                onClick={onDismiss}
                className="kcrm-orange-btn rounded-xl px-5 py-2.5 text-sm"
              >
                Чудесно, да започваме
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
