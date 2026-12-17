import { useState } from 'react';
import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import type { CartProduct } from '../types/cart';
import { formatIqd, formatUsd, getProductAppUrl, toIqd } from '../utils/format';

interface ProductRowProps {
  item: CartProduct;
  index: number;
  exchangeRate: number;
  onUpdateQty?: (id: string, delta: number) => void;
  onRemove?: (id: string) => void;
}

export function ProductRow({
  item,
  index,
  exchangeRate,
  onUpdateQty,
  onRemove,
}: ProductRowProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const lineUsd = Math.round(item.priceUsd * item.quantity * 100) / 100;
  const lineIqd = toIqd(lineUsd, exchangeRate);

  return (
    <div
      className={`py-4 border-b border-[#ECECE8] last:border-b-0 ${
        item.available ? '' : 'opacity-60'
      }`}
    >
      <div className="flex items-start gap-3">
        {/* Product Thumbnail */}
        <div className="relative w-16 h-20 rounded-xl bg-[#F4F4F1] border border-[#E6E6E2] overflow-hidden shrink-0 flex items-center justify-center">
          {item.image && !imgFailed ? (
            <img
              src={item.image}
              alt={item.name}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <ShoppingBag className="w-5 h-5 text-[#999994]" aria-hidden="true" />
          )}
          <span className="absolute top-1 right-1 min-w-5 h-5 px-1 rounded-md bg-[#0D0D0D]/85 text-[#FACC15] text-[11px] font-bold flex items-center justify-center tabular-nums">
            {index + 1}
          </span>
        </div>

        {/* Info + Prices */}
        <div className="flex-1 min-w-0">
          {item.productUrl || item.goodsId ? (
            <a
              href={getProductAppUrl(item)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[13.5px] sm:text-sm font-semibold text-[#0D0D0D] hover:underline leading-snug line-clamp-2"
            >
              {item.name}
            </a>
          ) : (
            <p className="text-[13.5px] sm:text-sm font-semibold text-[#0D0D0D] leading-snug line-clamp-2">
              {item.name}
            </p>
          )}

          {/* Quiet metadata line */}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#666660]">
            {item.variant && <span>{item.variant}</span>}
            {item.variant && item.quantity > 1 && <span aria-hidden="true">·</span>}
            {item.quantity > 1 && (
              <span className="font-medium text-[#0D0D0D] tabular-nums">
                مكرر ({item.quantity})
              </span>
            )}
            {!item.available && (
              <>
                {item.variant && <span aria-hidden="true">·</span>}
                <span className="text-[#B91C1C] font-semibold">غير متوفر</span>
              </>
            )}
          </div>

          {/* Bottom bar: price + stepper aligned cleanly on phone */}
          <div className="mt-3 flex items-center justify-between gap-2">
            <div>
              <div className="flex items-baseline gap-1.5" dir="ltr">
                <span className="text-sm font-bold text-[#0D0D0D] tabular-nums">
                  {formatUsd(lineUsd)}
                </span>
                {item.originalPriceUsd && (
                  <span className="text-[11px] text-[#94948E] line-through tabular-nums">
                    {formatUsd(
                      Math.round(item.originalPriceUsd * item.quantity * 100) / 100
                    )}
                  </span>
                )}
              </div>
              <div className="text-xs font-bold text-[#0D0D0D] bg-[#FEF08A]/70 px-1.5 py-0.5 rounded inline-block mt-0.5 tabular-nums">
                {formatIqd(lineIqd)}
              </div>
            </div>

            {item.available && onUpdateQty && onRemove && (
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex items-center border border-[#D8D8D2] rounded-lg bg-[#F9F9F7] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => onUpdateQty(item.id, 1)}
                    aria-label="زيادة الكمية"
                    className="w-9 h-9 flex items-center justify-center text-[#0D0D0D] hover:bg-[#FACC15] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-7 text-center text-xs font-bold text-[#0D0D0D] tabular-nums">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateQty(item.id, -1)}
                    disabled={item.quantity <= 1}
                    aria-label="تقليل الكمية"
                    className="w-9 h-9 flex items-center justify-center text-[#0D0D0D] hover:bg-[#ECECE8] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onRemove(item.id)}
                  aria-label="حذف المنتج"
                  title="حذف المنتج"
                  className="w-9 h-9 flex items-center justify-center rounded-lg text-[#7A7A74] hover:text-[#B91C1C] hover:bg-[#FEE2E2] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
