import type {
  CalendarEventType,
  CardColor,
  ChangelogRelease,
  CustomerCardColor,
  CustomerStage,
  CustomerTag,
  CustomerTagColor,
  LogisticsResponsibility,
  PricingUnit,
  ProductGroup,
  UserRole,
} from '@/types/crm';

export const APP_VERSION = '1.2.3';
export const GENERAL_CHAT_ID = '__team_general__';

export const PRICING_UNITS: Array<{ value: PricingUnit; label: string }> = [
  { value: 'm²', label: 'м²' },
  { value: 'm³', label: 'м³' },
  { value: 'Adet', label: 'бр.' },
];

export interface CustomerTagColorMeta {
  id: CustomerTagColor;
  label: string;
  dotColor: string;
  pillClass: string;
}

export const CUSTOMER_TAG_COLORS: CustomerTagColorMeta[] = [
  {
    id: 'orange',
    label: 'Оранжев',
    dotColor: '#F37321',
    pillClass:
      'bg-orange-100 text-orange-950 border-orange-300 dark:bg-orange-950/75 dark:text-orange-200 dark:border-orange-700',
  },
  {
    id: 'blue',
    label: 'Син',
    dotColor: '#2563EB',
    pillClass:
      'bg-blue-100 text-blue-950 border-blue-300 dark:bg-blue-950/75 dark:text-blue-200 dark:border-blue-700',
  },
  {
    id: 'emerald',
    label: 'Зелен',
    dotColor: '#059669',
    pillClass:
      'bg-emerald-100 text-emerald-950 border-emerald-300 dark:bg-emerald-950/75 dark:text-emerald-200 dark:border-emerald-700',
  },
  {
    id: 'purple',
    label: 'Лилав',
    dotColor: '#7C3AED',
    pillClass:
      'bg-purple-100 text-purple-950 border-purple-300 dark:bg-purple-950/75 dark:text-purple-200 dark:border-purple-700',
  },
  {
    id: 'rose',
    label: 'Червен',
    dotColor: '#E11D48',
    pillClass:
      'bg-rose-100 text-rose-950 border-rose-300 dark:bg-rose-950/75 dark:text-rose-200 dark:border-rose-700',
  },
  {
    id: 'amber',
    label: 'Жълт',
    dotColor: '#D97706',
    pillClass:
      'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-950/75 dark:text-amber-200 dark:border-amber-700',
  },
  {
    id: 'cyan',
    label: 'Тюркоаз',
    dotColor: '#0891B2',
    pillClass:
      'bg-cyan-100 text-cyan-950 border-cyan-300 dark:bg-cyan-950/75 dark:text-cyan-200 dark:border-cyan-700',
  },
  {
    id: 'indigo',
    label: 'Тъмносин',
    dotColor: '#4F46E5',
    pillClass:
      'bg-indigo-100 text-indigo-950 border-indigo-300 dark:bg-indigo-950/75 dark:text-indigo-200 dark:border-indigo-700',
  },
  {
    id: 'teal',
    label: 'Петрол',
    dotColor: '#0D9488',
    pillClass:
      'bg-teal-100 text-teal-950 border-teal-300 dark:bg-teal-950/75 dark:text-teal-200 dark:border-teal-700',
  },
  {
    id: 'slate',
    label: 'Сив',
    dotColor: '#475569',
    pillClass:
      'bg-slate-200 text-slate-900 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600',
  },
];

export const DEFAULT_CUSTOMER_TAGS: CustomerTag[] = [
  { id: 'tag_press', label: 'Прес панел стандарт', color: 'orange' },
  { id: 'tag_karkas', label: 'Каркас (стоманена)', color: 'indigo' },
  { id: 'tag_reinforced', label: 'Усилена метална', color: 'emerald' },
  { id: 'tag_mobile', label: 'Мобилна къща на колела', color: 'blue' },
  { id: 'tag_credit', label: 'Банков кредит / Лизинг', color: 'purple' },
  { id: 'tag_urgent', label: 'Спешна оферта', color: 'rose' },
  { id: 'tag_turnkey', label: 'До ключ', color: 'amber' },
  { id: 'tag_shell', label: 'До тапа', color: 'cyan' },
];

