import { useEffect, useState } from 'react';
import {
  Check,
  Loader2,
  Minus,
  Plus,
  Ruler,
  ShoppingBag,
  Star,
  X,
} from 'lucide-react';
import type {
  LiveSheinProduct,
  SheinColorVariant,
  SheinProductDetail,
  SheinSizeOption,
} from '../types/store';
import { formatIqd, formatUsd, toIqd } from '../utils/format';

interface ProductDetailModalProps {
  product: LiveSheinProduct | null;
  onClose: () => void;
  onAddToCart: (payload: {
    goodsId: string;
    sku: string;
    name: string;
    subBrand: string;
    colorName: string;
    colorSwatch?: string;
    size: string;
    priceUsd: number;
    originalPriceUsd: number | null;
    quantity: number;
    image: string;
    productUrl: string;
  }) => void;
  onOpenCart: () => void;
}

export function ProductDetailModal({
  product,
  onClose,
  onAddToCart,
  onOpenCart,
}: ProductDetailModalProps) {
  const [activeGoodsId, setActiveGoodsId] = useState<string>('');
  const [detail, setDetail] = useState<SheinProductDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [selectedSize, setSelectedSize] = useState<SheinSizeOption | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [justAdded, setJustAdded] = useState(false);

  // Sync activeGoodsId when opening a new product
  useEffect(() => {
    if (!product) {
      setActiveGoodsId('');
      setDetail(null);
      setError(null);
      return;
    }
    setActiveGoodsId(product.goodsId);
    setActiveImageIdx(0);
    setQuantity(1);
    setJustAdded(false);
  }, [product]);

  // Fetch REAL live SHEIN detail (gallery, all colors, all sizes, measurements, live UAE price)
  useEffect(() => {
    if (!activeGoodsId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSelectedSize(null);

    fetch(`/api/shein/product/${encodeURIComponent(activeGoodsId)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'تعذر تحميل تفاصيل المنتج من شي إن.');
        }
        return data as SheinProductDetail;
      })
      .then((loaded) => {
        if (cancelled) return;
        setDetail(loaded);
        setActiveImageIdx(0);
        const firstInStock =
          loaded.sizes.find((s) => s.inStock) || loaded.sizes[0] || null;
        setSelectedSize(firstInStock);
        setJustAdded(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : 'تعذر تحميل تفاصيل المنتج من شي إن.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeGoodsId]);

  useEffect(() => {
    if (!product) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKey);
    };
  }, [product, onClose]);

  if (!product) return null;

  const images =
    detail && detail.images.length > 0
      ? detail.images
      : [product.image, ...(product.hoverImage ? [product.hoverImage] : [])].filter(
          Boolean
        );
  const currentImage = images[activeImageIdx] || images[0] || product.image;

  const activeColor: SheinColorVariant | undefined = detail?.colors.find(
    (c) => c.goodsId === activeGoodsId || c.active
  );

  const unitUsd =
    selectedSize?.priceUsd && selectedSize.priceUsd > 0
      ? selectedSize.priceUsd
      : detail && detail.priceUsd > 0
        ? detail.priceUsd
        : product.priceUsd;
  const origUnitUsd = detail?.originalPriceUsd ?? product.originalPriceUsd;
  const discountPercent = detail?.discountPercent ?? product.discountPercent;

  const unitIqd = toIqd(unitUsd);
  const lineIqd = toIqd(Math.round(unitUsd * quantity * 100) / 100);
  const origLineIqd =
    origUnitUsd && origUnitUsd > unitUsd
      ? toIqd(Math.round(origUnitUsd * quantity * 100) / 100)
      : null;
  const savingsIqd =
    origLineIqd && origLineIqd > lineIqd ? origLineIqd - lineIqd : 0;

  const displayName = detail?.name || product.name;
  const displaySku = selectedSize?.skuCode || detail?.sku || product.sku;
  const displayStore = detail?.storeName || 'SHEIN';
  const displayCategory = detail?.categoryName || product.categoryName;
  const displayRating = detail?.rating || product.rating;
  const displayReviews = detail?.reviewCount || product.reviewCount;

  const handleSelectColor = (color: SheinColorVariant) => {
    if (color.goodsId === activeGoodsId) return;
    setActiveGoodsId(color.goodsId);
    setJustAdded(false);
  };

  const handleAdd = () => {
    onAddToCart({
      goodsId: activeGoodsId || product.goodsId,
      sku: displaySku,
      name: displayName,
      subBrand: displayStore,
      colorName: activeColor?.name || 'كما في الصورة',
      colorSwatch: activeColor?.swatchImage,
      size: selectedSize?.name || 'مقاس واحد',
      priceUsd: unitUsd,
      originalPriceUsd: origUnitUsd,
      quantity,
      image: currentImage,
      productUrl: detail?.productUrl || product.productUrl,
    });
    setJustAdded(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={displayName}
      onClick={onClose}
      className="fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-5 animate-fender-fade"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl bg-white rounded-t-2xl sm:rounded-2xl max-h-[93vh] flex flex-col overflow-hidden border border-[#E5E5DF]"
      >
        {/* Top Metadata & Close Header */}
        <div className="px-5 py-3.5 border-b border-[#ECECE6] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-[#66665F] min-w-0 truncate">
            <span className="font-latin font-semibold text-[#0D0D0D] shrink-0">
              {displayStore}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{displayCategory}</span>
            {displaySku && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-latin tabular-nums shrink-0" dir="ltr">
                  {displaySku}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق تفاصيل المنتج"
            className="w-10 h-10 rounded-lg text-[#5E5E58] hover:text-[#0D0D0D] hover:bg-[#F3F3EE] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable 2-Column SHEIN Product Detail Module */}
        <div className="flex-1 overflow-y-auto">
          <div className="grid grid-cols-1 md:grid-cols-12 items-start">
            {/* Real SHEIN Multi-Image Gallery */}
            <div className="md:col-span-5 bg-[#F5F5F0] p-4 sm:p-5 space-y-3">
              <div className="relative w-full aspect-[3/4] rounded-xl overflow-hidden bg-[#ECECE6]">
                {currentImage ? (
                  <img
                    src={currentImage}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#8E8E86]">
                    <ShoppingBag className="w-10 h-10" />
                  </div>
                )}

                {loading && (
                  <div className="absolute inset-0 bg-white/55 backdrop-blur-[1px] flex items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-[#0D0D0D]" />
                  </div>
                )}
              </div>

              {images.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {images.slice(0, 8).map((imgUrl, idx) => (
                    <button
                      key={imgUrl}
                      type="button"
                      onClick={() => setActiveImageIdx(idx)}
                      aria-label={`صورة المنتج ${idx + 1}`}
                      className={`w-14 h-[74px] rounded-lg overflow-hidden border-2 shrink-0 transition-colors cursor-pointer ${
                        idx === activeImageIdx
                          ? 'border-[#0D0D0D]'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={imgUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Real SHEIN Variant & Purchase Column */}
            <div className="md:col-span-7 p-5 sm:p-6 flex flex-col gap-5">
              {/* Product Title & Rating */}
              <div>
                <h2 className="text-base sm:text-xl font-bold text-[#0D0D0D] leading-snug text-balance">
                  {displayName}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#5E5E58]">
                  {displayRating > 0 && (
                    <>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#0D0D0D] tabular-nums">
                        <Star className="w-3.5 h-3.5 fill-[#FACC15] text-[#D97706]" />
                        {displayRating.toFixed(1)}
                      </span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  {displayReviews > 0 && (
                    <>
                      <span className="tabular-nums">
                        {displayReviews.toLocaleString('en-US')} تقييم على شي إن
                      </span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span>منتج أصلي مباشر من شي إن</span>
                </div>
              </div>

              {/* Price Block in IQD */}
              <div className="pb-4 border-b border-[#ECECE6]">
                <div className="flex items-baseline flex-wrap gap-3">
                  <span className="text-2xl sm:text-[28px] font-bold text-[#0D0D0D] tabular-nums">
                    {formatIqd(lineIqd)}
                  </span>
                  {origLineIqd && origLineIqd > lineIqd && (
                    <span className="text-sm text-[#8C8C84] line-through tabular-nums">
                      {formatIqd(origLineIqd)}
                    </span>
                  )}
                  {discountPercent > 0 && (
                    <span className="text-xs font-bold text-[#B91C1C] tabular-nums">
                      خصم {discountPercent}%
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#66665F] tabular-nums">
                  <span>سعر القطعة: {formatIqd(unitIqd)}</span>
                  <span aria-hidden="true">·</span>
                  <span dir="ltr">
                    {formatUsd(Math.round(unitUsd * quantity * 100) / 100)}
                  </span>
                  {savingsIqd > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#166534] font-semibold">
                        توفير {formatIqd(savingsIqd)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs text-[#991B1B]"
                >
                  {error}
                </div>
              )}

              {/* Loading Skeleton for Colors & Sizes */}
              {loading && !detail ? (
                <div className="space-y-4 py-2">
                  <div className="space-y-2">
                    <div className="h-3.5 w-28 bg-[#ECECE6] rounded" />
                    <div className="flex gap-2">
                      {[1, 2, 3, 4].map((n) => (
                        <div
                          key={n}
                          className="w-11 h-11 rounded-lg bg-[#F1F1EC]"
                        />
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="h-3.5 w-24 bg-[#ECECE6] rounded" />
                    <div className="flex gap-2">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <div
                          key={n}
                          className="w-14 h-10 rounded-lg bg-[#F1F1EC]"
                        />
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* Real SHEIN Color Variants */}
                  {detail && detail.colors.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between text-xs mb-2.5">
                        <span className="font-semibold text-[#0D0D0D]">
                          اللون:{' '}
                          <span className="font-normal text-[#5E5E58]">
                            {activeColor?.name || detail.colors[0].name}
                          </span>
                        </span>
                        <span className="text-[#7A7A73] tabular-nums">
                          {detail.colors.length}{' '}
                          {detail.colors.length === 1 ? 'لون' : 'ألوان'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {detail.colors.map((color) => {
                          const isSelected = color.goodsId === activeGoodsId;
                          return (
                            <button
                              key={color.goodsId}
                              type="button"
                              onClick={() => handleSelectColor(color)}
                              aria-pressed={isSelected}
                              title={color.name}
                              className={`h-11 pl-3 pr-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                                isSelected
                                  ? 'border-[#0D0D0D] bg-[#0D0D0D] text-white'
                                  : 'border-[#DCDCD4] bg-white text-[#2A2A27] hover:border-[#0D0D0D]'
                              }`}
                            >
                              {color.swatchImage || color.mainImage ? (
                                <img
                                  src={color.swatchImage || color.mainImage}
                                  alt={color.name}
                                  referrerPolicy="no-referrer"
                                  className="w-7 h-7 rounded-lg object-cover border border-black/10 shrink-0"
                                />
                              ) : (
                                <span className="w-7 h-7 rounded-lg bg-[#E4E4DC] shrink-0" />
                              )}
                              <span className="whitespace-nowrap max-w-[120px] truncate">
                                {color.name}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Real SHEIN Sizes + Live Measurements */}
                  {detail && detail.sizes.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#0D0D0D]">
                          القياس:{' '}
                          <span className="font-normal text-[#5E5E58]">
                            {selectedSize?.name || detail.sizes[0].name}
                          </span>
                        </span>
                        <span className="text-[#7A7A73]">قياسات شي إن</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {detail.sizes.map((size) => {
                          const isSelected = selectedSize?.id === size.id;
                          return (
                            <button
                              key={size.id}
                              type="button"
                              disabled={!size.inStock}
                              onClick={() => {
                                setSelectedSize(size);
                                setJustAdded(false);
                              }}
                              aria-pressed={isSelected}
                              className={`min-w-12 h-10 px-3.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                                !size.inStock
                                  ? 'border-[#E6E6E0] bg-[#F5F5F0] text-[#A4A49C] line-through cursor-not-allowed'
                                  : isSelected
                                    ? 'border-[#0D0D0D] bg-[#0D0D0D] text-[#FACC15] cursor-pointer'
                                    : 'border-[#DCDCD4] bg-[#F9F9F6] text-[#0D0D0D] hover:border-[#0D0D0D] cursor-pointer'
                              }`}
                            >
                              {size.name}
                            </button>
                          );
                        })}
                      </div>

                      {/* Real CM Measurements for Selected Size */}
                      {selectedSize && selectedSize.measurements.length > 0 && (
                        <div className="bg-[#F7F7F4] border border-[#E6E6E0] rounded-xl px-3.5 py-2.5 text-xs">
                          <div className="flex items-center gap-1.5 font-semibold text-[#0D0D0D] mb-1.5">
                            <Ruler className="w-3.5 h-3.5 text-[#7A7A73]" />
                            <span>أبعاد القياس ({selectedSize.name})</span>
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[#55554E] tabular-nums">
                            {selectedSize.measurements.slice(0, 6).map((m) => (
                              <span key={`${m.label}-${m.value}`}>
                                {m.label}:{' '}
                                <strong className="text-[#0D0D0D] font-semibold">
                                  {m.value}
                                </strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* Quantity Stepper */}
              <div className="flex items-center justify-between gap-4 pt-1">
                <span className="text-xs font-semibold text-[#0D0D0D]">
                  الكمية المطلوبة
                </span>
                <div className="inline-flex items-center border border-[#D4D4CC] rounded-lg bg-[#F9F9F6] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setQuantity((q) => Math.min(99, q + 1));
                      setJustAdded(false);
                    }}
                    aria-label="زيادة الكمية"
                    className="w-10 h-10 flex items-center justify-center text-[#0D0D0D] hover:bg-[#FACC15] transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  <span className="w-10 text-center text-sm font-bold text-[#0D0D0D] tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setQuantity((q) => Math.max(1, q - 1));
                      setJustAdded(false);
                    }}
                    disabled={quantity <= 1}
                    aria-label="تقليل الكمية"
                    className="w-10 h-10 flex items-center justify-center text-[#0D0D0D] hover:bg-[#EAEAE4] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Desktop Primary Add to Fender Cart CTA */}
              <div className="hidden sm:flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleAdd}
                  disabled={loading && !detail}
                  className={`flex-1 h-12 px-6 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                    justAdded
                      ? 'bg-[#0D0D0D] text-[#FACC15]'
                      : 'bg-[#FACC15] hover:bg-[#EAB308] active:bg-[#CA8A04] text-[#0D0D0D]'
                  }`}
                >
                  {justAdded ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>تمت الإضافة إلى سلة فيندر</span>
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-4 h-4" />
                      <span>إضافة إلى سلة فيندر · {formatIqd(lineIqd)}</span>
                    </>
                  )}
                </button>

                {justAdded && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCart();
                    }}
                    className="h-12 px-5 rounded-xl border border-[#0D0D0D] bg-white hover:bg-[#F5F5F0] text-[#0D0D0D] text-sm font-bold whitespace-nowrap transition-colors cursor-pointer"
                  >
                    عرض سلة فيندر
                  </button>
                )}
              </div>

              {/* Real Arabic Product Specifications from SHEIN */}
              {detail && detail.attributes.length > 0 && (
                <div className="pt-4 border-t border-[#ECECE6]">
                  <h3 className="text-xs font-bold text-[#0D0D0D] mb-2.5">
                    مواصفات المنتج من شي إن
                  </h3>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                    {detail.attributes.map((attr) => (
                      <div
                        key={`${attr.name}-${attr.value}`}
                        className="flex flex-col"
                      >
                        <dt className="text-[#7A7A73]">{attr.name}</dt>
                        <dd className="font-medium text-[#0D0D0D] mt-0.5">
                          {attr.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Mobile Bottom CTA Bar */}
        <div className="sm:hidden px-4 py-3 bg-white border-t border-[#E6E6E0] flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleAdd}
            disabled={loading && !detail}
            className={`flex-1 h-12 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
              justAdded
                ? 'bg-[#0D0D0D] text-[#FACC15]'
                : 'bg-[#FACC15] active:bg-[#CA8A04] text-[#0D0D0D]'
            }`}
          >
            {justAdded ? (
              <>
                <Check className="w-4 h-4 shrink-0" />
                <span>تمت الإضافة</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span>إضافة إلى سلة فيندر · {formatIqd(lineIqd)}</span>
              </>
            )}
          </button>

          {justAdded && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCart();
              }}
              className="h-12 px-4 rounded-xl border border-[#0D0D0D] bg-white text-[#0D0D0D] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              عرض السلة
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
