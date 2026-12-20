/** S1331: the guest passport's messages to a family — ready templates the team edits in the message templates screen. */
import type { TemplateInput } from '@/lib/messages/engine'

type Built = TemplateInput & { key: string }
const t = (key: string, nameEn: string, nameAr: string, subjectEn: string, subjectAr: string, bodyEn: string, bodyAr: string): Built =>
  ({ key, nameEn, nameAr, purpose: 'SERVICE', channels: ['WHATSAPP', 'NOTIFY'], isActive: true, subjectEn, subjectAr, bodyEn, bodyAr })

export const GUEST_TEMPLATES: Built[] = [
  t('GUEST_PASSPORT_READY', 'Event guest: the passport is ready', 'ضيف الفعالية: الباسبور جاهز',
    '{child}: the TechNova passport is ready 🎉', 'باسبور {child} في TechNova جاهز 🎉',
    'Hello {parent} 👋 thank you for coming to «{event}». The TechNova passport of {child} is ready: the stamp, the certificate and a gift to go on learning at home 🎁\n{link}',
    'أهلاً {parent} 👋 شكرًا إنكم جيتوا «{event}». باسبور {child} في TechNova جاهز: الختم والشهادة، ومعاهم هدية يكمّل بيها التعلّم من البيت 🎁\n{link}'),
  t('GUEST_THANKS', 'Event: thank you to our own families', 'الفعالية: شكر لعيلات طلابنا',
    'What {child} did at «{event}»', '{child} عمل إيه في «{event}»',
    'Hello {parent} 👋 thank you for coming to «{event}». Here is what {child} did there — share it with your friends:\n{link}',
    'أهلاً {parent} 👋 شكرًا إنكم جيتوا «{event}». دي صفحة {child} واللي عمله هناك — شاركوها مع صحابكم:\n{link}'),
  t('GUEST_REMIND', 'Event guest: the gift is waiting', 'ضيف الفعالية: الهدية لسه مستنية',
    'The gift of {child} is still waiting 🎁', 'هدية {child} لسه مستنياه 🎁',
    'Hello {parent} 👋 the gift of {child} from TechNova is still waiting: a short video to go on with what he started at «{event}».\n{link}',
    'أهلاً {parent} 👋 هدية {child} من TechNova لسه مستنية: فيديو قصير يكمّل اللي بدأه في «{event}».\n{link}'),
  t('GUEST_GIFT_DONE', 'Event guest: the gift is finished', 'ضيف الفعالية: خلّص الهدية',
    '{child} finished the gift 🎉', '{child} خلّص الهدية 🎉',
    'Well done {child}! 🎉 {codeEn}We will call you about the next step. The passport: {link}',
    'برافو {child}! 🎉 {codeAr}هنكلّمكم عن الخطوة الجاية. الباسبور: {link}'),
]
export type GuestTemplateKey = 'GUEST_PASSPORT_READY' | 'GUEST_THANKS' | 'GUEST_REMIND' | 'GUEST_GIFT_DONE'
