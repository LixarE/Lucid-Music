import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.lucid.app',
  appName: 'lucid',
  webDir: 'dist',
  server: {
    cleartext: true
  }
};

export default config;
