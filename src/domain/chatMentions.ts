import type { UserProfile } from '@/types/crm';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Returns active users explicitly tagged with `@username` in a chat message.
 * Uses boundary checks so `@ali` does not match `@alina` or email addresses.
 */
export function extractMentionedUsers(
  text: string,
  users: UserProfile[],
  excludeUserId?: string,
): UserProfile[] {
  if (!text) return [];
  const lowerText = text.toLowerCase();
  if (!lowerText.includes('@')) return [];

  return users.filter((u) => {
    if (!u.active) return false;
    if (excludeUserId && u.id === excludeUserId) return false;
    const username = u.username.trim().toLowerCase();
    if (!username) return false;
    const pattern = new RegExp(`(^|[^a-z0-9._-])@${escapeRegExp(username)}(?=$|[^a-z0-9._-])`, 'i');
    return pattern.test(text);
  });
}
