import {
  AppSettings,
  BackupPayload,
  BookCategory,
  BookType,
  CustomPriceItem,
  PriceEntry,
  PriceListConfig,
  Publisher,
  ReportPreferences,
  SaleRecord,
} from '../types';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_PRICE_LIST_CONFIG,
  DEFAULT_PUBLISHERS,
  DEFAULT_REPORT_PREFERENCES,
  DEFAULT_SETTINGS,
  DEFAULT_UPDATE_MANIFEST_URL,
  GITHUB_REPO_SLUG,
} from './defaults';

function normalizeManifestUrl(url: string | undefined | null): string {
  const trimmed = (url || '').trim();
  if (!trimmed || /USERNAME\/REPO/i.test(trimmed)) {
    return DEFAULT_UPDATE_MANIFEST_URL;
  }
  return trimmed;
}

function normalizeRepoSlug(slug: string | undefined | null): string {
  const trimmed = (slug || '').trim();
  if (!trimmed || /USERNAME\/REPO/i.test(trimmed)) {
    return GITHUB_REPO_SLUG;
  }
  return trimmed;
}
import {
  buildPriceKey,
  getSaleFingerprint,
  resolveFinalPrice,
  roundMoney,
} from './pricing';

const DB_NAME = 'BoiKhataDB';
const DB_VERSION = 2;

const STORES = {
  sales: 'sales',
  prices: 'prices',
  customPrices: 'customPrices',
  categories: 'categories',
  publishers: 'publishers',
  meta: 'meta',
} as const;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('এই ব্রাউজারে অফলাইন স্টোরেজ (IndexedDB) সমর্থিত নয়।'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.sales)) {
        const salesStore = db.createObjectStore(STORES.sales, { keyPath: 'id' });
        salesStore.createIndex('by_date', 'date', { unique: false });
        salesStore.createIndex('by_account', 'accountId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.prices)) {
        db.createObjectStore(STORES.prices, { keyPath: 'id' });
      }
      // Added safely in v2 without modifying or deleting any v1 store
      if (!db.objectStoreNames.contains(STORES.customPrices)) {
        db.createObjectStore(STORES.customPrices, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.categories)) {
        db.createObjectStore(STORES.categories, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.publishers)) {
        db.createObjectStore(STORES.publishers, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.meta)) {
        db.createObjectStore(STORES.meta, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('অফলাইন ডাটাবেস খোলা যায়নি।'));
    };
  });

  return dbPromise;
}

function getAllFromStore<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error ?? new Error(`${storeName} পড়া যায়নি।`));
  });
}

function getOneFromStore<T>(
  db: IDBDatabase,
  storeName: string,
  key: string
): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error ?? new Error(`${storeName} থেকে তথ্য পড়া যায়নি।`));
  });
}

function putOneInStore<T>(db: IDBDatabase, storeName: string, value: T): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(`${storeName} সংরক্ষণ করা যায়নি।`));
    tx.onabort = () => reject(tx.error ?? new Error('ডাটাবেস ট্রানজেকশন বাতিল হয়েছে।'));
  });
}

function deleteOneFromStore(db: IDBDatabase, storeName: string, key: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(`${storeName} থেকে মুছে ফেলা যায়নি।`));
  });
}

/**
 * Safe v1 → v2 migration for legacy separate Grammar & Byakaran prices.
 * Never deletes sales records. Only creates combined GrammarByakaranSet rows if missing.
 */