export function getCustomerTagColorMeta(color: CustomerTagColor): CustomerTagColorMeta {
  return CUSTOMER_TAG_COLORS.find((c) => c.id === color) ?? CUSTOMER_TAG_COLORS[0];
}

export interface CustomerCardColorMeta {
  id: CustomerCardColor;
  label: string;
  swatch: string;
  stripeColor: string;
  surfaceClass: string;
  heroClass: string;
}

export const CUSTOMER_CARD_COLORS: CustomerCardColorMeta[] = [
  {
    id: 'default',
    label: 'По подразбиране',
    swatch: '#FFFFFF',
    stripeColor: '',
    surfaceClass: '',
    heroClass: 'border-zinc-200 bg-white dark:border-[#273244] dark:bg-[#181E29]',
  },
  {
    id: 'amber',
    label: 'Кехлибар',
    swatch: '#FBBF24',
    stripeColor: '#F59E0B',
    surfaceClass:
      'border-zinc-200/95 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-[#273244] dark:bg-[#181E29] dark:hover:border-slate-600 dark:hover:bg-slate-800/80',
    heroClass: 'border-zinc-200 bg-white dark:border-[#273244] dark:bg-[#181E29]',
  },
  {
    id: 'emerald',
    label: 'Изумруд',
    swatch: '#34D399',
    stripeColor: '#10B981',
    surfaceClass:
      'border-zinc-200/95 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-[#273244] dark:bg-[#181E29] dark:hover:border-slate-600 dark:hover:bg-slate-800/80',
    heroClass: 'border-zinc-200 bg-white dark:border-[#273244] dark:bg-[#181E29]',
  },
  {
    id: 'sky',
    label: 'Небесносин',
    swatch: '#38BDF8',
    stripeColor: '#0EA5E9',
    surfaceClass:
      'border-zinc-200/95 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-[#273244] dark:bg-[#181E29] dark:hover:border-slate-600 dark:hover:bg-slate-800/80',
    heroClass: 'border-zinc-200 bg-white dark:border-[#273244] dark:bg-[#181E29]',
  },
  {
    id: 'violet',
    label: 'Лавандула',
    swatch: '#A78BFA',
    stripeColor: '#8B5CF6',
    surfaceClass:
      'border-zinc-200/95 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-[#273244] dark:bg-[#181E29] dark:hover:border-slate-600 dark:hover:bg-slate-800/80',
    heroClass: 'border-zinc-200 bg-white dark:border-[#273244] dark:bg-[#181E29]',
  },
  {
    id: 'rose',
    label: 'Корал',
    swatch: '#FB7185',
    stripeColor: '#F43F5E',
    surfaceClass:
      'border-zinc-200/95 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-[#273244] dark:bg-[#181E29] dark:hover:border-slate-600 dark:hover:bg-slate-800/80',
    heroClass: 'border-zinc-200 bg-white dark:border-[#273244] dark:bg-[#181E29]',
  },
  {
    id: 'cyan',
    label: 'Тюркоаз',
    swatch: '#22D3EE',
    stripeColor: '#06B6D4',
    surfaceClass:
      'border-zinc-200/95 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-[#273244] dark:bg-[#181E29] dark:hover:border-slate-600 dark:hover:bg-slate-800/80',
    heroClass: 'border-zinc-200 bg-white dark:border-[#273244] dark:bg-[#181E29]',
  },
  {
    id: 'sand',
    label: 'Пясъчно',
    swatch: '#FDBA74',
    stripeColor: '#F37321',
    surfaceClass:
      'border-zinc-200/95 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-[#273244] dark:bg-[#181E29] dark:hover:border-slate-600 dark:hover:bg-slate-800/80',
    heroClass: 'border-zinc-200 bg-white dark:border-[#273244] dark:bg-[#181E29]',
  },
  {
    id: 'slate',
    label: 'Антрацит сиво',
    swatch: '#94A3B8',
    stripeColor: '#64748B',
    surfaceClass:
      'border-zinc-200/95 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-[#273244] dark:bg-[#181E29] dark:hover:border-slate-600 dark:hover:bg-slate-800/80',
    heroClass: 'border-zinc-200 bg-white dark:border-[#273244] dark:bg-[#181E29]',
  },
];

