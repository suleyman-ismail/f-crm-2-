import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, FolderKanban, Palette, Pin, Tag } from 'lucide-react';
import { CustomerCardColorSwatches } from '@/components/ui/CustomerTagPicker/CustomerTagPicker';
import { Modal } from '@/components/ui/Modal/Modal';
import {
  EXPORT_COUNTRIES,
  PRODUCT_GROUP_LABELS,
  getCustomerTagColorMeta,
  getVisibleStages,
} from '@/domain/constants';
import { findDuplicateCustomers } from '@/domain/customerDuplicates';
import { canWrite } from '@/domain/permissions';
import { customerInputSchema } from '@/schemas/crmSchemas';
import { useCrmStore } from '@/store/useCrmStore';
import type { Customer, CustomerCardColor, CustomerStage, ProductGroup } from '@/types/crm';

interface NewCustomerModalProps {
  open: boolean;
  onClose: () => void;
  editingCustomer?: Customer | null;
}

export function NewCustomerModal({ open, onClose, editingCustomer }: NewCustomerModalProps) {
  const createCustomer = useCrmStore((s) => s.createCustomer);
  const updateCustomer = useCrmStore((s) => s.updateCustomer);
  const openCustomer = useCrmStore((s) => s.openCustomer);
  const customers = useCrmStore((s) => s.customers);
  const users = useCrmStore((s) => s.users);
  const customerTags = useCrmStore((s) => s.customerTags);
  const currentUser = useCrmStore((s) => s.user);

  const [companyName, setCompanyName] = useState(editingCustomer?.companyName ?? '');
  const [contactName, setContactName] = useState(editingCustomer?.contactName ?? '');
  const [phone, setPhone] = useState(editingCustomer?.phone ?? '');
  const [email, setEmail] = useState(editingCustomer?.email ?? '');
  const [country, setCountry] = useState(editingCustomer?.country ?? 'България');
  const [city, setCity] = useState(editingCustomer?.city ?? '');
  const [address, setAddress] = useState(editingCustomer?.address ?? '');
  const [productGroup, setProductGroup] = useState<ProductGroup>(
    editingCustomer?.productGroup ?? 'prefab_materials',
  );
  const [stage, setStage] = useState<CustomerStage>(editingCustomer?.stage ?? 'new_lead');
  const [includesInstallation, setIncludesInstallation] = useState(
    editingCustomer?.includesInstallation ?? false,
  );
  const [selectedTags, setSelectedTags] = useState<string[]>(editingCustomer?.tags ?? []);
  const [cardColor, setCardColor] = useState<CustomerCardColor>(
    editingCustomer?.cardColor ?? 'default',
  );
  const [pinned, setPinned] = useState<boolean>(Boolean(editingCustomer?.pinned));
  const [tagLimitWarning, setTagLimitWarning] = useState('');
  const [assignedTo, setAssignedTo] = useState(
    editingCustomer?.assignedTo ?? currentUser?.id ?? '',
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingCustomer) {
      setCompanyName(editingCustomer.companyName);
      setContactName(editingCustomer.contactName);
      setPhone(editingCustomer.phone);
      setEmail(editingCustomer.email);
      setCountry(editingCustomer.country);
      setCity(editingCustomer.city);
      setAddress(editingCustomer.address);
      setProductGroup(editingCustomer.productGroup);
      setStage(editingCustomer.stage);
      setIncludesInstallation(editingCustomer.includesInstallation);
      setSelectedTags(editingCustomer.tags ?? []);
      setCardColor(editingCustomer.cardColor ?? 'default');
      setPinned(Boolean(editingCustomer.pinned));
      setAssignedTo(editingCustomer.assignedTo || currentUser?.id || '');
    } else {
      setCardColor('default');
      setPinned(false);
    }
    setError('');
    setTagLimitWarning('');
  }, [open, editingCustomer, currentUser?.id]);

  const duplicateMatches = useMemo(
    () =>
      findDuplicateCustomers(customers, {
        phone,
        email,
        excludeId: editingCustomer?.id,
      }),
    [customers, phone, email, editingCustomer?.id],
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!canWrite(currentUser)) {
      setError('Нямате права за запис за това действие.');
      return;
    }
    const parsed = customerInputSchema.safeParse({
      companyName,
      contactName,
      phone,
      email,
      country,
      city,
      address,
      productGroup,
      stage,
      rejectionReason: editingCustomer?.rejectionReason ?? '',
      includesInstallation,
      tags: selectedTags,
      cardColor,
      pinned,
      assignedTo,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Моля, проверете задължителните полета.');
      return;
    }

    setSaving(true);
    try {
      if (editingCustomer) {
        await updateCustomer(editingCustomer.id, parsed.data);
        onClose();
      } else {
        const created = await createCustomer(parsed.data);
        setCompanyName('');
        setContactName('');
        setPhone('');
        setEmail('');
        setCity('');
        setAddress('');
        setIncludesInstallation(false);
        setSelectedTags([]);
        setCardColor('default');
        setPinned(false);
        onClose();
        openCustomer(created.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Клиентът не можа да бъде запазен.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingCustomer ? 'Редактиране на профила на клиента' : 'Добави нов клиент'}
      subtitle="При добавяне колегите ви от екипа получават автоматично известие."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="cus-company" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Клиент / Име на фирма *
            </label>
            <input
              id="cus-company"
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Напр. СтройГруп ЕООД"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="cus-contact" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Лице за контакт
            </label>
            <input
              id="cus-contact"
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Напр. Иван Петров"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="cus-phone" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Телефон / WhatsApp * (с код на държавата)
            </label>
            <input
              id="cus-phone"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+359 88 123 4567"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="cus-email" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Имейл адрес
            </label>
            <input
              id="cus-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="office@flexi-home.eu"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>
        </div>

        {duplicateMatches.length > 0 && (
          <div
            role="alert"
            className="space-y-2 rounded-xl border-2 border-amber-400 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-100"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F37321]" />
              <div>
                <p className="font-extrabold">
                  Вече съществува клиент с този телефон или имейл!
                </p>
                <p className="mt-0.5 text-[11px] opacity-85">
                  Ако това е нова поръчка/проект на същия клиент, добавете нов проект към съществуващия запис, вместо да създавате дубликат.
                </p>
              </div>
            </div>
            <div className="space-y-1.5">
              {duplicateMatches.map(({ customer: dup, matchBy }) => (
                <div
                  key={dup.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/80 bg-white px-2.5 py-2 dark:border-amber-800 dark:bg-zinc-900"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-zinc-900 dark:text-white">
                      {dup.companyName}
                    </p>
                    <p className="truncate text-[11px] text-zinc-500">
                      {[dup.phone, dup.email, dup.country].filter(Boolean).join(' · ')} (
                      {matchBy === 'both'
                        ? 'Съвпадат телефон + имейл'
                        : matchBy === 'phone'
                          ? 'Съвпада телефон'
                          : 'Съвпада имейл'}
                      )
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      openCustomer(dup.id, false, 'projects');
                    }}
                    className="kcrm-orange-btn inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px]"
                  >
                    <FolderKanban className="h-3.5 w-3.5" />
                    Добави проект към клиента
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">

          <div>
            <label htmlFor="cus-country" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Държава *
            </label>
            <input
              id="cus-country"
              list="export-countries-list"
              required
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
            <datalist id="export-countries-list">
              {EXPORT_COUNTRIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div>
            <label htmlFor="cus-city" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Град
            </label>
            <input
              id="cus-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Напр. София / Пловдив"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label htmlFor="cus-address" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Пълен адрес
          </label>
          <textarea
            id="cus-address"
            rows={2}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Улица, индустриална зона, пощенски код или адрес на обекта"
            className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="cus-product" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Продуктова група
            </label>
            <select
              id="cus-product"
              value={productGroup}
              onChange={(e) => setProductGroup(e.target.value as ProductGroup)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            >
              {Object.entries(PRODUCT_GROUP_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="cus-stage" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Статус на клиента
            </label>
            <select
              id="cus-stage"
              value={stage}
              onChange={(e) => setStage(e.target.value as CustomerStage)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            >
              {getVisibleStages(includesInstallation).map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="cus-owner" className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Отговорен търговец
            </label>
            <select
              id="cus-owner"
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#F37321] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div>
            <p className="text-sm font-semibold text-zinc-900 dark:text-white">
              Монтажът ще се извърши от нас
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Когато е включено, етапът &quot;В монтаж&quot; се показва автоматично в процеса на клиента.
            </p>
          </div>
          <input
            type="checkbox"
            checked={includesInstallation}
            onChange={(e) => setIncludesInstallation(e.target.checked)}
            className="h-5 w-5 accent-[#F37321]"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              <Palette className="h-3.5 w-3.5 text-[#F37321]" />
              <span>Цвят на картата (оцветява цялата карта)</span>
            </p>
            <CustomerCardColorSwatches
              value={cardColor}
              onChange={setCardColor}
              size="md"
            />
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-3 dark:border-zinc-800 dark:bg-zinc-900/70">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-white">
                <Pin className="h-3.5 w-3.5 text-[#F37321]" />
                <span>Закачи отгоре (малък квадрат)</span>
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Остава фиксиран отгоре като малка квадратна карта с данни и етикети.
              </p>
            </div>
            <input
              type="checkbox"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
              className="h-5 w-5 accent-[#F37321]"
            />
          </label>
        </div>

        <div className="space-y-1.5 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Етикети на клиента (от какво се интересува?)
            </p>
            <span className="text-[11px] font-semibold text-zinc-500">
              {selectedTags.length}/12
            </span>
          </div>
          {tagLimitWarning && (
            <p
              role="status"
              className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
            >
              {tagLimitWarning}
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {customerTags.map((tag) => {
              const active = selectedTags.includes(tag.id);
              const meta = getCustomerTagColorMeta(tag.color);
              return (
                <button
                  key={tag.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setSelectedTags((prev) => {
                      if (prev.includes(tag.id)) {
                        setTagLimitWarning('');
                        return prev.filter((id) => id !== tag.id);
                      }
                      if (prev.length >= 12) {
                        setTagLimitWarning('Към един клиент могат да се изберат най-много 12 етикета.');
                        return prev;
                      }
                      setTagLimitWarning('');
                      return [...prev, tag.id];
                    })
                  }
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold transition ${
                    active
                      ? `${meta.pillClass} ring-2 ring-[#F37321]/60`
                      : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                  }`}
                >
                  <Tag
                    aria-hidden="true"
                    className="h-3 w-3 shrink-0"
                    style={{ color: meta.dotColor, fill: meta.dotColor }}
                  />
                  {tag.label}
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-zinc-300 px-4 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Отказ
          </button>
          <button
            type="submit"
            disabled={saving}
            className="kcrm-orange-btn rounded-xl px-5 py-2.5 text-sm disabled:opacity-60"
          >
            {saving ? 'Запазване...' : editingCustomer ? 'Запази промените' : 'Запази клиента'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
