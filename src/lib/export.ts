import {
  AccountId,
  AppSettings,
  BackupPayload,
  BackupPreview,
  BookCategory,
  BookType,
  CustomPriceItem,
  Orientation,
  PaperSize,
  PriceEntry,
  PriceListConfig,
  Publisher,
  ReportPreferences,
  SaleRecord,
  UpdateManifest,
} from '../types';
import { APP_NAME, APP_VERSION, SCHEMA_VERSION } from './defaults';
import {
  isNativeAndroid,
  nativePrintHtml,
  nativeSaveFile,
  nativeShareFile,
  SaveFileResult,
} from './native';
import { getSaleFingerprint, getTodayISO } from './pricing';

export type { SaveFileResult };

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

/**
 * Saves a text/binary file reliably on both Android APK (MediaStore Downloads/BoikHata,
 * never overwriting existing files) and standard web browsers (Blob anchor download).
 */
export async function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
): Promise<SaveFileResult> {
  if (isNativeAndroid()) {
    try {
      const res = await nativeSaveFile({
        filename,
        content,
        mimeType,
        isBase64: false,
      });
      return {
        ok: Boolean(res?.ok),
        filename: res?.filename || filename,
        location: res?.location || `Downloads/BoikHata/${res?.filename || filename}`,
        uri: res?.uri,
      };
    } catch (err) {
      return {
        ok: false,
        filename,
        error: err instanceof Error ? err.message : 'ফাইলে সংরক্ষণ করা যায়নি।',
      };
    }
  }

  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return {
      ok: true,
      filename,
      location: filename,
    };
  } catch (err) {
    return {
      ok: false,
      filename,
      error: err instanceof Error ? err.message : 'ডাউনলোড শুরু করা যায়নি।',
    };
  }
}

/**
 * Shares a generated file via Android Share Sheet (WhatsApp, Drive, Telegram, Files)
 * or falls back to standard download on web browsers.
 */
export async function shareExportedFile(
  content: string,
  filename: string,
  mimeType: string,
  title: string
): Promise<SaveFileResult> {
  if (isNativeAndroid()) {
    try {
      const res = await nativeShareFile({
        filename,
        content,
        mimeType,
        isBase64: false,
        title,
      });
      return {
        ok: Boolean(res?.ok),
        filename: res?.filename || filename,
      };
    } catch (err) {
      return {
        ok: false,
        filename,
        error: err instanceof Error ? err.message : 'ফাইল শেয়ার করা যায়নি।',
      };
    }
  }

  return triggerFileDownload(content, filename, mimeType);
}

export async function downloadJsonBackup(payload: BackupPayload): Promise<SaveFileResult> {
  const dateStr = getTodayISO();
  const json = JSON.stringify(payload, null, 2);
  return triggerFileDownload(
    json,
    `boikhata-backup-${dateStr}.json`,
    'application/json;charset=utf-8'
  );
}

export async function shareJsonBackup(payload: BackupPayload): Promise<SaveFileResult> {
  const dateStr = getTodayISO();
  const json = JSON.stringify(payload, null, 2);
  return shareExportedFile(
    json,
    `boikhata-backup-${dateStr}.json`,
    'application/json;charset=utf-8',
    'বইখাতা ব্যাকআপ শেয়ার করুন'
  );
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

const ALLOWED_UPDATE_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'raw.githubusercontent.com',
]);

