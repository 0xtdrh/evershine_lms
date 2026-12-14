'use client'

import { useEffect } from 'react'
import { notify } from '@/lib/notify'
import { catchInstallOffer } from '@/components/pwa/install'
import { L } from '@/lib/i18n/client'

// step 2 (5/12): keep the browser's «install» offer from the first moment (the «download the app» buttons use it)
if (typeof window !== 'undefined') catchInstallOffer()

export function PWARegister() {
  useEffect(() => {
    // WHY skip in dev: Service workers cache JS chunks with Cache-First strategy.
    // In development, Turbopack regenerates chunks after every code change.
    // Cached stale chunks cause "module factory not available" errors.
    if (process.env.NODE_ENV !== 'production') return;

    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      const registerSW = async () => {
        let swUrl = '/sw.js';

        try {
          const versionResponse = await fetch('/api/version', {
            cache: 'no-store',
            credentials: 'same-origin',
          });
          if (versionResponse.ok) {
            const version = await versionResponse.json() as { buildId?: string | null };
            if (version.buildId) {
              swUrl = `/sw.js?v=${encodeURIComponent(version.buildId)}`;
            }
          }
        } catch {
          // handled below
        }
        // Final test 14/12: without the version (weak net, page left quickly) the worker was registered under a second address, and
        // the next page said «new version» to someone who had just opened the link. The next page registers it properly.
        if (swUrl === '/sw.js') return;

        navigator.serviceWorker
          .register(swUrl, { updateViaCache: 'none' })
          .then((registration) => {
            console.log('[PWA] Service Worker registered with scope:', registration.scope);

            // Listen for service worker updates
            registration.addEventListener('updatefound', () => {
              const newWorker = registration.installing;
              if (newWorker) {
                newWorker.addEventListener('statechange', () => {
                  if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                    // A new service worker version has been installed, inform user to reload
                    const ar = document.documentElement.lang === 'ar'
                    notify.info(ar ? 'فيه نسخة جديدة' : L('New Version Available', 'فيه نسخة جديدة'), {
                      description: ar ? 'السيستم اتحدّث. دوس «تحديث» علشان تشتغل على آخر نسخة.' : 'A new update is ready. Click to refresh.',
                      action: {
                        label: ar ? 'تحديث' : 'Refresh',
                        onClick: () => {
                          window.location.reload();
                        }
                      },
                      duration: 8000
                    });
                  }
                });
              }
            });
          })
          .catch((error) => {
            console.error('[PWA] Service Worker registration failed:', error);
          });
      };

      // Register the service worker on window load
      if (document.readyState === 'complete') {
        void registerSW();
      } else {
        window.addEventListener('load', registerSW);
      }

      // Track connectivity events and alert user dynamically
      const handleOnline = () => {
        notify.success(L('Connection Restored', 'النت رجع'), {
          description: L('You are back online.', 'انت متصل دلوقتي، وكل حاجة شغالة.'),
          duration: 4000
        });
      };

      const handleOffline = () => {
        notify.warning(L('Working Offline', 'مفيش نت'), {
          description: L('You can still open the last pages you saw. Nothing is saved until the internet is back.', 'تقدر تشوف آخر صفحات فتحتها، بس مفيش حاجة هتتحفظ لحد ما النت يرجع.'),
          duration: 6000
        });
      };

      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);

      return () => {
        window.removeEventListener('load', registerSW);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      };
    }
  }, []);

  return null;
}
