import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Plus,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  AppSettings,
  BookCategory,
  BookType,
  CustomPriceItem,
  Orientation,
  PaperSize,
  PriceEntry,
  PriceListConfig,
  PriceListPreset,
  Publisher,
} from '../types';
import {
  buildPriceKey,
  formatBDT,
  formatClassLabel,
  formatNumberOrBlank,
  fromBnDigits,
  generateId,
  getTodayISO,
  resolveCustomItemFinalPrice,
  resolveFinalPrice,
  toBnDigits,
} from '../lib/pricing';
import { downloadPrintableHtml, printDocument } from '../lib/export';

interface PriceListGeneratorViewProps {
  categories: BookCategory[];
  publishers: Publisher[];
  priceEntries: PriceEntry[];
  customPriceItems: CustomPriceItem[];
  settings: AppSettings;
  config: PriceListConfig;
  onSaveConfig: (config: PriceListConfig) => void;
  onNotify?: (text: string, type?: 'ok' | 'error') => void;
}

const PRESETS: Array<{ id: PriceListPreset; label: string; titleBn: string }> = [
  { id: 'school', label: 'স্কুলের বই', titleBn: 'স্কুলের বইয়ের মূল্য তালিকা' },
  { id: 'guide', label: 'গাইড বই', titleBn: 'গাইড বইয়ের মূল্য তালিকা' },
  { id: 'cover', label: 'কভার পেপার', titleBn: 'কভার পেপারের মূল্য তালিকা' },
  {
    id: 'guide_cover',
    label: 'গাইড ও কভার পেপার',
    titleBn: 'গাইড ও কভার পেপারের মূল্য তালিকা',
  },
  { id: 'custom', label: 'কাস্টম তালিকা', titleBn: 'বইয়ের মূল্য তালিকা' },
];

/**
 * Wall-display Price List Generator (মূল্য তালিকা).
 * Strictly displays FINAL SELLING PRICES ONLY — never MRP, discounts, or sales data.
 */
