import React, { useMemo, useState } from 'react';
import { Edit2, Eye, Filter, Search, Trash2 } from 'lucide-react';
import { AccountId, BookCategory, Publisher, SaleRecord } from '../types';
import { ACCOUNT_LABELS } from '../lib/defaults';
import {
  DatePreset,
  formatBDT,
  formatClassLabel,
  formatDateDisplay,
  formatQtyBn,
  getTodayISO,
  isSaleInRange,
  resolveDatePreset,
  sortSalesNewestFirst,
} from '../lib/pricing';

interface SalesHistoryViewProps {
  sales: SaleRecord[];
  activeAccount: AccountId;
  categories: BookCategory[];
  publishers: Publisher[];
  currencySymbol: string;
  onViewSale: (sale: SaleRecord) => void;
  onEditSale: (sale: SaleRecord) => void;
  onDeleteSale: (sale: SaleRecord) => void;
}

export const SalesHistoryView: React.FC<SalesHistoryViewProps> = ({
  sales,
  activeAccount,
  categories,
  publishers,
  currencySymbol,
  onViewSale,
  onEditSale,
  onDeleteSale,
}) => {
  const [datePreset, setDatePreset] = useState<DatePreset>('thisMonth');
  const [customStart, setCustomStart] = useState(getTodayISO());
  const [customEnd, setCustomEnd] = useState(getTodayISO());
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [classFilter, setClassFilter] = useState('all');
  const [publisherFilter, setPublisherFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);

  const accountSales = useMemo(
    () => sales.filter((s) => s.accountId === activeAccount),
    [sales, activeAccount]
  );

  const allClasses = useMemo(() => {
    const set = new Set<string>();
    categories.forEach((c) => c.classes.forEach((cls) => set.add(cls)));
    accountSales.forEach((s) => s.items.forEach((it) => set.add(it.className)));
    return Array.from(set);
  }, [categories, accountSales]);

  const filtered = useMemo(() => {
    const { start, end } = resolveDatePreset(datePreset, customStart, customEnd);
    const q = searchQuery.trim().toLowerCase();

    const matchedSales = sortSalesNewestFirst(
      accountSales.filter((s) => isSaleInRange(s.date, start, end))
    );

    const rows: Array<{
      sale: SaleRecord;
      item: SaleRecord['items'][number];
    }> = [];

    for (const sale of matchedSales) {
      for (const item of sale.items) {
        if (categoryFilter !== 'all' && item.categoryId !== categoryFilter) continue;
        if (classFilter !== 'all' && item.className !== classFilter) continue;
        if (publisherFilter !== 'all' && item.publisherId !== publisherFilter) continue;
        if (q) {
          const hay = `${item.bookName} ${item.className} ${formatClassLabel(item.className)} ${item.categoryName} ${item.publisherName} ${sale.note}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        rows.push({ sale, item });
      }
    }

    return rows;
  }, [
    accountSales,
    datePreset,
    customStart,
    customEnd,
    categoryFilter,
    classFilter,
    publisherFilter,
    searchQuery,
  ]);

  const filteredTotals = useMemo(() => {
    const totalQty = filtered.reduce((sum, r) => sum + r.item.quantity, 0);
    const totalAmount = filtered.reduce((sum, r) => sum + r.item.totalPrice, 0);
    const uniqueSales = new Set(filtered.map((r) => r.sale.id)).size;
    return { totalQty, totalAmount, uniqueSales };
  }, [filtered]);

  const dateButtons: Array<[DatePreset, string]> = [
    ['today', 'আজ'],
    ['yesterday', 'গতকাল'],
    ['last7', 'গত ৭ দিন'],
    ['thisMonth', 'এই মাস'],
    ['prevMonth', 'আগের মাস'],
    ['all', 'সব সময়'],
    ['custom', 'কাস্টম তারিখ'],
  ];

  const resetFilters = () => {
    setDatePreset('all');
    setCategoryFilter('all');
    setClassFilter('all');
    setPublisherFilter('all');
    setSearchQuery('');
  };

  return (
    <div className="space-y-5 w-full min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <div className="text-xs text-slate-500">{ACCOUNT_LABELS[activeAccount].labelBn}</div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            বিক্রয়ের ইতিহাস
          </h1>
        </div>
        <div className="text-sm tabular-nums text-slate-600">
          {formatQtyBn(filteredTotals.uniqueSales)}টি বিক্রয় · {formatQtyBn(filteredTotals.totalQty)}টি বই ·{' '}
          <span className="font-semibold text-slate-900">
            {formatBDT(filteredTotals.totalAmount, currencySymbol)}
          </span>
        </div>
      </div>

      {/* Filters */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="বইয়ের নাম, শ্রেণি বা নোট দিয়ে খুঁজুন..."
              className="w-full h-11 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFiltersMobile((v) => !v)}
            className="sm:hidden min-h-[44px] px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg bg-white shrink-0"
          >
            <Filter className="h-4 w-4" />
            ফিল্টার
          </button>
        </div>

        <div className={`${showFiltersMobile ? 'block' : 'hidden'} sm:block space-y-3`}>
          <div className="flex flex-wrap gap-1.5">
            {dateButtons.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDatePreset(key)}
                className={`min-h-[36px] px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  datePreset === key
                    ? 'bg-emerald-900 text-white border-emerald-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {datePreset === 'custom' && (
            <div className="grid grid-cols-1 sm:flex sm:items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                aria-label="শুরুর তারিখ"
                className="w-full sm:w-auto h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
              />
              <span className="text-xs text-slate-500 hidden sm:inline">থেকে</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                aria-label="শেষ তারিখ"
                className="w-full sm:w-auto h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="ক্যাটাগরি ফিল্টার"
              className="h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">সব ক্যাটাগরি</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameBn}
                </option>
              ))}
            </select>

            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              aria-label="শ্রেণি ফিল্টার"
              className="h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">সব শ্রেণি</option>
              {allClasses.map((cls) => (
                <option key={cls} value={cls}>
                  {formatClassLabel(cls)}
                </option>
              ))}
            </select>

            <select
              value={publisherFilter}
              onChange={(e) => setPublisherFilter(e.target.value)}
              aria-label="প্রকাশক ফিল্টার"
              className="h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">সব প্রকাশক</option>
              {publishers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nameBn || p.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={resetFilters}
              className="h-10 px-3 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100"
            >
              ফিল্টার রিসেট করুন
            </button>
          </div>
        </div>
      </section>

      {/* Results */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden w-full min-w-0">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <div className="text-sm font-medium text-slate-900">কোনো বিক্রয় পাওয়া যায়নি</div>
            <p className="text-xs text-slate-500 mt-1">
              তারিখ বা ফিল্টার পরিবর্তন করে আবার দেখুন।
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 bg-slate-50/70">
                    <th className="py-3 pl-4 pr-2 whitespace-nowrap">তারিখ</th>
                    <th className="py-3 px-2">বই / আইটেম</th>
                    <th className="py-3 px-2 whitespace-nowrap">শ্রেণি</th>
                    <th className="py-3 px-2 text-right whitespace-nowrap">পরিমাণ</th>
                    <th className="py-3 px-2 text-right whitespace-nowrap">একক মূল্য</th>
                    <th className="py-3 px-2 text-right whitespace-nowrap">মোট</th>
                    <th className="py-3 pl-2 pr-4 text-right whitespace-nowrap">কাজ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map(({ sale, item }) => (
                    <tr key={`${sale.id}_${item.id}`} className="hover:bg-slate-50/80">
                      <td className="py-2.5 pl-4 pr-2 text-slate-600 whitespace-nowrap tabular-nums">
                        {formatDateDisplay(sale.date)}
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-medium text-slate-900">{item.bookName}</div>
                        <div className="text-xs text-slate-500">
                          {item.categoryName} · {item.publisherName}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-slate-700 whitespace-nowrap">
                        {formatClassLabel(item.className)}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-slate-700">
                        {formatQtyBn(item.quantity)}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-slate-700 whitespace-nowrap">
                        {formatBDT(item.unitPrice, currencySymbol)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatBDT(item.totalPrice, currencySymbol)}
                      </td>
                      <td className="py-2 pl-2 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => onViewSale(sale)}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                            title="বিস্তারিত দেখুন"
                            aria-label="বিস্তারিত দেখুন"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditSale(sale)}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-emerald-900 hover:bg-emerald-50"
                            title="সম্পাদনা করুন"
                            aria-label="সম্পাদনা করুন"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSale(sale)}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50"
                            title="মুছে ফেলুন"
                            aria-label="মুছে ফেলুন"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filtered.map(({ sale, item }) => (
                <div key={`${sale.id}_${item.id}`} className="px-4 py-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 break-words">
                        {item.bookName}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 break-words">
                        {formatDateDisplay(sale.date)} · {formatClassLabel(item.className)} ·{' '}
                        {item.publisherName}
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-sm font-semibold text-slate-900">
                        {formatBDT(item.totalPrice, currencySymbol)}
                      </div>
                      <div className="text-xs text-slate-500">
                        {formatQtyBn(item.quantity)} × {formatBDT(item.unitPrice, currencySymbol)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => onViewSale(sale)}
                      className="min-h-[36px] px-3 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
                    >
                      বিস্তারিত
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditSale(sale)}
                      className="min-h-[36px] px-3 text-xs font-medium text-emerald-900 border border-emerald-900/20 rounded-lg"
                    >
                      সম্পাদনা
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSale(sale)}
                      className="min-h-[36px] px-3 text-xs font-medium text-red-700 border border-red-200 rounded-lg"
                    >
                      মুছুন
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
