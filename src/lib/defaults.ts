import {
  AccountId,
  AppSettings,
  BookCategory,
  Orientation,
  PaperSize,
  PriceListConfig,
  Publisher,
  ReportPreferences,
  ReportType,
} from '../types';

export const APP_NAME = 'বইখাতা';
export const APP_ID = 'com.boikhata.ledger';
export const APP_VERSION = '2.0.1';
export const APP_VERSION_CODE = 3;
export const SCHEMA_VERSION = 2;

export const GITHUB_REPO_SLUG = 'ashikurrahmanonik/Boi-Khata-apk';
export const GITHUB_RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO_SLUG}/releases/latest`;
export const DEFAULT_UPDATE_MANIFEST_URL = `https://github.com/${GITHUB_REPO_SLUG}/releases/latest/download/version-manifest.json`;

export const DEFAULT_CATEGORIES: BookCategory[] = [
  {
    id: 'school',
    name: 'স্কুলের বই',
    nameBn: 'স্কুলের বই',
    kind: 'school',
    classes: ['নার্সারি', 'কেজি', 'শ্রেণি ১', 'শ্রেণি ২', 'শ্রেণি ৩', 'শ্রেণি ৪', 'শ্রেণি ৫'],
    order: 1,
  },
  {
    id: 'guide',
    name: 'গাইড বই',
    nameBn: 'গাইড বই',
    kind: 'guide',
    classes: [
      'শ্রেণি ১',
      'শ্রেণি ২',
      'শ্রেণি ৩',
      'শ্রেণি ৪',
      'শ্রেণি ৫',
      'শ্রেণি ৬',
      'শ্রেণি ৭',
      'শ্রেণি ৮',
      'শ্রেণি ৯',
    ],
    order: 2,
  },
  {
    id: 'grammar',
    name: 'গ্রামার ও ব্যাকরণ সেট',
    nameBn: 'গ্রামার ও ব্যাকরণ সেট',
    kind: 'grammar_byakaran',
    classes: ['শ্রেণি ৬', 'শ্রেণি ৭', 'শ্রেণি ৮', 'শ্রেণি ৯'],
    order: 3,
  },
  {
    id: 'cover',
    name: 'কভার পেপার',
    nameBn: 'কভার পেপার',
    kind: 'cover',
    classes: ['সাধারণ'],
    order: 4,
  },
];

