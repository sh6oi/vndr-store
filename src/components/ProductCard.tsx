import { useState } from 'react';
import { Plus, ShoppingBag, Star } from 'lucide-react';
import type { LiveSheinProduct } from '../types/store';
import { formatIqd, toIqd } from '../utils/format';

interface ProductCardProps {
  product: LiveSheinProduct;
  onSelect: (product: LiveSheinProduct) => void;
}

export function ProductCard({ product, onSelect }: ProductCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [hoverFailed, setHoverFailed] = useState(false);

  const saleIqd = toIqd(product.priceUsd);
  const originalIqd = product.originalPriceUsd
    ? toIqd(product.originalPriceUsd)
    : null;

  return (
    <article className="group flex flex-col bg-white border border-[#E6E6E0] rounded-xl overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 hover:border-[#CFCFC7]">
      <button
        type="button"
        onClick={() => onSelect(product)}
        className="w-full text-right flex flex-col flex-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] focus-visible:ring-inset"
      >
        {/* Uniform 3:4 Real SHEIN Photography Container */}
        <div className="relative w-full aspect-[3/4] overflow-hidden bg-[#F1F1EC]">
          {!imgFailed && product.image ? (
            <>
              <img
                src={product.image}
                alt={product.name}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
              />
              {product.hoverImage && !hoverFailed && (
                <img
                  src={product.hoverImage}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={() => setHoverFailed(true)}
                  className="hidden sm:block absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                />
              )}
            </>
          ) : (
            <div className="w-full h-full flex items-center justify-center text-[#9A9A92]">
              <ShoppingBag className="w-7 h-7" aria-hidden="true" />
            </div>
          )}

          {/* Quick-add affordance */}
          <span
            aria-hidden="true"
            className="absolute bottom-2.5 left-2.5 w-9 h-9 rounded-lg bg-[#0D0D0D]/90 text-[#FACC15] flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-200"
          >
            <Plus className="w-4 h-4" />
          </span>
        </div>

        {/* Clean Unboxed SHEIN Product Metadata & IQD Price */}
        <div className="p-3 sm:p-3.5 flex flex-col flex-1 justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] text-[#6B6B64] truncate">
              <span className="truncate">{product.categoryName || 'شي إن'}</span>
              {product.discountPercent > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#B91C1C] font-bold tabular-nums shrink-0">
                    -{product.discountPercent}%
                  </span>
                </>
              )}
            </div>

            <h3 className="mt-1 text-[13px] sm:text-sm font-medium text-[#0D0D0D] leading-snug line-clamp-2">
              {product.name}
            </h3>
          </div>

          <div className="space-y-1 pt-0.5">
            {product.rating > 0 && (
              <div className="flex items-center gap-1 text-[11px] text-[#66665F] tabular-nums">
                <Star className="w-3 h-3 fill-[#FACC15] text-[#D97706]" />
                <span className="font-semibold text-[#0D0D0D]">
                  {product.rating.toFixed(1)}
                </span>
                {product.reviewCount > 0 && (
                  <span>({product.reviewCount.toLocaleString('en-US')})</span>
                )}
              </div>
            )}

            <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
              <span className="text-[15px] sm:text-base font-bold text-[#0D0D0D] tabular-nums">
                {formatIqd(saleIqd)}
              </span>
              {originalIqd && originalIqd > saleIqd && (
                <span className="text-[11.5px] text-[#8E8E86] line-through tabular-nums">
                  {formatIqd(originalIqd)}
                </span>
              )}
            </div>
          </div>
        </div>
      </button>
    </article>
  );
}
