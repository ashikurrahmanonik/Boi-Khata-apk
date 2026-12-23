import { BookType, CustomPriceItem, PriceEntry, SaleRecord } from '../types';
import { CLASS_DISPLAY_MAP } from './defaults';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBnDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

/** Converts Bengali digits (০-৯) to ASCII digits (0-9) for reliable numeric parsing */
export function fromBnDigits(input: string | number): string {
  return String(input).replace(/[০-৯]/g, (ch) => {
    const idx = BN_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

export function formatClassLabel(className: string): string {
  return CLASS_DISPLAY_MAP[className] || className;
}

export function generateId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function buildPriceKey(
  categoryId: string,
  publisherId: string,
  className: string,
  bookType: BookType
): string {
  return `${categoryId}__${publisherId}__${className}__${bookType}`;
}

export function parseOptionalNumber(raw: string): number | null {
  const trimmed = fromBnDigits(raw).replace(/,/g, '').trim();
  if (trimmed === '') return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calcDiscountAmount(
  mrp: number | null | undefined,
  discountPercent: number | null | undefined
): number | null {
  if (mrp === null || mrp === undefined || !Number.isFinite(mrp)) return null;
  if (discountPercent === null || discountPercent === undefined || !Number.isFinite(discountPercent)) {
    return null;
  }
  return roundMoney((mrp * discountPercent) / 100);
}

export function calcAutoFinalPrice(
  mrp: number | null | undefined,
  discountPercent: number | null | undefined
): number | null {
  if (mrp === null || mrp === undefined || !Number.isFinite(mrp)) return null;
  const discount = calcDiscountAmount(mrp, discountPercent ?? 0) ?? 0;
  return roundMoney(Math.max(0, mrp - discount));
}

export function resolveFinalPrice(entry?: PriceEntry | null): number | null {
  if (!entry || !entry.available) return null;
  if (entry.isManualFinal) {
    return entry.manualFinalPrice !== null && Number.isFinite(entry.manualFinalPrice)
      ? roundMoney(entry.manualFinalPrice)
      : null;
  }
  return calcAutoFinalPrice(entry.mrp, entry.discountPercent);
}

export function resolveCustomItemFinalPrice(item?: CustomPriceItem | null): number | null {
  if (!item || !item.available) return null;
  if (item.isManualFinal) {
    return item.manualFinalPrice !== null && Number.isFinite(item.manualFinalPrice)
      ? roundMoney(item.manualFinalPrice)
      : null;
  }
  return calcAutoFinalPrice(item.mrp, item.discountPercent);
}

/** Empty values stay completely blank — never 0, NaN, or undefined */
export function formatNumberOrBlank(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  if (Number.isInteger(value)) return value.toLocaleString('en-US');
  return value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export function formatInputNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return String(roundMoney(value));
}

export function formatBDT(value: number, symbol = '৳'): string {
  const safe = Number.isFinite(value) ? roundMoney(value) : 0;
  const formatted = safe.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(safe) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${symbol}${toBnDigits(formatted)}`;
}

export function formatBDTOrBlank(value: number | null | undefined, symbol = '৳'): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return formatBDT(value, symbol);
}

export function formatQtyBn(qty: number): string {
  return toBnDigits(Number.isFinite(qty) ? qty : 0);
}

/** Total Complete Set = Guide Set + Grammar & Byakaran Set (only available items counted) */
export function calcCompleteSetTotal(
  guideSetPrice: number | null,
  grammarByakaranSetPrice: number | null
): { total: number | null; count: number } {
  let sum = 0;
  let count = 0;
  if (guideSetPrice !== null && Number.isFinite(guideSetPrice)) {
    sum += guideSetPrice;
    count += 1;
  }
  if (grammarByakaranSetPrice !== null && Number.isFinite(grammarByakaranSetPrice)) {
    sum += grammarByakaranSetPrice;
    count += 1;
  }
  return { total: count > 0 ? roundMoney(sum) : null, count };
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDateISO(baseISO: string, daysDelta: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + daysDelta);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getMonthRange(offsetMonths = 0): { start: string; end: string } {
  const now = new Date();
  const startDt = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
  const endDt = new Date(now.getFullYear(), now.getMonth() + offsetMonths + 1, 0);
  const fmt = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;
  return { start: fmt(startDt), end: fmt(endDt) };
}

const BN_MONTHS = [
  'জানু',
  'ফেব্রু',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টে',
  'অক্টো',
  'নভে',
  'ডিসে',
];

export function formatDateDisplay(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-').map(Number);
  const monthLabel = BN_MONTHS[(m || 1) - 1] || '';
  return `${toBnDigits(String(d).padStart(2, '0'))} ${monthLabel} ${toBnDigits(y)}`;
}

export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'last7'
  | 'thisMonth'
  | 'prevMonth'
  | 'all'
  | 'custom';

export function resolveDatePreset(
  preset: DatePreset,
  customStart: string,
  customEnd: string
): { start: string | null; end: string | null } {
  const today = getTodayISO();
  switch (preset) {
    case 'today':
      return { start: today, end: today };
    case 'yesterday': {
      const y = shiftDateISO(today, -1);
      return { start: y, end: y };
    }
    case 'last7':
      return { start: shiftDateISO(today, -6), end: today };
    case 'thisMonth':
      return getMonthRange(0);
    case 'prevMonth':
      return getMonthRange(-1);
    case 'custom':
      return {
        start: customStart || null,
        end: customEnd || null,
      };
    case 'all':
    default:
      return { start: null, end: null };
  }
}

export function isSaleInRange(
  saleDate: string,
  start: string | null,
  end: string | null
): boolean {
  if (start && saleDate < start) return false;
  if (end && saleDate > end) return false;
  return true;
}

export function sortSalesNewestFirst(sales: SaleRecord[]): SaleRecord[] {
  return [...sales].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function getSaleFingerprint(sale: SaleRecord): string {
  const itemsSig = [...sale.items]
    .map(
      (it) =>
        `${it.categoryId}:${it.className}:${it.publisherId}:${it.bookType}:${it.bookName}:${it.quantity}:${it.unitPrice}`
    )
    .sort()
    .join('|');
  return `${sale.accountId}__${sale.date}__${roundMoney(sale.totalAmount)}__${itemsSig}`;
}

export function formatBackupAge(iso: string | null): string {
  if (!iso) return 'কখনো ব্যাকআপ নেওয়া হয়নি';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'অজানা';
  const datePart = `${toBnDigits(String(dt.getDate()).padStart(2, '0'))} ${
    BN_MONTHS[dt.getMonth()] || ''
  } ${toBnDigits(dt.getFullYear())}`;
  const timePart = `${toBnDigits(String(dt.getHours()).padStart(2, '0'))}:${toBnDigits(
    String(dt.getMinutes()).padStart(2, '0')
  )}`;
  return `${datePart}, ${timePart}`;
}

export function daysSince(iso: string | null): number | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  const diffMs = Date.now() - dt.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

/** Compares semantic version strings: returns 1 if a > b, -1 if a < b, 0 if equal */
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}
