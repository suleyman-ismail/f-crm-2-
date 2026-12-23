import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpenText,
  Building2,
  CheckSquare,
  FileText,
  Search,
  X,
} from 'lucide-react';
import { lockBodyScroll } from '@/domain/bodyScrollLock';
import { getStageDef } from '@/domain/constants';
import { useCrmStore } from '@/store/useCrmStore';

interface SearchResultItem {
  id: string;
  category: 'Клиент' | 'Задача' | 'Бележка / Документ' | 'Управленски дневник';
  title: string;
  subtitle: string;
  onSelect: () => void;
}

function normTr(s: string): string {
  return s.toLocaleLowerCase('bg-BG').trim();
}

export function QuickSearchModal() {
  const open = useCrmStore((s) => s.quickSearchOpen);
  const setOpen = useCrmStore((s) => s.setQuickSearchOpen);
  const customers = useCrmStore((s) => s.customers);
  const tasks = useCrmStore((s) => s.tasks);
  const workspaceItems = useCrmStore((s) => s.workspaceItems);
  const managementJournal = useCrmStore((s) => s.managementJournal);
  const users = useCrmStore((s) => s.users);
  const openCustomer = useCrmStore((s) => s.openCustomer);
  const setActiveTab = useCrmStore((s) => s.setActiveTab);

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setSelectedIndex(0);
      return;
    }
    const releaseScrollLock = lockBodyScroll();
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => {
      releaseScrollLock();
      window.clearTimeout(t);
    };
  }, [open]);

  const customerMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of customers) map.set(c.id, c.companyName);
    return map;
  }, [customers]);

  const userMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of users) map.set(u.id, u.fullName);
    return map;
  }, [users]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = normTr(query);
    const items: SearchResultItem[] = [];

    // Customers (pinned first when query is empty)
    const orderedCustomers = q
      ? customers
      : [...customers].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
    for (const c of orderedCustomers) {
      const stage = getStageDef(c.stage).label;
      const hay = normTr(
        `${c.companyName} ${c.contactName} ${c.country} ${c.city} ${c.phone} ${c.email} ${stage}`,
      );
      if (!q || hay.includes(q)) {
        items.push({
          id: `cus:${c.id}`,
          category: 'Клиент',
          title: c.pinned ? `📌 ${c.companyName}` : c.companyName,
          subtitle: `${c.country}${c.city ? ` / ${c.city}` : ''} · ${stage}`,
          onSelect: () => openCustomer(c.id),
        });
      }
      if (items.length >= 8 && !q) break;
    }

    if (q) {
      // Tasks
      for (const t of tasks) {
        const assignee = userMap.get(t.assignedTo) ?? '';
        const company = t.customerId ? customerMap.get(t.customerId) ?? '' : '';
        const hay = normTr(`${t.title} ${t.notes} ${assignee} ${company}`);
        if (hay.includes(q)) {
          items.push({
            id: `tsk:${t.id}`,
            category: 'Задача',
            title: t.title,
            subtitle: `${company ? `${company} · ` : ''}${assignee || 'Общо'}${t.completed ? ' · Завършена' : ''}`,
            onSelect: () => {
              if (t.customerId) {
                openCustomer(t.customerId, false, 'tasks');
              } else {
                setOpen(false);
                setActiveTab('tasks');
              }
            },
          });
        }
      }

      // Workspace Notes & Files
      for (const w of workspaceItems) {
        const company = customerMap.get(w.customerId) ?? '';
        const hay = normTr(`${w.title} ${w.content} ${w.fileName} ${company}`);
        if (hay.includes(q)) {
          const targetTab =
            w.bucket === 'client_file'
              ? 'client_files'
              : w.bucket === 'our_doc'
                ? 'our_docs'
                : 'notes';
          items.push({
            id: `wrk:${w.id}`,
            category: 'Бележка / Документ',
            title: w.title || w.fileName,
            subtitle: `${company || 'Клиент'}${w.fileName ? ` · ${w.fileName}` : ''}`,
            onSelect: () => openCustomer(w.customerId, false, targetTab),
          });
        }
      }

      // Management Journal
      for (const j of managementJournal) {
        const decText = j.decisions.map((d) => d.text).join(' ');
        const hay = normTr(`${j.title} ${j.summary} ${j.milestoneTag} ${decText}`);
        if (hay.includes(q)) {
          items.push({
            id: `jrn:${j.id}`,
            category: 'Управленски дневник',
            title: j.title,
            subtitle: `${j.date}${j.milestoneTag ? ` · ${j.milestoneTag}` : ''}`,
            onSelect: () => {
              setOpen(false);
              setActiveTab('journal');
            },
          });
        }
      }
    }

    return items.slice(0, 18);
  }, [
    query,
    customers,
    tasks,
    workspaceItems,
    managementJournal,
    customerMap,
    userMap,
    openCustomer,
    setActiveTab,
    setOpen,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (results.length > 0 ? (i + 1) % results.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) =>
        results.length > 0 ? (i - 1 + results.length) % results.length : 0,
      );
      return;
    }
    if (e.key === 'Enter' && results[selectedIndex]) {
      e.preventDefault();
      results[selectedIndex].onSelect();
    }
  };

  const renderCategoryIcon = (cat: SearchResultItem['category']) => {
    if (cat === 'Клиент') return <Building2 className="h-4 w-4 text-[#F37321]" />;
    if (cat === 'Задача') return <CheckSquare className="h-4 w-4 text-sky-500" />;
    if (cat === 'Бележка / Документ') return <FileText className="h-4 w-4 text-emerald-500" />;
    return <BookOpenText className="h-4 w-4 text-violet-500" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-3 pt-16 backdrop-blur-[2px] sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-label="Бързо търсене"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <Search className="h-4 w-4 shrink-0 text-[#F37321]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Търси клиент, държава, задача, DWG файл или протокол..."
            aria-label="Търси клиент, задача, бележка или протокол"
            className="w-full bg-transparent text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-white dark:placeholder:text-zinc-500"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Затвори търсенето"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <p className="py-10 text-center text-xs text-zinc-500">
              {query.trim()
                ? `Няма намерени записи за "${query}".`
                : 'Все още няма записи; можете да започнете с добавяне на нов клиент.'}
            </p>
          ) : (
            <ul className="space-y-1" role="listbox" aria-label="Резултати от търсенето">
              {results.map((item, idx) => {
                const active = idx === selectedIndex;
                return (
                  <li key={item.id} role="option" aria-selected={active}>
                    <button
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={item.onSelect}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start transition ${
                        active
                          ? 'bg-[#F37321]/15 text-zinc-950 dark:bg-[#F37321]/20 dark:text-white'
                          : 'text-zinc-800 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900'
                      }`}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-900">
                        {renderCategoryIcon(item.category)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold">{item.title}</p>
                        <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                          {item.subtitle}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-md bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {item.category}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-zinc-100 bg-zinc-50 px-4 py-2 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/60">
          <span>↑↓ навигация · Enter отваря · Esc затваря</span>
          <span>{results.length} резултата</span>
        </div>
      </div>
    </div>
  );
}
