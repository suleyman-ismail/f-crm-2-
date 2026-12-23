import { z } from 'zod';

export const userRoleSchema = z.enum(['SUPER_ADMIN', 'ADMIN', 'SALES', 'VIEWER']);

export const customerStageSchema = z.enum([
  'new_lead',
  'quote_preparing',
  'quote_sent',
  'accepted',
  'in_production',
  'delivered',
  'in_installation',
  'completed',
  'passive',
  'lost_customer',
  'lost_quote',
  'rejected',
]);

export const productGroupSchema = z.enum([
  'prefab_materials',
  'light_steel',
  'flatpack_container',
  'steel_hangar',
  'workforce_camp',
  'other',
]);

export const cardColorSchema = z.enum(['white', 'amber', 'sand', 'sage', 'ice', 'coral']);

export const customerTagColorSchema = z.enum([
  'orange',
  'blue',
  'emerald',
  'purple',
  'rose',
  'amber',
  'cyan',
  'indigo',
  'teal',
  'slate',
]);

export const customerCardColorSchema = z.enum([
  'default',
  'amber',
  'emerald',
  'sky',
  'violet',
  'rose',
  'cyan',
  'sand',
  'slate',
]);

export const customerTagSchema = z.object({
  id: z.string().trim().min(1).max(48),
  label: z.string().trim().min(1, 'Името на етикета е задължително').max(32, 'Името на етикета може да бъде най-много 32 символа'),
  color: customerTagColorSchema,
});

export const workspaceBucketSchema = z.enum(['note', 'client_file', 'our_doc']);

export const currencyCodeSchema = z.enum(['EUR', 'USD', 'TRY']);

export const pricingUnitSchema = z.enum(['m²', 'm³', 'Adet']);

export const incotermsSchema = z.enum(['EXW', 'FOB', 'CIF', 'DAP', 'DDP']);

export const logisticsOwnerSchema = z.enum(['customer', 'kadnar', 'shared']);

export const calendarEventTypeSchema = z.enum([
  'shipment',
  'meeting',
  'installation',
  'team_meeting',
  'payment',
]);

export const loginInputSchema = z.object({
  username: z.string().trim().min(2, 'Потребителското име трябва да е поне 2 символа').max(64),
  password: z.string().min(4, 'Паролата трябва да е поне 4 символа').max(128),
});

export const teamPhoneSchema = z
  .string()
  .trim()
  .max(40, 'Телефонният номер може да бъде най-много 40 символа')
  .refine(
    (v) => {
      if (!v) return true;
      const digits = v.replace(/[^\d]/g, '');
      return digits.length >= 7 && digits.length <= 20;
    },
    'Въведете валиден WhatsApp / телефонен номер (с код на държава, напр. +359 8xx...)',
  );

export const createUserInputSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Потребителското име трябва да е поне 3 символа')
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Може да се използват само букви, цифри, точка, долна черта и тире'),
  password: z.string().min(6, 'Паролата трябва да е поне 6 символа').max(128),
  fullName: z.string().trim().min(2, 'Името и фамилията са задължителни').max(100),
  email: z.string().trim().email('Въведете валиден имейл адрес').or(z.literal('')),
  phone: teamPhoneSchema.optional().default(''),
  role: userRoleSchema,
  canViewCosts: z.boolean(),
});

export const updateOwnProfileInputSchema = z.object({
  fullName: z.string().trim().min(2, 'Името и фамилията трябва да са поне 2 символа').max(100),
  username: z
    .string()
    .trim()
    .min(3, 'Потребителското име трябва да е поне 3 символа')
    .max(40, 'Потребителското име може да бъде най-много 40 символа')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Потребителското име може да съдържа само букви, цифри, точка, долна черта и тире'),
  email: z.string().trim().email('Въведете валиден имейл адрес').max(120).or(z.literal('')),
  phone: teamPhoneSchema.optional().default(''),
});

export const customerInputSchema = z.object({
  companyName: z.string().trim().min(2, 'Името на фирмата или клиента е задължително').max(160),
  contactName: z.string().trim().max(120).default(''),
  phone: z.string().trim().min(5, 'Въведете валиден телефонен номер').max(40),
  email: z.string().trim().email('Въведете валиден имейл адрес').or(z.literal('')).default(''),
  country: z.string().trim().min(2, 'Държавата е задължителна').max(80),
  city: z.string().trim().max(80).default(''),
  address: z.string().trim().max(400).default(''),
  productGroup: productGroupSchema.default('prefab_materials'),
  stage: customerStageSchema.default('new_lead'),
  rejectionReason: z.string().trim().max(300).default(''),
  includesInstallation: z.boolean().default(false),
  tags: z.array(z.string().trim().min(1).max(48)).max(12).default([]),
  cardColor: customerCardColorSchema.default('default'),
  pinned: z.boolean().default(false),
  assignedTo: z.string().trim().default(''),
});

