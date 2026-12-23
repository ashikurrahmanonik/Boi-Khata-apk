import React, { useEffect, useMemo, useState } from 'react';
import { Layers, Minus, Plus, Save, Trash2, X } from 'lucide-react';
import {
  AccountId,
  BookCategory,
  BookType,
  CustomPriceItem,
  PriceEntry,
  Publisher,
  SaleItem,
  SaleRecord,
} from '../types';
import { ACCOUNT_LABELS, BOOK_TYPE_LABELS } from '../lib/defaults';
import {
  buildPriceKey,
  formatBDT,
  formatClassLabel,
  formatQtyBn,
  fromBnDigits,
  generateId,
  getTodayISO,
  parseOptionalNumber,
  resolveCustomItemFinalPrice,
  resolveFinalPrice,
  roundMoney,
  toBnDigits,
} from '../lib/pricing';
import { QuickSellItem } from './BookPricesView';

interface DraftLine {
  id: string;
  categoryId: string;
  className: string;
  publisherId: string;
  bookType: BookType;
  bookName: string;
  quantity: number;
  quantityRaw: string;
  unitPriceRaw: string;
}

interface SalesEntryViewProps {
  activeAccount: AccountId;
  categories: BookCategory[];
  publishers: Publisher[];
  priceEntries: PriceEntry[];
  customPriceItems: CustomPriceItem[];
  currencySymbol: string;
  editingSale: SaleRecord | null;
  prefillItems: QuickSellItem[] | null;
  onSaveSale: (sale: SaleRecord, isEdit: boolean) => void;
  onCancelEdit: () => void;
}

