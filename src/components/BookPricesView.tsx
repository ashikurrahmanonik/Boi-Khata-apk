import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Plus,
  RotateCcw,
  Settings2,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { BookCategory, BookType, CustomPriceItem, PriceEntry, Publisher } from '../types';
import {
  buildPriceKey,
  calcAutoFinalPrice,
  calcCompleteSetTotal,
  calcDiscountAmount,
  formatBDT,
  formatClassLabel,
  formatInputNumber,
  formatNumberOrBlank,
  generateId,
  parseOptionalNumber,
  resolveCustomItemFinalPrice,
  resolveFinalPrice,
  toBnDigits,
} from '../lib/pricing';
import { ConfirmModal } from './ConfirmModal';

export interface QuickSellItem {
  categoryId: string;
  className: string;
  publisherId: string;
  bookType: BookType;
  bookName: string;
  unitPrice: number;
}

interface BookPricesViewProps {
  categories: BookCategory[];
  publishers: Publisher[];
  priceEntries: PriceEntry[];
  customPriceItems: CustomPriceItem[];
  currencySymbol: string;
  onSavePrice: (entry: PriceEntry) => void;
  onSaveCustomPriceItem: (item: CustomPriceItem) => void;
  onDeleteCustomPriceItem: (id: string) => void;
  onSaveCategories: (categories: BookCategory[]) => void;
  onSavePublishers: (publishers: Publisher[]) => void;
  onQuickSellItems: (items: QuickSellItem[]) => void;
}

interface PriceItemProps {
  label: string;
  entry: PriceEntry | undefined;
  categoryId: string;
  publisherId: string;
  classNameValue: string;
  bookType: BookType;
  currencySymbol: string;
  onSave: (entry: PriceEntry) => void;
  onQuickSell?: (unitPrice: number) => void;
}

function usePriceUpdater(props: PriceItemProps) {
  const { entry, categoryId, publisherId, classNameValue, bookType, onSave } = props;
  const id = buildPriceKey(categoryId, publisherId, classNameValue, bookType);
  const mrp = entry?.mrp ?? null;
  const discountPercent = entry?.discountPercent ?? null;
  const isManualFinal = entry?.isManualFinal ?? false;
  const available = entry?.available ?? true;
  const discountAmount = calcDiscountAmount(mrp, discountPercent);
  const autoFinal = calcAutoFinalPrice(mrp, discountPercent);
  const finalPrice = isManualFinal ? entry?.manualFinalPrice ?? null : autoFinal;

  const update = (patch: Partial<PriceEntry>) => {
    onSave({
      id,
      categoryId,
      publisherId,
      className: classNameValue,
      bookType,
      mrp,
      discountPercent,
      manualFinalPrice: entry?.manualFinalPrice ?? null,
      isManualFinal,
      available,
      updatedAt: new Date().toISOString(),
      ...patch,
    });
  };

  return { mrp, discountPercent, isManualFinal, available, discountAmount, finalPrice, update };
}

/** Desktop Table Row */
const PriceTableRow: React.FC<PriceItemProps> = (props) => {
  const { label, currencySymbol, onQuickSell } = props;
  const { mrp, discountPercent, isManualFinal, available, discountAmount, finalPrice, update } =
    usePriceUpdater(props);

  return (
    <tr className={`border-b border-slate-100 last:border-b-0 ${!available ? 'opacity-50' : ''}`}>
      <td className="py-2 pr-2 pl-3 align-middle">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={available}
            onChange={(e) => update({ available: e.target.checked })}
            className="h-4 w-4 accent-emerald-900 rounded shrink-0"
            aria-label={`${label} চালু`}
          />
          <span className="text-sm font-medium text-slate-900 whitespace-nowrap">{label}</span>
        </label>
      </td>

      <td className="py-1.5 px-1 align-middle">
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={formatInputNumber(mrp)}
          onChange={(e) => update({ mrp: parseOptionalNumber(e.target.value) })}
          placeholder="ঐচ্ছিক"
          aria-label={`${label} MRP`}
          className="w-full min-w-[70px] h-9 px-2 text-right text-sm tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:border-emerald-800"
        />
      </td>

      <td className="py-1.5 px-1 align-middle">
        <input
          type="number"
          inputMode="decimal"
          min="0"
          max="100"
          step="any"
          value={formatInputNumber(discountPercent)}
          onChange={(e) => update({ discountPercent: parseOptionalNumber(e.target.value) })}
          placeholder="%"
          aria-label={`${label} ছাড়`}
          className="w-full min-w-[54px] h-9 px-2 text-right text-sm tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:border-emerald-800"
        />
      </td>

      <td className="py-2 px-1.5 text-right text-sm tabular-nums text-slate-600 whitespace-nowrap align-middle">
        {discountAmount !== null ? toBnDigits(formatNumberOrBlank(discountAmount)) : ''}
      </td>

      <td className="py-1.5 pl-1 pr-3 align-middle">
        <div className="flex items-center justify-end gap-1">
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={formatInputNumber(finalPrice)}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw.trim() === '') {
                update({ isManualFinal: false, manualFinalPrice: null });
              } else {
                update({ isManualFinal: true, manualFinalPrice: parseOptionalNumber(raw) });
              }
            }}
            placeholder="সরাসরি দাম"
            aria-label={`${label} চূড়ান্ত মূল্য`}
            className={`w-full min-w-[82px] h-9 px-2 text-right text-sm font-semibold tabular-nums rounded-md border focus:outline-none focus:border-emerald-800 ${
              isManualFinal
                ? 'bg-amber-50/70 border-amber-300 text-slate-900'
                : 'bg-emerald-50/60 border-emerald-900/20 text-emerald-950'
            }`}
          />
          {isManualFinal && mrp !== null && (
            <button
              type="button"
              onClick={() => update({ isManualFinal: false, manualFinalPrice: null })}
              className="h-9 w-8 flex items-center justify-center rounded-md text-amber-800 hover:bg-amber-100 shrink-0"
              title="অটোমেটিক হিসাবে ফিরুন"
              aria-label="অটোমেটিক হিসাবে ফিরুন"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
          {onQuickSell && available && finalPrice !== null && (
            <button
              type="button"
              onClick={() => onQuickSell(finalPrice)}
              className="h-9 w-8 flex items-center justify-center rounded-md text-emerald-900 hover:bg-emerald-900/10 shrink-0"
              title={`বিক্রি করুন (${currencySymbol}${finalPrice})`}
              aria-label={`${label} বিক্রি করুন`}
            >
              <ShoppingBag className="h-4 w-4" />
            </button>
          )}
        </div>
        {isManualFinal && (
          <div className="text-[10px] text-amber-800 text-right mt-0.5 leading-none">
            সরাসরি মূল্য
          </div>
        )}
      </td>
    </tr>
  );
};