export function getCustomerCardColorMeta(color?: CustomerCardColor): CustomerCardColorMeta {
  if (!color) return CUSTOMER_CARD_COLORS[0];
  return CUSTOMER_CARD_COLORS.find((c) => c.id === color) ?? CUSTOMER_CARD_COLORS[0];
}

export const QUICK_CHAT_REACTIONS = ['👍', '✅', '🔥', '❤️', '🙏', '👀'] as const;

export const TEAM_CHAT_EMOJIS = [
  '👍', '✅', '🔥', '❤️', '🙏', '👀', '👏', '🤝',
  '🏠', '🏗️', '📄', '💰', '⚠️', '⏳', '🎯', '📞',
  '🚀', '⭐', '📌', '🛠️', '📊', '😊', '😉', '📐',
] as const;

export const LOGISTICS_OWNER_META: Record<
  LogisticsResponsibility,
  {
    label: string;
    shortLabel: string;
    description: string;
    defaultIncoterms: 'EXW' | 'CIF' | 'FOB';
    badgeClass: string;
  }
> = {
  customer: {
    label: 'От клиента',
    shortLabel: 'Клиент',
    description: 'Транспортът и логистиката се организират от клиента.',
    defaultIncoterms: 'EXW',
    badgeClass: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
  },
  kadnar: {
    label: 'От Flexi Home',
    shortLabel: 'Flexi Home',
    description: 'Доставката и транспортът се организират от Flexi Home.',
    defaultIncoterms: 'CIF',
    badgeClass: 'bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-200',
  },
  shared: {
    label: 'Съвместно',
    shortLabel: 'Съвместно',
    description: 'Споделена отговорност между Flexi Home и клиента.',
    defaultIncoterms: 'FOB',
    badgeClass: 'bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200',
  },
};

