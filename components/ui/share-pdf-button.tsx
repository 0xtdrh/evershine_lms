'use client'

/**
 * S1050 (owner 16/12): «شارك على واتساب» next to «نزّل PDF».
 * After a PDF is made, the same file can go out through the phone's own share window (WhatsApp is there).
 * Shown only where the device can share FILES (phones); a desktop browser cannot attach a file to WhatsApp.
 */
import { useEffect, useState } from 'react'
import { Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

export type SharedPdf = { blob: Blob; fileName: string; text?: string }

/** True when this browser can send a PDF file through the share window. */
export function canSharePdf(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function' || typeof File === 'undefined') return false
  try {
    return navigator.canShare({ files: [new File([new Blob(['%PDF'])], 'x.pdf', { type: 'application/pdf' })] })
  } catch {
    return false
  }
}

/** A name a phone accepts: no slashes (a registration number «TN/2026/0035» made «TN/2026/0035-bonafide.pdf», test 16/12), ends in .pdf. */
export function pdfFileName(fileName: string): string {
  const clean = fileName.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'TechNova'
  return clean.toLowerCase().endsWith('.pdf') ? clean : `${clean}.pdf`
}

/** Opens the share window with the file. Closing the window is not an error. */
export async function sharePdf({ blob, fileName, text }: SharedPdf): Promise<void> {
  const name = pdfFileName(fileName)
  const file = new File([blob], name, { type: 'application/pdf' })
  try {
    await navigator.share({ files: [file], title: 'TechNova', ...(text ? { text } : {}) })
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return
    notify.error(L('Could not open sharing — send the downloaded file instead', 'المشاركة ماتفتحتش — ابعت الملف اللي نزل بدلها'))
  }
}

export function SharePdfButton({ pdf, className }: { pdf: SharedPdf | null; className?: string }) {
  const [able, setAble] = useState(false)
  useEffect(() => { setAble(canSharePdf()) }, [])
  if (!able || !pdf) return null
  return (
    <Button type="button" variant="outline" onClick={() => sharePdf(pdf)} data-testid="share-pdf"
      className={`gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50 font-bold ${className ?? ''}`}>
      <Share2 className="h-4 w-4" />
      {L('Share (WhatsApp)', 'شارك (واتساب)')}
    </Button>
  )
}
