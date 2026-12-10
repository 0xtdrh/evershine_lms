/**
 * S712 (owner 11/12): LinkedIn «Add licence or certification» link for a certificate (an older student or an instructor).
 * Pure; LinkedIn fills the form from the link and the person confirms on LinkedIn.
 */
export function linkedInAddUrl(c: { title: string; number: string; issuedDate: string; proofUrl?: string | null }): string {
  const d = new Date(c.issuedDate)
  const q = new URLSearchParams({
    startTask: 'CERTIFICATION_NAME', name: c.title.slice(0, 200), organizationName: 'TechNova',
    issueYear: String(d.getUTCFullYear()), issueMonth: String(d.getUTCMonth() + 1), certId: c.number,
  })
  if (c.proofUrl) q.set('certUrl', c.proofUrl)
  return `https://www.linkedin.com/profile/add?${q.toString()}`
}
