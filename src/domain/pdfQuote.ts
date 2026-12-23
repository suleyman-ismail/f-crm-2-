import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Customer,
  CustomerProject,
  LogisticsPayment,
  PricingItem,
  QuoteTemplate,
  WorkspaceItem,
} from '@/types/crm';
import { calculatePricingSummary, convertToEur, formatMoney } from './pricing';

export type QuoteLanguage = 'en' | 'tr';

export interface QuoteTemplateOverrides {
  headerTitle?: string;
  introText?: string;
  technicalSpecs?: string;
  paymentTerms?: string;
  deliveryTerms?: string;
  validityDays?: number;
  footerNote?: string;
}

export interface GeneratedQuotePdf {
  fileName: string;
  versionLabel: string;
  base64: string;
  dataUrl: string;
  sizeBytes: number;
  blob: Blob;
}

interface PdfFontCache {
  regular: string;
  bold: string;
}

let cachedMontserratFonts: PdfFontCache | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function fetchFontBase64(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (!buf || buf.byteLength < 1000) return null;
    return arrayBufferToBase64(buf);
  } catch {
    return null;
  }
}

async function ensureCyrillicFont(doc: jsPDF): Promise<{ fontName: 'Montserrat' | 'helvetica'; nativeCyrillic: boolean }> {
  if (!cachedMontserratFonts) {
    const [regular, bold] = await Promise.all([
      fetchFontBase64('./fonts/Montserrat-Regular.ttf'),
      fetchFontBase64('./fonts/Montserrat-Bold.ttf'),
    ]);
    if (regular && bold) {
      cachedMontserratFonts = { regular, bold };
    }
  }

  if (cachedMontserratFonts) {
    try {
      doc.addFileToVFS('Montserrat-Regular.ttf', cachedMontserratFonts.regular);
      doc.addFont('Montserrat-Regular.ttf', 'Montserrat', 'normal');
      doc.addFileToVFS('Montserrat-Bold.ttf', cachedMontserratFonts.bold);
      doc.addFont('Montserrat-Bold.ttf', 'Montserrat', 'bold');
      doc.setFont('Montserrat', 'normal');
      return { fontName: 'Montserrat', nativeCyrillic: true };
    } catch {
      return { fontName: 'helvetica', nativeCyrillic: false };
    }
  }

  return { fontName: 'helvetica', nativeCyrillic: false };
}

export function computeNextQuoteVersion(existingItems: WorkspaceItem[], customerId: string): string {
  const quoteDocs = existingItems.filter(
    (w) => w.customerId === customerId && w.bucket === 'our_doc' && /^v\d+$/i.test(w.versionLabel),
  );
  let maxVer = 0;
  for (const d of quoteDocs) {
    const n = Number(d.versionLabel.slice(1));
    if (Number.isFinite(n) && n > maxVer) maxVer = n;
  }
  return `v${maxVer + 1}`;
}

export function applyTemplatePlaceholders(
  text: string,
  customer: Customer,
  project?: CustomerProject | null,
): string {
  const projectLabel = project?.projectName || customer.companyName;
  const countryLabel = project?.country || customer.country;
  return text
    .replace(/\{\{\s*firma\s*\}\}/gi, customer.companyName)
    .replace(/\{\{\s*yetkili\s*\}\}/gi, customer.contactName || customer.companyName)
    .replace(/\{\{\s*ulke\s*\}\}/gi, countryLabel)
    .replace(/\{\{\s*proje\s*\}\}/gi, projectLabel);
}

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (/^data:image\/png/i.test(dataUrl)) return 'PNG';
  if (/^data:image\/webp/i.test(dataUrl)) return 'WEBP';
  return 'JPEG';
}

function ensurePageSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight > pageHeight - 24) {
    doc.addPage();
    return 18;
  }
  return currentY;
}

