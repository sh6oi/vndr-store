export const IQD_EXCHANGE_RATE = 1520;

export interface CartProduct {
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

export interface SheinCartResponse {
  title: string;
  exchangeRate: number;
  items: CartProduct[];
  unavailableItems: CartProduct[];
  totalUsd: number;
  totalIqd: number;
}
