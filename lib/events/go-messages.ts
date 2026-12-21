/** «Continue in a group» (owner 21/12, S1765): the messages to the family — ready templates the team edits in the message templates screen. */
import type { TemplateInput } from '@/lib/messages/engine'

type Built = TemplateInput & { key: string }
const t = (key: string, nameEn: string, nameAr: string, subjectEn: string, subjectAr: string, bodyEn: string, bodyAr: string): Built =>
  ({ key, nameEn, nameAr, purpose: 'SERVICE', channels: ['WHATSAPP', 'NOTIFY'], isActive: true, subjectEn, subjectAr, bodyEn, bodyAr })

export const GO_TEMPLATES: Built[] = [
  t('EVENT_GO_OFFER', 'After a camp: continue in a group', 'بعد المعسكر: كمّل في جروب',
    '{child}: continue what started at «{event}» 🚀', '{child} يكمّل اللي بدأه في «{event}» 🚀',
    'Hello {parent} 👋 thank you for «{event}». {child} can go on learning in a monthly group that suits the age. {offer}\nChoose a time and book with one press: {link}',
    'أهلاً {parent} 👋 شكرًا على «{event}». {child} يقدر يكمّل اللي بدأه في جروب شهري مناسب لسنه. {offer}\nاختاروا الميعاد واحجزوا بضغطة: {link}'),
  t('EVENT_GO_REMIND', 'After a camp: reminder', 'بعد المعسكر: تذكير',
    'The groups for {child} are still open', 'جروبات {child} لسه متاحة',
    'Hello {parent} 👋 a reminder: the groups that suit {child} after «{event}» are still open. {offer}\n{link}',
    'أهلاً {parent} 👋 تذكير: الجروبات المناسبة لـ{child} بعد «{event}» لسه متاحة. {offer}\n{link}'),
]
