import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Flag,
  Milestone,
  Pin,
  PinOff,
  Plus,
  Trash2,
} from 'lucide-react';
import { CARD_COLORS } from '@/domain/constants';
import { canWrite } from '@/domain/permissions';
import { ColorPicker } from '@/components/ui/ColorPicker/ColorPicker';
import { Modal } from '@/components/ui/Modal/Modal';
import { useCrmStore } from '@/store/useCrmStore';
import type {
  CardColor,
  DecisionStatus,
  JournalDecision,
  ManagementJournalEntry,
} from '@/types/crm';

export function JournalView() {
  const user = useCrmStore((s) => s.user);
  const users = useCrmStore((s) => s.users);
  const entries = useCrmStore((s) => s.managementJournal);
  const saveJournalEntry = useCrmStore((s) => s.saveJournalEntry);
  const deleteJournalEntry = useCrmStore((s) => s.deleteJournalEntry);

  const writable = canWrite(user);
  const [viewMode, setViewMode] = useState<'records' | 'timeline'>('records');
  const [modalOpen, setModalOpen] = useState(false);

  // Form state
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [attendees, setAttendees] = useState<string[]>([]);
  const [decisions, setDecisions] = useState<JournalDecision[]>([]);
  const [draftDecision, setDraftDecision] = useState('');
  const [draftOwner, setDraftOwner] = useState(user?.id ?? '');
  const [draftDue, setDraftDue] = useState('');
  const [isMilestone, setIsMilestone] = useState(false);
  const [milestoneTag, setMilestoneTag] = useState('');
  const [pinned, setPinned] = useState(false);
  const [color, setColor] = useState<CardColor>('white');

  const sorted = useMemo(() => {
    return [...entries].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.date.localeCompare(a.date);
    });
  }, [entries]);

  const timelineEntries = useMemo(
    () =>
      [...entries]
        .filter((e) => e.isMilestone || e.decisions.length > 0)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [entries],
  );

  const resetForm = () => {
    setEditingId(undefined);
    setDate(new Date().toISOString().slice(0, 10));
    setTitle('');
    setSummary('');
    setAttendees(user ? [user.id] : []);
    setDecisions([]);
    setDraftDecision('');
    setDraftDue('');
    setIsMilestone(false);
    setMilestoneTag('');
    setPinned(false);
    setColor('white');
  };

  const openEdit = (entry: ManagementJournalEntry) => {
    setEditingId(entry.id);
    setDate(entry.date);
    setTitle(entry.title);
    setSummary(entry.summary);
    setAttendees(entry.attendees);
    setDecisions(entry.decisions);
    setIsMilestone(entry.isMilestone);
    setMilestoneTag(entry.milestoneTag);
    setPinned(entry.pinned);
    setColor(entry.color);
    setModalOpen(true);
  };

  const addDraftDecision = () => {
    if (!draftDecision.trim()) return;
    setDecisions((prev) => [
      ...prev,
      {
        id: `dec_${Date.now()}`,
        text: draftDecision.trim(),
        ownerId: draftOwner || user?.id || '',
        dueDate: draftDue,
        status: 'open',
      },
    ]);
    setDraftDecision('');
    setDraftDue('');
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await saveJournalEntry({
      id: editingId,
      date,
      title: title.trim(),
      attendees,
      summary: summary.trim(),
      decisions,
      isMilestone,
      milestoneTag: milestoneTag.trim(),
      pinned,
      color,
    });
    resetForm();
    setModalOpen(false);
  };

  const cycleDecisionStatus = async (entry: ManagementJournalEntry, decId: string) => {
    if (!writable) return;
    const order: DecisionStatus[] = ['open', 'in_progress', 'done'];
    const nextDecisions = entry.decisions.map((d) => {
      if (d.id !== decId) return d;
      const next = order[(order.indexOf(d.status) + 1) % order.length];
      return { ...d, status: next };
    });
    await saveJournalEntry({ ...entry, decisions: nextDecisions });
  };

  const statusBadge = (status: DecisionStatus) => {
    if (status === 'done') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
          <CheckCircle2 className="h-3 w-3" /> Завършено
        </span>
      );
    }
    if (status === 'in_progress') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <Clock className="h-3 w-3" /> В процес
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-zinc-200 px-2 py-0.5 text-[10px] font-bold text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
        <Circle className="h-3 w-3" /> Отворено
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-zinc-900 dark:text-white">
            Управленски дневник
          </h1>
          <p className="text-xs text-zinc-500">
            Протоколи от срещи, взети решения и история на протоколите на компанията.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setViewMode('records')}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${
                viewMode === 'records'
                  ? 'bg-[#111827] text-[#F37321]'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Протоколи ({entries.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('timeline')}
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${
                viewMode === 'timeline'
                  ? 'bg-[#111827] text-[#F37321]'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <Milestone className="h-3.5 w-3.5 shrink-0" />
              История на протоколите
            </button>
          </div>

          {writable && (
            <button
              type="button"
              onClick={() => {
                resetForm();
                setModalOpen(true);
              }}
              className="kcrm-orange-btn inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-xs"
            >
              <Plus className="h-4 w-4 shrink-0 stroke-[2.5]" />
              Ново решение / протокол
            </button>
          )}
        </div>
      </div>

      {viewMode === 'records' ? (
        sorted.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 bg-white py-14 text-center dark:border-zinc-700 dark:bg-zinc-900">
            <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
              Все още няма записи в управленския дневник.
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Записвайте решенията от срещите тук, за да следите изпълнението и историята на компанията.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {sorted.map((entry) => {
              const colorMeta = CARD_COLORS[entry.color] ?? CARD_COLORS.white;
              return (
                <article
                  key={entry.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 shadow-xs ${colorMeta.bgClass} ${colorMeta.borderClass}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-[#111827] px-2 py-0.5 text-[11px] font-bold text-[#F37321]">
                            {entry.date}
                          </span>
                          {entry.isMilestone && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-200 px-2 py-0.5 text-[10px] font-extrabold text-amber-950">
                              <Flag className="h-3 w-3" />
                              {entry.milestoneTag || 'Важен етап'}
                            </span>
                          )}
                        </div>
                        <h2 className="mt-1.5 text-base font-extrabold text-zinc-900 dark:text-white">
                          {entry.title}
                        </h2>
                      </div>

                      {writable && (
                        <button
                          type="button"
                          onClick={() => void saveJournalEntry({ ...entry, pinned: !entry.pinned })}
                          aria-label={entry.pinned ? 'Откачи отгоре' : 'Закачи отгоре'}
                          className={`rounded-lg p-1.5 ${
                            entry.pinned
                              ? 'bg-[#F37321] text-[#111827]'
                              : 'text-zinc-500 hover:bg-black/5'
                          }`}
                        >
                          {entry.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                        </button>
                      )}
                    </div>

                    {entry.summary && (
                      <p className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                        {entry.summary}
                      </p>
                    )}

                    {entry.decisions.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                          Взети решения (кликнете за смяна на статуса)
                        </p>
                        {entry.decisions.map((dec) => {
                          const owner = users.find((u) => u.id === dec.ownerId);
                          return (
                            <button
                              key={dec.id}
                              type="button"
                              onClick={() => void cycleDecisionStatus(entry, dec.id)}
                              className="flex w-full items-start justify-between gap-2 rounded-xl border border-black/10 bg-white/75 p-2.5 text-start text-xs transition hover:border-[#F37321] dark:border-white/10 dark:bg-zinc-950/70"
                            >
                              <div className="min-w-0">
                                <p
                                  className={`font-semibold ${
                                    dec.status === 'done'
                                      ? 'line-through text-zinc-500'
                                      : 'text-zinc-900 dark:text-white'
                                  }`}
                                >
                                  {dec.text}
                                </p>
                                <p className="mt-0.5 text-[11px] text-zinc-500">
                                  {owner ? owner.fullName : 'Екип'}
                                  {dec.dueDate ? ` · Срок: ${dec.dueDate}` : ''}
                                </p>
                              </div>
                              <div className="shrink-0">{statusBadge(dec.status)}</div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {writable && (
                    <div className="mt-4 flex items-center justify-between border-t border-black/5 pt-2.5 dark:border-white/10">
                      <ColorPicker
                        size="sm"
                        value={entry.color}
                        onChange={(c) => void saveJournalEntry({ ...entry, color: c })}
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(entry)}
                          className="rounded-lg px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:bg-black/5 dark:text-zinc-300"
                        >
                          Редактирай
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteJournalEntry(entry.id)}
                          aria-label="Изтрий записа от дневника"
                          className="rounded-lg p-1.5 text-zinc-500 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )
      ) : (
        /* История на протоколите Vertical Milestone Timeline */
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-base font-extrabold text-zinc-900 dark:text-white">
            Flexi Home — История на протоколите
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Хронологичен архив на решения и важни етапи (от най-старите към най-новите).
          </p>

          {timelineEntries.length === 0 ? (
            <p className="py-10 text-center text-xs text-zinc-500">
              Все още няма добавени важни етапи или решения. При създаване на протокол можете да включите &quot;Отбележи като важен етап&quot;.
            </p>
          ) : (
            <ol className="relative mt-6 space-y-6 border-s-2 border-[#F37321] ps-6">
              {timelineEntries.map((item) => {
                const doneCount = item.decisions.filter((d) => d.status === 'done').length;
                return (
                  <li key={item.id} className="relative">
                    <span className="absolute -start-[33px] top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#F37321] ring-4 ring-white dark:ring-zinc-900" />
                    <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-extrabold text-[#C2551E] dark:text-[#F37321]">
                          {item.date}
                        </span>
                        {item.isMilestone && (
                          <span className="rounded-full bg-[#111827] px-2.5 py-0.5 text-[10px] font-bold text-[#F37321]">
                            {item.milestoneTag || 'Важен етап'}
                          </span>
                        )}
                        {item.decisions.length > 0 && (
                          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            {doneCount}/{item.decisions.length} завършени решения
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 text-sm font-bold text-zinc-900 dark:text-white">
                        {item.title}
                      </h3>
                      {item.summary && (
                        <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                          {item.summary}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}

      {/* Create / Edit Journal Entry Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Редактиране на запис в дневника' : 'Нов протокол от среща / Решение'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="jrn-date" className="mb-1 block text-xs font-semibold">
                Дата *
              </label>
              <input
                id="jrn-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="jrn-title" className="mb-1 block text-xs font-semibold">
                Заглавие на срещата / решението *
              </label>
              <input
                id="jrn-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="напр. Ценова и търговска стратегия за 2026 г."
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="jrn-summary" className="mb-1 block text-xs font-semibold">
              Дневен ред и обобщени бележки
            </label>
            <textarea
              id="jrn-summary"
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Основни теми от срещата и текущо състояние..."
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>

          {/* Decisions Builder */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-950 space-y-2.5">
            <p className="text-xs font-bold text-zinc-900 dark:text-white">
              Взети решения и задачи за действие
            </p>
            <div className="grid gap-2 sm:grid-cols-12">
              <input
                type="text"
                value={draftDecision}
                onChange={(e) => setDraftDecision(e.target.value)}
                placeholder="Напишете точка от решението..."
                className="rounded-lg border border-zinc-300 bg-white px-2.5 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900 sm:col-span-6"
              />
              <select
                aria-label="Отговорник за решението"
                value={draftOwner}
                onChange={(e) => setDraftOwner(e.target.value)}
                className="rounded-lg border border-zinc-300 bg-white px-2 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900 sm:col-span-3"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={draftDue}
                onChange={(e) => setDraftDue(e.target.value)}
                aria-label="Крайна дата за решението"
                className="rounded-lg border border-zinc-300 bg-white px-2 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900 sm:col-span-2"
              />
              <button
                type="button"
                onClick={addDraftDecision}
                aria-label="Добави решение"
                className="kcrm-orange-btn flex items-center justify-center rounded-lg px-2 py-2 text-xs sm:col-span-1"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            {decisions.length > 0 && (
              <ul className="space-y-1.5 pt-1">
                {decisions.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs dark:bg-zinc-900"
                  >
                    <span className="font-medium">{d.text}</span>
                    <button
                      type="button"
                      onClick={() => setDecisions((prev) => prev.filter((x) => x.id !== d.id))}
                      aria-label="Премахни решението"
                      className="text-zinc-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={isMilestone}
                onChange={(e) => setIsMilestone(e.target.checked)}
                className="accent-[#F37321]"
              />
              Отбележи като важен етап в историята
            </label>
            {isMilestone && (
              <input
                type="text"
                value={milestoneTag}
                onChange={(e) => setMilestoneTag(e.target.value)}
                placeholder="Етикет (напр. Нова база / Цел 2026)"
                className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <ColorPicker value={color} onChange={setColor} />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold dark:border-zinc-700"
              >
                Отказ
              </button>
              <button type="submit" className="kcrm-orange-btn rounded-xl px-5 py-2 text-xs">
                Запази
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
