import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  Save,
  Share2,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AccountId,
  AppSettings,
  BackupPayload,
  BackupPreview,
  BookCategory,
  CustomPriceItem,
  PriceEntry,
  PriceListConfig,
  Publisher,
  ReportPreferences,
  SaleRecord,
  UpdateManifest,
} from '../types';
import {
  ACCOUNT_LABELS,
  APP_ID,
  APP_VERSION,
  APP_VERSION_CODE,
  DEFAULT_UPDATE_MANIFEST_URL,
  GITHUB_REPO_SLUG,
  GITHUB_RELEASES_PAGE_URL,
} from '../lib/defaults';
import { compareVersions, formatBackupAge, toBnDigits } from '../lib/pricing';
import {
  buildBackupPayload,
  downloadJsonBackup,
  isAllowedGitHubHttpsUrl,
  shareJsonBackup,
  validateAndPreviewBackup,
  validateUpdateManifest,
} from '../lib/export';
import {
  addApkDownloadProgressListener,
  isNativeAndroid,
  nativeDownloadAndInstallApk,
  nativeFetchText,
  nativeGetAppInfo,
  nativeInstallDownloadedApk,
  type ApkDownloadProgress,
} from '../lib/native';
import { ConfirmModal } from './ConfirmModal';

interface BackupSettingsViewProps {
  sales: SaleRecord[];
  priceEntries: PriceEntry[];
  customPriceItems: CustomPriceItem[];
  categories: BookCategory[];
  publishers: Publisher[];
  settings: AppSettings;
  reportPreferences: ReportPreferences;
  priceListConfig: PriceListConfig;
  needsBackupHint: boolean;
  onSaveSettings: (settings: AppSettings) => void;
  onMarkBackupComplete: (timestamp: string) => void;
  onReplaceFromBackup: (payload: BackupPayload) => Promise<void>;
  onMergeFromBackup: (
    payload: BackupPayload
  ) => Promise<{ addedSales: number; skippedDuplicates: number; updatedPrices: number }>;
  onResetAllData: () => Promise<void>;
}

