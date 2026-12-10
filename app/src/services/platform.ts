/**
 * Platform service – the ONLY place that touches Capacitor plugins. Screens call these
 * functions and get native behaviour on Android/iOS and a web fallback in the browser.
 */
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Clipboard } from '@capacitor/clipboard';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { brand } from '../styles/tokens';

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform() as 'web' | 'android' | 'ios';

/* ── Secure-ish key/value storage for the session token (NOT app data) ── */
export const kv = {
  async get(key: string): Promise<string | null> {
    if (isNative) return (await Preferences.get({ key })).value;
    try { return localStorage.getItem(key); } catch { return null; }
  },
  async set(key: string, value: string): Promise<void> {
    if (isNative) return Preferences.set({ key, value });
    try { localStorage.setItem(key, value); } catch { /* ignore */ }
  },
  async remove(key: string): Promise<void> {
    if (isNative) return Preferences.remove({ key });
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  },
};

/* ── Clipboard ── */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (isNative) {
      await Clipboard.write({ string: text });
      return true;
    }
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/* ── Native share sheet (falls back to Web Share API, then WhatsApp) ── */
export async function shareText({ title, text, url }: { title: string; text: string; url?: string }): Promise<'shared' | 'fallback'> {
  try {
    if (isNative || (await Share.canShare()).value) {
      await Share.share({ title, text, url, dialogTitle: title });
      return 'shared';
    }
  } catch {
    /* user cancelled or unsupported */
  }
  openExternal(`https://wa.me/?text=${encodeURIComponent(url ? `${text} ${url}` : text)}`);
  return 'fallback';
}

/** Open http(s) links in the in-app browser on native; deep links (upi://, whatsapp) via the OS. */
export function openExternal(url: string): void {
  if (isNative && /^https?:/.test(url)) {
    void Browser.open({ url });
    return;
  }
  if (/^https?:/.test(url)) window.open(url, '_blank', 'noopener');
  else window.location.href = url; // upi://, tel:, mailto:
}

/* ── Camera / photo library → File (receipt scan, avatar) ── */
export async function pickPhoto(source: 'camera' | 'library' | 'prompt' = 'prompt'): Promise<File | null> {
  if (!isNative) return null; // web uses a regular <input type="file" capture>
  try {
    const photo = await Camera.getPhoto({
      quality: 80,
      width: 1600,
      resultType: CameraResultType.Uri,
      source: source === 'camera' ? CameraSource.Camera : source === 'library' ? CameraSource.Photos : CameraSource.Prompt,
    });
    if (!photo.webPath) return null;
    const blob = await (await fetch(photo.webPath)).blob();
    const type = photo.format === 'png' ? 'image/png' : 'image/jpeg';
    return new File([blob], `photo-${Date.now()}.${type === 'image/png' ? 'png' : 'jpg'}`, { type });
  } catch {
    return null; // cancelled or permission denied
  }
}

/* ── Haptics ── */
export function tap(style: 'light' | 'medium' = 'light'): void {
  if (isNative) void Haptics.impact({ style: style === 'light' ? ImpactStyle.Light : ImpactStyle.Medium });
}

/* ── Status bar follows the app theme ── */
export async function applyNativeTheme(dark: boolean): Promise<void> {
  if (!isNative) return;
  try {
    await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
    if (platform === 'android') await StatusBar.setBackgroundColor({ color: dark ? brand.darkSurface : brand.cream });
  } catch {
    /* plugin unavailable */
  }
}

export async function hideSplash(): Promise<void> {
  if (isNative) await SplashScreen.hide().catch(() => undefined);
}

/** Android hardware back button → router back, or exit on a root tab */
export function onHardwareBack(handler: () => boolean): () => void {
  if (!isNative) return () => undefined;
  const sub = App.addListener('backButton', () => {
    if (!handler()) void App.exitApp();
  });
  return () => { void sub.then((s) => s.remove()); };
}

/** Deep links (e.g. https://evenly.in/join/xyz opened from WhatsApp) → in-app route */
export function onDeepLink(handler: (path: string) => void): () => void {
  if (!isNative) return () => undefined;
  const sub = App.addListener('appUrlOpen', ({ url }) => {
    try {
      const u = new URL(url);
      handler(u.pathname + u.search);
    } catch {
      /* ignore malformed */
    }
  });
  return () => { void sub.then((s) => s.remove()); };
}

/** Save a Blob as a file: native share sheet (so it can go to Files/Drive) or browser download */
export async function saveFile(blob: Blob, filename: string): Promise<void> {
  if (isNative) {
    const text = await blob.text();
    await Share.share({ title: filename, text, dialogTitle: `Export ${filename}` }).catch(() => undefined);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
