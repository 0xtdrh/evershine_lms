'use client'
/**
 * Step 2 (owner 5/12): the browser's «install» offer is caught as early as possible (PWARegister) and kept here,
 * so any «download the app» button can open it later. iPhone has no such offer: those buttons show the steps instead.
 */
type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let saved: Prompt | null = null
const listeners = new Set<() => void>()

export function catchInstallOffer() {
  if (typeof window === 'undefined') return
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); saved = e as Prompt; listeners.forEach((f) => f()) })
  window.addEventListener('appinstalled', () => { saved = null; listeners.forEach((f) => f()) })
}
export const onInstallChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const canOfferInstall = () => !!saved
export async function offerInstall(): Promise<boolean> {
  if (!saved) return false
  await saved.prompt()
  const r = await saved.userChoice.catch(() => ({ outcome: 'dismissed' as const }))
  saved = null
  listeners.forEach((f) => f())
  return r.outcome === 'accepted'
}
export const isInstalled = () => typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true)
export const isIPhone = () => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent)
export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

export function keyBytes(base64: string) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}