export const workspaceItemInputSchema = z.object({
  id: z.string().optional(),
  customerId: z.string().min(1),
  bucket: workspaceBucketSchema,
  title: z.string().trim().min(1, 'Заглавието е задължително').max(200),
  content: z.string().max(10000).default(''),
  color: cardColorSchema.default('white'),
  pinned: z.boolean().default(false),
  fileName: z.string().max(260).default(''),
  mimeType: z.string().max(120).default(''),
  fileSize: z.number().nonnegative().default(0),
  driveFileId: z.string().default(''),
  driveUrl: z.string().default(''),
  previewDataUrl: z.string().optional(),
  versionLabel: z.string().max(24).default(''),
});

export const pricingItemInputSchema = z
  .object({
    id: z.string().optional(),
    customerId: z.string().min(1),
    itemName: z.string().trim().min(1, 'Името на позицията е задължително').max(200),
    unit: pricingUnitSchema.default('m²'),
    quantity: z.number().positive('Количеството трябва да е по-голямо от нула'),
    supplierName: z.string().trim().max(160).optional(),
    costPrice: z.number().nonnegative().optional(),
    costCurrency: currencyCodeSchema.optional(),
    sellPrice: z.number().nonnegative(),
    sellCurrency: currencyCodeSchema.default('EUR'),
    fxUsdToEur: z.number().nonnegative().default(0),
    fxTryToEur: z.number().nonnegative().default(0),
    notes: z.string().max(500).default(''),
  })
  .superRefine((val, ctx) => {
    const needsUsd =
      val.sellCurrency === 'USD' ||
      (typeof val.costPrice === 'number' && val.costPrice > 0 && val.costCurrency === 'USD');
    const needsTry =
      val.sellCurrency === 'TRY' ||
      (typeof val.costPrice === 'number' && val.costPrice > 0 && val.costCurrency === 'TRY');
    if (needsUsd && !(val.fxUsdToEur > 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fxUsdToEur'],
        message: 'Когато е избран USD, трябва да се въведе актуалният курс „1 USD = EUR“.',
      });
    }
    if (needsTry && !(val.fxTryToEur > 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fxTryToEur'],
        message: 'Когато е избран TRY, трябва да се въведе актуалният курс „1 TRY = EUR“.',
      });
    }
  });

export const logisticsPaymentInputSchema = z.object({
  id: z.string().optional(),
  customerId: z.string().min(1),
  logisticsOwner: logisticsOwnerSchema.default('customer'),
  incoterms: incotermsSchema.default('EXW'),
  container40hcCount: z.number().int().nonnegative().default(0),
  truckCount: z.number().int().nonnegative().default(0),
  destinationPort: z.string().trim().max(160).default(''),
  leadTimeDays: z.number().int().positive().default(21),
  notes: z.string().max(1000).default(''),
});

export const taskInputSchema = z.object({
  id: z.string().optional(),
  customerId: z.string().default(''),
  title: z.string().trim().min(1, 'Заглавието на задачата е задължително').max(220),
  notes: z.string().max(1000).default(''),
  dueAt: z.string().default(''),
  assignedTo: z.string().default(''),
  notifyUsers: z.array(z.string()).default([]),
});

export const calendarEventInputSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(2, 'Заглавието на събитието е задължително').max(180),
  type: calendarEventTypeSchema,
  customerId: z.string().default(''),
  startAt: z.string().min(1, 'Началната дата и час са задължителни'),
  endAt: z.string().default(''),
  description: z.string().max(2000).default(''),
  visibleTo: z.array(z.string()).min(1, 'Трябва да изберете поне един човек или Целия екип'),
  notifyEmail: z.boolean().default(true),
});

export const journalDecisionSchema = z.object({
  id: z.string().min(1),
  text: z.string().trim().min(1).max(500),
  ownerId: z.string().default(''),
  dueDate: z.string().default(''),
  status: z.enum(['open', 'in_progress', 'done']).default('open'),
});

export const journalEntryInputSchema = z.object({
  id: z.string().optional(),
  date: z.string().min(1, 'Датата е задължителна'),
  title: z.string().trim().min(2, 'Заглавието на срещата или решението е задължително').max(200),
  attendees: z.array(z.string()).default([]),
  summary: z.string().max(5000).default(''),
  decisions: z.array(journalDecisionSchema).default([]),
  isMilestone: z.boolean().default(false),
  milestoneTag: z.string().max(80).default(''),
  pinned: z.boolean().default(false),
  color: cardColorSchema.default('white'),
});

