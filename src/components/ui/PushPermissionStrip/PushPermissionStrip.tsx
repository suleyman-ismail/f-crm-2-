import { useState } from 'react';
import { BellOff, BellRing, CheckCircle2, Send, Smartphone } from 'lucide-react';
import { usePushControls } from '@/hooks/PushControlsContext';
import { useCrmStore } from '@/store/useCrmStore';

interface PushPermissionStripProps {
  compact?: boolean;
}

export function PushPermissionStrip({ compact = false }: PushPermissionStripProps) {
  const { pushState, isIos, onEnablePush, onSendTestPush } = usePushControls();
  const pushToast = useCrmStore((s) => s.pushToast);
  const [busy, setBusy] = useState<'enable' | 'test' | null>(null);

  const handleEnable = async () => {
    setBusy('enable');
    try {
      const res = await onEnablePush();
      pushToast(res.ok ? 'success' : 'error', res.message);
    } finally {
      setBusy(null);
    }
  };

  const handleTest = async () => {
    setBusy('test');
    try {
      const res = await onSendTestPush();
      pushToast(res.ok ? 'success' : 'error', res.message);
    } finally {
      setBusy(null);
    }
  };

  if (pushState === 'granted') {
    return (
      <div
        aria-label="Състояние на известията на телефона"
        className={`flex shrink-0 items-center justify-between gap-2 border-b border-emerald-200 bg-emerald-50/90 px-3.5 text-emerald-950 dark:border-emerald-800/70 dark:bg-emerald-950/45 dark:text-emerald-100 ${
          compact ? 'py-1.5' : 'py-2'
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span className="truncate">Известията на телефона са активни</span>
        </div>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void handleTest()}
          aria-label="Изпрати тестово известие на телефона"
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2 py-1 text-[11px] font-bold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-700 dark:bg-zinc-900 dark:text-emerald-200 dark:hover:bg-emerald-950"
        >
          <Send className="h-3 w-3" />
          {busy === 'test' ? 'Изпращане...' : 'Тест'}
        </button>
      </div>
    );
  }

  if (pushState === 'denied') {
    return (
      <div
        aria-label="Състояние на известията на телефона"
        className="flex shrink-0 items-start gap-2 border-b border-rose-200 bg-rose-50 px-3.5 py-2 text-[11px] font-medium text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200"
      >
        <BellOff className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
        <p className="min-w-0 leading-snug">
          Известията на телефона са блокирани. Разрешете известията за F CRM от настройките на браузъра или телефона.
        </p>
      </div>
    );
  }

  if (pushState === 'unsupported') {
    return (
      <div
        aria-label="Състояние на известията на телефона"
        className="flex shrink-0 items-start gap-2 border-b border-zinc-200 bg-zinc-100 px-3.5 py-2 text-[11px] font-medium text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
      >
        <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D97706] dark:text-[#F37321]" />
        <p className="min-w-0 leading-snug">
          {isIos
            ? 'За известия на заключения екран на iPhone в Safari изберете Споделяне → Добави към начален екран и отворете приложението оттам.'
            : 'Този браузър не поддържа фонови известия на телефона.'}
        </p>
      </div>
    );
  }

  return (
    <div
      aria-label="Състояние на известията на телефона"
      className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-3.5 py-2 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/55 dark:text-amber-100"
    >
      <div className="flex min-w-0 items-center gap-2">
        <BellRing className="h-4 w-4 shrink-0 text-[#D97706] dark:text-[#F37321]" />
        <p className="min-w-0 text-[11px] font-semibold leading-snug">
          Получавайте екипните съобщения веднага на телефона си
        </p>
      </div>
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => void handleEnable()}
        aria-label="Включи известията на телефона"
        className="kcrm-orange-btn shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] disabled:opacity-60"
      >
        {busy === 'enable' ? 'Включване...' : 'Включи известията'}
      </button>
    </div>
  );
}
