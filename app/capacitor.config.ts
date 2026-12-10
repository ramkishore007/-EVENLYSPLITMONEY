import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Capacitor wraps the same Vite build (dist/) as a native Android and iOS app.
 * For live reload on a device during development, set CAP_SERVER_URL, e.g.
 *   CAP_SERVER_URL=http://192.168.1.20:5174 npx cap run android
 */
const liveReload = process.env.CAP_SERVER_URL;

const config: CapacitorConfig = {
  appId: 'in.evenly.app',
  appName: 'EVENLY',
  webDir: 'dist',
  // Dev only: lets the Android app (served from https://localhost) call an http:// API such as
  // http://10.0.2.2:5000. Set CAP_ALLOW_HTTP_API=true when running `cap sync`. Keep false for release builds.
  android: { allowMixedContent: process.env.CAP_ALLOW_HTTP_API === 'true' },
  ios: { contentInset: 'never' },
  server: liveReload ? { url: liveReload, cleartext: liveReload.startsWith('http:') } : { androidScheme: 'https' },
  plugins: {
    SplashScreen: { launchShowDuration: 800, backgroundColor: '#F8F7F4', showSpinner: false },
    StatusBar: { overlaysWebView: false, backgroundColor: '#F8F7F4', style: 'LIGHT' },
    Keyboard: { resize: 'body' },
    // Native Firebase Phone Auth (needs android/app/google-services.json and ios/App/App/GoogleService-Info.plist)
    FirebaseAuthentication: { skipNativeAuth: false, providers: ['phone'] },
  },
  experimental: {
    ios: {
      spm: {
        swiftToolsVersion: '6.1',
        // avoid the SwiftPM identity collision documented by @capacitor-firebase/authentication
        packageOptions: { '@capacitor-firebase/authentication': { symlink: true } },
        // phone sign-in only → don't link the Google / Facebook sign-in SDKs
        packageTraits: { '@capacitor-firebase/authentication': ['Lite'] },
      },
    },
  },
};

export default config;