function drawTextSection(
  doc: jsPDF,
  title: string,
  body: string,
  startY: number,
  pageW: number,
  fontName: 'Montserrat' | 'helvetica',
  formatText: (s: string) => string,
): number {
  const trimmed = body.trim();
  if (!trimmed) return startY;
  const maxWidth = pageW - 28;
  const lines = doc.splitTextToSize(formatText(trimmed), maxWidth) as string[];
  let y = ensurePageSpace(doc, startY, Math.min(40, 10 + lines.length * 4.5));

  doc.setFont(fontName, 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(17, 24, 39);
  doc.text(formatText(title), 14, y);
  y += 5;

  doc.setFont(fontName, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(45, 50, 60);

  for (const line of lines) {
    y = ensurePageSpace(doc, y, 5);
    doc.text(line, 14, y);
    y += 4.3;
  }
  return y + 4;
}

export async function generateBrandedQuotePdf(params: {
  customer: Customer;
  pricingItems: PricingItem[];
  logistics?: LogisticsPayment;
  existingDocs: WorkspaceItem[];
  template: QuoteTemplate;
  overrides?: QuoteTemplateOverrides;
  project?: CustomerProject | null;
  preparedBy: string;
}): Promise<GeneratedQuotePdf> {
  const { customer, pricingItems, logistics, existingDocs, template, overrides, project, preparedBy } =
    params;

  if (!template || !template.id) {
    throw new Error('За да генерирате PDF оферта, първо трябва да изберете шаблон за продукт/модел.');
  }

  const language: QuoteLanguage = template.language === 'tr' ? 'tr' : 'en';
  const isEn = language === 'en';
  const validityDays = Math.min(
    365,
    Math.max(1, Number(overrides?.validityDays ?? template.validityDays ?? 15) || 15),
  );
  const headerTitle = (overrides?.headerTitle ?? template.headerTitle).trim() ||
    (isEn ? 'PROFORMA / B2B EXPORT QUOTATION' : 'ОФЕРТА / ПРОФОРМА ЗА СГЛОБЯЕМА КЪЩА');
  const introText = applyTemplatePlaceholders(
    overrides?.introText ?? template.introText ?? '',
    customer,
    project,
  );
  const technicalSpecs = applyTemplatePlaceholders(
    overrides?.technicalSpecs ?? template.technicalSpecs ?? '',
    customer,
    project,
  );
  const deliveryTerms = applyTemplatePlaceholders(
    overrides?.deliveryTerms ?? template.deliveryTerms ?? '',
    customer,
    project,
  );
  const paymentTerms = applyTemplatePlaceholders(
    overrides?.paymentTerms ?? template.paymentTerms ?? '',
    customer,
    project,
  );
  const footerNote = applyTemplatePlaceholders(
    overrides?.footerNote ?? template.footerNote ?? '',
    customer,
    project,
  );

  const versionLabel = computeNextQuoteVersion(existingDocs, customer.id);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const { fontName, nativeCyrillic } = await ensureCyrillicFont(doc);
  const fmt = (raw: string): string => (nativeCyrillic ? raw : sanitizePdfText(raw));

  const pageW = doc.internal.pageSize.getWidth();
  const todayStr = new Date().toISOString().slice(0, 10);

  let cursorY = 44;

  // Custom uploaded letterhead / cover header image if provided on template
  if (template.letterheadDataUrl && /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(template.letterheadDataUrl)) {
    try {
      const imgFmt = detectImageFormat(template.letterheadDataUrl);
      doc.addImage(template.letterheadDataUrl, imgFmt, 0, 0, pageW, 38);
      doc.setFillColor(243, 115, 33);
      doc.rect(0, 38, pageW, 2, 'F');
      cursorY = 46;
      doc.setFont(fontName, 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(17, 24, 39);
      doc.text(fmt(headerTitle), 14, cursorY);
      doc.setFont(fontName, 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 108, 120);
      doc.text(
        fmt(
          `Ref: FH-${customer.id.slice(-4).toUpperCase()}-${versionLabel.toUpperCase()}  |  ${todayStr}  |  ${template.modelName}`,
        ),
        pageW - 14,
        cursorY,
        { align: 'right' },
      );
      cursorY += 8;
    } catch {
      cursorY = 44;
    }
  } else {
    // Corporate Flexi Home header bar (#111827) + orange stripe (#F37321)
    doc.setFillColor(17, 24, 39);
    doc.rect(0, 0, pageW, 34, 'F');
    doc.setFillColor(243, 115, 33);
    doc.rect(0, 34, pageW, 2.5, 'F');

    const logoData = await loadImageAsDataUrl('./flexi-home-logo.png');
    if (logoData) {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(14, 5.5, 28, 23, 2.5, 2.5, 'F');
      doc.addImage(logoData, 'PNG', 16, 7, 24, 20);
    } else {
      doc.setTextColor(243, 115, 33);
      doc.setFontSize(16);
      doc.setFont(fontName, 'bold');
      doc.text('FLEXI HOME', 14, 19);
    }

    doc.setTextColor(255, 255, 255);
    doc.setFont(fontName, 'bold');
    doc.setFontSize(11);
    doc.text(fmt(headerTitle), pageW - 14, 14, { align: 'right' });

    doc.setFont(fontName, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(215, 220, 228);
    doc.text(
      fmt(
        `Ref: FH-${customer.id.slice(-4).toUpperCase()}-${versionLabel.toUpperCase()}  |  ${todayStr}  |  ${template.modelName}`,
      ),
      pageW - 14,
      21,
      { align: 'right' },
    );
    doc.text('flexi-home.eu  |  @flexi_home_', pageW - 14, 28, {
      align: 'right',
    });
    cursorY = 45;
  }

  // Customer & Project info block
  const targetCountry = project?.country || customer.country;
  const targetCity = project?.city || customer.city;
  const targetAddress = project?.deliveryAddress || customer.address;
  const includesInstall = project ? project.includesInstallation : customer.includesInstallation;

  doc.setTextColor(17, 24, 39);
  doc.setFontSize(9);
  doc.setFont(fontName, 'bold');
  doc.text(
    fmt(isEn ? 'CLIENT & PROJECT INFORMATION' : 'ИНФОРМАЦИЯ ЗА КЛИЕНТА И ПРОЕКТА'),
    14,
    cursorY,
  );

  doc.setFont(fontName, 'normal');
  doc.setFontSize(8.2);
  const clientLines = [
    `${fmt(isEn ? 'Company' : 'Фирма')}: ${fmt(customer.companyName)}`,
    project ? `${fmt(isEn ? 'Project' : 'Проект')}: ${fmt(project.projectName)}` : '',
    `${fmt(isEn ? 'Contact' : 'Лице за контакт')}: ${fmt(customer.contactName || '-')}`,
    `${fmt(isEn ? 'Phone / Email' : 'Телефон / Имейл')}: ${fmt(customer.phone)} ${customer.email ? '| ' + fmt(customer.email) : ''}`,
    `${fmt(isEn ? 'Location' : 'Местоположение')}: ${fmt([targetCity, targetCountry].filter(Boolean).join(', '))}`,
    targetAddress ? `${fmt(isEn ? 'Delivery Address' : 'Адрес за доставка')}: ${fmt(targetAddress)}` : '',
  ].filter(Boolean);
  doc.text(clientLines, 14, cursorY + 5.5);

  // Logistics right column
  doc.setFont(fontName, 'bold');
  doc.setFontSize(9);
  doc.text(fmt(isEn ? 'DELIVERY & TERMS' : 'ДОСТАВКА И УСЛОВИЯ'), pageW / 2 + 6, cursorY);
  doc.setFont(fontName, 'normal');
  doc.setFontSize(8.2);
  const owner = logistics?.logisticsOwner ?? 'customer';
  const logisticsOwnerLabel =
    owner === 'kadnar'
      ? isEn
        ? 'Arranged by Flexi Home'
        : 'Организирано от Flexi Home'
      : owner === 'shared'
        ? isEn
          ? 'Shared (FOB Port)'
          : 'Споделено (FOB)'
        : isEn
          ? 'Arranged by Buyer'
          : 'Организирано от клиента';
  const termsLines = [
    `${fmt(isEn ? 'Model / System' : 'Модел / Система')}: ${fmt(template.modelName)}`,
    `${fmt(isEn ? 'Logistics' : 'Логистика')}: ${fmt(logisticsOwnerLabel)} (${logistics?.incoterms ?? 'EXW'})`,
    `${fmt(isEn ? 'Transport / Trucks' : 'Транспорт / Камион')}: ${logistics?.container40hcCount ?? 0} x 40ft HC  |  ${logistics?.truckCount ?? 0} x TIR`,
    `${fmt(isEn ? 'Destination' : 'Дестинация')}: ${fmt(logistics?.destinationPort || targetCity || targetCountry)}`,
    `${fmt(isEn ? 'Lead Time' : 'Срок за изработка')}: ${logistics?.leadTimeDays ?? 21} ${fmt(isEn ? 'days' : 'дни')}`,
    `${fmt(isEn ? 'Installation' : 'Монтаж')}: ${fmt(includesInstall ? (isEn ? 'Included (Flexi Home Team)' : 'Включен (Екип на Flexi Home)') : isEn ? 'Supply Only' : 'Само доставка')}`,
    `${fmt(isEn ? 'Validity' : 'Валидност')}: ${validityDays} ${fmt(isEn ? 'days' : 'дни')}`,
  ];
  doc.text(termsLines, pageW / 2 + 6, cursorY + 5.5);

  const infoBottomY = cursorY + Math.max(clientLines.length, termsLines.length) * 4.7 + 9;
  let tableStartY = infoBottomY;

  // Optional template intro block
  if (introText.trim()) {
    tableStartY = drawTextSection(
      doc,
      isEn ? 'OVERVIEW' : 'ОБЩО ОПИСАНИЕ НА ОФЕРТАТА',
      introText,
      infoBottomY,
      pageW,
      fontName,
      fmt,
    );
  }

  // Pricing table (STRICT: NEVER includes supplierName or costPrice!)
  const rows = pricingItems.map((item, idx) => {
    const lineEur = convertToEur(
      item.sellPrice * item.quantity,
      item.sellCurrency,
      item.fxUsdToEur,
      item.fxTryToEur,
    );
    const unitLabel = item.unit === 'Adet' ? (isEn ? 'pcs' : 'бр.') : item.unit;
    return [
      String(idx + 1),
      fmt(item.itemName),
      `${item.quantity} ${fmt(unitLabel)}`,
      formatMoney(item.sellPrice, item.sellCurrency),
      formatMoney(lineEur, 'EUR'),
    ];
  });

  autoTable(doc, {
    startY: tableStartY,
    head: [
      (isEn
        ? ['#', 'Description / Scope', 'Qty', 'Unit Price', 'Total (EUR)']
        : ['#', 'Описание / Позиция', 'Количество', 'Ед. цена', 'Общо (EUR)']
      ).map(fmt),
    ],
    body:
      rows.length > 0
        ? rows
        : [
            [
              '1',
              fmt(template.modelName || (isEn ? 'Prefab House Scope' : 'Позиции по офертата')),
              '1',
              '€0,00',
              '€0,00',
            ],
          ],
    headStyles: {
      font: fontName,
      fillColor: [17, 24, 39],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [248, 249, 251],
    },
    styles: {
      font: fontName,
      fontSize: 8.5,
      cellPadding: 3.5,
      textColor: [17, 24, 39],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      2: { cellWidth: 26, halign: 'right' },
      3: { cellWidth: 32, halign: 'right' },
      4: { cellWidth: 34, halign: 'right', fontStyle: 'bold' },
    },
  });

  const summary = calculatePricingSummary(pricingItems, false);
  let afterTableY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;

  afterTableY = ensurePageSpace(doc, afterTableY, 22);

  // Grand total highlight box (Flexi Home orange #F37321, white bold text)
  doc.setFillColor(243, 115, 33);
  doc.roundedRect(pageW - 90, afterTableY + 5, 76, 13, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont(fontName, 'bold');
  doc.setFontSize(9.5);
  doc.text(
    fmt(`${isEn ? 'GRAND TOTAL:' : 'ОБЩА СУМА:'} ${formatMoney(summary.totalSellEur, 'EUR')}`),
    pageW - 52,
    afterTableY + 13.3,
    { align: 'center' },
  );

  let sectionY = afterTableY + 25;

  // Template technical specs, delivery terms, payment terms
  sectionY = drawTextSection(
    doc,
    isEn ? 'TECHNICAL SPECIFICATIONS' : 'ТЕХНИЧЕСКИ СПЕЦИФИКАЦИИ',
    technicalSpecs,
    sectionY,
    pageW,
    fontName,
    fmt,
  );
  sectionY = drawTextSection(
    doc,
    isEn ? 'DELIVERY & PRODUCTION TERMS' : 'УСЛОВИЯ ЗА ДОСТАВКА И ПРОИЗВОДСТВО',
    deliveryTerms,
    sectionY,
    pageW,
    fontName,
    fmt,
  );
  sectionY = drawTextSection(
    doc,
    isEn ? 'PAYMENT TERMS' : 'УСЛОВИЯ ЗА ПЛАЩАНЕ',
    paymentTerms,
    sectionY,
    pageW,
    fontName,
    fmt,
  );

  // Payment milestones if defined
  if (logistics && logistics.milestones.length > 0) {
    sectionY = ensurePageSpace(doc, sectionY, 10 + logistics.milestones.length * 5);
    doc.setFont(fontName, 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(17, 24, 39);
    doc.text(fmt(isEn ? 'PAYMENT SCHEDULE' : 'ПЛАТЕЖЕН ГРАФИК'), 14, sectionY);
    doc.setFont(fontName, 'normal');
    doc.setFontSize(8.3);
    logistics.milestones.forEach((m, i) => {
      doc.text(
        fmt(`- ${m.label} (${m.percentage}%): ${formatMoney(m.amountEur, 'EUR')}`),
        14,
        sectionY + 5.5 + i * 4.8,
      );
    });
    sectionY += 10 + logistics.milestones.length * 4.8;
  }

  if (footerNote.trim()) {
    drawTextSection(doc, isEn ? 'NOTES' : 'БЕЛЕЖКИ', footerNote, sectionY, pageW, fontName, fmt);
  }

  // Footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setDrawColor(220, 224, 230);
    doc.line(14, 276, pageW - 14, 276);
    doc.setFont(fontName, 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110, 115, 125);
    doc.text(
      fmt(`Flexi Home — flexi-home.eu | ${preparedBy} (${versionLabel})`),
      14,
      282,
    );
    doc.text(`flexi-home.eu  |  @flexi_home_  |  ${p}/${pageCount}`, pageW - 14, 282, {
      align: 'right',
    });
  }

  const slug = sanitizePdfText(project ? `${customer.companyName}_${project.projectName}` : customer.companyName)
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 36);
  const fileName = `FlexiHome_Quote_${slug || 'Client'}_${versionLabel}_${language.toUpperCase()}.pdf`;
  const dataUrl = doc.output('datauristring');
  const base64 = dataUrl.split(',')[1] ?? '';
  const blob = doc.output('blob');

  return {
    fileName,
    versionLabel,
    base64,
    dataUrl,
    sizeBytes: blob.size,
    blob,
  };
}

/**
 * Fallback transliteration used strictly when custom Cyrillic Montserrat TTF cannot be fetched
 * (e.g. offline first load or jsdom unit tests) and for ASCII-safe PDF file names.
 */
const CYRILLIC_TO_LATIN: Record<string, string> = {
  А: 'A', а: 'a',
  Б: 'B', б: 'b',
  В: 'V', в: 'v',
  Г: 'G', г: 'g',
  Д: 'D', д: 'd',
  Е: 'E', е: 'e',
  Ж: 'Zh', ж: 'zh',
  З: 'Z', з: 'z',
  И: 'I', и: 'i',
  Й: 'Y', й: 'y',
  К: 'K', к: 'k',
  Л: 'L', л: 'l',
  М: 'M', м: 'm',
  Н: 'N', н: 'n',
  О: 'O', о: 'o',
  П: 'P', п: 'p',
  Р: 'R', р: 'r',
  С: 'S', с: 's',
  Т: 'T', т: 't',
  У: 'U', у: 'u',
  Ф: 'F', ф: 'f',
  Х: 'H', х: 'h',
  Ц: 'Ts', ц: 'ts',
  Ч: 'Ch', ч: 'ch',
  Ш: 'Sh', ш: 'sh',
  Щ: 'Sht', щ: 'sht',
  Ъ: 'A', ъ: 'a',
  Ь: 'Y', ь: 'y',
  Ю: 'Yu', ю: 'yu',
  Я: 'Ya', я: 'ya',
  Ы: 'Y', ы: 'y',
  Э: 'E', э: 'e',
  Ё: 'Yo', ё: 'yo',
};

function sanitizePdfText(input: string): string {
  return input
    .replace(/[\u0400-\u04FF]/g, (ch) => CYRILLIC_TO_LATIN[ch] ?? ch)
    .replace(/ğ/g, 'g')
    .replace(/Ğ/g, 'G')
    .replace(/ü/g, 'u')
    .replace(/Ü/g, 'U')
    .replace(/ş/g, 's')
    .replace(/Ş/g, 'S')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .replace(/ö/g, 'o')
    .replace(/Ö/g, 'O')
    .replace(/ç/g, 'c')
    .replace(/Ç/g, 'C')
    .replace(/²/g, '2')
    .replace(/³/g, '3');
}
