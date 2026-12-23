import { useMemo, useState, type FormEvent } from 'react';
import {
  BellRing,
  Building2,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  Plus,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { canWrite } from '@/domain/permissions';
import { useCrmStore } from '@/store/useCrmStore';

type TaskFilter = 'assigned_to_me' | 'assigned_by_me' | 'all';

interface TasksViewProps {
  embedded?: boolean;
}

export function TasksView({ embedded = false }: TasksViewProps) {
  const user = useCrmStore((s) => s.user);
  const users = useCrmStore((s) => s.users);
  const customers = useCrmStore((s) => s.customers);
  const tasks = useCrmStore((s) => s.tasks);
  const saveTask = useCrmStore((s) => s.saveTask);
  const toggleTask = useCrmStore((s) => s.toggleTask);
  const deleteTask = useCrmStore((s) => s.deleteTask);
  const openCustomer = useCrmStore((s) => s.openCustomer);
  const setActiveTab = useCrmStore((s) => s.setActiveTab);

  const writable = canWrite(user);
  const activeUsers = useMemo(() => users.filter((u) => u.active), [users]);

  const [filter, setFilter] = useState<TaskFilter>('assigned_to_me');
  const [showCompleted, setShowCompleted] = useState(false);

  // New task form state
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [assignedTo, setAssignedTo] = useState(() => {
    const firstTeammate = activeUsers.find((u) => u.id !== user?.id);
    return firstTeammate?.id ?? user?.id ?? '';
  });

  const assignedToMeCount = tasks.filter(
    (t) => !t.completed && t.assignedTo === user?.id,
  ).length;
  const assignedByMeCount = tasks.filter(
    (t) => !t.completed && t.createdBy === user?.id && t.assignedTo !== user?.id,
  ).length;
  const allOpenCount = tasks.filter((t) => !t.completed).length;

  const filteredTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (!showCompleted && t.completed) return false;
        if (filter === 'assigned_to_me') return t.assignedTo === user?.id;
        if (filter === 'assigned_by_me') return t.createdBy === user?.id && t.assignedTo !== user?.id;
        return true;
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
        if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt);
        if (a.dueAt) return -1;
        if (b.dueAt) return 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [tasks, filter, showCompleted, user?.id]);

  const assigningToTeammate = Boolean(assignedTo && user && assignedTo !== user.id);

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const targetUserId = assignedTo || user?.id || '';
    await saveTask({
      customerId,
      title: title.trim(),
      notes: notes.trim(),
      dueAt,
      assignedTo: targetUserId,
      notifyUsers: [targetUserId],
    });
    setTitle('');
    setNotes('');
    setDueAt('');
    setCustomerId('');
  };

  return (
    <div className="space-y-4">
      {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-extrabold text-zinc-900 dark:text-white">Задачи</h1>
            <p className="text-xs text-zinc-500">
              Възлагайте задачи на себе си или на колеги; отговорникът получава незабавно известие в приложението и на телефона.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900 lg:hidden">
            <button
              type="button"
              onClick={() => setActiveTab('calendar')}
              className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-zinc-600 dark:text-zinc-400"
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Календар
            </button>
            <button
              type="button"
              className="rounded-lg bg-[#111827] px-3 py-1.5 text-xs font-bold text-[#F37321]"
            >
              Задачи ({allOpenCount})
            </button>
          </div>
        </div>
      )}

      {/* Assign New Task to Team Member Form */}
      {writable && (
        <form
          onSubmit={handleCreateTask}
          className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
              Нова задача / Възлагане на член от екипа
            </h2>
            {assigningToTeammate && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-950 dark:bg-amber-950 dark:text-amber-200">
                <BellRing className="h-3.5 w-3.5" />
                Избраният член от екипа ще получи известие
              </span>
            )}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label htmlFor="tsk-title" className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                Заглавие на задачата *
              </label>
              <input
                id="tsk-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="напр. Изпрати актуализирана оферта за проект София"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="tsk-assignee" className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                На кого да се възложи?
              </label>
              <select
                id="tsk-assignee"
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-950"
              >
                {activeUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} {u.id === user?.id ? '(Аз)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="tsk-due" className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                Дата и час (по избор)
              </label>
              <input
                id="tsk-due"
                type="datetime-local"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              />
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label htmlFor="tsk-cus" className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                Свързан клиент (по избор)
              </label>
              <select
                id="tsk-cus"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="">Обща екипна задача</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName} ({c.country})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-5">
              <label htmlFor="tsk-notes" className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                Описание / Бележка
              </label>
              <input
                id="tsk-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Допълнителна информация или приоритет..."
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              />
            </div>

            <div className="flex items-end sm:col-span-3">
              <button
                type="submit"
                className="kcrm-orange-btn flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs"
              >
                <Plus className="h-4 w-4" />
                {assigningToTeammate ? 'Възложи и уведоми' : 'Запази задачата'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid w-full grid-cols-3 rounded-xl border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900 sm:inline-flex sm:w-auto">
          {(
            [
              { id: 'assigned_to_me', label: `Към мен (${assignedToMeCount})`, fullLabel: `Възложени на мен (${assignedToMeCount})` },
              { id: 'assigned_by_me', label: `От мен (${assignedByMeCount})`, fullLabel: `Възложени от мен (${assignedByMeCount})` },
              { id: 'all', label: `Целият екип (${allOpenCount})`, fullLabel: `Целият екип (${allOpenCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`whitespace-nowrap rounded-lg px-2 py-1.5 text-[11px] font-bold transition sm:px-3 sm:text-xs ${
                filter === tab.id
                  ? 'bg-[#111827] text-[#F37321]'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              <span className="sm:hidden">{tab.label}</span>
              <span className="hidden sm:inline">{tab.fullLabel}</span>
            </button>
          ))}
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-zinc-600 dark:text-zinc-400">
          <input
            type="checkbox"
            checked={showCompleted}
            onChange={(e) => setShowCompleted(e.target.checked)}
            className="accent-[#F37321]"
          />
          Покажи завършените
        </label>
      </div>

      {/* Tasks List */}
      <div className="space-y-2">
        {filteredTasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 bg-white py-12 text-center dark:border-zinc-700 dark:bg-zinc-900">
            <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
              Няма чакащи задачи в този изглед.
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              От формата по-горе можете да възложите нова задача на себе си или на колега.
            </p>
          </div>
        ) : (
          filteredTasks.map((task) => {
            const owner = users.find((u) => u.id === task.assignedTo);
            const creator = users.find((u) => u.id === task.createdBy);
            const customer = task.customerId
              ? customers.find((c) => c.id === task.customerId)
              : undefined;
            const canDelete =
              writable &&
              (user?.role === 'SUPER_ADMIN' ||
                user?.role === 'ADMIN' ||
                task.createdBy === user?.id ||
                task.assignedTo === user?.id);

            return (
              <div
                key={task.id}
                className={`flex items-start justify-between gap-3 rounded-2xl border bg-white p-4 shadow-xs transition dark:bg-zinc-900 ${
                  task.completed
                    ? 'border-zinc-200 opacity-60 dark:border-zinc-800'
                    : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <button
                    type="button"
                    disabled={!writable}
                    onClick={() => void toggleTask(task.id, !task.completed)}
                    aria-label={task.completed ? 'Отвори задачата отново' : 'Отбележи задачата като завършена'}
                    className="mt-0.5 shrink-0"
                  >
                    {task.completed ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <Circle className="h-5 w-5 text-zinc-400 hover:text-[#F37321]" />
                    )}
                  </button>

                  <div className="min-w-0">
                    <p
                      className={`text-sm font-bold ${
                        task.completed ? 'line-through text-zinc-500' : 'text-zinc-900 dark:text-white'
                      }`}
                    >
                      {task.title}
                    </p>
                    {task.notes && (
                      <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">{task.notes}</p>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                      {owner && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 font-semibold text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                          <UserCheck className="h-3 w-3 text-[#F37321]" />
                          Отговорник: {owner.fullName}
                        </span>
                      )}
                      {creator && creator.id !== task.assignedTo && (
                        <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                          Възложил: {creator.fullName}
                        </span>
                      )}
                      {task.dueAt && (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-800 dark:text-amber-300">
                          <Clock className="h-3 w-3" />
                          {task.dueAt.replace('T', ' ')}
                        </span>
                      )}
                      {customer && (
                        <button
                          type="button"
                          onClick={() => openCustomer(customer.id, false, 'tasks')}
                          className="kcrm-orange-text inline-flex items-center gap-1 font-semibold hover:underline"
                        >
                          <Building2 className="h-3 w-3" />
                          {customer.companyName}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {canDelete && (
                  <button
                    type="button"
                    onClick={() => void deleteTask(task.id)}
                    aria-label="Изтрий задачата"
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-100 hover:text-rose-700 dark:hover:bg-rose-950/60"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
