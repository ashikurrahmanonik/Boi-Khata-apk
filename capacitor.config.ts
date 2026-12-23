// Capacitor configuration for completely offline Android APK packaging.
// IMPORTANT: Never change appId after the first APK release, or updates will fail to preserve user data.
const capacitorConfig = {
  appId: 'com.boikhata.ledger',
  appName: 'বইখাতা',
  webDir: 'dist',
  bundledWebRuntime: false,
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default capacitorConfig;