function migrateLegacyGrammarPrices(entries: PriceEntry[]): {
  migrated: PriceEntry[];
  changed: boolean;
} {
  const existingIds = new Set(entries.map((e) => e.id));
  const legacyGroups = new Map<
    string,
    { categoryId: string; publisherId: string; className: string; grammar?: PriceEntry; byakaran?: PriceEntry }
  >();

  for (const e of entries) {
    if (e.bookType === BookType.Grammar || e.bookType === BookType.Byakaran) {
      const gKey = `${e.categoryId}__${e.publisherId}__${e.className}`;
      const group = legacyGroups.get(gKey) || {
        categoryId: e.categoryId,
        publisherId: e.publisherId,
        className: e.className,
      };
      if (e.bookType === BookType.Grammar) group.grammar = e;
      if (e.bookType === BookType.Byakaran) group.byakaran = e;
      legacyGroups.set(gKey, group);
    }
  }

  const next = [...entries];
  let changed = false;

  for (const group of legacyGroups.values()) {
    const combinedId = buildPriceKey(
      group.categoryId,
      group.publisherId,
      group.className,
      BookType.GrammarByakaranSet
    );
    if (existingIds.has(combinedId)) continue;

    const gPrice = resolveFinalPrice(group.grammar);
    const bPrice = resolveFinalPrice(group.byakaran);
    if (gPrice === null && bPrice === null) continue;

    const combinedFinal = roundMoney((gPrice ?? 0) + (bPrice ?? 0));
    const combinedEntry: PriceEntry = {
      id: combinedId,
      categoryId: group.categoryId,
      publisherId: group.publisherId,
      className: group.className,
      bookType: BookType.GrammarByakaranSet,
      mrp: null,
      discountPercent: null,
      manualFinalPrice: combinedFinal,
      isManualFinal: true,
      available: true,
      updatedAt: new Date().toISOString(),
    };
    next.push(combinedEntry);
    existingIds.add(combinedId);
    changed = true;
  }

  return { migrated: next, changed };
}

function migrateCategories(categories: BookCategory[]): {
  migrated: BookCategory[];
  changed: boolean;
} {
  let changed = false;
  let next = categories.map((cat) => {
    if (cat.kind === 'grammar_byakaran' && cat.name !== 'গ্রামার ও ব্যাকরণ সেট') {
      changed = true;
      return { ...cat, name: 'গ্রামার ও ব্যাকরণ সেট', nameBn: 'গ্রামার ও ব্যাকরণ সেট' };
    }
    if (cat.kind === 'school' && cat.name === 'School Books') {
      changed = true;
      return { ...cat, name: 'স্কুলের বই', nameBn: 'স্কুলের বই' };
    }
    if (cat.kind === 'guide' && cat.name === 'Guide Books') {
      changed = true;
      return { ...cat, name: 'গাইড বই', nameBn: 'গাইড বই' };
    }
    return cat;
  });

  if (!next.some((c) => c.kind === 'cover')) {
    const coverDefault = DEFAULT_CATEGORIES.find((c) => c.kind === 'cover')!;
    next = [...next, { ...coverDefault, order: next.length + 1 }];
    changed = true;
  }

  return { migrated: next.sort((a, b) => a.order - b.order), changed };
}

export interface HydratedState {
  sales: SaleRecord[];
  priceEntries: PriceEntry[];
  customPriceItems: CustomPriceItem[];
  categories: BookCategory[];
  publishers: Publisher[];
  settings: AppSettings;
  reportPreferences: ReportPreferences;
  priceListConfig: PriceListConfig;
}

async function requestPersistentStorage(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      await navigator.storage.persist();
    }
  } catch {
    // Ignore on WebViews/browsers that do not expose persistent storage permission
  }
}

