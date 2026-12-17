export const SHEIN_IQD_RATE = 1520;
export const SHEIN_USD_MULTIPLIER = 1.0746;

const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

const REQUEST_TIMEOUT_MS = 14_000;
const SESSION_TTL_MS = 12 * 60 * 1000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const REAL_PRICE_TTL_MS = 30 * 60 * 1000;
const MAX_INDEX_SIZE = 12_000;
const MAX_REAL_PRICE_CACHE = 15_000;

export interface SheinChannelConfig {
  id: string;
  label: string;
  kind: 'channel' | 'trend';
  channelId?: string;
  realCateIds?: string;
  trendId?: string;
  tabType?: string;
}

export const CORE_SHEIN_CHANNELS: SheinChannelConfig[] = [
  {
    id: 'all',
    label: 'الكل',
    kind: 'channel',
    channelId: '25',
    realCateIds: '',
  },
  {
    id: 'women',
    label: 'نساء',
    kind: 'channel',
    channelId: '1',
    realCateIds:
      '1767,2040,1930,12472,3287,2216,2037,2036,1773,1766,2039,4437,3088,3618',
  },
  {
    id: 'men',
    label: 'رجال',
    kind: 'channel',
    channelId: '2',
    realCateIds:
      '6273,6279,12615,12726,1972,4323,4318,6562,8347,12777',
  },
  {
    id: 'kids',
    label: 'أطفال',
    kind: 'channel',
    channelId: '3',
    realCateIds: '2031,3224',
  },
  {
    id: 'plussize',
    label: 'مقاسات كبيرة',
    kind: 'channel',
    channelId: '4',
    realCateIds: '1888,3734,5363,2987,7126',
  },
  {
    id: 'modest',
    label: 'فساتين وعبايات',
    kind: 'channel',
    channelId: '1',
    realCateIds: '1727,2042,4244,4245,3088',
  },
];

export interface LiveSheinCatalogItem {
  goodsId: string;
  sku: string;
  name: string;
  categoryName: string;
  image: string;
  hoverImage: string | null;
  priceUsd: number;
  originalPriceUsd: number | null;
  discountPercent: number;
  rating: number;
  reviewCount: number;
  productUrl: string;
  channelHint?: string;
}

export interface LiveSheinColorVariant {
  goodsId: string;
  name: string;
  swatchImage: string;
  mainImage: string;
  active: boolean;
}

export interface LiveSheinSizeOption {
  id: string;
  name: string;
  skuCode: string;
  stock: number;
  inStock: boolean;
  priceUsd: number | null;
  measurements: { label: string; value: string }[];
}

export interface LiveSheinProductDetail {
  goodsId: string;
  sku: string;
  name: string;
  categoryName: string;
  storeName: string;
  priceUsd: number;
  originalPriceUsd: number | null;
  discountPercent: number;
  rating: number;
  reviewCount: number;
  images: string[];
  colors: LiveSheinColorVariant[];
  sizes: LiveSheinSizeOption[];
  attributes: { name: string; value: string }[];
  productUrl: string;
}

interface SheinSession {
  cookieMap: Map<string, string>;
  cookieHeader: string;
  csrfToken: string;
  createdAt: number;
}

interface RealPriceRecord {
  saleUsd: number;
  retailUsd: number;
  expiresAt: number;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

let cachedSession: SheinSession | null = null;
let sessionPromise: Promise<SheinSession> | null = null;

// Dedicated ephemeral cart session used solely inside a mutex to resolve genuine UAE checkout prices
let cartSession: SheinSession | null = null;
let cartLock: Promise<void> = Promise.resolve();

const pageCache = new Map<
  string,
  CacheEntry<{ items: LiveSheinCatalogItem[]; hasMore: boolean; totalEstimate: number }>
>();
const detailCache = new Map<string, CacheEntry<LiveSheinProductDetail>>();
const realPriceCache = new Map<string, RealPriceRecord>();
const trendTabsCache: {
  tabs: SheinChannelConfig[];
  expiresAt: number;
} = { tabs: [], expiresAt: 0 };

// In-memory deduplicated index of real SHEIN products fetched across channels/trends
const liveProductIndex = new Map<string, LiveSheinCatalogItem>();

function indexProducts(items: LiveSheinCatalogItem[]): void {
  for (const item of items) {
    if (!item.goodsId || !item.image || item.priceUsd <= 0) continue;
    if (liveProductIndex.size >= MAX_INDEX_SIZE && !liveProductIndex.has(item.goodsId)) {
      const oldestKey = liveProductIndex.keys().next().value;
      if (oldestKey) liveProductIndex.delete(oldestKey);
    }
    liveProductIndex.set(item.goodsId, item);
  }
}

function getCachedRealPrice(goodsId: string): RealPriceRecord | null {
  const entry = realPriceCache.get(goodsId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    realPriceCache.delete(goodsId);
    return null;
  }
  return entry;
}

function setCachedRealPrice(goodsId: string, saleUsd: number, retailUsd: number): void {
  if (!goodsId || !Number.isFinite(saleUsd) || saleUsd <= 0) return;
  if (realPriceCache.size >= MAX_REAL_PRICE_CACHE && !realPriceCache.has(goodsId)) {
    const oldestKey = realPriceCache.keys().next().value;
    if (oldestKey) realPriceCache.delete(oldestKey);
  }
  realPriceCache.set(goodsId, {
    saleUsd,
    retailUsd: retailUsd >= saleUsd ? retailUsd : saleUsd,
    expiresAt: Date.now() + REAL_PRICE_TTL_MS,
  });
}

function isAllowedImageHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'ltwebstatic.com' ||
    lower.endsWith('.ltwebstatic.com') ||
    lower === 'shein.com' ||
    lower.endsWith('.shein.com')
  );
}

export function sanitizeSheinImageUrl(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  let candidate = raw.trim();
  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    if (!isAllowedImageHost(parsed.hostname)) return '';
    parsed.protocol = 'https:';
    return parsed.toString();
  } catch {
    return '';
  }
}

function parseUsdValue(priceObj: unknown): number {
  if (!priceObj || typeof priceObj !== 'object') return 0;
  const obj = priceObj as Record<string, unknown>;
  const raw = obj.usdAmount ?? obj.amount;
  const num = typeof raw === 'number' ? raw : Number.parseFloat(String(raw ?? ''));
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : 0;
}

