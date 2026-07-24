import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.lucid.app',
  appName: 'Lucid',
  webDir: 'dist',
  server: {
    cleartext: true,
    androidScheme: 'http'
  },
  plugins: {
    Nodejs: {
      nodeDir: 'nodejs',
      startMode: 'manual'
    },
    CapacitorHttp: {
      enabled: false
    }
  }
};

export default config;
