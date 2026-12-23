import { describe, expect, it } from 'vitest';
import { extractMentionedUsers } from '@/domain/chatMentions';
import type { UserProfile } from '@/types/crm';

const users: UserProfile[] = [
  { id: 'u1', username: 'ali', fullName: 'Ali Demir', email: 'ali@kadnargroup.com', role: 'ADMIN', active: true, canViewCosts: true, createdAt: '2026-12-01T00:00:00.000Z' },
  { id: 'u2', username: 'alina', fullName: 'Alina Kaya', email: 'alina@kadnargroup.com', role: 'SALES', active: true, canViewCosts: false, createdAt: '2026-12-01T00:00:00.000Z' },
  { id: 'u3', username: 'busra', fullName: 'Büşra Yılmaz', email: 'busra@kadnargroup.com', role: 'SALES', active: true, canViewCosts: false, createdAt: '2026-12-01T00:00:00.000Z' },
  { id: 'u4', username: 'pasif', fullName: 'Pasif Üye', email: 'pasif@kadnargroup.com', role: 'VIEWER', active: false, canViewCosts: false, createdAt: '2026-12-01T00:00:00.000Z' },
];

describe('extractMentionedUsers', () => {
  it('matches exact username boundaries without false prefix or email matches', () => {
    expect(extractMentionedUsers('@alina merhaba', users).map((u) => u.id)).toEqual(['u2']);
    expect(extractMentionedUsers('mail: ali@kadnargroup.com', users)).toEqual([]);
    expect(extractMentionedUsers('@ali, @busra kontrol eder misiniz?', users).map((u) => u.id)).toEqual(['u1', 'u3']);
  });

  it('excludes inactive users and the sender', () => {
    expect(extractMentionedUsers('@pasif @ali @busra', users, 'u1').map((u) => u.id)).toEqual(['u3']);
  });
});
