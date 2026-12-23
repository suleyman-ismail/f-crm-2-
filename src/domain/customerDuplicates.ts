import type { Customer } from '@/types/crm';

export interface DuplicateCustomerMatch {
  customer: Customer;
  matchBy: 'phone' | 'email' | 'both';
}

function normalizePhoneDigits(raw: string): string {
  return String(raw || '').replace(/[^\d]/g, '');
}

function phonesMatch(aRaw: string, bRaw: string): boolean {
  const a = normalizePhoneDigits(aRaw);
  const b = normalizePhoneDigits(bRaw);
  if (a.length < 7 || b.length < 7) return false;
  if (a === b) return true;
  if (a.length >= 9 && b.length >= 9) {
    return a.slice(-9) === b.slice(-9);
  }
  return false;
}

export function findDuplicateCustomers(
  customers: Customer[],
  input: { phone?: string; email?: string; excludeId?: string },
): DuplicateCustomerMatch[] {
  const targetPhone = (input.phone ?? '').trim();
  const targetEmail = (input.email ?? '').trim().toLowerCase();
  if (normalizePhoneDigits(targetPhone).length < 7 && targetEmail.length < 4) {
    return [];
  }

  const matches: DuplicateCustomerMatch[] = [];
  for (const c of customers) {
    if (input.excludeId && c.id === input.excludeId) continue;
    const phoneHit = targetPhone ? phonesMatch(targetPhone, c.phone) : false;
    const emailHit =
      targetEmail.length >= 4 &&
      Boolean(c.email) &&
      c.email.trim().toLowerCase() === targetEmail;
    if (phoneHit || emailHit) {
      matches.push({
        customer: c,
        matchBy: phoneHit && emailHit ? 'both' : phoneHit ? 'phone' : 'email',
      });
    }
  }
  return matches;
}
