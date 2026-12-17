import { ShoppingBag, X } from 'lucide-react';
import type { SharedFenderCartRecord } from '../types/store';
import { formatIqd, formatUsd, toIqd } from '../utils/format';

interface SharedCartViewerProps {
  record: SharedFenderCartRecord | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onLoadIntoCart: (record: SharedFenderCartRecord) => void;
}

export function SharedCartViewer({
  record,
  loading,
  error,
  onClose,
  onLoadIntoCart,
}: SharedCartViewerProps) {
  if (!loading && !record && !error) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="عرض السلة المشاركة"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fender-fade"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white rounded-2xl border border-[#E5E5DF] max-h-[88vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 bg-[#0D0D0D] text-white flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">
              {record ? `سلة فيندر رقم ${record.shareId}` : 'سلة فيندر المشاركة'}
            </h2>
            {record && (
              <p className="text-xs text-[#B8B8B0] mt-0.5 tabular-nums">
                {record.totalCount} قطعة · السعر المقدر{' '}
                {formatIqd(record.totalAfterDiscountIqd)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading && (
            <p className="text-center text-sm text-[#5E5E58] py-8">
              جاري تحميل تفاصيل السلة المشاركة...
            </p>
          )}

          {error && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs sm:text-sm rounded-xl p-4">
              {error}
            </div>
          )}

          {record && (
            <>
              <div className="bg-[#0D0D0D] text-white rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-[#B8B8B0]">
                  <span>السعر قبل الخصم</span>
                  <span className="tabular-nums">
                    {formatIqd(record.subtotalOriginalIqd)}
                  </span>
                </div>
                {record.totalSavingsIqd > 0 && (
                  <div className="flex items-center justify-between text-xs text-[#86EFAC]">
                    <span>إجمالي الخصم</span>
                    <span className="tabular-nums font-semibold">
                      -{formatIqd(record.totalSavingsIqd)}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-white/15 flex items-baseline justify-between">
                  <span className="text-xs text-[#D4D4CE]">
                    السعر النهائي بعد الخصم
                  </span>
                  <div className="text-left">
                    <div className="text-lg font-bold text-[#FACC15] tabular-nums">
                      {formatIqd(record.totalAfterDiscountIqd)}
                    </div>
                    <div
                      className="text-[11px] text-[#A8A8A0] tabular-nums"
                      dir="ltr"
                    >
                      {formatUsd(record.totalAfterDiscountUsd)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[#EFEFE9] border border-[#E6E6E0] rounded-xl px-3.5">
                {record.items.map((item, index) => {
                  const lineIqd = toIqd(
                    Math.round(item.priceUsd * item.quantity * 100) / 100
                  );
                  return (
                    <div
                      key={`${item.sku}-${index}`}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-[#0D0D0D] line-clamp-2">
                          {index + 1}. {item.name}
                        </p>
                        <p className="mt-1 text-[11px] text-[#66665F]">
                          {[item.colorName, item.size, item.sku]
                            .filter(Boolean)
                            .join(' · ')}{' '}
                          · الكمية: {item.quantity}
                        </p>
                      </div>
                      <span className="text-xs sm:text-sm font-bold text-[#0D0D0D] tabular-nums shrink-0">
                        {formatIqd(lineIqd)}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onLoadIntoCart(record)}
                  className="flex-1 h-11 px-4 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-[#0D0D0D] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>فتح في سلة فيندر</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-11 px-4 rounded-xl border border-[#D8D8D0] text-sm font-semibold text-[#0D0D0D] hover:bg-[#F5F5F0] cursor-pointer"
                >
                  تصفح المتجر
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
