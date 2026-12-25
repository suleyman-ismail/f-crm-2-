import { useEffect, useMemo, useRef, useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
} from '@tanstack/react-table';
import { ArrowUpDown, Columns3 } from 'lucide-react';
import { Badge } from '@/components/ui/Badge/Badge';
import { Button } from '@/components/ui/Button/Button';
import { getStageDef } from '@/domain/constants';
import { isLostStage, isPassiveStage } from '@/domain/stages';
import type { Customer, CustomerStage } from '@/types/crm';

function getTableStageStripe(stage: CustomerStage): string {
  if (isLostStage(stage)) return '#E11D48';
  if (isPassiveStage(stage)) return '#64748B';
  switch (stage) {
    case 'new_lead':
      return '#0EA5E9';
    case 'quote_preparing':
    case 'quote_sent':
      return '#F37321';
    case 'accepted':
    case 'completed':
      return '#10B981';
    case 'in_production':
      return '#8B5CF6';
    case 'delivered':
    case 'in_installation':
      return '#14B8A6';
    default:
      return '#D4D4D8';
  }
}

interface CustomersDataTableProps {
  customers: Customer[];
  onOpenCustomer: (customerId: string) => void;
}

const COLUMN_LABELS: Record<string, string> = {
  companyName: 'Фирма',
  contactName: 'Контакт',
  country: 'Държава / Град',
  stage: 'Етап',
  updatedAt: 'Последна промяна',
};

export function CustomersDataTable({ customers, onOpenCustomer }: CustomersDataTableProps) {
  const [sorting, setSorting] = useState<SortingState>([{ id: 'updatedAt', desc: true }]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [columnsOpen, setColumnsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!columnsOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setColumnsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setColumnsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [columnsOpen]);

  const columns = useMemo<ColumnDef<Customer>[]>(
    () => [
      {
        accessorKey: 'companyName',
        header: 'Фирма',
        enableHiding: false,
        cell: ({ row }) => (
          <div className="min-w-[160px]">
            <p className="truncate font-bold text-zinc-900 dark:text-white">
              {row.original.companyName}
            </p>
            {row.original.phone && (
              <p className="truncate text-[11px] font-normal text-zinc-500 dark:text-zinc-400">
                {row.original.phone}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'contactName',
        header: 'Контакт',
        cell: ({ row }) => (
          <span className="text-zinc-700 dark:text-zinc-300">
            {row.original.contactName || '—'}
          </span>
        ),
      },
      {
        accessorKey: 'country',
        header: 'Държава / Град',
        cell: ({ row }) => {
          const loc = [row.original.city, row.original.country].filter(Boolean).join(', ');
          return <span className="text-zinc-700 dark:text-zinc-300">{loc || '—'}</span>;
        },
      },
      {
        accessorKey: 'stage',
        header: 'Етап',
        cell: ({ row }) => {
          const st = getStageDef(row.original.stage);
          const variant = isLostStage(row.original.stage)
            ? 'destructive'
            : isPassiveStage(row.original.stage)
              ? 'passive'
              : 'default';
          return (
            <Badge variant={variant} className={variant === 'default' ? st.badgeClass : undefined}>
              {st.shortLabel}
            </Badge>
          );
        },
      },
      {
        accessorKey: 'updatedAt',
        header: 'Последна промяна',
        cell: ({ row }) => {
          const raw = row.original.updatedAt;
          const dateLabel = raw ? new Date(raw).toLocaleDateString('bg-BG') : '—';
          return (
            <span className="whitespace-nowrap text-[11px] text-zinc-500 dark:text-zinc-400">
              {dateLabel}
            </span>
          );
        },
      },
    ],
    [],
  );

  const table = useReactTable({
    data: customers,
    columns,
    state: { sorting, columnVisibility },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="fcrm-card rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-2xl border-b border-zinc-200 px-3.5 py-2.5 dark:border-zinc-800">
        <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
          {table.getRowModel().rows.length} записа · Натиснете заглавие за сортиране
        </p>

        <div ref={menuRef} className="relative">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={columnsOpen}
            aria-label="Избери колони"
            onClick={() => setColumnsOpen((v) => !v)}
          >
            <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Колони</span>
          </Button>

          {columnsOpen && (
            <div
              role="menu"
              aria-label="Видими колони"
              className="absolute end-0 top-full z-40 mt-1.5 w-48 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
            >
              {table
                .getAllLeafColumns()
                .filter((col) => col.getCanHide())
                .map((col) => (
                  <label
                    key={col.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    <input
                      type="checkbox"
                      checked={col.getIsVisible()}
                      onChange={col.getToggleVisibilityHandler()}
                      className="h-3.5 w-3.5 accent-[#F37321]"
                    />
                    <span>{COLUMN_LABELS[col.id] ?? col.id}</span>
                  </label>
                ))}
            </div>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-b-2xl">
        <table className="w-full min-w-[640px] border-collapse text-start text-xs">
          <thead className="bg-zinc-50 dark:bg-zinc-900/70">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="border-b border-zinc-200 dark:border-zinc-800">
                {headerGroup.headers.map((header) => (
                  <th
                    key={header.id}
                    className="px-3.5 py-2.5 text-start text-[11px] font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
                  >
                    <button
                      type="button"
                      onClick={header.column.getToggleSortingHandler()}
                      className="inline-flex items-center gap-1 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-[#F37321] dark:hover:text-white"
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                      <ArrowUpDown className="h-3 w-3 opacity-60" aria-hidden="true" />
                    </button>
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                tabIndex={0}
                onClick={() => onOpenCustomer(row.original.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenCustomer(row.original.id);
                  }
                }}
                style={{ borderInlineStartColor: getTableStageStripe(row.original.stage) }}
                className="cursor-pointer border-b border-s-[3px] border-b-zinc-100 transition-colors odd:bg-white even:bg-zinc-50/75 last:border-b-0 hover:bg-[#F37321]/[0.06] focus-visible:bg-[#F37321]/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#F37321] dark:border-b-slate-800/70 dark:odd:bg-[#181E29] dark:even:bg-[#1F2735]/85 dark:hover:bg-[#F37321]/10"
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-3.5 py-1.5 align-middle">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
