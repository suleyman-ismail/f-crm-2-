import { describe, expect, it } from 'vitest';
import {
  buildFollowUpDueDate,
  computeLossAnalytics,
  getActivePipelineStages,
  getDefaultLossTypeForStage,
  getNextActiveStage,
  getReopenStageForLost,
  getReopenStageForPassive,
  getStageStepIndex,
  isActivePipelineStage,
  isLostStage,
  isPassiveStage,
  isWonStage,
} from '@/domain/stages';
import type { Customer } from '@/types/crm';

function makeCustomer(overrides: Partial<Customer>): Customer {
  return {
    id: 'cus_1',
    companyName: 'Test Co',
    contactName: 'Ali',
    phone: '+905551112233',
    email: 'a@test.com',
    country: 'Almanya',
    city: 'Berlin',
    address: '',
    productGroup: 'prefab_materials',
    stage: 'new_lead',
    rejectionReason: '',
    includesInstallation: false,
    assignedTo: 'usr_1',
    driveFolderId: '',
    driveFolderUrl: '',
    createdBy: 'usr_1',
    createdAt: '2026-12-20T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
    ...overrides,
  };
}

describe('stages domain helpers', () => {
  it('excludes lost/rejected stages from active linear pipeline and toggles installation stage', () => {
    const withoutInstall = getActivePipelineStages(false).map((s) => s.id);
    expect(withoutInstall).toEqual([
      'new_lead',
      'quote_preparing',
      'quote_sent',
      'accepted',
      'in_production',
      'delivered',
      'completed',
    ]);

    const withInstall = getActivePipelineStages(true).map((s) => s.id);
    expect(withInstall).toContain('in_installation');
    expect(withInstall).not.toContain('lost_customer');
    expect(withInstall).not.toContain('lost_quote');
    expect(withInstall).not.toContain('rejected');
    expect(withInstall).not.toContain('passive');
  });

  it('classifies passive stage outside active pipeline and reopens to new_lead', () => {
    expect(isPassiveStage('passive')).toBe(true);
    expect(isPassiveStage('new_lead')).toBe(false);
    expect(isLostStage('passive')).toBe(false);
    expect(isActivePipelineStage('passive')).toBe(false);
    expect(isActivePipelineStage('quote_sent')).toBe(true);
    expect(getStageStepIndex('passive', true)).toBe(-1);
    expect(getNextActiveStage('passive', false)).toBeNull();
    expect(getReopenStageForPassive()).toBe('new_lead');
  });

  it('computes next active stage accurately and returns null on completed or lost stages', () => {
    expect(getNextActiveStage('new_lead', false)?.id).toBe('quote_preparing');
    expect(getNextActiveStage('delivered', false)?.id).toBe('completed');
    expect(getNextActiveStage('delivered', true)?.id).toBe('in_installation');
    expect(getNextActiveStage('in_installation', true)?.id).toBe('completed');
    expect(getNextActiveStage('completed', false)).toBeNull();
    expect(getNextActiveStage('lost_quote', false)).toBeNull();
    expect(getNextActiveStage('lost_customer', true)).toBeNull();
    expect(getNextActiveStage('rejected', false)).toBeNull();
  });

  it('classifies lost, won, step index, default loss type, and reopen target cleanly', () => {
    expect(isLostStage('lost_customer')).toBe(true);
    expect(isLostStage('lost_quote')).toBe(true);
    expect(isLostStage('rejected')).toBe(true);
    expect(isLostStage('quote_sent')).toBe(false);

    expect(isWonStage('accepted')).toBe(true);
    expect(isWonStage('completed')).toBe(true);
    expect(isWonStage('lost_quote')).toBe(false);

    expect(getStageStepIndex('quote_sent', false)).toBe(2);
    expect(getStageStepIndex('lost_quote', false)).toBe(-1);

    expect(getDefaultLossTypeForStage('new_lead')).toBe('lost_customer');
    expect(getDefaultLossTypeForStage('quote_preparing')).toBe('lost_customer');
    expect(getDefaultLossTypeForStage('quote_sent')).toBe('lost_quote');
    expect(getDefaultLossTypeForStage('accepted')).toBe('lost_quote');

    expect(getReopenStageForLost('lost_quote')).toBe('quote_preparing');
    expect(getReopenStageForLost('lost_customer')).toBe('new_lead');
  });

  it('builds a +3 day 10:00 local follow-up timestamp', () => {
    const base = new Date(2026, 11, 21, 14, 30, 0); // 2026-12-21
    expect(buildFollowUpDueDate(base, 3)).toBe('2026-12-24T10:00');
  });

  it('aggregates loss analytics across lost_customer, lost_quote, and legacy rejected rows', () => {
    const summary = computeLossAnalytics([
      makeCustomer({ id: '1', stage: 'new_lead' }),
      makeCustomer({ id: '2', stage: 'lost_quote', rejectionReason: 'Fiyat yüksek bulundu' }),
      makeCustomer({ id: '3', stage: 'lost_quote', rejectionReason: 'Fiyat yüksek bulundu' }),
      makeCustomer({ id: '4', stage: 'lost_customer', rejectionReason: 'Ulaşılamadı / yanıt yok' }),
      makeCustomer({ id: '5', stage: 'rejected', rejectionReason: '' }),
    ]);

    expect(summary.totalLost).toBe(4);
    expect(summary.lostCustomerCount).toBe(1);
    expect(summary.lostQuoteCount).toBe(2);
    expect(summary.legacyRejectedCount).toBe(1);
    expect(summary.topReasons[0]).toEqual({ reason: 'Fiyat yüksek bulundu', count: 2 });
    expect(summary.topReasons.some((r) => r.reason === 'Не е посочено' && r.count === 1)).toBe(true);
  });
});
