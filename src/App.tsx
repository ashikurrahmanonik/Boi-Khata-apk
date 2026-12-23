import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AccountId,
  AppSettings,
  BackupPayload,
  BookCategory,
  CustomPriceItem,
  NavTab,
  PriceEntry,
  PriceListConfig,
  Publisher,
  ReportPreferences,
  SaleRecord,
} from './types';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_PRICE_LIST_CONFIG,
  DEFAULT_PUBLISHERS,
  DEFAULT_REPORT_PREFERENCES,
  DEFAULT_SETTINGS,
} from './lib/defaults';
import {
  clearAllUserData,
  deleteCustomPriceItem,
  deleteSaleById,
  loadAllData,
  mergeDataFromBackup,
  replaceAllDataFromBackup,
  saveCategoriesBatch,
  saveCustomPriceItem,
  savePriceEntry,
  savePriceListConfig,
  savePublishersBatch,
  saveReportPreferences,
  saveSale,
  saveSettings,
} from './lib/db';
import { daysSince, formatBDT, formatDateDisplay } from './lib/pricing';
import { Layout } from './components/Layout';
import { DashboardView } from './components/DashboardView';
import { SalesEntryView } from './components/SalesEntryView';
import { SalesHistoryView } from './components/SalesHistoryView';
import { BookPricesView, QuickSellItem } from './components/BookPricesView';
import { ReportGeneratorView } from './components/ReportGeneratorView';
import { PriceListGeneratorView } from './components/PriceListGeneratorView';
import { BackupSettingsView } from './components/BackupSettingsView';
import { SaleDetailModal } from './components/SaleDetailModal';
import { ConfirmModal } from './components/ConfirmModal';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [storageError, setStorageError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>(NavTab.Dashboard);
  const [activeAccount, setActiveAccount] = useState<AccountId>(AccountId.Personal);

  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [priceEntries, setPriceEntries] = useState<PriceEntry[]>([]);
  const [customPriceItems, setCustomPriceItems] = useState<CustomPriceItem[]>([]);
  const [categories, setCategories] = useState<BookCategory[]>(DEFAULT_CATEGORIES);
  const [publishers, setPublishers] = useState<Publisher[]>(DEFAULT_PUBLISHERS);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [reportPreferences, setReportPreferences] = useState<ReportPreferences>(
    DEFAULT_REPORT_PREFERENCES
  );
  const [priceListConfig, setPriceListConfig] = useState<PriceListConfig>(
    DEFAULT_PRICE_LIST_CONFIG
  );

  const [viewingSale, setViewingSale] = useState<SaleRecord | null>(null);
  const [editingSale, setEditingSale] = useState<SaleRecord | null>(null);
  const [prefillItems, setPrefillItems] = useState<QuickSellItem[] | null>(null);
  const [saleToDelete, setSaleToDelete] = useState<SaleRecord | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const showToast = useCallback((text: string, type: 'ok' | 'error' = 'ok') => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  }, []);

  useEffect(() => {
    let active = true;
    loadAllData()
      .then((hydrated) => {
        if (!active) return;
        setSales(hydrated.sales);
        setPriceEntries(hydrated.priceEntries);
        setCustomPriceItems(hydrated.customPriceItems);
        setCategories(hydrated.categories);
        setPublishers(hydrated.publishers);
        setSettings(hydrated.settings);
        setReportPreferences(hydrated.reportPreferences);
        setPriceListConfig(hydrated.priceListConfig);
        setActiveAccount(hydrated.settings.defaultAccount || AccountId.Personal);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setStorageError(
          err instanceof Error
            ? err.message
            : 'অফলাইন ডাটাবেস (IndexedDB) চালু করা যায়নি।'
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const markDataModified = useCallback(async () => {
    if (settings.dataModifiedAfterBackup) return;
    const next = { ...settings, dataModifiedAfterBackup: true };
    setSettings(next);
    try {
      await saveSettings(next);
    } catch {
      // Ignore non-fatal metadata flag write errors
    }
  }, [settings]);

  const needsBackupHint = useMemo(() => {
    if (sales.length === 0 && priceEntries.length === 0 && customPriceItems.length === 0) {
      return false;
    }
    if (!settings.lastBackupAt) return true;
    if (settings.dataModifiedAfterBackup) return true;
    const age = daysSince(settings.lastBackupAt);
    return age !== null && age >= 7;
  }, [
    sales.length,
    priceEntries.length,
    customPriceItems.length,
    settings.lastBackupAt,
    settings.dataModifiedAfterBackup,
  ]);

  const handleSaveSale = async (sale: SaleRecord, isEdit: boolean) => {
    try {
      await saveSale(sale);
      setSales((prev) => {
        const exists = prev.some((s) => s.id === sale.id);
        return exists ? prev.map((s) => (s.id === sale.id ? sale : s)) : [sale, ...prev];
      });
      setActiveAccount(sale.accountId);
      setEditingSale(null);
      setPrefillItems(null);
      await markDataModified();
      showToast(isEdit ? 'বিক্রয় সফলভাবে আপডেট হয়েছে।' : 'বিক্রয় সংরক্ষিত হয়েছে।');
      if (isEdit) setActiveTab(NavTab.History);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'বিক্রয় সংরক্ষণ করা যায়নি।', 'error');
    }
  };

  const handleConfirmDeleteSale = async () => {
    if (!saleToDelete) return;
    try {
      await deleteSaleById(saleToDelete.id);
      setSales((prev) => prev.filter((s) => s.id !== saleToDelete.id));
      if (viewingSale?.id === saleToDelete.id) setViewingSale(null);
      setSaleToDelete(null);
      await markDataModified();
      showToast('বিক্রয় মুছে ফেলা হয়েছে।');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'বিক্রয় মুছে ফেলা যায়নি।', 'error');
    }
  };

  const handleSavePrice = async (entry: PriceEntry) => {
    setPriceEntries((prev) => {
      const idx = prev.findIndex((p) => p.id === entry.id);
      if (idx === -1) return [...prev, entry];
      const next = [...prev];
      next[idx] = entry;
      return next;
    });
    try {
      await savePriceEntry(entry);
      await markDataModified();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'মূল্য সংরক্ষণ করা যায়নি।', 'error');
    }
  };

  const handleSaveCustomPriceItem = async (item: CustomPriceItem) => {
    setCustomPriceItems((prev) => {
      const idx = prev.findIndex((p) => p.id === item.id);
      if (idx === -1) return [...prev, item];
      const next = [...prev];
      next[idx] = item;
      return next;
    });
    try {
      await saveCustomPriceItem(item);
      await markDataModified();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'আইটেম সংরক্ষণ করা যায়নি।', 'error');
    }
  };

  const handleDeleteCustomPriceItem = async (id: string) => {
    setCustomPriceItems((prev) => prev.filter((p) => p.id !== id));
    try {
      await deleteCustomPriceItem(id);
      await markDataModified();
      showToast('আইটেম মুছে ফেলা হয়েছে।');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'আইটেম মুছে ফেলা যায়নি।', 'error');
    }
  };

  const handleSaveCategories = async (next: BookCategory[]) => {
    setCategories(next);
    try {
      await saveCategoriesBatch(next);
      await markDataModified();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ক্যাটাগরি সংরক্ষণ করা যায়নি।', 'error');
    }
  };

  const handleSavePublishers = async (next: Publisher[]) => {
    setPublishers(next);
    try {
      await savePublishersBatch(next);
      await markDataModified();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'প্রকাশক সংরক্ষণ করা যায়নি।', 'error');
    }
  };

  const handleSaveSettings = async (next: AppSettings) => {
    setSettings(next);
    try {
      await saveSettings(next);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'সেটিংস সংরক্ষণ করা যায়নি।', 'error');
    }
  };

  const handleMarkBackupComplete = async (timestamp: string) => {
    const next: AppSettings = {
      ...settings,
      lastBackupAt: timestamp,
      dataModifiedAfterBackup: false,
    };
    setSettings(next);
    await saveSettings(next).catch(() => {});
  };

  const handleSaveReportPrefs = async (next: ReportPreferences) => {
    setReportPreferences(next);
    await saveReportPreferences(next).catch(() => {});
  };

  const handleSavePriceListConfig = async (next: PriceListConfig) => {
    setPriceListConfig(next);
    await savePriceListConfig(next).catch(() => {});
  };

  const handleReplaceFromBackup = async (payload: BackupPayload) => {
    const next = await replaceAllDataFromBackup(payload);
    setSales(next.sales);
    setPriceEntries(next.priceEntries);
    setCustomPriceItems(next.customPriceItems);
    setCategories(next.categories);
    setPublishers(next.publishers);
    setSettings(next.settings);
    setReportPreferences(next.reportPreferences);
    setPriceListConfig(next.priceListConfig);
    setActiveAccount(next.settings.defaultAccount || AccountId.Personal);
  };

  const handleMergeFromBackup = async (payload: BackupPayload) => {
    const res = await mergeDataFromBackup(
      {
        sales,
        priceEntries,
        customPriceItems,
        categories,
        publishers,
        settings,
        reportPreferences,
        priceListConfig,
      },
      payload
    );
    setSales(res.state.sales);
    setPriceEntries(res.state.priceEntries);
    setCustomPriceItems(res.state.customPriceItems);
    setCategories(res.state.categories);
    setPublishers(res.state.publishers);
    setSettings(res.state.settings);
    return {
      addedSales: res.addedSales,
      skippedDuplicates: res.skippedDuplicates,
      updatedPrices: res.updatedPrices,
    };
  };

  const handleResetAllData = async () => {
    const fresh = await clearAllUserData();
    setSales(fresh.sales);
    setPriceEntries(fresh.priceEntries);
    setCustomPriceItems(fresh.customPriceItems);
    setCategories(fresh.categories);
    setPublishers(fresh.publishers);
    setSettings(fresh.settings);
    setReportPreferences(fresh.reportPreferences);
    setPriceListConfig(fresh.priceListConfig);
    setActiveAccount(AccountId.Personal);
  };

  const handleSelectTab = (tab: NavTab) => {
    if (tab !== NavTab.AddSale) {
      setEditingSale(null);
      setPrefillItems(null);
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0 });
  };

  const handleStartEditSale = (sale: SaleRecord) => {
    setViewingSale(null);
    setPrefillItems(null);
    setEditingSale(sale);
    setActiveTab(NavTab.AddSale);
    window.scrollTo({ top: 0 });
  };

  const handleQuickSellItems = (items: QuickSellItem[]) => {
    setEditingSale(null);
    setPrefillItems(items);
    setActiveTab(NavTab.AddSale);
    window.scrollTo({ top: 0 });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F7F8] flex items-center justify-center p-6">
        <div className="text-sm text-slate-600">বইখাতা লোড হচ্ছে...</div>
      </div>
    );
  }

  if (storageError) {
    return (
      <div className="min-h-screen bg-[#F6F7F8] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-xl p-6 space-y-2">
          <h1 className="text-base font-semibold text-red-900">অফলাইন স্টোরেজ পাওয়া যায়নি</h1>
          <p className="text-sm text-slate-600">{storageError}</p>
          <p className="text-xs text-slate-500">
            অনুগ্রহ করে ব্রাউজার স্টোরেজ চালু রাখুন এবং ইনকগনিটো বা সীমিত মোড ব্যবহার করবেন না।
          </p>
        </div>
      </div>
    );
  }

  return (
    <Layout
      activeTab={activeTab}
      onSelectTab={handleSelectTab}
      activeAccount={activeAccount}
      onAccountChange={setActiveAccount}
      needsBackupHint={needsBackupHint}
    >
      {activeTab === NavTab.Dashboard && (
        <DashboardView
          sales={sales}
          activeAccount={activeAccount}
          currencySymbol={settings.currencySymbol || '৳'}
          needsBackupHint={needsBackupHint}
          lastBackupAt={settings.lastBackupAt}
          onNavigate={handleSelectTab}
          onViewSale={setViewingSale}
        />
      )}

      {activeTab === NavTab.AddSale && (
        <SalesEntryView
          activeAccount={activeAccount}
          categories={categories}
          publishers={publishers}
          priceEntries={priceEntries}
          customPriceItems={customPriceItems}
          currencySymbol={settings.currencySymbol || '৳'}
          editingSale={editingSale}
          prefillItems={prefillItems}
          onSaveSale={(sale, isEdit) => void handleSaveSale(sale, isEdit)}
          onCancelEdit={() => {
            setEditingSale(null);
            setPrefillItems(null);
            setActiveTab(NavTab.History);
          }}
        />
      )}

      {activeTab === NavTab.History && (
        <SalesHistoryView
          sales={sales}
          activeAccount={activeAccount}
          categories={categories}
          publishers={publishers}
          currencySymbol={settings.currencySymbol || '৳'}
          onViewSale={setViewingSale}
          onEditSale={handleStartEditSale}
          onDeleteSale={setSaleToDelete}
        />
      )}

      {activeTab === NavTab.Prices && (
        <BookPricesView
          categories={categories}
          publishers={publishers}
          priceEntries={priceEntries}
          customPriceItems={customPriceItems}
          currencySymbol={settings.currencySymbol || '৳'}
          onSavePrice={(entry) => void handleSavePrice(entry)}
          onSaveCustomPriceItem={(item) => void handleSaveCustomPriceItem(item)}
          onDeleteCustomPriceItem={(id) => void handleDeleteCustomPriceItem(id)}
          onSaveCategories={(cats) => void handleSaveCategories(cats)}
          onSavePublishers={(pubs) => void handleSavePublishers(pubs)}
          onQuickSellItems={handleQuickSellItems}
        />
      )}

      {activeTab === NavTab.Reports && (
        <ReportGeneratorView
          sales={sales}
          activeAccount={activeAccount}
          categories={categories}
          publishers={publishers}
          settings={settings}
          reportPrefs={reportPreferences}
          onSaveReportPrefs={(prefs) => void handleSaveReportPrefs(prefs)}
          onNotify={showToast}
        />
      )}

      {activeTab === NavTab.PriceList && (
        <PriceListGeneratorView
          categories={categories}
          publishers={publishers}
          priceEntries={priceEntries}
          customPriceItems={customPriceItems}
          settings={settings}
          config={priceListConfig}
          onSaveConfig={(cfg) => void handleSavePriceListConfig(cfg)}
          onNotify={showToast}
        />
      )}

      {activeTab === NavTab.Settings && (
        <BackupSettingsView
          sales={sales}
          priceEntries={priceEntries}
          customPriceItems={customPriceItems}
          categories={categories}
          publishers={publishers}
          settings={settings}
          reportPreferences={reportPreferences}
          priceListConfig={priceListConfig}
          needsBackupHint={needsBackupHint}
          onSaveSettings={(s) => void handleSaveSettings(s)}
          onMarkBackupComplete={(ts) => void handleMarkBackupComplete(ts)}
          onReplaceFromBackup={handleReplaceFromBackup}
          onMergeFromBackup={handleMergeFromBackup}
          onResetAllData={handleResetAllData}
        />
      )}

      <SaleDetailModal
        sale={viewingSale}
        currencySymbol={settings.currencySymbol || '৳'}
        onClose={() => setViewingSale(null)}
        onEdit={handleStartEditSale}
        onDelete={(sale) => {
          setViewingSale(null);
          setSaleToDelete(sale);
        }}
      />

      <ConfirmModal
        open={Boolean(saleToDelete)}
        title="এই বিক্রয়টি মুছে ফেলবেন?"
        message={
          saleToDelete
            ? `${formatDateDisplay(saleToDelete.date)} তারিখের বিক্রয় (${formatBDT(
                saleToDelete.totalAmount,
                settings.currencySymbol || '৳'
              )}) স্থায়ীভাবে মুছে ফেলা হবে। ড্যাশবোর্ড ও রিপোর্টের হিসাব স্বয়ংক্রিয়ভাবে আপডেট হবে।`
            : ''
        }
        confirmLabel="হ্যাঁ, মুছে ফেলুন"
        destructive
        onConfirm={() => void handleConfirmDeleteSale()}
        onCancel={() => setSaleToDelete(null)}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-[calc(76px+env(safe-area-inset-bottom,0px))] lg:bottom-6 right-4 left-4 sm:left-auto z-50 px-4 py-2.5 rounded-xl text-sm font-medium shadow-lg border no-print break-words ${
            toast.type === 'error'
              ? 'bg-red-900 text-white border-red-800'
              : 'bg-slate-900 text-white border-slate-800'
          }`}
        >
          {toast.text}
        </div>
      )}
    </Layout>
  );
}
