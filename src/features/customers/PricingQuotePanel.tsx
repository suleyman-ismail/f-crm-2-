import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  FileDown,
  FileText,
  Lock,
  Mail,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { QuoteTemplateModal } from '@/components/ui/QuoteTemplateModal/QuoteTemplateModal';
import { PRICING_UNITS, PRODUCT_GROUP_LABELS } from '@/domain/constants';
import { calculatePricingSummary, convertToEur, formatMoney } from '@/domain/pricing';
import { canViewCosts, canWrite } from '@/domain/permissions';
import type { QuoteTemplateOverrides } from '@/domain/pdfQuote';
import { useCrmStore } from '@/store/useCrmStore';
import type { CurrencyCode, Customer, PricingUnit } from '@/types/crm';

interface PricingQuotePanelProps {
  customer: Customer;
  onGeneratedAndEmail?: (workspaceItemId: string) => void;
}

export function PricingQuotePanel({ customer, onGeneratedAndEmail }: PricingQuotePanelProps) {
  const user = useCrmStore((s) => s.user);
  const allPricing = useCrmStore((s) => s.pricingItems);
  const allLogistics = useCrmStore((s) => s.logisticsPayments);
  const allDocs = useCrmStore((s) => s.workspaceItems);
  const allProjects = useCrmStore((s) => s.customerProjects);
  const quoteTemplates = useCrmStore((s) => s.quoteTemplates);
  const savePricingItem = useCrmStore((s) => s.savePricingItem);
  const deletePricingItem = useCrmStore((s) => s.deletePricingItem);
  const uploadWorkspaceFile = useCrmStore((s) => s.uploadWorkspaceFile);
  const pushToast = useCrmStore((s) => s.pushToast);

  const allowCosts = canViewCosts(user);
  const writable = canWrite(user);

  const items = useMemo(
    () => allPricing.filter((p) => p.customerId === customer.id),
    [allPricing, customer.id],
  );
  const customerProjects = useMemo(
    () => allProjects.filter((p) => p.customerId === customer.id),
    [allProjects, customer.id],
  );
  const logistics = allLogistics.find((l) => l.customerId === customer.id);
  const summary = calculatePricingSummary(items, allowCosts);

  // Ordered templates: matching customer's product group first
  const sortedTemplates = useMemo(() => {
    return [...quoteTemplates].sort((a, b) => {
      const aMatch = a.productGroup === customer.productGroup ? 0 : 1;
      const bMatch = b.productGroup === customer.productGroup ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [quoteTemplates, customer.productGroup]);

  // Pricing line inputs — manual FX rates only (no hardcoded defaults!)
  const [itemName, setItemName] = useState('');
  const [unit, setUnit] = useState<PricingUnit>('m²');
  const [quantity, setQuantity] = useState('100');
  const [supplierName, setSupplierName] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [costCurrency, setCostCurrency] = useState<CurrencyCode>('EUR');
  const [sellPrice, setSellPrice] = useState('');
  const [sellCurrency, setSellCurrency] = useState<CurrencyCode>('EUR');
  const [fxUsdToEur, setFxUsdToEur] = useState('');
  const [fxTryToEur, setFxTryToEur] = useState('');
  const [fxError, setFxError] = useState('');
  const [notes, setNotes] = useState('');

  // Template + Per-customer override state
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [customHeaderTitle, setCustomHeaderTitle] = useState('');
  const [customIntroText, setCustomIntroText] = useState('');
  const [customTechnicalSpecs, setCustomTechnicalSpecs] = useState('');
  const [customDeliveryTerms, setCustomDeliveryTerms] = useState('');
  const [customPaymentTerms, setCustomPaymentTerms] = useState('');
  const [customValidityDays, setCustomValidityDays] = useState('15');
  const [customFooterNote, setCustomFooterNote] = useState('');
  const [generatingMode, setGeneratingMode] = useState<'none' | 'download' | 'email'>('none');

  const selectedTemplate = useMemo(
    () => sortedTemplates.find((t) => t.id === selectedTemplateId) ?? null,
    [sortedTemplates, selectedTemplateId],
  );

  // Auto-select first matching template when templates exist and nothing valid is selected
  useEffect(() => {
    if (sortedTemplates.length === 0) {
      setSelectedTemplateId('');
      return;
    }
    if (!sortedTemplates.some((t) => t.id === selectedTemplateId)) {
      setSelectedTemplateId(sortedTemplates[0].id);
    }
  }, [sortedTemplates, selectedTemplateId]);

  // Reset customer-specific selections when switching customers
  useEffect(() => {
    setSelectedProjectId('');
    setCustomizeOpen(false);
    setFxError('');
  }, [customer.id]);

  // Pre-fill per-customer override fields when switching template or customer
  useEffect(() => {
    if (!selectedTemplate) return;
    setCustomHeaderTitle(selectedTemplate.headerTitle);
    setCustomIntroText(selectedTemplate.introText);
    setCustomTechnicalSpecs(selectedTemplate.technicalSpecs);
    setCustomDeliveryTerms(selectedTemplate.deliveryTerms);
    setCustomPaymentTerms(selectedTemplate.paymentTerms);
    setCustomValidityDays(String(selectedTemplate.validityDays || 15));
    setCustomFooterNote(selectedTemplate.footerNote);
  }, [selectedTemplate, customer.id]);

  const needsUsdRate =
    sellCurrency === 'USD' ||
    (allowCosts && costCurrency === 'USD' && Number(costPrice) > 0);
  const needsTryRate =
    sellCurrency === 'TRY' ||
    (allowCosts && costCurrency === 'TRY' && Number(costPrice) > 0);

  const handleAddItem = async (e: FormEvent) => {
    e.preventDefault();
    setFxError('');
    if (!itemName.trim()) return;

    const parsedUsd = Number(fxUsdToEur);
    const parsedTry = Number(fxTryToEur);

    if (needsUsdRate && (!Number.isFinite(parsedUsd) || parsedUsd <= 0)) {
      setFxError('Тъй като е избрано USD, въведете актуалния курс "1 USD = EUR".');
      return;
    }
    if (needsTryRate && (!Number.isFinite(parsedTry) || parsedTry <= 0)) {
      setFxError('Тъй като е избрано TRY, въведете актуалния курс "1 TRY = EUR".');
      return;
    }

    await savePricingItem({
      customerId: customer.id,
      itemName: itemName.trim(),
      unit,
      quantity: Math.max(0.01, Number(quantity) || 1),
      supplierName: allowCosts ? supplierName.trim() : undefined,
      costPrice: allowCosts ? Math.max(0, Number(costPrice) || 0) : undefined,
      costCurrency: allowCosts ? costCurrency : undefined,
      sellPrice: Math.max(0, Number(sellPrice) || 0),
      sellCurrency,
      fxUsdToEur: Number.isFinite(parsedUsd) && parsedUsd > 0 ? parsedUsd : 0,
      fxTryToEur: Number.isFinite(parsedTry) && parsedTry > 0 ? parsedTry : 0,
      notes: notes.trim(),
    });
    setItemName('');
    setSupplierName('');
    setCostPrice('');
    setSellPrice('');
    setNotes('');
  };

  const handleGeneratePdf = async (mode: 'download' | 'email') => {
    if (!writable) {
      pushToast('error', 'За генериране на нова PDF оферта се изискват права за запис.');
      return;
    }
    if (!selectedTemplate) {
      pushToast(
        'error',
        'Преди да генерирате автоматично PDF, трябва да качите шаблон за продукт/модел.',
      );
      setTemplateModalOpen(true);
      return;
    }
    setGeneratingMode(mode);
    try {
      const { generateBrandedQuotePdf } = await import('@/domain/pdfQuote');
      const selectedProject =
        customerProjects.find((p) => p.id === selectedProjectId) ?? null;
      const overrides: QuoteTemplateOverrides = {
        headerTitle: customHeaderTitle,
        introText: customIntroText,
        technicalSpecs: customTechnicalSpecs,
        deliveryTerms: customDeliveryTerms,
        paymentTerms: customPaymentTerms,
        validityDays: Number(customValidityDays) || selectedTemplate.validityDays || 15,
        footerNote: customFooterNote,
      };
      const pdf = await generateBrandedQuotePdf({
        customer,
        pricingItems: items,
        logistics,
        existingDocs: allDocs,
        template: selectedTemplate,
        overrides,
        project: selectedProject,
        preparedBy: user?.fullName ?? 'Flexi Home Екип',
      });

      if (mode === 'download') {
        const url = URL.createObjectURL(pdf.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = pdf.fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }

      const savedItem = await uploadWorkspaceFile({
        customerId: customer.id,
        bucket: 'our_doc',
        title: `Оферта ${pdf.versionLabel.toUpperCase()} — ${selectedTemplate.modelName} (${selectedTemplate.language.toUpperCase()}) · ${formatMoney(summary.totalSellEur, 'EUR')}`,
        content: `Шаблон: ${selectedTemplate.name}${selectedProject ? ` | Проект: ${selectedProject.projectName}` : ''} (${items.length} позиции).`,
        color: 'amber',
        pinned: true,
        fileName: pdf.fileName,
        mimeType: 'application/pdf',
        fileSize: pdf.sizeBytes,
        base64Data: pdf.base64,
        previewDataUrl: pdf.dataUrl,
        versionLabel: pdf.versionLabel,
        awaitRemote: mode === 'email',
      });

      if (mode === 'email' && savedItem && onGeneratedAndEmail) {
        pushToast('success', `${pdf.fileName} е запазен и добавен в прозореца за имейл.`);
        onGeneratedAndEmail(savedItem.id);
      } else {
        pushToast('success', `${pdf.fileName} е изтеглен и добавен в раздел Оферти и документи.`);
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'PDF файлът не можа да бъде създаден.');
    } finally {
      setGeneratingMode('none');
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Financial Strip */}
      <div className={`grid gap-3 ${allowCosts ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-1 sm:grid-cols-2'}`}>
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs font-semibold text-zinc-500">Обща продажна цена</p>
          <p className="mt-1 text-xl font-extrabold text-zinc-900 dark:text-white">
            {formatMoney(summary.totalSellEur, 'EUR')}
          </p>
        </div>

        {allowCosts ? (
          <>
            <div className="rounded-2xl border border-amber-300/70 bg-amber-50/60 p-4 dark:border-amber-800/60 dark:bg-amber-950/20">
              <p className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900 dark:text-amber-300">
                <Lock className="h-3.5 w-3.5" /> Доставна себестойност (Скрито)
              </p>
              <p className="mt-1 text-xl font-extrabold text-zinc-900 dark:text-white">
                {formatMoney(summary.totalCostEur ?? 0, 'EUR')}
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-300/70 bg-emerald-50/60 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/20">
              <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                Очаквана нетна печалба
              </p>
              <p className="mt-1 text-xl font-extrabold text-emerald-800 dark:text-emerald-200">
                {formatMoney(summary.netProfitEur ?? 0, 'EUR')}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-xs font-semibold text-zinc-500">Марж на печалба</p>
              <p className="mt-1 text-xl font-extrabold kcrm-orange-text">
                {summary.marginPercent ?? 0}%
              </p>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            <Lock className="h-4 w-4 shrink-0 text-zinc-400" />
            <span>Доставчиците и доставните цени са видими само за администратори и оторизирани потребители.</span>
          </div>
        )}
      </div>

      {/* Template-Gated PDF Quote Generator + One-Click Email */}
      <div className="space-y-3 rounded-2xl border border-[#F37321]/40 bg-[#111827] p-4 text-white">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold">Генерирай PDF оферта по шаблон и изпрати по имейл</p>
            <p className="text-xs text-zinc-400">
              Не може да се генерира автоматичен PDF без качен шаблон за продукт/модел. Доставните цени никога не се включват в PDF файла.
            </p>
          </div>
          {writable && (
            <button
              type="button"
              onClick={() => setTemplateModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-600 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-100 transition hover:border-[#F37321]"
            >
              <FileText className="h-3.5 w-3.5 text-[#F37321]" />
              Управление на шаблони ({quoteTemplates.length})
            </button>
          )}
        </div>

        {sortedTemplates.length === 0 ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/50 bg-amber-950/40 p-3 text-xs text-amber-200"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F37321]" />
              <div>
                <p className="font-bold text-white">
                  Все още няма записан шаблон за оферта — генерирането на PDF е заключено
                </p>
                <p className="mt-0.5 text-[11px] text-amber-200/90">
                  Първо добавете своя бланка и текстов шаблон за оферта за съответния продукт/модел.
                </p>
              </div>
            </div>
            {writable && (
              <button
                type="button"
                onClick={() => setTemplateModalOpen(true)}
                className="kcrm-orange-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Качи първия шаблон
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Изберете шаблон за оферта"
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="min-w-[220px] flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-white"
              >
                {sortedTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name} — {tpl.modelName} ({PRODUCT_GROUP_LABELS[tpl.productGroup]} · {tpl.language.toUpperCase()})
                  </option>
                ))}
              </select>

              {customerProjects.length > 0 && (
                <select
                  aria-label="Проект за офертата"
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-white"
                >
                  <option value="">Основен адрес на клиента</option>
                  {customerProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      Проект: {p.projectName} ({p.city || p.country})
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => setCustomizeOpen((v) => !v)}
                aria-expanded={customizeOpen}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 hover:border-[#F37321]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#F37321]" />
                {customizeOpen ? 'Скрий настройките' : 'Персонализирай за клиента'}
              </button>
            </div>

            {customizeOpen && selectedTemplate && (
              <div className="space-y-2.5 rounded-xl border border-zinc-700 bg-zinc-900/90 p-3 text-xs">
                <p className="text-[11px] font-semibold text-amber-300">
                  Промените по-долу важат само за PDF офертата на този клиент; основният шаблон остава непроменен.
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="cust-tpl-title" className="mb-1 block text-[11px] text-zinc-400">
                      Заглавие на PDF
                    </label>
                    <input
                      id="cust-tpl-title"
                      type="text"
                      value={customHeaderTitle}
                      onChange={(e) => setCustomHeaderTitle(e.target.value)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="cust-tpl-val" className="mb-1 block text-[11px] text-zinc-400">
                      Валидност (дни)
                    </label>
                    <input
                      id="cust-tpl-val"
                      type="number"
                      min={1}
                      max={365}
                      value={customValidityDays}
                      onChange={(e) => setCustomValidityDays(e.target.value)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="cust-tpl-intro" className="mb-1 block text-[11px] text-zinc-400">
                    Въвеждащ текст
                  </label>
                  <textarea
                    id="cust-tpl-intro"
                    rows={2}
                    value={customIntroText}
                    onChange={(e) => setCustomIntroText(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label htmlFor="cust-tpl-specs" className="mb-1 block text-[11px] text-zinc-400">
                    Техническа спецификация и детайли за модела
                  </label>
                  <textarea
                    id="cust-tpl-specs"
                    rows={2}
                    value={customTechnicalSpecs}
                    onChange={(e) => setCustomTechnicalSpecs(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <label htmlFor="cust-tpl-del" className="mb-1 block text-[11px] text-zinc-400">
                      Условия на доставка
                    </label>
                    <textarea
                      id="cust-tpl-del"
                      rows={2}
                      value={customDeliveryTerms}
                      onChange={(e) => setCustomDeliveryTerms(e.target.value)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="cust-tpl-pay" className="mb-1 block text-[11px] text-zinc-400">
                      Условия на плащане
                    </label>
                    <textarea
                      id="cust-tpl-pay"
                      rows={2}
                      value={customPaymentTerms}
                      onChange={(e) => setCustomPaymentTerms(e.target.value)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="cust-tpl-foot" className="mb-1 block text-[11px] text-zinc-400">
                    Долна бележка за клиента
                  </label>
                  <input
                    id="cust-tpl-foot"
                    type="text"
                    value={customFooterNote}
                    onChange={(e) => setCustomFooterNote(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              {writable ? (
                <>
                  <button
                    type="button"
                    disabled={!selectedTemplate || generatingMode !== 'none'}
                    onClick={() => void handleGeneratePdf('download')}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-zinc-600 bg-zinc-900 px-4 py-2 text-xs font-bold text-white transition hover:border-[#F37321] disabled:opacity-50"
                  >
                    <FileDown className="h-4 w-4 shrink-0 text-[#F37321]" />
                    {generatingMode === 'download' ? 'Подготовка...' : 'Генерирай и изтегли PDF'}
                  </button>

                  {onGeneratedAndEmail && (
                    <button
                      type="button"
                      disabled={!selectedTemplate || generatingMode !== 'none'}
                      onClick={() => void handleGeneratePdf('email')}
                      className="kcrm-orange-btn inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-xs disabled:opacity-50"
                    >
                      <Mail className="h-4 w-4 shrink-0" />
                      {generatingMode === 'email' ? 'Подготовка на PDF...' : 'Генерирай PDF и изпрати по имейл'}
                    </button>
                  )}
                </>
              ) : (
                <p className="text-[11px] text-zinc-400">
                  Имате права само за четене; генерирането на нови PDF оферти и записът в Drive са изключени.
                </p>
              )}
            </div>
          </>
        )}
      </div>

      {/* Add Pricing Line Form (Manual FX Rates Only) */}
      {writable && (
        <form
          onSubmit={handleAddItem}
          className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                Добави нова цена / позиция към офертата
              </h3>
              <p className="text-[11px] text-zinc-500">
                Валутният курс не се зарежда автоматично; при USD или TRY въведете актуалния курс ръчно.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-600 dark:text-zinc-300">
              <label className="inline-flex items-center gap-1">
                1 USD =
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={fxUsdToEur}
                  onChange={(e) => setFxUsdToEur(e.target.value)}
                  placeholder="Курс"
                  aria-label="Ръчен курс 1 USD = EUR"
                  className={`w-20 rounded border px-1.5 py-1 text-zinc-900 dark:bg-zinc-950 dark:text-white ${
                    needsUsdRate && !fxUsdToEur
                      ? 'border-amber-500 bg-amber-50/50 dark:border-amber-600'
                      : 'border-zinc-300 dark:border-zinc-700'
                  }`}
                />
                EUR
              </label>
              <label className="inline-flex items-center gap-1">
                1 TRY =
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={fxTryToEur}
                  onChange={(e) => setFxTryToEur(e.target.value)}
                  placeholder="Курс"
                  aria-label="Ръчен курс 1 TRY = EUR"
                  className={`w-20 rounded border px-1.5 py-1 text-zinc-900 dark:bg-zinc-950 dark:text-white ${
                    needsTryRate && !fxTryToEur
                      ? 'border-amber-500 bg-amber-50/50 dark:border-amber-600'
                      : 'border-zinc-300 dark:border-zinc-700'
                  }`}
                />
                EUR
              </label>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label htmlFor="prc-name" className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                Продукт / услуга *
              </label>
              <input
                id="prc-name"
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Напр. 16 см фиброциментов прес панел с EPS изолация"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="prc-qty" className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                Количество
              </label>
              <input
                id="prc-qty"
                type="number"
                step="any"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              />
            </div>
            <div className="sm:col-span-3">
              <span className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                Мерна единица (m² / m³ / бр.)
              </span>
              <div
                role="radiogroup"
                aria-label="Избор на мерна единица"
                className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-300 bg-zinc-50 p-1 dark:border-zinc-700 dark:bg-zinc-950"
              >
                {PRICING_UNITS.map((opt) => {
                  const selected = unit === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setUnit(opt.value)}
                      className={`rounded-lg py-1.5 text-xs font-bold transition ${
                        selected
                          ? 'bg-[#111827] text-[#F37321] shadow-xs'
                          : 'text-zinc-700 hover:bg-zinc-200/70 dark:text-zinc-300 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className={`grid gap-3 ${allowCosts ? 'md:grid-cols-2' : 'grid-cols-1'}`}>
            {allowCosts && (
              <div className="rounded-xl border border-amber-300/70 bg-amber-50/50 p-3 dark:border-amber-800/50 dark:bg-amber-950/20 space-y-2">
                <p className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                  <Lock className="h-3 w-3" /> Доставчик и доставна цена (1 {unit})
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="Доставчик / Фабрика"
                    className="rounded-lg border border-amber-300/80 bg-white px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white sm:col-span-1"
                  />
                  <input
                    type="number"
                    step="any"
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    placeholder={`Доставна / ${unit}`}
                    aria-label={`Единична доставна цена (${unit})`}
                    className="rounded-lg border border-amber-300/80 bg-white px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                  />
                  <select
                    aria-label="Валута на доставната цена"
                    value={costCurrency}
                    onChange={(e) => setCostCurrency(e.target.value as CurrencyCode)}
                    className="rounded-lg border border-amber-300/80 bg-white px-2 py-1.5 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                  >
                    <option value="EUR">EUR (€)</option>
                    <option value="USD">USD ($)</option>
                    <option value="TRY">TRY (₺)</option>
                  </select>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-emerald-300/70 bg-emerald-50/50 p-3 dark:border-emerald-800/50 dark:bg-emerald-950/20 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-900 dark:text-emerald-300">
                Продажна цена за клиента (1 {unit})
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  type="number"
                  step="any"
                  required
                  value={sellPrice}
                  onChange={(e) => setSellPrice(e.target.value)}
                  placeholder={`Продажна / ${unit} *`}
                  aria-label={`Единична продажна цена (${unit})`}
                  className="rounded-lg border border-emerald-300/80 bg-white px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white sm:col-span-2"
                />
                <select
                  aria-label="Валута на продажната цена"
                  value={sellCurrency}
                  onChange={(e) => setSellCurrency(e.target.value as CurrencyCode)}
                  className="rounded-lg border border-emerald-300/80 bg-white px-2 py-1.5 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                >
                  <option value="EUR">EUR (€)</option>
                  <option value="USD">USD ($)</option>
                  <option value="TRY">TRY (₺)</option>
                </select>
              </div>
            </div>
          </div>

          {fxError && (
            <p role="alert" className="text-xs font-semibold text-rose-600">
              {fxError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Бележка към позицията (по избор)..."
              className="flex-1 min-w-48 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
            />
            <button
              type="submit"
              className="kcrm-orange-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
            >
              <Plus className="h-4 w-4" />
              Добави позиция
            </button>
          </div>
        </form>
      )}

      {/* Items Comparison Table */}
      <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full text-start text-xs">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
            <tr>
              <th className="px-3.5 py-3 text-start">Позиция</th>
              <th className="px-3 py-3 text-end">Количество</th>
              {allowCosts && <th className="px-3 py-3 text-start">Доставчик</th>}
              {allowCosts && <th className="px-3 py-3 text-end">Доставна (ед.)</th>}
              <th className="px-3 py-3 text-end">Продажна (ед.)</th>
              <th className="px-3 py-3 text-end">Общо продажна (€)</th>
              {allowCosts && <th className="px-3 py-3 text-end">Нетна печалба (€)</th>}
              {writable && allowCosts && <th className="px-3 py-3 text-end">Действие</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {items.length === 0 ? (
              <tr>
                <td colSpan={allowCosts ? (writable ? 8 : 7) : 4} className="px-4 py-10 text-center text-zinc-500">
                  Все още няма добавени позиции. Добавете позиции и генерирайте PDF оферта по избрания шаблон.
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const sellEur = convertToEur(
                  item.sellPrice * item.quantity,
                  item.sellCurrency,
                  item.fxUsdToEur,
                  item.fxTryToEur,
                );
                const costEur =
                  allowCosts && typeof item.costPrice === 'number' && item.costCurrency
                    ? convertToEur(
                        item.costPrice * item.quantity,
                        item.costCurrency,
                        item.fxUsdToEur,
                        item.fxTryToEur,
                      )
                    : 0;
                const profitEur = sellEur - costEur;

                return (
                  <tr key={item.id}>
                    <td className="px-3.5 py-3">
                      <p className="font-bold text-zinc-900 dark:text-white">{item.itemName}</p>
                      {item.notes && <p className="text-[11px] text-zinc-500">{item.notes}</p>}
                    </td>
                    <td className="px-3 py-3 text-end whitespace-nowrap">
                      {item.quantity} {item.unit}
                    </td>
                    {allowCosts && (
                      <td className="px-3 py-3 text-amber-800 dark:text-amber-300">
                        {item.supplierName || '—'}
                      </td>
                    )}
                    {allowCosts && (
                      <td className="px-3 py-3 text-end whitespace-nowrap text-amber-800 dark:text-amber-300">
                        {typeof item.costPrice === 'number'
                          ? `${formatMoney(item.costPrice, item.costCurrency ?? 'EUR')} / ${item.unit}`
                          : '—'}
                      </td>
                    )}
                    <td className="px-3 py-3 text-end whitespace-nowrap font-semibold">
                      {formatMoney(item.sellPrice, item.sellCurrency)} / {item.unit}
                    </td>
                    <td className="px-3 py-3 text-end whitespace-nowrap font-bold text-zinc-900 dark:text-white">
                      {formatMoney(sellEur, 'EUR')}
                    </td>
                    {allowCosts && (
                      <td
                        className={`px-3 py-3 text-end whitespace-nowrap font-bold ${
                          profitEur >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatMoney(profitEur, 'EUR')}
                      </td>
                    )}
                    {writable && allowCosts && (
                      <td className="px-3 py-3 text-end">
                        <button
                          type="button"
                          onClick={() => void deletePricingItem(item.id)}
                          aria-label={`Изтрий позиция ${item.itemName}`}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-100 hover:text-rose-700 dark:hover:bg-rose-950/60"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <QuoteTemplateModal
        open={templateModalOpen}
        onClose={() => setTemplateModalOpen(false)}
        defaultProductGroup={customer.productGroup}
        onSaved={(tpl) => setSelectedTemplateId(tpl.id)}
      />
    </div>
  );
}
