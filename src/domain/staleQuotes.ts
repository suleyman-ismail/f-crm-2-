import type { ActivityLog, Customer, CustomerMessage, WorkspaceItem } from '@/types/crm';

export const STALE_QUOTE_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface StaleQuoteItem {
  customer: Customer;
  lastActivityAt: string;
  daysSilent: number;
}

function toValidMs(iso: string | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function findStaleQuoteCustomers(params: {
  customers: Customer[];
  activityLogs: ActivityLog[];
  customerMessages: CustomerMessage[];
  workspaceItems: WorkspaceItem[];
  now?: Date;
  thresholdDays?: number;
}): StaleQuoteItem[] {
  const {
    customers,
    activityLogs,
    customerMessages,
    workspaceItems,
    now = new Date(),
    thresholdDays = STALE_QUOTE_DAYS,
  } = params;

  const nowMs = now.getTime();
  const quoteSentCustomers = customers.filter((c) => c.stage === 'quote_sent');
  if (quoteSentCustomers.length === 0) return [];

  const latestByCustomer = new Map<string, number>();
  for (const c of quoteSentCustomers) {
    latestByCustomer.set(c.id, Math.max(toValidMs(c.updatedAt), toValidMs(c.createdAt)));
  }

  const bump = (customerId: string, iso: string | undefined) => {
    const prev = latestByCustomer.get(customerId);
    if (prev === undefined) return;
    const ms = toValidMs(iso);
    if (ms > prev) latestByCustomer.set(customerId, ms);
  };

  for (const log of activityLogs) bump(log.customerId, log.createdAt);
  for (const msg of customerMessages) bump(msg.customerId, msg.createdAt);
  for (const item of workspaceItems) bump(item.customerId, item.updatedAt || item.createdAt);

  const stale: StaleQuoteItem[] = [];
  for (const customer of quoteSentCustomers) {
    const lastMs = latestByCustomer.get(customer.id) ?? 0;
    if (lastMs <= 0) continue;
    const diffMs = nowMs - lastMs;
    const daysSilent = Math.floor(diffMs / DAY_MS);
    if (daysSilent >= thresholdDays) {
      stale.push({
        customer,
        lastActivityAt: new Date(lastMs).toISOString(),
        daysSilent,
      });
    }
  }

  return stale.sort((a, b) => {
    if (b.daysSilent !== a.daysSilent) return b.daysSilent - a.daysSilent;
    return a.lastActivityAt.localeCompare(b.lastActivityAt);
  });
}
