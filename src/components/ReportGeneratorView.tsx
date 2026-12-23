import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Printer,
  Share2,
  SlidersHorizontal,
  AlertTriangle,
} from 'lucide-react';
import {
  AccountId,
  AppSettings,
  BookCategory,
  Orientation,
  PaperSize,
  Publisher,
  ReportPreferences,
  ReportType,
  SaleRecord,
} from '../types';
import { ACCOUNT_LABELS } from '../lib/defaults';
import {
  formatBDT,
  formatClassLabel,
  formatDateDisplay,
  formatQtyBn,
  getMonthRange,
  getTodayISO,
  isSaleInRange,
  roundMoney,
  shiftDateISO,
  sortSalesNewestFirst,
  toBnDigits,
} from '../lib/pricing';
import {
  csvEscape,
  downloadPrintableHtml,
  printDocument,
  shareExportedFile,
  triggerFileDownload,
} from '../lib/export';

interface ReportGeneratorViewProps {
  sales: SaleRecord[];
  activeAccount: AccountId;
  categories: BookCategory[];
  publishers: Publisher[];
  settings: AppSettings;
  reportPrefs: ReportPreferences;
  onSaveReportPrefs: (prefs: ReportPreferences) => void;
  onNotify?: (text: string, type?: 'ok' | 'error') => void;
}

const REPORT_TYPES: Array<{ id: ReportType; label: string }> = [
  { id: ReportType.Daily, label: 'দৈনিক বিক্রয় রিপোর্ট' },
  { id: ReportType.Weekly, label: 'সাপ্তাহিক বিক্রয় রিপোর্ট' },
  { id: ReportType.Monthly, label: 'মাসিক বিক্রয় রিপোর্ট' },
  { id: ReportType.Custom, label: 'কাস্টম তারিখ রিপোর্ট' },
  { id: ReportType.ClassWise, label: 'শ্রেণি ভিত্তিক বিক্রয় রিপোর্ট' },
  { id: ReportType.CategoryWise, label: 'ক্যাটাগরি ভিত্তিক বিক্রয় রিপোর্ট' },
  { id: ReportType.PublisherWise, label: 'প্রকাশক ভিত্তিক রিপোর্ট' },
  { id: ReportType.CompleteSummary, label: 'সম্পূর্ণ বিক্রয় সারাংশ' },
  { id: ReportType.PersonalStatement, label: 'ব্যক্তিগত বিক্রয় বিবরণী' },
];

function getPaperDimensionsMm(prefs: ReportPreferences): { width: number; height: number } {
  let w = 148;
  let h = 210;
  if (prefs.paperSize === PaperSize.A4) {
    w = 210;
    h = 297;
  } else if (prefs.paperSize === PaperSize.Custom) {
    w = Math.max(80, Math.min(450, Number(prefs.customWidthMm) || 148));
    h = Math.max(80, Math.min(600, Number(prefs.customHeightMm) || 210));
  }
  return prefs.orientation === Orientation.Landscape
    ? { width: Math.max(w, h), height: Math.min(w, h) }
    : { width: Math.min(w, h), height: Math.max(w, h) };
}

