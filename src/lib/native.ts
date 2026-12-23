import { Capacitor, registerPlugin } from '@capacitor/core';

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

interface BoiKhataNativeInterface {
  printHtml(options: PrintHtmlOptions): Promise<{ ok: boolean; jobName?: string }>;
  saveFile(options: SaveFileOptions): Promise<SaveFileResult>;
  shareFile(options: ShareFileOptions): Promise<{ ok: boolean; filename?: string }>;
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
