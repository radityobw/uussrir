export interface CapacitorConfigPreview {
  appId: string;
  appName: string;
  webDir: string;
  server: {
    androidScheme: 'https';
    cleartext: boolean;
    allowNavigation: string[];
  };
}

const config: CapacitorConfigPreview = {
  appId: 'id.my.uussrir.app',
  appName: 'Meja Kerja Ibu Uus',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
    allowNavigation: ['app.uussrir.my.id', 'files.uussrir.my.id'],
  },
};

export default config;
