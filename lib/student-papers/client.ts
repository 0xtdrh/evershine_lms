'use client'
/** RL06 + NG25: send a file to a student's papers (raw body + headers, like the staff papers). Shared by the student page and the documents centre. */
import { browserLang, localizeMessage } from '@/lib/i18n/api-messages'
import { L } from '@/lib/i18n/client'

export async function uploadPaper(studentId: string, file: Blob, o: { kind: string; title?: string; fileName: string; familyVisible?: boolean }) {
  const r = await fetch(`/api/students/${encodeURIComponent(studentId)}/papers`, {
    method: 'POST',
    body: file,
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      'x-file-name': encodeURIComponent(o.fileName),
      'x-kind': o.kind,
      'x-title': encodeURIComponent(o.title ?? ''),
      ...(o.familyVisible === undefined ? {} : { 'x-family': o.familyVisible ? '1' : '0' }),
    },
  })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(localizeMessage(j?.error?.message || j?.message || L('Upload failed', 'الرفع فشل'), browserLang()))
  return j?.data
}

export const paperHref = (studentId: string, id: string) => `/api/students/${encodeURIComponent(studentId)}/papers/${encodeURIComponent(id)}`
