import type { ChannelTab } from '../types/store';

export const DEFAULT_DEPARTMENTS: ChannelTab[] = [
  { id: 'all', label: 'الكل', kind: 'channel' },
  { id: 'women', label: 'نساء', kind: 'channel' },
  { id: 'men', label: 'رجال', kind: 'channel' },
  { id: 'kids', label: 'أطفال', kind: 'channel' },
  { id: 'plussize', label: 'مقاسات كبيرة', kind: 'channel' },
  { id: 'modest', label: 'فساتين وعبايات', kind: 'channel' },
];

export const PROMO_CODES: Record<string, { percent: number; label: string }> = {
  FENDER10: { percent: 10, label: 'خصم إضافي 10% من متجر فيندر' },
  FENDER5: { percent: 5, label: 'خصم إضافي 5% للعملاء' },
  VIP15: { percent: 15, label: 'خصم VIP بقيمة 15%' },
};
