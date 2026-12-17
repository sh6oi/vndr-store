import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Instagram,
  Link2,
  Minus,
  Plus,
  ShoppingBag,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { PROMO_CODES } from '../data/catalog';
import type { FenderCartItem } from '../types/store';
import {
  FENDER_INSTAGRAM_PROFILE_URL,
  buildFenderOrderMessage,
  buildInstagramDmUrl,
  calculateFenderCartSummary,
  copyTextToClipboard,
  formatIqd,
  formatUsd,
  toIqd,
} from '../utils/format';

interface FenderCartDrawerProps {
  open: boolean;
  items: FenderCartItem[];
  importedSheinUrl: string | null;
  onClose: () => void;
  onUpdateQty: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onClearCart: () => void;
  onOpenSheinImporter: () => void;
}

export function FenderCartDrawer({
  open,
  items,
  importedSheinUrl,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOpenSheinImporter,
}: FenderCartDrawerProps) {
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string>('');
  const [sharingLink, setSharingLink] = useState(false);
  const [showMessagePreview, setShowMessagePreview] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [orderSentNotice, setOrderSentNotice] = useState(false);

  const promoPercent = appliedPromo ? PROMO_CODES[appliedPromo]?.percent ?? 0 : 0;

  const summary = useMemo(
    () => calculateFenderCartSummary(items, promoPercent),
    [items, promoPercent]
  );

  // Lock body scroll & listen for Escape when drawer is open
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  // Automatically generate a live shareable Fender Cart link whenever cart updates while open
  useEffect(() => {
    if (!open || items.length === 0) {
      setShareUrl('');
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSharingLink(true);
      try {
        const res = await fetch('/api/fender-cart/share', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: items.map((item) => ({
              sku: item.sku,
              name: item.name,
              colorName: item.colorName,
              size: item.size,
              quantity: item.quantity,
              priceUsd: item.priceUsd,
              originalPriceUsd: item.originalPriceUsd,
              image: item.image,
              source: item.source,
            })),
            importedSheinUrl,
            promoCode: appliedPromo,
            promoDiscountPercent: promoPercent,
          }),
        });
        if (!res.ok) throw new Error('share_failed');
        const data = (await res.json()) as { shareId?: string };
        if (!cancelled && data.shareId && typeof window !== 'undefined') {
          setShareUrl(`${window.location.origin}/c/${data.shareId}`);
        }
      } catch {
        if (!cancelled && typeof window !== 'undefined') {
          setShareUrl(window.location.origin);
        }
      } finally {
        if (!cancelled) setSharingLink(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, items, importedSheinUrl, appliedPromo, promoPercent]);

  const effectiveShareUrl =
    shareUrl || (typeof window !== 'undefined' ? window.location.origin : '');

  const orderMessage = useMemo(() => {
    if (items.length === 0) return '';
    return buildFenderOrderMessage({
      items,
      summary,
      shareUrl: effectiveShareUrl,
      importedSheinUrl,
      promoCode: appliedPromo,
    });
  }, [items, summary, effectiveShareUrl, importedSheinUrl, appliedPromo]);

  const instagramDmHref = useMemo(
    () => buildInstagramDmUrl(orderMessage),
    [orderMessage]
  );

  if (!open) return null;

  const handleApplyPromo = (e: FormEvent) => {
    e.preventDefault();
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    if (PROMO_CODES[code]) {
      setAppliedPromo(code);
      setPromoError(null);
      setPromoInput('');
    } else {
      setPromoError('الكود غير صحيح. يمكنك تجربة FENDER10 للحصول على خصم إضافي 10%.');
    }
  };

  const handleCopyMessage = async () => {
    if (!orderMessage) return;
    const ok = await copyTextToClipboard(orderMessage);
    if (ok) {
      setCopiedMessage(true);
      window.setTimeout(() => setCopiedMessage(false), 2600);
    }
  };

  const handleInstagramOrderClick = () => {
    if (!orderMessage) return;
    void copyTextToClipboard(orderMessage);
    setCopiedMessage(true);
    setOrderSentNotice(true);
    window.setTimeout(() => setCopiedMessage(false), 3500);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="سلة فيندر"
      onClick={onClose}
      className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] flex justify-end animate-fender-fade"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[#F7F7F4] h-full flex flex-col border-r border-[#E4E4DE]"
      >
        {/* Drawer Header */}
        <div className="px-5 py-4 bg-[#0D0D0D] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShoppingBag className="w-5 h-5 text-[#FACC15] shrink-0" />
            <h2 className="text-base font-bold truncate">سلة فيندر</h2>
            <span className="text-xs text-[#B8B8B0] tabular-nums whitespace-nowrap">
              ({summary.totalCount}{' '}
              {summary.totalCount === 1 ? 'قطعة' : 'قطع'})
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClearCart();
                  setAppliedPromo(null);
                  setOrderSentNotice(false);
                }}
                className="text-xs text-[#B8B8B0] hover:text-white px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                إفراغ
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق السلة"
              className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Cart Body */}
        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-12">
            <div className="w-16 h-16 rounded-2xl bg-white border border-[#E5E5DF] flex items-center justify-center mb-4">
              <ShoppingBag className="w-7 h-7 text-[#8A8A82]" />
            </div>
            <h3 className="text-base font-bold text-[#0D0D0D]">
              سلة فيندر فارغة حالياً
            </h3>
            <p className="mt-2 text-xs sm:text-sm text-[#5E5E58] max-w-xs leading-relaxed">
              تصفح آلاف منتجات شي إن واختر اللون والقياس لإضافتها، أو استورد سلتك
              مباشرةً عبر رابط مشاركة شي إن.
            </p>
            <div className="mt-6 flex flex-col sm:flex-row items-center gap-2.5 w-full max-w-xs">
              <button
                type="button"
                onClick={onClose}
                className="w-full h-11 px-4 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-[#0D0D0D] text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
              >
                تصفح المنتجات
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSheinImporter();
                }}
                className="w-full h-11 px-4 rounded-xl bg-[#0D0D0D] hover:bg-[#242420] text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                لصق رابط شي إن
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
              {/* Itemized Products */}
              <div className="bg-white border border-[#E6E6E0] rounded-2xl divide-y divide-[#EFEFE9] px-4">
                {items.map((item) => {
                  const lineSaleIqd = toIqd(
                    Math.round(item.priceUsd * item.quantity * 100) / 100
                  );
                  const lineOrigIqd = item.originalPriceUsd
                    ? toIqd(
                        Math.round(
                          item.originalPriceUsd * item.quantity * 100
                        ) / 100
                      )
                    : null;

                  return (
                    <div key={item.key} className="py-3.5 flex items-start gap-3">
                      <div className="w-16 h-20 rounded-xl overflow-hidden bg-[#F1F1EC] border border-[#E6E6E0] shrink-0 flex items-center justify-center">
                        {item.image ? (
                          <img
                            src={item.image}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ShoppingBag className="w-5 h-5 text-[#9A9A92]" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-semibold text-[#0D0D0D] leading-snug line-clamp-2">
                          {item.name}
                        </p>

                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#66665F]">
                          {item.colorName && (
                            <span className="inline-flex items-center gap-1">
                              {item.colorSwatch && (
                                <img
                                  src={item.colorSwatch}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-3.5 h-3.5 rounded-full object-cover border border-black/15"
                                />
                              )}
                              {item.colorName}
                            </span>
                          )}
                          {item.colorName && item.size && (
                            <span aria-hidden="true">·</span>
                          )}
                          {item.size && <span>القياس: {item.size}</span>}
                          {item.sku && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-latin" dir="ltr">
                                {item.sku}
                              </span>
                            </>
                          )}
                        </div>

                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-[#0D0D0D] tabular-nums">
                              {formatIqd(lineSaleIqd)}
                            </div>
                            {lineOrigIqd && lineOrigIqd > lineSaleIqd && (
                              <div className="text-[11px] text-[#8E8E86] line-through tabular-nums">
                                {formatIqd(lineOrigIqd)}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <div className="inline-flex items-center border border-[#DCDCD4] rounded-lg bg-[#F9F9F6] overflow-hidden">
                              <button
                                type="button"
                                onClick={() => onUpdateQty(item.key, 1)}
                                aria-label="زيادة الكمية"
                                className="w-8 h-8 flex items-center justify-center text-[#0D0D0D] hover:bg-[#FACC15] transition-colors cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-7 text-center text-xs font-bold text-[#0D0D0D] tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => onUpdateQty(item.key, -1)}
                                disabled={item.quantity <= 1}
                                aria-label="تقليل الكمية"
                                className="w-8 h-8 flex items-center justify-center text-[#0D0D0D] hover:bg-[#ECECE6] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => onRemoveItem(item.key)}
                              aria-label="حذف المنتج"
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#7A7A73] hover:text-[#B91C1C] hover:bg-[#FEE2E2] transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Promo Code Module */}
              <div className="bg-white border border-[#E6E6E0] rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0D0D0D] inline-flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-[#7A7A73]" />
                    كود خصم إضافي
                  </span>
                  {!appliedPromo && (
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedPromo('FENDER10');
                        setPromoError(null);
                      }}
                      className="text-[#0D0D0D] font-semibold underline decoration-[#EAB308] underline-offset-4 hover:text-[#444440] cursor-pointer"
                    >
                      تطبيق FENDER10 (-10%)
                    </button>
                  )}
                </div>

                {appliedPromo ? (
                  <div className="flex items-center justify-between bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl px-3.5 py-2.5 text-xs">
                    <div className="text-[#166534] font-semibold">
                      تم تفعيل الكود{' '}
                      <span className="font-latin font-bold">{appliedPromo}</span>{' '}
                      — {PROMO_CODES[appliedPromo]?.label}
                    </div>
                    <button
                      type="button"
                      onClick={() => setAppliedPromo(null)}
                      className="text-[#166534] hover:underline font-medium shrink-0 mr-2 cursor-pointer"
                    >
                      إزالة
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleApplyPromo} className="flex gap-2">
                    <input
                      type="text"
                      value={promoInput}
                      onChange={(e) => {
                        setPromoInput(e.target.value);
                        setPromoError(null);
                      }}
                      placeholder="أدخل كود الخصم (مثال: FENDER10)"
                      dir="ltr"
                      className="flex-1 h-10 px-3 bg-[#F7F7F4] border border-[#D8D8D0] rounded-xl text-xs text-[#0D0D0D] placeholder:text-[#96968E] focus:outline-none focus:border-[#0D0D0D] text-left font-latin uppercase"
                    />
                    <button
                      type="submit"
                      className="h-10 px-4 rounded-xl bg-[#0D0D0D] hover:bg-[#242420] text-white text-xs font-bold whitespace-nowrap transition-colors cursor-pointer"
                    >
                      تطبيق
                    </button>
                  </form>
                )}

                {promoError && (
                  <p className="text-xs text-[#B91C1C]">{promoError}</p>
                )}
              </div>

              {/* Price & Discount Breakdown Card */}
              <div className="bg-[#0D0D0D] text-white rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between text-xs text-[#B8B8B0]">
                  <span>عدد القطع الإجمالي</span>
                  <span className="font-semibold text-white tabular-nums">
                    {summary.totalCount}{' '}
                    {summary.totalCount === 1 ? 'قطعة' : 'قطع'}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs text-[#B8B8B0]">
                  <span>السعر الأصلي قبل الخصم</span>
                  <span className="tabular-nums text-[#E4E4DE]">
                    {formatIqd(summary.originalSubtotalIqd)}
                  </span>
                </div>

                {summary.productDiscountIqd > 0 && (
                  <div className="flex items-center justify-between text-xs text-[#B8B8B0]">
                    <span>خصم عروض شي إن</span>
                    <span className="tabular-nums text-[#86EFAC] font-semibold">
                      -{formatIqd(summary.productDiscountIqd)}
                    </span>
                  </div>
                )}

                {summary.promoDiscountIqd > 0 && (
                  <div className="flex items-center justify-between text-xs text-[#B8B8B0]">
                    <span>خصم الكود ({appliedPromo})</span>
                    <span className="tabular-nums text-[#86EFAC] font-semibold">
                      -{formatIqd(summary.promoDiscountIqd)}
                    </span>
                  </div>
                )}

                <div className="pt-3 border-t border-white/15 flex items-baseline justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#B8B8B0]">
                      السعر النهائي بعد الخصم
                    </div>
                    {summary.totalSavingsIqd > 0 && (
                      <div className="mt-0.5 text-[11px] text-[#86EFAC] tabular-nums">
                        وفّرت {formatIqd(summary.totalSavingsIqd)} ({summary.savingsPercent}%)
                      </div>
                    )}
                  </div>
                  <div className="text-left">
                    <div className="text-xl sm:text-2xl font-bold text-[#FACC15] tabular-nums">
                      {formatIqd(summary.finalIqd)}
                    </div>
                    <div
                      className="text-[11px] text-[#A8A8A0] tabular-nums"
                      dir="ltr"
                    >
                      {formatUsd(summary.finalUsd)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Live Order Message Preview */}
              <div className="bg-white border border-[#E6E6E0] rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowMessagePreview((v) => !v)}
                  className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-[#0D0D0D] hover:bg-[#F9F9F6] transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Link2 className="w-3.5 h-3.5 text-[#7A7A73]" />
                    <span>
                      معاينة رسالة الطلب ورابط السلة
                      {sharingLink ? ' (جاري التحديث...)' : ''}
                    </span>
                  </span>
                  {showMessagePreview ? (
                    <ChevronUp className="w-4 h-4 text-[#7A7A73]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#7A7A73]" />
                  )}
                </button>

                {showMessagePreview && (
                  <div className="px-4 pb-4 space-y-2.5 border-t border-[#EFEFE9] pt-3">
                    <pre className="bg-[#F7F7F4] border border-[#E6E6E0] rounded-xl p-3 text-[11.5px] leading-relaxed text-[#1A1A18] whitespace-pre-wrap break-words max-h-48 overflow-y-auto font-sans">
                      {orderMessage}
                    </pre>
                    <button
                      type="button"
                      onClick={handleCopyMessage}
                      className="w-full h-9 px-3 rounded-lg border border-[#D8D8D0] bg-white hover:bg-[#F5F5F0] text-xs font-semibold text-[#0D0D0D] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {copiedMessage ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#166534]" />
                          <span>تم نسخ الرسالة الكاملة</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>نسخ الرسالة الكاملة</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {orderSentNotice && (
                <div
                  role="status"
                  className="bg-[#FEFCE8] border border-[#FDE047] rounded-2xl p-3.5 text-xs text-[#422006] leading-relaxed space-y-2"
                >
                  <p className="font-bold text-[#0D0D0D]">
                    تم نسخ رسالة الطلب تلقائياً وفتح محادثة إنستغرام (@vndr1q)
                  </p>
                  <p>
                    ستظهر الرسالة الجاهزة (رابط السلة، عدد القطع، والسعر بعد
                    الخصم) مباشرة في المحادثة. إذا لم تُملأ تلقائياً في جهازك،
                    فقط اضغط <span className="font-bold">لصق (Paste)</span>{' '}
                    وأرسلها فوراً.
                  </p>
                  <div className="flex items-center gap-3 pt-0.5">
                    <button
                      type="button"
                      onClick={handleCopyMessage}
                      className="font-bold underline underline-offset-4 text-[#0D0D0D] cursor-pointer"
                    >
                      {copiedMessage ? 'تم النسخ مجدداً' : 'نسخ الرسالة مجدداً'}
                    </button>
                    <a
                      href={FENDER_INSTAGRAM_PROFILE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold underline underline-offset-4 text-[#0D0D0D]"
                    >
                      فتح صفحة @vndr1q
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Bottom Checkout CTA */}
            <div className="p-4 sm:p-5 bg-white border-t border-[#E6E6E0] space-y-2.5 shrink-0">
              <a
                href={instagramDmHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleInstagramOrderClick}
                className="w-full h-12 px-5 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] active:bg-[#CA8A04] text-[#0D0D0D] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Instagram className="w-4 h-4 shrink-0" />
                <span>مراسلتنا لتثبيت الطلب</span>
              </a>
              <p className="text-[11px] text-center text-[#6B6B64]">
                يأخذك مباشرةً إلى إنستغرام متجر فيندر (
                <span dir="ltr" className="font-latin font-semibold text-[#0D0D0D]">
                  @vndr1q
                </span>
                ) مع تجهيز ونسخ رسالة الطلب ورابط السلة تلقائياً
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