function applyUaePrice(rawUsd: number): number {
  if (!Number.isFinite(rawUsd) || rawUsd <= 0) return 0;
  return Math.round(rawUsd * SHEIN_USD_MULTIPLIER * 100) / 100;
}

function mergeCookiesFromHeaders(
  cookieMap: Map<string, string>,
  headers: Headers
): void {
  const setCookies =
    typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
  for (const rawCookie of setCookies) {
    const pair = rawCookie.split(';')[0] || '';
    const eqIndex = pair.indexOf('=');
    if (eqIndex > 0) {
      const name = pair.slice(0, eqIndex).trim();
      const value = pair.slice(eqIndex + 1).trim();
      if (name && value) {
        cookieMap.set(name, value);
      }
    }
  }
}

function serializeCookieMap(cookieMap: Map<string, string>): string {
  return Array.from(cookieMap.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function syncSessionCookies(session: SheinSession, headers: Headers): void {
  mergeCookiesFromHeaders(session.cookieMap, headers);
  session.cookieMap.set('currency', 'USD');
  session.cookieMap.set('language', 'ar');
  session.cookieMap.set('country_id', '224');
  session.cookieMap.set('countryCode', 'AE');
  session.cookieHeader = serializeCookieMap(session.cookieMap);
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function createSheinUaeSession(): Promise<SheinSession> {
  const cookieMap = new Map<string, string>([
    ['country_id', '224'],
    ['countryCode', 'AE'],
    ['country', 'AE'],
    ['local_country', 'AE'],
    ['currency', 'USD'],
    ['language', 'ar'],
  ]);

  const landingUrl =
    'https://m.shein.com/ar/cart/share/landing?group_id=1&countryCode=AE&local_country=AE';

  const landingRes = await fetchWithTimeout(landingUrl, {
    method: 'GET',
    headers: {
      'User-Agent': MOBILE_UA,
      'Accept-Language': 'ar-AE,ar;q=0.9,en;q=0.8',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      Cookie: serializeCookieMap(cookieMap),
    },
  });

  const html = await landingRes.text();
  mergeCookiesFromHeaders(cookieMap, landingRes.headers);
  cookieMap.set('currency', 'USD');
  cookieMap.set('language', 'ar');
  cookieMap.set('country_id', '224');
  cookieMap.set('countryCode', 'AE');

  const csrfMatch = html.match(/csrf_token['"]?\s*:\s*['"]([^'"]+)['"]/);
  const csrfToken = csrfMatch?.[1] || '';

  // Bind session address to United Arab Emirates (countryId: 224)
  try {
    const updateRes = await fetchWithTimeout(
      'https://m.shein.com/ar/api/common/userInfoManager/update',
      {
        method: 'POST',
        headers: {
          'User-Agent': MOBILE_UA,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/plain, */*',
          'x-requested-with': 'XMLHttpRequest',
          'x-csrf-token': csrfToken,
          Cookie: serializeCookieMap(cookieMap),
          Origin: 'https://m.shein.com',
          Referer: landingUrl,
        },
        body: JSON.stringify({
          key: 'address',
          actionType: 'AddressList/setUserAddress',
          value: {
            addressId: '',
            countryId: '224',
            stateId: '',
            cityId: '',
            districtId: '',
            state: '',
            city: '',
            district: '',
            postcode: '',
            countryName: 'United Arab Emirates',
            value: 'AE',
          },
        }),
      }
    );
    mergeCookiesFromHeaders(cookieMap, updateRes.headers);
    cookieMap.set('currency', 'USD');
    cookieMap.set('language', 'ar');
  } catch {
    // Non-fatal
  }

  return {
    cookieMap,
    cookieHeader: serializeCookieMap(cookieMap),
    csrfToken,
    createdAt: Date.now(),
  };
}

export async function getSheinUaeSession(forceRefresh = false): Promise<SheinSession> {
  if (
    !forceRefresh &&
    cachedSession &&
    Date.now() - cachedSession.createdAt < SESSION_TTL_MS
  ) {
    return cachedSession;
  }

  if (!sessionPromise || forceRefresh) {
    sessionPromise = createSheinUaeSession()
      .then((session) => {
        cachedSession = session;
        return session;
      })
      .finally(() => {
        sessionPromise = null;
      });
  }

  return sessionPromise;
}

async function getCartResolverSession(forceRefresh = false): Promise<SheinSession> {
  if (
    !forceRefresh &&
    cartSession &&
    Date.now() - cartSession.createdAt < SESSION_TTL_MS
  ) {
    return cartSession;
  }
  cartSession = await createSheinUaeSession();
  return cartSession;
}

function withCartLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = cartLock.then(fn, fn);
  cartLock = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function buildApiHeaders(
  session: SheinSession,
  contentType?: string
): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': MOBILE_UA,
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'ar-AE,ar;q=0.9,en;q=0.8',
    'x-requested-with': 'XMLHttpRequest',
    'x-csrf-token': session.csrfToken,
    AppCurrency: 'USD',
    AppLanguage: 'ar',
    Cookie: session.cookieHeader,
    Origin: 'https://m.shein.com',
    Referer: 'https://m.shein.com/ar/',
  };
  if (contentType) {
    headers['Content-Type'] = contentType;
  }
  return headers;
}

interface PriceResolveCandidate {
  goodsId: string;
  skuCode: string;
  mallCode: string;
}

function extractPricesFromCartIndex(payload: unknown): {
  prices: Map<string, { saleUsd: number; retailUsd: number }>;
  cartIds: string[];
} {
  const prices = new Map<string, { saleUsd: number; retailUsd: number }>();
  const cartIds: string[] = [];

  if (!payload || typeof payload !== 'object') {
    return { prices, cartIds };
  }

  const info = (payload as Record<string, unknown>).info as
    | Record<string, unknown>
    | undefined;
  const mallCartInfo = (info?.mallCartInfo || {}) as Record<string, unknown>;
  const mallCarts = Array.isArray(mallCartInfo.mallCarts)
    ? mallCartInfo.mallCarts
    : [];

  const handleLine = (lineRaw: unknown) => {
    if (!lineRaw || typeof lineRaw !== 'object') return;
    const line = lineRaw as Record<string, unknown>;
    if (line.id) {
      const idStr = String(line.id).trim();
      if (/^\d+$/.test(idStr)) cartIds.push(idStr);
    }

    const gid = String(line.goodsId ?? line.goodId ?? line.goods_id ?? '').trim();
    if (!gid) return;

    const saleUsd =
      parseUsdValue(line.unitPrice) ||
      parseUsdValue(line.unit_price_before_coupon) ||
      parseUsdValue(line.unit_price_before_point) ||
      parseUsdValue(line.real_unit_price_before_coupon) ||
      parseUsdValue(line.every_body_price);

    const suggestedObj = (line.suggestedSalePriceInfo || {}) as Record<
      string,
      unknown
    >;
    const retailUsd =
      parseUsdValue(suggestedObj.suggestedSalePrice) ||
      parseUsdValue(line.retailPrice) ||
      saleUsd;

    if (saleUsd > 0) {
      prices.set(gid, {
        saleUsd,
        retailUsd: retailUsd >= saleUsd ? retailUsd : saleUsd,
      });
    }
  };

  for (const mcRaw of mallCarts) {
    if (!mcRaw || typeof mcRaw !== 'object') continue;
    const mc = mcRaw as Record<string, unknown>;
    const shops = Array.isArray(mc.shops) ? mc.shops : [];
    for (const shopRaw of shops) {
      if (!shopRaw || typeof shopRaw !== 'object') continue;
      const shop = shopRaw as Record<string, unknown>;
      const contentData = Array.isArray(shop.contentData) ? shop.contentData : [];
      for (const cdRaw of contentData) {
        if (!cdRaw || typeof cdRaw !== 'object') continue;
        const cd = cdRaw as Record<string, unknown>;
        const lines = Array.isArray(cd.productLineInfoList)
          ? cd.productLineInfoList
          : [];
        for (const line of lines) {
          handleLine(line);
        }
      }
    }
  }

  return { prices, cartIds };
}

/**
 * Resolves exact genuine SHEIN UAE prices via SHEIN's cart pricing engine (`batch_add` + `cart/index` + `cart_delete`),
 * avoiding the inflated anti-bot/unauthenticated display prices returned by `information_flow` and `get_goods_detail`.
 */
async function resolveRealUaePrices(
  candidates: PriceResolveCandidate[]
): Promise<Map<string, { saleUsd: number; retailUsd: number }>> {
  const result = new Map<string, { saleUsd: number; retailUsd: number }>();
  const missing: PriceResolveCandidate[] = [];
  const seenMissing = new Set<string>();

  for (const c of candidates) {
    const cached = getCachedRealPrice(c.goodsId);
    if (cached) {
      result.set(c.goodsId, { saleUsd: cached.saleUsd, retailUsd: cached.retailUsd });
      continue;
    }
    if (c.goodsId && c.skuCode && !seenMissing.has(c.goodsId)) {
      seenMissing.add(c.goodsId);
      missing.push(c);
    }
  }

  if (missing.length === 0) return result;

  await withCartLock(async () => {
    // Re-check cache in case an earlier queued task already resolved some IDs
    const stillMissing: PriceResolveCandidate[] = [];
    for (const c of missing) {
      const cached = getCachedRealPrice(c.goodsId);
      if (cached) {
        result.set(c.goodsId, { saleUsd: cached.saleUsd, retailUsd: cached.retailUsd });
      } else {
        stillMissing.push(c);
      }
    }
    if (stillMissing.length === 0) return;

    const BATCH_SIZE = 36;
    for (let offset = 0; offset < stillMissing.length; offset += BATCH_SIZE) {
      const batch = stillMissing.slice(offset, offset + BATCH_SIZE);

      const executeBatch = async (forceRefresh: boolean): Promise<boolean> => {
        const session = await getCartResolverSession(forceRefresh);
        const productList = batch.map((item) => ({
          goods_id: item.goodsId,
          sku_code: item.skuCode,
          mall_code: item.mallCode || '1',
          quantity: '1',
        }));

        const addRes = await fetchWithTimeout(
          'https://m.shein.com/ar/bff-api/order/cart/batch_add?_ver=1.1.8&_lang=ar',
          {
            method: 'POST',
            headers: buildApiHeaders(session, 'application/json'),
            body: JSON.stringify({ product_list: productList }),
          }
        );
        syncSessionCookies(session, addRes.headers);
        const addJson = (await addRes.json()) as { code?: string };
        if (addJson.code !== '0') {
          return false;
        }

        const idxRes = await fetchWithTimeout(
          'https://m.shein.com/ar/bff-api/order/mall/cart/index?_ver=1.1.8&_lang=ar',
          {
            method: 'POST',
            headers: buildApiHeaders(session, 'application/json'),
            body: JSON.stringify({ auto_use_coupon: 1, shipAction: 'add' }),
          }
        );
        syncSessionCookies(session, idxRes.headers);
        const idxJson = (await idxRes.json()) as { code?: string };
        if (idxJson.code !== '0') {
          return false;
        }

        const { prices, cartIds } = extractPricesFromCartIndex(idxJson);
        for (const [gid, price] of prices.entries()) {
          setCachedRealPrice(gid, price.saleUsd, price.retailUsd);
          result.set(gid, price);
        }

        if (cartIds.length > 0) {
          try {
            const delRes = await fetchWithTimeout(
              'https://m.shein.com/ar/bff-api/order/mall/cart_delete?_ver=1.1.8&_lang=ar',
              {
                method: 'POST',
                headers: buildApiHeaders(session, 'application/json'),
                body: JSON.stringify({ ids: cartIds, auto_use_coupon: 1 }),
              }
            );
            syncSessionCookies(session, delRes.headers);
          } catch {
            // Reset ephemeral cart session next time if cleanup failed
            cartSession = null;
          }
        }
        return prices.size > 0;
      };

      try {
        const ok = await executeBatch(false);
        if (!ok) {
          await executeBatch(true);
        }
      } catch {
        cartSession = null;
      }
    }
  });

  return result;
}

async function normalizeRawCatalogItemsWithRealPrices(
  rawList: Record<string, unknown>[],
  channelHint?: string
): Promise<LiveSheinCatalogItem[]> {
  const preFiltered: {
    goodsId: string;
    sku: string;
    skuCode: string;
    mallCode: string;
    name: string;
    categoryName: string;
    image: string;
    hoverImage: string | null;
    rating: number;
    reviewCount: number;
    rawDiscountNum: number;
  }[] = [];

  const seenIds = new Set<string>();

  for (const raw of rawList) {
    const goodsId = String(raw.goods_id ?? '').trim();
    if (!/^\d{4,20}$/.test(goodsId) || seenIds.has(goodsId)) continue;

    const image = sanitizeSheinImageUrl(raw.goods_img ?? raw.goods_thumb);
    if (!image) continue;

    const name =
      typeof raw.goods_name === 'string' && raw.goods_name.trim()
        ? raw.goods_name.trim()
        : '';
    if (!name) continue;

    const skuCode = String(raw.fromSkuCode ?? raw.sku_code ?? '').trim();
    const mallCode = String(raw.mall_code ?? '1').trim() || '1';
    seenIds.add(goodsId);

    let hoverImage: string | null = null;
    if (Array.isArray(raw.detail_image)) {
      for (const candidate of raw.detail_image) {
        const cleaned = sanitizeSheinImageUrl(candidate);
        if (cleaned && cleaned !== image) {
          hoverImage = cleaned;
          break;
        }
      }
    }

    const ratingNum = Number.parseFloat(String(raw.comment_rank_average ?? '0'));
    const reviewNum = Number.parseInt(String(raw.comment_num ?? '0'), 10);
    const rawDiscountNum = Number.parseInt(
      String(raw.unit_discount ?? raw.retailDiscountPercent ?? '0'),
      10
    );

    preFiltered.push({
      goodsId,
      sku: String(raw.goods_sn ?? raw.spu ?? '').trim(),
      skuCode,
      mallCode,
      name,
      categoryName:
        typeof raw.cate_name === 'string' && raw.cate_name.trim()
          ? raw.cate_name.trim()
          : 'شي إن',
      image,
      hoverImage,
      rating: Number.isFinite(ratingNum) && ratingNum > 0 ? Math.min(5, ratingNum) : 0,
      reviewCount: Number.isFinite(reviewNum) && reviewNum > 0 ? reviewNum : 0,
      rawDiscountNum,
    });
  }

  const realPrices = await resolveRealUaePrices(
    preFiltered.map((p) => ({
      goodsId: p.goodsId,
      skuCode: p.skuCode,
      mallCode: p.mallCode,
    }))
  );

  const items: LiveSheinCatalogItem[] = [];
  for (const p of preFiltered) {
    const resolved = realPrices.get(p.goodsId);
    if (!resolved || resolved.saleUsd <= 0) continue;

    const priceUsd = applyUaePrice(resolved.saleUsd);
    const retailUsd = applyUaePrice(resolved.retailUsd);
    const originalPriceUsd = retailUsd > priceUsd + 0.02 ? retailUsd : null;

    const computedDiscount =
      originalPriceUsd && originalPriceUsd > priceUsd
        ? Math.round(((originalPriceUsd - priceUsd) / originalPriceUsd) * 100)
        : 0;
    const discountPercent =
      computedDiscount > 0
        ? computedDiscount
        : Number.isFinite(p.rawDiscountNum) &&
            p.rawDiscountNum > 0 &&
            p.rawDiscountNum < 95
          ? p.rawDiscountNum
          : 0;

    items.push({
      goodsId: p.goodsId,
      sku: p.sku,
      name: p.name,
      categoryName: p.categoryName,
      image: p.image,
      hoverImage: p.hoverImage,
      priceUsd,
      originalPriceUsd,
      discountPercent,
      rating: p.rating,
      reviewCount: p.reviewCount,
      productUrl: `https://m.shein.com/ar/product-p-${p.goodsId}.html?countryCode=AE`,
      channelHint,
    });
  }

  return items;
}

function cleanTrendTabName(rawName: string): string {
  return rawName
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/^#+/, '')
    .replace(/_/g, ' ')
    .trim();
}

export async function fetchSheinTrendTabs(): Promise<SheinChannelConfig[]> {
  if (
    trendTabsCache.tabs.length > 0 &&
    Date.now() < trendTabsCache.expiresAt
  ) {
    return trendTabsCache.tabs;
  }

  try {
    const session = await getSheinUaeSession();
    const res = await fetchWithTimeout(
      'https://m.shein.com/ar/bff-api/category-api/trending_channel/filter_tab?_ver=1.1.8&_lang=ar',
      {
        method: 'GET',
        headers: buildApiHeaders(session),
      }
    );
    const json = (await res.json()) as {
      code?: string;
      info?: {
        tabList?: {
          tabId?: string;
          tabName?: string;
          tabType?: string;
        }[];
      };
    };

    const rawTabs = Array.isArray(json.info?.tabList) ? json.info.tabList : [];
    const parsed: SheinChannelConfig[] = [];
    const seen = new Set<string>();

    for (const tab of rawTabs) {
      const tabId = String(tab.tabId ?? '').trim();
      const tabType = String(tab.tabType ?? '').trim();
      const label = cleanTrendTabName(String(tab.tabName ?? ''));
      if (!tabId || tabType !== 'trend' || !label || seen.has(tabId)) continue;
      seen.add(tabId);
      parsed.push({
        id: `trend-${tabId}`,
        label,
        kind: 'trend',
        trendId: tabId,
        tabType: 'trend',
      });
    }

    if (parsed.length > 0) {
      trendTabsCache.tabs = parsed;
      trendTabsCache.expiresAt = Date.now() + 20 * 60 * 1000;
    }
    return trendTabsCache.tabs;
  } catch {
    return trendTabsCache.tabs;
  }
}

async function fetchInformationFlowPage(
  channel: SheinChannelConfig,
  page: number,
  retry = true
): Promise<{ items: LiveSheinCatalogItem[]; hasMore: boolean; totalEstimate: number }> {
  const session = await getSheinUaeSession(!retry);
  const channelIdx = CORE_SHEIN_CHANNELS.findIndex((c) => c.id === channel.id);
  const pos = Math.max(0, channelIdx);

  const body = new URLSearchParams({
    page_name: 'page_home',
    current_page_nm: 'page_home',
    curChannelIndex: String(pos),
    channel_id: channel.channelId || '25',
    goodsPoolId: '',
    realCateIds: channel.realCateIds || '',
    limit: '24',
    page: String(page),
    position: String(pos + 1),
    recommendedScopeType: '0',
    list_exposed_position: String((page - 1) * 24),
    featureKey: 'information_common_click,store_recommend,card_product',
  }).toString();

  const res = await fetchWithTimeout(
    'https://m.shein.com/ar/bff-api/product/recommend/information_flow?_ver=1.1.8&_lang=ar',
    {
      method: 'POST',
      headers: buildApiHeaders(session, 'application/x-www-form-urlencoded'),
      body,
    }
  );

  const payload = (await res.json()) as {
    code?: string;
    info?: {
      informationFlow?: { productList?: Record<string, unknown>[] }[];
    };
  };

  if (payload.code !== '0' && retry) {
    return fetchInformationFlowPage(channel, page, false);
  }

  const flow = Array.isArray(payload.info?.informationFlow)
    ? payload.info.informationFlow
    : [];
  const rawProducts = flow.flatMap((block) =>
    Array.isArray(block.productList) ? block.productList : []
  );

  const items = await normalizeRawCatalogItemsWithRealPrices(rawProducts, channel.id);
  indexProducts(items);

  return {
    items,
    hasMore: items.length >= 6 && page < 500,
    totalEstimate: 15000,
  };
}

async function fetchTrendProductsPage(
  trendId: string,
  page: number,
  retry = true
): Promise<{ items: LiveSheinCatalogItem[]; hasMore: boolean; totalEstimate: number }> {
  const session = await getSheinUaeSession(!retry);
  const body = new URLSearchParams({
    page: String(page),
    limit: '36',
    trendId,
    tabType: 'trend',
  }).toString();

  const res = await fetchWithTimeout(
    'https://m.shein.com/ar/bff-api/product/trending_channel/trending_products_recommend?_ver=1.1.8&_lang=ar',
    {
      method: 'POST',
      headers: buildApiHeaders(session, 'application/x-www-form-urlencoded'),
      body,
    }
  );

  const payload = (await res.json()) as {
    code?: string;
    info?: {
      total?: number;
      products?: Record<string, unknown>[];
    };
  };

  if (payload.code !== '0' && retry) {
    return fetchTrendProductsPage(trendId, page, false);
  }

  const rawProducts = Array.isArray(payload.info?.products)
    ? payload.info.products
    : [];
  const items = await normalizeRawCatalogItemsWithRealPrices(
    rawProducts,
    `trend-${trendId}`
  );
  indexProducts(items);

  const totalEstimate = Number(payload.info?.total) || 440;
  return {
    items,
    hasMore: items.length >= 10 && page * 36 < totalEstimate + 72,
    totalEstimate,
  };
}

export async function fetchSheinCatalogPage(params: {
  channel: string;
  page: number;
}): Promise<{
  items: LiveSheinCatalogItem[];
  hasMore: boolean;
  totalEstimate: number;
  page: number;
  channel: string;
}> {
  const safePage = Math.max(1, Math.min(500, Math.floor(params.page || 1)));
  const channelKey = params.channel || 'all';
  const cacheKey = `${channelKey}::${safePage}`;

  const cached = pageCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return { ...cached.value, page: safePage, channel: channelKey };
  }

  let result: {
    items: LiveSheinCatalogItem[];
    hasMore: boolean;
    totalEstimate: number;
  };

  if (channelKey.startsWith('trend-')) {
    const trendId = channelKey.replace(/^trend-/, '').replace(/[^0-9]/g, '');
    if (!trendId) {
      result = await fetchInformationFlowPage(CORE_SHEIN_CHANNELS[0], safePage);
    } else {
      result = await fetchTrendProductsPage(trendId, safePage);
    }
  } else {
    const channelConfig =
      CORE_SHEIN_CHANNELS.find((c) => c.id === channelKey) ||
      CORE_SHEIN_CHANNELS[0];
    result = await fetchInformationFlowPage(channelConfig, safePage);

    if (result.items.length < 8 && safePage === 1 && channelConfig.id === 'all') {
      const session = await getSheinUaeSession();
      const fallbackRes = await fetchWithTimeout(
        'https://m.shein.com/ar/bff-api/product/trending_channel/trending_products_recommend?_ver=1.1.8&_lang=ar',
        {
          method: 'POST',
          headers: buildApiHeaders(session, 'application/x-www-form-urlencoded'),
          body: 'page=1&limit=36&tabType=all',
        }
      );
      const fbJson = (await fallbackRes.json()) as {
        info?: { products?: Record<string, unknown>[] };
      };
      const existingIds = new Set(result.items.map((i) => i.goodsId));
      const supplemented = await normalizeRawCatalogItemsWithRealPrices(
        fbJson.info?.products || [],
        'all'
      );
      for (const item of supplemented) {
        if (!existingIds.has(item.goodsId)) {
          result.items.push(item);
          existingIds.add(item.goodsId);
        }
      }
      indexProducts(result.items);
    }
  }

  if (result.items.length > 0) {
    if (pageCache.size > 400) {
      const oldestKey = pageCache.keys().next().value;
      if (oldestKey) pageCache.delete(oldestKey);
    }
    pageCache.set(cacheKey, {
      value: result,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  return { ...result, page: safePage, channel: channelKey };
}

export async function fetchSheinProductDetail(
  goodsId: string,
  retry = true
): Promise<LiveSheinProductDetail> {
  const cleanId = goodsId.trim();
  if (!/^\d{4,20}$/.test(cleanId)) {
    throw new Error('INVALID_GOODS_ID');
  }

  const cached = detailCache.get(cleanId);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.value;
  }

  const session = await getSheinUaeSession(!retry);
  const headers = buildApiHeaders(session);

  const [staticRes, realtimeRes] = await Promise.all([
    fetchWithTimeout(
      `https://m.shein.com/ar/bff-api/product/get_goods_detail_static_data?_ver=1.1.8&_lang=ar&goods_id=${encodeURIComponent(cleanId)}`,
      { method: 'GET', headers }
    ).then((r) => r.json() as Promise<Record<string, unknown>>),
    fetchWithTimeout(
      `https://m.shein.com/ar/bff-api/product/get_goods_detail_realtime_data?_ver=1.1.8&_lang=ar&goods_id=${encodeURIComponent(cleanId)}`,
      { method: 'GET', headers }
    ).then((r) => r.json() as Promise<Record<string, unknown>>),
  ]);

  if ((staticRes.code !== '0' || !staticRes.info) && retry) {
    return fetchSheinProductDetail(cleanId, false);
  }

  const sInfo = (staticRes.info || {}) as Record<string, unknown>;
  const rInfo = (realtimeRes.info || {}) as Record<string, unknown>;

  const sProd = (sInfo.productInfo || {}) as Record<string, unknown>;
  const rProd = (rInfo.productInfo || {}) as Record<string, unknown>;

  const name =
    (typeof sProd.goods_name === 'string' && sProd.goods_name.trim()) ||
    (typeof rProd.goods_name === 'string' && rProd.goods_name.trim()) ||
    'منتج من شي إن';
  const sku = String(sProd.goods_sn ?? rProd.goods_sn ?? '').trim();
  const mallCode =
    String(sProd.mall_code ?? rProd.mall_code ?? '1').trim() || '1';
  const categoryName =
    (typeof sProd.cate_name === 'string' && sProd.cate_name.trim()) || 'شي إن';

  const storeInfo = (rInfo.storeInfo || sInfo.storeInfo || {}) as Record<
    string,
    unknown
  >;
  const storeName =
    (typeof storeInfo.storeName === 'string' && storeInfo.storeName.trim()) ||
    (typeof storeInfo.title === 'string' && storeInfo.title.trim()) ||
    'SHEIN';

  // Raw reference price from detail API (used only for size-tier ratio scaling if sizes vary)
  const rPrice = (rInfo.priceInfo || {}) as Record<string, unknown>;
  const sPrice = (sInfo.priceInfo || {}) as Record<string, unknown>;
  const unverifiedRawSaleUsd =
    parseUsdValue(rPrice.salePrice) ||
    parseUsdValue(sPrice.salePrice) ||
    parseUsdValue(rPrice.retailPrice) ||
    parseUsdValue(sPrice.retailPrice);
  const unverifiedRawRetailUsd =
    parseUsdValue(rPrice.retailPrice) ||
    parseUsdValue(sPrice.retailPrice) ||
    unverifiedRawSaleUsd;

  // High-res gallery images
  const imageSet = new Set<string>();
  const currentSkcImgInfo = (sProd.currentSkcImgInfo || {}) as Record<
    string,
    unknown
  >;
  const skcImages = Array.isArray(currentSkcImgInfo.skcImages)
    ? currentSkcImgInfo.skcImages
    : [];
  for (const img of skcImages) {
    const clean = sanitizeSheinImageUrl(img);
    if (clean) imageSet.add(clean);
  }
  const mainImg = sanitizeSheinImageUrl(sProd.goods_img ?? rProd.goods_img);
  if (mainImg) imageSet.add(mainImg);
  const images = Array.from(imageSet);

  // Real Color Variants from saleAttr.mainSaleAttribute.info
  const sSaleAttr = (sInfo.saleAttr || {}) as Record<string, unknown>;
  const rSaleAttr = (rInfo.saleAttr || {}) as Record<string, unknown>;
  const mainSaleAttr = (sSaleAttr.mainSaleAttribute ||
    rSaleAttr.mainSaleAttribute ||
    {}) as Record<string, unknown>;
  const rawColors = Array.isArray(mainSaleAttr.info) ? mainSaleAttr.info : [];

  const colors: LiveSheinColorVariant[] = [];
  const seenColorIds = new Set<string>();
  for (const entry of rawColors) {
    if (!entry || typeof entry !== 'object') continue;
    const c = entry as Record<string, unknown>;
    const cGoodsId = String(c.goods_id ?? '').trim();
    const cName = String(c.attr_value ?? '').trim();
    if (!cGoodsId || !cName || seenColorIds.has(cGoodsId)) continue;
    seenColorIds.add(cGoodsId);
    colors.push({
      goodsId: cGoodsId,
      name: cName,
      swatchImage: sanitizeSheinImageUrl(c.goods_color_image),
      mainImage: sanitizeSheinImageUrl(c.goods_image),
      active: cGoodsId === cleanId,
    });
  }

  // Real Sizes + Measurements + Stock from multiLevelSaleAttribute
  const sMulti = (sSaleAttr.multiLevelSaleAttribute || {}) as Record<
    string,
    unknown
  >;
  const rMulti = (rSaleAttr.multiLevelSaleAttribute || {}) as Record<
    string,
    unknown
  >;

  const measurementByAttrValId = new Map<
    string,
    { label: string; value: string }[]
  >();
  const sizeOrder: { id: string; name: string }[] = [];

  const skcSaleAttrs = Array.isArray(sMulti.skc_sale_attr)
    ? sMulti.skc_sale_attr
    : Array.isArray(rMulti.skc_sale_attr)
      ? rMulti.skc_sale_attr
      : [];

  for (const attrGroup of skcSaleAttrs) {
    if (!attrGroup || typeof attrGroup !== 'object') continue;
    const group = attrGroup as Record<string, unknown>;
    const valueList = Array.isArray(group.attr_value_list)
      ? group.attr_value_list
      : [];
    for (const val of valueList) {
      if (!val || typeof val !== 'object') continue;
      const v = val as Record<string, unknown>;
      const valId = String(v.attr_value_id ?? '').trim();
      const valName = String(
        v.attr_value_name ?? v.attr_value_name_en ?? ''
      ).trim();
      if (!valName) continue;
      sizeOrder.push({ id: valId || valName, name: valName });

      const measurements: { label: string; value: string }[] = [];
      const popups = Array.isArray(v.attrDescPopUp) ? v.attrDescPopUp : [];
      for (const pop of popups) {
        if (!pop || typeof pop !== 'object') continue;
        const bindList = (pop as Record<string, unknown>).bindAttrData;
        if (!Array.isArray(bindList)) continue;
        for (const m of bindList) {
          if (!m || typeof m !== 'object') continue;
          const mObj = m as Record<string, unknown>;
          const label = String(mObj.attrNameKey ?? '').trim();
          const value = String(
            mObj.attrNameValueCm ?? mObj.attrNameValue ?? ''
          ).trim();
          if (label && value) {
            measurements.push({ label, value });
          }
        }
      }
      if (valId && measurements.length > 0) {
        measurementByAttrValId.set(valId, measurements);
      }
    }
  }

  // Merge live stock & sku_code from sku_list (preferring realtime stock)
  const skuList = Array.isArray(rMulti.sku_list)
    ? rMulti.sku_list
    : Array.isArray(sMulti.sku_list)
      ? sMulti.sku_list
      : [];

  const skuInfoByValId = new Map<
    string,
    { skuCode: string; stock: number; rawUsd: number | null; name: string }
  >();
  let probeSkuCode = '';
  let probeRawUsd = unverifiedRawSaleUsd;
  let probeStock = -1;

  for (const skuItem of skuList) {
    if (!skuItem || typeof skuItem !== 'object') continue;
    const item = skuItem as Record<string, unknown>;
    const skuCode = String(item.sku_code ?? '').trim();
    const stockNum = Number.parseInt(String(item.stock ?? '0'), 10);
    const stock = Number.isFinite(stockNum) ? stockNum : 10;

    const skuPriceObj = (item.priceInfo || {}) as Record<string, unknown>;
    const rawSkuUsd = parseUsdValue(skuPriceObj.salePrice);

    if (skuCode) {
      const candidateUsd = rawSkuUsd > 0 ? rawSkuUsd : Number.POSITIVE_INFINITY;
      const currentUsd = probeRawUsd > 0 ? probeRawUsd : Number.POSITIVE_INFINITY;
      const shouldSelect =
        !probeSkuCode ||
        (probeStock <= 0 && stock > 0) ||
        (stock > 0 && candidateUsd < currentUsd);
      if (shouldSelect) {
        probeSkuCode = skuCode;
        probeStock = stock;
        if (rawSkuUsd > 0) {
          probeRawUsd = rawSkuUsd;
        }
      }
    }

    const attrs = Array.isArray(item.sku_sale_attr) ? item.sku_sale_attr : [];
    const firstAttr = attrs[0] as Record<string, unknown> | undefined;
    const valId = String(firstAttr?.attr_value_id ?? '').trim();
    const valName = String(
      firstAttr?.attr_value_name ?? firstAttr?.attr_value_name_en ?? ''
    ).trim();

    if (valId || valName) {
      skuInfoByValId.set(valId || valName, {
        skuCode,
        stock,
        rawUsd: rawSkuUsd > 0 ? rawSkuUsd : null,
        name: valName || valId,
      });
    }
  }

  // Resolve exact genuine SHEIN UAE price via cart pricing engine
  let realSaleUsd = 0;
  let realRetailUsd = 0;
  const cachedReal = getCachedRealPrice(cleanId);
  if (cachedReal) {
    realSaleUsd = cachedReal.saleUsd;
    realRetailUsd = cachedReal.retailUsd;
  } else if (probeSkuCode) {
    const resolvedMap = await resolveRealUaePrices([
      { goodsId: cleanId, skuCode: probeSkuCode, mallCode },
    ]);
    const resolved = resolvedMap.get(cleanId);
    if (resolved) {
      realSaleUsd = resolved.saleUsd;
      realRetailUsd = resolved.retailUsd;
    }
  }

  if (realSaleUsd <= 0) {
    const indexed = liveProductIndex.get(cleanId);
    if (indexed && indexed.priceUsd > 0) {
      realSaleUsd = Math.round((indexed.priceUsd / SHEIN_USD_MULTIPLIER) * 100) / 100;
      realRetailUsd = indexed.originalPriceUsd
        ? Math.round((indexed.originalPriceUsd / SHEIN_USD_MULTIPLIER) * 100) / 100
        : realSaleUsd;
    } else {
      realSaleUsd = probeRawUsd || unverifiedRawSaleUsd;
      realRetailUsd = unverifiedRawRetailUsd;
    }
  }

  const priceUsd = applyUaePrice(realSaleUsd);
  const retailUsd = applyUaePrice(realRetailUsd);
  const originalPriceUsd = retailUsd > priceUsd + 0.02 ? retailUsd : null;
  const discountPercent =
    originalPriceUsd && originalPriceUsd > priceUsd
      ? Math.round(((originalPriceUsd - priceUsd) / originalPriceUsd) * 100)
      : 0;

  const baseRawForRatio = probeRawUsd > 0 ? probeRawUsd : unverifiedRawSaleUsd;
  const sizePriceRatio =
    baseRawForRatio > 0 && realSaleUsd > 0
      ? realSaleUsd / baseRawForRatio
      : 1;

  const computeSizePriceUsd = (rawSkuUsd: number | null): number | null => {
    if (!rawSkuUsd || rawSkuUsd <= 0 || baseRawForRatio <= 0) return null;
    // Only override if this size genuinely has a different price tier (>3% difference)
    if (Math.abs(rawSkuUsd - baseRawForRatio) / baseRawForRatio < 0.03) {
      return null;
    }
    return applyUaePrice(Math.round(rawSkuUsd * sizePriceRatio * 100) / 100);
  };

  const sizes: LiveSheinSizeOption[] = [];
  const addedSizeIds = new Set<string>();

  for (const s of sizeOrder) {
    if (addedSizeIds.has(s.id)) continue;
    addedSizeIds.add(s.id);
    const skuInfo = skuInfoByValId.get(s.id) || skuInfoByValId.get(s.name);
    const stock = skuInfo ? skuInfo.stock : 10;
    sizes.push({
      id: s.id,
      name: s.name,
      skuCode: skuInfo?.skuCode || sku,
      stock,
      inStock: stock > 0,
      priceUsd: computeSizePriceUsd(skuInfo?.rawUsd ?? null),
      measurements: measurementByAttrValId.get(s.id) || [],
    });
  }

  if (sizes.length === 0 && skuInfoByValId.size > 0) {
    for (const [key, info] of skuInfoByValId.entries()) {
      sizes.push({
        id: key,
        name: info.name,
        skuCode: info.skuCode || sku,
        stock: info.stock,
        inStock: info.stock > 0,
        priceUsd: computeSizePriceUsd(info.rawUsd),
        measurements: measurementByAttrValId.get(key) || [],
      });
    }
  }

  if (sizes.length === 0) {
    sizes.push({
      id: 'one-size',
      name: 'مقاس واحد',
      skuCode: sku,
      stock: 20,
      inStock: true,
      priceUsd: null,
      measurements: [],
    });
  }

  // Product specifications / attributes
  const descInfo = (sProd.productDescriptionInfo || {}) as Record<
    string,
    unknown
  >;
  const rawDetails = Array.isArray(descInfo.productDetails)
    ? descInfo.productDetails
    : [];
  const attributes: { name: string; value: string }[] = [];
  for (const det of rawDetails.slice(0, 10)) {
    if (!det || typeof det !== 'object') continue;
    const d = det as Record<string, unknown>;
    const attrName = String(d.attr_name ?? '').trim();
    const attrVal = String(d.attr_value ?? '').trim();
    if (attrName && attrVal) {
      attributes.push({ name: attrName, value: attrVal });
    }
  }

  // Reviews
  const commentObj = (rInfo.comment || {}) as Record<string, unknown>;
  const ratingNum = Number.parseFloat(
    String(commentObj.comment_rank_average ?? '0')
  );
  const reviewCount = Number.parseInt(
    String(commentObj.comment_num ?? '0'),
    10
  );

  const detail: LiveSheinProductDetail = {
    goodsId: cleanId,
    sku,
    name,
    categoryName,
    storeName,
    priceUsd: priceUsd > 0 ? priceUsd : 0,
    originalPriceUsd,
    discountPercent,
    rating: Number.isFinite(ratingNum) && ratingNum > 0 ? Math.min(5, ratingNum) : 0,
    reviewCount: Number.isFinite(reviewCount) && reviewCount > 0 ? reviewCount : 0,
    images,
    colors,
    sizes,
    attributes,
    productUrl: `https://m.shein.com/ar/product-p-${cleanId}.html?countryCode=AE`,
  };

  if (detailCache.size > 400) {
    const oldestKey = detailCache.keys().next().value;
    if (oldestKey) detailCache.delete(oldestKey);
  }
  detailCache.set(cleanId, {
    value: detail,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return detail;
}

export async function searchSheinLive(
  rawQuery: string
): Promise<{
  items: LiveSheinCatalogItem[];
  suggestions: string[];
}> {
  const query = rawQuery.trim();
  if (!query) return { items: [], suggestions: [] };

  // 1. Direct SHEIN product URL or numeric goods_id lookup
  const directIdMatch =
    query.match(/-p-(\d{5,20})\.html/i) ||
    query.match(/^\d{5,20}$/);
  if (directIdMatch) {
    const targetId = directIdMatch[1] || directIdMatch[0];
    try {
      const detail = await fetchSheinProductDetail(targetId);
      if (detail.images[0] && detail.priceUsd > 0) {
        const directItem: LiveSheinCatalogItem = {
          goodsId: detail.goodsId,
          sku: detail.sku,
          name: detail.name,
          categoryName: detail.categoryName,
          image: detail.images[0],
          hoverImage: detail.images[1] || null,
          priceUsd: detail.priceUsd,
          originalPriceUsd: detail.originalPriceUsd,
          discountPercent: detail.discountPercent,
          rating: detail.rating,
          reviewCount: detail.reviewCount,
          productUrl: detail.productUrl,
        };
        indexProducts([directItem]);
        return { items: [directItem], suggestions: [] };
      }
    } catch {
      // fall through to keyword search
    }
  }

  const session = await getSheinUaeSession();
  const headers = buildApiHeaders(session);

  // 2. Call SHEIN's live Arabic keyword search API + keyword suggestions in parallel
  const [kwSearchResult, sugResult] = await Promise.allSettled([
    fetchWithTimeout(
      `https://m.shein.com/ar/bff-api/product/get_products_by_keywords?_ver=1.1.8&_lang=ar&keywords=${encodeURIComponent(query)}&page=1&limit=36`,
      { method: 'GET', headers }
    ).then((r) => r.json() as Promise<{ code?: string; info?: { products?: Record<string, unknown>[] } }>),
    fetchWithTimeout(
      `https://m.shein.com/ar/bff-api/product/search/v3/get_keywords?_ver=1.1.8&_lang=ar&keywords=${encodeURIComponent(query)}`,
      { method: 'GET', headers }
    ).then((r) => r.json() as Promise<{ info?: { keywords?: { keyword?: string; text?: string }[] } }>),
  ]);

  let suggestions: string[] = [];
  if (sugResult.status === 'fulfilled') {
    const kwList = Array.isArray(sugResult.value.info?.keywords)
      ? sugResult.value.info.keywords
      : [];
    suggestions = kwList
      .map((k) => String(k.keyword ?? k.text ?? '').trim())
      .filter(Boolean)
      .slice(0, 8);
  }

  if (kwSearchResult.status === 'fulfilled') {
    const rawProducts = Array.isArray(kwSearchResult.value.info?.products)
      ? kwSearchResult.value.info.products
      : [];
    if (rawProducts.length > 0) {
      const liveItems = await normalizeRawCatalogItemsWithRealPrices(rawProducts);
      if (liveItems.length > 0) {
        indexProducts(liveItems);
        return { items: liveItems, suggestions };
      }
    }
  }

  // 3. Fallback: match against indexed real items & matching trend tabs
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  const trendTabs = await fetchSheinTrendTabs();
  const matchingTrends = trendTabs
    .filter((tab) => {
      const lbl = tab.label.toLowerCase();
      return tokens.some((tok) => lbl.includes(tok));
    })
    .slice(0, 2);

  if (matchingTrends.length > 0) {
    await Promise.allSettled(
      matchingTrends.map((t) =>
        fetchSheinCatalogPage({ channel: t.id, page: 1 })
      )
    );
  }

  const lowerQuery = query.toLowerCase();
  const scored: { item: LiveSheinCatalogItem; score: number }[] = [];

  for (const item of liveProductIndex.values()) {
    const haystack =
      `${item.name} ${item.categoryName} ${item.sku} ${item.goodsId}`.toLowerCase();
    let score = 0;
    if (haystack.includes(lowerQuery)) score += 10;
    for (const tok of tokens) {
      if (haystack.includes(tok)) score += 3;
    }
    if (score > 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return {
    items: scored.slice(0, 60).map((entry) => entry.item),
    suggestions,
  };
}
