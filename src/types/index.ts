export enum AccountId {
  Personal = 'personal',
  Owner = 'owner',
}

export enum BookType {
  School = 'school',
  Guide = 'guide',
  /** Combined Grammar & Byakaran Set (one price for Classes 6–9) */
  GrammarByakaranSet = 'grammar_byakaran_set',
  /** Legacy types retained purely for reading/migrating v1 records safely */
  Grammar = 'grammar',
  Byakaran = 'byakaran',
  CoverPaper = 'cover_paper',
  Custom = 'custom',
}

export enum NavTab {
  Dashboard = 'dashboard',
  AddSale = 'add-sale',
  History = 'history',
  Prices = 'prices',
  Reports = 'reports',
  PriceList = 'price-list',
  Settings = 'settings',
}

export enum PaperSize {
  A5 = 'A5',
  A4 = 'A4',
  Custom = 'custom',
}

export enum Orientation {
  Portrait = 'portrait',
  Landscape = 'landscape',
}

export enum ReportType {
  Daily = 'daily',
  Weekly = 'weekly',
  Monthly = 'monthly',
  Custom = 'custom',
  ClassWise = 'class-wise',
  CategoryWise = 'category-wise',
  PublisherWise = 'publisher-wise',
  CompleteSummary = 'complete-summary',
  PersonalStatement = 'personal-statement',
}

export interface BookCategory {
  id: string;
  name: string;
  nameBn: string;
  kind: 'school' | 'guide' | 'grammar_byakaran' | 'cover' | 'custom';
  classes: string[];
  order: number;
}

export interface Publisher {
  id: string;
  name: string;
  nameBn?: string;
  forGuide: boolean;
  forGrammar: boolean;
  forSchool: boolean;
  forCover?: boolean;
  order: number;
}

export interface PriceEntry {
  /** Composite key: `${categoryId}__${publisherId}__${className}__${bookType}` */
  id: string;
  categoryId: string;
  publisherId: string;
  className: string;
  bookType: BookType;
  mrp: number | null;
  discountPercent: number | null;
  /** Directly entered final selling price overrides formula when isManualFinal is true */
  manualFinalPrice: number | null;
  isManualFinal: boolean;
  available: boolean;
  updatedAt: string;
}

/** Manual custom item used in Cover Paper pricing and Custom Price Lists */
export interface CustomPriceItem {
  id: string;
  categoryId: string;
  name: string;
  unitLabel: string; // e.g., "১টি", "১০ পিস", "সেট"
  mrp: number | null;
  discountPercent: number | null;
  manualFinalPrice: number | null;
  isManualFinal: boolean;
  available: boolean;
  updatedAt: string;
}

export interface SaleItem {
  id: string;
  categoryId: string;
  categoryName: string;
  className: string;
  publisherId: string;
  publisherName: string;
  bookType: BookType;
  bookName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface SaleRecord {
  id: string;
  date: string; // YYYY-MM-DD
  accountId: AccountId;
  items: SaleItem[];
  totalQuantity: number;
  totalAmount: number;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  id: 'app-settings';
  defaultAccount: AccountId;
  shopName: string;
  shopNameBn: string;
  ownerLabel: string;
  contactInfo: string;
  address: string;
  currencySymbol: string;
  lastBackupAt: string | null;
  dataModifiedAfterBackup: boolean;
  /** GitHub Public Releases URL serving version-manifest.json for APK updates */
  updateManifestUrl: string;
  githubRepoSlug: string;
}

export interface ReportSections {
  summary: boolean;
  classBreakdown: boolean;
  categoryBreakdown: boolean;
  publisherBreakdown: boolean;
  saleDetails: boolean;
  grandTotal: boolean;
  signatureLine: boolean;
}

export interface ReportColumns {
  date: boolean;
  bookName: boolean;
  category: boolean;
  className: boolean;
  publisher: boolean;
  quantity: boolean;
  unitPrice: boolean;
  total: boolean;
  note: boolean;
}

export interface ReportPreferences {
  id: 'report-prefs';
  reportType: ReportType;
  title: string;
  subtitle: string;
  headerText: string;
  footerText: string;
  paperSize: PaperSize;
  customWidthMm: number;
  customHeightMm: number;
  orientation: Orientation;
  targetPages: 'auto' | '1' | '2' | '3' | '4';
  fontSizePx: number;
  marginMm: number;
  sections: ReportSections;
  columns: ReportColumns;
}

export type PriceListPreset =
  | 'school'
  | 'guide'
  | 'cover'
  | 'guide_cover'
  | 'custom';

export interface CustomWallRow {
  id: string;
  label: string;
  detail: string;
  price: string;
}

export interface PriceListConfig {
  id: 'price-list-config';
  preset: PriceListPreset;
  title: string;
  titleBn: string;
  shopName: string;
  contactInfo: string;
  footerNote: string;
  paperSize: PaperSize.A4 | PaperSize.A5;
  orientation: Orientation;
  fontScale: 'normal' | 'large' | 'wall';
  columnLayout: 'single' | 'two-column';
  hideUnavailable: boolean;
  selectedCategoryIds: string[];
  selectedClasses: string[];
  selectedPublisherIds: string[];
  manualOverrides: Record<string, string>;
  /** Extra custom rows added manually for custom price lists */
  customRows: CustomWallRow[];
  /** Custom section title for extra manual rows */
  customSectionTitle: string;
}

export interface UpdateManifest {
  version: string;
  versionCode: number;
  releaseNotes: string;
  apkUrl: string;
  minSupportedVersion: string;
  publishedAt?: string;
  apkSizeBytes?: number;
  sha256?: string;
}

export interface BackupPayload {
  appName: string;
  appVersion: string;
  schemaVersion: number;
  exportedAt: string;
  data: {
    sales: SaleRecord[];
    priceEntries: PriceEntry[];
    customPriceItems?: CustomPriceItem[];
    categories: BookCategory[];
    publishers: Publisher[];
    settings: AppSettings;
    reportPreferences: ReportPreferences;
    priceListConfig: PriceListConfig;
  };
}

export interface BackupPreview {
  valid: boolean;
  error?: string;
  payload?: BackupPayload;
  counts?: {
    sales: number;
    duplicateSales: number;
    newSales: number;
    priceEntries: number;
    customPriceItems: number;
    categories: number;
    publishers: number;
  };
}
