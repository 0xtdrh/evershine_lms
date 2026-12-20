/**
 * 9-ب batch 3 (10/12) — certificate designs on the server: read every template as one `TemplateDesign` (old templates —
 * backgroundUrl + fieldLayout — are read as company-wide, English, no back), save with the checks of design.ts (refuses a
 * design that would print wrong, and a second design for the same scope + type), and pick the design of a certificate.
 */

import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import {
  cleanLayout, cleanSide, cleanSignatures, checkDesign, clashes, pickTemplate, LANGS,
  type TemplateDesign, type Lang, type LayoutItem, type TemplateRow, type CertPlace,
} from './design'
import { CertificateError } from './engine'

type Row = { id: string; name: string; backgroundUrl: string; fieldLayout: Prisma.JsonValue; widthPx: number; heightPx: number; design: Prisma.JsonValue | null; isDefault: boolean; isActive: boolean; updatedAt: Date }

const SCOPES = ['COMPANY', 'CAMPUS', 'TRACK', 'COURSE', 'LEVEL'] as const

/** ZG11 test (18/12): an old design (made before the designer) has no place for «in cooperation with <school>» (S1129), so a
 *  partner child's certificate printed without it. Put it small at the bottom middle; it prints only for a partner's child, and
 *  the owner can move it once he saves the design in the designer. */
export function withPartnerLine(layout: LayoutItem[]): LayoutItem[] {
  if (layout.some((i) => i.key === 'partnerLine')) return layout
  return [...layout, { key: 'partnerLine', x: 50, y: 91, size: 1.8, color: '#475569', align: 'center', bold: false }]
}

export function designOf(row: Pick<Row, 'backgroundUrl' | 'fieldLayout' | 'widthPx' | 'heightPx' | 'design'>): TemplateDesign {
  const d = (row.design ?? null) as Record<string, unknown> | null
  if (!d) {
    return {
      language: 'EN', certType: null, scopeType: 'COMPANY', scopeId: null,
      orientation: row.widthPx >= row.heightPx ? 'landscape' : 'portrait', signatures: [],
      front: { backgroundUrl: row.backgroundUrl || null, layout: withPartnerLine(cleanLayout(row.fieldLayout)) }, back: null,
    }
  }
  return cleanDesign(d)
}

export function cleanDesign(d: Record<string, unknown>): TemplateDesign {
  const scopeType = (SCOPES as readonly string[]).includes(String(d.scopeType)) ? (d.scopeType as TemplateDesign['scopeType']) : 'COMPANY'
  return {
    language: LANGS.includes(d.language as Lang) ? (d.language as Lang) : 'AR',
    certType: typeof d.certType === 'string' && d.certType ? d.certType.slice(0, 30) : null,
    scopeType,
    scopeId: scopeType === 'COMPANY' ? null : (typeof d.scopeId === 'string' && d.scopeId ? d.scopeId.slice(0, 40) : null),
    orientation: d.orientation === 'portrait' ? 'portrait' : 'landscape',
    signatures: cleanSignatures(d.signatures),
    front: cleanSide(d.front) ?? { backgroundUrl: null, layout: [] },
    back: d.back ? cleanSide(d.back) : null,
  }
}

export async function listDesigns(includeOff = false) {
  const rows = await prisma.certificateTemplate.findMany({
    where: includeOff ? {} : { isActive: true },
    orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
    select: { id: true, name: true, backgroundUrl: true, fieldLayout: true, widthPx: true, heightPx: true, design: true, isDefault: true, isActive: true, updatedAt: true },
  })
  return rows.map((r) => ({ id: r.id, name: r.name, isDefault: r.isDefault, isActive: r.isActive, updatedAt: r.updatedAt, design: designOf(r) }))
}

export async function saveDesign(userId: string, input: { id?: string; name: string; isDefault?: boolean; design: Record<string, unknown> }) {
  const design = cleanDesign(input.design)
  const name = String(input.name ?? '').trim().slice(0, 120)
  const problems: [string, string][] = []
  if (name.length < 2) problems.push(['Write the design name', 'اكتب اسم التصميم'])
  problems.push(...checkDesign(design))
  const others: TemplateRow[] = (await listDesigns()).map((t) => ({ id: t.id, isDefault: t.isDefault, design: t.design }))
  const clash = clashes(others, design, input.id)
  if (clash) problems.push(['Another design already covers exactly this scope and type — edit it instead', 'فيه تصميم تاني لنفس النطاق والنوع بالظبط — عدّله بدل ما تعمل واحد جديد'])
  if (problems.length) throw new CertificateError('DESIGN', problems.map((p) => p[0]).join(' · '), problems.map((p) => p[1]).join(' · '))
  const data = {
    name, design: design as unknown as Prisma.InputJsonValue,
    backgroundUrl: design.front.backgroundUrl ?? '', fieldLayout: design.front.layout as unknown as Prisma.InputJsonValue,
    widthPx: design.orientation === 'landscape' ? 1600 : 1131, heightPx: design.orientation === 'landscape' ? 1131 : 1600,
  }
  const saved = await prisma.$transaction(async (tx) => {
    if (input.isDefault) await tx.certificateTemplate.updateMany({ where: { isDefault: true }, data: { isDefault: false } })
    return input.id
      ? tx.certificateTemplate.update({ where: { id: input.id }, data: { ...data, ...(input.isDefault != null ? { isDefault: input.isDefault } : {}) }, select: { id: true } })
      : tx.certificateTemplate.create({ data: { ...data, isDefault: !!input.isDefault, createdBy: userId }, select: { id: true } })
  })
  return saved
}

/** The design a certificate prints with (S681: «which design will print»). */
export async function designFor(place: CertPlace) {
  const all = await listDesigns()
  const { template, why } = pickTemplate(all.map((t) => ({ ...t, design: t.design })), place)
  return template ? { id: template.id, name: template.name, design: template.design, why } : { id: null, name: null, design: null, why }
}
