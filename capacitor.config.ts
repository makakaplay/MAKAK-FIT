import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'fit.makak.app',
  appName: 'MAKAK FIT',
  webDir: 'dist',
  backgroundColor: '#0B0D12',
  android: { allowMixedContent: false },
  ios: { contentInset: 'never' },
};

export default config;
