import type {
  CalendarEvent,
  CustomerMessage,
  UserProfile,
  UserRole,
} from '@/types/crm';

export function canViewCosts(user: UserProfile | null): boolean {
  if (!user) return false;
  return user.role === 'SUPER_ADMIN' || user.role === 'ADMIN' || user.canViewCosts;
}

export function canManageUsers(user: UserProfile | null): boolean {
  if (!user) return false;
  return user.role === 'SUPER_ADMIN' || user.role === 'ADMIN';
}

export function canWrite(user: UserProfile | null): boolean {
  if (!user) return false;
  return user.role !== 'VIEWER';
}

export function canAssignRole(actor: UserProfile | null, targetRole: UserRole): boolean {
  if (!actor) return false;
  if (actor.role === 'SUPER_ADMIN') return true;
  if (actor.role === 'ADMIN') return targetRole !== 'SUPER_ADMIN';
  return false;
}

export function canSeeCalendarEvent(user: UserProfile | null, event: CalendarEvent): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN' || event.createdBy === user.id) return true;
  return event.visibleTo.includes('ALL') || event.visibleTo.includes(user.id);
}

export function getUnreadCustomerChatCount(
  messages: CustomerMessage[],
  customerId: string,
  userId: string | undefined,
): number {
  if (!userId) return 0;
  return messages.filter(
    (m) => m.customerId === customerId && m.authorId !== userId && !m.readBy.includes(userId),
  ).length;
}
