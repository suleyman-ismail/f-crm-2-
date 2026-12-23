import { useEffect, useState, type FormEvent } from 'react';
import { FileX2, UserX } from 'lucide-react';
import { Modal } from '@/components/ui/Modal/Modal';
import { LOSS_REASON_PRESETS, getDefaultLossTypeForStage } from '@/domain/stages';
import type { CustomerStage, LostCustomerStage } from '@/types/crm';

interface LossReasonModalProps {
  open: boolean;
  companyName: string;
  currentStage: CustomerStage;
  initialLossType?: LostCustomerStage;
  initialReason?: string;
  onClose: () => void;
  onConfirm: (lossType: LostCustomerStage, reason: string) => void | Promise<void>;
}

export function LossReasonModal({
  open,
  companyName,
  currentStage,
  initialLossType,
  initialReason = '',
  onClose,
  onConfirm,
}: LossReasonModalProps) {
  const defaultType = initialLossType ?? getDefaultLossTypeForStage(currentStage);
  const [lossType, setLossType] = useState<LostCustomerStage>(defaultType);
  const [selectedPreset, setSelectedPreset] = useState<string>('');
  const [customNote, setCustomNote] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const nextType = initialLossType ?? getDefaultLossTypeForStage(currentStage);
    setLossType(nextType);
    const trimmed = initialReason.trim();
    const presets = LOSS_REASON_PRESETS[nextType];
    if (trimmed && presets.includes(trimmed)) {
      setSelectedPreset(trimmed);
      setCustomNote('');
    } else {
      setSelectedPreset('');
      setCustomNote(trimmed);
    }
  }, [open, currentStage, initialLossType, initialReason]);

  const presets = LOSS_REASON_PRESETS[lossType];

  const handleTypeChange = (next: LostCustomerStage) => {
    setLossType(next);
    if (!LOSS_REASON_PRESETS[next].includes(selectedPreset)) {
      setSelectedPreset('');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const note = customNote.trim();
    const combinedReason =
      selectedPreset && note
        ? `${selectedPreset} — ${note}`
        : selectedPreset || note || '';
    setSubmitting(true);
    try {
      await onConfirm(lossType, combinedReason.slice(0, 300));
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Маркирай като загубен"
      subtitle={`Изберете типа и причината за загубата за ${companyName}.`}
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Тип загуба">
          <button
            type="button"
            role="radio"
            aria-checked={lossType === 'lost_customer'}
            onClick={() => handleTypeChange('lost_customer')}
            className={`flex items-start gap-2.5 rounded-xl border p-3 text-start transition ${
              lossType === 'lost_customer'
                ? 'border-rose-500 bg-rose-50 text-rose-950 ring-2 ring-rose-500/30 dark:border-rose-500 dark:bg-rose-950/60 dark:text-rose-100'
                : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
            }`}
          >
            <UserX className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <div className="min-w-0">
              <p className="text-xs font-bold">Загубен клиент</p>
              <p className="mt-0.5 text-[11px] opacity-80">
                Отказа се преди оферта или няма връзка
              </p>
            </div>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={lossType === 'lost_quote'}
            onClick={() => handleTypeChange('lost_quote')}
            className={`flex items-start gap-2.5 rounded-xl border p-3 text-start transition ${
              lossType === 'lost_quote'
                ? 'border-red-600 bg-red-50 text-red-950 ring-2 ring-red-500/30 dark:border-red-500 dark:bg-red-950/60 dark:text-red-100'
                : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
            }`}
          >
            <FileX2 className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <div className="min-w-0">
              <p className="text-xs font-bold">Загубена оферта</p>
              <p className="mt-0.5 text-[11px] opacity-80">
                Поради цена, срок на доставка или конкурент
              </p>
            </div>
          </button>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Бърз избор на причина (по избор)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((reason) => {
              const active = selectedPreset === reason;
              return (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setSelectedPreset(active ? '' : reason)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-rose-600 bg-rose-600 text-white'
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
            htmlFor="loss-reason-note"
            className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
          >
            Допълнително пояснение (по избор)
          </label>
          <textarea
            id="loss-reason-note"
            rows={2}
            maxLength={240}
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            placeholder="Напр. Конкурент предложи 8% по-ниска цена или проектът се отложи за пролетта..."
            className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-rose-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
          >
            Отказ
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-60"
          >
            {lossType === 'lost_customer'
              ? 'Запази като загубен клиент'
              : 'Запази като загубена оферта'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
