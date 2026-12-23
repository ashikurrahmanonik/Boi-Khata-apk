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
import { ACCOUNT_LABELS, APP_ID, APP_VERSION } from '../lib/defaults';
import { compareVersions, formatBackupAge, toBnDigits } from '../lib/pricing';
import {
  buildBackupPayload,
  downloadJsonBackup,
  shareJsonBackup,
  validateAndPreviewBackup,
  validateUpdateManifest,
} from '../lib/export';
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
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<
    | null
    | { kind: 'up-to-date' }
    | { kind: 'available'; manifest: UpdateManifest }
    | { kind: 'error'; message: string }
  >(null);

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

  const handleCheckUpdate = async () => {
    const url = (formSettings.updateManifestUrl || '').trim();
    if (!url) {
      setUpdateStatus({
        kind: 'error',
        message:
          'প্রথমে GitHub Releases-এর version-manifest.json লিংক নিচে লিখে সেটিংস সংরক্ষণ করুন।',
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
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`সার্ভার থেকে উত্তর পাওয়া যায়নি (কোড ${res.status})।`);
      }
      const json: unknown = await res.json();
      const manifest = validateUpdateManifest(json);
      if (!manifest) {
        throw new Error('version-manifest.json ফাইলের ফরম্যাট সঠিক নয়।');
      }

      if (compareVersions(manifest.version, APP_VERSION) > 0) {
        setUpdateStatus({ kind: 'available', manifest });
      } else {
        setUpdateStatus({ kind: 'up-to-date' });
      }
    } catch (err) {
      setUpdateStatus({
        kind: 'error',
        message:
          err instanceof Error
            ? `আপডেট চেক করা যায়নি: ${err.message}`
            : 'ইন্টারনেট বা ম্যানিফেস্ট URL পরীক্ষা করুন।',
      });
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleSaveShopSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings({
      ...formSettings,
      currencySymbol: formSettings.currencySymbol.trim() || '৳',
      updateManifestUrl: formSettings.updateManifestUrl.trim(),
      githubRepoSlug: formSettings.githubRepoSlug.trim(),
    });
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
          <div className="flex items-start gap-2.5">
            <Smartphone className="h-5 w-5 text-emerald-900 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Android অ্যাপ আপডেট (GitHub Releases)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                বর্তমান ভার্সন: <strong>v{APP_VERSION}</strong> · প্যাকেজ আইডি:{' '}
                <span className="font-mono text-[11px]">{APP_ID}</span>
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-700">
            আপডেট ম্যানিফেস্ট URL (version-manifest.json)
          </label>
          <input
            type="url"
            value={formSettings.updateManifestUrl}
            onChange={(e) =>
              setFormSettings((s) => ({ ...s, updateManifestUrl: e.target.value }))
            }
            placeholder="https://github.com/USERNAME/REPO/releases/latest/download/version-manifest.json"
            className="w-full h-10 px-3 text-xs bg-white border border-slate-200 rounded-lg"
          />
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={checkingUpdate}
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
          </div>
        </div>

        {updateStatus?.kind === 'up-to-date' && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-xs text-emerald-950 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-800 shrink-0" />
            <span>আপনি সর্বশেষ ভার্সন (v{APP_VERSION}) ব্যবহার করছেন।</span>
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
              </div>
              {updateStatus.manifest.releaseNotes && (
                <p className="text-xs text-slate-700 mt-1 whitespace-pre-line">
                  {updateStatus.manifest.releaseNotes}
                </p>
              )}
            </div>
            <div className="text-[11px] text-slate-600">
              নিরাপদ আপডেট: একই Application ID ও Signing Key থাকলে আপনার পুরোনো সব বিক্রয় ও মূল্য অক্ষত থাকবে। তবুও আপডেটের আগে একটি JSON ব্যাকআপ নেওয়ার পরামর্শ দেওয়া হয়।
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={updateStatus.manifest.apkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-950"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                নতুন APK ডাউনলোড ও ইনস্টল করুন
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
    </div>
  );
};
