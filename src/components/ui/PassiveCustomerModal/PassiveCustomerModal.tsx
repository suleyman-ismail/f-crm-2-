import { useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, PauseCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/Button/Button';
import { Input } from '@/components/ui/Input/Input';
import { Modal } from '@/components/ui/Modal/Modal';
import { PASSIVE_REASON_PRESETS, buildFollowUpDueDate } from '@/domain/stages';

interface PassiveCustomerModalProps {
  open: boolean;
  companyName: string;
  initialReason?: string;
  onClose: () => void;
  onConfirm: (note: string, reminderDueAt: string | null) => void | Promise<void>;
}

const REMINDER_PRESETS: Array<{ label: string; days: number | null }> = [
  { label: 'Без напомняне', days: null },
  { label: '+2 седмици', days: 14 },
  { label: '+1 месец', days: 30 },
  { label: '+3 месеца', days: 90 },
  { label: '+6 месеца', days: 180 },
];

export function PassiveCustomerModal({
  open,
  companyName,
  initialReason = '',
  onClose,
  onConfirm,
}: PassiveCustomerModalProps) {
  const [selectedPreset, setSelectedPreset] = useState<string>('');
  const [customNote, setCustomNote] = useState<string>('');
  const [reminderDueAt, setReminderDueAt] = useState<string>('');
  const [activeReminderDays, setActiveReminderDays] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const trimmed = initialReason.trim();
    if (trimmed && PASSIVE_REASON_PRESETS.includes(trimmed)) {
      setSelectedPreset(trimmed);
      setCustomNote('');
    } else {
      setSelectedPreset('');
      setCustomNote(trimmed);
    }
    setReminderDueAt('');
    setActiveReminderDays(null);
  }, [open, initialReason]);

  const handleSelectReminderPreset = (days: number | null) => {
    setActiveReminderDays(days);
    if (days === null) {
      setReminderDueAt('');
    } else {
      setReminderDueAt(buildFollowUpDueDate(new Date(), days));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const note = customNote.trim();
    const combinedNote =
      selectedPreset && note
        ? `${selectedPreset} — ${note}`
        : selectedPreset || note || '';
    const dueAt = reminderDueAt.trim() || null;
    setSubmitting(true);
    try {
      await onConfirm(combinedNote.slice(0, 300), dueAt);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Премести в „Пасивен“"
      subtitle={`Запазете потенциален клиент в изчакване за ${companyName} без да го маркирате като загубен.`}
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Причина за изчакване (по избор)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {PASSIVE_REASON_PRESETS.map((reason) => {
              const active = selectedPreset === reason;
              return (
                <button
                  key={reason}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedPreset(active ? '' : reason)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F37321]/70 ${
                    active
                      ? 'border-slate-700 bg-slate-700 text-white dark:border-slate-200 dark:bg-slate-200 dark:text-slate-900'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  {reason}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label
            htmlFor="passive-reason-note"
            className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
          >
            Бележка (по избор)
          </label>
          <textarea
            id="passive-reason-note"
            rows={2}
            maxLength={240}
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            placeholder="Напр. Ще купува парцел през пролетта, да се чуем отново..."
            className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 shadow-2xs transition-colors focus-visible:border-[#F37321] focus-visible:ring-2 focus-visible:ring-[#F37321]/25 focus-visible:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
          />
        </div>

        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-slate-900/60">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            <CalendarClock className="h-4 w-4 shrink-0 text-[#F37321]" aria-hidden="true" />
            <span>Напомняне за повторно обаждане (по избор)</span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {REMINDER_PRESETS.map((preset) => {
              const active =
                preset.days === null
                  ? !reminderDueAt
                  : activeReminderDays === preset.days && Boolean(reminderDueAt);
              return (
                <button
                  key={preset.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectReminderPreset(preset.days)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F37321]/70 ${
                    active
                      ? 'border-[#F37321] bg-[#111827] text-[#F37321] dark:bg-[#F37321] dark:text-[#111827]'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <Input
              id="passive-reminder-due"
              type="datetime-local"
              aria-label="Дата и час на напомнянето"
              value={reminderDueAt}
              onChange={(e) => {
                setReminderDueAt(e.target.value);
                setActiveReminderDays(null);
              }}
              className="flex-1"
            />
            {reminderDueAt && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Изчисти датата за напомняне"
                onClick={() => {
                  setReminderDueAt('');
                  setActiveReminderDays(null);
                }}
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
          {reminderDueAt && (
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Ще се създаде автоматична задача за проследяване за избраната дата.
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose}>
            Отказ
          </Button>
          <Button type="submit" variant="dark" disabled={submitting}>
            <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Запази като пасивен</span>
          </Button>
        </div>
      </form>
    </Modal>
  );
}
