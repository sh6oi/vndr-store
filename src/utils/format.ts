import { IQD_EXCHANGE_RATE, type CartProduct } from '../types/cart';
import type { FenderCartItem } from '../types/store';

export const FENDER_INSTAGRAM_HANDLE = 'vndr1q';
export const FENDER_INSTAGRAM_PROFILE_URL = 'https://www.instagram.com/vndr1q/';

const usdFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const iqdFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

export function formatUsd(amount: number): string {
  return `$${usdFormatter.format(amount)}`;
}

export function toIqd(usdAmount: number, rate: number = IQD_EXCHANGE_RATE): number {
  return Math.round(usdAmount * rate);
}

export function formatIqd(iqdAmount: number): string {
  return `${iqdFormatter.format(iqdAmount)} د.ع`;
}

export function formatCompactCount(count: number): string {
  if (count >= 1000) {
    return `+${(count / 1000).toFixed(1).replace(/\.0$/, '')} ألف`;
  }
  return `+${count}`;
}

const URL_EXTRACT_REGEX =
  /https?:\/\/[^\s<>"'\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+/i;

export function extractCleanLink(rawInput: string): string {
  const match = rawInput.trim().match(URL_EXTRACT_REGEX);
  return match ? match[0].replace(/[.,،;!?)]+$/, '') : rawInput.trim();
}

export function sanitizeCartInput(rawInput: string): string {
  const match = rawInput.match(URL_EXTRACT_REGEX);
  if (match) {
    return match[0].replace(/[.,،;!?)]+$/, '');
  }
  return rawInput;
}

export function getProductAppUrl(item: CartProduct): string {
  const cleanGoodsId = item.goodsId.trim();
  if (
    /^\d{1,20}$/.test(cleanGoodsId) &&
    typeof window !== 'undefined' &&
    /^https?:\/\//i.test(window.location.origin)
  ) {
    return `${window.location.origin}/p/${cleanGoodsId}`;
  }
  return (item.productUrl || item.name).trim();
}

export interface CartFinancialSummary {
  totalCount: number;
  originalSubtotalUsd: number;
  originalSubtotalIqd: number;
  saleSubtotalUsd: number;
  saleSubtotalIqd: number;
  productDiscountIqd: number;
  promoDiscountIqd: number;
  totalSavingsIqd: number;
  savingsPercent: number;
  finalUsd: number;
  finalIqd: number;
}

export function calculateFenderCartSummary(
  items: FenderCartItem[],
  promoDiscountPercent: number = 0
): CartFinancialSummary {
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);

  const originalSubtotalUsd =
    Math.round(
      items.reduce(
        (sum, item) => sum + (item.originalPriceUsd ?? item.priceUsd) * item.quantity,
        0
      ) * 100
    ) / 100;

  const saleSubtotalUsd =
    Math.round(
      items.reduce((sum, item) => sum + item.priceUsd * item.quantity, 0) * 100
    ) / 100;

  const clampedPromo = Math.max(0, Math.min(50, promoDiscountPercent));
  const finalUsd =
    Math.round(saleSubtotalUsd * (1 - clampedPromo / 100) * 100) / 100;

  const originalSubtotalIqd = toIqd(originalSubtotalUsd);
  const saleSubtotalIqd = toIqd(saleSubtotalUsd);
  const finalIqd = toIqd(finalUsd);
  const productDiscountIqd = Math.max(0, originalSubtotalIqd - saleSubtotalIqd);
  const promoDiscountIqd = Math.max(0, saleSubtotalIqd - finalIqd);
  const totalSavingsIqd = Math.max(0, originalSubtotalIqd - finalIqd);
  const savingsPercent =
    originalSubtotalIqd > 0
      ? Math.round((totalSavingsIqd / originalSubtotalIqd) * 100)
      : 0;

  return {
    totalCount,
    originalSubtotalUsd,
    originalSubtotalIqd,
    saleSubtotalUsd,
    saleSubtotalIqd,
    productDiscountIqd,
    promoDiscountIqd,
    totalSavingsIqd,
    savingsPercent,
    finalUsd,
    finalIqd,
  };
}