/** Mobile Responsive Card (Zero horizontal overflow on 320px–430px screens!) */
const PriceMobileCard: React.FC<PriceItemProps> = (props) => {
  const { label, currencySymbol, onQuickSell } = props;
  const { mrp, discountPercent, isManualFinal, available, discountAmount, finalPrice, update } =
    usePriceUpdater(props);

  return (
    <div className={`p-3.5 border-b border-slate-100 last:border-b-0 space-y-2.5 ${!available ? 'opacity-55' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-2 cursor-pointer min-w-0">
          <input
            type="checkbox"
            checked={available}
            onChange={(e) => update({ available: e.target.checked })}
            className="h-4 w-4 accent-emerald-900 rounded shrink-0"
          />
          <span className="text-sm font-semibold text-slate-900 truncate">{label}</span>
        </label>

        <div className="flex items-center gap-1.5 shrink-0">
          {finalPrice !== null && available && (
            <span className="text-xs font-semibold tabular-nums text-emerald-900">
              {formatBDT(finalPrice, currencySymbol)}
            </span>
          )}
          {onQuickSell && available && finalPrice !== null && (
            <button
              type="button"
              onClick={() => onQuickSell(finalPrice)}
              className="min-h-[34px] px-2.5 inline-flex items-center gap-1 text-xs font-medium text-emerald-900 bg-emerald-900/10 rounded-lg"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              বিক্রি
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="min-w-0">
          <label className="block text-[11px] text-slate-500 mb-0.5">MRP (ঐচ্ছিক)</label>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={formatInputNumber(mrp)}
            onChange={(e) => update({ mrp: parseOptionalNumber(e.target.value) })}
            placeholder="—"
            className="w-full h-10 px-2.5 text-sm tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
          />
        </div>
        <div className="min-w-0">
          <label className="block text-[11px] text-slate-500 mb-0.5">
            ডিসকাউন্ট (%)
            {discountAmount !== null ? ` · ছাড় ${formatBDT(discountAmount, currencySymbol)}` : ''}
          </label>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            max="100"
            step="any"
            value={formatInputNumber(discountPercent)}
            onChange={(e) => update({ discountPercent: parseOptionalNumber(e.target.value) })}
            placeholder="—"
            className="w-full h-10 px-2.5 text-sm tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
          />
        </div>
      </div>

      <div className="flex items-end gap-2">
        <div className="flex-1 min-w-0">
          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
            চূড়ান্ত বিক্রয় মূল্য ({currencySymbol}){' '}
            <span className="text-slate-400 font-normal">
              {isManualFinal ? '· সরাসরি' : mrp !== null ? '· অটোমেটিক' : ''}
            </span>
          </label>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={formatInputNumber(finalPrice)}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw.trim() === '') {
                update({ isManualFinal: false, manualFinalPrice: null });
              } else {
                update({ isManualFinal: true, manualFinalPrice: parseOptionalNumber(raw) });
              }
            }}
            placeholder="সরাসরি দাম লিখুন"
            className={`w-full h-10 px-3 text-sm font-semibold tabular-nums rounded-lg border focus:outline-none focus:border-emerald-800 ${
              isManualFinal
                ? 'bg-amber-50/70 border-amber-300 text-slate-900'
                : 'bg-emerald-50/50 border-emerald-900/20 text-emerald-950'
            }`}
          />
        </div>
        {isManualFinal && mrp !== null && (
          <button
            type="button"
            onClick={() => update({ isManualFinal: false, manualFinalPrice: null })}
            className="h-10 px-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg shrink-0 inline-flex items-center gap-1"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            অটো
          </button>
        )}
      </div>
    </div>
  );
};

interface ResponsivePriceSectionProps {
  title: string;
  subtitle?: string;
  rows: PriceItemProps[];
  currencySymbol: string;
}

const ResponsivePriceSection: React.FC<ResponsivePriceSectionProps> = ({
  title,
  subtitle,
  rows,
  currencySymbol,
}) => (
  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden w-full min-w-0">
    <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
      <div className="font-semibold text-sm text-slate-900 break-words">{title}</div>
      {subtitle && <div className="text-xs text-slate-500 whitespace-nowrap shrink-0">{subtitle}</div>}
    </div>

    {/* Desktop Table */}
    <div className="hidden md:block overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 bg-white">
            <th className="py-2.5 pl-3 pr-2 whitespace-nowrap">শ্রেণি</th>
            <th className="py-2.5 px-1 text-right whitespace-nowrap">MRP ({currencySymbol})</th>
            <th className="py-2.5 px-1 text-right whitespace-nowrap">ছাড় (%)</th>
            <th className="py-2.5 px-1.5 text-right whitespace-nowrap">ছাড়ের টাকা</th>
            <th className="py-2.5 pl-1 pr-3 text-right whitespace-nowrap">চূড়ান্ত মূল্য ({currencySymbol})</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <PriceTableRow key={`${r.categoryId}_${r.publisherId}_${r.classNameValue}_${r.bookType}`} {...r} />
          ))}
        </tbody>
      </table>
    </div>

    {/* Mobile Cards (Zero horizontal scrolling!) */}
    <div className="md:hidden">
      {rows.map((r) => (
        <PriceMobileCard key={`m_${r.categoryId}_${r.publisherId}_${r.classNameValue}_${r.bookType}`} {...r} />
      ))}
    </div>
  </div>
);

export const BookPricesView: React.FC<BookPricesViewProps> = ({
  categories,
  publishers,
  priceEntries,
  customPriceItems,
  currencySymbol,
  onSavePrice,
  onSaveCustomPriceItem,
  onDeleteCustomPriceItem,
  onSaveCategories,
  onSavePublishers,
  onQuickSellItems,
}) => {
  const [grammarPublisherId, setGrammarPublisherId] = useState<string>(
    publishers.find((p) => p.forGrammar)?.id || publishers[0]?.id || 'lecture'
  );
  const [showManageStructure, setShowManageStructure] = useState(false);

  // Cover paper form states
  const [newCoverName, setNewCoverName] = useState('');
  const [newCoverUnit, setNewCoverUnit] = useState('১টি');
  const [newCoverFinal, setNewCoverFinal] = useState('');

  // Structure editor states
  const [newClassByCat, setNewClassByCat] = useState<Record<string, string>>({});
  const [newCatName, setNewCatName] = useState('');
  const [newPubName, setNewPubName] = useState('');
  const [newPubForGuide, setNewPubForGuide] = useState(true);
  const [newPubForGrammar, setNewPubForGrammar] = useState(true);
  const [newPubForSchool, setNewPubForSchool] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({ open: false, title: '', message: '', onConfirm: () => {} });

  const priceMap = useMemo(() => {
    const map = new Map<string, PriceEntry>();
    for (const p of priceEntries) map.set(p.id, p);
    return map;
  }, [priceEntries]);

  const guideCategory = categories.find((c) => c.kind === 'guide');
  const schoolCategory = categories.find((c) => c.kind === 'school');
  const grammarCategory = categories.find((c) => c.kind === 'grammar_byakaran');
  const coverCategory = categories.find((c) => c.kind === 'cover');
  const customCategories = categories.filter((c) => c.kind === 'custom');

  const guidePublishers = publishers.filter((p) => p.forGuide);
  const grammarPublishers = publishers.filter((p) => p.forGrammar);
  const schoolPublishers = publishers.filter((p) => p.forSchool);
  const activeGrammarPub =
    grammarPublishers.find((p) => p.id === grammarPublisherId) ||
    grammarPublishers[0] ||
    publishers[0];
  const primarySchoolPub =
    schoolPublishers[0] || publishers.find((p) => p.id === 'general') || publishers[0];

  const getPrice = (
    categoryId: string,
    publisherId: string,
    className: string,
    bookType: BookType
  ) => priceMap.get(buildPriceKey(categoryId, publisherId, className, bookType));

  const handleAddCoverItem = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCoverName.trim();
    if (!name) return;
    const price = parseOptionalNumber(newCoverFinal);
    const item: CustomPriceItem = {
      id: generateId('cover'),
      categoryId: coverCategory?.id || 'cover',
      name,
      unitLabel: newCoverUnit.trim() || '১টি',
      mrp: null,
      discountPercent: null,
      manualFinalPrice: price,
      isManualFinal: price !== null,
      available: true,
      updatedAt: new Date().toISOString(),
    };
    onSaveCustomPriceItem(item);
    setNewCoverName('');
    setNewCoverFinal('');
  };

  const handleAddClass = (catId: string) => {
    const raw = (newClassByCat[catId] || '').trim();
    if (!raw) return;
    onSaveCategories(
      categories.map((cat) =>
        cat.id === catId && !cat.classes.includes(raw)
          ? { ...cat, classes: [...cat.classes, raw] }
          : cat
      )
    );
    setNewClassByCat((prev) => ({ ...prev, [catId]: '' }));
  };

  const handleRemoveClass = (catId: string, className: string) => {
    setConfirmState({
      open: true,
      title: `"${formatClassLabel(className)}" বাদ দেবেন?`,
      message: 'এটি ক্যাটাগরি তালিকা থেকে সরানো হবে। আগের বিক্রয়ের হিসাব নিরাপদ থাকবে।',
      onConfirm: () => {
        onSaveCategories(
          categories.map((cat) =>
            cat.id === catId
              ? { ...cat, classes: cat.classes.filter((c) => c !== className) }
              : cat
          )
        );
        setConfirmState((s) => ({ ...s, open: false }));
      },
    });
  };

  const handleAddCategory = () => {
    const name = newCatName.trim();
    if (!name) return;
    onSaveCategories([
      ...categories,
      {
        id: generateId('cat'),
        name,
        nameBn: name,
        kind: 'custom',
        classes: ['শ্রেণি ১', 'শ্রেণি ২', 'শ্রেণি ৩', 'শ্রেণি ৪', 'শ্রেণি ৫'],
        order: categories.length + 1,
      },
    ]);
    setNewCatName('');
  };

  const handleAddPublisher = () => {
    const name = newPubName.trim();
    if (!name) return;
    onSavePublishers([
      ...publishers,
      {
        id: generateId('pub'),
        name,
        nameBn: name,
        forGuide: newPubForGuide,
        forGrammar: newPubForGrammar,
        forSchool: newPubForSchool,
        forCover: false,
        order: publishers.length + 1,
      },
    ]);
    setNewPubName('');
  };

  const handleDeletePublisher = (pub: Publisher) => {
    if (publishers.length <= 1) return;
    setConfirmState({
      open: true,
      title: `"${pub.name}" বাদ দেবেন?`,
      message: 'আগের বিক্রয়ের তথ্য অক্ষত থাকবে।',
      onConfirm: () => {
        onSavePublishers(publishers.filter((p) => p.id !== pub.id));
        setConfirmState((s) => ({ ...s, open: false }));
      },
    });
  };

  return (
    <div className="space-y-6 w-full min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            বইয়ের মূল্য নির্ধারণ
          </h1>
          <p className="text-sm text-slate-600 mt-0.5 leading-relaxed">
            MRP ও ডিসকাউন্ট দিলে অটো হিসাব হবে, অথবা সরাসরি চূড়ান্ত মূল্য লিখলেই সংরক্ষণ হবে।
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowManageStructure((v) => !v)}
          className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shrink-0 self-start sm:self-auto"
        >
          <Settings2 className="h-4 w-4 text-slate-500" />
          <span>ক্যাটাগরি ও প্রকাশক সম্পাদনা</span>
          {showManageStructure ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>
      </div>

      {/* Helpful 2-method hint */}
      <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-xl px-4 py-3 leading-relaxed">
        <strong>পদ্ধতি ১ (অটোমেটিক):</strong> MRP ও ছাড় (%) দিলে চূড়ান্ত মূল্য হিসাব হবে।{' '}
        <strong className="ml-1">পদ্ধতি ২ (সরাসরি):</strong> MRP বা ছাড় ছাড়াই সরাসরি চূড়ান্ত মূল্য লিখতে পারবেন। ফাঁকা ঘরে শূন্য দেখানো হবে না।
      </div>

      {/* Customizable Structure Editor */}
      {showManageStructure && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 mb-3">প্রকাশক / কোম্পানি</h2>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {publishers.map((pub) => (
                  <div
                    key={pub.id}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{pub.name}</div>
                      <div className="text-xs text-slate-500">
                        {[
                          pub.forGuide && 'গাইড',
                          pub.forGrammar && 'গ্রামার ও ব্যাকরণ',
                          pub.forSchool && 'স্কুল',
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'সাধারণ'}
                      </div>
                    </div>
                    {publishers.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeletePublisher(pub)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50"
                        aria-label={`${pub.name} মুছুন`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-3 space-y-2">
                <input
                  type="text"
                  value={newPubName}
                  onChange={(e) => setNewPubName(e.target.value)}
                  placeholder="নতুন প্রকাশকের নাম (যেমন: অনুপম)"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newPubForGuide}
                        onChange={(e) => setNewPubForGuide(e.target.checked)}
                        className="accent-emerald-900"
                      />
                      গাইড
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newPubForGrammar}
                        onChange={(e) => setNewPubForGrammar(e.target.checked)}
                        className="accent-emerald-900"
                      />
                      গ্রামার ও ব্যাকরণ
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newPubForSchool}
                        onChange={(e) => setNewPubForSchool(e.target.checked)}
                        className="accent-emerald-900"
                      />
                      স্কুল
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddPublisher}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium bg-emerald-900 text-white rounded-lg"
                  >
                    <Plus className="h-3.5 w-3.5" /> যোগ করুন
                  </button>
                </div>
              </div>
            </div>

            <div>
              <h2 className="text-sm font-semibold text-slate-900 mb-3">ক্যাটাগরি ও শ্রেণি</h2>
              <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                {categories.map((cat) => (
                  <div key={cat.id} className="border border-slate-200 rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-medium text-slate-900">{cat.nameBn}</div>
                      {cat.kind === 'custom' && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              open: true,
                              title: `"${cat.nameBn}" মুছে ফেলবেন?`,
                              message: 'আগের বিক্রয়ের তথ্য অক্ষত থাকবে।',
                              onConfirm: () => {
                                onSaveCategories(categories.filter((c) => c.id !== cat.id));
                                setConfirmState((s) => ({ ...s, open: false }));
                              },
                            })
                          }
                          className="text-xs text-red-700 hover:underline"
                        >
                          বাদ দিন
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {cat.classes.map((cls) => (
                        <span
                          key={cls}
                          className="inline-flex items-center gap-1 text-xs text-slate-700 bg-slate-100 px-2 py-1 rounded"
                        >
                          {formatClassLabel(cls)}
                          <button
                            type="button"
                            onClick={() => handleRemoveClass(cat.id, cls)}
                            className="text-slate-400 hover:text-red-700 ml-0.5"
                            aria-label={`${cls} বাদ দিন`}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newClassByCat[cat.id] || ''}
                        onChange={(e) =>
                          setNewClassByCat((prev) => ({ ...prev, [cat.id]: e.target.value }))
                        }
                        onKeyDown={(e) => e.key === 'Enter' && handleAddClass(cat.id)}
                        placeholder="নতুন শ্রেণি যোগ করুন (যেমন: শ্রেণি ১০)"
                        className="flex-1 min-w-0 h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-md"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddClass(cat.id)}
                        className="h-9 px-3 text-xs font-medium bg-slate-800 text-white rounded-md shrink-0"
                      >
                        যোগ
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 pt-3 border-t border-slate-100 flex gap-2">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="নতুন ক্যাটাগরির নাম"
                  className="flex-1 min-w-0 h-10 px-3 text-xs bg-white border border-slate-200 rounded-md"
                />
                <button
                  type="button"
                  onClick={handleAddCategory}
                  className="h-10 px-3.5 text-xs font-medium bg-emerald-900 text-white rounded-md shrink-0"
                >
                  ক্যাটাগরি যোগ
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 1. GUIDE BOOKS (Side-by-side on Desktop, Stacked Responsive Cards on Mobile) */}
      {guideCategory && (
        <section className="space-y-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">গাইড বই সেটের মূল্য</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              লেকচার ও পাঞ্জেরী প্রকাশনীর গাইড সেট আলাদাভাবে রাখা হয়েছে।
            </p>
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {(guidePublishers.length > 0 ? guidePublishers : publishers.slice(0, 2)).map((pub) => (
              <ResponsivePriceSection
                key={pub.id}
                title={pub.nameBn || pub.name}
                subtitle="গাইড সেট"
                currencySymbol={currencySymbol}
                rows={guideCategory.classes.map((cls) => ({
                  label: formatClassLabel(cls),
                  entry: getPrice(guideCategory.id, pub.id, cls, BookType.Guide),
                  categoryId: guideCategory.id,
                  publisherId: pub.id,
                  classNameValue: cls,
                  bookType: BookType.Guide,
                  currencySymbol,
                  onSave: onSavePrice,
                  onQuickSell: (unitPrice) =>
                    onQuickSellItems([
                      {
                        categoryId: guideCategory.id,
                        className: cls,
                        publisherId: pub.id,
                        bookType: BookType.Guide,
                        bookName: `${formatClassLabel(cls)} গাইড সেট (${pub.nameBn || pub.name})`,
                        unitPrice,
                      },
                    ]),
                }))}
              />
            ))}
          </div>
        </section>
      )}

      {/* 2. COMBINED GRAMMAR & BYAKARAN SET (ONE SET PER CLASS 6–9!) */}
      {grammarCategory && activeGrammarPub && (
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                গ্রামার ও ব্যাকরণ সেট (একত্রে সম্পূর্ণ সেট)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                গ্রামার ও ব্যাকরণ আলাদা নয়—প্রতিটি শ্রেণির জন্য একটি সম্পূর্ণ সেটের একটি MRP, একটি ছাড় ও একটি চূড়ান্ত মূল্য।
              </p>
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80 self-start">
              {(grammarPublishers.length > 0 ? grammarPublishers : publishers).map((pub) => (
                <button
                  key={pub.id}
                  type="button"
                  onClick={() => setGrammarPublisherId(pub.id)}
                  className={`min-h-[36px] px-3.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    activeGrammarPub.id === pub.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {pub.nameBn || pub.name}
                </button>
              ))}
            </div>
          </div>

          <ResponsivePriceSection
            title={`গ্রামার ও ব্যাকরণ সেট — ${activeGrammarPub.nameBn || activeGrammarPub.name}`}
            subtitle="শ্রেণি ৬–৯"
            currencySymbol={currencySymbol}
            rows={grammarCategory.classes.map((cls) => ({
              label: formatClassLabel(cls),
              entry: getPrice(
                grammarCategory.id,
                activeGrammarPub.id,
                cls,
                BookType.GrammarByakaranSet
              ),
              categoryId: grammarCategory.id,
              publisherId: activeGrammarPub.id,
              classNameValue: cls,
              bookType: BookType.GrammarByakaranSet,
              currencySymbol,
              onSave: onSavePrice,
              onQuickSell: (unitPrice) =>
                onQuickSellItems([
                  {
                    categoryId: grammarCategory.id,
                    className: cls,
                    publisherId: activeGrammarPub.id,
                    bookType: BookType.GrammarByakaranSet,
                    bookName: `${formatClassLabel(cls)} গ্রামার ও ব্যাকরণ সেট (${
                      activeGrammarPub.nameBn || activeGrammarPub.name
                    })`,
                    unitPrice,
                  },
                ]),
            }))}
          />

          {/* 3. COMPLETE SET TOTAL: Guide Set + Grammar & Byakaran Set */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
              <h3 className="text-sm font-semibold text-slate-900">
                মোট সম্পূর্ণ সেটের মূল্য ({activeGrammarPub.nameBn || activeGrammarPub.name})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                মোট সম্পূর্ণ সেট = গাইড সেট + গ্রামার ও ব্যাকরণ সেট
              </p>
            </div>

            {/* Desktop Summary Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 pl-4 pr-2">শ্রেণি</th>
                    <th className="py-2.5 px-2 text-right">গাইড সেট</th>
                    <th className="py-2.5 px-2 text-right">গ্রামার ও ব্যাকরণ সেট</th>
                    <th className="py-2.5 px-3 text-right">মোট সম্পূর্ণ সেট</th>
                    <th className="py-2.5 pr-4 pl-2 text-right">বিক্রয়</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {grammarCategory.classes.map((cls) => {
                    const guideFinal = guideCategory
                      ? resolveFinalPrice(
                          getPrice(guideCategory.id, activeGrammarPub.id, cls, BookType.Guide)
                        )
                      : null;
                    const gramSetFinal = resolveFinalPrice(
                      getPrice(
                        grammarCategory.id,
                        activeGrammarPub.id,
                        cls,
                        BookType.GrammarByakaranSet
                      )
                    );
                    const { total } = calcCompleteSetTotal(guideFinal, gramSetFinal);

                    const sellCompleteSet = () => {
                      const items: QuickSellItem[] = [];
                      if (guideFinal !== null && guideCategory) {
                        items.push({
                          categoryId: guideCategory.id,
                          className: cls,
                          publisherId: activeGrammarPub.id,
                          bookType: BookType.Guide,
                          bookName: `${formatClassLabel(cls)} গাইড সেট (${
                            activeGrammarPub.nameBn || activeGrammarPub.name
                          })`,
                          unitPrice: guideFinal,
                        });
                      }
                      if (gramSetFinal !== null) {
                        items.push({
                          categoryId: grammarCategory.id,
                          className: cls,
                          publisherId: activeGrammarPub.id,
                          bookType: BookType.GrammarByakaranSet,
                          bookName: `${formatClassLabel(cls)} গ্রামার ও ব্যাকরণ সেট (${
                            activeGrammarPub.nameBn || activeGrammarPub.name
                          })`,
                          unitPrice: gramSetFinal,
                        });
                      }
                      if (items.length > 0) onQuickSellItems(items);
                    };

                    return (
                      <tr key={`set_${cls}`}>
                        <td className="py-2.5 pl-4 pr-2 font-medium text-slate-900">
                          {formatClassLabel(cls)}
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-slate-700">
                          {guideFinal !== null ? formatBDT(guideFinal, currencySymbol) : ''}
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-slate-700">
                          {gramSetFinal !== null ? formatBDT(gramSetFinal, currencySymbol) : ''}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold tabular-nums text-emerald-950">
                          {total !== null ? formatBDT(total, currencySymbol) : ''}
                        </td>
                        <td className="py-2 pr-4 pl-2 text-right">
                          {total !== null && (
                            <button
                              type="button"
                              onClick={sellCompleteSet}
                              className="min-h-[34px] inline-flex items-center gap-1 px-3 text-xs font-medium text-emerald-900 bg-emerald-900/10 hover:bg-emerald-900/15 rounded-md whitespace-nowrap"
                            >
                              <ShoppingBag className="h-3.5 w-3.5" />
                              সম্পূর্ণ সেট বিক্রি
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Set Summary Cards */}
            <div className="sm:hidden divide-y divide-slate-100">
              {grammarCategory.classes.map((cls) => {
                const guideFinal = guideCategory
                  ? resolveFinalPrice(
                      getPrice(guideCategory.id, activeGrammarPub.id, cls, BookType.Guide)
                    )
                  : null;
                const gramSetFinal = resolveFinalPrice(
                  getPrice(
                    grammarCategory.id,
                    activeGrammarPub.id,
                    cls,
                    BookType.GrammarByakaranSet
                  )
                );
                const { total } = calcCompleteSetTotal(guideFinal, gramSetFinal);

                const sellCompleteSet = () => {
                  const items: QuickSellItem[] = [];
                  if (guideFinal !== null && guideCategory) {
                    items.push({
                      categoryId: guideCategory.id,
                      className: cls,
                      publisherId: activeGrammarPub.id,
                      bookType: BookType.Guide,
                      bookName: `${formatClassLabel(cls)} গাইড সেট (${
                        activeGrammarPub.nameBn || activeGrammarPub.name
                      })`,
                      unitPrice: guideFinal,
                    });
                  }
                  if (gramSetFinal !== null) {
                    items.push({
                      categoryId: grammarCategory.id,
                      className: cls,
                      publisherId: activeGrammarPub.id,
                      bookType: BookType.GrammarByakaranSet,
                      bookName: `${formatClassLabel(cls)} গ্রামার ও ব্যাকরণ সেট (${
                        activeGrammarPub.nameBn || activeGrammarPub.name
                      })`,
                      unitPrice: gramSetFinal,
                    });
                  }
                  if (items.length > 0) onQuickSellItems(items);
                };

                return (
                  <div key={`mset_${cls}`} className="p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {formatClassLabel(cls)}
                      </span>
                      <span className="text-sm font-bold tabular-nums text-emerald-950">
                        {total !== null ? formatBDT(total, currencySymbol) : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
                      <span>গাইড: {guideFinal !== null ? formatBDT(guideFinal, currencySymbol) : '—'}</span>
                      <span>
                        গ্রামার ও ব্যাকরণ:{' '}
                        {gramSetFinal !== null ? formatBDT(gramSetFinal, currencySymbol) : '—'}
                      </span>
                    </div>
                    {total !== null && (
                      <button
                        type="button"
                        onClick={sellCompleteSet}
                        className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 text-xs font-medium text-emerald-900 bg-emerald-900/10 rounded-lg"
                      >
                        <ShoppingBag className="h-3.5 w-3.5" />
                        সম্পূর্ণ সেট বিক্রি করুন
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 4. SCHOOL BOOKS */}
      {schoolCategory && primarySchoolPub && (
        <section className="space-y-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">স্কুলের বইয়ের মূল্য</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              নার্সারি, কেজি এবং শ্রেণি ১–৫ পর্যন্ত। MRP ছাড়া সরাসরি চূড়ান্ত মূল্যও দিতে পারবেন।
            </p>
          </div>
          <div className="max-w-3xl">
            <ResponsivePriceSection
              title="স্কুলের বই"
              subtitle="নার্সারি – শ্রেণি ৫"
              currencySymbol={currencySymbol}
              rows={schoolCategory.classes.map((cls) => ({
                label: formatClassLabel(cls),
                entry: getPrice(schoolCategory.id, primarySchoolPub.id, cls, BookType.School),
                categoryId: schoolCategory.id,
                publisherId: primarySchoolPub.id,
                classNameValue: cls,
                bookType: BookType.School,
                currencySymbol,
                onSave: onSavePrice,
                onQuickSell: (unitPrice) =>
                  onQuickSellItems([
                    {
                      categoryId: schoolCategory.id,
                      className: cls,
                      publisherId: primarySchoolPub.id,
                      bookType: BookType.School,
                      bookName: `${formatClassLabel(cls)} স্কুলের বই`,
                      unitPrice,
                    },
                  ]),
              }))}
            />
          </div>
        </section>
      )}

      {/* 5. COVER PAPER PRICING (Custom name, quantity/unit & price) */}
      <section className="space-y-3 max-w-3xl">
        <div>
          <h2 className="text-base font-semibold text-slate-900">কভার পেপারের মূল্য</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            কভার পেপারের নাম, পরিমাণ/প্যাক ও মূল্য ম্যানুয়ালি যোগ ও সম্পাদনা করুন।
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <form onSubmit={handleAddCoverItem} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={newCoverName}
              onChange={(e) => setNewCoverName(e.target.value)}
              placeholder="কভার পেপারের নাম (যেমন: মোটা প্লাস্টিক কভার)"
              className="sm:col-span-5 h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg min-w-0"
              required
            />
            <input
              type="text"
              value={newCoverUnit}
              onChange={(e) => setNewCoverUnit(e.target.value)}
              placeholder="পরিমাণ (যেমন: ১টি, ১০ পিস)"
              className="sm:col-span-3 h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg min-w-0"
            />
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={newCoverFinal}
              onChange={(e) => setNewCoverFinal(e.target.value)}
              placeholder={`মূল্য (${currencySymbol})`}
              className="sm:col-span-2 h-10 px-3 text-sm text-right tabular-nums bg-white border border-slate-200 rounded-lg min-w-0"
            />
            <button
              type="submit"
              className="sm:col-span-2 h-10 px-3 inline-flex items-center justify-center gap-1 text-sm font-medium bg-emerald-900 text-white rounded-lg hover:bg-emerald-950 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" /> যোগ
            </button>
          </form>

          {customPriceItems.length === 0 ? (
            <div className="text-xs text-slate-500 text-center py-4 border-t border-slate-100">
              এখনো কোনো কভার পেপার যোগ করা হয়নি।
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border-t border-slate-100">
              {customPriceItems.map((item) => {
                const finalPrice = resolveCustomItemFinalPrice(item);
                return (
                  <div
                    key={item.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center gap-2.5"
                  >
                    <div className="flex-1 min-w-0 flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={item.available}
                        onChange={(e) =>
                          onSaveCustomPriceItem({
                            ...item,
                            available: e.target.checked,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className="h-4 w-4 accent-emerald-900 rounded shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 break-words">
                          {item.name}
                        </div>
                        <div className="text-xs text-slate-500">একক: {item.unitLabel}</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 self-end sm:self-auto">
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={formatInputNumber(finalPrice)}
                        onChange={(e) => {
                          const v = parseOptionalNumber(e.target.value);
                          onSaveCustomPriceItem({
                            ...item,
                            manualFinalPrice: v,
                            isManualFinal: v !== null,
                            updatedAt: new Date().toISOString(),
                          });
                        }}
                        placeholder="মূল্য"
                        className="w-24 h-9 px-2 text-right text-sm font-semibold tabular-nums border border-slate-200 rounded-lg"
                      />
                      {finalPrice !== null && (
                        <button
                          type="button"
                          onClick={() =>
                            onQuickSellItems([
                              {
                                categoryId: coverCategory?.id || 'cover',
                                className: 'সাধারণ',
                                publisherId: primarySchoolPub?.id || 'general',
                                bookType: BookType.CoverPaper,
                                bookName: `${item.name} (${item.unitLabel})`,
                                unitPrice: finalPrice,
                              },
                            ])
                          }
                          className="h-9 px-2.5 text-xs font-medium text-emerald-900 bg-emerald-900/10 rounded-lg inline-flex items-center gap-1"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" />
                          বিক্রি
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteCustomPriceItem(item.id)}
                        className="h-9 w-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50"
                        aria-label={`${item.name} মুছুন`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 6. CUSTOM CATEGORIES */}
      {customCategories.map((cat) => {
        const pub = publishers[0];
        if (!pub) return null;
        return (
          <section key={cat.id} className="space-y-3 max-w-3xl">
            <h2 className="text-base font-semibold text-slate-900">{cat.nameBn}</h2>
            <ResponsivePriceSection
              title={cat.nameBn}
              currencySymbol={currencySymbol}
              rows={cat.classes.map((cls) => ({
                label: formatClassLabel(cls),
                entry: getPrice(cat.id, pub.id, cls, BookType.Custom),
                categoryId: cat.id,
                publisherId: pub.id,
                classNameValue: cls,
                bookType: BookType.Custom,
                currencySymbol,
                onSave: onSavePrice,
                onQuickSell: (unitPrice) =>
                  onQuickSellItems([
                    {
                      categoryId: cat.id,
                      className: cls,
                      publisherId: pub.id,
                      bookType: BookType.Custom,
                      bookName: `${formatClassLabel(cls)} ${cat.nameBn}`,
                      unitPrice,
                    },
                  ]),
              }))}
            />
          </section>
        );
      })}

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        destructive
        confirmLabel="বাদ দিন"
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((s) => ({ ...s, open: false }))}
      />
    </div>
  );
};
