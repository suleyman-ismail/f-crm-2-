import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCrmStore } from '@/store/useCrmStore';
import { QuoteTemplateModal } from './QuoteTemplateModal';

describe('QuoteTemplateModal', () => {
  beforeEach(() => {
    useCrmStore.setState({ quoteTemplates: [] });
  });

  it('validates and saves a new product/model quote template', async () => {
    const saveQuoteTemplate = vi.fn().mockResolvedValue({
      id: 'qtp_1',
      name: 'Flat-Pack 20ft EN',
      productGroup: 'flatpack_container',
      modelName: '20ft Standard',
      language: 'en',
      headerTitle: 'PROFORMA / B2B EXPORT QUOTATION',
      introText: 'Hello {{firma}}',
      technicalSpecs: '50mm sandwich wall',
      deliveryTerms: 'EXW Istanbul',
      paymentTerms: '50% advance',
      validityDays: 15,
      footerNote: '',
      letterheadDataUrl: '',
      letterheadFileName: '',
      letterheadDriveFileId: '',
      letterheadUrl: '',
      createdBy: 'usr_1',
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
    });
    const onSaved = vi.fn();
    useCrmStore.setState({ saveQuoteTemplate });

    render(
      <QuoteTemplateModal
        open={true}
        onClose={vi.fn()}
        defaultProductGroup="flatpack_container"
        onSaved={onSaved}
      />,
    );

    fireEvent.change(screen.getByLabelText('Име на шаблон *'), {
      target: { value: 'Flat-Pack 20ft EN' },
    });
    fireEvent.change(screen.getByLabelText('Модел / Тип продукт *'), {
      target: { value: '20ft Standard' },
    });
    fireEvent.click(screen.getByLabelText('Запази шаблона за оферта'));

    await waitFor(() => {
      expect(saveQuoteTemplate).toHaveBeenCalledTimes(1);
      expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'qtp_1' }));
    });
  });
});
