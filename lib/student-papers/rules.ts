/**
 * RL06 + NG25 (owner 15/12): papers in a student's file. Pure rules — no database.
 * A paper is a scanned signed contract, a document made in the documents centre, or another paper. Files live in OUR database.
 */
import { bytesMatchType } from '@/lib/staff/hr-rules'

export const PAPER_KINDS = ['SIGNED_CONTRACT', 'ISSUED', 'OTHER'] as const
export type PaperKind = (typeof PAPER_KINDS)[number]
export const PAPER_AR: Record<PaperKind, string> = { SIGNED_CONTRACT: 'العقد الممضي', ISSUED: 'وثيقة من المركز', OTHER: 'ورقة تانية' }
export const PAPER_EN: Record<PaperKind, string> = { SIGNED_CONTRACT: 'Signed contract', ISSUED: 'Issued document', OTHER: 'Other paper' }
export const PAPER_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const
/** a scan from a phone is small; a document made in the centre is a high-quality PDF, so it may be bigger */
export const PAPER_MAX_BYTES = 3 * 1024 * 1024
export const ISSUED_MAX_BYTES = 8 * 1024 * 1024

/** the parent signed the contract himself, so it is shown to the family unless the office says no; anything else starts hidden */
export function defaultFamilyVisible(kind: PaperKind): boolean {
  return kind === 'SIGNED_CONTRACT'
}

export type PaperCheck = { ok: true; kind: PaperKind; title: string; fileName: string; mime: string } | { ok: false; code: string; message: string }

/** Everything the office sends with a file, checked before it is saved. */
export function checkPaper(input: { kind?: string | null; title?: string | null; fileName?: string | null; mime?: string | null; bytes: Uint8Array }): PaperCheck {
  const kind = (PAPER_KINDS as readonly string[]).includes(input.kind ?? '') ? (input.kind as PaperKind) : null
  if (!kind) return { ok: false, code: 'BAD_KIND', message: 'Choose the kind of paper · اختار نوع الورقة' }
  const mime = (input.mime ?? '').split(';')[0].trim().toLowerCase()
  if (!(PAPER_TYPES as readonly string[]).includes(mime)) return { ok: false, code: 'BAD_TYPE', message: 'Only a photo (JPG / PNG / WEBP) or a PDF · صورة (JPG / PNG / WEBP) أو PDF بس' }
  if (!input.bytes.length) return { ok: false, code: 'EMPTY', message: 'The file is empty · الملف فاضي' }
  const max = kind === 'ISSUED' ? ISSUED_MAX_BYTES : PAPER_MAX_BYTES
  if (input.bytes.length > max) return { ok: false, code: 'TOO_BIG', message: `The file must be under ${max / 1024 / 1024} MB · الملف لازم يكون أقل من ${max / 1024 / 1024} ميجا` }
  if (!bytesMatchType(mime, input.bytes)) return { ok: false, code: 'BAD_FILE', message: 'This file is not really a photo or a PDF · الملف ده مش صورة أو PDF بجد' }
  const fileName = (input.fileName ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 200) || (mime === 'application/pdf' ? 'paper.pdf' : 'paper.jpg')
  const title = (input.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 160) || PAPER_AR[kind]
  return { ok: true, kind, title, fileName, mime }
}
