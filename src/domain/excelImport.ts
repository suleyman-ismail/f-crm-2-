import * as XLSX from 'xlsx';
import type { Customer, ProductGroup } from '@/types/crm';
import { normalizePhoneForWhatsApp } from './pricing';

export interface ParsedImportCustomer {
  companyName: string;
  contactName: string;
  phone: string;
  email: string;
  country: string;
  city: string;
  address: string;
  productGroup: ProductGroup;
  isDuplicate: boolean;
  duplicateReason: string;
}

const COLUMN_ALIASES = {
  companyName: ['firma', 'şirket', 'sirket', 'company', 'company_name', 'müşteri', 'musteri', 'name', 'isim', 'фирма', 'дружество', 'компания', 'клиент', 'име'],
  contactName: ['yetkili', 'contact', 'kişi', 'kisi', 'person', 'contact_name', 'лице за контакт', 'контакт', 'управител'],
  phone: ['telefon', 'phone', 'tel', 'whatsapp', 'gsm', 'mobile', 'numara', 'телефон', 'тел', 'мобилен', 'вайбър'],
  email: ['email', 'e-posta', 'eposta', 'mail', 'e_mail', 'имейл', 'е-поща', 'поща'],
  country: ['ülke', 'ulke', 'country', 'country_en', 'country_tr', 'държава', 'страна'],
  city: ['şehir', 'sehir', 'city', 'il', 'region', 'град', 'област', 'населено място'],
  address: ['adres', 'address', 'tam adres', 'full_address', 'адрес', 'пълен адрес'],
};

function pickField(row: Record<string, unknown>, aliases: string[]): string {
  const keys = Object.keys(row);
  for (const alias of aliases) {
    const found = keys.find((k) => k.trim().toLowerCase() === alias);
    if (found && row[found] != null && String(row[found]).trim() !== '') {
      return String(row[found]).trim();
    }
  }
  for (const alias of aliases) {
    const found = keys.find((k) => k.trim().toLowerCase().includes(alias));
    if (found && row[found] != null && String(row[found]).trim() !== '') {
      return String(row[found]).trim();
    }
  }
  return '';
}

export function parseImportRows(
  rawRows: Record<string, unknown>[],
  existingCustomers: Customer[],
): ParsedImportCustomer[] {
  const existingPhones = new Set(
    existingCustomers.map((c) => normalizePhoneForWhatsApp(c.phone)).filter(Boolean),
  );
  const existingEmails = new Set(
    existingCustomers.map((c) => c.email.trim().toLowerCase()).filter(Boolean),
  );

  const seenPhones = new Set<string>();
  const seenEmails = new Set<string>();
  const parsed: ParsedImportCustomer[] = [];

  for (const row of rawRows) {
    const companyName = pickField(row, COLUMN_ALIASES.companyName);
    const contactName = pickField(row, COLUMN_ALIASES.contactName);
    const phone = pickField(row, COLUMN_ALIASES.phone);
    const email = pickField(row, COLUMN_ALIASES.email);
    const country = pickField(row, COLUMN_ALIASES.country) || 'Европа';
    const city = pickField(row, COLUMN_ALIASES.city);
    const address = pickField(row, COLUMN_ALIASES.address);

    if (!companyName && !contactName) continue;

    const normPhone = normalizePhoneForWhatsApp(phone);
    const normEmail = email.trim().toLowerCase();

    let isDuplicate = false;
    let duplicateReason = '';
    if (normPhone && (existingPhones.has(normPhone) || seenPhones.has(normPhone))) {
      isDuplicate = true;
      duplicateReason = 'Същият телефон вече е регистриран';
    } else if (normEmail && (existingEmails.has(normEmail) || seenEmails.has(normEmail))) {
      isDuplicate = true;
      duplicateReason = 'Същият имейл вече е регистриран';
    }

    if (normPhone) seenPhones.add(normPhone);
    if (normEmail) seenEmails.add(normEmail);

    parsed.push({
      companyName: companyName || contactName,
      contactName,
      phone: phone || '-',
      email,
      country,
      city,
      address,
      productGroup: 'prefab_materials',
      isDuplicate,
      duplicateReason,
    });
  }

  return parsed;
}

export async function parseExcelOrCsvFile(
  file: File,
  existingCustomers: Customer[],
): Promise<ParsedImportCustomer[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], {
    defval: '',
  });
  return parseImportRows(rawRows, existingCustomers);
}