export function isAllowedGitHubHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' && ALLOWED_UPDATE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function validateUpdateManifest(raw: unknown): UpdateManifest | null {
  if (!isObject(raw)) return null;
  if (typeof raw.version !== 'string' || !raw.version.trim()) return null;
  if (typeof raw.apkUrl !== 'string') return null;
  const apkUrl = raw.apkUrl.trim();
  if (!isAllowedGitHubHttpsUrl(apkUrl)) return null;

  const parsedCode = Number(raw.versionCode);
  const parsedSize = Number(raw.apkSizeBytes);
  const sha256 =
    typeof raw.sha256 === 'string' && /^[a-fA-F0-9]{64}$/.test(raw.sha256.trim())
      ? raw.sha256.trim().toLowerCase()
      : undefined;

  return {
    version: raw.version.trim().replace(/^v/i, ''),
    versionCode: Number.isFinite(parsedCode) && parsedCode > 0 ? Math.floor(parsedCode) : 0,
    releaseNotes: typeof raw.releaseNotes === 'string' ? raw.releaseNotes : '',
    apkUrl,
    minSupportedVersion:
      typeof raw.minSupportedVersion === 'string' && raw.minSupportedVersion.trim()
        ? raw.minSupportedVersion.trim()
        : '1.0.0',
    publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt : undefined,
    apkSizeBytes: Number.isFinite(parsedSize) && parsedSize > 0 ? Math.floor(parsedSize) : undefined,
    sha256,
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

/**
 * Extracts active @font-face rules for bundled Noto Sans Bengali fonts.
 * Uses relative `assets/...` URLs for Capacitor's offline `file:///android_asset/public/` print WebView.
 */
function collectBundledFontFaceCssForAndroid(): string {
  const rules: string[] = [];
  try {
    for (const sheet of Array.from(document.styleSheets)) {
      let cssRules: CSSRuleList | null = null;
      try {
        cssRules = sheet.cssRules;
      } catch {
        continue;
      }
      if (!cssRules) continue;
      for (const rule of Array.from(cssRules)) {
        if (rule.cssText && rule.cssText.startsWith('@font-face') && rule.cssText.includes('Noto Sans Bengali')) {
          // Rewrite root-relative `/assets/...` to relative `assets/...` so file:///android_asset/public/ resolves it offline
          const rewritten = rule.cssText
            .replace(/url\((['"]?)\/assets\//g, 'url($1assets/');
          rules.push(rewritten);
        }
      }
    }
  } catch {
    // Fallback cleanly to system Bengali fonts if stylesheet inspection fails
  }
  return rules.join('\n');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Builds self-contained base64 @font-face CSS (400 & 700 weights of Noto Sans Bengali)
 * so downloaded standalone HTML reports display crisp Bengali offline in any viewer.
 */
async function buildEmbeddedBengaliFontCss(): Promise<string> {
  const fontRules: string[] = [];
  const wantedWeights = new Set(['400', '700']);
  const seen = new Set<string>();

  try {
    for (const sheet of Array.from(document.styleSheets)) {
      let cssRules: CSSRuleList | null = null;
      try {
        cssRules = sheet.cssRules;
      } catch {
        continue;
      }
      if (!cssRules) continue;

      for (const rule of Array.from(cssRules)) {
        const text = rule.cssText || '';
        if (!text.startsWith('@font-face') || !text.includes('Noto Sans Bengali')) continue;
        // Pick Bengali subset only to keep exported HTML lightweight (~90KB)
        if (!text.includes('bengali')) continue;
        const weightMatch = text.match(/font-weight:\s*(\d+)/);
        const weight = weightMatch ? weightMatch[1] : '';
        if (!wantedWeights.has(weight) || seen.has(weight)) continue;

        const woff2Match = text.match(/url\(['"]?([^'")]+?\.woff2)['"]?\)/);
        if (!woff2Match) continue;
        const fontUrl = woff2Match[1];

        try {
          const resp = await fetch(fontUrl);
          if (!resp.ok) continue;
          const b64 = arrayBufferToBase64(await resp.arrayBuffer());
          const unicodeMatch = text.match(/unicode-range:\s*([^;]+);/);
          const unicodeCss = unicodeMatch ? `unicode-range: ${unicodeMatch[1]};` : '';
          fontRules.push(
            `@font-face { font-family: "Noto Sans Bengali"; font-style: normal; font-weight: ${weight}; font-display: block; src: url(data:font/woff2;base64,${b64}) format("woff2"); ${unicodeCss} }`
          );
          seen.add(weight);
        } catch {
          // Ignore individual font fetch failure and fall back to local system font
        }
      }
    }
  } catch {
    return '';
  }

  return fontRules.join('\n');
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildPrintableDocumentHtml(options: {
  title: string;
  innerHtml: string;
  pageCss: string;
  fontCss?: string;
  includeToolbar?: boolean;
  fontSizePx?: number;
  lineHeight?: number;
  paddingCss?: string;
}): string {
  const safeTitle = escapeHtmlText(options.title);
  const toolbar = options.includeToolbar
    ? `<div class="print-bar">
    <button class="print-btn" onclick="window.print()">প্রিন্ট / PDF সংরক্ষণ করুন</button>
  </div>`
    : '';

  return `<!doctype html>
<html lang="bn">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    ${options.fontCss || ''}
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: "Noto Sans Bengali", "Hind Siliguri", "SolaimanLipi", "Kalpurush", system-ui, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      line-height: ${options.lineHeight ?? 1.5};
      font-size: ${options.fontSizePx ? `${options.fontSizePx}px` : '12px'};
    }
    body {
      padding: ${options.includeToolbar ? '16px' : options.paddingCss || '0'};
    }
    .doc-wrap {
      width: 100%;
      max-width: 100%;
      margin: 0 auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    thead { display: table-header-group; }
    tfoot { display: table-row-group; }
    tr, .print-keep-together {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    th, td {
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    .tabular-nums { font-variant-numeric: tabular-nums; }
    .no-print { display: none !important; }
    .print\:inline { display: inline !important; }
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
    ${options.pageCss}
    @media print {
      html, body { padding: 0 !important; background: #ffffff !important; }
      .print-bar { display: none !important; }
    }
  </style>
</head>
<body>
  ${toolbar}
  <div class="doc-wrap">${options.innerHtml}</div>
</body>
</html>`;
}

export interface PrintDocumentOptions {
  title: string;
  innerHtml: string;
  pageCss: string;
  paperSize: PaperSize;
  orientation: Orientation;
  widthMm?: number;
  heightMm?: number;
  fontSizePx?: number;
  jobName?: string;
}

/**
 * Opens Android's native Print Service (with live PDF preview, Save as PDF, and Printer picker)
 * on Capacitor Android APK, or falls back to window.print() on desktop/mobile web browsers.
 */
export async function printDocument(
  options: PrintDocumentOptions
): Promise<{ ok: boolean; native: boolean; error?: string }> {
  if (isNativeAndroid()) {
    try {
      const fontCss = collectBundledFontFaceCssForAndroid();
      const html = buildPrintableDocumentHtml({
        title: options.title,
        innerHtml: options.innerHtml,
        pageCss: options.pageCss,
        fontCss,
        includeToolbar: false,
        fontSizePx: options.fontSizePx,
      });

      const nativePaper: 'A4' | 'A5' | 'custom' =
        options.paperSize === PaperSize.A4
          ? 'A4'
          : options.paperSize === PaperSize.Custom
          ? 'custom'
          : 'A5';

      await nativePrintHtml({
        html,
        jobName: options.jobName || options.title || 'BoikHata-Report',
        paperSize: nativePaper,
        orientation: options.orientation === Orientation.Landscape ? 'landscape' : 'portrait',
        widthMm: options.widthMm,
        heightMm: options.heightMm,
      });

      return { ok: true, native: true };
    } catch (err) {
      return {
        ok: false,
        native: true,
        error: err instanceof Error ? err.message : 'Android Print Service খোলা যায়নি।',
      };
    }
  }

  try {
    window.print();
    return { ok: true, native: false };
  } catch (err) {
    return {
      ok: false,
      native: false,
      error: err instanceof Error ? err.message : 'প্রিন্ট শুরু করা যায়নি।',
    };
  }
}

/** Fully offline standalone printable HTML report with embedded Bengali fonts when available */
export async function downloadPrintableHtml(
  title: string,
  innerHtml: string,
  pageCss: string,
  filename: string,
  fontSizePx?: number
): Promise<SaveFileResult> {
  const fontCss = await buildEmbeddedBengaliFontCss();
  const doc = buildPrintableDocumentHtml({
    title,
    innerHtml,
    pageCss,
    fontCss,
    includeToolbar: true,
    fontSizePx,
  });

  return triggerFileDownload(doc, filename, 'text/html;charset=utf-8');
}