export const ReportGeneratorView: React.FC<ReportGeneratorViewProps> = ({
  sales,
  activeAccount,
  categories,
  publishers,
  settings,
  reportPrefs,
  onSaveReportPrefs,
  onNotify,
}) => {
  const [prefs, setPrefs] = useState<ReportPreferences>(reportPrefs);
  const [startDate, setStartDate] = useState<string>(() => getMonthRange(0).start);
  const [endDate, setEndDate] = useState<string>(() => getTodayISO());
  const [classFilter, setClassFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [publisherFilter, setPublisherFilter] = useState('all');
  const [showControlsMobile, setShowControlsMobile] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPrefs(reportPrefs);
  }, [reportPrefs]);

  const updatePrefs = (patch: Partial<ReportPreferences>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    onSaveReportPrefs(next);
  };

  const updateSection = (key: keyof ReportPreferences['sections'], value: boolean) => {
    updatePrefs({ sections: { ...prefs.sections, [key]: value } });
  };

  const updateColumn = (key: keyof ReportPreferences['columns'], value: boolean) => {
    updatePrefs({ columns: { ...prefs.columns, [key]: value } });
  };

  const handleReportTypeChange = (type: ReportType) => {
    const today = getTodayISO();
    const meta = REPORT_TYPES.find((r) => r.id === type);
    const nextSections = { ...prefs.sections };

    if (type === ReportType.Daily) {
      setStartDate(today);
      setEndDate(today);
    } else if (type === ReportType.Weekly) {
      setStartDate(shiftDateISO(today, -6));
      setEndDate(today);
    } else if (type === ReportType.Monthly) {
      const m = getMonthRange(0);
      setStartDate(m.start);
      setEndDate(m.end);
    } else if (type === ReportType.CompleteSummary) {
      setStartDate('');
      setEndDate('');
      nextSections.classBreakdown = true;
      nextSections.categoryBreakdown = true;
      nextSections.publisherBreakdown = true;
    } else if (type === ReportType.ClassWise) {
      nextSections.classBreakdown = true;
    } else if (type === ReportType.CategoryWise) {
      nextSections.categoryBreakdown = true;
    } else if (type === ReportType.PublisherWise) {
      nextSections.publisherBreakdown = true;
    }

    updatePrefs({
      reportType: type,
      title: meta?.label || 'বিক্রয় রিপোর্ট',
      sections: nextSections,
    });
  };

  const reportAccount =
    prefs.reportType === ReportType.PersonalStatement ? AccountId.Personal : activeAccount;

  const allClasses = useMemo(() => {
    const s = new Set<string>();
    categories.forEach((c) => c.classes.forEach((cls) => s.add(cls)));
    sales.forEach((sale) => sale.items.forEach((it) => s.add(it.className)));
    return Array.from(s);
  }, [categories, sales]);

  const data = useMemo(() => {
    const scopedSales = sortSalesNewestFirst(
      sales.filter(
        (s) =>
          s.accountId === reportAccount &&
          isSaleInRange(s.date, startDate || null, endDate || null)
      )
    );

    const rows: Array<{ sale: SaleRecord; item: SaleRecord['items'][number] }> = [];
    const byClass = new Map<string, { qty: number; amount: number }>();
    const byCategory = new Map<string, { qty: number; amount: number }>();
    const byPublisher = new Map<string, { qty: number; amount: number }>();

    for (const sale of scopedSales) {
      for (const item of sale.items) {
        if (classFilter !== 'all' && item.className !== classFilter) continue;
        if (categoryFilter !== 'all' && item.categoryId !== categoryFilter) continue;
        if (publisherFilter !== 'all' && item.publisherId !== publisherFilter) continue;

        rows.push({ sale, item });

        const clsLabel = formatClassLabel(item.className);
        const cRec = byClass.get(clsLabel) || { qty: 0, amount: 0 };
        byClass.set(clsLabel, {
          qty: cRec.qty + item.quantity,
          amount: roundMoney(cRec.amount + item.totalPrice),
        });

        const catRec = byCategory.get(item.categoryName) || { qty: 0, amount: 0 };
        byCategory.set(item.categoryName, {
          qty: catRec.qty + item.quantity,
          amount: roundMoney(catRec.amount + item.totalPrice),
        });

        const pubRec = byPublisher.get(item.publisherName) || { qty: 0, amount: 0 };
        byPublisher.set(item.publisherName, {
          qty: pubRec.qty + item.quantity,
          amount: roundMoney(pubRec.amount + item.totalPrice),
        });
      }
    }

    const totalBooks = rows.reduce((sum, r) => sum + r.item.quantity, 0);
    const totalSales = roundMoney(rows.reduce((sum, r) => sum + r.item.totalPrice, 0));

    return {
      rows,
      totalBooks,
      totalSales,
      uniqueSales: new Set(rows.map((r) => r.sale.id)).size,
      classBreakdown: Array.from(byClass.entries()).sort((a, b) => a[0].localeCompare(b[0])),
      categoryBreakdown: Array.from(byCategory.entries()).sort((a, b) => b[1].amount - a[1].amount),
      publisherBreakdown: Array.from(byPublisher.entries()).sort((a, b) => b[1].amount - a[1].amount),
    };
  }, [sales, reportAccount, startDate, endDate, classFilter, categoryFilter, publisherFilter]);

  const paper = getPaperDimensionsMm(prefs);
  const pageSizeCss =
    prefs.paperSize === PaperSize.Custom
      ? `@page { size: ${paper.width}mm ${paper.height}mm; margin: ${prefs.marginMm}mm; }`
      : `@page { size: ${prefs.paperSize} ${prefs.orientation}; margin: ${prefs.marginMm}mm; }`;

  const compactScale =
    prefs.targetPages === '1' ? 0.86 : prefs.targetPages === '2' ? 0.93 : 1;
  const effectiveFontSize = Math.max(8, Math.round(prefs.fontSizePx * compactScale * 10) / 10);

  const dateRangeText =
    startDate && endDate
      ? startDate === endDate
        ? formatDateDisplay(startDate)
        : `${formatDateDisplay(startDate)} – ${formatDateDisplay(endDate)}`
      : startDate
      ? `${formatDateDisplay(startDate)} থেকে`
      : endDate
      ? `${formatDateDisplay(endDate)} পর্যন্ত`
      : 'সব তারিখ';

  const getCleanPreviewHtml = (): string => {
    if (!previewRef.current) return '';
    const clone = previewRef.current.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.no-print').forEach((el) => el.remove());
    return clone.innerHTML;
  };

  const buildCsvContent = (): string => {
    const header = [
      'তারিখ',
      'হিসাব',
      'বইয়ের নাম',
      'ক্যাটাগরি',
      'শ্রেণি',
      'প্রকাশক',
      'পরিমাণ',
      'একক মূল্য',
      'মোট মূল্য',
      'নোট',
    ];
    const lines = [header.map(csvEscape).join(',')];
    for (const { sale, item } of data.rows) {
      lines.push(
        [
          sale.date,
          ACCOUNT_LABELS[sale.accountId].labelBn,
          item.bookName,
          item.categoryName,
          formatClassLabel(item.className),
          item.publisherName,
          item.quantity,
          item.unitPrice,
          item.totalPrice,
          sale.note || '',
        ]
          .map(csvEscape)
          .join(',')
      );
    }
    return `\uFEFF${lines.join('\r\n')}`;
  };

  const notify = (text: string, type: 'success' | 'error') => {
    setActionStatus({ type, text });
    onNotify?.(text, type === 'error' ? 'error' : 'ok');
  };

  const handlePrintPdf = async () => {
    const innerHtml = getCleanPreviewHtml();
    if (!innerHtml) return;
    setBusyAction('print');
    try {
      const res = await printDocument({
        title: prefs.title || 'বিক্রয় রিপোর্ট',
        innerHtml,
        pageCss: pageSizeCss,
        paperSize: prefs.paperSize,
        orientation: prefs.orientation,
        widthMm: paper.width,
        heightMm: paper.height,
        fontSizePx: effectiveFontSize,
        jobName: `boikhata-report-${getTodayISO()}`,
      });
      if (res.ok) {
        notify(
          res.native
            ? 'প্রিন্ট সার্ভিস খোলা হয়েছে। প্রিন্ট অথবা "Save as PDF" নির্বাচন করুন।'
            : 'প্রিন্ট / PDF ডায়ালগ খোলা হয়েছে।',
          'success'
        );
      } else {
        notify(res.error || 'প্রিন্ট বা PDF চালু করা যায়নি।', 'error');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadHtml = async () => {
    const innerHtml = getCleanPreviewHtml();
    if (!innerHtml) return;
    setBusyAction('html');
    try {
      const res = await downloadPrintableHtml(
        prefs.title || 'বিক্রয় রিপোর্ট',
        innerHtml,
        pageSizeCss,
        `boikhata-report-${getTodayISO()}.html`,
        effectiveFontSize
      );
      if (res.ok) {
        notify(`রিপোর্ট সংরক্ষিত হয়েছে: ${res.location || res.filename}`, 'success');
      } else {
        notify(res.error || 'রিপোর্ট সংরক্ষণ করা যায়নি।', 'error');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadCsv = async () => {
    setBusyAction('csv');
    try {
      const res = await triggerFileDownload(
        buildCsvContent(),
        `boikhata-report-${getTodayISO()}.csv`,
        'text/csv;charset=utf-8'
      );
      if (res.ok) {
        notify(`CSV সংরক্ষিত হয়েছে: ${res.location || res.filename}`, 'success');
      } else {
        notify(res.error || 'CSV ডাউনলোড করা যায়নি।', 'error');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareCsv = async () => {
    setBusyAction('share');
    try {
      const res = await shareExportedFile(
        buildCsvContent(),
        `boikhata-report-${getTodayISO()}.csv`,
        'text/csv;charset=utf-8',
        prefs.title || 'বিক্রয় রিপোর্ট (CSV)'
      );
      if (!res.ok) {
        notify(res.error || 'রিপোর্ট শেয়ার করা যায়নি।', 'error');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const sym = settings.currencySymbol || '৳';

  return (
    <div className="space-y-5 w-full min-w-0">
      <style>{`@media print { ${pageSizeCss} }`}</style>

      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            রিপোর্ট জেনারেটর
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            ডিফল্ট A5 পেপার। A4 ও কাস্টম সাইজে অফলাইনেই প্রিন্ট বা PDF সংরক্ষণ করুন।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowControlsMobile((v) => !v)}
            className="xl:hidden min-h-[42px] inline-flex items-center gap-1.5 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
          >
            <SlidersHorizontal className="h-4 w-4" />
            {showControlsMobile ? 'সেটিংস লুকান' : 'সেটিংস দেখুন'}
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleDownloadCsv()}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60"
          >
            <FileSpreadsheet className="h-4 w-4" />
            CSV
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleShareCsv()}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60"
          >
            <Share2 className="h-4 w-4" />
            শেয়ার
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleDownloadHtml()}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            {busyAction === 'html' ? 'সংরক্ষণ হচ্ছে...' : 'রিপোর্ট সংরক্ষণ'}
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handlePrintPdf()}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 text-sm font-medium text-white bg-emerald-900 rounded-lg hover:bg-emerald-950 disabled:opacity-60"
          >
            <Printer className="h-4 w-4" />
            {busyAction === 'print' ? 'প্রস্তুত হচ্ছে...' : 'প্রিন্ট / PDF'}
          </button>
        </div>
      </div>

      {actionStatus && (
        <div
          role={actionStatus.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm border no-print ${
            actionStatus.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {actionStatus.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-800 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span className="break-words">{actionStatus.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start print:block">
        {/* Options Panel */}
        <aside
          className={`${
            showControlsMobile ? 'block' : 'hidden'
          } xl:block xl:col-span-4 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-5 no-print`}
        >
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              রিপোর্টের ধরন
            </label>
            <select
              value={prefs.reportType}
              onChange={(e) => handleReportTypeChange(e.target.value as ReportType)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
            >
              {REPORT_TYPES.map((rt) => (
                <option key={rt.id} value={rt.id}>
                  {rt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3 pt-3 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-700">তারিখ ও ফিল্টার</div>
            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0">
                <label className="block text-[11px] text-slate-500 mb-1">শুরু</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-10 px-2 text-xs bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] text-slate-500 mb-1">শেষ</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full h-10 px-2 text-xs bg-white border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">সব শ্রেণি</option>
                {allClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    {formatClassLabel(cls)}
                  </option>
                ))}
              </select>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">সব ক্যাটাগরি</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameBn}
                  </option>
                ))}
              </select>
              <select
                value={publisherFilter}
                onChange={(e) => setPublisherFilter(e.target.value)}
                className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">সব প্রকাশক</option>
                {publishers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nameBn || p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-700">পেপার ও লেআউট</div>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                [PaperSize.A5, 'A5'],
                [PaperSize.A4, 'A4'],
                [PaperSize.Custom, 'কাস্টম'],
              ].map(([size, label]) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => updatePrefs({ paperSize: size as PaperSize })}
                  className={`min-h-[36px] text-xs font-medium rounded-lg border ${
                    prefs.paperSize === size
                      ? 'bg-emerald-900 text-white border-emerald-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {prefs.paperSize === PaperSize.Custom && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">প্রস্থ (মিমি)</label>
                  <input
                    type="number"
                    min="80"
                    max="450"
                    value={prefs.customWidthMm}
                    onChange={(e) =>
                      updatePrefs({ customWidthMm: Number(e.target.value) || 148 })
                    }
                    className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">উচ্চতা (মিমি)</label>
                  <input
                    type="number"
                    min="80"
                    max="600"
                    value={prefs.customHeightMm}
                    onChange={(e) =>
                      updatePrefs({ customHeightMm: Number(e.target.value) || 210 })
                    }
                    className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              {[
                [Orientation.Portrait, 'পোর্ট্রেট (লম্বা)'],
                [Orientation.Landscape, 'ল্যান্ডস্কেপ (আড়াআড়ি)'],
              ].map(([orient, label]) => (
                <button
                  key={orient}
                  type="button"
                  onClick={() => updatePrefs({ orientation: orient as Orientation })}
                  className={`min-h-[36px] text-xs font-medium rounded-lg border px-2 ${
                    prefs.orientation === orient
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">ফন্ট (px)</label>
                <input
                  type="number"
                  min="8"
                  max="16"
                  step="0.5"
                  value={prefs.fontSizePx}
                  onChange={(e) =>
                    updatePrefs({
                      fontSizePx: Math.max(8, Math.min(16, Number(e.target.value) || 10)),
                    })
                  }
                  className="w-full h-9 px-2 text-xs border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">মার্জিন (mm)</label>
                <input
                  type="number"
                  min="5"
                  max="25"
                  value={prefs.marginMm}
                  onChange={(e) =>
                    updatePrefs({
                      marginMm: Math.max(5, Math.min(25, Number(e.target.value) || 12)),
                    })
                  }
                  className="w-full h-9 px-2 text-xs border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">পৃষ্ঠা</label>
                <select
                  value={prefs.targetPages}
                  onChange={(e) =>
                    updatePrefs({
                      targetPages: e.target.value as ReportPreferences['targetPages'],
                    })
                  }
                  className="w-full h-9 px-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value="auto">অটো</option>
                  <option value="1">১</option>
                  <option value="2">২</option>
                  <option value="3">৩</option>
                  <option value="4">৪</option>
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-700">শিরোনাম, হেডার ও ফুটার</div>
            <input
              type="text"
              value={prefs.title}
              onChange={(e) => updatePrefs({ title: e.target.value })}
              placeholder="রিপোর্টের নাম"
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={prefs.headerText}
              onChange={(e) => updatePrefs({ headerText: e.target.value })}
              placeholder="হেডার / দোকানের নাম (ঐচ্ছিক)"
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={prefs.footerText}
              onChange={(e) => updatePrefs({ footerText: e.target.value })}
              placeholder="ফুটার লেখা (ঐচ্ছিক)"
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
            />
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-700">রিপোর্টের অংশসমূহ</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
              {(
                [
                  ['summary', 'সারাংশ বক্স'],
                  ['classBreakdown', 'শ্রেণি ভিত্তিক হিসাব'],
                  ['categoryBreakdown', 'ক্যাটাগরি ভিত্তিক হিসাব'],
                  ['publisherBreakdown', 'প্রকাশক ভিত্তিক হিসাব'],
                  ['saleDetails', 'বিস্তারিত বিক্রয় তালিকা'],
                  ['grandTotal', 'সর্বমোট লাইন'],
                  ['signatureLine', 'স্বাক্ষরের ঘর'],
                ] as Array<[keyof ReportPreferences['sections'], string]>
              ).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.sections[key]}
                    onChange={(e) => updateSection(key, e.target.checked)}
                    className="h-4 w-4 accent-emerald-900 rounded"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-700">টেবিলের কলাম নির্বাচন</div>
            <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
              {(
                [
                  ['date', 'তারিখ'],
                  ['bookName', 'বইয়ের নাম'],
                  ['category', 'ক্যাটাগরি'],
                  ['className', 'শ্রেণি'],
                  ['publisher', 'প্রকাশক'],
                  ['quantity', 'পরিমাণ'],
                  ['unitPrice', 'একক মূল্য'],
                  ['total', 'মোট'],
                  ['note', 'নোট'],
                ] as Array<[keyof ReportPreferences['columns'], string]>
              ).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.columns[key]}
                    onChange={(e) => updateColumn(key, e.target.checked)}
                    className="h-4 w-4 accent-emerald-900 rounded"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
        </aside>

        {/* Live Document Preview (Responsive safe width, zero overflow) */}
        <div className="xl:col-span-8 flex flex-col items-center min-w-0 w-full print-only-root">
          <div className="text-xs text-slate-500 mb-2 self-start no-print">
            প্রিভিউ ({prefs.paperSize === PaperSize.Custom ? `${toBnDigits(paper.width)}×${toBnDigits(paper.height)} মিমি` : `${prefs.paperSize} ${prefs.orientation === Orientation.Portrait ? 'পোর্ট্রেট' : 'ল্যান্ডস্কেপ'}`}) · {formatQtyBn(data.rows.length)}টি সারি
          </div>

          <div className="w-full max-w-full overflow-x-auto pb-2 print:overflow-visible print:pb-0">
            <div
              ref={previewRef}
              className="print-document mx-auto bg-white border border-slate-300 shadow-sm rounded-md text-slate-900 overflow-hidden"
              style={{
                width: '100%',
                minWidth: prefs.sections.saleDetails ? 'min(100%, 480px)' : '100%',
                maxWidth: `${Math.round(paper.width * 3.78)}px`,
                padding: `clamp(14px, 3.5vw, ${Math.max(16, Math.round(prefs.marginMm * 2.2))}px)`,
                fontSize: `${effectiveFontSize}px`,
                lineHeight: 1.5,
              }}
            >
            <header
              style={{
                borderBottom: '1.5px solid #0f172a',
                paddingBottom: '8px',
                marginBottom: '12px',
              }}
            >
              {(prefs.headerText || settings.shopNameBn || settings.shopName) && (
                <div style={{ fontSize: '0.95em', fontWeight: 600, color: '#334155', marginBottom: '2px' }}>
                  {prefs.headerText || settings.shopNameBn || settings.shopName}
                </div>
              )}
              <div style={{ fontSize: '1.45em', fontWeight: 700, color: '#0f172a' }}>
                {prefs.title || 'বিক্রয় রিপোর্ট'}
              </div>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  gap: '6px',
                  marginTop: '4px',
                  fontSize: '0.9em',
                  color: '#475569',
                }}
              >
                <span>হিসাব: <strong>{ACCOUNT_LABELS[reportAccount].labelBn}</strong></span>
                <span>সময়কাল: {dateRangeText}</span>
              </div>
            </header>

            {prefs.sections.summary && (
              <div
                className="print-keep-together"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  border: '1px solid #cbd5e1',
                  marginBottom: '12px',
                }}
              >
                <div style={{ padding: '7px 8px', borderRight: '1px solid #cbd5e1' }}>
                  <div style={{ fontSize: '0.82em', color: '#475569' }}>মোট বিক্রিত বই</div>
                  <div className="tabular-nums" style={{ fontSize: '1.15em', fontWeight: 700 }}>
                    {formatQtyBn(data.totalBooks)}টি
                  </div>
                </div>
                <div style={{ padding: '7px 8px', borderRight: '1px solid #cbd5e1' }}>
                  <div style={{ fontSize: '0.82em', color: '#475569' }}>বিক্রয় সংখ্যা</div>
                  <div className="tabular-nums" style={{ fontSize: '1.15em', fontWeight: 700 }}>
                    {formatQtyBn(data.uniqueSales)}টি
                  </div>
                </div>
                <div style={{ padding: '7px 8px' }}>
                  <div style={{ fontSize: '0.82em', color: '#475569' }}>মোট বিক্রয় টাকা</div>
                  <div className="tabular-nums" style={{ fontSize: '1.15em', fontWeight: 700 }}>
                    {formatBDT(data.totalSales, sym)}
                  </div>
                </div>
              </div>
            )}

            {prefs.sections.classBreakdown && data.classBreakdown.length > 0 && (
              <section style={{ marginBottom: '12px' }} className="print-keep-together">
                <h3 style={{ fontSize: '1.05em', fontWeight: 700, marginBottom: '4px' }}>
                  শ্রেণি ভিত্তিক বিক্রয়
                </h3>
                <table className="print-table" style={{ border: '1px solid #cbd5e1', fontSize: '0.92em' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #cbd5e1' }}>
                      <th style={{ textAlign: 'left', padding: '5px 7px' }}>শ্রেণি</th>
                      <th style={{ textAlign: 'right', padding: '5px 7px', width: '24%' }}>পরিমাণ</th>
                      <th style={{ textAlign: 'right', padding: '5px 7px', width: '32%' }}>মোট টাকা</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.classBreakdown.map(([cls, val]) => (
                      <tr key={cls} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '4px 7px' }}>{cls}</td>
                        <td className="tabular-nums" style={{ padding: '4px 7px', textAlign: 'right' }}>
                          {formatQtyBn(val.qty)}
                        </td>
                        <td className="tabular-nums" style={{ padding: '4px 7px', textAlign: 'right' }}>
                          {formatBDT(val.amount, sym)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            {prefs.sections.categoryBreakdown && data.categoryBreakdown.length > 0 && (
              <section style={{ marginBottom: '12px' }} className="print-keep-together">
                <h3 style={{ fontSize: '1.05em', fontWeight: 700, marginBottom: '4px' }}>
                  ক্যাটাগরি ভিত্তিক বিক্রয়
                </h3>
                <table className="print-table" style={{ border: '1px solid #cbd5e1', fontSize: '0.92em' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #cbd5e1' }}>
                      <th style={{ textAlign: 'left', padding: '5px 7px' }}>ক্যাটাগরি</th>
                      <th style={{ textAlign: 'right', padding: '5px 7px', width: '24%' }}>পরিমাণ</th>
                      <th style={{ textAlign: 'right', padding: '5px 7px', width: '32%' }}>মোট টাকা</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.categoryBreakdown.map(([cat, val]) => (
                      <tr key={cat} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '4px 7px' }}>{cat}</td>
                        <td className="tabular-nums" style={{ padding: '4px 7px', textAlign: 'right' }}>
                          {formatQtyBn(val.qty)}
                        </td>
                        <td className="tabular-nums" style={{ padding: '4px 7px', textAlign: 'right' }}>
                          {formatBDT(val.amount, sym)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            {prefs.sections.publisherBreakdown && data.publisherBreakdown.length > 0 && (
              <section style={{ marginBottom: '12px' }} className="print-keep-together">
                <h3 style={{ fontSize: '1.05em', fontWeight: 700, marginBottom: '4px' }}>
                  প্রকাশক ভিত্তিক বিক্রয়
                </h3>
                <table className="print-table" style={{ border: '1px solid #cbd5e1', fontSize: '0.92em' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #cbd5e1' }}>
                      <th style={{ textAlign: 'left', padding: '5px 7px' }}>প্রকাশক</th>
                      <th style={{ textAlign: 'right', padding: '5px 7px', width: '24%' }}>পরিমাণ</th>
                      <th style={{ textAlign: 'right', padding: '5px 7px', width: '32%' }}>মোট টাকা</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.publisherBreakdown.map(([pub, val]) => (
                      <tr key={pub} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '4px 7px' }}>{pub}</td>
                        <td className="tabular-nums" style={{ padding: '4px 7px', textAlign: 'right' }}>
                          {formatQtyBn(val.qty)}
                        </td>
                        <td className="tabular-nums" style={{ padding: '4px 7px', textAlign: 'right' }}>
                          {formatBDT(val.amount, sym)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            {prefs.sections.saleDetails && (
              <section style={{ marginBottom: '12px' }}>
                <h3 style={{ fontSize: '1.05em', fontWeight: 700, marginBottom: '4px' }}>
                  বিস্তারিত বিক্রয় তালিকা
                </h3>
                {data.rows.length === 0 ? (
                  <div
                    style={{
                      padding: '16px',
                      border: '1px dashed #cbd5e1',
                      textAlign: 'center',
                      color: '#64748b',
                    }}
                  >
                    নির্বাচিত তারিখ ও ফিল্টারে কোনো বিক্রয় পাওয়া যায়নি।
                  </div>
                ) : (
                  <table className="print-table" style={{ border: '1px solid #cbd5e1', fontSize: '0.88em' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #94a3b8' }}>
                        {prefs.columns.date && (
                          <th style={{ textAlign: 'left', padding: '5px 4px', width: '16%' }}>তারিখ</th>
                        )}
                        {prefs.columns.bookName && (
                          <th style={{ textAlign: 'left', padding: '5px 4px' }}>বই</th>
                        )}
                        {prefs.columns.category && (
                          <th style={{ textAlign: 'left', padding: '5px 4px' }}>ক্যাটাগরি</th>
                        )}
                        {prefs.columns.className && (
                          <th style={{ textAlign: 'left', padding: '5px 4px', width: '12%' }}>শ্রেণি</th>
                        )}
                        {prefs.columns.publisher && (
                          <th style={{ textAlign: 'left', padding: '5px 4px', width: '13%' }}>প্রকাশক</th>
                        )}
                        {prefs.columns.quantity && (
                          <th style={{ textAlign: 'right', padding: '5px 4px', width: '8%' }}>সংখ্যা</th>
                        )}
                        {prefs.columns.unitPrice && (
                          <th style={{ textAlign: 'right', padding: '5px 4px', width: '11%' }}>দর</th>
                        )}
                        {prefs.columns.total && (
                          <th style={{ textAlign: 'right', padding: '5px 4px', width: '13%' }}>মোট</th>
                        )}
                        {prefs.columns.note && (
                          <th style={{ textAlign: 'left', padding: '5px 4px' }}>নোট</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {data.rows.map(({ sale, item }) => (
                        <tr key={`${sale.id}_${item.id}`} style={{ borderBottom: '1px solid #e2e8f0' }}>
                          {prefs.columns.date && (
                            <td className="tabular-nums" style={{ padding: '4px 4px' }}>
                              {formatDateDisplay(sale.date)}
                            </td>
                          )}
                          {prefs.columns.bookName && (
                            <td style={{ padding: '4px 4px' }}>{item.bookName}</td>
                          )}
                          {prefs.columns.category && (
                            <td style={{ padding: '4px 4px' }}>{item.categoryName}</td>
                          )}
                          {prefs.columns.className && (
                            <td style={{ padding: '4px 4px' }}>{formatClassLabel(item.className)}</td>
                          )}
                          {prefs.columns.publisher && (
                            <td style={{ padding: '4px 4px' }}>{item.publisherName}</td>
                          )}
                          {prefs.columns.quantity && (
                            <td className="tabular-nums" style={{ padding: '4px 4px', textAlign: 'right' }}>
                              {formatQtyBn(item.quantity)}
                            </td>
                          )}
                          {prefs.columns.unitPrice && (
                            <td className="tabular-nums" style={{ padding: '4px 4px', textAlign: 'right' }}>
                              {formatBDT(item.unitPrice, sym)}
                            </td>
                          )}
                          {prefs.columns.total && (
                            <td
                              className="tabular-nums"
                              style={{ padding: '4px 4px', textAlign: 'right', fontWeight: 600 }}
                            >
                              {formatBDT(item.totalPrice, sym)}
                            </td>
                          )}
                          {prefs.columns.note && (
                            <td style={{ padding: '4px 4px' }}>{sale.note || ''}</td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            )}

            {prefs.sections.grandTotal && (
              <div
                className="print-keep-together"
                style={{
                  borderTop: '2px solid #0f172a',
                  borderBottom: '2px solid #0f172a',
                  padding: '8px 6px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontWeight: 700,
                  fontSize: '1.12em',
                  marginTop: '8px',
                }}
              >
                <span>সর্বমোট ({formatQtyBn(data.totalBooks)}টি বই)</span>
                <span className="tabular-nums">{formatBDT(data.totalSales, sym)}</span>
              </div>
            )}

            {prefs.sections.signatureLine && (
              <div
                className="print-keep-together"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '16px',
                  marginTop: '34px',
                  paddingTop: '6px',
                  fontSize: '0.88em',
                  color: '#475569',
                }}
              >
                <div style={{ borderTop: '1px solid #64748b', paddingTop: '4px', minWidth: '100px', textAlign: 'center' }}>
                  প্রস্তুতকারীর স্বাক্ষর
                </div>
                <div style={{ borderTop: '1px solid #64748b', paddingTop: '4px', minWidth: '100px', textAlign: 'center' }}>
                  অনুমোদিত স্বাক্ষর
                </div>
              </div>
            )}

            <footer
              style={{
                marginTop: '16px',
                paddingTop: '6px',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                gap: '8px',
                fontSize: '0.78em',
                color: '#64748b',
              }}
            >
              <span>{prefs.footerText || ''}</span>
              <span>প্রিন্টের তারিখ: {formatDateDisplay(getTodayISO())}</span>
            </footer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
