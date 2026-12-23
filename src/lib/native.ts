import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface PrintHtmlOptions {
  html: string;
  jobName: string;
  paperSize: 'A4' | 'A5' | 'custom';
  orientation: 'portrait' | 'landscape';
  widthMm?: number;
  heightMm?: number;
}

export interface SaveFileOptions {
  filename: string;
  content: string;
  mimeType: string;
  isBase64?: boolean;
}

export interface SaveFileResult {
  ok: boolean;
  filename: string;
  location?: string;
  uri?: string;
  error?: string;
}

export interface ShareFileOptions {
  filename: string;
  content: string;
  mimeType: string;
  isBase64?: boolean;
  title?: string;
}

export interface InstalledAppInfo {
  packageName: string;
  versionName: string;
  versionCode: number;
}

export interface ApkDownloadProgress {
  percent: number;
  receivedBytes: number;
  totalBytes: number;
}

export interface ApkInstallResult {
  ok: boolean;
  needsInstallPermission: boolean;
  filename: string;
}

interface BoiKhataNativeInterface {
  printHtml(options: PrintHtmlOptions): Promise<{ ok: boolean; jobName?: string }>;
  saveFile(options: SaveFileOptions): Promise<SaveFileResult>;
  shareFile(options: ShareFileOptions): Promise<{ ok: boolean; filename?: string }>;
  getAppInfo(): Promise<InstalledAppInfo>;
  fetchTextUrl(options: { url: string }): Promise<{ ok: boolean; status: number; body: string }>;
  downloadAndInstallApk(options: {
    apkUrl: string;
    version: string;
    expectedSha256?: string;
  }): Promise<ApkInstallResult>;
  installDownloadedApk(options: { filename: string }): Promise<ApkInstallResult>;
  addListener(
    eventName: 'apkDownloadProgress',
    listenerFunc: (progress: ApkDownloadProgress) => void
  ): Promise<PluginListenerHandle>;
}

const BoiKhataNative = registerPlugin<BoiKhataNativeInterface>('BoiKhataNative');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function nativePrintHtml(options: PrintHtmlOptions): Promise<{ ok: boolean }> {
  return BoiKhataNative.printHtml(options);
}

export async function nativeSaveFile(options: SaveFileOptions): Promise<SaveFileResult> {
  return BoiKhataNative.saveFile(options);
}

export async function nativeShareFile(
  options: ShareFileOptions
): Promise<{ ok: boolean; filename?: string }> {
  return BoiKhataNative.shareFile(options);
}

export async function nativeGetAppInfo(): Promise<InstalledAppInfo> {
  return BoiKhataNative.getAppInfo();
}

export async function nativeFetchText(url: string): Promise<string> {
  const res = await BoiKhataNative.fetchTextUrl({ url });
  return res.body;
}

export async function nativeDownloadAndInstallApk(options: {
  apkUrl: string;
  version: string;
  expectedSha256?: string;
}): Promise<ApkInstallResult> {
  return BoiKhataNative.downloadAndInstallApk(options);
}

export async function nativeInstallDownloadedApk(filename: string): Promise<ApkInstallResult> {
  return BoiKhataNative.installDownloadedApk({ filename });
}

export async function addApkDownloadProgressListener(
  callback: (progress: ApkDownloadProgress) => void
): Promise<PluginListenerHandle> {
  return BoiKhataNative.addListener('apkDownloadProgress', callback);
}
