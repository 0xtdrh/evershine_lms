/**
 * S1291 (owner 18/12, growth) «send it to a friend» after every nice moment — a certificate, a stamp, a project in the gallery,
 * the month card: the WhatsApp message carries the family's referral link (/signup?ref=<code>) on top of the referral system
 * that already exists (lib/referrals/engine.ts). Pure (tests/share-moments.test.ts). Only the child's FIRST name is used.
 */
export const MOMENTS = ['CERTIFICATE', 'STAMP', 'PROJECT', 'MONTH'] as const
export type Moment = (typeof MOMENTS)[number]

export function momentText(m: Moment, v: { child: string; what?: string | null; code: string | null; origin: string }, ar: boolean): string {
  const first = (v.child || '').trim().split(/\s+/)[0] || (ar ? 'ابني' : 'my child')
  const what = v.what?.trim()
  // S1348: no verb with the child's name (the message said «خد» for a girl too)
  const line = ar
    ? { CERTIFICATE: `شهادة جديدة لـ ${first} من TechNova${what ? `: «${what}»` : ''} 🎓🎉`, STAMP: `ختم جديد لـ ${first} في جواز سفر TechNova${what ? `: «${what}»` : ''} 🛂⭐`, PROJECT: `مشروع ${first}${what ? ` «${what}»` : ''} اتعرض في معرض TechNova 🤖✨`, MONTH: `شوفوا شهر ${first} في TechNova — مليان حاجات جديدة 🚀` }[m]
    : { CERTIFICATE: `${first} earned a certificate${what ? ` «${what}»` : ''} at TechNova 🎓🎉`, STAMP: `${first} got a new TechNova passport stamp${what ? `: «${what}»` : ''} 🛂⭐`, PROJECT: `${first}'s project${what ? ` «${what}»` : ''} is in the TechNova gallery 🤖✨`, MONTH: `${first}'s month at TechNova — so much learned 🚀` }[m]
  const link = `${v.origin}/signup${v.code ? `?ref=${encodeURIComponent(v.code)}` : ''}`
  const invite = ar
    ? (v.code ? `لو حابب ولادك يجرّبوا الروبوتات والبرمجة، سجّل بكودي ${v.code}:` : 'لو حابب ولادك يجرّبوا الروبوتات والبرمجة، سجّل من هنا:')
    : (v.code ? `Want your child to try robotics and coding? Register with my code ${v.code}:` : 'Want your child to try robotics and coding? Register here:')
  return `${line}\n${invite}\n${link}`
}
