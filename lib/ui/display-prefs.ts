/**
 * S356 + S359 (screens, owner 5/12): how the screens look for THIS person on THIS device — saved in localStorage and put on
 * <html> as data attributes before the page paints (the inline script in app/layout.tsx), the CSS lives in app/globals.css.
 * - density: roomy rows for a tablet / normal / compact rows for someone who reads many rows (accountant);
 * - text: bigger letters (every size is in rem, so the whole screen grows — older parents);
 * - contrast: grey text a step darker (light) / lighter (dark).
 * Pure: no React, no DOM except `applyDisplayPrefs`.
 */

export const DENSITIES = ['comfortable', 'normal', 'compact'] as const
export const TEXT_SIZES = ['normal', 'large', 'larger'] as const
export type Density = (typeof DENSITIES)[number]
export type TextSize = (typeof TEXT_SIZES)[number]
export interface DisplayPrefs { density: Density; text: TextSize; contrast: boolean }

export const DEFAULT_PREFS: DisplayPrefs = { density: 'normal', text: 'normal', contrast: false }
export const PREF_KEYS = { density: 'tn_density', text: 'tn_text', contrast: 'tn_contrast' } as const

/** anything unknown falls back to the default (old / edited storage never breaks a screen) */
export function cleanPrefs(raw: { density?: unknown; text?: unknown; contrast?: unknown }): DisplayPrefs {
  return {
    density: (DENSITIES as readonly unknown[]).includes(raw.density) ? raw.density as Density : 'normal',
    text: (TEXT_SIZES as readonly unknown[]).includes(raw.text) ? raw.text as TextSize : 'normal',
    contrast: raw.contrast === true || raw.contrast === '1',
  }
}

/** the attributes put on <html>; the default value = no attribute */
export function prefAttributes(p: DisplayPrefs): Record<'data-density' | 'data-text' | 'data-contrast', string | null> {
  return {
    'data-density': p.density === 'normal' ? null : p.density,
    'data-text': p.text === 'normal' ? null : p.text,
    'data-contrast': p.contrast ? 'more' : null,
  }
}

export function applyDisplayPrefs(p: DisplayPrefs, el: HTMLElement = document.documentElement) {
  for (const [k, v] of Object.entries(prefAttributes(p))) {
    if (v == null) el.removeAttribute(k)
    else el.setAttribute(k, v)
  }
}

export function readDisplayPrefs(): DisplayPrefs {
  try {
    return cleanPrefs({
      density: localStorage.getItem(PREF_KEYS.density),
      text: localStorage.getItem(PREF_KEYS.text),
      contrast: localStorage.getItem(PREF_KEYS.contrast),
    })
  } catch { return DEFAULT_PREFS }
}

export function saveDisplayPrefs(p: DisplayPrefs) {
  try {
    localStorage.setItem(PREF_KEYS.density, p.density)
    localStorage.setItem(PREF_KEYS.text, p.text)
    localStorage.setItem(PREF_KEYS.contrast, p.contrast ? '1' : '0')
  } catch { /* private window */ }
  applyDisplayPrefs(p)
}

/** the same rules as a tiny script for <head> (runs before React; keep in step with cleanPrefs) */
export const DISPLAY_PREFS_SCRIPT =
  "try{var d=document.documentElement,s=localStorage,a=s.getItem('tn_density'),t=s.getItem('tn_text');" +
  "if(a==='comfortable'||a==='compact')d.setAttribute('data-density',a);" +
  "if(t==='large'||t==='larger')d.setAttribute('data-text',t);" +
  "if(s.getItem('tn_contrast')==='1')d.setAttribute('data-contrast','more')}catch(e){}"
