import type { CapacitorConfig } from '@capacitor/cli';

// Capacitor configuration for completely offline Android APK packaging.
// IMPORTANT: Never change appId after the first APK release, or updates will fail to preserve user data.
const config: CapacitorConfig = {
  appId: 'com.boikhata.ledger',
  appName: 'বইখাতা',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