export const CHANGELOG_RELEASES: ChangelogRelease[] = [
  {
    version: '1.2.3',
    releasedAt: '2026-12-25',
    title: 'F CRM v1.2.3 — Тънък зебра списък и опростени раздели',
    highlights: [
      'Списъкът и таблицата с клиенти вече са с тънки зебра редове и цветна линия по етап вляво',
      'Колоните Фирма, Държава, Етап, Контакт и бързите действия (WhatsApp/Обаждане) са подравнени на фиксирани позиции',
      'Разделите в картата на клиента са съкратени до 4 основни (Обобщение, Бележки, Файлове/Оферти, Задачи), останалите са в меню „Други“',
    ],
  },
  {
    version: '1.2.2',
    releasedAt: '2026-12-24',
    title: 'F CRM v1.2.2 — Опростен мобилен интерфейс и меню „Още“',
    highlights: [
      'На мобилен екран търсенето и филтрите са събрани в един ред с бутон за отваряне на филтрите',
      'Мобилните карти на клиентите показват само име на фирма, етап, последен контакт и бърз WhatsApp бутон',
      'Долното мобилно меню е опростено с бутон „Още“ (Дневник, Задачи, Екипен чат, Обнови и Настройки)',
    ],
  },
  {
    version: '1.2.1',
    releasedAt: '2026-12-24',
    title: 'F CRM v1.2.1 — Chrome раздели, графики, Таблица и обиколка на новостите',
    highlights: [
      'Работни раздели в стил Chrome (сива лента, само активният раздел е бял)',
      'Интерактивни графики (Recharts) на таблото за разпределение по етапи и държави',
      'Нов сортируем изглед „Таблица“ (TanStack Table) с избор на видими колони и клавиатурна навигация',
      'Еднократна обиколка на новостите (FeatureTour) с плавни анимации, достъпна отново от „Какво ново“ и Настройки',
    ],
  },
  {
    version: '1.2.0',
    releasedAt: '2026-12-24',
    title: 'F CRM v1.2.0 — Статус „Пасивен“ и напомняния за проследяване',
    highlights: [
      'Нов статус „Пасивен“ за потенциални клиенти в изчакване (отделно от активните сделки и загубените)',
      'Отделни раздели Активни / Пасивни / Загубени / Всички в списъка и колона „Пасивни“ в таблото (Kanban)',
      'Прозорец при преместване в „Пасивен“ с бележка по избор и опционално напомняне за повторно обаждане (създава задача)',
      'Връщане в активни клиенти с едно натискане от списъка или от картата на клиента',
    ],
  },
  {
    version: '1.1.0',
    releasedAt: '2026-12-23',
    title: 'F CRM v1.1.0 — Странично меню, раздели и обновен интерфейс',
    highlights: [
      'Сгъваемо ляво странично меню и лента с много раздели на настолен екран (клиенти, календар, дневник, настройки)',
      'По-чиста цветова йерархия, тънки цветни акценти на картите, подобрен контраст в тъмна тема и плавни мобилни раздели',
      'Импортът от Excel е преместен в Настройки → Система; настройките за API връзка са видими само за администратори',
      'Вграден статичен шрифт Montserrat с пълна кирилица за PDF оферти и офлайн кеширане през Service Worker',
      'Напълно премахнат остатъчен Gmail/MailApp код от Google Apps Script бекенда (без излишни права за поща)',
    ],
  },
  {
    version: '1.0.0',
    releasedAt: '2026-12-23',
    title: 'F CRM v1.0.0 — Flexi Home',
    highlights: [
      'Самостоятелна CRM система за Flexi Home с чиста база данни без стари потребителски профили',
      'Без свързана входяща/изходяща поща във фонов режим',
      'Цветова тема и лого на Flexi Home (#F37321 / #111827 / #FFFFFF) и изцяло български интерфейс',
    ],
  },
];

export interface StageDefinition {
  id: CustomerStage;
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotColor: string;
  optionalInstallation?: boolean;
  isPassive?: boolean;
  isLost?: boolean;
  legacy?: boolean;
}

