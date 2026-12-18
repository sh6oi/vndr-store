import fs from 'node:fs';

export const SHEIN_IQD_RATE = 1520;
export const SHEIN_USD_MULTIPLIER = 1.0746;

const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

const REQUEST_TIMEOUT_MS = 14_000;
const SESSION_TTL_MS = 12 * 60 * 1000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const REAL_PRICE_TTL_MS = 30 * 60 * 1000;
const STOCK_SYNC_INTERVAL_MS = 12 * 60 * 60 * 1000; // Silent verification every 12 hours
const STOCK_CACHE_FILE = '/tmp/fender_stock_sync_v1.json';
const MAX_INDEX_SIZE = 12_000;
const MAX_REAL_PRICE_CACHE = 15_000;

export interface SheinSubcategoryConfig {
  id: string;
  label: string;
  keyword: string;
}

export interface SheinChannelConfig {
  id: string;
  label: string;
  kind: 'channel' | 'trend';
  channelId?: string;
  realCateIds?: string;
  keywordsPool?: string[];
  subcategories?: SheinSubcategoryConfig[];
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
    subcategories: [],
  },
  {
    id: 'electronics',
    label: 'إلكترونيات',
    kind: 'channel',
    keywordsPool: [
      'إلكترونيات سماعات شاحن',
      'اكسسوارات هاتف كفر شاحن',
      'ساعة ذكية بلوتوث',
      'ماوس كيبورد قيمنق إضاءة',
      'كاميرا ميكروفون حامل تصوير',
      'شاحن لاسلكي باور بانك',
    ],
    subcategories: [
      { id: 'earbuds', label: 'سماعات بلوتوث وإيربودز', keyword: 'سماعة بلوتوث لاسلكية إيربودز' },
      { id: 'phone_cases', label: 'كفرات وإكسسوارات هاتف', keyword: 'كفر جوال ايفون حماية شاشة' },
      { id: 'chargers', label: 'شواحن سريعة وباور بانك', keyword: 'شاحن سريع باور بانك لاسلكي' },
      { id: 'smartwatch', label: 'ساعات ذكية وأساور', keyword: 'ساعة ذكية بلوتوث سوار' },
      { id: 'gaming_gear', label: 'إكسسوارات قيمنق وكيبورد', keyword: 'ماوس كيبورد قيمنق rgb' },
      { id: 'camera_gear', label: 'كاميرات وحوامل تصوير', keyword: 'حامل تصوير رينج لايت ميكروفون' },
      { id: 'smart_lights', label: 'إضاءة RGB ولمبات ذكية', keyword: 'إضاءة ليد rgb ذكية' },
      { id: 'cables', label: 'كابلات ومحولات USB-C', keyword: 'كابل شحن تايب سي محول' },
      { id: 'speakers', label: 'مكبرات صوت سبيكر', keyword: 'سبيكر بلوتوث مكبر صوت' },
      { id: 'laptop_acc', label: 'إكسسوارات لابتوب ومكتب', keyword: 'حامل لابتوب ماوس باد' },
    ],
  },
  {
    id: 'toys',
    label: 'ألعاب',
    kind: 'channel',
    keywordsPool: [
      'ألعاب أطفال',
      'ألعاب تركيب ليغو',
      'سيارة تحكم عن بعد لعبة',
      'ألعاب تعليمية ذكاء',
      'يد تحكم ألعاب فيديو',
      'مجسمات دمى ألعاب',
    ],
    subcategories: [
      { id: 'blocks', label: 'ألعاب تركيب وليغو', keyword: 'ألعاب تركيب مكعبات ليغو' },
      { id: 'rc_cars', label: 'سيارات تحكم عن بعد', keyword: 'سيارة تحكم عن بعد لعبة' },
      { id: 'educational', label: 'ألعاب تعليمية وذكاء', keyword: 'ألعاب تعليمية ذكاء أطفال' },
      { id: 'video_games', label: 'يد تحكم وألعاب فيديو', keyword: 'يد تحكم ألعاب فيديو قيمنق' },
      { id: 'dolls', label: 'دمى ومجسمات', keyword: 'دمية مجسمات ألعاب' },
      { id: 'girls_toys', label: 'ألعاب بنات ومطابخ', keyword: 'لعبة مطبخ بنات مكياج أطفال' },
      { id: 'drones', label: 'طائرات درون وروبوت', keyword: 'طائرة لعبة تحكم روبوت' },
      { id: 'board_games', label: 'ألعاب عائلية وبازل', keyword: 'ألعاب لوحية بازل ورق' },
      { id: 'plush', label: 'ألعاب قطنية محشوة', keyword: 'دمية محشوة لعبة قطنية' },
      { id: 'outdoor_toys', label: 'ألعاب حركية وحدائق', keyword: 'ألعاب أطفال خارجية كرة' },
    ],
  },
  {
    id: 'home',
    label: 'منزل ومطبخ',
    kind: 'channel',
    keywordsPool: [
      'منزل ومطبخ تنظيم',
      'أدوات مطبخ',
      'ديكور منزلي إضاءة',
      'مفروشات غرف نوم',
      'أدوات تخزين منزلية',
    ],
    subcategories: [
      { id: 'kitchen_tools', label: 'أدوات مطبخ وتحضير', keyword: 'أدوات مطبخ سيليكون تقطيع' },
      { id: 'organizers', label: 'منظمات وتخزين منزلي', keyword: 'صندوق تنظيم تخزين ملابس' },
      { id: 'decor', label: 'ديكور وإضاءة منزلية', keyword: 'ديكور منزلي مصباح لوحة' },
      { id: 'bedding', label: 'مفروشات ووسائد نوم', keyword: 'طقم سرير مفروشات وسادة' },
      { id: 'serving', label: 'أطقم تقديم وضيافة', keyword: 'صحون تقديم ضيافة صينية' },
      { id: 'coffee_cups', label: 'أكواب قهوة وزجاجيات', keyword: 'كوب قهوة حراري زجاج' },
      { id: 'bath', label: 'مستلزمات حمام ومناشف', keyword: 'منشفة حمام منظم شامبو' },
      { id: 'cleaning', label: 'أدوات تنظيف حديثة', keyword: 'ممسحة فرشاة تنظيف منزل' },
      { id: 'plants', label: 'نباتات صناعية وفازات', keyword: 'نبات صناعي مزهرية ديكور' },
      { id: 'laundry', label: 'مستلزمات غسيل وتجفيف', keyword: 'سلة غسيل شماعات ملابس' },
    ],
  },
  {
    id: 'appliances',
    label: 'أجهزة كهربائية',
    kind: 'channel',
    keywordsPool: [
      'أجهزة كهربائية منزلية',
      'خلاط مطحنة كهربائية',
      'مروحة مكنسة كهربائية صغيرة',
      'إضاءة ذكية مصباح',
    ],
    subcategories: [
      { id: 'blenders', label: 'خلاطات ومحضرات طعام', keyword: 'خلاط عصير كهربائي محمول' },
      { id: 'coffee_makers', label: 'ماكينات ومطاحن قهوة', keyword: 'ماكينة قهوة مطحنة كهربائية' },
      { id: 'vacuums', label: 'مكانس كهربائية صغيرة', keyword: 'مكنسة كهربائية لاسلكية صغيرة' },
      { id: 'fans', label: 'مراوح ومكيفات محمولة', keyword: 'مروحة صغيرة تبريد شحن' },
      { id: 'air_fryer', label: 'أجهزة شوي وقلي وطبخ', keyword: 'جهاز تحضير طعام شواية كهربائية' },
      { id: 'steamers', label: 'مكواة بخار وعناية ملابس', keyword: 'مكواة بخار محمولة ملابس' },
      { id: 'smart_plugs', label: 'مقابس وإضاءة ذكية', keyword: 'مصباح استشعار حركة شحن' },
    ],
  },
  {
    id: 'women',
    label: 'نساء',
    kind: 'channel',
    channelId: '1',
    realCateIds:
      '1767,2040,1930,12472,3287,2216,2037,2036,1773,1766,2039,4437,3088,3618',
    subcategories: [
      { id: 'w_dresses', label: 'فساتين سهرات وكاجوال', keyword: 'فستان نسائي سهرة كاجوال' },
      { id: 'w_tops', label: 'بلايز وتوبات', keyword: 'بلوزة نسائية قميص أنيق' },
      { id: 'w_pants', label: 'بناطيل وجينز', keyword: 'بنطلون جينز نسائي واسع' },
      { id: 'w_jackets', label: 'جاكيتات ومعاطف', keyword: 'جاكيت معطف نسائي شتوي' },
      { id: 'w_sleepwear', label: 'ملابس نوم ومنزل', keyword: 'بيجامة نسائية ملابس منزل' },
      { id: 'w_sets', label: 'أطقم وتنانير', keyword: 'طقم نسائي تنورة بدلة' },
      { id: 'w_tshirts', label: 'تيشيرتات وهوديات', keyword: 'تيشيرت هودي نسائي' },
    ],
  },
  {
    id: 'men',
    label: 'رجال',
    kind: 'channel',
    channelId: '2',
    realCateIds:
      '6273,6279,12615,12726,1972,4323,4318,6562,8347,12777',
    subcategories: [
      { id: 'm_tees', label: 'تيشيرتات وبولو', keyword: 'تيشيرت رجالي بولو قطن' },
      { id: 'm_shirts', label: 'قمصان كاجوال ورسمية', keyword: 'قميص رجالي رسمي كاجوال' },
      { id: 'm_pants', label: 'بناطيل جينز وكارجو', keyword: 'بنطلون رجالي جينز كارجو' },
      { id: 'm_hoodies', label: 'هوديات وجاكيتات', keyword: 'هودي جاكيت رجالي' },
      { id: 'm_sets', label: 'أطقم رجالية كاملة', keyword: 'طقم رياضي كاجوال رجالي' },
      { id: 'm_shorts', label: 'شورتات صيفية', keyword: 'شورت رجالي قطن رياضي' },
    ],
  },
  {
    id: 'kids',
    label: 'أطفال',
    kind: 'channel',
    channelId: '3',
    realCateIds: '2031,3224',
    subcategories: [
      { id: 'k_girls', label: 'ملابس بنات', keyword: 'فستان طقم بنات أطفال' },
      { id: 'k_boys', label: 'ملابس أولاد', keyword: 'طقم ملابس أولاد أطفال' },
      { id: 'k_baby', label: 'مستلزمات رضع ومواليد', keyword: 'ملابس مواليد رضع أطفال' },
      { id: 'k_shoes', label: 'أحذية أطفال', keyword: 'حذاء رياضي أطفال' },
      { id: 'k_bags', label: 'حقائب مدرسية', keyword: 'حقيبة مدرسية أطفال' },
      { id: 'k_pajamas', label: 'بيجامات أطفال', keyword: 'بيجامة قطن أطفال' },
    ],
  },
  {
    id: 'beauty',
    label: 'جمال وعناية',
    kind: 'channel',
    keywordsPool: [
      'مكياج فرش تجميل',
      'عناية بالبشرة سيروم',
      'عطور أدوات شعر',
      'العناية بالأظافر',
    ],
    subcategories: [
      { id: 'b_makeup', label: 'مكياج وأحمر شفاه', keyword: 'أحمر شفاه ظل عيون مكياج' },
      { id: 'b_brushes', label: 'فرش مكياج وإسفنج', keyword: 'طقم فرش مكياج تجميل' },
      { id: 'b_skincare', label: 'عناية بالبشرة وسيروم', keyword: 'سيروم عناية بشرة ماسك' },
      { id: 'b_hair', label: 'أدوات تصفيف وإكسسوارات شعر', keyword: 'مشط مشبك شعر حراري' },
      { id: 'b_nails', label: 'عناية بالأظافر ومناكير', keyword: 'أظافر صناعية أدوات مناكير' },
      { id: 'b_organizers', label: 'منظمات ومرايا مكياج', keyword: 'منظم مكياج مرآة إضاءة' },
    ],
  },
  {
    id: 'shoes_bags',
    label: 'أحذية وحقائب',
    kind: 'channel',
    keywordsPool: [
      'حقائب يد ظهر',
      'أحذية رياضية نسائية رجالية',
      'حقيبة سفر منظمة',
    ],
    subcategories: [
      { id: 'sb_handbags', label: 'حقائب يد نسائية', keyword: 'حقيبة يد كتف نسائية' },
      { id: 'sb_backpacks', label: 'حقائب ظهر ومشي', keyword: 'حقيبة ظهر عملية للجامعة' },
      { id: 'sb_sneakers', label: 'أحذية رياضية سنيكرز', keyword: 'حذاء رياضي سنيكرز مريح' },
      { id: 'sb_heels', label: 'أحذية كعب وصنادل', keyword: 'صندل كعب عالي نسائي' },
      { id: 'sb_travel', label: 'حقائب سفر وتنظيم', keyword: 'حقيبة سفر مكياج منظم' },
      { id: 'sb_wallets', label: 'محافظ وحاملات بطاقات', keyword: 'محفظة نقود رجالية نسائية' },
    ],
  },
  {
    id: 'watches_jewelry',
    label: 'ساعات ومجوهرات',
    kind: 'channel',
    keywordsPool: [
      'ساعات رجالية نسائية',
      'إكسسوارات مجوهرات خواتم',
      'نظارات شمسية',
    ],
    subcategories: [
      { id: 'wj_men', label: 'ساعات رجالية كلاسيك', keyword: 'ساعة يد رجالية فخمة' },
      { id: 'wj_women', label: 'ساعات نسائية أنيقة', keyword: 'ساعة يد نسائية سوار' },
      { id: 'wj_rings', label: 'خواتم وأساور', keyword: 'خاتم سوار إكسسوارات يد' },
      { id: 'wj_necklaces', label: 'قلائد وعقود', keyword: 'قلادة عقد سلسلة نسائية' },
      { id: 'wj_glasses', label: 'نظارات شمسية', keyword: 'نظارة شمسية عصرية' },
      { id: 'wj_gifts', label: 'أطقم هدايا وإكسسوارات', keyword: 'طقم مجوهرات هدية علبة' },
    ],
  },
  {
    id: 'sports',
    label: 'رياضة ولياقة',
    kind: 'channel',
    keywordsPool: [
      'ملابس رياضية',
      'أدوات رياضية تمارين',
      'دراجة تخييم رياضة',
    ],
    subcategories: [
      { id: 'sp_wear', label: 'ملابس جيم ولياقة', keyword: 'طقم ملابس رياضية جيم' },
      { id: 'sp_gym', label: 'أدوات تمارين منزلية', keyword: 'حبل قفز مقاومة تمارين' },
      { id: 'sp_camping', label: 'تخييم ورحلات', keyword: 'أدوات تخييم مصباح خيمة' },
      { id: 'sp_bottles', label: 'زجاجات مياه وحقائب نادي', keyword: 'مطرة ماء رياضية حقيبة نادي' },
      { id: 'sp_bike', label: 'إكسسوارات دراجات', keyword: 'إكسسوارات دراجة هوائية' },
    ],
  },
  {
    id: 'modest',
    label: 'فساتين وعبايات',
    kind: 'channel',
    channelId: '1',
    realCateIds: '1727,2042,4244,4245,3088',
    subcategories: [
      { id: 'md_abayas', label: 'عبايات وقفاطين', keyword: 'عباية فخمة قفطان طويل' },
      { id: 'md_dresses', label: 'فساتين طويلة محتشمة', keyword: 'فستان طويل محتشم محجبات' },
      { id: 'md_hijab', label: 'شيلات وحجابات', keyword: 'شيلة حجاب شيفون قطن' },
      { id: 'md_sets', label: 'بدلات محجبات', keyword: 'طقم محجبات محتشم قطعتين' },
    ],
  },
  {
    id: 'plussize',
    label: 'مقاسات كبيرة',
    kind: 'channel',
    channelId: '4',
    realCateIds: '1888,3734,5363,2987,7126',
    subcategories: [
      { id: 'ps_dresses', label: 'فساتين مقاسات كبيرة', keyword: 'فستان مقاسات كبيرة بلس سايز' },
      { id: 'ps_tops', label: 'بلايز وتونيكات', keyword: 'بلوزة مقاس كبير فضفاضة' },
      { id: 'ps_pants', label: 'بناطيل وتنانير مريحة', keyword: 'بنطلون مقاس كبير نسائي' },
      { id: 'ps_sleep', label: 'ملابس منزل مريحة', keyword: 'بيجامة مقاس كبير قطن' },
    ],
  },
  {
    id: 'auto',
    label: 'سيارات وأدوات',
    kind: 'channel',
    keywordsPool: [
      'اكسسوارات سيارات',
      'عدة صيانة أدوات يدوية',
    ],
    subcategories: [
      { id: 'au_interior', label: 'إكسسوارات داخلية للسيارة', keyword: 'تنظيم مقاعد إكسسوار سيارة' },
      { id: 'au_mounts', label: 'حوامل هاتف وشواحن سيارة', keyword: 'حامل جوال سيارة شاحن' },
      { id: 'au_clean', label: 'تنظيف وتلميع السيارات', keyword: 'منشفة تنظيف مكنسة سيارة' },
      { id: 'au_lights', label: 'إضاءة LED للسيارات', keyword: 'شريط إضاءة داخلي للسيارة' },
      { id: 'au_tools', label: 'عدد صيانة وأدوات يدوية', keyword: 'طقم مفكات عدة صيانة' },
    ],
  },
  {
    id: 'office',
    label: 'قرطاسية ومكتب',
    kind: 'channel',
    keywordsPool: [
      'قرطاسية أدوات مكتبية',
      'دفاتر أقلام تنظيم مكتب',
    ],
    subcategories: [
      { id: 'of_notebooks', label: 'دفاتر ومفكرات', keyword: 'دفتر ملاحظات مذكرة فاخرة' },
      { id: 'of_pens', label: 'أقلام وأدوات رسم', keyword: 'أقلام جل تلوين خط' },
      { id: 'of_organizers', label: 'منظمات مكتب وملفات', keyword: 'منظم مكتب أقلام أوراق' },
      { id: 'of_stickers', label: 'ستيكرات وواشي تيب', keyword: 'ملصقات ستيكرات تزيين دفاتر' },
      { id: 'of_lamps', label: 'إضاءة دراسة ومكتب', keyword: 'مصباح طاولة مكتب شحن' },
    ],
  },
  {
    id: 'pets',
    label: 'حيوانات أليفة',
    kind: 'channel',
    keywordsPool: [
      'مستلزمات قطط كلاب حيوانات',
    ],
    subcategories: [
      { id: 'pt_cats', label: 'ألعاب ومستلزمات قطط', keyword: 'ألعاب قطط برج مستلزمات' },
      { id: 'pt_dogs', label: 'أطواق وألعاب كلاب', keyword: 'طوق حبل تمشية كلاب' },
      { id: 'pt_beds', label: 'أسرّة وحقائب حمل', keyword: 'سرير حقيبة حمل قطط' },
      { id: 'pt_feed', label: 'أطباق طعام ومشربيات', keyword: 'وعاء أكل ماء قطط كلاب' },
      { id: 'pt_care', label: 'فرش تمشيط ونظافة', keyword: 'فرشاة شعر تنظيف حيوانات' },
    ],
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
  channelHint?: string;
  inStock?: boolean;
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
  inStock: boolean;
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

interface StockSyncEntry {
  inStock: boolean;
  checkedAt: number;
}
const stockSyncMap = new Map<string, StockSyncEntry>();
const trackedStockGoodsIds = new Set<string>();
let stockSyncInterval: ReturnType<typeof setInterval> | null = null;
let stockSyncRunning = false;

try {
  if (fs.existsSync(STOCK_CACHE_FILE)) {
    const rawCache = JSON.parse(fs.readFileSync(STOCK_CACHE_FILE, 'utf8')) as Record<string, StockSyncEntry>;
    if (rawCache && typeof rawCache === 'object') {
      for (const [gid, entry] of Object.entries(rawCache)) {
        if (/^\d{4,20}$/.test(gid) && entry && typeof entry.inStock === 'boolean') {
          stockSyncMap.set(gid, {
            inStock: entry.inStock,
            checkedAt: Number(entry.checkedAt) || 0,
          });
          trackedStockGoodsIds.add(gid);
        }
      }
    }
  }
} catch {
  // Ignore silent stock cache load failure
}

function persistStockCacheSilently(): void {
  try {
    const obj: Record<string, StockSyncEntry> = {};
    let count = 0;
    for (const [gid, entry] of stockSyncMap.entries()) {
      obj[gid] = entry;
      if (++count >= 6000) break;
    }
    fs.writeFileSync(STOCK_CACHE_FILE, JSON.stringify(obj), 'utf8');
  } catch {
    // Ignore disk write failure
  }
}

export function getSyncedStockStatus(goodsId: string): boolean {
  const entry = stockSyncMap.get(goodsId);
  return entry ? entry.inStock : true;
}

function updateStockStatus(goodsId: string, inStock: boolean): void {
  if (!/^\d{4,20}$/.test(goodsId)) return;
  if (stockSyncMap.size >= 8000 && !stockSyncMap.has(goodsId)) {
    const oldest = stockSyncMap.keys().next().value;
    if (oldest) stockSyncMap.delete(oldest);
  }
  stockSyncMap.set(goodsId, { inStock, checkedAt: Date.now() });
  trackedStockGoodsIds.add(goodsId);

  const indexed = liveProductIndex.get(goodsId);
  if (indexed) {
    indexed.inStock = inStock;
  }
  const cachedDetail = detailCache.get(goodsId);
  if (cachedDetail) {
    cachedDetail.value.inStock = inStock;
  }
}

export function applySyncedStockToItems<T extends { goodsId: string; inStock?: boolean }>(
  items: T[]
): T[] {
  return items.map((item) => {
    const entry = stockSyncMap.get(item.goodsId);
    if (entry && entry.inStock === false) {
      return { ...item, inStock: false };
    }
    return {
      ...item,
      inStock: item.inStock === false ? false : entry ? entry.inStock : true,
    };
  });
}

function registerTrackedGoodsIds(goodsIds: string[]): void {
  for (const id of goodsIds) {
    if (/^\d{4,20}$/.test(id) && trackedStockGoodsIds.size < 3000) {
      trackedStockGoodsIds.add(id);
    }
  }
}

function indexProducts(items: LiveSheinCatalogItem[]): void {
  for (const item of items) {
    if (!item.goodsId || !item.image || item.priceUsd <= 0) continue;
    trackedStockGoodsIds.add(item.goodsId);
    if (liveProductIndex.size >= MAX_INDEX_SIZE && !liveProductIndex.has(item.goodsId)) {
      const oldestKey = liveProductIndex.keys().next().value;
      if (oldestKey) liveProductIndex.delete(oldestKey);
    }
    liveProductIndex.set(item.goodsId, item);
  }
}

export function getIndexedCatalogItemPrice(
  goodsId: string
): { priceUsd: number; originalPriceUsd: number | null; inStock: boolean } | null {
  const cleanId = String(goodsId || '').trim();
  if (!/^\d{4,20}$/.test(cleanId)) return null;
  const cachedDetail = detailCache.get(cleanId);
  if (cachedDetail && cachedDetail.value && cachedDetail.value.priceUsd > 0) {
    return {
      priceUsd: cachedDetail.value.priceUsd,
      originalPriceUsd: cachedDetail.value.originalPriceUsd,
      inStock: cachedDetail.value.inStock !== false,
    };
  }
  const indexed = liveProductIndex.get(cleanId);
  if (indexed && indexed.priceUsd > 0) {
    return {
      priceUsd: indexed.priceUsd,
      originalPriceUsd: indexed.originalPriceUsd,
      inStock: getSyncedStockStatus(cleanId),
    };
  }
  return null;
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

    const rawName =
      typeof raw.goods_name === 'string' && raw.goods_name.trim()
        ? raw.goods_name.trim()
        : '';
    if (!rawName) continue;
    const name = rawName
      .replace(/شي\s*[إاأ]ن/gi, 'فندر')
      .replace(/shein/gi, 'FENDER');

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

    const rawStockVal = raw.stock ?? raw.goods_num ?? raw.is_on_sale;
    const rawSoldOut =
      raw.is_sold_out === 1 ||
      raw.is_sold_out === '1' ||
      raw.is_sold_out === true ||
      raw.sale_state === 0 ||
      raw.sale_state === '0' ||
      (rawStockVal !== undefined && rawStockVal !== null && Number(rawStockVal) === 0);
    if (rawSoldOut) {
      updateStockStatus(goodsId, false);
    }

    preFiltered.push({
      goodsId,
      sku: String(raw.goods_sn ?? raw.spu ?? '').trim(),
      skuCode,
      mallCode,
      name,
      categoryName:
        typeof raw.cate_name === 'string' && raw.cate_name.trim()
          ? raw.cate_name
              .trim()
              .replace(/شي\s*[إاأ]ن/gi, 'فندر')
              .replace(/shein/gi, 'FENDER')
          : 'فندر',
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
      channelHint,
      inStock: getSyncedStockStatus(p.goodsId),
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

async function fetchKeywordCategoryPage(
  channel: SheinChannelConfig,
  page: number,
  retry = true,
  overrideKeyword?: string
): Promise<{ items: LiveSheinCatalogItem[]; hasMore: boolean; totalEstimate: number }> {
  const pool = overrideKeyword
    ? [overrideKeyword]
    : channel.keywordsPool && channel.keywordsPool.length > 0
      ? channel.keywordsPool
      : [channel.label];
  const kwIndex = (page - 1) % pool.length;
  const subPage = Math.floor((page - 1) / pool.length) + 1;
  const keyword = pool[kwIndex];

  const session = await getSheinUaeSession(!retry);
  const headers = buildApiHeaders(session);

  const res = await fetchWithTimeout(
    `https://m.shein.com/ar/bff-api/product/get_products_by_keywords?_ver=1.1.8&_lang=ar&keywords=${encodeURIComponent(keyword)}&page=${subPage}&limit=24`,
    { method: 'GET', headers }
  );

  const payload = (await res.json()) as {
    code?: string;
    info?: {
      total?: number;
      products?: Record<string, unknown>[];
    };
  };

  if (payload.code !== '0' && retry) {
    return fetchKeywordCategoryPage(channel, page, false, overrideKeyword);
  }

  const rawProducts = Array.isArray(payload.info?.products)
    ? payload.info.products
    : [];
  const items = await normalizeRawCatalogItemsWithRealPrices(rawProducts, channel.id);
  indexProducts(items);

  return {
    items,
    hasMore: items.length >= 4 && page < 500,
    totalEstimate: Number(payload.info?.total) || 25000,
  };
}

export async function fetchSheinCatalogPage(params: {
  channel: string;
  sub?: string;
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
  const subKey = (params.sub || '').trim();
  const cacheKey = `${channelKey}::${subKey}::${safePage}`;

  const cached = pageCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return {
      ...cached.value,
      items: applySyncedStockToItems(cached.value.items),
      page: safePage,
      channel: channelKey,
    };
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
    const subConfig = subKey
      ? (channelConfig.subcategories || []).find((s) => s.id === subKey)
      : undefined;

    if (subConfig && subConfig.keyword) {
      result = await fetchKeywordCategoryPage(
        channelConfig,
        safePage,
        true,
        subConfig.keyword
      );
    } else if (channelConfig.keywordsPool && channelConfig.keywordsPool.length > 0) {
      result = await fetchKeywordCategoryPage(channelConfig, safePage);
    } else if (channelConfig.id === 'all') {
      // Interleave general flow with electronics, toys, and home so 'الكل' spans every department
      const extraAllChannelIds = ['electronics', 'toys', 'home', 'beauty', 'watches_jewelry'];
      if (safePage === 1) {
        const [flowRes, elecRes, toysRes] = await Promise.allSettled([
          fetchInformationFlowPage(channelConfig, 1),
          fetchKeywordCategoryPage(
            CORE_SHEIN_CHANNELS.find((c) => c.id === 'electronics')!,
            1
          ),
          fetchKeywordCategoryPage(
            CORE_SHEIN_CHANNELS.find((c) => c.id === 'toys')!,
            1
          ),
        ]);
        const merged: LiveSheinCatalogItem[] = [];
        const seen = new Set<string>();
        const lists = [
          elecRes.status === 'fulfilled' ? elecRes.value.items.slice(0, 8) : [],
          toysRes.status === 'fulfilled' ? toysRes.value.items.slice(0, 8) : [],
          flowRes.status === 'fulfilled' ? flowRes.value.items : [],
        ];
        const maxLen = Math.max(...lists.map((l) => l.length), 0);
        for (let i = 0; i < maxLen; i++) {
          for (const list of lists) {
            const item = list[i];
            if (item && !seen.has(item.goodsId)) {
              seen.add(item.goodsId);
              merged.push(item);
            }
          }
        }
        result = {
          items: merged,
          hasMore: true,
          totalEstimate: 50000,
        };
      } else if (safePage % 2 === 0) {
        const extraId =
          extraAllChannelIds[Math.floor(safePage / 2 - 1) % extraAllChannelIds.length];
        const extraConfig = CORE_SHEIN_CHANNELS.find((c) => c.id === extraId)!;
        const extraSubPage =
          Math.floor((safePage / 2 - 1) / extraAllChannelIds.length) + 1;
        result = await fetchKeywordCategoryPage(extraConfig, extraSubPage);
      } else {
        result = await fetchInformationFlowPage(
          channelConfig,
          Math.ceil(safePage / 2)
        );
      }
    } else {
      result = await fetchInformationFlowPage(channelConfig, safePage);
    }
  }

  result.items = applySyncedStockToItems(result.items);
  registerTrackedGoodsIds(result.items.map((x) => x.goodsId));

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

  const rawDetailName =
    (typeof sProd.goods_name === 'string' && sProd.goods_name.trim()) ||
    (typeof rProd.goods_name === 'string' && rProd.goods_name.trim()) ||
    'منتج من فندر';
  const name = rawDetailName
    .replace(/شي\s*[إاأ]ن/gi, 'فندر')
    .replace(/shein/gi, 'FENDER');
  const sku = String(sProd.goods_sn ?? rProd.goods_sn ?? '').trim();
  const mallCode =
    String(sProd.mall_code ?? rProd.mall_code ?? '1').trim() || '1';
  const rawCategoryName =
    (typeof sProd.cate_name === 'string' && sProd.cate_name.trim()) || 'فندر';
  const categoryName = rawCategoryName
    .replace(/شي\s*[إاأ]ن/gi, 'فندر')
    .replace(/shein/gi, 'FENDER');

  const storeInfo = (rInfo.storeInfo || sInfo.storeInfo || {}) as Record<
    string,
    unknown
  >;
  const rawStoreName =
    (typeof storeInfo.storeName === 'string' && storeInfo.storeName.trim()) ||
    (typeof storeInfo.title === 'string' && storeInfo.title.trim()) ||
    'FENDER';
  const storeName = /shein|شي\s*[إاأ]ن/i.test(rawStoreName)
    ? 'FENDER'
    : rawStoreName;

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

  const isProductOffSale =
    rInfo.is_sold_out === 1 ||
    rInfo.is_sold_out === '1' ||
    rInfo.is_sold_out === true ||
    sProd.is_on_sale === 0 ||
    sProd.is_on_sale === '0' ||
    rProd.is_on_sale === 0 ||
    rProd.is_on_sale === '0' ||
    rProd.goods_num === 0 ||
    rProd.goods_num === '0' ||
    rInfo.saleState === 0;

  if (isProductOffSale) {
    for (const sz of sizes) {
      sz.stock = 0;
      sz.inStock = false;
    }
  }

  const productInStock = !isProductOffSale && sizes.some((sz) => sz.inStock);
  updateStockStatus(cleanId, productInStock);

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
    inStock: productInStock,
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
    items: applySyncedStockToItems(scored.slice(0, 60).map((entry) => entry.item)),
    suggestions,
  };
}

async function checkSingleProductStockRealtime(goodsId: string): Promise<boolean> {
  const cleanId = goodsId.trim();
  if (!/^\d{4,20}$/.test(cleanId)) return true;
  try {
    const session = await getSheinUaeSession(false);
    const headers = buildApiHeaders(session);
    const res = await fetchWithTimeout(
      `https://m.shein.com/ar/bff-api/product/get_goods_detail_realtime_data?_ver=1.1.8&_lang=ar&goods_id=${encodeURIComponent(cleanId)}`,
      { method: 'GET', headers }
    );
    const json = (await res.json()) as Record<string, unknown>;
    const rInfo = (json.info || {}) as Record<string, unknown>;
    if (!json.info || typeof json.info !== 'object') {
      return getSyncedStockStatus(cleanId);
    }
    const rProd = (rInfo.productInfo || {}) as Record<string, unknown>;
    const rSaleAttr = (rInfo.saleAttr || {}) as Record<string, unknown>;
    const rMulti = (rSaleAttr.multiLevelSaleAttribute || {}) as Record<string, unknown>;
    const skuList = Array.isArray(rMulti.sku_list) ? rMulti.sku_list : [];

    const offSale =
      rInfo.is_sold_out === 1 ||
      rInfo.is_sold_out === '1' ||
      rInfo.is_sold_out === true ||
      rProd.is_on_sale === 0 ||
      rProd.is_on_sale === '0' ||
      rProd.goods_num === 0 ||
      rProd.goods_num === '0' ||
      rInfo.saleState === 0;

    let hasSkuStock = true;
    if (skuList.length > 0) {
      hasSkuStock = skuList.some((entry) => {
        if (!entry || typeof entry !== 'object') return false;
        const st = Number.parseInt(String((entry as Record<string, unknown>).stock ?? '0'), 10);
        return Number.isFinite(st) && st > 0;
      });
    }

    const inStock = !offSale && hasSkuStock;
    updateStockStatus(cleanId, inStock);
    return inStock;
  } catch {
    return getSyncedStockStatus(cleanId);
  }
}

export async function runSilentStockSyncCycle(seedGoodsIds: string[] = []): Promise<void> {
  if (stockSyncRunning) return;
  stockSyncRunning = true;
  try {
    registerTrackedGoodsIds(seedGoodsIds);
    const now = Date.now();
    const staleIds: string[] = [];
    for (const gid of trackedStockGoodsIds) {
      const entry = stockSyncMap.get(gid);
      if (!entry || now - entry.checkedAt >= STOCK_SYNC_INTERVAL_MS) {
        staleIds.push(gid);
      }
    }
    const batchTarget = staleIds.slice(0, 120);
    for (let i = 0; i < batchTarget.length; i += 4) {
      const chunk = batchTarget.slice(i, i + 4);
      await Promise.allSettled(chunk.map((gid) => checkSingleProductStockRealtime(gid)));
      if (i + 4 < batchTarget.length) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }
    persistStockCacheSilently();
  } catch {
    // Silent background sync never surfaces errors
  } finally {
    stockSyncRunning = false;
  }
}

export function startSilentStockSyncScheduler(seedGoodsIds: string[] = []): void {
  registerTrackedGoodsIds(seedGoodsIds);
  if (stockSyncInterval) return;

  const initTimer = setTimeout(() => {
    void runSilentStockSyncCycle(seedGoodsIds);
  }, 25_000);
  if (typeof initTimer.unref === 'function') initTimer.unref();

  stockSyncInterval = setInterval(() => {
    void runSilentStockSyncCycle(seedGoodsIds);
  }, STOCK_SYNC_INTERVAL_MS);
  if (typeof stockSyncInterval.unref === 'function') stockSyncInterval.unref();
}

export interface SheinCartShareInputItem {
  goodsId?: string;
  productId?: string;
  sku?: string;
  size?: string;
  quantity?: number;
}

export async function createSheinShareCartLink(
  rawItems: SheinCartShareInputItem[]
): Promise<{
  shareUrl: string;
  landingUrl: string;
  groupId: string;
  shortCode: string;
  itemCount: number;
}> {
  const numericItems = rawItems
    .slice(0, 40)
    .map((it) => {
      const rawGid = String(it.goodsId || it.productId || '').trim();
      const goodsId = /^\d{4,20}$/.test(rawGid) ? rawGid : '';
      return {
        goodsId,
        sku: String(it.sku || '').trim(),
        size: String(it.size || '').trim(),
      };
    })
    .filter((it) => it.goodsId.length > 0);

  if (numericItems.length === 0) {
    throw new Error('NO_SHEIN_GOODS');
  }

  const goodsInfo: Array<{ skc: string; sku: string; itemSku: string }> = [];
  for (const item of numericItems) {
    let skuCode = item.sku;
    let itemSku = item.sku;
    const looksLikeGoodsSn =
      !skuCode || /^(se|st|sz|sw|sf|sm|sg|sh|sa)\d+/i.test(skuCode);
    if (looksLikeGoodsSn) {
      try {
        const detail = await fetchSheinProductDetail(item.goodsId);
        const sizes = Array.isArray(detail.sizes) ? detail.sizes : [];
        const matched =
          sizes.find(
            (sz) =>
              sz.name &&
              item.size &&
              sz.name.trim().toLowerCase() === item.size.trim().toLowerCase() &&
              sz.skuCode
          ) ||
          sizes.find((sz) => sz.inStock && sz.skuCode) ||
          sizes.find((sz) => sz.skuCode);
        if (matched?.skuCode) {
          skuCode = matched.skuCode;
        }
        if (detail.sku) {
          itemSku = detail.sku;
        }
      } catch {
        // Fallback to provided sku if detail fetch fails
      }
    }
    if (skuCode) {
      goodsInfo.push({
        skc: item.goodsId,
        sku: skuCode,
        itemSku: itemSku || skuCode,
      });
    }
  }

  if (goodsInfo.length === 0) {
    throw new Error('NO_SHEIN_SKUS');
  }

  const session = await getSheinUaeSession(false);
  const res1 = await fetchWithTimeout(
    'https://m.shein.com/ar/bff-api/social/share/cart_goods_info?_ver=1.1.8&_lang=ar',
    {
      method: 'POST',
      headers: {
        ...buildApiHeaders(session, 'application/json'),
        Referer: 'https://m.shein.com/ar/cart/share/select',
      },
      body: JSON.stringify({ goods_info: goodsInfo }),
    }
  );
  syncSessionCookies(session, res1.headers);

  const json1 = (await res1.json()) as {
    code?: string;
    info?: { groupId?: string; shortCode?: string };
  };
  if (json1.code !== '0' || !json1.info?.groupId) {
    throw new Error('SHEIN_SHARE_FAILED');
  }

  const groupId = String(json1.info.groupId);
  const shortCode = String(json1.info.shortCode || '');
  const landingUrl = `https://m.shein.com/ar/cart/share/landing?group_id=${encodeURIComponent(groupId)}&countryCode=AE&local_country=AE&cart_share=1`;

  let shareUrl = landingUrl;
  if (shortCode) {
    try {
      const fd = new FormData();
      fd.append('shareId', shortCode);
      fd.append('shareType', '11');
      const headers = buildApiHeaders(session);
      headers.Referer = 'https://m.shein.com/ar/cart/share/select';
      const res2 = await fetchWithTimeout(
        'https://m.shein.com/ar/bff-api/social/share/info?_ver=1.1.8&_lang=ar',
        {
          method: 'POST',
          headers,
          body: fd,
        }
      );
      const json2 = (await res2.json()) as {
        code?: string;
        info?: { shareUrl?: string };
      };
      if (json2.code === '0' && json2.info?.shareUrl) {
        shareUrl = String(json2.info.shareUrl);
      }
    } catch {
      // Fall back to direct landingUrl
    }
  }

  return {
    shareUrl,
    landingUrl,
    groupId,
    shortCode,
    itemCount: goodsInfo.length,
  };
}