export const BackupSettingsView: React.FC<BackupSettingsViewProps> = ({
  sales,
  priceEntries,
  customPriceItems,
  categories,
  publishers,
  settings,
  reportPreferences,
  priceListConfig,
  needsBackupHint,
  onSaveSettings,
  onMarkBackupComplete,
  onReplaceFromBackup,
  onMergeFromBackup,
  onResetAllData,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [formSettings, setFormSettings] = useState<AppSettings>(settings);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Sync local form whenever settings are restored from backup or reset
  useEffect(() => {
    setFormSettings(settings);
  }, [settings]);

  // App Update Checker states
  const [installedApp, setInstalledApp] = useState<{ version: string; versionCode: number }>({
    version: APP_VERSION,
    versionCode: APP_VERSION_CODE,
  });
  const [editingManifestUrl, setEditingManifestUrl] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<ApkDownloadProgress | null>(null);
  const [cachedApkFilename, setCachedApkFilename] = useState<string | null>(null);
  const [needsInstallPermission, setNeedsInstallPermission] = useState(false);
  const [backupWarningManifest, setBackupWarningManifest] = useState<UpdateManifest | null>(null);
  const [updateStatus, setUpdateStatus] = useState<
    | null
    | { kind: 'up-to-date' }
    | { kind: 'available'; manifest: UpdateManifest }
    | { kind: 'installer-ready'; filename: string; needsPermission: boolean }
    | { kind: 'error'; message: string }
  >(null);

  useEffect(() => {
    if (!isNativeAndroid()) return;
    let active = true;
    nativeGetAppInfo()
      .then((info) => {
        if (!active) return;
        setInstalledApp({
          version: info.versionName || APP_VERSION,
          versionCode: Number(info.versionCode) || APP_VERSION_CODE,
        });
      })
      .catch(() => {
        // Fallback to bundled constants if plugin lookup fails
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isNativeAndroid()) return;
    let handlePromise: Promise<{ remove: () => Promise<void> }> | null = null;
    try {
      handlePromise = addApkDownloadProgressListener((progress) => {
        setDownloadProgress(progress);
      });
    } catch {
      handlePromise = null;
    }
    return () => {
      if (handlePromise) {
        handlePromise.then((h) => h.remove()).catch(() => undefined);
      }
    };
  }, []);

  const createPayload = () =>
    buildBackupPayload({
      sales,
      priceEntries,
      customPriceItems,
      categories,
      publishers,
      settings: {
        ...settings,
        lastBackupAt: new Date().toISOString(),
        dataModifiedAfterBackup: false,
      },
      reportPreferences,
      priceListConfig,
    });

  const handleExport = async () => {
    setBusy(true);
    try {
      const payload = createPayload();
      const res = await downloadJsonBackup(payload);
      if (res.ok) {
        onMarkBackupComplete(payload.exportedAt);
        setStatusMessage({
          type: 'success',
          text: `সম্পূর্ণ ব্যাকআপ সংরক্ষিত হয়েছে (${res.location || res.filename}) — ${toBnDigits(
            sales.length
          )}টি বিক্রয়, ${toBnDigits(priceEntries.length)}টি মূল্য, ${toBnDigits(
            customPriceItems.length
          )}টি কভার পেপার।`,
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || 'ব্যাকআপ ফাইল সংরক্ষণ করা যায়নি।',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleShareBackup = async () => {
    setBusy(true);
    try {
      const payload = createPayload();
      const res = await shareJsonBackup(payload);
      if (res.ok) {
        onMarkBackupComplete(payload.exportedAt);
        setStatusMessage({
          type: 'success',
          text: 'ব্যাকআপ শেয়ার মেনু খোলা হয়েছে। Drive, WhatsApp বা ফাইলে সংরক্ষণ করুন।',
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: res.error || 'ব্যাকআপ শেয়ার করা যায়নি।',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const result = validateAndPreviewBackup(content, sales);
      setPreview(result);
      if (!result.valid) {
        setStatusMessage({
          type: 'error',
          text: result.error || 'অবৈধ ব্যাকআপ ফাইল।',
        });
      }
    };
    reader.onerror = () => {
      setStatusMessage({ type: 'error', text: 'ফাইলটি পড়া যায়নি।' });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const executeRestore = async () => {
    if (!preview?.valid || !preview.payload) return;
    setBusy(true);
    try {
      if (importMode === 'replace') {
        await onReplaceFromBackup(preview.payload);
        setStatusMessage({
          type: 'success',
          text: `ব্যাকআপ সফলভাবে রিস্টোর হয়েছে (${toBnDigits(
            preview.counts?.sales || 0
          )}টি বিক্রয়, ${toBnDigits(preview.counts?.priceEntries || 0)}টি মূল্য)।`,
        });
      } else {
        const res = await onMergeFromBackup(preview.payload);
        setStatusMessage({
          type: 'success',
          text: `মার্জ সম্পন্ন হয়েছে: ${toBnDigits(res.addedSales)}টি নতুন বিক্রয় যোগ হয়েছে, ${toBnDigits(
            res.skippedDuplicates
          )}টি ডুপ্লিকেট বাদ দেওয়া হয়েছে।`,
        });
      }
      setPreview(null);
      setConfirmReplaceOpen(false);
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'ব্যাকআপ রিস্টোর করা যায়নি।',
      });
    } finally {
      setBusy(false);
    }
  };

  const activeManifestUrl =
    (formSettings.updateManifestUrl || '').trim() || DEFAULT_UPDATE_MANIFEST_URL;

  const isManifestNewer = (manifest: UpdateManifest): boolean => {
    const cmp = compareVersions(manifest.version, installedApp.version);
    if (cmp > 0) return true;
    if (cmp === 0 && manifest.versionCode > installedApp.versionCode) return true;
    return false;
  };

  const formatBytesMb = (bytes?: number): string => {
    if (!bytes || bytes <= 0) return '';
    return `${toBnDigits((bytes / (1024 * 1024)).toFixed(1))} MB`;
  };

  const handleCheckUpdate = async () => {
    const url = activeManifestUrl;
    if (!isAllowedGitHubHttpsUrl(url)) {
      setUpdateStatus({
        kind: 'error',
        message: 'নিরাপত্তার কারণে শুধুমাত্র GitHub HTTPS ম্যানিফেস্ট URL ব্যবহার করা যাবে।',
      });
      return;
    }
    if (!navigator.onLine) {
      setUpdateStatus({
        kind: 'error',
        message:
          'ইন্টারনেট সংযোগ নেই। অফলাইনে অ্যাপের সব সাধারণ ফিচার কাজ করবে। আপডেট চেক করতে ইন্টারনেট চালু করুন অথবা ডাউনলোড করা APK দিয়ে ম্যানুয়ালি আপডেট করুন।',
      });
      return;
    }

    setCheckingUpdate(true);
    setUpdateStatus(null);
    setNeedsInstallPermission(false);
    try {
      let rawText: string;
      if (isNativeAndroid()) {
        rawText = await nativeFetchText(url);
      } else {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) {
          if (res.status === 404) {
            throw new Error(
              'GitHub Releases-এ এখনো কোনো version-manifest.json পাওয়া যায়নি। নতুন Release প্রকাশের পর আবার চেষ্টা করুন।'
            );
          }
          throw new Error(`সার্ভার থেকে উত্তর পাওয়া যায়নি (কোড ${res.status})।`);
        }
        rawText = await res.text();
      }

      const json: unknown = JSON.parse(rawText);
      const manifest = validateUpdateManifest(json);
      if (!manifest) {
        throw new Error('version-manifest.json ফাইলের ফরম্যাট সঠিক নয় অথবা APK লিংক অনুমোদিত নয়।');
      }

      if (isManifestNewer(manifest)) {
        setUpdateStatus({ kind: 'available', manifest });
      } else {
        setUpdateStatus({ kind: 'up-to-date' });
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      const isCorsLike = /failed to fetch|networkerror|load failed/i.test(rawMsg);
      setUpdateStatus({
        kind: 'error',
        message: isCorsLike
          ? 'ওয়েব ব্রাউজারে GitHub Releases-এর CORS সীমাবদ্ধতার কারণে সরাসরি চেক করা যায়নি। Android অ্যাপ (APK) থেকে চেক করুন অথবা নিচের Releases লিংকটি খুলুন।'
          : rawMsg
          ? `আপডেট চেক করা যায়নি: ${rawMsg}`
          : 'ইন্টারনেট সংযোগ বা GitHub Releases অবস্থা পরীক্ষা করুন।',
      });
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleStartApkDownloadAndInstall = async (manifest: UpdateManifest) => {
    setBackupWarningManifest(null);
    if (!isAllowedGitHubHttpsUrl(manifest.apkUrl)) {
      setUpdateStatus({
        kind: 'error',
        message: 'APK ডাউনলোড লিংকটি অনুমোদিত GitHub HTTPS ঠিকানা নয়।',
      });
      return;
    }

    if (!isNativeAndroid()) {
      setUpdateStatus({
        kind: 'error',
        message:
          'স্বয়ংক্রিয় APK ইনস্টল শুধুমাত্র Android অ্যাপে কাজ করে। ওয়েব থেকে নিচের ব্রাউজার ডাউনলোড লিংক ব্যবহার করুন।',
      });
      return;
    }

    setDownloadingUpdate(true);
    setDownloadProgress({ percent: 0, receivedBytes: 0, totalBytes: manifest.apkSizeBytes || 0 });
    setNeedsInstallPermission(false);
    try {
      const res = await nativeDownloadAndInstallApk({
        apkUrl: manifest.apkUrl,
        version: `${manifest.version}-${manifest.versionCode || 0}`,
        expectedSha256: manifest.sha256,
      });
      setCachedApkFilename(res.filename);
      setNeedsInstallPermission(res.needsInstallPermission);
      setUpdateStatus({
        kind: 'installer-ready',
        filename: res.filename,
        needsPermission: res.needsInstallPermission,
      });
    } catch (err) {
      setUpdateStatus({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'APK ডাউনলোড বা Android ইনস্টলার চালু করা যায়নি।',
      });
    } finally {
      setDownloadingUpdate(false);
    }
  };

  const handleReopenInstaller = async () => {
    if (!cachedApkFilename || !isNativeAndroid()) return;
    try {
      const res = await nativeInstallDownloadedApk(cachedApkFilename);
      setNeedsInstallPermission(res.needsInstallPermission);
      setUpdateStatus({
        kind: 'installer-ready',
        filename: res.filename,
        needsPermission: res.needsInstallPermission,
      });
    } catch (err) {
      setUpdateStatus({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Android Package Installer খোলা যায়নি।',
      });
    }
  };

  const handleSaveShopSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const nextManifest = formSettings.updateManifestUrl.trim() || DEFAULT_UPDATE_MANIFEST_URL;
    onSaveSettings({
      ...formSettings,
      currencySymbol: formSettings.currencySymbol.trim() || '৳',
      updateManifestUrl: nextManifest,
      githubRepoSlug: formSettings.githubRepoSlug.trim() || GITHUB_REPO_SLUG,
    });
    setEditingManifestUrl(false);
    setStatusMessage({ type: 'success', text: 'সেটিংস সফলভাবে সংরক্ষণ করা হয়েছে।' });
  };

  const handleConfirmReset = async () => {
    setBusy(true);
    try {
      await onResetAllData();
      setConfirmResetOpen(false);
      setStatusMessage({
        type: 'success',
        text: 'সব লোকাল ডাটা মুছে ডিফল্ট অবস্থায় ফিরিয়ে আনা হয়েছে।',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'ডাটা মুছে ফেলা যায়নি।',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl w-full min-w-0">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          ব্যাকআপ ও সেটিংস
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          সব তথ্য আপনার ফোনেই (IndexedDB) অফলাইনে সংরক্ষিত থাকে। ইন্টারনেট ছাড়াই অ্যাপ ব্যবহার করতে পারবেন।
        </p>
      </div>

      {statusMessage && (
        <div
          role={statusMessage.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm border ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="h-4.5 w-4.5 text-emerald-800 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="h-4.5 w-4.5 text-red-700 shrink-0 mt-0.5" />
          )}
          <span className="break-words">{statusMessage.text}</span>
        </div>
      )}

      {/* Full JSON Backup */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">সম্পূর্ণ JSON ব্যাকআপ</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              সব বিক্রয়, বইয়ের মূল্য, কভার পেপার, ক্যাটাগরি, প্রকাশক ও রিপোর্ট সেটিংস সংরক্ষণ থাকে।
            </p>
          </div>
          <div className="text-xs text-slate-600 sm:text-right">
            <div>সর্বশেষ ব্যাকআপ: {formatBackupAge(settings.lastBackupAt)}</div>
            <div className="text-slate-400 tabular-nums mt-0.5">
              {toBnDigits(sales.length)}টি বিক্রয় · {toBnDigits(priceEntries.length)}টি মূল্য · ভার্সন {APP_VERSION}
            </div>
          </div>
        </div>

        {needsBackupHint && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 text-xs text-amber-950 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
            <span>
              {settings.lastBackupAt
                ? 'সর্বশেষ ব্যাকআপের পর নতুন তথ্য যোগ বা পরিবর্তন হয়েছে।'
                : 'এখনো কোনো ব্যাকআপ নেওয়া হয়নি। তথ্য সুরক্ষিত রাখতে ব্যাকআপ ডাউনলোড করুন।'}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExport()}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-900 rounded-xl hover:bg-emerald-950 disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            ব্যাকআপ ডাউনলোড (JSON)
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleShareBackup()}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-emerald-950 bg-emerald-50 border border-emerald-900/20 rounded-xl hover:bg-emerald-100 disabled:opacity-60"
          >
            <Share2 className="h-4 w-4" />
            শেয়ার করুন
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-60"
          >
            <Upload className="h-4 w-4" />
            ব্যাকআপ আপলোড করুন
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json,text/plain"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {preview?.valid && preview.payload && preview.counts && (
          <div className="mt-3 border border-emerald-900/25 bg-emerald-50/40 rounded-xl p-4 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">ব্যাকআপ ফাইল যাচাই সম্পন্ন</h3>
                <div className="text-xs text-slate-600 mt-0.5">
                  তৈরির তারিখ: {formatBackupAge(preview.payload.exportedAt)} · ভার্সন{' '}
                  {preview.payload.appVersion || '1.0.0'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                বাতিল
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="bg-white border border-slate-200 rounded-lg py-2 px-2">
                <div className="text-[11px] text-slate-500">মোট বিক্রয়</div>
                <div className="text-base font-bold tabular-nums text-slate-900">
                  {toBnDigits(preview.counts.sales)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg py-2 px-2">
                <div className="text-[11px] text-slate-500">নতুন বিক্রয়</div>
                <div className="text-base font-bold tabular-nums text-emerald-900">
                  {toBnDigits(preview.counts.newSales)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg py-2 px-2">
                <div className="text-[11px] text-slate-500">ডুপ্লিকেট</div>
                <div className="text-base font-bold tabular-nums text-amber-800">
                  {toBnDigits(preview.counts.duplicateSales)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg py-2 px-2">
                <div className="text-[11px] text-slate-500">মূল্যের তথ্য</div>
                <div className="text-base font-bold tabular-nums text-slate-900">
                  {toBnDigits(preview.counts.priceEntries + preview.counts.customPriceItems)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label
                className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer ${
                  importMode === 'merge' ? 'bg-white border-emerald-800' : 'bg-white/70 border-slate-200'
                }`}
              >
                <input
                  type="radio"
                  name="import-mode"
                  checked={importMode === 'merge'}
                  onChange={() => setImportMode('merge')}
                  className="mt-0.5 accent-emerald-900"
                />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    মার্জ করুন (নিরাপদ ও প্রস্তাবিত)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    বর্তমান ডাটা রেখে নতুনগুলো যোগ হবে। ডুপ্লিকেট বাদ যাবে।
                  </div>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer ${
                  importMode === 'replace' ? 'bg-white border-red-700' : 'bg-white/70 border-slate-200'
                }`}
              >
                <input
                  type="radio"
                  name="import-mode"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                  className="mt-0.5 accent-red-700"
                />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    সম্পূর্ণ প্রতিস্থাপন (Replace)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    বর্তমান সব তথ্য বদলে ব্যাকআপের তথ্য বসবে (অনুমতি চাওয়া হবে)।
                  </div>
                </div>
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  importMode === 'replace' ? setConfirmReplaceOpen(true) : void executeRestore()
                }
                className={`min-h-[44px] px-5 text-sm font-semibold text-white rounded-lg disabled:opacity-60 ${
                  importMode === 'replace'
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-emerald-900 hover:bg-emerald-950'
                }`}
              >
                {busy
                  ? 'রিস্টোর হচ্ছে...'
                  : importMode === 'replace'
                  ? 'সব ডাটা প্রতিস্থাপন করুন'
                  : 'ব্যাকআপ মার্জ করুন'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* FREE ANDROID APK UPDATE SYSTEM */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Smartphone className="h-5 w-5 text-emerald-900 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                Android অ্যাপ আপডেট (GitHub Releases)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 break-words">
                বর্তমান ভার্সন: <strong>v{installedApp.version}</strong> (Build{' '}
                {toBnDigits(installedApp.versionCode)}) · প্যাকেজ আইডি:{' '}
                <span className="font-mono text-[11px]">{APP_ID}</span>
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-2.5 rounded-lg bg-slate-50 border border-slate-200/80 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-700">
              আপডেট ম্যানিফেস্ট URL (স্বয়ংক্রিয়ভাবে সেট করা)
            </label>
            <div className="flex items-center gap-3">
              {editingManifestUrl && (
                <button
                  type="button"
                  onClick={() => {
                    const updated = {
                      ...formSettings,
                      updateManifestUrl: DEFAULT_UPDATE_MANIFEST_URL,
                      githubRepoSlug: GITHUB_REPO_SLUG,
                    };
                    setFormSettings(updated);
                    onSaveSettings(updated);
                    setEditingManifestUrl(false);
                    setStatusMessage({
                      type: 'success',
                      text: 'ডিফল্ট GitHub Releases ম্যানিফেস্ট URL পুনরায় সেট করা হয়েছে।',
                    });
                  }}
                  className="text-[11px] font-medium text-emerald-900 hover:underline"
                >
                  ডিফল্ট URL
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditingManifestUrl((v) => !v)}
                className="text-[11px] font-medium text-slate-600 hover:text-slate-900"
              >
                {editingManifestUrl ? 'লুকান' : 'পরিবর্তন করুন'}
              </button>
            </div>
          </div>

          {editingManifestUrl ? (
            <div className="space-y-2">
              <input
                type="url"
                value={formSettings.updateManifestUrl}
                onChange={(e) =>
                  setFormSettings((s) => ({ ...s, updateManifestUrl: e.target.value }))
                }
                placeholder={DEFAULT_UPDATE_MANIFEST_URL}
                className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  const nextUrl = formSettings.updateManifestUrl.trim() || DEFAULT_UPDATE_MANIFEST_URL;
                  if (!isAllowedGitHubHttpsUrl(nextUrl)) {
                    setUpdateStatus({
                      kind: 'error',
                      message: 'নিরাপত্তার কারণে শুধুমাত্র GitHub HTTPS URL সংরক্ষণ করা যাবে।',
                    });
                    return;
                  }
                  const updated = { ...formSettings, updateManifestUrl: nextUrl };
                  setFormSettings(updated);
                  onSaveSettings(updated);
                  setEditingManifestUrl(false);
                  setStatusMessage({ type: 'success', text: 'আপডেট ম্যানিফেস্ট URL সংরক্ষিত হয়েছে।' });
                }}
                className="min-h-[36px] px-3 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                URL সংরক্ষণ করুন
              </button>
            </div>
          ) : (
            <div className="text-[11px] font-mono text-slate-600 break-all leading-relaxed">
              {activeManifestUrl}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={checkingUpdate || downloadingUpdate}
            onClick={() => void handleCheckUpdate()}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-950 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {checkingUpdate ? 'চেক করা হচ্ছে...' : 'আপডেট চেক করুন'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExport()}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            আপডেটের আগে ব্যাকআপ নিন
          </button>
          <a
            href={GITHUB_RELEASES_PAGE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            GitHub Releases
          </a>
        </div>

        {downloadingUpdate && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-emerald-950">
              <span>নতুন APK ডাউনলোড হচ্ছে...</span>
              <span className="tabular-nums">
                {downloadProgress && downloadProgress.percent >= 0
                  ? `${toBnDigits(downloadProgress.percent)}%`
                  : downloadProgress
                  ? formatBytesMb(downloadProgress.receivedBytes)
                  : '০%'}
              </span>
            </div>
            <div className="w-full h-2 bg-emerald-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-800 transition-all duration-150"
                style={{
                  width: `${
                    downloadProgress && downloadProgress.percent >= 0
                      ? Math.max(4, downloadProgress.percent)
                      : 35
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {updateStatus?.kind === 'up-to-date' && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-xs text-emerald-950 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-800 shrink-0" />
            <span>
              আপনি সর্বশেষ ভার্সন (v{installedApp.version}, Build {toBnDigits(installedApp.versionCode)}) ব্যবহার করছেন।
            </span>
          </div>
        )}

        {updateStatus?.kind === 'installer-ready' && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-3 text-xs text-emerald-950 space-y-2.5">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-800 shrink-0 mt-0.5" />
              <span>
                {updateStatus.needsPermission || needsInstallPermission
                  ? 'নতুন APK ডাউনলোড ও যাচাই সম্পন্ন হয়েছে। Android সেটিংসে "Install unknown apps" অনুমতি চালু করে নিচের বাটনে চাপ দিন।'
                  : 'নতুন APK ডাউনলোড ও যাচাই সম্পন্ন হয়েছে। Android Package Installer চালু না হলে নিচের বাটনে চাপ দিন।'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleReopenInstaller()}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-950"
            >
              <Smartphone className="h-3.5 w-3.5" />
              ইনস্টলার আবার খুলুন
            </button>
          </div>
        )}

        {updateStatus?.kind === 'error' && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 text-xs text-amber-950 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <span className="break-words">{updateStatus.message}</span>
          </div>
        )}

        {updateStatus?.kind === 'available' && (
          <div className="bg-emerald-50/70 border border-emerald-900/25 rounded-xl p-4 space-y-3">
            <div>
              <div className="text-sm font-semibold text-emerald-950">
                নতুন আপডেট পাওয়া গেছে: v{updateStatus.manifest.version}
                {updateStatus.manifest.versionCode > 0 && (
                  <span className="font-normal text-xs text-emerald-900">
                    {' '}
                    (Build {toBnDigits(updateStatus.manifest.versionCode)})
                  </span>
                )}
                {updateStatus.manifest.apkSizeBytes ? (
                  <span className="font-normal text-xs text-slate-600">
                    {' '}
                    · {formatBytesMb(updateStatus.manifest.apkSizeBytes)}
                  </span>
                ) : null}
              </div>
              {updateStatus.manifest.releaseNotes && (
                <p className="text-xs text-slate-700 mt-1 whitespace-pre-line">
                  {updateStatus.manifest.releaseNotes}
                </p>
              )}
            </div>
            <div className="bg-amber-50/90 border border-amber-200 rounded-lg px-3 py-2 text-[11px] text-amber-950 flex items-start gap-2">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0 mt-0.5" />
              <span>
                সতর্কতা: একই Application ID ও Signing Key থাকায় পুরোনো ডাটা অক্ষত থাকবে। তবুও আপডেট শুরু করার আগে অবশ্যই একটি <strong>JSON ব্যাকআপ</strong> ডাউনলোড করে রাখুন।
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={downloadingUpdate}
                onClick={() => setBackupWarningManifest(updateStatus.manifest)}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-950 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                {isNativeAndroid() ? 'ডাউনলোড ও আপডেট করুন' : 'আপডেট নির্দেশনা দেখুন'}
              </button>
              <a
                href={updateStatus.manifest.apkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium text-emerald-950 bg-white border border-emerald-900/20 rounded-lg hover:bg-emerald-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                ব্রাউজার থেকে ডাউনলোড
              </a>
            </div>
          </div>
        )}

        <div className="text-xs text-slate-500 border-t border-slate-100 pt-3 leading-relaxed">
          <strong>অফলাইন ম্যানুয়াল আপডেট:</strong> ইন্টারনেট ছাড়া আপডেট করতে হলে আগে থেকে ডাউনলোড করা নতুন <code>.apk</code> ফাইল ফোনের File Manager থেকে ট্যাপ করে Android Package Installer-এর মাধ্যমে অনুমতি দিয়ে ইনস্টল করুন।
        </div>
      </section>

      {/* General Settings */}
      <form
        onSubmit={handleSaveShopSettings}
        className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
      >
        <div>
          <h2 className="text-base font-semibold text-slate-900">সাধারণ সেটিংস</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            প্রিন্টেড রিপোর্ট ও মূল্য তালিকায় দোকানের তথ্য দেখাতে নিচে পূরণ করুন।
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              অ্যাপ খোলার ডিফল্ট হিসাব
            </label>
            <select
              value={formSettings.defaultAccount}
              onChange={(e) =>
                setFormSettings((s) => ({ ...s, defaultAccount: e.target.value as AccountId }))
              }
              className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value={AccountId.Personal}>{ACCOUNT_LABELS[AccountId.Personal].labelBn}</option>
              <option value={AccountId.Owner}>{ACCOUNT_LABELS[AccountId.Owner].labelBn}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">মুদ্রার চিহ্ন</label>
            <input
              type="text"
              value={formSettings.currencySymbol}
              onChange={(e) => setFormSettings((s) => ({ ...s, currencySymbol: e.target.value }))}
              className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">দোকানের নাম</label>
            <input
              type="text"
              value={formSettings.shopNameBn}
              onChange={(e) =>
                setFormSettings((s) => ({
                  ...s,
                  shopNameBn: e.target.value,
                  shopName: e.target.value,
                }))
              }
              placeholder="ঐচ্ছিক — মূল্য তালিকা ও রিপোর্টে দেখাবে"
              className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              মোবাইল নম্বর ও ঠিকানা
            </label>
            <input
              type="text"
              value={formSettings.contactInfo}
              onChange={(e) => setFormSettings((s) => ({ ...s, contactInfo: e.target.value }))}
              placeholder="ঐচ্ছিক — মূল্য তালিকায় দেখাবে"
              className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="min-h-[44px] inline-flex items-center gap-2 px-5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
          >
            <Save className="h-4 w-4" />
            সেটিংস সংরক্ষণ করুন
          </button>
        </div>
      </form>

      {/* Safe Reset */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">সব লোকাল ডাটা মুছুন</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            মুছে ফেলার আগে অবশ্যই একটি JSON ব্যাকআপ ডাউনলোড করে রাখুন।
          </p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmResetOpen(true)}
          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 shrink-0"
        >
          <Trash2 className="h-4 w-4" />
          সব ডাটা রিসেট করুন
        </button>
      </section>

      <ConfirmModal
        open={confirmReplaceOpen}
        title="বর্তমান সব ডাটা প্রতিস্থাপন করবেন?"
        message={`আপনার বর্তমান ${toBnDigits(sales.length)}টি বিক্রয় ও ${toBnDigits(
          priceEntries.length
        )}টি মূল্যের তথ্য মুছে ব্যাকআপ ফাইলের তথ্য (${toBnDigits(
          preview?.counts?.sales || 0
        )}টি বিক্রয়) বসানো হবে।`}
        confirmLabel="হ্যাঁ, প্রতিস্থাপন করুন"
        destructive
        onConfirm={() => void executeRestore()}
        onCancel={() => setConfirmReplaceOpen(false)}
      />

      <ConfirmModal
        open={confirmResetOpen}
        title="সব তথ্য স্থায়ীভাবে মুছে ফেলবেন?"
        message={`আপনার ${toBnDigits(sales.length)}টি বিক্রয় ও ${toBnDigits(
          priceEntries.length
        )}টি মূল্যের তথ্য এই ডিভাইস থেকে মুছে যাবে। আগে JSON ব্যাকআপ নিয়ে রাখুন।`}
        confirmLabel="সব মুছে ফেলুন"
        destructive
        onConfirm={() => void handleConfirmReset()}
        onCancel={() => setConfirmResetOpen(false)}
      />

      {/* Pre-update JSON backup warning dialog */}
      {backupWarningManifest && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="update-backup-warning-title"
        >
          <div className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-50 text-amber-700 shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3
                  id="update-backup-warning-title"
                  className="text-base font-bold text-slate-900"
                >
                  আপডেটের আগে JSON ব্যাকআপ নিন
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  <strong>v{backupWarningManifest.version}</strong> ইনস্টল করার আগে আপনার{' '}
                  {toBnDigits(sales.length)}টি বিক্রয় ও {toBnDigits(priceEntries.length)}টি মূল্যের তথ্য সুরক্ষিত রাখতে একটি JSON ব্যাকআপ সংরক্ষণ করার পরামর্শ দেওয়া হচ্ছে।
                </p>
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700 space-y-0.5">
              <div>সর্বশেষ ব্যাকআপ: {formatBackupAge(settings.lastBackupAt)}</div>
              {needsBackupHint ? (
                <div className="text-amber-800 font-medium">
                  সতর্কতা: সর্বশেষ ব্যাকআপের পর নতুন তথ্য যোগ বা পরিবর্তন হয়েছে।
                </div>
              ) : (
                <div className="text-emerald-800 font-medium">
                  আপনার বর্তমান তথ্যের ব্যাকআপ নেওয়া আছে।
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleExport()}
                className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-emerald-950 bg-emerald-50 border border-emerald-900/20 rounded-xl hover:bg-emerald-100 disabled:opacity-60"
              >
                <Download className="h-4 w-4" />
                {busy ? 'ব্যাকআপ সংরক্ষিত হচ্ছে...' : 'আগে JSON ব্যাকআপ নিন'}
              </button>

              {isNativeAndroid() ? (
                <button
                  type="button"
                  disabled={downloadingUpdate}
                  onClick={() => void handleStartApkDownloadAndInstall(backupWarningManifest)}
                  className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-white bg-emerald-900 rounded-xl hover:bg-emerald-950 disabled:opacity-60"
                >
                  <Smartphone className="h-4 w-4" />
                  ডাউনলোড ও আপডেট শুরু করুন
                </button>
              ) : (
                <a
                  href={backupWarningManifest.apkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setBackupWarningManifest(null)}
                  className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-white bg-emerald-900 rounded-xl hover:bg-emerald-950"
                >
                  <ExternalLink className="h-4 w-4" />
                  ব্রাউজার থেকে APK ডাউনলোড করুন
                </a>
              )}

              <button
                type="button"
                onClick={() => setBackupWarningManifest(null)}
                className="min-h-[40px] w-full px-4 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                বাতিল
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
