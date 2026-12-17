import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Instagram,
  Link2,
  Loader2,
  ShoppingBag,
  X,
} from 'lucide-react';
import {
  IQD_EXCHANGE_RATE,
  type CartProduct,
  type SheinCartResponse,
} from '../types/cart';
import {
  FENDER_INSTAGRAM_PROFILE_URL,
  buildInstagramDmUrl,
  buildOrderMessage,
  copyTextToClipboard,
  extractCleanLink,
  formatIqd,
  formatUsd,
  sanitizeCartInput,
  toIqd,
} from '../utils/format';
import { ProductRow } from './ProductRow';

const SAMPLE_CART_URL =
  'https://onelink.shein.com/64/6bj9t27ce6gf?shc=2_RhiQWZroVgL';

interface SheinLinkModalProps {
  open: boolean;
  onClose: () => void;
  onImportToFenderCart: (items: CartProduct[], sourceUrl: string) => void;
}

export function SheinLinkModal({
  open,
  onClose,
  onImportToFenderCart,
}: SheinLinkModalProps) {
  const [urlInput, setUrlInput] = useState('');
  const [loadedUrl, setLoadedUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<CartProduct[]>([]);
  const [unavailableItems, setUnavailableItems] = useState<CartProduct[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [copied, setCopied] = useState(false);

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

  const fetchCart = async (targetUrl: string) => {
    const cleaned = extractCleanLink(targetUrl);
    if (!cleaned) {
      setError('يرجى لصق رابط سلة شي إن أولاً.');
      return;
    }

    if (cleaned !== urlInput) {
      setUrlInput(cleaned);
    }

    setLoading(true);
    setError(null);
    setCopied(false);

    try {
      const response = await fetch('/api/shein-cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleaned }),
      });

      const data = (await response.json()) as SheinCartResponse & {
        error?: string;
      };

      if (!response.ok) {
        setError(data.error || 'تعذر قراءة السلة من هذا الرابط.');
        setHasLoaded(false);
        setItems([]);
        setUnavailableItems([]);
        return;
      }

      setItems(data.items || []);
      setUnavailableItems(data.unavailableItems || []);
      setLoadedUrl(cleaned);
      setHasLoaded(true);
    } catch {
      setError('حدث خطأ في الاتصال بالخادم. يرجى المحاولة مرة أخرى.');
      setHasLoaded(false);
    } finally {
      setLoading(false);
    }
  };

  const totals = useMemo(() => {
    const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
    const totalUsd =
      Math.round(
        items.reduce((sum, item) => sum + item.priceUsd * item.quantity, 0) * 100
      ) / 100;
    const totalIqd = toIqd(totalUsd, IQD_EXCHANGE_RATE);
    return { totalCount, totalUsd, totalIqd };
  }, [items]);

  const orderMessage = useMemo(() => {
    if (items.length === 0) return '';
    return buildOrderMessage(
      items,
      loadedUrl || urlInput,
      totals.totalUsd,
      totals.totalIqd
    );
  }, [items, loadedUrl, urlInput, totals.totalUsd, totals.totalIqd]);

  if (!open) return null;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void fetchCart(urlInput);
  };

  const handleUpdateQty = (id: string, delta: number) => {
    setCopied(false);
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              quantity: Math.max(1, Math.min(99, item.quantity + delta)),
            }
          : item
      )
    );
  };

  const handleRemoveItem = (id: string) => {
    setCopied(false);
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleCopyMessage = async () => {
    if (!orderMessage) return;
    const ok = await copyTextToClipboard(orderMessage);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="حاسبة رابط سلة شي إن"
      onClick={onClose}
      className="fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-5 animate-fender-fade"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-[#F6F6F3] rounded-t-2xl sm:rounded-2xl max-h-[90vh] flex flex-col overflow-hidden border border-[#E5E5DF]"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#0D0D0D] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold truncate">
              استيراد وحساب رابط سلة شي إن
            </h2>
            <p className="text-[11px] text-[#B8B8B0] mt-0.5">
              أسعار متجر الإمارات بدقة · 1 دولار = 1,520 د.ع
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق حاسبة رابط شي إن"
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-[#E5E5DF] rounded-2xl p-4 space-y-3"
          >
            <label
              htmlFor="shein-cart-link-input"
              className="block text-xs font-semibold text-[#0D0D0D]"
            >
              لديك رابط سلة جاهز من تطبيق شي إن؟ الصقه هنا:
            </label>
            <div className="relative">
              <Link2
                className="w-4 h-4 text-[#7A7A74] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="shein-cart-link-input"
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(sanitizeCartInput(e.target.value))}
                placeholder="https://onelink.shein.com/..."
                dir="ltr"
                className="w-full h-11 pr-10 pl-10 bg-[#F7F7F4] focus:bg-white border border-[#D8D8D2] rounded-xl text-sm text-[#0D0D0D] placeholder:text-[#999993] focus:outline-none focus:border-[#0D0D0D] text-left"
              />
              {urlInput && (
                <button
                  type="button"
                  onClick={() => {
                    setUrlInput('');
                    setError(null);
                  }}
                  aria-label="مسح الرابط"
                  className="w-9 h-9 flex items-center justify-center text-[#7A7A74] hover:text-[#0D0D0D] absolute left-1 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={loading}
                className="flex-1 h-11 px-4 bg-[#FACC15] hover:bg-[#EAB308] text-[#0D0D0D] text-sm font-bold rounded-xl disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{loading ? 'جاري قراءة السلة...' : 'احسب السلة الآن'}</span>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setUrlInput(SAMPLE_CART_URL);
                  void fetchCart(SAMPLE_CART_URL);
                }}
                className="h-11 px-3.5 rounded-xl border border-[#D8D8D2] bg-white hover:bg-[#F5F5F0] text-xs font-semibold text-[#0D0D0D] whitespace-nowrap transition-colors cursor-pointer"
              >
                رابط مثال
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="px-3.5 py-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs text-[#991B1B]"
              >
                {error}
              </div>
            )}
          </form>

          {!loading && hasLoaded && (
            <>
              {/* Total Summary */}
              <div className="bg-[#0D0D0D] text-white rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs text-[#B8B8B0]">
                      السعر بالدينار العراقي
                    </div>
                    <div className="mt-1 text-2xl font-bold text-[#FACC15] tabular-nums">
                      {formatIqd(totals.totalIqd)}
                    </div>
                  </div>
                  <div className="border-r border-white/15 pr-4">
                    <div className="text-xs text-[#B8B8B0]">
                      بالدولار ({totals.totalCount} قطعة)
                    </div>
                    <div
                      className="mt-1 text-2xl font-bold text-white tabular-nums"
                      dir="ltr"
                    >
                      {formatUsd(totals.totalUsd)}
                    </div>
                  </div>
                </div>

                {items.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onImportToFenderCart(items, loadedUrl || urlInput);
                        onClose();
                      }}
                      className="h-11 px-4 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-[#0D0D0D] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                    >
                      <ShoppingBag className="w-4 h-4 shrink-0" />
                      <span>نقل إلى سلة فيندر</span>
                    </button>

                    <a
                      href={buildInstagramDmUrl(orderMessage)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => void copyTextToClipboard(orderMessage)}
                      className="h-11 px-4 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
                    >
                      <Instagram className="w-4 h-4 text-[#FACC15] shrink-0" />
                      <span>إرسال مباشر لإنستغرام</span>
                    </a>
                  </div>
                )}
              </div>

              {/* Copy Message Option */}
              {items.length > 0 && (
                <div className="flex items-center justify-between gap-2 px-1 text-xs">
                  <button
                    type="button"
                    onClick={handleCopyMessage}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#0D0D0D] hover:underline cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#166534]" />
                        <span>تم نسخ رسالة السلة</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>نسخ رسالة السلة</span>
                      </>
                    )}
                  </button>
                  <a
                    href={FENDER_INSTAGRAM_PROFILE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#5E5E58] hover:text-[#0D0D0D] font-latin"
                    dir="ltr"
                  >
                    @vndr1q
                  </a>
                </div>
              )}

              {/* Itemized List */}
              <div className="bg-white border border-[#E5E5DF] rounded-2xl px-4">
                {items.map((item, idx) => (
                  <ProductRow
                    key={item.id}
                    item={item}
                    index={idx}
                    exchangeRate={IQD_EXCHANGE_RATE}
                    onUpdateQty={handleUpdateQty}
                    onRemove={handleRemoveItem}
                  />
                ))}
                {unavailableItems.length > 0 && (
                  <div className="py-3 border-t border-[#ECECE6]">
                    <p className="text-xs font-semibold text-[#7A7A74] mb-1">
                      منتجات غير متوفرة ({unavailableItems.length})
                    </p>
                    {unavailableItems.map((item, idx) => (
                      <ProductRow
                        key={item.id}
                        item={item}
                        index={idx}
                        exchangeRate={IQD_EXCHANGE_RATE}
                      />
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
