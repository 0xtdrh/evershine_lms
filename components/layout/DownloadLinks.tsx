'use client'

/**
 * Final test 14/12: an Excel link that the server refused (no permission, an error) replaced the whole screen with raw code text.
 * Every «Excel / export» link inside the dashboard is downloaded in place: a spinner message, then the file or the reason.
 * New export links need nothing: a normal <a href="/api/…?format=xlsx"> is enough.
 */
import { useEffect } from 'react'
import { downloadFrom, isFileLink } from '@/lib/data-exchange/client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

const busy = new Set<string>()

export async function downloadWithMessage(href: string) {
  if (busy.has(href)) return // a double press never starts it twice
  busy.add(href)
  notify.info(L('Preparing the file…', 'بنجهّز الملف…'), { id: href })
  try {
    await downloadFrom(href, 'TechNova')
    notify.success(L('The file is downloaded', 'الملف نزل'), { id: href })
  } catch (e) {
    notify.error((e as Error).message, { id: href })
  } finally { busy.delete(href) }
}

export function DownloadLinks() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return
      const href = (e.target as Element | null)?.closest?.('a[href^="/api/"]')?.getAttribute('href')
      if (!href || !isFileLink(href)) return
      e.preventDefault()
      void downloadWithMessage(href)
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])
  return null
}
