import { describe, expect, it } from 'vitest';
import { findDuplicateCustomers } from '@/domain/customerDuplicates';
import type { Customer } from '@/types/crm';

const makeCustomer = (overrides: Partial<Customer>): Customer => ({
  id: 'cus_1',
  companyName: 'Bauhaus Modular GmbH',
  contactName: 'Lukas Weber',
  phone: '+90 532 111 22 33',
  email: 'lukas@bauhaus.de',
  country: 'Almanya',
  city: 'Münih',
  address: '',
  productGroup: 'prefab_materials',
  stage: 'quote_sent',
  rejectionReason: '',
  includesInstallation: false,
  tags: [],
  assignedTo: 'usr_1',
  driveFolderId: '',
  driveFolderUrl: '',
  createdBy: 'usr_1',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  ...overrides,
});

describe('findDuplicateCustomers', () => {
  it('matches phone numbers across formatting and country code differences', () => {
    const existing = [makeCustomer({ id: 'cus_1', phone: '+90 532 111 22 33' })];
    const matches = findDuplicateCustomers(existing, { phone: '05321112233' });
    expect(matches).toHaveLength(1);
    expect(matches[0].matchBy).toBe('phone');
  });

  it('matches emails case-insensitively and identifies both matches', () => {
    const existing = [
      makeCustomer({ id: 'cus_1', phone: '+49 170 987 6543', email: 'Orders@Client.de' }),
    ];
    const matches = findDuplicateCustomers(existing, {
      phone: '+491709876543',
      email: 'orders@client.de',
    });
    expect(matches).toHaveLength(1);
    expect(matches[0].matchBy).toBe('both');
  });

  it('excludes the current customer when editing', () => {
    const existing = [makeCustomer({ id: 'cus_1', email: 'a@b.com' })];
    expect(
      findDuplicateCustomers(existing, { email: 'a@b.com', excludeId: 'cus_1' }),
    ).toHaveLength(0);
  });
});
