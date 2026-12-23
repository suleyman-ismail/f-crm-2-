import type {
  ActivityLog,
  CustomerDetailTab,
  CustomerEmailRecord,
  CustomerProject,
  CustomerTask,
  UserProfile,
  WorkspaceItem,
} from '@/types/crm';

export function formatTimelineDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace('T', ' ');
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}.${mm}.${yyyy} ${hh}:${min}`;
}

function sequenceTimelineEmails(
  records: CustomerEmailRecord[],
  customerId: string,
): Array<CustomerEmailRecord & { sequenceNumber: number }> {
  return records
    .filter((r) => r.customerId === customerId)
    .sort((a, b) => {
      const ta = parseTimestampSafe(a.occurredAt || a.createdAt);
      const tb = parseTimestampSafe(b.occurredAt || b.createdAt);
      if (ta !== tb) return ta - tb;
      return a.id.localeCompare(b.id);
    })
    .map((r, idx) => ({ ...r, sequenceNumber: idx + 1 }));
}

export type CustomerTimelineKind = 'activity' | 'email' | 'note' | 'file' | 'task' | 'project';
export type CustomerTimelineFilter = 'all' | CustomerTimelineKind;

export interface CustomerTimelineEntry {
  id: string;
  customerId: string;
  kind: CustomerTimelineKind;
  occurredAt: string;
  title: string;
  summary: string;
  actorName: string;
  badge?: string;
  meta?: string;
  direction?: 'inbound' | 'outbound';
  completed?: boolean;
  targetTab?: CustomerDetailTab;
}

export interface BuildCustomerTimelineInput {
  customerId: string;
  activityLogs: ActivityLog[];
  customerEmails: CustomerEmailRecord[];
  workspaceItems: WorkspaceItem[];
  tasks: CustomerTask[];
  customerProjects: CustomerProject[];
  users?: UserProfile[];
}

function parseTimestampSafe(iso: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function truncateText(value: string, maxLength = 140): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}

function resolveUserName(userMap: Map<string, string>, userId?: string): string {
  if (!userId) return '';
  return userMap.get(userId) ?? '';
}

const ACTION_LABELS: Record<string, string> = {
  create_customer: 'Клиентът е създаден',
  update_customer: 'Данните за клиента са актуализирани',
  stage_change: 'Етапът е променен',
  email_sent: 'Имейлът е изпратен',
  inbound_email_matched: 'Входящият имейл е съпоставен',
  inbound_email_approved: 'Кандидат-имейлът е прехвърлен към клиент',
  inbound_email_linked: 'Кандидат-имейлът е свързан',
  file_uploaded: 'Файлът е качен',
  quote_created: 'Офертата е запазена',
  project_created: 'Добавен е нов проект',
  project_updated: 'Проектът е актуализиран',
};

function formatActivityTitle(action: string): string {
  const trimmed = (action || '').trim();
  if (!trimmed) return 'Запис на действие';
  return ACTION_LABELS[trimmed] ?? trimmed;
}

/**
 * Pure read-only builder that merges a single customer's activity logs,
 * emails, notes, files/quote docs, tasks and projects into one newest-first
 * chronological timeline without modifying or mixing the source tabs.
 */
export function buildCustomerTimeline(
  input: BuildCustomerTimelineInput,
): CustomerTimelineEntry[] {
  const {
    customerId,
    activityLogs,
    customerEmails,
    workspaceItems,
    tasks,
    customerProjects,
    users = [],
  } = input;

  if (!customerId) return [];

  const userMap = new Map<string, string>();
  for (const u of users) {
    userMap.set(u.id, u.fullName);
  }

  const entries: CustomerTimelineEntry[] = [];

  for (const log of activityLogs) {
    if (log.customerId !== customerId) continue;
    entries.push({
      id: `activity:${log.id}`,
      customerId,
      kind: 'activity',
      occurredAt: log.createdAt,
      title: formatActivityTitle(log.action),
      summary: truncateText(log.detail || ''),
      actorName: resolveUserName(userMap, log.actorId),
      badge: 'Етап / Действие',
    });
  }

  const sequencedEmails = sequenceTimelineEmails(customerEmails, customerId);
  for (const email of sequencedEmails) {
    const isInbound = email.direction === 'inbound';
    const attCount = email.attachments?.length ?? 0;
    const sender = email.fromName || email.fromEmail || (isInbound ? 'Клиент' : 'Flexi Home');
    entries.push({
      id: `email:${email.id}`,
      customerId,
      kind: 'email',
      occurredAt: email.occurredAt || email.createdAt,
      title: email.subject?.trim() || '(Имейл без тема)',
      summary: truncateText(email.bodyText || `${sender} → ${email.toEmail || ''}`),
      actorName: sender,
      badge: `#${email.sequenceNumber} ${isInbound ? 'Входящ' : 'Изходящ'}`,
      meta: attCount > 0 ? `${attCount} ${attCount === 1 ? 'приложение' : 'приложения'}` : undefined,
      direction: email.direction,
      targetTab: 'timeline',
    });
  }

  for (const item of workspaceItems) {
    if (item.customerId !== customerId) continue;
    if (item.bucket === 'note') {
      entries.push({
        id: `note:${item.id}`,
        customerId,
        kind: 'note',
        occurredAt: item.createdAt,
        title: item.title?.trim() || 'Бележка за клиент',
        summary: truncateText(item.content || ''),
        actorName: resolveUserName(userMap, item.createdBy),
        badge: 'Бележка',
        targetTab: 'notes',
      });
    } else {
      const isQuoteDoc = item.bucket === 'our_doc';
      entries.push({
        id: `file:${item.id}`,
        customerId,
        kind: 'file',
        occurredAt: item.createdAt,
        title: item.title?.trim() || item.fileName || (isQuoteDoc ? 'Документ за оферта' : 'Файл на клиента'),
        summary: truncateText(item.fileName || item.content || ''),
        actorName: resolveUserName(userMap, item.createdBy),
        badge: isQuoteDoc ? 'Документ за оферта' : 'Файл на клиента',
        meta: item.versionLabel || undefined,
        targetTab: isQuoteDoc ? 'our_docs' : 'client_files',
      });
    }
  }

  for (const task of tasks) {
    if (task.customerId !== customerId) continue;
    entries.push({
      id: `task:${task.id}`,
      customerId,
      kind: 'task',
      occurredAt: task.completedAt || task.createdAt || task.dueAt,
      title: task.title?.trim() || 'Задача',
      summary: truncateText(task.notes || ''),
      actorName: resolveUserName(userMap, task.assignedTo || task.createdBy),
      badge: task.completed ? 'Завършена задача' : 'Отворена задача',
      meta: task.dueAt ? `Срок: ${task.dueAt.slice(0, 10)}` : undefined,
      completed: task.completed,
      targetTab: 'tasks',
    });
  }

  for (const project of customerProjects) {
    if (project.customerId !== customerId) continue;
    entries.push({
      id: `project:${project.id}`,
      customerId,
      kind: 'project',
      occurredAt: project.createdAt,
      title: project.projectName?.trim() || project.modelName?.trim() || 'Проект',
      summary: truncateText(project.notes || project.modelName || project.productGroup || ''),
      actorName: resolveUserName(userMap, project.createdBy),
      badge: 'Проект',
      meta: project.city || project.country || undefined,
      targetTab: 'projects',
    });
  }

  return entries.sort((a, b) => {
    const diff = parseTimestampSafe(b.occurredAt) - parseTimestampSafe(a.occurredAt);
    if (diff !== 0) return diff;
    const occCmp = (b.occurredAt || '').localeCompare(a.occurredAt || '');
    if (occCmp !== 0) return occCmp;
    return a.id.localeCompare(b.id);
  });
}

export function filterCustomerTimeline(
  entries: CustomerTimelineEntry[],
  filter: CustomerTimelineFilter = 'all',
): CustomerTimelineEntry[] {
  if (filter === 'all') return entries;
  return entries.filter((entry) => entry.kind === filter);
}

export function countCustomerTimelineByKind(
  entries: CustomerTimelineEntry[],
): Record<CustomerTimelineFilter, number> {
  const counts: Record<CustomerTimelineFilter, number> = {
    all: entries.length,
    activity: 0,
    email: 0,
    note: 0,
    file: 0,
    task: 0,
    project: 0,
  };
  for (const entry of entries) {
    counts[entry.kind] += 1;
  }
  return counts;
}