export const STAGE_DEFINITIONS: StageDefinition[] = [
  {
    id: 'new_lead',
    label: 'Нов клиент',
    shortLabel: 'Нов',
    badgeClass: 'border border-sky-300/90 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/80 dark:text-sky-200',
    dotColor: '#0284C7',
  },
  {
    id: 'quote_preparing',
    label: 'Подготовка на оферта',
    shortLabel: 'Подготовка',
    badgeClass: 'border border-amber-300/90 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/80 dark:text-amber-200',
    dotColor: '#D97706',
  },
  {
    id: 'quote_sent',
    label: 'Изпратена оферта',
    shortLabel: 'Изпратена',
    badgeClass: 'border border-orange-300/90 bg-orange-50 text-orange-950 dark:border-orange-800 dark:bg-orange-950/80 dark:text-orange-200',
    dotColor: '#F37321',
  },
  {
    id: 'accepted',
    label: 'Приета / Договор',
    shortLabel: 'Приета',
    badgeClass: 'border border-emerald-300/90 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-200',
    dotColor: '#059669',
  },
  {
    id: 'in_production',
    label: 'В производство',
    shortLabel: 'Производство',
    badgeClass: 'border border-violet-300/90 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950/80 dark:text-violet-200',
    dotColor: '#7C3AED',
  },
  {
    id: 'delivered',
    label: 'Доставена',
    shortLabel: 'Доставена',
    badgeClass: 'border border-teal-300/90 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/80 dark:text-teal-200',
    dotColor: '#0D9488',
  },
  {
    id: 'in_installation',
    label: 'В монтаж',
    shortLabel: 'Монтаж',
    badgeClass: 'border border-indigo-300/90 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/80 dark:text-indigo-200',
    dotColor: '#4F46E5',
    optionalInstallation: true,
  },
  {
    id: 'completed',
    label: 'Завършена',
    shortLabel: 'Завършена',
    badgeClass: 'border border-zinc-300 bg-zinc-100 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100',
    dotColor: '#52525B',
  },
  {
    id: 'passive',
    label: 'Пасивен',
    shortLabel: 'Пасивен',
    badgeClass: 'border border-slate-300/90 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200',
    dotColor: '#64748B',
    isPassive: true,
  },
  {
    id: 'lost_customer',
    label: 'Изгубен клиент',
    shortLabel: 'Изгубен',
    badgeClass: 'border border-rose-300/90 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/80 dark:text-rose-200',
    dotColor: '#E11D48',
    isLost: true,
  },
  {
    id: 'lost_quote',
    label: 'Отказана оферта',
    shortLabel: 'Отказана',
    badgeClass: 'border border-red-300/90 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/80 dark:text-red-200',
    dotColor: '#DC2626',
    isLost: true,
  },
  {
    id: 'rejected',
    label: 'Загубена (стара)',
    shortLabel: 'Загубена',
    badgeClass: 'border border-rose-300/90 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/80 dark:text-rose-200',
    dotColor: '#BE123C',
    isLost: true,
    legacy: true,
  },
];

export function getStageDef(stage: CustomerStage): StageDefinition {
  return STAGE_DEFINITIONS.find((s) => s.id === stage) ?? STAGE_DEFINITIONS[0];
}

export function getVisibleStages(includesInstallation: boolean): StageDefinition[] {
  return STAGE_DEFINITIONS.filter(
    (s) => !s.legacy && (!s.optionalInstallation || includesInstallation),
  );
}

export const PRODUCT_GROUP_LABELS: Record<ProductGroup, string> = {
  prefab_materials: 'Прес панел стандарт (16/10 см, EPS)',
  light_steel: 'Каркас (стоманена) — каменна вата',
  flatpack_container: 'Усилена метална (14/8 см, каменна вата)',
  steel_hangar: 'Двуетажна сглобяема къща',
  workforce_camp: 'Мобилна къща на колела',
  other: 'Друг проект',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Супер Админ',
  ADMIN: 'Админ',
  SALES: 'Търговски представител',
  VIEWER: 'Наблюдател',
};

export const CARD_COLORS: Record<
  CardColor,
  { label: string; bgClass: string; swatch: string; borderClass: string }
> = {
  white: {
    label: 'Бяло',
    bgClass: 'bg-white dark:bg-zinc-900',
    borderClass: 'border-zinc-200 dark:border-zinc-800',
    swatch: '#FFFFFF',
  },
  amber: {
    label: 'Flexi Оранж',
    bgClass: 'bg-orange-50 dark:bg-orange-950/40',
    borderClass: 'border-orange-300 dark:border-orange-700/60',
    swatch: '#FED7AA',
  },
  sand: {
    label: 'Пясъчно',
    bgClass: 'bg-stone-100 dark:bg-stone-900/70',
    borderClass: 'border-stone-300 dark:border-stone-700',
    swatch: '#E7E5E4',
  },
  sage: {
    label: 'Градински чай',
    bgClass: 'bg-emerald-50 dark:bg-emerald-950/40',
    borderClass: 'border-emerald-300 dark:border-emerald-700/60',
    swatch: '#A7F3D0',
  },
  ice: {
    label: 'Ледено синьо',
    bgClass: 'bg-sky-50 dark:bg-sky-950/40',
    borderClass: 'border-sky-300 dark:border-sky-700/60',
    swatch: '#BAE6FD',
  },
  coral: {
    label: 'Корал',
    bgClass: 'bg-rose-50 dark:bg-rose-950/40',
    borderClass: 'border-rose-300 dark:border-rose-700/60',
    swatch: '#FECDD3',
  },
};

