import { Capacitor } from '@capacitor/core';

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || Capacitor.isNativePlatform()) return;
  const register = () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
      // PWA cache is optional. The app must keep working without it.
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

type InstallEvent = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> };
let prompt: InstallEvent | null = null;

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  prompt = event as InstallEvent;
});
window.addEventListener('appinstalled', () => { prompt = null; });

export function canOfferInstallation() {
  return !Capacitor.isNativePlatform() && !('__TAURI_INTERNALS__' in window)
    && !matchMedia('(display-mode: standalone)').matches && !('standalone' in navigator && navigator.standalone);
}

export async function offerInstallation() {
  if (!prompt) return false;
  const current = prompt;
  prompt = null;
  try {
    await current.prompt();
    return true;
  } catch { return false; }
}
