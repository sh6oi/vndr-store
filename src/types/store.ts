export interface ChannelTab {
  id: string;
  label: string;
  kind: 'channel' | 'trend';
}

export interface LiveSheinProduct {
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
}

export interface SheinColorVariant {
  goodsId: string;
  name: string;
  swatchImage: string;
  mainImage: string;
  active: boolean;
}

export interface SheinSizeOption {
  id: string;
  name: string;
  skuCode: string;
  stock: number;
  inStock: boolean;
  priceUsd: number | null;
  measurements: { label: string; value: string }[];
}

export interface SheinProductDetail {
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
  colors: SheinColorVariant[];
  sizes: SheinSizeOption[];
  attributes: { name: string; value: string }[];
  productUrl: string;
}

export interface FenderCartItem {
  key: string;
  productId: string;
  sku: string;
  goodsId?: string;
  name: string;
  subBrand?: string;
  colorName: string;
  colorSwatch?: string;
  size: string;
  priceUsd: number;
  originalPriceUsd: number | null;
  quantity: number;
  image: string;
  source: 'store' | 'shein-link';
  productUrl?: string | null;
}

export interface SharedFenderCartItem {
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

export interface SharedFenderCartRecord {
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
