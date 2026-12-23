import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { FileImage, Plus, Trash2, Upload } from 'lucide-react';
import { Modal } from '@/components/ui/Modal/Modal';
import { PRODUCT_GROUP_LABELS } from '@/domain/constants';
import { quoteTemplateInputSchema } from '@/schemas/crmSchemas';
import { useCrmStore } from '@/store/useCrmStore';
import type { ProductGroup, QuoteTemplate } from '@/types/crm';

interface QuoteTemplateModalProps {
  open: boolean;
  onClose: () => void;
  defaultProductGroup?: ProductGroup;
  onSaved?: (template: QuoteTemplate) => void;
}

const MAX_LETTERHEAD_DATAURL_CHARS = 42_000;

async function compressLetterheadImage(file: File): Promise<{
  dataUrl: string;
  base64: string;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Изображението не може да бъде прочетено.'));
      el.src = objectUrl;
    });

    const maxW = 1100;
    const scale = img.width > maxW ? maxW / img.width : 1;
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Компресията на изображения не се поддържа.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    for (const quality of [0.76, 0.62, 0.48, 0.35]) {
      const candidate = canvas.toDataURL('image/jpeg', quality);
      if (candidate.length <= MAX_LETTERHEAD_DATAURL_CHARS) {
        return { dataUrl: candidate, base64: candidate.split(',')[1] ?? '' };
      }
    }

    // Fallback smaller width if still above Sheets cell safe limit
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.min(720, w);
    smallCanvas.height = Math.max(1, Math.round((smallCanvas.width / w) * h));
    const sctx = smallCanvas.getContext('2d');
    if (!sctx) throw new Error('Изображението не можа да бъде компресирано.');
    sctx.fillStyle = '#FFFFFF';
    sctx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
    sctx.drawImage(img, 0, 0, smallCanvas.width, smallCanvas.height);
    const finalUrl = smallCanvas.toDataURL('image/jpeg', 0.45);
    if (finalUrl.length > MAX_LETTERHEAD_DATAURL_CHARS) {
      throw new Error('Изображението на бланката е твърде сложно/голямо; моля, изберете по-опростено PNG/JPG изображение за заглавна част.');
    }
    return { dataUrl: finalUrl, base64: finalUrl.split(',')[1] ?? '' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function QuoteTemplateModal({
  open,
  onClose,
  defaultProductGroup = 'prefab_materials',
  onSaved,
}: QuoteTemplateModalProps) {
  const quoteTemplates = useCrmStore((s) => s.quoteTemplates);
  const saveQuoteTemplate = useCrmStore((s) => s.saveQuoteTemplate);
  const deleteQuoteTemplate = useCrmStore((s) => s.deleteQuoteTemplate);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [productGroup, setProductGroup] = useState<ProductGroup>(defaultProductGroup);
  const [modelName, setModelName] = useState('');
  const [language, setLanguage] = useState<'en' | 'tr'>('en');
  const [headerTitle, setHeaderTitle] = useState('PROFORMA / B2B EXPORT QUOTATION');
  const [introText, setIntroText] = useState('');
  const [technicalSpecs, setTechnicalSpecs] = useState('');
  const [deliveryTerms, setDeliveryTerms] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [validityDays, setValidityDays] = useState('15');
  const [footerNote, setFooterNote] = useState('');
  const [letterheadDataUrl, setLetterheadDataUrl] = useState('');
  const [letterheadFileName, setLetterheadFileName] = useState('');
  const [letterheadBase64, setLetterheadBase64] = useState<string | undefined>(undefined);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (!editingId) {
      setProductGroup(defaultProductGroup);
    }
  }, [open, defaultProductGroup, editingId]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setProductGroup(defaultProductGroup);
    setModelName('');
    setLanguage('en');
    setHeaderTitle('PROFORMA / B2B EXPORT QUOTATION');
    setIntroText('');
    setTechnicalSpecs('');
    setDeliveryTerms('');
    setPaymentTerms('');
    setValidityDays('15');
    setFooterNote('');
    setLetterheadDataUrl('');
    setLetterheadFileName('');
    setLetterheadBase64(undefined);
    setError('');
  };

  const loadTemplateForEdit = (tpl: QuoteTemplate) => {
    setEditingId(tpl.id);
    setName(tpl.name);
    setProductGroup(tpl.productGroup);
    setModelName(tpl.modelName);
    setLanguage(tpl.language);
    setHeaderTitle(tpl.headerTitle);
    setIntroText(tpl.introText);
    setTechnicalSpecs(tpl.technicalSpecs);
    setDeliveryTerms(tpl.deliveryTerms);
    setPaymentTerms(tpl.paymentTerms);
    setValidityDays(String(tpl.validityDays || 15));
    setFooterNote(tpl.footerNote);
    setLetterheadDataUrl(tpl.letterheadDataUrl || '');
    setLetterheadFileName(tpl.letterheadFileName || '');
    setLetterheadBase64(undefined);
    setError('');
  };

  const handleLetterheadFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setError('Изображението за бланка / корица трябва да бъде във формат PNG, JPG или WebP.');
      return;
    }
    try {
      const compressed = await compressLetterheadImage(file);
      setLetterheadDataUrl(compressed.dataUrl);
      setLetterheadBase64(compressed.base64);
      setLetterheadFileName(file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Изображението не можа да бъде качено.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = quoteTemplateInputSchema.safeParse({
      id: editingId ?? undefined,
      name,
      productGroup,
      modelName,
      language,
      headerTitle,
      introText,
      technicalSpecs,
      deliveryTerms,
      paymentTerms,
      validityDays: Number(validityDays) || 15,
      footerNote,
      letterheadDataUrl,
      letterheadFileName,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Проверете полетата на шаблона.');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveQuoteTemplate({
        ...parsed.data,
        letterheadBase64,
      });
      onSaved?.(saved);
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Шаблонът не можа да бъде запазен.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="PDF шаблони за оферти (по продукт и модел)"
      subtitle="Запазете собствено изображение за бланка и редактируеми текстови блокове за всеки продукт/модел."
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Existing Saved Templates */}
        {quoteTemplates.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                Запазени шаблони ({quoteTemplates.length})
              </p>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="kcrm-orange-text inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Създай нов шаблон
                </button>
              )}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {quoteTemplates.map((tpl) => {
                const selected = editingId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-xs ${
                      selected
                        ? 'border-[#F37321] bg-amber-50/70 dark:bg-amber-950/30'
                        : 'border-zinc-200 bg-zinc-50/80 dark:border-zinc-800 dark:bg-zinc-900'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => loadTemplateForEdit(tpl)}
                      className="min-w-0 flex-1 text-start"
                    >
                      <p className="truncate font-bold text-zinc-900 dark:text-white">
                        {tpl.name}
                      </p>
                      <p className="truncate text-[11px] text-zinc-500">
                        {PRODUCT_GROUP_LABELS[tpl.productGroup]} · {tpl.modelName} ·{' '}
                        {tpl.language.toUpperCase()}
                        {tpl.letterheadDataUrl ? ' · С бланка' : ''}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (editingId === tpl.id) resetForm();
                        void deleteQuoteTemplate(tpl.id);
                      }}
                      aria-label={`Изтрий шаблон ${tpl.name}`}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-100 hover:text-rose-700 dark:hover:bg-rose-950/60"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Create / Edit Template Form */}
        <form onSubmit={handleSubmit} className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
          <p className="text-xs font-extrabold text-zinc-900 dark:text-white">
            {editingId ? 'Редактирай шаблон' : 'Добави нов шаблон за продукт / модел'}
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="qtpl-name" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Име на шаблон *
              </label>
              <input
                id="qtpl-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Напр. Прес панел стандарт — Експортен шаблон"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              />
            </div>

            <div>
              <label htmlFor="qtpl-model" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Модел / Тип продукт *
              </label>
              <input
                id="qtpl-model"
                type="text"
                required
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                placeholder="Напр. Прес панел стандарт 90м² / Сглобяема къща 120м²"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              />
            </div>

            <div>
              <label htmlFor="qtpl-group" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Продуктова група *
              </label>
              <select
                id="qtpl-group"
                value={productGroup}
                onChange={(e) => setProductGroup(e.target.value as ProductGroup)}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              >
                {Object.entries(PRODUCT_GROUP_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="qtpl-lang" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Език на шаблона
                </label>
                <select
                  id="qtpl-lang"
                  value={language}
                  onChange={(e) => {
                    const nextLang = e.target.value as 'en' | 'tr';
                    setLanguage(nextLang);
                    if (
                      headerTitle === 'PROFORMA / B2B EXPORT QUOTATION' ||
                      headerTitle === 'ПРЕДВАРИТЕЛНА ОФЕРТА / B2B ПРОФОРМА'
                    ) {
                      setHeaderTitle(
                        nextLang === 'tr'
                          ? 'ПРЕДВАРИТЕЛНА ОФЕРТА / B2B ПРОФОРМА'
                          : 'PROFORMA / B2B EXPORT QUOTATION',
                      );
                    }
                  }}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                >
                  <option value="en">Английски (EN)</option>
                  <option value="tr">Турски (TR)</option>
                </select>
              </div>
              <div>
                <label htmlFor="qtpl-validity" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Валидност (дни)
                </label>
                <input
                  id="qtpl-validity"
                  type="number"
                  min={1}
                  max={365}
                  value={validityDays}
                  onChange={(e) => setValidityDays(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Letterhead / Cover Header Image Upload */}
          <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileImage className="h-4 w-4 text-[#F37321]" />
                <div>
                  <p className="text-xs font-bold text-zinc-900 dark:text-white">
                    Изображение за бланка / корица (по избор — PNG / JPG)
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Ако качите изображение, вашият дизайн на бланка ще се показва в горната част на PDF офертата.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:border-[#F37321] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                  <Upload className="h-3.5 w-3.5 text-[#F37321]" />
                  <span>{letterheadDataUrl ? 'Смени' : 'Качи бланка'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleLetterheadFile(e)}
                    aria-label="Избери изображение за бланка"
                    className="hidden"
                  />
                </label>
                {letterheadDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setLetterheadDataUrl('');
                      setLetterheadFileName('');
                      setLetterheadBase64(undefined);
                    }}
                    className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                  >
                    Премахни
                  </button>
                )}
              </div>
            </div>
            {letterheadDataUrl && (
              <div className="mt-2.5 overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
                <img
                  src={letterheadDataUrl}
                  alt={letterheadFileName || 'Качено изображение за бланка'}
                  className="max-h-24 w-full object-cover"
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="qtpl-title" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Заглавие в горната част на PDF *
            </label>
            <input
              id="qtpl-title"
              type="text"
              required
              value={headerTitle}
              onChange={(e) => setHeaderTitle(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="qtpl-intro" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Уводен текст <span className="font-normal text-zinc-400">(поддържат се {`{{firma}}`}, {`{{yetkili}}`}, {`{{ulke}}`}, {`{{proje}}`})</span>
            </label>
            <textarea
              id="qtpl-intro"
              rows={2}
              value={introText}
              onChange={(e) => setIntroText(e.target.value)}
              placeholder="Dear {{yetkili}}, please find our quotation for {{firma}} ({{ulke}})..."
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="qtpl-specs" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Техническа спецификация и характеристики на модела
            </label>
            <textarea
              id="qtpl-specs"
              rows={3}
              value={technicalSpecs}
              onChange={(e) => setTechnicalSpecs(e.target.value)}
              placeholder="Дебелина на стенен панел, метална конструкция, изолация, покрив, дограма..."
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="qtpl-delivery" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Условия за доставка и производство
              </label>
              <textarea
                id="qtpl-delivery"
                rows={2}
                value={deliveryTerms}
                onChange={(e) => setDeliveryTerms(e.target.value)}
                placeholder="Срок на производство, товарене, Incoterms..."
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              />
            </div>
            <div>
              <label htmlFor="qtpl-payment" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Условия на плащане
              </label>
              <textarea
                id="qtpl-payment"
                rows={2}
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                placeholder="50% при договор, 40% при експедиция, 10% след монтажа..."
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="qtpl-footer" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Бележка отдолу / Ред за подпис
            </label>
            <input
              id="qtpl-footer"
              type="text"
              value={footerNote}
              onChange={(e) => setFooterNote(e.target.value)}
              placeholder="Цените са без ДДС / митнически такси..."
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-rose-600">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
            >
              Затвори
            </button>
            <button
              type="submit"
              disabled={saving}
              aria-label="Запази шаблона за оферта"
              className="kcrm-orange-btn rounded-xl px-4 py-2 text-xs disabled:opacity-60"
            >
              {saving ? 'Запазване...' : editingId ? 'Обнови шаблона' : 'Запази шаблона'}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
