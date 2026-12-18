import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { initializeApp as initFirebaseAdminApp, getApps as getFirebaseAdminApps, getApp as getFirebaseAdminApp } from 'firebase-admin/app';
import { getAuth as getFirebaseAdminAuth } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';
import fs from 'node:fs';
import {
  CORE_SHEIN_CHANNELS,
  applySyncedStockToItems,
  createSheinShareCartLink,
  fetchSheinCatalogPage,
  fetchSheinProductDetail,
  fetchSheinTrendTabs,
  searchSheinLive,
  startSilentStockSyncScheduler,
} from './server/sheinCatalog.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FIREBASE_PROJECT_ID = 'gen-lang-client-0516637607';
const ADMIN_EMAIL = 'goosiq10@gmail.com';
const R2_WORKER_URL = (
  process.env.R2_WORKER_URL || 'https://asiaex-image-api.goosiq10.workers.dev'
).replace(/\/+$/, '');

const adminApp = getFirebaseAdminApps().length
  ? getFirebaseAdminApp()
  : initFirebaseAdminApp({ projectId: FIREBASE_PROJECT_ID });
const adminAuth = getFirebaseAdminAuth(adminApp);

const r2UploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 6 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (allowed.includes(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error('INVALID_IMAGE_TYPE'));
    }
  },
});

async function requireVerifiedFirebaseUser(
  req: Request
): Promise<{ uid: string; email: string; isAdmin: boolean } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.length > 8192) {
    return null;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = typeof decoded.email === 'string' ? decoded.email.toLowerCase() : '';
    if (!decoded.uid || decoded.email_verified !== true || !email) {
      return null;
    }
    return {
      uid: decoded.uid,
      email,
      isAdmin: email === ADMIN_EMAIL,
    };
  } catch {
    return null;
  }
}

function getR2AdminToken(): string {
  return (process.env.R2_ADMIN_TOKEN || process.env.ADMIN_TOKEN || '').trim();
}

function normalizeR2ImageUrl(rawUrlOrKey: { url?: string; key?: string }): {
  key: string;
  url: string;
} {
  let key = typeof rawUrlOrKey.key === 'string' ? rawUrlOrKey.key.trim().replace(/^\/+/, '') : '';
  const rawUrl = typeof rawUrlOrKey.url === 'string' ? rawUrlOrKey.url.trim() : '';

  if (!key && rawUrl) {
    try {
      const parsed = new URL(rawUrl, R2_WORKER_URL);
      const match = parsed.pathname.match(/\/image\/(.+)$/);
      if (match?.[1]) {
        key = match[1].replace(/^\/+/, '');
      }
    } catch {
      // ignore parse failure
    }
  }

  let finalUrl = rawUrl;
  if (key) {
    finalUrl = `${R2_WORKER_URL}/image/${key.split('/').map(encodeURIComponent).join('/')}`;
  } else if (finalUrl && !/^https?:\/\//i.test(finalUrl)) {
    finalUrl = `${R2_WORKER_URL}/${finalUrl.replace(/^\/+/, '')}`;
  }

  return { key, url: finalUrl };
}

const PORT = Number(process.env.PORT) || 3000;
const IQD_EXCHANGE_RATE = 1520;
const USD_PRICE_MULTIPLIER = 1.0746;
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 6;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

interface RawSheinPrice {
  usdAmount?: string | number;
  amount?: string | number;
}

interface RawSheinProduct {
  goods_id?: string | number;
  sku_code?: string;
  itemSku?: string;
  goods_name?: string;
  goodsAttr?: string;
  goods_img?: string;
  salePrice?: RawSheinPrice;
  retailPrice?: RawSheinPrice;
  priceData?: {
    unitPrice?: { price?: RawSheinPrice };
    originalPrice?: { price?: RawSheinPrice };
  };
}

interface CartProductDto {
  id: string;
  goodsId: string;
  skuCode: string;
  name: string;
  variant: string;
  image: string;
  priceUsd: number;
  originalPriceUsd: number | null;
  quantity: number;
  available: boolean;
  productUrl: string | null;
}

function isAllowedSheinHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (!lower || lower.includes(':')) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(lower)) return false;
  return (
    lower === 'shein.com' ||
    lower.endsWith('.shein.com') ||
    lower === 'shein.top' ||
    lower.endsWith('.shein.top')
  );
}

function isAllowedImageHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'ltwebstatic.com' ||
    lower.endsWith('.ltwebstatic.com') ||
    lower === 'shein.com' ||
    lower.endsWith('.shein.com') ||
    lower === 'asiaex-image-api.goosiq10.workers.dev'
  );
}

function extractSheinUrl(rawInput: string): URL | null {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  const urlMatch = trimmed.match(
    /https?:\/\/[^\s<>"'\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+/i
  );
  const candidate = urlMatch ? urlMatch[0].replace(/[.,،;!?)]+$/, '') : trimmed;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== '443' && parsed.port !== '80') return null;
  if (!isAllowedSheinHost(parsed.hostname)) return null;

  return parsed;
}

