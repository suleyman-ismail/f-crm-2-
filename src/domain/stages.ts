import { STAGE_DEFINITIONS, type StageDefinition } from '@/domain/constants';
import type { Customer, CustomerStage, LostCustomerStage } from '@/types/crm';

export const LOST_STAGE_IDS: ReadonlyArray<CustomerStage> = [
  'lost_customer',
  'lost_quote',
  'rejected',
];

export const WON_STAGE_IDS: ReadonlyArray<CustomerStage> = [
  'accepted',
  'in_production',
  'delivered',
  'in_installation',
  'completed',
];

export const LOSS_REASON_PRESETS: Record<LostCustomerStage, string[]> = {
  lost_customer: [
    'Няма връзка / без отговор',
    'Отказа се преди оферта',
    'Неподходящ бюджет',
    'Проектът е отложен',
    'Несъответствие в обхвата / продукта',
  ],
  lost_quote: [
    'Цената е счетена за висока',
    'Срок на доставка',
    'Избрана е конкурентна фирма',
    'Проектът е отменен',
    'Неподходящи условия за плащане',
  ],
};

export const PASSIVE_REASON_PRESETS: string[] = [
  'Изчаква парцел / имот',
  'Изчаква финансиране / кредит',
  'Планира за следващия сезон',
  'Само проучва цени',
  'Без отговор засега',
];

export function isPassiveStage(stage: CustomerStage): boolean {
  return stage === 'passive';
}

export function isLostStage(stage: CustomerStage): boolean {
  return LOST_STAGE_IDS.includes(stage);
}

export function isWonStage(stage: CustomerStage): boolean {
  return WON_STAGE_IDS.includes(stage);
}

export function isActivePipelineStage(stage: CustomerStage): boolean {
  return !isLostStage(stage) && !isPassiveStage(stage) && stage !== 'completed';
}

export function getActivePipelineStages(includesInstallation: boolean): StageDefinition[] {
  return STAGE_DEFINITIONS.filter(
    (s) => !s.isLost && !s.isPassive && (!s.optionalInstallation || includesInstallation),
  );
}

export function getLostStageDefinitions(): StageDefinition[] {
  return STAGE_DEFINITIONS.filter((s) => s.isLost && !s.legacy);
}

export function getStageStepIndex(stage: CustomerStage, includesInstallation: boolean): number {
  if (isLostStage(stage) || isPassiveStage(stage)) return -1;
  const active = getActivePipelineStages(includesInstallation);
  return active.findIndex((s) => s.id === stage);
}

export function getNextActiveStage(
  currentStage: CustomerStage,
  includesInstallation: boolean,
): StageDefinition | null {
  const active = getActivePipelineStages(includesInstallation);
  const idx = active.findIndex((s) => s.id === currentStage);
  if (idx === -1 || idx >= active.length - 1) return null;
  return active[idx + 1];
}

export function getDefaultLossTypeForStage(stage: CustomerStage): LostCustomerStage {
  if (stage === 'lost_customer') return 'lost_customer';
  if (stage === 'lost_quote') return 'lost_quote';
  if (stage === 'new_lead' || stage === 'quote_preparing') return 'lost_customer';
  return 'lost_quote';
}

export function getReopenStageForLost(stage: CustomerStage): CustomerStage {
  return stage === 'lost_quote' ? 'quote_preparing' : 'new_lead';
}

export function getReopenStageForPassive(): CustomerStage {
  return 'new_lead';
}

export function buildFollowUpDueDate(baseDate: Date = new Date(), daysAhead = 3): string {
  const target = new Date(baseDate.getTime());
  target.setDate(target.getDate() + daysAhead);
  const yyyy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const dd = String(target.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T10:00`;
}

export interface LossAnalyticsSummary {
  totalLost: number;
  lostCustomerCount: number;
  lostQuoteCount: number;
  legacyRejectedCount: number;
  topReasons: Array<{ reason: string; count: number }>;
}

export function computeLossAnalytics(customers: Customer[]): LossAnalyticsSummary {
  let lostCustomerCount = 0;
  let lostQuoteCount = 0;
  let legacyRejectedCount = 0;
  const reasonMap = new Map<string, number>();

  for (const c of customers) {
    if (!isLostStage(c.stage)) continue;
    if (c.stage === 'lost_customer') lostCustomerCount += 1;
    else if (c.stage === 'lost_quote') lostQuoteCount += 1;
    else legacyRejectedCount += 1;

    const cleanReason = c.rejectionReason.trim() || 'Не е посочено';
    reasonMap.set(cleanReason, (reasonMap.get(cleanReason) ?? 0) + 1);
  }

  const topReasons = [...reasonMap.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason, 'bg'))
    .slice(0, 5);

  return {
    totalLost: lostCustomerCount + lostQuoteCount + legacyRejectedCount,
    lostCustomerCount,
    lostQuoteCount,
    legacyRejectedCount,
    topReasons,
  };
}
