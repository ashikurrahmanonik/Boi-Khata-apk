import {
  AccountId,
  AppSettings,
  BackupPayload,
  BackupPreview,
  BookCategory,
  BookType,
  CustomPriceItem,
  PriceEntry,
  PriceListConfig,
  Publisher,
  ReportPreferences,
  SaleRecord,
  UpdateManifest,
} from '../types';
import { APP_NAME, APP_VERSION, SCHEMA_VERSION } from './defaults';
import { getSaleFingerprint, getTodayISO } from './pricing';

export function buildBackupPayload(state: {
  sales: SaleRecord[];
  priceEntries: PriceEntry[];
  customPriceItems: CustomPriceItem[];
  categories: BookCategory[];
  publishers: Publisher[];
  settings: AppSettings;
  reportPreferences: ReportPreferences;
  priceListConfig: PriceListConfig;
}): BackupPayload {
  return {
    appName: APP_NAME,
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      sales: state.sales,
      priceEntries: state.priceEntries,
      customPriceItems: state.customPriceItems,
      categories: state.categories,
      publishers: state.publishers,
      settings: state.settings,
      reportPreferences: state.reportPreferences,
      priceListConfig: state.priceListConfig,
    },
  };
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadJsonBackup(payload: BackupPayload): void {
  const dateStr = getTodayISO();
  const json = JSON.stringify(payload, null, 2);
  triggerFileDownload(json, `boikhata-backup-${dateStr}.json`, 'application/json;charset=utf-8');
}

function isObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

const VALID_BOOK_TYPES = new Set<string>(Object.values(BookType));
const VALID_ACCOUNTS = new Set<string>(Object.values(AccountId));

export function validateAndPreviewBackup(
  rawJson: string,
  existingSales: SaleRecord[]
): BackupPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      valid: false,
      error: 'ফাইলটি সঠিক JSON ব্যাকআপ নয়। অনুগ্রহ করে একটি বৈধ বইখাতা JSON ব্যাকআপ ফাইল নির্বাচন করুন।',
    };
  }

  if (!isObject(parsed)) {
    return { valid: false, error: 'ব্যাকআপ ফাইলের ফরম্যাট সঠিক নয়।' };
  }

  const schemaVersion = Number(parsed.schemaVersion);
  if (!Number.isFinite(schemaVersion) || schemaVersion < 1) {
    return {
      valid: false,
      error: 'ব্যাকআপ ফাইলে ভার্সন তথ্য নেই বা অবৈধ।',
    };
  }

  if (schemaVersion > SCHEMA_VERSION) {
    return {
      valid: false,
      error: `এই ব্যাকআপটি নতুন স্কিমা (v${schemaVersion}) এর। আপনার বর্তমান অ্যাপ এটি (v${SCHEMA_VERSION}) সাপোর্ট করে না। আগে অ্যাপ আপডেট করুন।`,
    };
  }

  if (!isObject(parsed.data)) {
    return { valid: false, error: 'ব্যাকআপ ফাইলে ডাটা অংশ পাওয়া যায়নি।' };
  }

  const { sales, priceEntries, categories, publishers } = parsed.data;

  if (!Array.isArray(sales) || !Array.isArray(priceEntries)) {
    return {
      valid: false,
      error: 'ব্যাকআপ ডাটা অসম্পূর্ণ (বিক্রয় বা মূল্যের তালিকা পাওয়া যায়নি)।',
    };
  }

  if (!Array.isArray(categories) || !Array.isArray(publishers)) {
    return {
      valid: false,
      error: 'ব্যাকআপ ডাটা অসম্পূর্ণ (ক্যাটাগরি বা প্রকাশক পাওয়া যায়নি)।',
    };
  }

  for (const s of sales) {
    if (
      !isObject(s) ||
      typeof s.id !== 'string' ||
      typeof s.date !== 'string' ||
      !VALID_ACCOUNTS.has(String(s.accountId)) ||
      !Array.isArray(s.items)
    ) {
      return {
        valid: false,
        error: 'ব্যাকআপ ফাইলের এক বা একাধিক বিক্রয়ের তথ্য নষ্ট (corrupted)।',
      };
    }
  }

  for (const p of priceEntries) {
    if (
      !isObject(p) ||
      typeof p.id !== 'string' ||
      typeof p.categoryId !== 'string' ||
      typeof p.className !== 'string' ||
      !VALID_BOOK_TYPES.has(String(p.bookType))
    ) {
      return {
        valid: false,
        error: 'ব্যাকআপ ফাইলের এক বা একাধিক মূল্যের তথ্য নষ্ট।',
      };
    }
  }

  const existingIds = new Set(existingSales.map((s) => s.id));
  const existingFps = new Set(existingSales.map((s) => getSaleFingerprint(s)));
  let duplicateSales = 0;
  let newSales = 0;

  for (const s of sales as SaleRecord[]) {
    if (existingIds.has(s.id) || existingFps.has(getSaleFingerprint(s))) {
      duplicateSales += 1;
    } else {
      newSales += 1;
    }
  }

  const payload = parsed as unknown as BackupPayload;
  const customCount = Array.isArray(payload.data.customPriceItems)
    ? payload.data.customPriceItems.length
    : 0;

  return {
    valid: true,
    payload,
    counts: {
      sales: payload.data.sales.length,
      duplicateSales,
      newSales,
      priceEntries: payload.data.priceEntries.length,
      customPriceItems: customCount,
      categories: payload.data.categories.length,
      publishers: payload.data.publishers.length,
    },
  };
}

export function validateUpdateManifest(raw: unknown): UpdateManifest | null {
  if (!isObject(raw)) return null;
  if (typeof raw.version !== 'string' || !raw.version.trim()) return null;
  if (typeof raw.apkUrl !== 'string' || !/^https?:\/\//i.test(raw.apkUrl)) return null;
  return {
    version: raw.version.trim(),
    versionCode: Number(raw.versionCode) || 0,
    releaseNotes: typeof raw.releaseNotes === 'string' ? raw.releaseNotes : '',
    apkUrl: raw.apkUrl.trim(),
    minSupportedVersion:
      typeof raw.minSupportedVersion === 'string' ? raw.minSupportedVersion : '1.0.0',
    publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt : undefined,
  };
}

export function csvEscape(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Fully offline standalone printable HTML report (uses local Bengali font fallbacks, zero external CDN dependency) */
export function downloadPrintableHtml(
  title: string,
  innerHtml: string,
  pageCss: string,
  filename: string
): void {
  const safeTitle = title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const doc = `<!doctype html>
<html lang="bn">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: "Noto Sans Bengali", "Hind Siliguri", "SolaimanLipi", "Kalpurush", system-ui, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 16px;
      line-height: 1.5;
    }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    thead { display: table-header-group; }
    tfoot { display: table-row-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th, td { overflow-wrap: anywhere; word-break: break-word; }
    .tabular-nums { font-variant-numeric: tabular-nums; }
    .print-bar {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-bottom: 16px;
      padding-bottom: 12px;
      border-bottom: 1px solid #e2e8f0;
    }
    .print-btn {
      background: #14532d;
      color: #fff;
      border: none;
      padding: 10px 18px;
      border-radius: 8px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    ${pageCss}
    @media print {
      body { padding: 0; }
      .print-bar { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <button class="print-btn" onclick="window.print()">প্রিন্ট / PDF সংরক্ষণ করুন</button>
  </div>
  ${innerHtml}
</body>
</html>`;

  triggerFileDownload(doc, filename, 'text/html;charset=utf-8');
}