export const DEFAULT_PUBLISHERS: Publisher[] = [
  {
    id: 'lecture',
    name: 'লেকচার',
    nameBn: 'লেকচার',
    forGuide: true,
    forGrammar: true,
    forSchool: false,
    forCover: false,
    order: 1,
  },
  {
    id: 'panjeree',
    name: 'পাঞ্জেরী',
    nameBn: 'পাঞ্জেরী',
    forGuide: true,
    forGrammar: true,
    forSchool: false,
    forCover: false,
    order: 2,
  },
  {
    id: 'general',
    name: 'সাধারণ / বোর্ড বই',
    nameBn: 'সাধারণ / বোর্ড বই',
    forGuide: false,
    forGrammar: false,
    forSchool: true,
    forCover: true,
    order: 3,
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'app-settings',
  defaultAccount: AccountId.Personal,
  shopName: '',
  shopNameBn: '',
  ownerLabel: 'দোকান মালিক',
  contactInfo: '',
  address: '',
  currencySymbol: '৳',
  lastBackupAt: null,
  dataModifiedAfterBackup: false,
  updateManifestUrl: DEFAULT_UPDATE_MANIFEST_URL,
  githubRepoSlug: GITHUB_REPO_SLUG,
};

export const DEFAULT_REPORT_PREFERENCES: ReportPreferences = {
  id: 'report-prefs',
  reportType: ReportType.Monthly,
  title: 'বিক্রয় রিপোর্ট',
  subtitle: '',
  headerText: '',
  footerText: 'বইখাতা ব্যক্তিগত বিক্রয় খাতা থেকে প্রস্তুতকৃত',
  paperSize: PaperSize.A5,
  customWidthMm: 148,
  customHeightMm: 210,
  orientation: Orientation.Portrait,
  targetPages: 'auto',
  fontSizePx: 10,
  marginMm: 12,
  sections: {
    summary: true,
    classBreakdown: true,
    categoryBreakdown: true,
    publisherBreakdown: false,
    saleDetails: true,
    grandTotal: true,
    signatureLine: true,
  },
  columns: {
    date: true,
    bookName: true,
    category: false,
    className: true,
    publisher: true,
    quantity: true,
    unitPrice: true,
    total: true,
    note: false,
  },
};

export const DEFAULT_PRICE_LIST_CONFIG: PriceListConfig = {
  id: 'price-list-config',
  preset: 'school',
  title: 'বইয়ের মূল্য তালিকা',
  titleBn: 'বইয়ের মূল্য তালিকা',
  shopName: '',
  contactInfo: '',
  footerNote: 'বিক্রয় মূল্য যেকোনো সময় পরিবর্তনের অধিকার সংরক্ষিত।',
  paperSize: PaperSize.A4,
  orientation: Orientation.Portrait,
  fontScale: 'large',
  columnLayout: 'two-column',
  hideUnavailable: true,
  selectedCategoryIds: ['school', 'guide', 'grammar', 'cover'],
  selectedClasses: [
    'নার্সারি',
    'কেজি',
    'শ্রেণি ১',
    'শ্রেণি ২',
    'শ্রেণি ৩',
    'শ্রেণি ৪',
    'শ্রেণি ৫',
    'শ্রেণি ৬',
    'শ্রেণি ৭',
    'শ্রেণি ৮',
    'শ্রেণি ৯',
    'Nursery',
    'KG',
    'Class 1',
    'Class 2',
    'Class 3',
    'Class 4',
    'Class 5',
    'Class 6',
    'Class 7',
    'Class 8',
    'Class 9',
    'সাধারণ',
  ],
  selectedPublisherIds: ['lecture', 'panjeree', 'general'],
  manualOverrides: {},
  customRows: [],
  customSectionTitle: 'অন্যান্য আইটেম',
};

export const ACCOUNT_LABELS: Record<AccountId, { label: string; labelBn: string }> = {
  [AccountId.Personal]: { label: 'আমার হিসাব', labelBn: 'আমার হিসাব' },
  [AccountId.Owner]: { label: 'দোকান মালিক', labelBn: 'দোকান মালিক' },
};

export const BOOK_TYPE_LABELS: Record<string, { label: string; labelBn: string }> = {
  school: { label: 'স্কুলের বই', labelBn: 'স্কুলের বই' },
  guide: { label: 'গাইড সেট', labelBn: 'গাইড সেট' },
  grammar_byakaran_set: { label: 'গ্রামার ও ব্যাকরণ সেট', labelBn: 'গ্রামার ও ব্যাকরণ সেট' },
  grammar: { label: 'গ্রামার (পুরোনো)', labelBn: 'গ্রামার (পুরোনো)' },
  byakaran: { label: 'ব্যাকরণ (পুরোনো)', labelBn: 'ব্যাকরণ (পুরোনো)' },
  cover_paper: { label: 'কভার পেপার', labelBn: 'কভার পেপার' },
  custom: { label: 'অন্যান্য', labelBn: 'অন্যান্য' },
};

/** Maps English class names from v1 backups cleanly to Bengali labels for display */
export const CLASS_DISPLAY_MAP: Record<string, string> = {
  Nursery: 'নার্সারি',
  KG: 'কেজি',
  'Class 1': 'শ্রেণি ১',
  'Class 2': 'শ্রেণি ২',
  'Class 3': 'শ্রেণি ৩',
  'Class 4': 'শ্রেণি ৪',
  'Class 5': 'শ্রেণি ৫',
  'Class 6': 'শ্রেণি ৬',
  'Class 7': 'শ্রেণি ৭',
  'Class 8': 'শ্রেণি ৮',
  'Class 9': 'শ্রেণি ৯',
};