const EMAIL_LIST_REGEX = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;

function validateEmailListField(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (/[\r\n]/.test(trimmed)) return false;
  const parts = trimmed
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length > 5) return false;
  return parts.every((addr) => EMAIL_LIST_REGEX.test(addr) && addr.length <= 160);
}

export const quoteTemplateInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, 'Името на шаблона трябва да е поне 2 символа').max(120),
  productGroup: productGroupSchema,
  modelName: z.string().trim().min(1, 'Името на модела / типа продукт е задължително').max(100),
  language: z.enum(['en', 'tr']).default('en'),
  headerTitle: z.string().trim().min(2, 'Заглавието на PDF документа е задължително').max(140),
  introText: z.string().trim().max(4000).default(''),
  technicalSpecs: z.string().trim().max(8000).default(''),
  paymentTerms: z.string().trim().max(3000).default(''),
  deliveryTerms: z.string().trim().max(3000).default(''),
  validityDays: z.number().int().min(1).max(365).default(15),
  footerNote: z.string().trim().max(1000).default(''),
  letterheadDataUrl: z.string().max(45000).default(''),
  letterheadFileName: z.string().max(160).default(''),
});

export const customerProjectInputSchema = z.object({
  id: z.string().optional(),
  customerId: z.string().min(1),
  projectName: z.string().trim().min(2, 'Името на проекта / поръчката е задължително').max(140),
  productGroup: productGroupSchema.default('prefab_materials'),
  modelName: z.string().trim().max(100).default(''),
  country: z.string().trim().min(2, 'Държавата на доставка е задължителна').max(80),
  city: z.string().trim().max(80).default(''),
  deliveryAddress: z.string().trim().max(400).default(''),
  stage: customerStageSchema.default('new_lead'),
  estimatedValueEur: z.number().min(0).default(0),
  includesInstallation: z.boolean().default(false),
  notes: z.string().trim().max(4000).default(''),
});

export const sendCustomerEmailInputSchema = z.object({
  customerId: z.string().min(1, 'Идентификаторът на клиента е задължителен'),
  to: z
    .string()
    .trim()
    .min(3, 'Имейл адресът на получателя е задължителен')
    .refine(validateEmailListField, 'Въведете един или повече валидни имейл адреса (най-много 5)'),
  cc: z
    .string()
    .trim()
    .default('')
    .refine(validateEmailListField, 'Въведете валидни имейл адреси в полето CC (най-много 5)'),
  from: z.string().trim().max(160).optional(),
  senderName: z.string().trim().max(80).optional(),
  replyTo: z
    .string()
    .trim()
    .max(160)
    .optional()
    .refine((v) => !v || validateEmailListField(v), 'Въведете валиден адрес за отговор'),
  subject: z
    .string()
    .trim()
    .min(1, 'Темата на имейла е задължителна')
    .max(200, 'Темата на имейла може да бъде най-много 200 символа'),
  body: z
    .string()
    .trim()
    .min(1, 'Текстът на имейла не може да бъде празен')
    .max(15000, 'Текстът на имейла може да бъде най-много 15 000 символа'),
  workspaceItemIds: z.array(z.string().min(1)).max(10).default([]),
  saveLocalAttachmentsToDrive: z.boolean().default(true),
  logAsNote: z.boolean().default(false),
});

export const approveInboundEmailInputSchema = z.object({
  id: z.string().trim().min(1, 'Идентификаторът на имейл записа е задължителен'),
  companyName: z.string().trim().min(2, 'Името на фирмата или клиента трябва да е поне 2 символа').max(160),
  contactName: z.string().trim().max(120).default(''),
  phone: z
    .string()
    .trim()
    .max(40, 'Телефонът може да бъде най-много 40 символа')
    .default('')
    .refine(
      (v) => !v || v.length >= 5,
      'Ако въвеждате телефон, той трябва да е поне 5 символа (може да остане празен)',
    ),
  country: z.string().trim().min(2, 'Държавата трябва да е поне 2 символа').max(80),
  city: z.string().trim().max(80).default(''),
  productGroup: productGroupSchema.default('prefab_materials'),
  assignedTo: z.string().trim().max(64).default(''),
});

export const linkInboundEmailInputSchema = z.object({
  id: z.string().trim().min(1, 'Идентификаторът на имейл записа е задължителен'),
  customerId: z.string().trim().min(1, 'Трябва да изберете клиент за свързване'),
});