export async function loadAllData(): Promise<HydratedState> {
  void requestPersistentStorage();
  const db = await openDatabase();

  let [
    sales,
    priceEntries,
    customPriceItems,
    categories,
    publishers,
    settings,
    reportPreferences,
    priceListConfig,
  ] = await Promise.all([
    getAllFromStore<SaleRecord>(db, STORES.sales),
    getAllFromStore<PriceEntry>(db, STORES.prices),
    getAllFromStore<CustomPriceItem>(db, STORES.customPrices),
    getAllFromStore<BookCategory>(db, STORES.categories),
    getAllFromStore<Publisher>(db, STORES.publishers),
    getOneFromStore<AppSettings>(db, STORES.meta, DEFAULT_SETTINGS.id),
    getOneFromStore<ReportPreferences>(db, STORES.meta, DEFAULT_REPORT_PREFERENCES.id),
    getOneFromStore<PriceListConfig>(db, STORES.meta, DEFAULT_PRICE_LIST_CONFIG.id),
  ]);

  if (categories.length === 0) {
    categories = DEFAULT_CATEGORIES;
    await saveCategoriesBatch(categories);
  } else {
    const catMig = migrateCategories(categories);
    categories = catMig.migrated;
    if (catMig.changed) {
      await saveCategoriesBatch(categories);
    }
  }

  if (publishers.length === 0) {
    publishers = DEFAULT_PUBLISHERS;
    await savePublishersBatch(publishers);
  } else {
    let pubChanged = false;
    publishers = publishers
      .map((p) => {
        if (p.id === 'lecture' && p.name === 'LECTURE') {
          pubChanged = true;
          return { ...p, name: 'লেকচার', nameBn: 'লেকচার' };
        }
        if (p.id === 'panjeree' && p.name === 'PANJEREE') {
          pubChanged = true;
          return { ...p, name: 'পাঞ্জেরী', nameBn: 'পাঞ্জেরী' };
        }
        if (p.id === 'general' && p.name === 'General / NCTB') {
          pubChanged = true;
          return { ...p, name: 'সাধারণ / বোর্ড বই', nameBn: 'সাধারণ / বোর্ড বই', forCover: true };
        }
        return p;
      })
      .sort((a, b) => a.order - b.order);
    if (pubChanged) {
      await savePublishersBatch(publishers);
    }
  }

  // Safely migrate legacy separate grammar/byakaran entries into combined set entries
  const priceMig = migrateLegacyGrammarPrices(priceEntries);
  priceEntries = priceMig.migrated;
  if (priceMig.changed) {
    for (const p of priceEntries) {
      if (p.bookType === BookType.GrammarByakaranSet) {
        await putOneInStore(db, STORES.prices, p);
      }
    }
  }

  if (!settings) {
    settings = { ...DEFAULT_SETTINGS };
    await putOneInStore(db, STORES.meta, settings);
  } else {
    const normalizedUrl = normalizeManifestUrl(settings.updateManifestUrl);
    const normalizedSlug = normalizeRepoSlug(settings.githubRepoSlug);
    const needsSettingsSave =
      normalizedUrl !== settings.updateManifestUrl || normalizedSlug !== settings.githubRepoSlug;
    settings = {
      ...DEFAULT_SETTINGS,
      ...settings,
      id: 'app-settings',
      updateManifestUrl: normalizedUrl,
      githubRepoSlug: normalizedSlug,
    };
    if (needsSettingsSave) {
      await putOneInStore(db, STORES.meta, settings);
    }
  }

  if (!reportPreferences) {
    reportPreferences = { ...DEFAULT_REPORT_PREFERENCES };
    await putOneInStore(db, STORES.meta, reportPreferences);
  } else {
    reportPreferences = {
      ...DEFAULT_REPORT_PREFERENCES,
      ...reportPreferences,
      id: 'report-prefs',
      sections: { ...DEFAULT_REPORT_PREFERENCES.sections, ...(reportPreferences.sections || {}) },
      columns: { ...DEFAULT_REPORT_PREFERENCES.columns, ...(reportPreferences.columns || {}) },
    };
  }

  if (!priceListConfig) {
    priceListConfig = { ...DEFAULT_PRICE_LIST_CONFIG };
    await putOneInStore(db, STORES.meta, priceListConfig);
  } else {
    priceListConfig = {
      ...DEFAULT_PRICE_LIST_CONFIG,
      ...priceListConfig,
      id: 'price-list-config',
      customRows: Array.isArray(priceListConfig.customRows) ? priceListConfig.customRows : [],
    };
  }

  return {
    sales,
    priceEntries,
    customPriceItems,
    categories,
    publishers,
    settings,
    reportPreferences,
    priceListConfig,
  };
}

export async function saveSale(sale: SaleRecord): Promise<void> {
  const db = await openDatabase();
  await putOneInStore(db, STORES.sales, sale);
}

