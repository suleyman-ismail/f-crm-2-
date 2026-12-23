import type { CurrencyCode, LogisticsPayment, PricingItem } from '@/types/crm';

export function convertToEur(
  amount: number,
  currency: CurrencyCode,
  fxUsdToEur: number,
  fxTryToEur: number,
): number {
  if (!Number.isFinite(amount)) return 0;
  if (currency === 'EUR') return amount;
  if (currency === 'USD') return amount * fxUsdToEur;
  return amount * fxTryToEur;
}

export interface PricingSummary {
  totalSellEur: number;
  totalCostEur: number | null;
  netProfitEur: number | null;
  marginPercent: number | null;
}

export function calculatePricingSummary(
  items: PricingItem[],
  includeCosts: boolean,
): PricingSummary {
  let totalSellEur = 0;
  let totalCostEur = 0;

  for (const item of items) {
    const qty = Number(item.quantity) || 0;
    const fxUsd = Number.isFinite(Number(item.fxUsdToEur)) && Number(item.fxUsdToEur) > 0 ? Number(item.fxUsdToEur) : 0;
    const fxTry = Number.isFinite(Number(item.fxTryToEur)) && Number(item.fxTryToEur) > 0 ? Number(item.fxTryToEur) : 0;
    totalSellEur += convertToEur(item.sellPrice * qty, item.sellCurrency, fxUsd, fxTry);

    if (includeCosts && typeof item.costPrice === 'number' && item.costCurrency) {
      totalCostEur += convertToEur(item.costPrice * qty, item.costCurrency, fxUsd, fxTry);
    }
  }

  if (!includeCosts) {
    return {
      totalSellEur: round2(totalSellEur),
      totalCostEur: null,
      netProfitEur: null,
      marginPercent: null,
    };
  }

  const netProfitEur = totalSellEur - totalCostEur;
  const marginPercent = totalSellEur > 0 ? (netProfitEur / totalSellEur) * 100 : 0;

  return {
    totalSellEur: round2(totalSellEur),
    totalCostEur: round2(totalCostEur),
    netProfitEur: round2(netProfitEur),
    marginPercent: round2(marginPercent),
  };
}

export interface PaymentSummary {
  totalPlannedEur: number;
  totalPaidEur: number;
  remainingEur: number;
  paidPercent: number;
}

export function calculatePaymentSummary(
  logistics: LogisticsPayment | undefined,
  fallbackTotalEur: number,
): PaymentSummary {
  if (!logistics || logistics.milestones.length === 0) {
    return {
      totalPlannedEur: round2(fallbackTotalEur),
      totalPaidEur: 0,
      remainingEur: round2(fallbackTotalEur),
      paidPercent: 0,
    };
  }
  const totalPlanned = logistics.milestones.reduce((acc, m) => acc + (Number(m.amountEur) || 0), 0);
  const totalPaid = logistics.milestones
    .filter((m) => m.paid)
    .reduce((acc, m) => acc + (Number(m.amountEur) || 0), 0);
  const base = totalPlanned > 0 ? totalPlanned : fallbackTotalEur;
  const remaining = Math.max(0, base - totalPaid);
  const paidPercent = base > 0 ? Math.min(100, (totalPaid / base) * 100) : 0;
  return {
    totalPlannedEur: round2(base),
    totalPaidEur: round2(totalPaid),
    remainingEur: round2(remaining),
    paidPercent: round2(paidPercent),
  };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatMoney(amount: number, currency: CurrencyCode = 'EUR'): string {
  const symbol = currency === 'EUR' ? '€' : currency === 'USD' ? '$' : '₺';
  return `${symbol}${amount.toLocaleString('bg-BG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function normalizePhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) return `90${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string, text?: string): string {
  const clean = normalizePhoneForWhatsApp(phone);
  if (!clean) return 'https://wa.me/';
  const base = `https://wa.me/${clean}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
