import { registerSW } from 'virtual:pwa-register';

/**
 * Registers the service worker, which stores every game file on the iPad so
 * the game opens in Airplane Mode. New versions install in the background and
 * apply on the next launch.
 */
export function enableOffline(onReady: (message: string) => void): void {
  if (!('serviceWorker' in navigator)) {
    onReady('Offline play is not supported in this browser.');
    return;
  }
  registerSW({
    immediate: true,
    onOfflineReady() {
      onReady('Ready to play offline.');
    },
    onRegisterError(error: unknown) {
      console.error('Service worker registration failed', error);
    },
  });
}