function sanitizeImageUrl(rawImg: unknown): string {
  if (typeof rawImg !== 'string' || !rawImg.trim()) return '';
  let candidate = rawImg.trim();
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

async function readBoundedText(response: globalThis.Response): Promise<string> {
  const contentLength = Number(response.headers.get('content-length') || '0');
  if (contentLength > MAX_RESPONSE_BYTES) {
    throw new Error('RESPONSE_TOO_LARGE');
  }
  const reader = response.body?.getReader();
  if (!reader) {
    return await response.text();
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error('RESPONSE_TOO_LARGE');
      }
      chunks.push(value);
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8').decode(merged);
}

async function safeSheinFetch(
  initialUrl: URL,
  init: RequestInit = {}
): Promise<{ response: globalThis.Response; finalUrl: URL; text: string }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isAllowedSheinHost(currentUrl.hostname)) {
      throw new Error('DISALLOWED_HOST');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    let response: globalThis.Response;
    try {
      response = await fetch(currentUrl.toString(), {
        ...init,
        redirect: 'manual',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.get('location')
    ) {
      const loc = response.headers.get('location')!;
      let nextUrl: URL;
      try {
        nextUrl = new URL(loc, currentUrl);
      } catch {
        throw new Error('INVALID_REDIRECT');
      }
      if (
        (nextUrl.protocol !== 'https:' && nextUrl.protocol !== 'http:') ||
        nextUrl.username ||
        nextUrl.password ||
        (nextUrl.port && nextUrl.port !== '443' && nextUrl.port !== '80') ||
        !isAllowedSheinHost(nextUrl.hostname)
      ) {
        throw new Error('DISALLOWED_REDIRECT_HOST');
      }
      currentUrl = nextUrl;
      continue;
    }

    const text = await readBoundedText(response);
    return { response, finalUrl: currentUrl, text };
  }

  throw new Error('TOO_MANY_REDIRECTS');
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function extractGroupFromHtml(html: string): {
  groupId: string | null;
  localCountry: string;
  nextJumpUrl: string | null;
} {
  let localCountry = 'OTHER';

  // 1. Fast path: onelink deeplink input containing JSON payload
  const deeplinkMatch = html.match(/id=["']deeplink["'][^>]*value=["']([^"']+)["']/i);
  if (deeplinkMatch?.[1]) {
    const rawDeeplink = decodeHtmlEntities(deeplinkMatch[1]);
    const dataParamMatch = rawDeeplink.match(/[?&]data=([^&]+)/i);
    if (dataParamMatch?.[1]) {
      try {
        const parsed = JSON.parse(decodeURIComponent(dataParamMatch[1])) as {
          group_id?: string;
          local_country?: string;
        };
        if (parsed.group_id && typeof parsed.group_id === 'string') {
          return {
            groupId: parsed.group_id,
            localCountry:
              typeof parsed.local_country === 'string' && parsed.local_country.trim()
                ? parsed.local_country.trim()
                : 'OTHER',
            nextJumpUrl: null,
          };
        }
      } catch {
        // continue to fallback extractors
      }
    }
  }

  // 2. Direct shareInfo object embedded on appjump page
  const shareInfoMatch = html.match(/var\s+shareInfo\s*=\s*(\{[\s\S]*?\});/);
  if (shareInfoMatch?.[1]) {
    try {
      const shareInfo = JSON.parse(shareInfoMatch[1]) as {
        id?: string;
        shareId?: string;
        localcountry?: string;
        local_country?: string;
      };
      const gid = shareInfo.id || shareInfo.shareId;
      if (gid && typeof gid === 'string') {
        localCountry =
          shareInfo.localcountry || shareInfo.local_country || 'OTHER';
        return { groupId: gid, localCountry, nextJumpUrl: null };
      }
    } catch {
      // continue
    }
  }

  // 3. Fallback jump URL inside onelink HTML (<input id="url" value="...">)
  const jumpUrlMatch = html.match(/id=["']url["'][^>]*value=["']([^"']+)["']/i);
  if (jumpUrlMatch?.[1]) {
    return {
      groupId: null,
      localCountry,
      nextJumpUrl: decodeHtmlEntities(jumpUrlMatch[1]),
    };
  }

  return { groupId: null, localCountry, nextJumpUrl: null };
}

function parsePriceNumber(priceObj?: RawSheinPrice): number {
  if (!priceObj) return 0;
  const raw = priceObj.usdAmount ?? priceObj.amount;
  const num = typeof raw === 'number' ? raw : Number.parseFloat(String(raw ?? ''));
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : 0;
}

function normalizeProduct(raw: RawSheinProduct, index: number, available: boolean): CartProductDto {
  const goodsId = String(raw.goods_id ?? '').trim();
  const skuCode = String(raw.sku_code ?? raw.itemSku ?? '').trim();
  const rawUnitPrice =
    parsePriceNumber(raw.priceData?.unitPrice?.price) ||
    parsePriceNumber(raw.salePrice) ||
    parsePriceNumber(raw.retailPrice);

  const rawRetailPrice =
    parsePriceNumber(raw.priceData?.originalPrice?.price) ||
    parsePriceNumber(raw.retailPrice);

  const unitPrice = Math.round(rawUnitPrice * USD_PRICE_MULTIPLIER * 100) / 100;
  const retailPrice =
    Math.round(rawRetailPrice * USD_PRICE_MULTIPLIER * 100) / 100;

  const originalPriceUsd = retailPrice > unitPrice + 0.005 ? retailPrice : null;

  const safeGoodsId = /^\d+$/.test(goodsId) ? goodsId : '';

  return {
    id: `${goodsId || 'item'}-${skuCode || index}`,
    goodsId: safeGoodsId || goodsId,
    skuCode,
    name: typeof raw.goods_name === 'string' && raw.goods_name.trim()
      ? raw.goods_name.trim().replace(/شي\s*[إاأ]ن/gi, 'فندر').replace(/shein/gi, 'FENDER')
      : 'منتج من فندر',
    variant: typeof raw.goodsAttr === 'string' ? raw.goodsAttr.trim() : '',
    image: sanitizeImageUrl(raw.goods_img),
    priceUsd: unitPrice,
    originalPriceUsd,
    quantity: 1,
    available,
    productUrl: safeGoodsId
      ? `https://m.shein.com/ar/product-p-${safeGoodsId}.html?countryCode=AE`
      : null,
  };
}

async function resolveCartGroupId(inputUrl: URL): Promise<{
  groupId: string;
  localCountry: string;
}> {
  const directGroupId = inputUrl.searchParams.get('group_id');
  if (directGroupId) {
    return {
      groupId: directGroupId,
      localCountry: 'AE',
    };
  }

  const firstFetch = await safeSheinFetch(inputUrl, {
    method: 'GET',
    headers: {
      'User-Agent': MOBILE_UA,
      'Accept-Language': 'ar,en;q=0.9',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
  });

  const redirectedGroupId = firstFetch.finalUrl.searchParams.get('group_id');
  if (redirectedGroupId) {
    return {
      groupId: redirectedGroupId,
      localCountry: 'AE',
    };
  }

  const extracted = extractGroupFromHtml(firstFetch.text);
  if (extracted.groupId) {
    return {
      groupId: extracted.groupId,
      localCountry: 'AE',
    };
  }

  if (extracted.nextJumpUrl) {
    const validatedJump = extractSheinUrl(extracted.nextJumpUrl);
    if (validatedJump) {
      const secondFetch = await safeSheinFetch(validatedJump, {
        method: 'GET',
        headers: {
          'User-Agent': MOBILE_UA,
          'Accept-Language': 'ar,en;q=0.9',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
      });
      const secondExtracted = extractGroupFromHtml(secondFetch.text);
      if (secondExtracted.groupId) {
        return {
          groupId: secondExtracted.groupId,
          localCountry: 'AE',
        };
      }
    }
  }

  throw new Error('GROUP_ID_NOT_FOUND');
}

function mergeDuplicateProducts(products: CartProductDto[]): CartProductDto[] {
  const map = new Map<string, CartProductDto>();
  for (const item of products) {
    const dedupeKey = `${item.goodsId}|${item.skuCode}|${item.variant}`;
    const existing = map.get(dedupeKey);
    if (existing) {
      existing.quantity += item.quantity;
    } else {
      map.set(dedupeKey, { ...item });
    }
  }
  return Array.from(map.values());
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

async function fetchSheinCartData(groupId: string, localCountry: string) {
  // UAE on SHEIN uses host "m.shein.com/ar" (siteUid="pwar", country_id=224, value="AE").
  const uaeCountry = localCountry || 'AE';
  const cookieMap = new Map<string, string>([
    ['country_id', '224'],
    ['countryCode', 'AE'],
    ['country', 'AE'],
    ['local_country', 'AE'],
    ['currency', 'USD'],
    ['language', 'ar'],
  ]);

  const landingUrl = new URL('https://m.shein.com/ar/cart/share/landing');
  landingUrl.searchParams.set('group_id', groupId);
  landingUrl.searchParams.set('local_country', uaeCountry);
  landingUrl.searchParams.set('countryCode', 'AE');
  landingUrl.searchParams.set('cart_share', '1');

  const landingRes = await safeSheinFetch(landingUrl, {
    method: 'GET',
    headers: {
      'User-Agent': MOBILE_UA,
      'Accept-Language': 'ar-AE,ar;q=0.9,en;q=0.8',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      Cookie: serializeCookieMap(cookieMap),
    },
  });

  mergeCookiesFromHeaders(cookieMap, landingRes.response.headers);
  cookieMap.set('currency', 'USD');

  const csrfMatch = landingRes.text.match(/csrf_token['"]?\s*:\s*['"]([^'"]+)['"]/);
  const csrfToken = csrfMatch?.[1] || '';

  // Explicitly bind the SHEIN session address to United Arab Emirates (countryId: 224)
  try {
    const updateAddressUrl = new URL(
      'https://m.shein.com/ar/api/common/userInfoManager/update'
    );
    const updateRes = await safeSheinFetch(updateAddressUrl, {
      method: 'POST',
      headers: {
        'User-Agent': MOBILE_UA,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
        'x-requested-with': 'XMLHttpRequest',
        'x-csrf-token': csrfToken,
        Cookie: serializeCookieMap(cookieMap),
        Origin: 'https://m.shein.com',
        Referer: landingUrl.toString(),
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
    });
    mergeCookiesFromHeaders(cookieMap, updateRes.response.headers);
    cookieMap.set('currency', 'USD');
    cookieMap.set('language', 'ar');
  } catch {
    // Proceed even if session address update endpoint is temporarily unavailable
  }

  const bffUrl = new URL(
    'https://m.shein.com/ar/bff-api/order/cart/share/landing?_ver=1.1.8&_lang=ar'
  );

  const apiRes = await safeSheinFetch(bffUrl, {
    method: 'POST',
    headers: {
      'User-Agent': MOBILE_UA,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/plain, */*',
      'x-requested-with': 'XMLHttpRequest',
      'x-csrf-token': csrfToken,
      AppCurrency: 'USD',
      AppLanguage: 'ar',
      Cookie: serializeCookieMap(cookieMap),
      Origin: 'https://m.shein.com',
      Referer: landingUrl.toString(),
    },
    body: JSON.stringify({
      groupId,
      localCountry: uaeCountry,
      userLocalSizeCountry: '',
    }),
  });

  let payload: {
    code?: string;
    msg?: string;
    info?: {
      title?: string;
      normalProducts?: RawSheinProduct[];
      outStock?: RawSheinProduct[];
      unavailable?: RawSheinProduct[];
    };
  };

  try {
    payload = JSON.parse(apiRes.text);
  } catch {
    throw new Error('SHEIN_INVALID_JSON');
  }

  if (payload.code !== '0' || !payload.info) {
    throw new Error('SHEIN_CART_UNAVAILABLE');
  }

  const normalRaw = Array.isArray(payload.info.normalProducts)
    ? payload.info.normalProducts
    : [];
  const outStockRaw = Array.isArray(payload.info.outStock)
    ? payload.info.outStock
    : [];
  const unavailableRaw = Array.isArray(payload.info.unavailable)
    ? payload.info.unavailable
    : [];

  const items = mergeDuplicateProducts(
    normalRaw.map((p, idx) => normalizeProduct(p, idx, true))
  );
  const unavailableItems = mergeDuplicateProducts(
    [...outStockRaw, ...unavailableRaw].map((p, idx) =>
      normalizeProduct(p, idx, false)
    )
  );

  const totalUsd =
    Math.round(items.reduce((sum, item) => sum + item.priceUsd * item.quantity, 0) * 100) /
    100;
  const totalIqd = Math.round(totalUsd * IQD_EXCHANGE_RATE);

  return {
    title: payload.info.title || 'سلة شي إن',
    exchangeRate: IQD_EXCHANGE_RATE,
    items,
    unavailableItems,
    totalUsd,
    totalIqd,
  };
}

interface SharedFenderCartItem {
  sku: string;
  name: string;
  colorName: string;
  size: string;
  quantity: number;
  priceUsd: number;
  originalPriceUsd: number | null;
  image: string;
  source: 'store' | 'shein-link';
}

interface SharedFenderCartRecord {
  shareId: string;
  createdAt: string;
  items: SharedFenderCartItem[];
  importedSheinUrl: string | null;
  promoCode: string | null;
  promoDiscountPercent: number;
  totalCount: number;
  subtotalOriginalIqd: number;
  totalAfterDiscountIqd: number;
  totalAfterDiscountUsd: number;
  totalSavingsIqd: number;
}

const sharedCartStore = new Map<string, SharedFenderCartRecord>();
const MAX_SHARED_CARTS = 500;

function generateShareId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'FN';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function sanitizeSharedCartItem(raw: unknown): SharedFenderCartItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 180) : '';
  if (!name) return null;
  const sku = typeof obj.sku === 'string' ? obj.sku.trim().slice(0, 48) : '';
  const colorName =
    typeof obj.colorName === 'string' ? obj.colorName.trim().slice(0, 48) : '';
  const size = typeof obj.size === 'string' ? obj.size.trim().slice(0, 32) : '';
  const quantity = Math.max(1, Math.min(99, Math.round(Number(obj.quantity) || 1)));
  const priceUsd = Math.max(0, Math.min(10000, Number(obj.priceUsd) || 0));
  const rawOrig = obj.originalPriceUsd !== null && obj.originalPriceUsd !== undefined
    ? Number(obj.originalPriceUsd)
    : null;
  const originalPriceUsd =
    rawOrig !== null && Number.isFinite(rawOrig) && rawOrig > priceUsd
      ? Math.min(10000, rawOrig)
      : null;
  const rawImage = typeof obj.image === 'string' ? obj.image.trim().slice(0, 500) : '';
  const image =
    rawImage.startsWith('/src/assets/') || rawImage.startsWith('/assets/')
      ? rawImage
      : sanitizeImageUrl(rawImage);
  const source = obj.source === 'shein-link' ? 'shein-link' : 'store';

  return {
    sku,
    name,
    colorName,
    size,
    quantity,
    priceUsd: Math.round(priceUsd * 100) / 100,
    originalPriceUsd:
      originalPriceUsd !== null ? Math.round(originalPriceUsd * 100) / 100 : null,
    image,
    source,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  const handleChannels = async (_req: Request, res: Response) => {
    const mapDept = (c: (typeof CORE_SHEIN_CHANNELS)[number]) => ({
      id: c.id,
      label: c.label,
      kind: c.kind,
      subcategories: (c.subcategories || []).map((s) => ({
        id: s.id,
        label: s.label,
        keyword: s.keyword,
      })),
    });
    try {
      const trends = await fetchSheinTrendTabs();
      res.json({
        departments: CORE_SHEIN_CHANNELS.map(mapDept),
        trends: trends.map((t) => ({
          id: t.id,
          label: t.label,
          kind: t.kind,
        })),
      });
    } catch {
      res.json({
        departments: CORE_SHEIN_CHANNELS.map(mapDept),
        trends: [],
      });
    }
  };

  const handleCatalog = async (req: Request, res: Response) => {
    const channel =
      typeof req.query.channel === 'string' && req.query.channel.trim()
        ? req.query.channel.trim().slice(0, 40)
        : 'all';
    const sub =
      typeof req.query.sub === 'string' && req.query.sub.trim()
        ? req.query.sub.trim().slice(0, 40)
        : '';
    const page = Number.parseInt(String(req.query.page ?? '1'), 10) || 1;

    try {
      const data = await fetchSheinCatalogPage({ channel, sub, page });
      data.items = applySyncedStockToItems(data.items);
      res.json(data);
    } catch {
      res.status(502).json({
        error: 'تعذر تحميل المنتجات من متجر فندر حالياً. يرجى المحاولة مرة أخرى.',
      });
    }
  };

  const handleProductDetail = async (req: Request, res: Response) => {
    const goodsId = String(req.params.goodsId || '').trim();
    if (!/^\d{4,20}$/.test(goodsId)) {
      res.status(400).json({ error: 'معرف المنتج غير صحيح.' });
      return;
    }

    try {
      const detail = await fetchSheinProductDetail(goodsId);
      res.json(detail);
    } catch {
      res.status(502).json({
        error: 'تعذر تحميل تفاصيل المنتج من متجر فندر حالياً. يرجى المحاولة مجدداً.',
      });
    }
  };

  const handleSearch = async (req: Request, res: Response) => {
    const q =
      typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 200) : '';
    if (!q) {
      res.json({ items: [], suggestions: [] });
      return;
    }

    try {
      const result = await searchSheinLive(q);
      res.json(result);
    } catch {
      res.status(502).json({
        error: 'تعذر البحث في منتجات فندر حالياً. يرجى المحاولة مرة أخرى.',
      });
    }
  };

  app.get('/api/r2/status', (_req: Request, res: Response) => {
    res.json({
      configured: Boolean(getR2AdminToken()),
      workerUrl: R2_WORKER_URL,
    });
  });

  app.post('/api/r2/upload', (req: Request, res: Response) => {
    r2UploadMiddleware.single('file')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        const msg = uploadErr instanceof Error ? uploadErr.message : '';
        if (msg === 'INVALID_IMAGE_TYPE') {
          res.status(400).json({ error: 'يرجى رفع صورة بصيغة JPG أو PNG أو WebP فقط.' });
          return;
        }
        res.status(400).json({ error: 'حجم الصورة يتجاوز الحد المسموح به (6 ميجابايت).' });
        return;
      }

      const caller = await requireVerifiedFirebaseUser(req);
      if (!caller) {
        res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب موثق لرفع الصورة.' });
        return;
      }

      const purposeRaw = typeof req.body?.purpose === 'string' ? req.body.purpose.trim() : 'receipt';
      const purpose = purposeRaw === 'product' ? 'product' : 'receipt';
      if (purpose === 'product' && !caller.isAdmin) {
        res.status(403).json({ error: 'غير مصرح لك برفع صور المنتجات. الصلاحية للإدارة فقط.' });
        return;
      }

      const file = req.file;
      if (!file || !file.buffer || file.buffer.byteLength === 0) {
        res.status(400).json({ error: 'لم يتم إرفاق أي ملف صورة للرفع.' });
        return;
      }

      const r2Token = getR2AdminToken();
      if (!r2Token) {
        res.status(503).json({
          error: 'خدمة تخزين الصور R2 غير مهيأة بعد: يرجى ضبط R2_ADMIN_TOKEN في متغيرات البيئة على الخادم.',
        });
        return;
      }

      try {
        const ext = file.mimetype === 'image/webp'
          ? 'webp'
          : file.mimetype === 'image/png'
            ? 'png'
            : 'jpg';
        const safePrefix = purpose === 'product' ? 'product' : 'receipt';
        const safeFilename = `${safePrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

        const form = new FormData();
        const blob = new Blob([new Uint8Array(file.buffer)], { type: file.mimetype });
        form.append('file', blob, safeFilename);

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15_000);
        let workerRes: globalThis.Response;
        try {
          workerRes = await fetch(`${R2_WORKER_URL}/upload`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${r2Token}`,
            },
            body: form,
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timer);
        }

        const rawText = await workerRes.text();
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          parsed = {};
        }

        if (!workerRes.ok) {
          res.status(workerRes.status >= 400 && workerRes.status < 500 ? workerRes.status : 502).json({
            error:
              typeof parsed.error === 'string' && parsed.error
                ? parsed.error
                : 'تعذر رفع الصورة إلى Cloudflare R2.',
          });
          return;
        }

        const normalized = normalizeR2ImageUrl({
          key: typeof parsed.key === 'string' ? parsed.key : undefined,
          url: typeof parsed.url === 'string' ? parsed.url : undefined,
        });

        if (!normalized.url) {
          res.status(502).json({ error: 'استجابة خادم الصور R2 لا تحتوي على رابط صالح.' });
          return;
        }

        res.json({
          success: true,
          key: normalized.key,
          url: normalized.url,
          size: file.buffer.byteLength,
        });
      } catch {
        res.status(502).json({ error: 'تعذر الاتصال بخادم صور Cloudflare R2 حالياً.' });
      }
    });
  });

  app.delete('/api/r2/delete', async (req: Request, res: Response) => {
    const caller = await requireVerifiedFirebaseUser(req);
    if (!caller) {
      res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب الإدارة أولاً.' });
      return;
    }
    if (!caller.isAdmin) {
      res.status(403).json({ error: 'حذف الصور متاح لحساب الإدارة فقط.' });
      return;
    }

    const rawKey = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
    const cleanKey = rawKey.replace(/^\/+/, '');
    if (!cleanKey || cleanKey.length > 300 || cleanKey.includes('..') || !/^[a-zA-Z0-9_.\-\/]+$/.test(cleanKey)) {
      res.status(400).json({ error: 'مفتاح الصورة غير صالح.' });
      return;
    }

    const r2Token = getR2AdminToken();
    if (!r2Token) {
      res.status(503).json({
        error: 'خدمة تخزين الصور R2 غير مهيأة بعد: يرجى ضبط R2_ADMIN_TOKEN في الخادم.',
      });
      return;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12_000);
      let workerRes: globalThis.Response;
      try {
        workerRes = await fetch(`${R2_WORKER_URL}/delete`, {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${r2Token}`,
          },
          body: JSON.stringify({ key: cleanKey }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      if (!workerRes.ok) {
        res.status(502).json({ error: 'تعذر حذف الصورة من Cloudflare R2.' });
        return;
      }

      res.json({ success: true, key: cleanKey });
    } catch {
      res.status(502).json({ error: 'تعذر الاتصال بخادم Cloudflare R2 لحذف الصورة.' });
    }
  });

  app.get('/api/fender/channels', handleChannels);
  app.get('/api/shein/channels', handleChannels);
  app.get('/api/fender/catalog', handleCatalog);
  app.get('/api/shein/catalog', handleCatalog);
  app.get('/api/fender/product/:goodsId', handleProductDetail);
  app.get('/api/shein/product/:goodsId', handleProductDetail);
  app.get('/api/fender/search', handleSearch);
  app.get('/api/shein/search', handleSearch);

  app.post('/api/admin/shein-cart-link', async (req: Request, res: Response) => {
    const caller = await requireVerifiedFirebaseUser(req);
    if (!caller) {
      res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب الإدارة أولاً.' });
      return;
    }
    if (!caller.isAdmin) {
      res.status(403).json({ error: 'هذه الميزة مخصصة لحساب الإدارة فقط.' });
      return;
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'لا توجد منتجات في هذا الطلب.' });
      return;
    }

    try {
      const result = await createSheinShareCartLink(rawItems);
      res.json(result);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'UNKNOWN';
      if (code === 'NO_SHEIN_GOODS' || code === 'NO_SHEIN_SKUS') {
        res.status(400).json({
          error: 'المنتجات في هذا الطلب مخصصة يدوياً ولا تملك معرف شي إن.',
        });
        return;
      }
      res.status(502).json({
        error: 'تعذر توليد رابط سلة شي إن حالياً. يمكنك فتح المنتجات بشكل فردي أو المحاولة لاحقاً.',
      });
    }
  });

  app.post('/api/fender-cart/share', (req: Request, res: Response) => {
    const rawItems: unknown[] = Array.isArray(req.body?.items)
      ? req.body.items
      : [];
    const items: SharedFenderCartItem[] = rawItems
      .slice(0, 80)
      .map((entry) => sanitizeSharedCartItem(entry))
      .filter((item): item is SharedFenderCartItem => item !== null);

    if (items.length === 0) {
      res.status(400).json({ error: 'السلة فارغة ولا يمكن إنشاء رابط مشاركة.' });
      return;
    }

    const promoCode =
      typeof req.body?.promoCode === 'string' && req.body.promoCode.trim()
        ? req.body.promoCode.trim().toUpperCase().slice(0, 24)
        : null;
    const promoDiscountPercent = Math.max(
      0,
      Math.min(50, Math.round(Number(req.body?.promoDiscountPercent) || 0))
    );
    const importedSheinUrlRaw =
      typeof req.body?.importedSheinUrl === 'string'
        ? req.body.importedSheinUrl.trim()
        : '';
    const validatedShein = importedSheinUrlRaw
      ? extractSheinUrl(importedSheinUrlRaw)
      : null;

    const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
    const originalUsd = items.reduce(
      (sum, item) => sum + (item.originalPriceUsd ?? item.priceUsd) * item.quantity,
      0
    );
    const saleUsd = items.reduce(
      (sum, item) => sum + item.priceUsd * item.quantity,
      0
    );
    const afterPromoUsd =
      Math.round(saleUsd * (1 - promoDiscountPercent / 100) * 100) / 100;
    const subtotalOriginalIqd = Math.round(originalUsd * IQD_EXCHANGE_RATE);
    const totalAfterDiscountIqd = Math.round(afterPromoUsd * IQD_EXCHANGE_RATE);
    const totalSavingsIqd = Math.max(0, subtotalOriginalIqd - totalAfterDiscountIqd);

    let shareId = generateShareId();
    while (sharedCartStore.has(shareId)) {
      shareId = generateShareId();
    }

    if (sharedCartStore.size >= MAX_SHARED_CARTS) {
      const oldestKey = sharedCartStore.keys().next().value;
      if (oldestKey) sharedCartStore.delete(oldestKey);
    }

    const record: SharedFenderCartRecord = {
      shareId,
      createdAt: new Date().toISOString(),
      items,
      importedSheinUrl: validatedShein ? validatedShein.toString() : null,
      promoCode,
      promoDiscountPercent,
      totalCount,
      subtotalOriginalIqd,
      totalAfterDiscountIqd,
      totalAfterDiscountUsd: afterPromoUsd,
      totalSavingsIqd,
    };

    sharedCartStore.set(shareId, record);
    res.json({ shareId, record });
  });

  app.get('/api/fender-cart/:shareId', (req: Request, res: Response) => {
    const shareId = String(req.params.shareId || '').trim().toUpperCase();
    if (!/^FN[A-Z0-9]{4,12}$/.test(shareId)) {
      res.status(400).json({ error: 'معرف السلة غير صالح.' });
      return;
    }
    const record = sharedCartStore.get(shareId);
    if (!record) {
      res.status(404).json({ error: 'لم يتم العثور على هذه السلة أو انتهت صلاحيتها.' });
      return;
    }
    res.json(record);
  });

  app.get('/c/:shareId', (req: Request, res: Response) => {
    const shareId = String(req.params.shareId || '').trim().toUpperCase();
    if (!/^FN[A-Z0-9]{4,12}$/.test(shareId)) {
      res.redirect(302, '/');
      return;
    }
    res.redirect(302, `/?cart=${encodeURIComponent(shareId)}`);
  });

  app.post('/api/shein-cart', async (req: Request, res: Response) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const validatedUrl = extractSheinUrl(rawUrl);

    if (!validatedUrl) {
      res.status(400).json({
        error: 'يرجى إدخال رابط سلة شي إن صحيح (مثل رابط onelink.shein.com أو m.shein.com).',
      });
      return;
    }

    try {
      const { groupId, localCountry } = await resolveCartGroupId(validatedUrl);
      const cartData = await fetchSheinCartData(groupId, localCountry);

      if (cartData.items.length === 0 && cartData.unavailableItems.length === 0) {
        res.status(404).json({
          error: 'هذه السلة فارغة أو انتهت صلاحية رابط المشاركة.',
        });
        return;
      }

      res.json(cartData);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'UNKNOWN';
      if (code === 'GROUP_ID_NOT_FOUND') {
        res.status(400).json({
          error:
            'لم نتمكن من قراءة السلة من هذا الرابط. تأكد من نسخ رابط "مشاركة السلة" وليس رابط منتج واحد.',
        });
        return;
      }
      if (code === 'SHEIN_CART_UNAVAILABLE') {
        res.status(404).json({
          error: 'تعذر العثور على السلة. ربما انتهت صلاحية رابط المشاركة أو تم حذفها.',
        });
        return;
      }
      res.status(502).json({
        error: 'تعذر الاتصال بخوادم شي إن حالياً. يرجى المحاولة مرة أخرى بعد لحظات.',
      });
    }
  });

  app.get('/p/:goodsId', (req: Request, res: Response) => {
    const rawGoodsId = String(req.params.goodsId || '').trim();
    if (!/^\d{1,20}$/.test(rawGoodsId)) {
      res.redirect(302, '/');
      return;
    }

    const encodedData = encodeURIComponent(
      JSON.stringify({ goods_id: rawGoodsId })
    );
    const appDeepLink = `sheinlink://applink/goods/${rawGoodsId}?data=${encodedData}`;
    const webFallbackUrl = `https://m.shein.com/ar/product-p-${rawGoodsId}.html?countryCode=AE`;
    const androidIntentLink = `intent://applink/goods/${rawGoodsId}?data=${encodedData}#Intent;scheme=sheinlink;package=com.zzkko;S.browser_fallback_url=${encodeURIComponent(webFallbackUrl)};end`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(`<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>فتح المنتج في تطبيق شي إن | فندر</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #F6F6F3;
        color: #0D0D0D;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
      }
      .card {
        width: 100%;
        max-width: 380px;
        background: #FFFFFF;
        border: 1px solid #E5E5E0;
        border-radius: 20px;
        padding: 24px 20px;
        text-align: center;
      }
      .badge {
        width: 44px;
        height: 44px;
        margin: 0 auto 14px;
        border-radius: 12px;
        background: #FACC15;
        color: #0D0D0D;
        font-weight: 800;
        font-size: 20px;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      h1 { font-size: 18px; font-weight: 700; margin-bottom: 8px; }
      p { font-size: 13px; color: #5E5E5A; line-height: 1.6; margin-bottom: 20px; }
      .btn-primary {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 48px;
        background: #FACC15;
        color: #0D0D0D;
        font-weight: 700;
        font-size: 14px;
        border-radius: 12px;
        text-decoration: none;
        margin-bottom: 10px;
      }
      .btn-secondary {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 44px;
        background: #0D0D0D;
        color: #FFFFFF;
        font-weight: 600;
        font-size: 13px;
        border-radius: 12px;
        text-decoration: none;
      }
    </style>
  </head>
  <body>
    <main class="card">
      <div class="badge">ف</div>
      <h1>جاري فتح المنتج في تطبيق شي إن...</h1>
      <p>إذا لم يفتح تطبيق شي إن تلقائياً، اضغط على الزر أدناه لفتح المنتج مباشرةً في التطبيق.</p>
      <a id="open-app" class="btn-primary" href="${appDeepLink}">فتح في تطبيق شي إن</a>
      <a class="btn-secondary" href="${webFallbackUrl}">فتح عبر المتصفح</a>
    </main>
    <script>
      (function () {
        var ua = navigator.userAgent || '';
        var isAndroid = /Android/i.test(ua);
        var isIOS = /iPhone|iPad|iPod/i.test(ua);
        var appDeepLink = ${JSON.stringify(appDeepLink)};
        var androidIntentLink = ${JSON.stringify(androidIntentLink)};
        var webFallbackUrl = ${JSON.stringify(webFallbackUrl)};

        var appBtn = document.getElementById('open-app');
        if (isAndroid && appBtn) {
          appBtn.setAttribute('href', androidIntentLink);
        }

        if (!isIOS && !isAndroid) {
          window.location.replace(webFallbackUrl);
          return;
        }

        var appOpened = false;
        function markOpened() { appOpened = true; }
        document.addEventListener('visibilitychange', function () {
          if (document.hidden) markOpened();
        });
        window.addEventListener('pagehide', markOpened);
        window.addEventListener('blur', markOpened);

        window.location.href = isAndroid ? androidIntentLink : appDeepLink;

        if (isIOS) {
          setTimeout(function () {
            if (!appOpened && !document.hidden) {
              window.location.href = webFallbackUrl;
            }
          }, 3500);
        }
      })();
    </script>
  </body>
</html>`);
  });

  app.get('/firebase-applet-config.json', (_req: Request, res: Response) => {
    res.sendFile(path.resolve(__dirname, 'firebase-applet-config.json'));
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
    // Silently verify stock availability every 12 hours in the background
    try {
      const htmlPath = path.resolve(__dirname, 'index.html');
      const htmlRaw = fs.readFileSync(htmlPath, 'utf8');
      const seedIds = Array.from(
        new Set(Array.from(htmlRaw.matchAll(/"goodsId":"(\d{4,20})"/g)).map((m) => m[1]))
      );
      startSilentStockSyncScheduler(seedIds);
    } catch {
      startSilentStockSyncScheduler([]);
    }
  });
}

startServer();