export const CALENDAR_TYPE_META: Record<
  CalendarEventType,
  { label: string; badgeClass: string; dotColor: string }
> = {
  shipment: {
    label: 'Доставка / Експедиция',
    badgeClass: 'bg-orange-100 text-orange-950 dark:bg-orange-950 dark:text-orange-200',
    dotColor: '#F37321',
  },
  meeting: {
    label: 'Среща с клиент',
    badgeClass: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
    dotColor: '#0284C7',
  },
  installation: {
    label: 'Монтаж',
    badgeClass: 'bg-indigo-100 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200',
    dotColor: '#4F46E5',
  },
  team_meeting: {
    label: 'Екипна среща',
    badgeClass: 'bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200',
    dotColor: '#7C3AED',
  },
  payment: {
    label: 'Плащане / Аванс',
    badgeClass: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
    dotColor: '#059669',
  },
};

export interface KadnarCatalogAsset {
  id: string;
  title: string;
  subtitle: string;
  fileName: string;
  webUrl: string;
  whatsappTextEn: string;
}

export const KADNAR_CATALOGS_2026: KadnarCatalogAsset[] = [
  {
    id: 'cat-press',
    title: 'Flexi Home — Прес панел стандарт',
    subtitle: 'Фиброциментови прес панели + EPS изолация, с метална конструкция (16/10 см)',
    fileName: 'Flexi_Home_Press_Panel_Catalog.pdf',
    webUrl: 'https://flexi-home.eu',
    whatsappTextEn:
      'Здравейте от Flexi Home! Изпращаме информация за система Прес панел стандарт (16/10 см, EPS изолация, с метална конструкция): https://flexi-home.eu',
  },
  {
    id: 'cat-karkas',
    title: 'Flexi Home — Каркас (стоманена)',
    subtitle: 'Метален скелет + каменна вата (14/8 см)',
    fileName: 'Flexi_Home_Karkas_Catalog.pdf',
    webUrl: 'https://flexi-home.eu',
    whatsappTextEn:
      'Здравейте от Flexi Home! Изпращаме информация за система Каркас (стоманена) с каменна вата (14/8 см): https://flexi-home.eu',
  },
  {
    id: 'cat-reinforced',
    title: 'Flexi Home — Усилена метална',
    subtitle: 'Поцинкована стомана + каменна вата (14/8 см)',
    fileName: 'Flexi_Home_Reinforced_Steel_Catalog.pdf',
    webUrl: 'https://flexi-home.eu',
    whatsappTextEn:
      'Здравейте от Flexi Home! Изпращаме информация за система Усилена метална с каменна вата (14/8 см): https://flexi-home.eu',
  },
  {
    id: 'cat-mobile',
    title: 'Flexi Home — Мобилни къщи на колела',
    subtitle: 'Странджа, Рила, Пирин, Витоша, Родопи, Балкан (без фундамент)',
    fileName: 'Flexi_Home_Mobile_Homes_Catalog.pdf',
    webUrl: 'https://flexi-home.eu',
    whatsappTextEn:
      'Здравейте от Flexi Home! Разгледайте нашите мобилни къщи на колела (без фундамент и разрешително за строеж): https://flexi-home.eu',
  },
];

export const EXPORT_COUNTRIES: string[] = [
  'България',
  'Гърция',
  'Румъния',
  'Сърбия',
  'Северна Македония',
  'Германия',
  'Австрия',
  'Франция',
  'Италия',
  'Испания',
  'Нидерландия',
  'Белгия',
  'Великобритания',
  'Турция',
  'Друга',
];