export const PriceListGeneratorView: React.FC<PriceListGeneratorViewProps> = ({
  categories,
  publishers,
  priceEntries,
  customPriceItems,
  settings,
  config: initialConfig,
  onSaveConfig,
  onNotify,
}) => {
  const [config, setConfig] = useState<PriceListConfig>(initialConfig);
  const [showControlsMobile, setShowControlsMobile] = useState(true);
  const [showManualEditor, setShowManualEditor] = useState(false);
  const [newRowLabel, setNewRowLabel] = useState('');
  const [newRowDetail, setNewRowDetail] = useState('');
  const [newRowPrice, setNewRowPrice] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setConfig(initialConfig);
  }, [initialConfig]);

  const update = (patch: Partial<PriceListConfig>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    onSaveConfig(next);
  };

  const priceMap = useMemo(() => {
    const m = new Map<string, PriceEntry>();
    for (const p of priceEntries) m.set(p.id, p);
    return m;
  }, [priceEntries]);

  const allClasses = useMemo(() => {
    const s = new Set<string>();
    categories.forEach((c) => c.classes.forEach((cls) => s.add(cls)));
    return Array.from(s);
  }, [categories]);

  const applyPreset = (preset: PriceListPreset) => {
    const presetMeta = PRESETS.find((p) => p.id === preset);
    const schoolId = categories.find((c) => c.kind === 'school')?.id || 'school';
    const guideId = categories.find((c) => c.kind === 'guide')?.id || 'guide';
    const gramId = categories.find((c) => c.kind === 'grammar_byakaran')?.id || 'grammar';
    const coverId = categories.find((c) => c.kind === 'cover')?.id || 'cover';

    let nextCatIds: string[] = [];
    if (preset === 'school') nextCatIds = [schoolId];
    else if (preset === 'guide') nextCatIds = [guideId, gramId];
    else if (preset === 'cover') nextCatIds = [coverId];
    else if (preset === 'guide_cover') nextCatIds = [guideId, gramId, coverId];
    else nextCatIds = config.selectedCategoryIds.length > 0 ? config.selectedCategoryIds : categories.map((c) => c.id);

    update({
      preset,
      titleBn: presetMeta?.titleBn || 'বইয়ের মূল্য তালিকা',
      selectedCategoryIds: nextCatIds,
    });
  };

  const toggleId = (list: string[], id: string): string[] =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const sym = settings.currencySymbol || '৳';

  const getDisplayPrice = (
    categoryId: string,
    publisherId: string,
    className: string,
    bookType: BookType
  ): { priceText: string; isAvailable: boolean; key: string } => {
    const key = buildPriceKey(categoryId, publisherId, className, bookType);
    const override = config.manualOverrides[key];
    if (override !== undefined && override.trim() !== '') {
      const n = Number(fromBnDigits(override).replace(/,/g, '').trim());
      return {
        priceText: Number.isFinite(n) && override.trim() !== '' ? formatBDT(n, sym) : toBnDigits(override),
        isAvailable: true,
        key,
      };
    }

    const entry = priceMap.get(key);
    if (entry && !entry.available) {
      return { priceText: '', isAvailable: false, key };
    }
    const finalPrice = resolveFinalPrice(entry);
    if (finalPrice === null) {
      return { priceText: '', isAvailable: false, key };
    }
    return { priceText: formatBDT(finalPrice, sym), isAvailable: true, key };
  };

  const handleManualOverride = (key: string, value: string) => {
    const nextOverrides = { ...config.manualOverrides };
    if (value.trim() === '') delete nextOverrides[key];
    else nextOverrides[key] = value;
    update({ manualOverrides: nextOverrides });
  };

  const handleAddCustomRow = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newRowLabel.trim();
    if (!label) return;
    update({
      customRows: [
        ...(config.customRows || []),
        {
          id: generateId('crow'),
          label,
          detail: newRowDetail.trim(),
          price: newRowPrice.trim(),
        },
      ],
    });
    setNewRowLabel('');
    setNewRowDetail('');
    setNewRowPrice('');
  };

  const handleRemoveCustomRow = (id: string) => {
    update({ customRows: (config.customRows || []).filter((r) => r.id !== id) });
  };

  const pageSizeCss = `@page { size: ${config.paperSize} ${config.orientation}; margin: 12mm; }`;
  const fontPx = config.fontScale === 'wall' ? 16 : config.fontScale === 'large' ? 13 : 11;
  const widthPx =
    config.paperSize === PaperSize.A4
      ? config.orientation === Orientation.Landscape
        ? 980
        : 760
      : config.orientation === Orientation.Landscape
      ? 780
      : 560;

  const visibleCategories = categories.filter((c) => config.selectedCategoryIds.includes(c.id));
  const selectedGuidePublishers = publishers.filter(
    (p) => p.forGuide && config.selectedPublisherIds.includes(p.id)
  );
  const selectedGrammarPublishers = publishers.filter(
    (p) => p.forGrammar && config.selectedPublisherIds.includes(p.id)
  );
  const primarySchoolPub =
    publishers.find((p) => p.forSchool && config.selectedPublisherIds.includes(p.id)) ||
    publishers.find((p) => p.forSchool) ||
    publishers[0];

  const notify = (text: string, type: 'success' | 'error') => {
    setActionStatus({ type, text });
    onNotify?.(text, type === 'error' ? 'error' : 'ok');
  };

  const getCleanPreviewHtml = (): string => {
    if (!previewRef.current) return '';
    const clone = previewRef.current.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.no-print').forEach((el) => el.remove());
    clone.querySelectorAll('.print\\:inline').forEach((el) => {
      el.classList.remove('hidden');
      (el as HTMLElement).style.display = 'inline';
    });
    return clone.innerHTML;
  };

  const handlePrintPdf = async () => {
    const innerHtml = getCleanPreviewHtml();
    if (!innerHtml) return;
    setBusyAction('print');
    try {
      const res = await printDocument({
        title: config.titleBn || 'মূল্য তালিকা',
        innerHtml,
        pageCss: pageSizeCss,
        paperSize: config.paperSize,
        orientation: config.orientation,
        fontSizePx: fontPx,
        jobName: `boikhata-price-list-${getTodayISO()}`,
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
        config.titleBn || 'মূল্য তালিকা',
        innerHtml,
        pageSizeCss,
        `boikhata-price-list-${getTodayISO()}.html`,
        fontPx
      );
      if (res.ok) {
        notify(`মূল্য তালিকা সংরক্ষিত হয়েছে: ${res.location || res.filename}`, 'success');
      } else {
        notify(res.error || 'মূল্য তালিকা সংরক্ষণ করা যায়নি।', 'error');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const displayShopName = config.shopName || settings.shopNameBn || settings.shopName || '';
  const displayContact = config.contactInfo || settings.contactInfo || '';

  return (
    <div className="space-y-5 w-full min-w-0">
      <style>{`@media print { ${pageSizeCss} }`}</style>

      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            মূল্য তালিকা তৈরি
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            দোকানের দেয়ালে টানানোর জন্য পরিষ্কার মূল্য তালিকা — শুধুমাত্র চূড়ান্ত বিক্রয় মূল্য দেখানো হবে।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowControlsMobile((v) => !v)}
            className="xl:hidden min-h-[42px] inline-flex items-center gap-1.5 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
          >
            <SlidersHorizontal className="h-4 w-4" />
            কাস্টমাইজ করুন
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleDownloadHtml()}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            {busyAction === 'html' ? 'সংরক্ষণ হচ্ছে...' : 'ডাউনলোড'}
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

      {/* 5 Quick Preset Selectors */}
      <div className="flex flex-wrap gap-2 no-print">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p.id)}
            className={`min-h-[40px] px-3.5 text-xs sm:text-sm font-medium rounded-lg border transition-colors ${
              config.preset === p.id
                ? 'bg-emerald-900 text-white border-emerald-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start print:block">
        {/* Customization Sidebar */}
        <aside
          className={`${
            showControlsMobile ? 'block' : 'hidden'
          } xl:block xl:col-span-4 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4 no-print`}
        >
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">শিরোনাম ও দোকানের তথ্য</div>
            <input
              type="text"
              value={config.titleBn}
              onChange={(e) => update({ titleBn: e.target.value })}
              placeholder="মূল্য তালিকার শিরোনাম"
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={config.shopName}
              onChange={(e) => update({ shopName: e.target.value })}
              placeholder="দোকানের নাম (ঐচ্ছিক)"
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={config.contactInfo}
              onChange={(e) => update({ contactInfo: e.target.value })}
              placeholder="মোবাইল নম্বর / ঠিকানা (ঐচ্ছিক)"
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={config.footerNote}
              onChange={(e) => update({ footerNote: e.target.value })}
              placeholder="নিচের নোট"
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
            />
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">পেপার ও লেখার আকার</div>
            <div className="grid grid-cols-2 gap-1.5">
              {([PaperSize.A4, PaperSize.A5] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => update({ paperSize: s })}
                  className={`min-h-[36px] text-xs font-medium rounded-lg border ${
                    config.paperSize === s
                      ? 'bg-emerald-900 text-white border-emerald-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                [Orientation.Portrait, 'পোর্ট্রেট'],
                [Orientation.Landscape, 'ল্যান্ডস্কেপ'],
              ].map(([o, label]) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => update({ orientation: o as Orientation })}
                  className={`min-h-[36px] text-xs font-medium rounded-lg border ${
                    config.orientation === o
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['normal', 'সাধারণ'],
                  ['large', 'বড়'],
                  ['wall', 'দেয়াল XL'],
                ] as const
              ).map(([scale, label]) => (
                <button
                  key={scale}
                  type="button"
                  onClick={() => update({ fontScale: scale })}
                  className={`min-h-[34px] text-xs font-medium rounded-lg border ${
                    config.fontScale === scale
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={config.hideUnavailable}
                onChange={(e) => update({ hideUnavailable: e.target.checked })}
                className="h-4 w-4 accent-emerald-900 rounded"
              />
              ফাঁকা বা বন্ধ থাকা বই লুকান
            </label>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="text-xs font-semibold text-slate-700">কোন কোন ক্যাটাগরি দেখাবে</div>
            <div className="space-y-1.5 text-xs text-slate-700">
              {categories.map((cat) => (
                <label key={cat.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.selectedCategoryIds.includes(cat.id)}
                    onChange={() =>
                      update({
                        preset: 'custom',
                        selectedCategoryIds: toggleId(config.selectedCategoryIds, cat.id),
                      })
                    }
                    className="h-4 w-4 accent-emerald-900 rounded"
                  />
                  <span>{cat.nameBn}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="text-xs font-semibold text-slate-700">কোন কোন প্রকাশক দেখাবে</div>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-700">
              {publishers.map((pub) => (
                <label key={pub.id} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.selectedPublisherIds.includes(pub.id)}
                    onChange={() =>
                      update({
                        selectedPublisherIds: toggleId(config.selectedPublisherIds, pub.id),
                      })
                    }
                    className="h-4 w-4 accent-emerald-900 rounded"
                  />
                  <span>{pub.nameBn || pub.name}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="text-xs font-semibold text-slate-700">কোন কোন শ্রেণি দেখাবে</div>
            <div className="flex flex-wrap gap-1.5">
              {allClasses.map((cls) => {
                const active = config.selectedClasses.includes(cls);
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() =>
                      update({
                        selectedClasses: toggleId(config.selectedClasses, cls),
                      })
                    }
                    className={`min-h-[30px] px-2.5 text-[11px] font-medium rounded-md border ${
                      active
                        ? 'bg-emerald-900/10 text-emerald-950 border-emerald-900/30'
                        : 'bg-white text-slate-500 border-slate-200'
                    }`}
                  >
                    {formatClassLabel(cls)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Add Custom Manual Rows (e.g., extra cover paper or special items) */}
          <form onSubmit={handleAddCustomRow} className="pt-3 border-t border-slate-100 space-y-2">
            <div className="text-xs font-semibold text-slate-700">
              নিজের মতো কাস্টম আইটেম যোগ করুন
            </div>
            <input
              type="text"
              value={config.customSectionTitle}
              onChange={(e) => update({ customSectionTitle: e.target.value })}
              placeholder="বিভাগের শিরোনাম (যেমন: অন্যান্য আইটেম)"
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={newRowLabel}
              onChange={(e) => setNewRowLabel(e.target.value)}
              placeholder="বই / আইটেমের নাম"
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={newRowDetail}
                onChange={(e) => setNewRowDetail(e.target.value)}
                placeholder="বিবরণ / পরিমাণ"
                className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                value={newRowPrice}
                onChange={(e) => setNewRowPrice(e.target.value)}
                placeholder={`মূল্য (${sym})`}
                className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="w-full h-9 inline-flex items-center justify-center gap-1 text-xs font-medium bg-slate-900 text-white rounded-lg"
            >
              <Plus className="h-3.5 w-3.5" /> তালিকায় যোগ করুন
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowManualEditor((v) => !v)}
              className="text-xs font-medium text-emerald-900 hover:underline"
            >
              {showManualEditor ? 'মূল্য সম্পাদনা শেষ করুন' : 'তালিকার দাম সরাসরি পরিবর্তন করুন'}
            </button>
            {Object.keys(config.manualOverrides).length > 0 && (
              <button
                type="button"
                onClick={() => update({ manualOverrides: {} })}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
              >
                <RotateCcw className="h-3 w-3" /> রিসেট
              </button>
            )}
          </div>
        </aside>

        {/* Preview */}
        <div className="xl:col-span-8 flex flex-col items-center min-w-0 w-full print-only-root">
          <div className="text-xs text-slate-500 mb-2 self-start no-print">
            দেয়াল মূল্য তালিকা প্রিভিউ ({config.paperSize}{' '}
            {config.orientation === Orientation.Portrait ? 'পোর্ট্রেট' : 'ল্যান্ডস্কেপ'}) · শুধু চূড়ান্ত মূল্য
          </div>

          <div className="w-full max-w-full overflow-x-auto pb-2 print:overflow-visible print:pb-0">
            <div
              ref={previewRef}
              className="print-document mx-auto bg-white border border-slate-300 shadow-sm rounded-md text-slate-900 overflow-hidden"
              style={{
                width: '100%',
                maxWidth: `${widthPx}px`,
                padding: 'clamp(14px, 4vw, 30px)',
                fontSize: `${fontPx}px`,
                lineHeight: 1.5,
              }}
            >
            <header
              style={{
                textAlign: 'center',
                borderBottom: '2.5px solid #0f172a',
                paddingBottom: '12px',
                marginBottom: '20px',
              }}
            >
              {displayShopName && (
                <div style={{ fontSize: '1.3em', fontWeight: 700, color: '#0f172a', marginBottom: '2px' }}>
                  {displayShopName}
                </div>
              )}
              <div style={{ fontSize: '1.55em', fontWeight: 700, color: '#0f172a' }}>
                {config.titleBn || 'বইয়ের মূল্য তালিকা'}
              </div>
              {displayContact && (
                <div style={{ fontSize: '0.88em', color: '#334155', marginTop: '4px' }}>
                  {displayContact}
                </div>
              )}
            </header>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {visibleCategories.map((cat) => {
                // SCHOOL OR CUSTOM CATEGORY
                if (cat.kind === 'school' || cat.kind === 'custom') {
                  const classesToShow = cat.classes.filter((cls) =>
                    config.selectedClasses.includes(cls)
                  );
                  const pub = primarySchoolPub;
                  if (!pub || classesToShow.length === 0) return null;

                  const bt = cat.kind === 'school' ? BookType.School : BookType.Custom;
                  const rows = classesToShow
                    .map((cls) => ({
                      cls,
                      ...getDisplayPrice(cat.id, pub.id, cls, bt),
                    }))
                    .filter((r) => (config.hideUnavailable && !showManualEditor ? r.isAvailable : true));

                  if (rows.length === 0) return null;

                  return (
                    <section key={cat.id} className="print-keep-together">
                      <h2
                        style={{
                          fontSize: '1.18em',
                          fontWeight: 700,
                          borderBottom: '1.5px solid #0f172a',
                          paddingBottom: '4px',
                          marginBottom: '8px',
                        }}
                      >
                        {cat.nameBn} মূল্য তালিকা
                      </h2>
                      <table className="print-table" style={{ border: '1px solid #cbd5e1' }}>
                        <thead>
                          <tr style={{ background: '#f8fafc', borderBottom: '1px solid #94a3b8' }}>
                            <th style={{ textAlign: 'left', padding: '7px 12px', width: '60%' }}>
                              শ্রেণি
                            </th>
                            <th style={{ textAlign: 'right', padding: '7px 12px', width: '40%' }}>
                              মূল্য
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row) => (
                            <tr key={row.cls} style={{ borderBottom: '1px solid #e2e8f0' }}>
                              <td style={{ padding: '7px 12px', fontWeight: 600 }}>
                                {formatClassLabel(row.cls)}
                              </td>
                              <td
                                className="tabular-nums"
                                style={{ padding: '7px 12px', textAlign: 'right', fontWeight: 700 }}
                              >
                                {showManualEditor ? (
                                  <>
                                    <input
                                      type="text"
                                      value={
                                        config.manualOverrides[row.key] !== undefined
                                          ? config.manualOverrides[row.key]
                                          : formatNumberOrBlank(resolveFinalPrice(priceMap.get(row.key)))
                                      }
                                      onChange={(e) => handleManualOverride(row.key, e.target.value)}
                                      placeholder="—"
                                      className="w-24 text-right px-2 py-0.5 text-sm border border-slate-300 rounded no-print"
                                    />
                                    <span className="hidden print:inline">{row.priceText}</span>
                                  </>
                                ) : (
                                  row.priceText
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </section>
                  );
                }

                // GUIDE BOOKS
                if (cat.kind === 'guide') {
                  const classesToShow = cat.classes.filter((cls) =>
                    config.selectedClasses.includes(cls)
                  );
                  const pubs = selectedGuidePublishers;
                  if (pubs.length === 0 || classesToShow.length === 0) return null;

                  const rows = classesToShow
                    .map((cls) => ({
                      cls,
                      cells: pubs.map((pub) => ({
                        pub,
                        ...getDisplayPrice(cat.id, pub.id, cls, BookType.Guide),
                      })),
                    }))
                    .filter((r) =>
                      config.hideUnavailable && !showManualEditor
                        ? r.cells.some((c) => c.isAvailable)
                        : true
                    );
                  if (rows.length === 0) return null;

                  return (
                    <section key={cat.id} className="print-keep-together">
                      <h2
                        style={{
                          fontSize: '1.18em',
                          fontWeight: 700,
                          borderBottom: '1.5px solid #0f172a',
                          paddingBottom: '4px',
                          marginBottom: '8px',
                        }}
                      >
                        গাইড বইয়ের মূল্য তালিকা
                      </h2>
                      <table className="print-table" style={{ border: '1px solid #cbd5e1' }}>
                        <thead>
                          <tr style={{ background: '#f8fafc', borderBottom: '1px solid #94a3b8' }}>
                            <th style={{ textAlign: 'left', padding: '7px 10px', width: '34%' }}>
                              শ্রেণি
                            </th>
                            {pubs.map((pub) => (
                              <th key={pub.id} style={{ textAlign: 'right', padding: '7px 10px' }}>
                                {pub.nameBn || pub.name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row) => (
                            <tr key={row.cls} style={{ borderBottom: '1px solid #e2e8f0' }}>
                              <td style={{ padding: '7px 10px', fontWeight: 600 }}>
                                {formatClassLabel(row.cls)}
                              </td>
                              {row.cells.map((cell) => (
                                <td
                                  key={cell.pub.id}
                                  className="tabular-nums"
                                  style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 700 }}
                                >
                                  {showManualEditor ? (
                                    <>
                                      <input
                                        type="text"
                                        value={
                                          config.manualOverrides[cell.key] !== undefined
                                            ? config.manualOverrides[cell.key]
                                            : formatNumberOrBlank(
                                                resolveFinalPrice(priceMap.get(cell.key))
                                              )
                                        }
                                        onChange={(e) => handleManualOverride(cell.key, e.target.value)}
                                        placeholder="—"
                                        className="w-24 text-right px-2 py-0.5 text-sm border border-slate-300 rounded no-print"
                                      />
                                      <span className="hidden print:inline">{cell.priceText}</span>
                                    </>
                                  ) : (
                                    cell.priceText
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </section>
                  );
                }

                // COMBINED GRAMMAR & BYAKARAN SET
                if (cat.kind === 'grammar_byakaran') {
                  const classesToShow = cat.classes.filter((cls) =>
                    config.selectedClasses.includes(cls)
                  );
                  const pubs = selectedGrammarPublishers;
                  if (pubs.length === 0 || classesToShow.length === 0) return null;

                  const rows = classesToShow
                    .map((cls) => ({
                      cls,
                      cells: pubs.map((pub) => ({
                        pub,
                        ...getDisplayPrice(cat.id, pub.id, cls, BookType.GrammarByakaranSet),
                      })),
                    }))
                    .filter((r) =>
                      config.hideUnavailable && !showManualEditor
                        ? r.cells.some((c) => c.isAvailable)
                        : true
                    );
                  if (rows.length === 0) return null;

                  return (
                    <section key={cat.id} className="print-keep-together">
                      <h2
                        style={{
                          fontSize: '1.18em',
                          fontWeight: 700,
                          borderBottom: '1.5px solid #0f172a',
                          paddingBottom: '4px',
                          marginBottom: '8px',
                        }}
                      >
                        গ্রামার ও ব্যাকরণ সেট মূল্য তালিকা
                      </h2>
                      <table className="print-table" style={{ border: '1px solid #cbd5e1' }}>
                        <thead>
                          <tr style={{ background: '#f8fafc', borderBottom: '1px solid #94a3b8' }}>
                            <th style={{ textAlign: 'left', padding: '7px 10px', width: '34%' }}>
                              শ্রেণি
                            </th>
                            {pubs.map((pub) => (
                              <th key={pub.id} style={{ textAlign: 'right', padding: '7px 10px' }}>
                                {pub.nameBn || pub.name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row) => (
                            <tr key={row.cls} style={{ borderBottom: '1px solid #e2e8f0' }}>
                              <td style={{ padding: '7px 10px', fontWeight: 600 }}>
                                {formatClassLabel(row.cls)}
                              </td>
                              {row.cells.map((cell) => (
                                <td
                                  key={cell.pub.id}
                                  className="tabular-nums"
                                  style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 700 }}
                                >
                                  {showManualEditor ? (
                                    <>
                                      <input
                                        type="text"
                                        value={
                                          config.manualOverrides[cell.key] !== undefined
                                            ? config.manualOverrides[cell.key]
                                            : formatNumberOrBlank(
                                                resolveFinalPrice(priceMap.get(cell.key))
                                              )
                                        }
                                        onChange={(e) => handleManualOverride(cell.key, e.target.value)}
                                        placeholder="—"
                                        className="w-24 text-right px-2 py-0.5 text-sm border border-slate-300 rounded no-print"
                                      />
                                      <span className="hidden print:inline">{cell.priceText}</span>
                                    </>
                                  ) : (
                                    cell.priceText
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </section>
                  );
                }

                // COVER PAPER
                if (cat.kind === 'cover') {
                  const items = customPriceItems.filter((it) =>
                    config.hideUnavailable ? it.available && resolveCustomItemFinalPrice(it) !== null : true
                  );
                  if (items.length === 0) return null;

                  return (
                    <section key={cat.id} className="print-keep-together">
                      <h2
                        style={{
                          fontSize: '1.18em',
                          fontWeight: 700,
                          borderBottom: '1.5px solid #0f172a',
                          paddingBottom: '4px',
                          marginBottom: '8px',
                        }}
                      >
                        কভার পেপারের মূল্য তালিকা
                      </h2>
                      <table className="print-table" style={{ border: '1px solid #cbd5e1' }}>
                        <thead>
                          <tr style={{ background: '#f8fafc', borderBottom: '1px solid #94a3b8' }}>
                            <th style={{ textAlign: 'left', padding: '7px 12px', width: '48%' }}>
                              নাম
                            </th>
                            <th style={{ textAlign: 'left', padding: '7px 10px', width: '24%' }}>
                              পরিমাণ
                            </th>
                            <th style={{ textAlign: 'right', padding: '7px 12px', width: '28%' }}>
                              মূল্য
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((item) => {
                            const fp = resolveCustomItemFinalPrice(item);
                            return (
                              <tr key={item.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                                <td style={{ padding: '7px 12px', fontWeight: 600 }}>{item.name}</td>
                                <td style={{ padding: '7px 10px', color: '#334155' }}>
                                  {item.unitLabel}
                                </td>
                                <td
                                  className="tabular-nums"
                                  style={{ padding: '7px 12px', textAlign: 'right', fontWeight: 700 }}
                                >
                                  {fp !== null ? formatBDT(fp, sym) : ''}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </section>
                  );
                }

                return null;
              })}

              {/* Extra Custom Manual Rows */}
              {(config.customRows || []).length > 0 && (
                <section className="print-keep-together">
                  <h2
                    style={{
                      fontSize: '1.18em',
                      fontWeight: 700,
                      borderBottom: '1.5px solid #0f172a',
                      paddingBottom: '4px',
                      marginBottom: '8px',
                    }}
                  >
                    {config.customSectionTitle || 'অন্যান্য আইটেম'}
                  </h2>
                  <table className="print-table" style={{ border: '1px solid #cbd5e1' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #94a3b8' }}>
                        <th style={{ textAlign: 'left', padding: '7px 10px', width: '46%' }}>নাম</th>
                        <th style={{ textAlign: 'left', padding: '7px 10px', width: '26%' }}>বিবরণ</th>
                        <th style={{ textAlign: 'right', padding: '7px 10px', width: '28%' }}>মূল্য</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(config.customRows || []).map((cr) => (
                        <tr key={cr.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                          <td style={{ padding: '7px 10px', fontWeight: 600 }}>{cr.label}</td>
                          <td style={{ padding: '7px 10px', color: '#334155' }}>{cr.detail}</td>
                          <td
                            className="tabular-nums"
                            style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 700 }}
                          >
                            <div className="inline-flex items-center gap-2 justify-end">
                              <span>
                                {cr.price
                                  ? Number.isFinite(Number(fromBnDigits(cr.price).replace(/,/g, '').trim())) &&
                                    cr.price.trim() !== ''
                                    ? formatBDT(Number(fromBnDigits(cr.price).replace(/,/g, '').trim()), sym)
                                    : toBnDigits(cr.price)
                                  : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveCustomRow(cr.id)}
                                className="text-red-600 no-print"
                                aria-label="মুছে ফেলুন"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}
            </div>

            {config.footerNote && (
              <footer
                style={{
                  marginTop: '24px',
                  paddingTop: '10px',
                  borderTop: '1px solid #cbd5e1',
                  textAlign: 'center',
                  fontSize: '0.88em',
                  color: '#475569',
                }}
              >
                {config.footerNote}
              </footer>
            )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
