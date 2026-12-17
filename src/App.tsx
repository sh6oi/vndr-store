import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  Check,
  Instagram,
  Link2,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { DEFAULT_DEPARTMENTS } from './data/catalog';
import type { CartProduct } from './types/cart';
import type {
  ChannelTab,
  FenderCartItem,
  LiveSheinProduct,
  SharedFenderCartRecord,
} from './types/store';
import { FENDER_INSTAGRAM_PROFILE_URL, formatIqd } from './utils/format';
import { SplashScreen } from './components/SplashScreen';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { FenderCartDrawer } from './components/FenderCartDrawer';
import { SheinLinkModal } from './components/SheinLinkModal';
import { SharedCartViewer } from './components/SharedCartViewer';

const CART_STORAGE_KEY = 'fender_store_cart_v2';
const TUTORIAL_VIDEO_URL = '/assets/aistudio/Untitled_design_48b61ad0.mp4';

type SortMode = 'default' | 'price-asc' | 'price-desc' | 'discount';

function loadSavedCart(): FenderCartItem[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FenderCartItem[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);

  // Live SHEIN channels & trends
  const [departments, setDepartments] =
    useState<ChannelTab[]>(DEFAULT_DEPARTMENTS);
  const [trends, setTrends] = useState<ChannelTab[]>([]);
  const [activeChannel, setActiveChannel] = useState<string>('all');

  // Live SHEIN infinite product stream
  const [products, setProducts] = useState<LiveSheinProduct[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Live Search state
  const [searchInput, setSearchInput] = useState('');
  const [activeSearchQuery, setActiveSearchQuery] = useState('');
  const [searchSuggestions, setSearchSuggestions] = useState<string[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('default');

  // Modals & Cart
  const [selectedProduct, setSelectedProduct] =
    useState<LiveSheinProduct | null>(null);
  const [cartItems, setCartItems] = useState<FenderCartItem[]>(loadSavedCart);
  const [importedSheinUrl, setImportedSheinUrl] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [sheinModalOpen, setSheinModalOpen] = useState(false);
  const [showTutorialVideo, setShowTutorialVideo] = useState(false);
  const [addedToast, setAddedToast] = useState<string | null>(null);

  // Shared Fender Cart Viewer (?cart=FN...)
  const [sharedRecord, setSharedRecord] =
    useState<SharedFenderCartRecord | null>(null);
  const [sharedLoading, setSharedLoading] = useState(false);
  const [sharedError, setSharedError] = useState<string | null>(null);

  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const requestIdRef = useRef(0);

  // Persist cart in localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    } catch {
      // Ignore storage errors
    }
  }, [cartItems]);

  // Fetch official SHEIN departments + live Arabic trend collections
  useEffect(() => {
    fetch('/api/shein/channels')
      .then((res) => res.json())
      .then(
        (data: { departments?: ChannelTab[]; trends?: ChannelTab[] }) => {
          if (Array.isArray(data.departments) && data.departments.length > 0) {
            setDepartments(data.departments);
          }
          if (Array.isArray(data.trends)) {
            setTrends(data.trends);
          }
        }
      )
      .catch(() => {
        // Keep defaults
      });
  }, []);

  // Load live SHEIN catalog page (strictly deduplicated by goodsId)
  const fetchChannelPage = useCallback(
    async (channel: string, targetPage: number, replace: boolean) => {
      const reqId = ++requestIdRef.current;
      if (replace) {
        setLoadingInitial(true);
        setCatalogError(null);
      } else {
        setLoadingMore(true);
      }

      try {
        const res = await fetch(
          `/api/shein/catalog?channel=${encodeURIComponent(channel)}&page=${targetPage}`
        );
        const data = (await res.json()) as {
          items?: LiveSheinProduct[];
          hasMore?: boolean;
          error?: string;
        };

        if (reqId !== requestIdRef.current) return;

        if (!res.ok) {
          throw new Error(
            data.error || 'تعذر الاتصال بكتالوج شي إن حالياً. حاول مجدداً.'
          );
        }

        const incoming = Array.isArray(data.items) ? data.items : [];

        setProducts((prev) => {
          if (replace) return incoming;
          const seen = new Set(prev.map((item) => item.goodsId));
          const uniqueNext = incoming.filter((item) => !seen.has(item.goodsId));
          return [...prev, ...uniqueNext];
        });

        setPage(targetPage);
        setHasMore(Boolean(data.hasMore) && incoming.length > 0);
      } catch (err: unknown) {
        if (reqId !== requestIdRef.current) return;
        setCatalogError(
          err instanceof Error
            ? err.message
            : 'تعذر تحميل المنتجات من شي إن حالياً.'
        );
      } finally {
        if (reqId === requestIdRef.current) {
          setLoadingInitial(false);
          setLoadingMore(false);
        }
      }
    },
    []
  );

  // Trigger catalog load when activeChannel changes (and not in search mode)
  useEffect(() => {
    if (activeSearchQuery) return;
    void fetchChannelPage(activeChannel, 1, true);
  }, [activeChannel, activeSearchQuery, fetchChannelPage]);

  // Smooth infinite scroll loading as the user browses down
  useEffect(() => {
    if (
      activeSearchQuery ||
      !hasMore ||
      loadingInitial ||
      loadingMore ||
      products.length === 0
    ) {
      return;
    }

    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void fetchChannelPage(activeChannel, page + 1, false);
        }
      },
      { rootMargin: '600px 0px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    activeChannel,
    activeSearchQuery,
    fetchChannelPage,
    hasMore,
    loadingInitial,
    loadingMore,
    page,
    products.length,
  ]);

  // Detect shared Fender cart query parameter (?cart=FNXXXXXX)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get('cart')?.trim();
    if (!shareId) return;

    setSharedLoading(true);
    setSharedError(null);
    fetch(`/api/fender-cart/${encodeURIComponent(shareId)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'تعذر تحميل السلة المشاركة.');
        }
        setSharedRecord(data as SharedFenderCartRecord);
      })
      .catch((err: unknown) => {
        setSharedError(
          err instanceof Error ? err.message : 'تعذر تحميل السلة المشاركة.'
        );
      })
      .finally(() => {
        setSharedLoading(false);
      });
  }, []);

  // Close tutorial video on Escape
  useEffect(() => {
    if (!showTutorialVideo) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowTutorialVideo(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showTutorialVideo]);

  const handleSplashFinish = useCallback(() => {
    setShowSplash(false);
  }, []);

  const runLiveSearch = async (queryText: string) => {
    const clean = queryText.trim();
    if (!clean) {
      setActiveSearchQuery('');
      setSearchSuggestions([]);
      return;
    }

    const reqId = ++requestIdRef.current;
    setActiveSearchQuery(clean);
    setSearchInput(clean);
    setSearchLoading(true);
    setCatalogError(null);
    setHasMore(false);

    try {
      const res = await fetch(
        `/api/shein/search?q=${encodeURIComponent(clean)}`
      );
      const data = (await res.json()) as {
        items?: LiveSheinProduct[];
        suggestions?: string[];
        error?: string;
      };
      if (reqId !== requestIdRef.current) return;
      if (!res.ok) {
        throw new Error(data.error || 'تعذر البحث في منتجات شي إن حالياً.');
      }
      setProducts(Array.isArray(data.items) ? data.items : []);
      setSearchSuggestions(
        Array.isArray(data.suggestions) ? data.suggestions : []
      );
    } catch (err: unknown) {
      if (reqId !== requestIdRef.current) return;
      setCatalogError(
        err instanceof Error ? err.message : 'تعذر البحث حالياً.'
      );
      setProducts([]);
    } finally {
      if (reqId === requestIdRef.current) {
        setSearchLoading(false);
      }
    }
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runLiveSearch(searchInput);
  };

  const clearSearch = () => {
    setSearchInput('');
    setActiveSearchQuery('');
    setSearchSuggestions([]);
  };

  const selectChannel = (channelId: string) => {
    setActiveSearchQuery('');
    setSearchInput('');
    setSearchSuggestions([]);
    setActiveChannel(channelId);
    setSortMode('default');
  };

  const displayedProducts = useMemo(() => {
    if (sortMode === 'price-asc') {
      return [...products].sort((a, b) => a.priceUsd - b.priceUsd);
    }
    if (sortMode === 'price-desc') {
      return [...products].sort((a, b) => b.priceUsd - a.priceUsd);
    }
    if (sortMode === 'discount') {
      return [...products].sort(
        (a, b) => b.discountPercent - a.discountPercent
      );
    }
    return products;
  }, [products, sortMode]);

  const totalCartPieces = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const triggerToast = (message: string) => {
    setAddedToast(message);
    window.setTimeout(() => {
      setAddedToast((current) => (current === message ? null : current));
    }, 3200);
  };

  const handleAddToCart = (payload: {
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
  }) => {
    const itemKey = `${payload.goodsId}|${payload.colorName}|${payload.size}`;
    setCartItems((prev) => {
      const existing = prev.find((item) => item.key === itemKey);
      if (existing) {
        return prev.map((item) =>
          item.key === itemKey
            ? {
                ...item,
                quantity: Math.min(99, item.quantity + payload.quantity),
              }
            : item
        );
      }
      const nextItem: FenderCartItem = {
        key: itemKey,
        productId: payload.goodsId,
        goodsId: payload.goodsId,
        sku: payload.sku,
        name: payload.name,
        subBrand: payload.subBrand,
        colorName: payload.colorName,
        colorSwatch: payload.colorSwatch,
        size: payload.size,
        priceUsd: payload.priceUsd,
        originalPriceUsd: payload.originalPriceUsd,
        quantity: payload.quantity,
        image: payload.image,
        source: 'store',
        productUrl: payload.productUrl,
      };
      return [nextItem, ...prev];
    });
    triggerToast(`تمت إضافة "${payload.name.slice(0, 34)}..." إلى سلة فيندر`);
  };

  const handleImportSheinItems = (
    sheinItems: CartProduct[],
    sourceUrl: string
  ) => {
    setImportedSheinUrl(sourceUrl);
    setCartItems((prev) => {
      const next = [...prev];
      for (const item of sheinItems) {
        const key = `shein|${item.id}|${item.variant}`;
        const existingIdx = next.findIndex((c) => c.key === key);
        if (existingIdx >= 0) {
          next[existingIdx] = {
            ...next[existingIdx],
            quantity: Math.min(99, next[existingIdx].quantity + item.quantity),
          };
        } else {
          next.unshift({
            key,
            productId: item.id,
            sku: item.skuCode || item.goodsId,
            goodsId: item.goodsId,
            name: item.name,
            subBrand: 'SHEIN',
            colorName: item.variant || 'قياسي',
            size: '',
            priceUsd: item.priceUsd,
            originalPriceUsd: item.originalPriceUsd,
            quantity: item.quantity,
            image: item.image,
            source: 'shein-link',
            productUrl: item.productUrl,
          });
        }
      }
      return next;
    });
    setCartOpen(true);
  };

  const handleUpdateCartQty = (key: string, delta: number) => {
    setCartItems((prev) =>
      prev.map((item) =>
        item.key === key
          ? {
              ...item,
              quantity: Math.max(1, Math.min(99, item.quantity + delta)),
            }
          : item
      )
    );
  };

  const handleRemoveCartItem = (key: string) => {
    setCartItems((prev) => prev.filter((item) => item.key !== key));
  };

  const handleLoadSharedRecordIntoCart = (record: SharedFenderCartRecord) => {
    const mapped: FenderCartItem[] = record.items.map((item, idx) => ({
      key: `shared-${record.shareId}-${idx}-${item.sku}`,
      productId: item.sku || `shared-${idx}`,
      sku: item.sku,
      name: item.name,
      subBrand: 'SHEIN',
      colorName: item.colorName,
      size: item.size,
      priceUsd: item.priceUsd,
      originalPriceUsd: item.originalPriceUsd,
      quantity: item.quantity,
      image: item.image,
      source: item.source,
    }));
    setCartItems(mapped);
    if (record.importedSheinUrl) {
      setImportedSheinUrl(record.importedSheinUrl);
    }
    setSharedRecord(null);
    setCartOpen(true);
    window.history.replaceState({}, '', '/');
  };

  const closeSharedViewer = () => {
    setSharedRecord(null);
    setSharedError(null);
    setSharedLoading(false);
    if (window.location.search.includes('cart=')) {
      window.history.replaceState({}, '', '/');
    }
  };

  const activeChannelLabel = useMemo(() => {
    if (activeSearchQuery) return `نتائج البحث: ${activeSearchQuery}`;
    const found =
      departments.find((d) => d.id === activeChannel) ||
      trends.find((t) => t.id === activeChannel);
    return found?.label || 'جميع منتجات شي إن';
  }, [activeChannel, activeSearchQuery, departments, trends]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F6F3] text-[#0D0D0D]">
      {/* 3.5-Second Fender Store Branded Splash Screen */}
      {showSplash && (
        <SplashScreen durationMs={3500} onFinish={handleSplashFinish} />
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#0D0D0D] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              selectChannel('all');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] rounded-lg"
          >
            <span
              aria-hidden="true"
              className="w-8 h-8 rounded-lg bg-[#FACC15] text-[#0D0D0D] font-bold text-base flex items-center justify-center shrink-0"
            >
              ف
            </span>
            <span className="text-base font-bold tracking-tight text-white">
              متجر فيندر
            </span>
          </button>

          {/* Zone 2: 5 Concise Single-Line Navigation Links */}
          <nav
            aria-label="أقسام المتجر الرئيسية"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#D4D4CE]"
          >
            {departments.slice(0, 4).map((dept) => {
              const isActive = !activeSearchQuery && activeChannel === dept.id;
              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => selectChannel(dept.id)}
                  className={`hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 cursor-pointer ${
                    isActive ? 'text-[#FACC15] border-b border-[#FACC15]' : ''
                  }`}
                >
                  {dept.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSheinModalOpen(true)}
              className="hover:text-[#FACC15] transition-colors whitespace-nowrap shrink-0 pb-0.5 cursor-pointer"
            >
              حاسبة رابط شي إن
            </button>
          </nav>

          {/* Zone 3: Single Primary Action (Fender Cart) */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="h-10 px-4 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-[#0D0D0D] text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span>سلة فيندر</span>
              {totalCartPieces > 0 && (
                <span className="min-w-5 h-5 px-1.5 rounded-md bg-[#0D0D0D] text-[#FACC15] text-[11px] font-bold inline-flex items-center justify-center tabular-nums">
                  {totalCartPieces}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Section 1: Compact SHEIN-Style Storefront Search & Department Hub */}
        <section
          aria-label="البحث وأقسام شي إن"
          className="bg-white border-b border-[#E5E5DF]"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-3.5">
            {/* Search Bar + Quick Actions */}
            <div className="flex flex-col md:flex-row md:items-center gap-3">
              <form
                onSubmit={handleSearchSubmit}
                className="relative flex-1 flex items-center gap-2"
              >
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-[#7A7A73] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="ابحث في منتجات شي إن الحقيقية (فستان، جاكيت، حقيبة، مكياج، أو الصق رابط منتج)..."
                    aria-label="البحث في منتجات شي إن"
                    className="w-full h-11 pr-10 pl-9 bg-[#F6F6F2] focus:bg-white border border-[#DCDCD4] rounded-xl text-xs sm:text-sm text-[#0D0D0D] placeholder:text-[#8A8A82] focus:outline-none focus:border-[#0D0D0D] transition-colors"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={clearSearch}
                      aria-label="مسح البحث"
                      className="w-8 h-8 flex items-center justify-center text-[#7A7A73] hover:text-[#0D0D0D] absolute left-1 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={searchLoading}
                  className="h-11 px-5 rounded-xl bg-[#0D0D0D] hover:bg-[#262622] text-white text-xs sm:text-sm font-bold whitespace-nowrap transition-colors shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {searchLoading ? 'جاري البحث...' : 'بحث'}
                </button>
              </form>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSheinModalOpen(true)}
                  className="flex-1 md:flex-none h-11 px-4 rounded-xl border border-[#D4D4CC] bg-[#F8F8F5] hover:border-[#0D0D0D] text-[#0D0D0D] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5 text-[#55554E]" />
                  <span>لصق رابط سلة شي إن</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowTutorialVideo(true)}
                  className="h-11 px-3.5 rounded-xl border border-[#D4D4CC] bg-white hover:border-[#0D0D0D] text-[#0D0D0D] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-[#FACC15] text-[#0D0D0D]" />
                  <span>طريقة الطلب</span>
                </button>
              </div>
            </div>

            {/* Official SHEIN Departments Strip */}
            <div
              role="tablist"
              aria-label="أقسام شي إن الرئيسية"
              className="flex items-center gap-2 overflow-x-auto pb-0.5"
            >
              {departments.map((dept) => {
                const isActive = !activeSearchQuery && activeChannel === dept.id;
                return (
                  <button
                    key={dept.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => selectChannel(dept.id)}
                    className={`h-9 px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#0D0D0D] text-[#FACC15]'
                        : 'bg-[#F5F5F0] hover:bg-[#EAEAE3] text-[#2A2A27]'
                    }`}
                  >
                    {dept.label}
                  </button>
                );
              })}
            </div>

            {/* Live SHEIN Trending Collections Strip */}
            {trends.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pt-0.5 pb-0.5 border-t border-[#F0F0EA]">
                <span className="text-[11px] font-semibold text-[#7A7A73] whitespace-nowrap shrink-0 pl-1">
                  ترندات شي إن الآن:
                </span>
                {trends.slice(0, 14).map((trend) => {
                  const isActive =
                    !activeSearchQuery && activeChannel === trend.id;
                  return (
                    <button
                      key={trend.id}
                      type="button"
                      onClick={() => selectChannel(trend.id)}
                      className={`h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#FACC15] text-[#0D0D0D] font-bold'
                          : 'text-[#4F4F48] hover:text-[#0D0D0D] hover:bg-[#F3F3EE]'
                      }`}
                    >
                      {trend.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Section 2: Live Infinite Real SHEIN Product Grid */}
        <section
          aria-label="منتجات شي إن الحقيقية بالدينار العراقي"
          className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5"
        >
          {/* Active Collection Header + Sort */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#0D0D0D] text-balance">
                {activeChannelLabel}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#66665F] tabular-nums">
                <span>منتجات شي إن الأصلية بالصور والقياسات الحقيقية</span>
                <span aria-hidden="true">·</span>
                <span>الأسعار بالدينار العراقي (1$ = {formatIqd(1520)})</span>
                {displayedProducts.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      تم تحميل {displayedProducts.length.toLocaleString('en-US')}{' '}
                      منتج
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeSearchQuery && (
                <button
                  type="button"
                  onClick={clearSearch}
                  className="h-10 px-3.5 rounded-xl border border-[#D4D4CC] bg-white hover:border-[#0D0D0D] text-xs font-semibold text-[#0D0D0D] whitespace-nowrap cursor-pointer"
                >
                  العودة للكتالوج
                </button>
              )}

              <div className="relative">
                <SlidersHorizontal
                  className="w-3.5 h-3.5 text-[#7A7A73] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  aria-label="ترتيب المنتجات"
                  className="h-10 pr-8 pl-4 bg-white border border-[#DCDCD4] rounded-xl text-xs font-medium text-[#0D0D0D] focus:outline-none focus:border-[#0D0D0D] cursor-pointer"
                >
                  <option value="default">موصى به من شي إن</option>
                  <option value="discount">أكبر نسبة خصم</option>
                  <option value="price-asc">السعر: من الأقل إلى الأعلى</option>
                  <option value="price-desc">السعر: من الأعلى إلى الأقل</option>
                </select>
              </div>
            </div>
          </div>

          {/* Search Suggestions from SHEIN */}
          {activeSearchQuery && searchSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[#7A7A73]">اقتراحات شي إن:</span>
              {searchSuggestions.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => void runLiveSearch(kw)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#E4E4DC] hover:border-[#0D0D0D] text-[#0D0D0D] transition-colors cursor-pointer"
                >
                  {kw}
                </button>
              ))}
            </div>
          )}

          {/* Error State */}
          {catalogError && !loadingInitial && !searchLoading && (
            <div
              role="alert"
              className="bg-white border border-[#FECACA] rounded-2xl p-6 text-center space-y-3"
            >
              <p className="text-sm font-semibold text-[#991B1B]">
                {catalogError}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (activeSearchQuery) {
                    void runLiveSearch(activeSearchQuery);
                  } else {
                    void fetchChannelPage(activeChannel, 1, true);
                  }
                }}
                className="h-10 px-5 rounded-xl bg-[#0D0D0D] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>إعادة المحاولة</span>
              </button>
            </div>
          )}

          {/* Initial Loading Skeleton Grid */}
          {(loadingInitial || searchLoading) && (
            <div
              aria-label="جاري تحميل منتجات شي إن"
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-5"
            >
              {Array.from({ length: 15 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white border border-[#E6E6E0] rounded-xl overflow-hidden"
                >
                  <div className="aspect-[3/4] bg-[#ECECE6]" />
                  <div className="p-3 space-y-2">
                    <div className="h-2.5 w-1/2 bg-[#F1F1EC] rounded" />
                    <div className="h-3.5 w-full bg-[#ECECE6] rounded" />
                    <div className="h-4 w-2/3 bg-[#E5E5DF] rounded" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Empty Search State */}
          {!loadingInitial &&
            !searchLoading &&
            !catalogError &&
            displayedProducts.length === 0 && (
              <div className="bg-white border border-[#E5E5DF] rounded-2xl p-10 text-center space-y-3">
                <p className="text-base font-bold text-[#0D0D0D]">
                  {activeSearchQuery
                    ? `لم نعثر على نتائج مطابقة لـ "${activeSearchQuery}"`
                    : 'لا توجد منتجات في هذا القسم حالياً'}
                </p>
                <p className="text-xs sm:text-sm text-[#66665F] max-w-md mx-auto leading-relaxed">
                  يمكنك تجربة كلمة بحث أخرى، أو لصق رابط أي منتج من شي إن في
                  شريط البحث، أو استعراض الأقسام والترندات أعلاه.
                </p>
                <button
                  type="button"
                  onClick={() => selectChannel('all')}
                  className="h-10 px-5 rounded-xl bg-[#0D0D0D] text-white text-xs font-bold cursor-pointer"
                >
                  عرض جميع المنتجات
                </button>
              </div>
            )}

          {/* Real SHEIN Product Grid */}
          {!loadingInitial &&
            !searchLoading &&
            displayedProducts.length > 0 && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-5">
                  {displayedProducts.map((product) => (
                    <ProductCard
                      key={product.goodsId}
                      product={product}
                      onSelect={setSelectedProduct}
                    />
                  ))}
                </div>

                {/* Infinite Scroll Sentinel + Manual Load More */}
                {!activeSearchQuery && hasMore && (
                  <div
                    ref={loadMoreSentinelRef}
                    className="pt-6 pb-2 flex flex-col items-center gap-2.5"
                  >
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() =>
                        void fetchChannelPage(activeChannel, page + 1, false)
                      }
                      className="h-12 px-8 rounded-xl bg-white hover:bg-[#0D0D0D] text-[#0D0D0D] hover:text-[#FACC15] border border-[#0D0D0D] text-sm font-bold transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60"
                    >
                      {loadingMore && (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      )}
                      <span>
                        {loadingMore
                          ? 'جاري تحميل منتجات جديدة من شي إن...'
                          : 'تحميل المزيد من منتجات شي إن'}
                      </span>
                    </button>
                    <p className="text-xs text-[#7A7A73] tabular-nums">
                      الصفحة {page} ·{' '}
                      {displayedProducts.length.toLocaleString('en-US')} منتج
                      حقيقي معروض بدون تكرار
                    </p>
                  </div>
                )}
              </>
            )}
        </section>
      </main>

      {/* Section 3: Quiet Retail Footer */}
      <footer className="border-t border-[#E5E5DF] bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#66665F]">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-lg bg-[#0D0D0D] text-[#FACC15] font-bold text-sm flex items-center justify-center">
              ف
            </span>
            <span className="font-semibold text-[#0D0D0D]">متجر فيندر</span>
            <span aria-hidden="true">·</span>
            <span>منتجات شي إن الأصلية بالدينار العراقي</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5">
            <button
              type="button"
              onClick={() => setSheinModalOpen(true)}
              className="hover:text-[#0D0D0D] font-medium transition-colors cursor-pointer"
            >
              حاسبة رابط شي إن
            </button>
            <button
              type="button"
              onClick={() => setShowTutorialVideo(true)}
              className="hover:text-[#0D0D0D] font-medium transition-colors cursor-pointer"
            >
              طريقة الطلب
            </button>
            <a
              href={FENDER_INSTAGRAM_PROFILE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-[#0D0D0D] hover:underline"
            >
              <Instagram className="w-3.5 h-3.5" />
              <span dir="ltr" className="font-latin">
                @vndr1q
              </span>
            </a>
          </div>
        </div>
      </footer>

      {/* Added-to-Cart Toast */}
      {addedToast && (
        <div
          role="status"
          className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:left-6 z-30 max-w-sm bg-[#0D0D0D] text-white border border-white/15 rounded-xl px-4 py-3 flex items-center justify-between gap-3 shadow-xl animate-fender-fade"
        >
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <Check className="w-4 h-4 text-[#FACC15] shrink-0" />
            <span className="truncate">{addedToast}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setAddedToast(null);
              setCartOpen(true);
            }}
            className="text-xs font-bold text-[#FACC15] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            عرض السلة
          </button>
        </div>
      )}

      {/* Real SHEIN Product Detail Modal */}
      <ProductDetailModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        onOpenCart={() => setCartOpen(true)}
      />

      {/* Fender Cart Slide-Over Drawer */}
      <FenderCartDrawer
        open={cartOpen}
        items={cartItems}
        importedSheinUrl={importedSheinUrl}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={() => {
          setCartItems([]);
          setImportedSheinUrl(null);
        }}
        onOpenSheinImporter={() => setSheinModalOpen(true)}
      />

      {/* SHEIN Share Link Importer / Calculator */}
      <SheinLinkModal
        open={sheinModalOpen}
        onClose={() => setSheinModalOpen(false)}
        onImportToFenderCart={handleImportSheinItems}
      />

      {/* Shared Fender Cart Link Viewer (?cart=FN...) */}
      <SharedCartViewer
        record={sharedRecord}
        loading={sharedLoading}
        error={sharedError}
        onClose={closeSharedViewer}
        onLoadIntoCart={handleLoadSharedRecordIntoCart}
      />

      {/* Tutorial Video Modal */}
      {showTutorialVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="طريقة الطلب مع فندر"
          onClick={() => setShowTutorialVideo(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[#0D0D0D] border border-white/15 rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2">
                <Play className="w-4 h-4 text-[#FACC15] fill-[#FACC15]" />
                <h2 className="text-sm font-bold text-white">
                  طريقة الطلب مع فندر
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowTutorialVideo(false)}
                aria-label="إغلاق الفيديو"
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black flex items-center justify-center">
              <video
                src={TUTORIAL_VIDEO_URL}
                controls
                autoPlay
                playsInline
                className="w-full max-h-[75vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
