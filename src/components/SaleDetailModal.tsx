import React from 'react';
import { Edit2, Trash2, X } from 'lucide-react';
import { SaleRecord } from '../types';
import { ACCOUNT_LABELS, BOOK_TYPE_LABELS } from '../lib/defaults';
import { formatBDT, formatClassLabel, formatDateDisplay, formatQtyBn } from '../lib/pricing';

interface SaleDetailModalProps {
  sale: SaleRecord | null;
  currencySymbol: string;
  onClose: () => void;
  onEdit: (sale: SaleRecord) => void;
  onDelete: (sale: SaleRecord) => void;
}

export const SaleDetailModal: React.FC<SaleDetailModalProps> = ({
  sale,
  currencySymbol,
  onClose,
  onEdit,
  onDelete,
}) => {
  if (!sale) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-[2px] sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="বিক্রয়ের বিস্তারিত"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white border border-slate-200 max-h-[88dvh] flex flex-col shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mt-2.5 sm:hidden" />

        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-4 border-b border-slate-100">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900">বিক্রয়ের বিস্তারিত তথ্য</h3>
            <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5 flex-wrap">
              <span>{formatDateDisplay(sale.date)}</span>
              <span aria-hidden="true">·</span>
              <span>{ACCOUNT_LABELS[sale.accountId].labelBn}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatQtyBn(sale.totalQuantity)}টি</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {sale.items.map((item) => (
              <div key={item.id} className="px-3.5 py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 break-words">
                    {item.bookName ||
                      `${formatClassLabel(item.className)} ${
                        BOOK_TYPE_LABELS[item.bookType]?.labelBn || item.categoryName
                      }`}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 break-words">
                    {item.categoryName} · {formatClassLabel(item.className)} · {item.publisherName}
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
            ))}
          </div>

          {sale.note && (
            <div className="text-sm text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5 break-words">
              <div className="text-[11px] font-medium text-slate-500 mb-0.5">নোট</div>
              <div className="whitespace-pre-wrap">{sale.note}</div>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-200">
            <span className="text-sm font-medium text-slate-600">
              সর্বমোট ({formatQtyBn(sale.totalQuantity)}টি)
            </span>
            <span className="text-lg font-bold tabular-nums text-emerald-950">
              {formatBDT(sale.totalAmount, currencySymbol)}
            </span>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2 pb-safe">
          <button
            type="button"
            onClick={() => onDelete(sale)}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 text-sm font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors"
          >
            <Trash2 className="h-4 w-4" />
            মুছে ফেলুন
          </button>
          <button
            type="button"
            onClick={() => onEdit(sale)}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 text-sm font-medium text-white bg-emerald-900 rounded-lg hover:bg-emerald-950 transition-colors"
          >
            <Edit2 className="h-4 w-4" />
            সম্পাদনা করুন
          </button>
        </div>
      </div>
    </div>
  );
};
