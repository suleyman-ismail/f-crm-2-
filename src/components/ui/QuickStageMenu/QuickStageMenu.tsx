import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { Check, ChevronDown, FileX2, PauseCircle, Tag, UserX } from 'lucide-react';
import { getStageDef } from '@/domain/constants';
import { getActivePipelineStages } from '@/domain/stages';
import type { Customer, CustomerStage, LostCustomerStage } from '@/types/crm';

interface QuickStageMenuProps {
  customer: Customer;
  writable: boolean;
  labelVariant?: 'full' | 'short';
  align?: 'start' | 'end' | 'responsive';
  onSelectStage: (stage: CustomerStage) => void;
  onSelectPassive?: () => void;
  onSelectLost: (lossType: LostCustomerStage) => void;
}

export function QuickStageMenu({
  customer,
  writable,
  labelVariant = 'short',
  align = 'responsive',
  onSelectStage,
  onSelectPassive,
  onSelectLost,
}: QuickStageMenuProps) {
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const currentDef = getStageDef(customer.stage);
  const activeStages = getActivePipelineStages(customer.includesInstallation);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const displayLabel = labelVariant === 'full' ? currentDef.label : currentDef.shortLabel;

  if (!writable) {
    return (
      <span
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${currentDef.badgeClass}`}
      >
        <Tag
          aria-hidden="true"
          className="h-3 w-3 shrink-0"
          style={{ color: currentDef.dotColor, fill: `${currentDef.dotColor}2e` }}
        />
        <span>{displayLabel}</span>
      </span>
    );
  }

  const alignClass =
    align === 'start'
      ? 'start-0'
      : align === 'end'
        ? 'end-0'
        : 'start-0 sm:start-auto sm:end-0';
  const verticalClass = openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5';

  const handleToggle = (e: ReactMouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (open) {
      setOpen(false);
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect && typeof window !== 'undefined' && window.innerHeight > 0) {
      const bottomNavReserve = window.innerWidth < 1024 ? 76 : 16;
      const spaceBelow = window.innerHeight - rect.bottom - bottomNavReserve;
      const spaceAbove = rect.top - 72;
      const estimatedMenuHeight = 320;
      setOpenUpward(spaceBelow < estimatedMenuHeight && spaceAbove > spaceBelow);
    } else {
      setOpenUpward(false);
    }
    setOpen(true);
  };

  return (
    <div ref={containerRef} className={`relative shrink-0 ${open ? 'z-40' : ''}`}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Смени етапа на ${customer.companyName} (${currentDef.label})`}
        onClick={handleToggle}
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap transition ring-offset-1 hover:ring-2 hover:ring-[#F37321]/60 focus-visible:outline-2 focus-visible:outline-[#F37321] ${currentDef.badgeClass}`}
      >
        <Tag
          aria-hidden="true"
          className="h-3 w-3 shrink-0"
          style={{ color: currentDef.dotColor, fill: `${currentDef.dotColor}2e` }}
        />
        <span>{displayLabel}</span>
        <ChevronDown className={`h-3 w-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          data-placement={openUpward ? 'top' : 'bottom'}
          aria-label={`Меню за етапи на ${customer.companyName}`}
          onClick={(e) => e.stopPropagation()}
          className={`absolute ${alignClass} ${verticalClass} z-40 w-56 max-w-[calc(100vw-2rem)] rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900`}
        >
          <div className="max-h-56 space-y-0.5 overflow-y-auto">
            {activeStages.map((st) => {
              const isCurrent = customer.stage === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    if (!isCurrent) onSelectStage(st.id);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold transition ${
                    isCurrent
                      ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-white'
                      : 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/70'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: st.dotColor }}
                    />
                    <span className="truncate">{st.label}</span>
                  </span>
                  {isCurrent && <Check className="h-3.5 w-3.5 shrink-0 text-[#F37321]" />}
                </button>
              );
            })}
          </div>

          <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />

          <div className="space-y-0.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                if (onSelectPassive) {
                  onSelectPassive();
                } else if (customer.stage !== 'passive') {
                  onSelectStage('passive');
                }
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/80"
            >
              <PauseCircle className="h-3.5 w-3.5 shrink-0" />
              <span>Пасивен (в изчакване)...</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onSelectLost('lost_customer');
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/50"
            >
              <UserX className="h-3.5 w-3.5 shrink-0" />
              <span>Загубен клиент...</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onSelectLost('lost_quote');
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/50"
            >
              <FileX2 className="h-3.5 w-3.5 shrink-0" />
              <span>Загубена оферта...</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