export async function deleteSaleById(id: string): Promise<void> {
  const db = await openDatabase();
  await deleteOneFromStore(db, STORES.sales, id);
}

export async function savePriceEntry(entry: PriceEntry): Promise<void> {
  const db = await openDatabase();
  await putOneInStore(db, STORES.prices, entry);
}

export async function saveCustomPriceItem(item: CustomPriceItem): Promise<void> {
  const db = await openDatabase();
  await putOneInStore(db, STORES.customPrices, item);
}

export async function deleteCustomPriceItem(id: string): Promise<void> {
  const db = await openDatabase();
  await deleteOneFromStore(db, STORES.customPrices, id);
}

export async function saveCategoriesBatch(categories: BookCategory[]): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORES.categories, 'readwrite');
    const store = tx.objectStore(STORES.categories);
    store.clear();
    categories.forEach((cat) => store.put(cat));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('ক্যাটাগরি সংরক্ষণ করা যায়নি।'));
  });
}

export async function savePublishersBatch(publishers: Publisher[]): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORES.publishers, 'readwrite');
    const store = tx.objectStore(STORES.publishers);
    store.clear();
    publishers.forEach((pub) => store.put(pub));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('প্রকাশক সংরক্ষণ করা যায়নি।'));
  });
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await openDatabase();
  await putOneInStore(db, STORES.meta, settings);
}

export async function saveReportPreferences(prefs: ReportPreferences): Promise<void> {
  const db = await openDatabase();
  await putOneInStore(db, STORES.meta, prefs);
}

export async function savePriceListConfig(config: PriceListConfig): Promise<void> {
  const db = await openDatabase();
  await putOneInStore(db, STORES.meta, config);
}

export async function replaceAllDataFromBackup(payload: BackupPayload): Promise<HydratedState> {
  const db = await openDatabase();

  const migratedPriceRes = migrateLegacyGrammarPrices(payload.data.priceEntries);
  const migratedCatRes = migrateCategories(
    payload.data.categories.length > 0 ? payload.data.categories : DEFAULT_CATEGORIES
  );
  const customPriceItems = Array.isArray(payload.data.customPriceItems)
    ? payload.data.customPriceItems
    : [];

  const nextSettings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...payload.data.settings,
    id: 'app-settings',
    updateManifestUrl: normalizeManifestUrl(payload.data.settings?.updateManifestUrl),
    githubRepoSlug: normalizeRepoSlug(payload.data.settings?.githubRepoSlug),
    dataModifiedAfterBackup: false,
  };
  const nextReportPrefs: ReportPreferences = {
    ...DEFAULT_REPORT_PREFERENCES,
    ...payload.data.reportPreferences,
    id: 'report-prefs',
    sections: {
      ...DEFAULT_REPORT_PREFERENCES.sections,
      ...(payload.data.reportPreferences?.sections || {}),
    },
    columns: {
      ...DEFAULT_REPORT_PREFERENCES.columns,
      ...(payload.data.reportPreferences?.columns || {}),
    },
  };
  const nextPriceListConfig: PriceListConfig = {
    ...DEFAULT_PRICE_LIST_CONFIG,
    ...payload.data.priceListConfig,
    id: 'price-list-config',
    customRows: Array.isArray(payload.data.priceListConfig?.customRows)
      ? payload.data.priceListConfig.customRows
      : [],
  };
  const publishers =
    payload.data.publishers.length > 0 ? payload.data.publishers : DEFAULT_PUBLISHERS;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [
        STORES.sales,
        STORES.prices,
        STORES.customPrices,
        STORES.categories,
        STORES.publishers,
        STORES.meta,
      ],
      'readwrite'
    );

    const salesStore = tx.objectStore(STORES.sales);
    const pricesStore = tx.objectStore(STORES.prices);
    const customPricesStore = tx.objectStore(STORES.customPrices);
    const catsStore = tx.objectStore(STORES.categories);
    const pubsStore = tx.objectStore(STORES.publishers);
    const metaStore = tx.objectStore(STORES.meta);

    salesStore.clear();
    payload.data.sales.forEach((s) => salesStore.put(s));

    pricesStore.clear();
    migratedPriceRes.migrated.forEach((p) => pricesStore.put(p));

    customPricesStore.clear();
    customPriceItems.forEach((cp) => customPricesStore.put(cp));

    catsStore.clear();
    migratedCatRes.migrated.forEach((c) => catsStore.put(c));

    pubsStore.clear();
    publishers.forEach((p) => pubsStore.put(p));

    metaStore.clear();
    metaStore.put(nextSettings);
    metaStore.put(nextReportPrefs);
    metaStore.put(nextPriceListConfig);

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('ব্যাকআপ রিস্টোর করা যায়নি।'));
    tx.onabort = () => reject(tx.error ?? new Error('ব্যাকআপ রিস্টোর বাতিল হয়েছে।'));
  });

  return {
    sales: payload.data.sales,
    priceEntries: migratedPriceRes.migrated,
    customPriceItems,
    categories: migratedCatRes.migrated,
    publishers: [...publishers].sort((a, b) => a.order - b.order),
    settings: nextSettings,
    reportPreferences: nextReportPrefs,
    priceListConfig: nextPriceListConfig,
  };
}

