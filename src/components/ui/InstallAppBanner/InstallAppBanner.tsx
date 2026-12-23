import { useEffect, useState } from 'react';
import { Download, MoreVertical, PlusSquare, Share, X } from 'lucide-react';

export interface InstallAppBannerProps {
  visible: boolean;
  canNativeInstall: boolean;
  isIos: boolean;
  onInstall: () => Promise<boolean>;
  onDismiss: () => void;
}

export function InstallAppBanner({
  visible,
  canNativeInstall,
  isIos,
  onInstall,
  onDismiss,
}: InstallAppBannerProps) {
  const [guideOpen, setGuideOpen] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (!guideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGuideOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guideOpen]);

  if (!visible) return null;

  const handleInstallClick = async () => {
    if (canNativeInstall) {
      setInstalling(true);
      try {
        await onInstall();
      } finally {
        setInstalling(false);
      }
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <div
        role="region"
        aria-label="Инсталирай приложението F CRM на телефона"
        className="border-b border-[#F37321]/30 bg-[#111827] text-white"
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="./icon-192.png"
              alt="F CRM"
              className="h-8 w-8 shrink-0 rounded-lg ring-1 ring-[#F37321]/60"
            />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-xs font-bold text-white sm:text-sm">
                Изтегли приложението F CRM
              </p>
              <p className="truncate text-[11px] text-zinc-300">
                {canNativeInstall
                  ? 'Добави на началния екран с едно докосване за бърз достъп'
                  : isIos
                    ? 'Добави на началния екран на iPhone за цял екран'
                    : 'Добави на началния екран и използвай като приложение'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={installing}
              onClick={() => void handleInstallClick()}
              aria-label="Изтегли приложението F CRM"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F37321] px-3 py-1.5 text-xs font-extrabold text-[#111827] transition hover:bg-[#ff9f24] active:scale-95 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>{installing ? 'Отваряне...' : 'Изтегли'}</span>
            </button>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Затвори лентата за изтегляне на приложението"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {guideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="kcrm-install-guide-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-xs sm:items-center"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-5 text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-[#181E29] dark:text-zinc-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="./icon-192.png"
                  alt="F CRM"
                  className="h-10 w-10 rounded-xl ring-1 ring-[#F37321]/50"
                />
                <div>
                  <h2
                    id="kcrm-install-guide-title"
                    className="text-sm font-extrabold text-zinc-900 dark:text-white"
                  >
                    Добави F CRM на началния екран
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {isIos ? 'iPhone / Safari (2 кратки стъпки)' : '2 кратки стъпки от менюто на браузъра'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Затвори ръководството за инсталиране"
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIos ? (
              <ol className="mt-4 space-y-2.5 text-xs text-zinc-700 dark:text-zinc-200">
                <li className="flex items-start gap-2.5 rounded-xl bg-zinc-50 p-2.5 dark:bg-zinc-900/70">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F37321]/20 text-[11px] font-extrabold text-[#B86A00] dark:text-[#F37321]">
                    1
                  </span>
                  <span className="leading-relaxed">
                    В Safari докоснете иконата{' '}
                    <strong className="inline-flex items-center gap-1 font-bold">
                      <Share className="inline h-3.5 w-3.5" /> Споделяне
                    </strong>{' '}
                    в долната част на екрана.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-xl bg-zinc-50 p-2.5 dark:bg-zinc-900/70">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F37321]/20 text-[11px] font-extrabold text-[#B86A00] dark:text-[#F37321]">
                    2
                  </span>
                  <span className="leading-relaxed">
                    От списъка изберете{' '}
                    <strong className="inline-flex items-center gap-1 font-bold">
                      <PlusSquare className="inline h-3.5 w-3.5" /> Добави към начален екран
                    </strong>{' '}
                    и натиснете <strong>Добави</strong> горе вдясно.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-xs text-zinc-700 dark:text-zinc-200">
                <li className="flex items-start gap-2.5 rounded-xl bg-zinc-50 p-2.5 dark:bg-zinc-900/70">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F37321]/20 text-[11px] font-extrabold text-[#B86A00] dark:text-[#F37321]">
                    1
                  </span>
                  <span className="leading-relaxed">
                    Докоснете иконата{' '}
                    <strong className="inline-flex items-center gap-1 font-bold">
                      <MoreVertical className="inline h-3.5 w-3.5" /> Меню
                    </strong>{' '}
                    горе вдясно на браузъра.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-xl bg-zinc-50 p-2.5 dark:bg-zinc-900/70">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F37321]/20 text-[11px] font-extrabold text-[#B86A00] dark:text-[#F37321]">
                    2
                  </span>
                  <span className="leading-relaxed">
                    Докоснете <strong>&quot;Инсталиране на приложението&quot;</strong> или{' '}
                    <strong>&quot;Добавяне към началния екран&quot;</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              aria-label="Разбрах, затвори ръководството за инсталиране"
              className="mt-4 w-full rounded-xl bg-[#F37321] py-2.5 text-xs font-extrabold text-[#111827] transition hover:bg-[#ff9f24]"
            >
              Разбрах
            </button>
          </div>
        </div>
      )}
    </>
  );
}