export function buildFenderOrderMessage(params: {
  items: FenderCartItem[];
  summary: CartFinancialSummary;
  shareUrl: string;
  importedSheinUrl?: string | null;
  promoCode?: string | null;
}): string {
  const { items, summary, shareUrl, importedSheinUrl, promoCode } = params;

  const lines: string[] = [
    'مرحباً متجر فيندر، أرغب بتثبيت طلبي التالي:',
    '',
  ];

  if (shareUrl) {
    lines.push(`رابط السلة: ${shareUrl}`);
  }

  if (importedSheinUrl) {
    lines.push(`رابط سلة شي إن: ${importedSheinUrl}`);
  }

  lines.push(
    '',
    `عدد القطع: ${summary.totalCount} ${summary.totalCount === 1 ? 'قطعة' : 'قطع'}`,
    `السعر قبل الخصم: ${formatIqd(summary.originalSubtotalIqd)}`
  );

  if (summary.totalSavingsIqd > 0) {
    lines.push(
      `إجمالي الخصم: -${formatIqd(summary.totalSavingsIqd)} (${summary.savingsPercent}%)`
    );
  }

  if (promoCode) {
    lines.push(`كود الخصم: ${promoCode}`);
  }

  lines.push(
    `السعر المقدر النهائي: ${formatIqd(summary.finalIqd)} (${formatUsd(summary.finalUsd)})`,
    '',
    'تفاصيل المنتجات:'
  );

  const displayed = items.slice(0, 15);
  displayed.forEach((item, index) => {
    const lineIqd = toIqd(Math.round(item.priceUsd * item.quantity * 100) / 100);
    const variantParts = [item.colorName, item.size].filter(Boolean).join(' / ');
    const skuPart = item.sku ? ` [${item.sku}]` : '';
    lines.push(
      `${index + 1}. ${item.name}${skuPart} — ${variantParts || 'قياسي'} × ${item.quantity} (${formatIqd(lineIqd)})`
    );
  });

  if (items.length > displayed.length) {
    lines.push(`+ ${items.length - displayed.length} منتجات إضافية داخل رابط السلة أعلاه.`);
  }

  return lines.join('\n');
}

export function buildInstagramDmUrl(orderMessage: string): string {
  const trimmed = orderMessage.trim();
  if (!trimmed) {
    return `https://ig.me/m/${FENDER_INSTAGRAM_HANDLE}`;
  }
  // Keep URL query length safely within mobile deep-link limits (~1400 chars encoded)
  const truncated =
    trimmed.length > 780
      ? `${trimmed.slice(0, 740)}\n...\n(الرسالة الكاملة منسوخة في الحافظة — اضغط لصق)`
      : trimmed;
  return `https://ig.me/m/${FENDER_INSTAGRAM_HANDLE}?text=${encodeURIComponent(truncated)}`;
}

export function buildOrderMessage(
  items: CartProduct[],
  cartUrl: string,
  totalUsd: number,
  totalIqd: number
): string {
  const grouped: {
    key: string;
    imageLink: string;
    quantity: number;
  }[] = [];

  for (const item of items) {
    const key = `${item.goodsId || item.image || item.name}|${item.variant.trim()}`;
    const imageLink = (item.image || getProductAppUrl(item)).trim();
    const existing = grouped.find((g) => g.key === key);
    if (existing) {
      existing.quantity += item.quantity;
    } else {
      grouped.push({
        key,
        imageLink,
        quantity: item.quantity,
      });
    }
  }

  const repeatedItems = grouped.filter((entry) => entry.quantity > 1);
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const cleanUrl = extractCleanLink(cartUrl);

  const sections: string[] = ['أريد أن أقوم بطلب هذه السلة:'];

  if (cleanUrl) {
    sections.push('', `رابط السلة:\n${cleanUrl}`);
  }

  sections.push(
    '',
    `عدد القطع: ${totalCount}`,
    `السعر النهائي بالدولار: ${formatUsd(totalUsd)}`,
    `السعر النهائي بالدينار العراقي: ${formatIqd(totalIqd)}`
  );

  if (repeatedItems.length > 0) {
    const repeatedBlock = repeatedItems
      .map((entry) => `${entry.imageLink} (${entry.quantity})`)
      .join('\n──────────\n');
    sections.push('', 'المنتجات المكررة:', repeatedBlock);
  }

  return sections.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