export const SalesEntryView: React.FC<SalesEntryViewProps> = ({
  activeAccount,
  categories,
  publishers,
  priceEntries,
  customPriceItems,
  currencySymbol,
  editingSale,
  prefillItems,
  onSaveSale,
  onCancelEdit,
}) => {
  const priceMap = useMemo(() => {
    const m = new Map<string, PriceEntry>();
    for (const p of priceEntries) m.set(p.id, p);
    return m;
  }, [priceEntries]);

  const defaultCat = categories.find((c) => c.kind === 'guide') || categories[0];
  const defaultPub = publishers.find((p) => p.forGuide) || publishers[0];

  const lookupPrice = (
    categoryId: string,
    publisherId: string,
    className: string,
    bookType: BookType
  ): number | null => {
    const entry = priceMap.get(buildPriceKey(categoryId, publisherId, className, bookType));
    return resolveFinalPrice(entry);
  };

  const defaultBookTypeForCategory = (cat: BookCategory | undefined): BookType => {
    if (!cat) return BookType.Guide;
    if (cat.kind === 'school') return BookType.School;
    if (cat.kind === 'grammar_byakaran') return BookType.GrammarByakaranSet;
    if (cat.kind === 'cover') return BookType.CoverPaper;
    if (cat.kind === 'custom') return BookType.Custom;
    return BookType.Guide;
  };

  const makeBlankLine = (): DraftLine => {
    const catId = defaultCat?.id || 'guide';
    const cls = defaultCat?.classes[0] || 'শ্রেণি ১';
    const pubId = defaultPub?.id || 'lecture';
    const bType = defaultBookTypeForCategory(defaultCat);
    const autoPrice = lookupPrice(catId, pubId, cls, bType);
    return {
      id: generateId('line'),
      categoryId: catId,
      className: cls,
      publisherId: pubId,
      bookType: bType,
      bookName: '',
      quantity: 1,
      quantityRaw: '1',
      unitPriceRaw: autoPrice !== null ? String(autoPrice) : '',
    };
  };

  const [date, setDate] = useState(getTodayISO());
  const [accountId, setAccountId] = useState<AccountId>(activeAccount);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<DraftLine[]>(() => [makeBlankLine()]);
  const [formError, setFormError] = useState<string | null>(null);

  // Quick Complete Set helper
  const [showSetHelper, setShowSetHelper] = useState(false);
  const [setClass, setSetClass] = useState('শ্রেণি ৬');
  const [setPublisherId, setSetPublisherId] = useState(defaultPub?.id || 'lecture');

  useEffect(() => {
    if (editingSale) {
      setDate(editingSale.date);
      setAccountId(editingSale.accountId);
      setNote(editingSale.note || '');
      setLines(
        editingSale.items.map((it) => ({
          id: it.id || generateId('line'),
          categoryId: it.categoryId,
          className: it.className,
          publisherId: it.publisherId,
          bookType: it.bookType,
          bookName: it.bookName,
          quantity: it.quantity,
          quantityRaw: String(it.quantity),
          unitPriceRaw: String(it.unitPrice),
        }))
      );
      setFormError(null);
    } else if (prefillItems && prefillItems.length > 0) {
      setDate(getTodayISO());
      setAccountId(activeAccount);
      setNote('');
      setLines(
        prefillItems.map((it) => ({
          id: generateId('line'),
          categoryId: it.categoryId,
          className: it.className,
          publisherId: it.publisherId,
          bookType: it.bookType,
          bookName: it.bookName,
          quantity: 1,
          quantityRaw: '1',
          unitPriceRaw: String(it.unitPrice),
        }))
      );
      setFormError(null);
    } else {
      setAccountId(activeAccount);
    }
  }, [editingSale, prefillItems, activeAccount]);

  const updateLine = (lineId: string, patch: Partial<DraftLine>, autoLookup = false) => {
    setLines((prev) =>
      prev.map((line) => {
        if (line.id !== lineId) return line;
        const next = { ...line, ...patch };
        if (autoLookup && next.bookType !== BookType.CoverPaper) {
          const found = lookupPrice(next.categoryId, next.publisherId, next.className, next.bookType);
          if (found !== null) {
            next.unitPriceRaw = String(found);
          }
        }
        return next;
      })
    );
    if (formError) setFormError(null);
  };

  const handleCategoryChange = (lineId: string, nextCatId: string) => {
    const cat = categories.find((c) => c.id === nextCatId);
    const nextClass = cat?.classes[0] || 'সাধারণ';
    const nextBookType = defaultBookTypeForCategory(cat);
    const nextPubId =
      cat?.kind === 'school' || cat?.kind === 'cover'
        ? publishers.find((p) => p.forSchool || p.forCover)?.id || publishers[0]?.id || 'general'
        : publishers.find((p) => p.forGuide)?.id || publishers[0]?.id || 'lecture';

    updateLine(
      lineId,
      {
        categoryId: nextCatId,
        className: nextClass,
        bookType: nextBookType,
        publisherId: nextPubId,
      },
      true
    );
  };

  const addLine = () => setLines((prev) => [...prev, makeBlankLine()]);

  const addCoverItemQuick = (item: CustomPriceItem) => {
    const coverCat = categories.find((c) => c.kind === 'cover');
    const pub = publishers.find((p) => p.forSchool || p.forCover) || publishers[0];
    const p = resolveCustomItemFinalPrice(item);
    const newLine: DraftLine = {
      id: generateId('line'),
      categoryId: coverCat?.id || 'cover',
      className: 'সাধারণ',
      publisherId: pub?.id || 'general',
      bookType: BookType.CoverPaper,
      bookName: `${item.name} (${item.unitLabel})`,
      quantity: 1,
      quantityRaw: '1',
      unitPriceRaw: p !== null ? String(p) : '',
    };
    setLines((prev) => {
      const onlyBlank =
        prev.length === 1 && prev[0].unitPriceRaw.trim() === '' && prev[0].bookName.trim() === '';
      return onlyBlank ? [newLine] : [...prev, newLine];
    });
  };

  const removeLine = (lineId: string) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.id !== lineId) : prev));
  };

  const addCompleteSet = () => {
    const guideCat = categories.find((c) => c.kind === 'guide');
    const gramCat = categories.find((c) => c.kind === 'grammar_byakaran');
    const pub = publishers.find((p) => p.id === setPublisherId) || publishers[0];
    if (!pub) return;

    const newLines: DraftLine[] = [];
    if (guideCat && guideCat.classes.includes(setClass)) {
      const gp = lookupPrice(guideCat.id, pub.id, setClass, BookType.Guide);
      newLines.push({
        id: generateId('line'),
        categoryId: guideCat.id,
        className: setClass,
        publisherId: pub.id,
        bookType: BookType.Guide,
        bookName: `${formatClassLabel(setClass)} গাইড সেট (${pub.nameBn || pub.name})`,
        quantity: 1,
        quantityRaw: '1',
        unitPriceRaw: gp !== null ? String(gp) : '',
      });
    }
    if (gramCat && gramCat.classes.includes(setClass)) {
      const sp = lookupPrice(gramCat.id, pub.id, setClass, BookType.GrammarByakaranSet);
      newLines.push({
        id: generateId('line'),
        categoryId: gramCat.id,
        className: setClass,
        publisherId: pub.id,
        bookType: BookType.GrammarByakaranSet,
        bookName: `${formatClassLabel(setClass)} গ্রামার ও ব্যাকরণ সেট (${pub.nameBn || pub.name})`,
        quantity: 1,
        quantityRaw: '1',
        unitPriceRaw: sp !== null ? String(sp) : '',
      });
    }

    if (newLines.length === 0) {
      setFormError('এই শ্রেণির জন্য কোনো সেট পাওয়া যায়নি। নিচে ম্যানুয়ালি যোগ করুন।');
      return;
    }

    setLines((prev) => {
      const onlyBlank =
        prev.length === 1 && prev[0].unitPriceRaw.trim() === '' && prev[0].bookName.trim() === '';
      return onlyBlank ? newLines : [...prev, ...newLines];
    });
    setShowSetHelper(false);
    setFormError(null);
  };

  const totals = useMemo(() => {
    let totalQuantity = 0;
    let totalAmount = 0;
    for (const l of lines) {
      const qty = Math.max(0, parseOptionalNumber(l.quantityRaw) ?? 0);
      const price = Math.max(0, parseOptionalNumber(l.unitPriceRaw) ?? 0);
      totalQuantity += qty;
      totalAmount += roundMoney(qty * price);
    }
    return { totalQuantity, totalAmount: roundMoney(totalAmount) };
  }, [lines]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      setFormError('অনুগ্রহ করে বিক্রয়ের তারিখ নির্বাচন করুন।');
      return;
    }

    const builtItems: SaleItem[] = [];
    for (const line of lines) {
      const parsedQty = parseOptionalNumber(line.quantityRaw);
      const qty = parsedQty !== null ? Math.floor(parsedQty) : NaN;
      const unitPrice = parseOptionalNumber(line.unitPriceRaw);
      if (!Number.isFinite(qty) || qty <= 0) {
        setFormError('প্রতিটি বইয়ের পরিমাণ কমপক্ষে ১ হতে হবে।');
        return;
      }
      if (unitPrice === null || !Number.isFinite(unitPrice) || unitPrice < 0) {
        setFormError('প্রতিটি বইয়ের সঠিক বিক্রয় মূল্য লিখুন।');
        return;
      }

      const cat = categories.find((c) => c.id === line.categoryId);
      const pub = publishers.find((p) => p.id === line.publisherId);
      const fallbackName = `${formatClassLabel(line.className)} ${
        BOOK_TYPE_LABELS[line.bookType]?.labelBn || cat?.nameBn || 'বই'
      }`;

      builtItems.push({
        id: line.id || generateId('item'),
        categoryId: line.categoryId,
        categoryName: cat?.nameBn || line.categoryId,
        className: line.className,
        publisherId: line.publisherId,
        publisherName: pub?.nameBn || pub?.name || line.publisherId,
        bookType: line.bookType,
        bookName: line.bookName.trim() || fallbackName,
        quantity: qty,
        unitPrice: roundMoney(unitPrice),
        totalPrice: roundMoney(qty * unitPrice),
      });
    }

    const totalQuantity = builtItems.reduce((sum, i) => sum + i.quantity, 0);
    const totalAmount = roundMoney(builtItems.reduce((sum, i) => sum + i.totalPrice, 0));
    const now = new Date().toISOString();

    const record: SaleRecord = {
      id: editingSale?.id || generateId('sale'),
      date,
      accountId,
      items: builtItems,
      totalQuantity,
      totalAmount,
      note: note.trim(),
      createdAt: editingSale?.createdAt || now,
      updatedAt: now,
    };

    onSaveSale(record, Boolean(editingSale));

    if (!editingSale) {
      setNote('');
      setLines([makeBlankLine()]);
    }
  };

  const grammarClasses =
    categories.find((c) => c.kind === 'grammar_byakaran')?.classes || [
      'শ্রেণি ৬',
      'শ্রেণি ৭',
      'শ্রেণি ৮',
      'শ্রেণি ৯',
    ];

  return (
    <form onSubmit={handleSubmit} className="space-y-5 max-w-4xl w-full min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {editingSale ? 'বিক্রয় সম্পাদনা করুন' : 'নতুন বিক্রয় যোগ করুন'}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            স্কুলের বই, গাইড সেট, গ্রামার ও ব্যাকরণ সেট এবং কভার পেপার—সব একসঙ্গে বিক্রি করা যাবে।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {editingSale && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
            >
              <X className="h-4 w-4" />
              বাতিল
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowSetHelper((v) => !v)}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 text-sm font-medium text-emerald-900 bg-white border border-emerald-900/25 rounded-lg hover:bg-emerald-900/5 whitespace-nowrap"
          >
            <Layers className="h-4 w-4" />
            সম্পূর্ণ সেট যোগ করুন
          </button>
        </div>
      </div>

      {/* Complete Set Helper */}
      {showSetHelper && (
        <div className="bg-emerald-50/70 border border-emerald-900/20 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">শ্রেণি</label>
            <select
              value={setClass}
              onChange={(e) => setSetClass(e.target.value)}
              className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-lg"
            >
              {grammarClasses.map((cls) => (
                <option key={cls} value={cls}>
                  {formatClassLabel(cls)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">প্রকাশক</label>
            <select
              value={setPublisherId}
              onChange={(e) => setSetPublisherId(e.target.value)}
              className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-lg"
            >
              {publishers
                .filter((p) => p.forGuide || p.forGrammar)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nameBn || p.name}
                  </option>
                ))}
            </select>
          </div>
          <button
            type="button"
            onClick={addCompleteSet}
            className="min-h-[44px] px-4 text-sm font-medium bg-emerald-900 text-white rounded-lg hover:bg-emerald-950"
          >
            গাইড + গ্রামার ও ব্যাকরণ যোগ
          </button>
        </div>
      )}

      {/* Quick Cover Paper Pills when available */}
      {customPriceItems.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
          <div className="text-xs font-medium text-slate-600">দ্রুত কভার পেপার যোগ করুন:</div>
          <div className="flex flex-wrap gap-2">
            {customPriceItems
              .filter((cp) => cp.available)
              .map((cp) => (
                <button
                  key={cp.id}
                  type="button"
                  onClick={() => addCoverItemQuick(cp)}
                  className="min-h-[36px] px-3 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100"
                >
                  + {cp.name} ({cp.unitLabel})
                </button>
              ))}
          </div>
        </div>
      )}

      {/* Date & Account */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="min-w-0">
          <label htmlFor="sale-date" className="block text-xs font-medium text-slate-700 mb-1.5">
            বিক্রয়ের তারিখ
          </label>
          <input
            id="sale-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
            className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-lg"
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="sale-account" className="block text-xs font-medium text-slate-700 mb-1.5">
            হিসাব
          </label>
          <select
            id="sale-account"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value as AccountId)}
            className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-lg"
          >
            <option value={AccountId.Personal}>{ACCOUNT_LABELS[AccountId.Personal].labelBn}</option>
            <option value={AccountId.Owner}>{ACCOUNT_LABELS[AccountId.Owner].labelBn}</option>
          </select>
        </div>
      </div>

      {/* Line Items */}
      <div className="space-y-3">
        {lines.map((line, index) => {
          const cat = categories.find((c) => c.id === line.categoryId);
          const classOptions = cat?.classes || ['সাধারণ'];
          const lineTotal = roundMoney(
            Math.max(0, parseOptionalNumber(line.quantityRaw) ?? 0) *
              Math.max(0, parseOptionalNumber(line.unitPriceRaw) ?? 0)
          );

          return (
            <div
              key={line.id}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <span className="text-xs font-semibold text-slate-700">
                  আইটেম {toBnDigits(index + 1)}
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold tabular-nums text-emerald-950">
                    {formatBDT(lineTotal, currencySymbol)}
                  </span>
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeLine(line.id)}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50"
                      aria-label="আইটেম মুছুন"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-600 mb-1">ক্যাটাগরি</label>
                  <select
                    value={line.categoryId}
                    onChange={(e) => handleCategoryChange(line.id, e.target.value)}
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nameBn}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-600 mb-1">শ্রেণি</label>
                  <select
                    value={line.className}
                    onChange={(e) => updateLine(line.id, { className: e.target.value }, true)}
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                  >
                    {!classOptions.includes(line.className) && (
                      <option value={line.className}>{formatClassLabel(line.className)}</option>
                    )}
                    {classOptions.map((cls) => (
                      <option key={cls} value={cls}>
                        {formatClassLabel(cls)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-600 mb-1">প্রকাশক</label>
                  <select
                    value={line.publisherId}
                    onChange={(e) => updateLine(line.id, { publisherId: e.target.value }, true)}
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                  >
                    {publishers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nameBn || p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-5 min-w-0">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    বই / আইটেমের নাম (ম্যানুয়াল বা ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    value={line.bookName}
                    onChange={(e) => updateLine(line.id, { bookName: e.target.value })}
                    placeholder="যেমন: বাংলা বই, ইংরেজি বই, গণিত বই"
                    className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-3 min-w-0">
                  <label className="block text-xs font-medium text-slate-600 mb-1">পরিমাণ</label>
                  <div className="flex items-center border border-slate-200 rounded-lg bg-white overflow-hidden h-11">
                    <button
                      type="button"
                      onClick={() => {
                        const nextQty = Math.max(
                          1,
                          Math.floor(parseOptionalNumber(line.quantityRaw) ?? 1) - 1
                        );
                        updateLine(line.id, { quantity: nextQty, quantityRaw: String(nextQty) });
                      }}
                      className="h-full w-10 flex items-center justify-center text-slate-600 hover:bg-slate-100 shrink-0"
                      aria-label="পরিমাণ কমান"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={line.quantityRaw}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const cleaned = fromBnDigits(raw).replace(/[^\d]/g, '');
                        const parsed = cleaned ? Number(cleaned) : 0;
                        updateLine(line.id, { quantity: parsed, quantityRaw: raw });
                      }}
                      aria-label="পরিমাণ"
                      className="w-full min-w-0 h-full text-center text-sm font-semibold tabular-nums focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const nextQty =
                          Math.floor(parseOptionalNumber(line.quantityRaw) ?? 0) + 1;
                        updateLine(line.id, { quantity: nextQty, quantityRaw: String(nextQty) });
                      }}
                      className="h-full w-10 flex items-center justify-center text-slate-600 hover:bg-slate-100 shrink-0"
                      aria-label="পরিমাণ বাড়ান"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-4 min-w-0">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    একক মূল্য ({currencySymbol})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={line.unitPriceRaw}
                    onChange={(e) => updateLine(line.id, { unitPriceRaw: e.target.value })}
                    placeholder="দাম লিখুন"
                    required
                    className="w-full h-11 px-3 text-right text-sm font-semibold tabular-nums bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </div>
          );
        })}

        <button
          type="button"
          onClick={addLine}
          className="w-full min-h-[46px] flex items-center justify-center gap-2 text-sm font-medium text-emerald-900 bg-white border border-dashed border-emerald-900/35 rounded-xl hover:bg-emerald-900/5 transition-colors"
        >
          <Plus className="h-4 w-4" />
          এই বিক্রয়ে আরও একটি বই / আইটেম যোগ করুন
        </button>
      </div>

      {/* Note */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <label htmlFor="sale-note" className="block text-xs font-medium text-slate-700 mb-1.5">
          নোট (ঐচ্ছিক)
        </label>
        <input
          id="sale-note"
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="ক্রেতার নাম বা মনে রাখার মতো তথ্য"
          className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-lg"
        />
      </div>

      {formError && (
        <div
          role="alert"
          className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl px-4 py-3"
        >
          {formError}
        </div>
      )}

      {/* Save Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500">
            মোট ({formatQtyBn(totals.totalQuantity)}টি) · {ACCOUNT_LABELS[accountId].labelBn}
          </div>
          <div className="text-2xl font-bold tabular-nums text-emerald-950 mt-0.5">
            {formatBDT(totals.totalAmount, currencySymbol)}
          </div>
        </div>

        <button
          type="submit"
          className="min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-emerald-900 rounded-xl hover:bg-emerald-950 transition-colors"
        >
          <Save className="h-4 w-4" />
          {editingSale ? 'পরিবর্তন সংরক্ষণ করুন' : 'বিক্রয় সংরক্ষণ করুন'}
        </button>
      </div>
    </form>
  );
};
