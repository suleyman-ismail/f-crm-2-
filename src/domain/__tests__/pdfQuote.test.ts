import { describe, expect, it } from 'vitest';
import { applyTemplatePlaceholders, generateBrandedQuotePdf } from '@/domain/pdfQuote';
import type { Customer, CustomerProject, QuoteTemplate } from '@/types/crm';

const sampleCustomer: Customer = {
  id: 'cus_1',
  companyName: 'Alpine Modular GmbH',
  contactName: 'Hannah Weber',
  phone: '+49 170 222 33 44',
  email: 'hannah@alpine.de',
  country: 'Almanya',
  city: 'Münih',
  address: 'Industriestr. 12',
  productGroup: 'flatpack_container',
  stage: 'quote_preparing',
  rejectionReason: '',
  includesInstallation: false,
  tags: [],
  assignedTo: 'usr_1',
  driveFolderId: '',
  driveFolderUrl: '',
  createdBy: 'usr_1',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const sampleProject: CustomerProject = {
  id: 'prj_1',
  customerId: 'cus_1',
  projectName: 'Hamburg Port Camp',
  productGroup: 'flatpack_container',
  modelName: '20ft Flat-Pack',
  country: 'Almanya',
  city: 'Hamburg',
  deliveryAddress: 'Port Gate 4',
  stage: 'quote_preparing',
  estimatedValueEur: 48000,
  includesInstallation: true,
  notes: '',
  createdBy: 'usr_1',
  createdAt: '2026-12-10T00:00:00Z',
  updatedAt: '2026-12-10T00:00:00Z',
};

describe('Template-driven PDF Quote generation', () => {
  it('substitutes customer and project placeholders cleanly', () => {
    const out = applyTemplatePlaceholders(
      'Dear {{yetkili}}, quotation for {{firma}} ({{ulke}}) — Project: {{proje}}.',
      sampleCustomer,
      sampleProject,
    );
    expect(out).toBe(
      'Dear Hannah Weber, quotation for Alpine Modular GmbH (Almanya) — Project: Hamburg Port Camp.',
    );
  });

  it('blocks automatic PDF generation when no template is supplied', async () => {
    await expect(
      generateBrandedQuotePdf({
        customer: sampleCustomer,
        pricingItems: [],
        existingDocs: [],
        template: undefined as unknown as QuoteTemplate,
        preparedBy: 'Süleyman',
      }),
    ).rejects.toThrow(/шаблон/i);
  });
});