export async function mergeDataFromBackup(
  current: HydratedState,
  payload: BackupPayload
): Promise<{
  state: HydratedState;
  addedSales: number;
  skippedDuplicates: number;
  updatedPrices: number;
}> {
  const existingSaleIds = new Set(current.sales.map((s) => s.id));
  const existingFingerprints = new Set(current.sales.map((s) => getSaleFingerprint(s)));

  const mergedSales = [...current.sales];
  let addedSales = 0;
  let skippedDuplicates = 0;

  for (const sale of payload.data.sales) {
    const fp = getSaleFingerprint(sale);
    if (existingSaleIds.has(sale.id) || existingFingerprints.has(fp)) {
      skippedDuplicates += 1;
      continue;
    }
    mergedSales.push(sale);
    existingSaleIds.add(sale.id);
    existingFingerprints.add(fp);
    addedSales += 1;
  }

  const incomingPriceMig = migrateLegacyGrammarPrices(payload.data.priceEntries).migrated;
  const priceMap = new Map<string, PriceEntry>();
  for (const p of current.priceEntries) priceMap.set(p.id, p);
  let updatedPrices = 0;
  for (const incoming of incomingPriceMig) {
    const existing = priceMap.get(incoming.id);
    if (!existing || incoming.updatedAt > existing.updatedAt) {
      priceMap.set(incoming.id, incoming);
      updatedPrices += 1;
    }
  }
  const mergedPrices = Array.from(priceMap.values());

  const customMap = new Map<string, CustomPriceItem>();
  for (const cp of current.customPriceItems) customMap.set(cp.id, cp);
  for (const incoming of payload.data.customPriceItems || []) {
    const existing = customMap.get(incoming.id);
    if (!existing || incoming.updatedAt > existing.updatedAt) {
      customMap.set(incoming.id, incoming);
    }
  }
  const mergedCustomPrices = Array.from(customMap.values());

  const catMap = new Map<string, BookCategory>();
  for (const c of current.categories) catMap.set(c.id, { ...c, classes: [...c.classes] });
  for (const incoming of payload.data.categories) {
    const existing = catMap.get(incoming.id);
    if (!existing) {
      catMap.set(incoming.id, incoming);
    } else {
      catMap.set(incoming.id, {
        ...existing,
        classes: Array.from(new Set([...existing.classes, ...incoming.classes])),
      });
    }
  }
  const mergedCategories = migrateCategories(Array.from(catMap.values())).migrated;

  const pubMap = new Map<string, Publisher>();
  for (const p of current.publishers) pubMap.set(p.id, p);
  for (const incoming of payload.data.publishers) {
    if (!pubMap.has(incoming.id)) pubMap.set(incoming.id, incoming);
  }
  const mergedPublishers = Array.from(pubMap.values()).sort((a, b) => a.order - b.order);

  const mergedSettings: AppSettings = {
    ...current.settings,
    shopName: current.settings.shopName || payload.data.settings?.shopName || '',
    shopNameBn: current.settings.shopNameBn || payload.data.settings?.shopNameBn || '',
    contactInfo: current.settings.contactInfo || payload.data.settings?.contactInfo || '',
    address: current.settings.address || payload.data.settings?.address || '',
    updateManifestUrl: normalizeManifestUrl(
      current.settings.updateManifestUrl || payload.data.settings?.updateManifestUrl
    ),
    githubRepoSlug: normalizeRepoSlug(
      current.settings.githubRepoSlug || payload.data.settings?.githubRepoSlug
    ),
    dataModifiedAfterBackup: true,
  };

  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [
        STORES.sales,
        STORES.prices,
        STORES.customPrices,
        STORES.categories,
        STORES.publishers,
        STORES.meta,
      ],
      'readwrite'
    );
    const salesStore = tx.objectStore(STORES.sales);
    const pricesStore = tx.objectStore(STORES.prices);
    const customPricesStore = tx.objectStore(STORES.customPrices);
    const catsStore = tx.objectStore(STORES.categories);
    const pubsStore = tx.objectStore(STORES.publishers);
    const metaStore = tx.objectStore(STORES.meta);

    salesStore.clear();
    mergedSales.forEach((s) => salesStore.put(s));
    pricesStore.clear();
    mergedPrices.forEach((p) => pricesStore.put(p));
    customPricesStore.clear();
    mergedCustomPrices.forEach((cp) => customPricesStore.put(cp));
    catsStore.clear();
    mergedCategories.forEach((c) => catsStore.put(c));
    pubsStore.clear();
    mergedPublishers.forEach((p) => pubsStore.put(p));
    metaStore.put(mergedSettings);

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('ব্যাকআপ মার্জ করা যায়নি।'));
    tx.onabort = () => reject(tx.error ?? new Error('ব্যাকআপ মার্জ বাতিল হয়েছে।'));
  });

  return {
    state: {
      sales: mergedSales,
      priceEntries: mergedPrices,
      customPriceItems: mergedCustomPrices,
      categories: mergedCategories,
      publishers: mergedPublishers,
      settings: mergedSettings,
      reportPreferences: current.reportPreferences,
      priceListConfig: current.priceListConfig,
    },
    addedSales,
    skippedDuplicates,
    updatedPrices,
  };
}

