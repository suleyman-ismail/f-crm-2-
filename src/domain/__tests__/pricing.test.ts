import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppUrl,
  calculatePaymentSummary,
  calculatePricingSummary,
  convertToEur,
} from '@/domain/pricing';
import { pricingItemInputSchema } from '@/schemas/crmSchemas';
import type { LogisticsPayment, PricingItem } from '@/types/crm';

describe('Pricing & Multi-Currency Domain', () => {
  const sampleItems: PricingItem[] = [
    {
      id: 'p1',
      customerId: 'c1',
      itemName: '100mm Fibercement + EPS Wall Panel',
      unit: 'm²',
      quantity: 200,
      supplierName: 'Factory A',
      costPrice: 1000,
      costCurrency: 'TRY',
      sellPrice: 45,
      sellCurrency: 'EUR',
      fxUsdToEur: 0.92,
      fxTryToEur: 0.027,
      notes: '',
      updatedAt: '2026-12-21T00:00:00Z',
    },
    {
      id: 'p2',
      customerId: 'c1',
      itemName: 'Flat-Pack Container 20ft',
      unit: 'adet',
      quantity: 4,
      supplierName: 'Factory B',
      costPrice: 2000,
      costCurrency: 'USD',
      sellPrice: 3000,
      sellCurrency: 'USD',
      fxUsdToEur: 0.92,
      fxTryToEur: 0.027,
      notes: '',
      updatedAt: '2026-12-21T00:00:00Z',
    },
  ];

  it('converts EUR, USD and TRY accurately to EUR', () => {
    expect(convertToEur(100, 'EUR', 0.92, 0.027)).toBe(100);
    expect(convertToEur(100, 'USD', 0.92, 0.027)).toBeCloseTo(92, 4);
    expect(convertToEur(1000, 'TRY', 0.92, 0.027)).toBeCloseTo(27, 4);
  });

  it('computes sell, cost, net profit and margin when authorized', () => {
    const res = calculatePricingSummary(sampleItems, true);
    // Sell: 200*45 = 9000 EUR + 4*3000*0.92 = 11040 EUR => 20040 EUR
    // Cost: 200*1000*0.027 = 5400 EUR + 4*2000*0.92 = 7360 EUR => 12760 EUR
    expect(res.totalSellEur).toBe(20040);
    expect(res.totalCostEur).toBe(12760);
    expect(res.netProfitEur).toBe(7280);
    expect(res.marginPercent).toBeCloseTo(36.33, 2);
  });

  it('strips cost & profit completely when unauthorized', () => {
    const res = calculatePricingSummary(sampleItems, false);
    expect(res.totalSellEur).toBe(20040);
    expect(res.totalCostEur).toBeNull();
    expect(res.netProfitEur).toBeNull();
    expect(res.marginPercent).toBeNull();
  });

  it('calculates payment milestone progress', () => {
    const log: LogisticsPayment = {
      id: 'l1',
      customerId: 'c1',
      logisticsOwner: 'customer',
      incoterms: 'EXW',
      container40hcCount: 2,
      truckCount: 0,
      destinationPort: 'Hamburg',
      leadTimeDays: 21,
      notes: '',
      updatedAt: '',
      milestones: [
        { id: '1', label: 'Kapora', percentage: 50, amountEur: 10000, dueDate: '', paid: true, paidAt: '2026-12-21' },
        { id: '2', label: 'Sevkiyat', percentage: 50, amountEur: 10000, dueDate: '', paid: false, paidAt: '' },
      ],
    };
    const pay = calculatePaymentSummary(log, 20000);
    expect(pay.totalPaidEur).toBe(10000);
    expect(pay.remainingEur).toBe(10000);
    expect(pay.paidPercent).toBe(50);
  });

  it('normalizes Turkish and international numbers for WhatsApp links', () => {
    expect(buildWhatsAppUrl('+49 170 555 1234')).toBe('https://wa.me/491705551234');
    expect(buildWhatsAppUrl('0546 842 47 27')).toBe('https://wa.me/905468424727');
    expect(buildWhatsAppUrl('00359 88 123 4567')).toBe('https://wa.me/359881234567');
  });

  it('requires manual FX rate for USD/TRY items without hardcoded defaults', () => {
    const eurOk = pricingItemInputSchema.safeParse({
      customerId: 'cus_1',
      itemName: 'Panel',
      quantity: 10,
      sellPrice: 50,
      sellCurrency: 'EUR',
    });
    expect(eurOk.success).toBe(true);
    if (eurOk.success) {
      expect(eurOk.data.fxUsdToEur).toBe(0);
      expect(eurOk.data.fxTryToEur).toBe(0);
    }

    const usdMissing = pricingItemInputSchema.safeParse({
      customerId: 'cus_1',
      itemName: 'Konteyner',
      quantity: 2,
      sellPrice: 3000,
      sellCurrency: 'USD',
    });
    expect(usdMissing.success).toBe(false);

    const tryProvided = pricingItemInputSchema.safeParse({
      customerId: 'cus_1',
      itemName: 'Panel',
      quantity: 50,
      sellPrice: 1200,
      sellCurrency: 'TRY',
      fxTryToEur: 0.025,
    });
    expect(tryProvided.success).toBe(true);
  });
});
