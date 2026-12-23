import React, { useMemo, useState } from 'react';
import { ArrowRight, Plus, ShieldAlert } from 'lucide-react';
import { AccountId, NavTab, SaleRecord } from '../types';
import { ACCOUNT_LABELS } from '../lib/defaults';
import {
  DatePreset,
  formatBDT,
  formatClassLabel,
  formatDateDisplay,
  formatQtyBn,
  getMonthRange,
  getTodayISO,
  isSaleInRange,
  resolveDatePreset,
  sortSalesNewestFirst,
  toBnDigits,
} from '../lib/pricing';

interface DashboardViewProps {
  sales: SaleRecord[];
  activeAccount: AccountId;
  currencySymbol: string;
  needsBackupHint: boolean;
  lastBackupAt: string | null;
  onNavigate: (tab: NavTab) => void;
  onViewSale: (sale: SaleRecord) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  sales,
  activeAccount,
  currencySymbol,
  needsBackupHint,
  lastBackupAt,
  onNavigate,
  onViewSale,
}) => {
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customStart, setCustomStart] = useState(getTodayISO());
  const [customEnd, setCustomEnd] = useState(getTodayISO());

  const accountSales = useMemo(
    () => sales.filter((s) => s.accountId === activeAccount),
    [sales, activeAccount]
  );

  const metrics = useMemo(() => {
    const today = getTodayISO();
    const thisMonth = getMonthRange(0);
    let todayTotal = 0;
    let todayBooks = 0;
    let monthTotal = 0;
    let monthBooks = 0;
    let allTotal = 0;
    let allBooks = 0;

    for (const s of accountSales) {
      allTotal += s.totalAmount;
      allBooks += s.totalQuantity;
      if (s.date === today) {
        todayTotal += s.totalAmount;
        todayBooks += s.totalQuantity;
      }
      if (s.date >= thisMonth.start && s.date <= thisMonth.end) {
        monthTotal += s.totalAmount;
        monthBooks += s.totalQuantity;
      }
    }
    return { todayTotal, todayBooks, monthTotal, monthBooks, allTotal, allBooks };
  }, [accountSales]);

  const filteredAll = useMemo(() => {
    const { start, end } = resolveDatePreset(datePreset, customStart, customEnd);
    return sortSalesNewestFirst(
      accountSales.filter((s) => isSaleInRange(s.date, start, end))
    );
  }, [accountSales, datePreset, customStart, customEnd]);

  const filteredRecent = useMemo(() => filteredAll.slice(0, 12), [filteredAll]);

  const filteredTotals = useMemo(
    () =>
      filteredAll.reduce(
        (acc, s) => ({ amount: acc.amount + s.totalAmount, qty: acc.qty + s.totalQuantity }),
        { amount: 0, qty: 0 }
      ),
    [filteredAll]
  );

  const statCards = [
    {
      label: 'আজকের মোট বিক্রয়',
      value: formatBDT(metrics.todayTotal, currencySymbol),
      sub: `${formatQtyBn(metrics.todayBooks)}টি বই বিক্রি`,
    },
    {
      label: 'এই মাসের মোট বিক্রয়',
      value: formatBDT(metrics.monthTotal, currencySymbol),
      sub: `${formatQtyBn(metrics.monthBooks)}টি বই বিক্রি`,
    },
    {
      label: 'শুরু থেকে মোট বিক্রয়',
      value: formatBDT(metrics.allTotal, currencySymbol),
      sub: `${formatQtyBn(metrics.allBooks)}টি বই বিক্রি`,
    },
    {
      label: 'আজকের বিক্রিত সংখ্যা',
      value: `${formatQtyBn(metrics.todayBooks)}টি`,
      sub: `মাস: ${formatQtyBn(metrics.monthBooks)} · মোট: ${formatQtyBn(metrics.allBooks)}`,
    },
  ];

  return (
    <div className="space-y-5 w-full min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <div className="text-xs font-medium text-slate-500">
            সক্রিয় হিসাব: {ACCOUNT_LABELS[activeAccount].labelBn}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 mt-0.5">
            ড্যাশবোর্ড
          </h1>
        </div>

        <button
          type="button"
          onClick={() => onNavigate(NavTab.AddSale)}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-emerald-900 rounded-lg hover:bg-emerald-950 transition-colors shrink-0"
        >
          <Plus className="h-4 w-4" />
          বিক্রয় যোগ করুন
        </button>
      </div>

      {needsBackupHint && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start sm:items-center gap-2.5 text-sm text-amber-950 min-w-0">
            <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
            <span className="break-words">
              {lastBackupAt
                ? 'সর্বশেষ ব্যাকআপের পর নতুন তথ্য যোগ হয়েছে। একটি নতুন ব্যাকআপ সংরক্ষণ করুন।'
                : 'এখনো কোনো ব্যাকআপ নেওয়া হয়নি। তথ্য সুরক্ষিত রাখতে JSON ব্যাকআপ নিন।'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(NavTab.Settings)}
            className="min-h-[36px] text-xs font-semibold text-amber-900 hover:underline whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            ব্যাকআপে যান →
          </button>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-5 flex flex-col justify-between min-w-0"
          >
            <div className="text-xs font-medium text-slate-600 leading-snug break-words">
              {card.label}
            </div>
            <div className="mt-2.5 min-w-0">
              <div className="text-lg sm:text-2xl font-bold tracking-tight tabular-nums text-slate-900 break-words">
                {card.value}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums break-words">{card.sub}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Recent Sales */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden w-full min-w-0">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-100 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">সাম্প্রতিক বিক্রয়</h2>
              <div className="text-xs text-slate-500 mt-0.5 tabular-nums break-words">
                {filteredAll.length > filteredRecent.length
                  ? `${formatQtyBn(filteredRecent.length)} / ${formatQtyBn(filteredAll.length)}টি দেখানো হচ্ছে`
                  : `${formatQtyBn(filteredAll.length)}টি দেখানো হচ্ছে`}{' '}
                · {formatQtyBn(filteredTotals.qty)}টি বই ·{' '}
                {formatBDT(filteredTotals.amount, currencySymbol)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate(NavTab.History)}
              className="min-h-[38px] inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:underline whitespace-nowrap shrink-0"
            >
              সব ইতিহাস
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['today', 'আজ'],
                ['last7', '৭ দিন'],
                ['thisMonth', 'এই মাস'],
                ['all', 'সব'],
                ['custom', 'কাস্টম'],
              ] as Array<[DatePreset, string]>
            ).map(([key, label]) => (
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
            <div className="grid grid-cols-1 sm:flex sm:items-center gap-2 pt-1">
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
        </div>

        {filteredRecent.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <div className="text-sm font-medium text-slate-900">
              এই সময়ে কোনো বিক্রয়ের তথ্য পাওয়া যায়নি
            </div>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              {ACCOUNT_LABELS[activeAccount].labelBn}-এর অধীনে প্রথম বিক্রয় যোগ করুন। ড্যাশবোর্ডের সব হিসাব স্বয়ংক্রিয়ভাবে আপডেট হবে।
            </p>
            <button
              type="button"
              onClick={() => onNavigate(NavTab.AddSale)}
              className="mt-4 min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-900 rounded-lg"
            >
              <Plus className="h-4 w-4" />
              প্রথম বিক্রয় যোগ করুন
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 bg-slate-50/60">
                    <th className="py-2.5 pl-5 pr-3">তারিখ</th>
                    <th className="py-2.5 px-3">বিক্রিত বই / আইটেম</th>
                    <th className="py-2.5 px-3">শ্রেণি</th>
                    <th className="py-2.5 px-3 text-right">পরিমাণ</th>
                    <th className="py-2.5 pl-3 pr-5 text-right">মোট</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredRecent.map((sale) => {
                    const firstItem = sale.items[0];
                    const classes = Array.from(
                      new Set(sale.items.map((i) => formatClassLabel(i.className)))
                    ).join(', ');
                    const label =
                      sale.items.length === 1
                        ? firstItem?.bookName ||
                          `${formatClassLabel(firstItem?.className || '')} ${firstItem?.categoryName || ''}`
                        : `${firstItem?.bookName || firstItem?.categoryName} (+${toBnDigits(
                            sale.items.length - 1
                          )}টি)`;

                    return (
                      <tr
                        key={sale.id}
                        onClick={() => onViewSale(sale)}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="py-3 pl-5 pr-3 text-slate-600 whitespace-nowrap tabular-nums">
                          {formatDateDisplay(sale.date)}
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-900">{label}</td>
                        <td className="py-3 px-3 text-slate-600 whitespace-nowrap">{classes}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-slate-700">
                          {formatQtyBn(sale.totalQuantity)}টি
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatBDT(sale.totalAmount, currencySymbol)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="sm:hidden divide-y divide-slate-100">
              {filteredRecent.map((sale) => {
                const firstItem = sale.items[0];
                const label =
                  sale.items.length === 1
                    ? firstItem?.bookName ||
                      `${formatClassLabel(firstItem?.className || '')} ${firstItem?.categoryName || ''}`
                    : `${firstItem?.bookName || firstItem?.categoryName} (+${toBnDigits(
                        sale.items.length - 1
                      )}টি)`;
                const classes = Array.from(
                  new Set(sale.items.map((i) => formatClassLabel(i.className)))
                ).join(', ');

                return (
                  <button
                    key={sale.id}
                    type="button"
                    onClick={() => onViewSale(sale)}
                    className="w-full px-4 py-3.5 flex items-start justify-between gap-3 text-left active:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 break-words">{label}</div>
                      <div className="text-xs text-slate-500 mt-0.5 break-words">
                        {formatDateDisplay(sale.date)} · {classes} · {formatQtyBn(sale.totalQuantity)}টি
                      </div>
                    </div>
                    <div className="text-sm font-semibold tabular-nums text-slate-900 shrink-0">
                      {formatBDT(sale.totalAmount, currencySymbol)}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