export async function clearAllUserData(): Promise<HydratedState> {
  const db = await openDatabase();
  const nextSettings: AppSettings = { ...DEFAULT_SETTINGS };
  const nextReportPrefs: ReportPreferences = { ...DEFAULT_REPORT_PREFERENCES };
  const nextPriceListConfig: PriceListConfig = { ...DEFAULT_PRICE_LIST_CONFIG };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [
        STORES.sales,
        STORES.prices,
        STORES.customPrices,
        STORES.categories,
        STORES.publishers,
        STORES.meta,
      ],
      'readwrite'
    );
    tx.objectStore(STORES.sales).clear();
    tx.objectStore(STORES.prices).clear();
    tx.objectStore(STORES.customPrices).clear();

    const catsStore = tx.objectStore(STORES.categories);
    catsStore.clear();
    DEFAULT_CATEGORIES.forEach((c) => catsStore.put(c));

    const pubsStore = tx.objectStore(STORES.publishers);
    pubsStore.clear();
    DEFAULT_PUBLISHERS.forEach((p) => pubsStore.put(p));

    const metaStore = tx.objectStore(STORES.meta);
    metaStore.clear();
    metaStore.put(nextSettings);
    metaStore.put(nextReportPrefs);
    metaStore.put(nextPriceListConfig);

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('ডাটা মুছে ফেলা যায়নি।'));
  });

  return {
    sales: [],
    priceEntries: [],
    customPriceItems: [],
    categories: DEFAULT_CATEGORIES,
    publishers: DEFAULT_PUBLISHERS,
    settings: nextSettings,
    reportPreferences: nextReportPrefs,
    priceListConfig: nextPriceListConfig,
  };
}
