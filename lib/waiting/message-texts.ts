/**
 * The waiting list's messages to a family (docs/design-waiting-list.md §5, «الرسايل»): ready templates the team edits in the
 * message templates screen. Subject = the title of the notification. Sending: ./messages.ts.
 */
import type { TemplateInput } from '@/lib/messages/engine'

type Built = TemplateInput & { key: string }
const t = (key: string, nameEn: string, nameAr: string, subjectEn: string, subjectAr: string, bodyEn: string, bodyAr: string): Built =>
  ({ key, nameEn, nameAr, purpose: 'SERVICE', channels: ['NOTIFY'], isActive: true, subjectEn, subjectAr, bodyEn, bodyAr })

export const WAITING_TEMPLATES: Built[] = [
  t('WAIT_JOINED', 'Waiting list: joined', 'قايمة الانتظار: دخل القايمة',
    '{child} is in the waiting list', '{child} في قايمة الانتظار',
    '{course}, {branch}. We tell you as soon as there is a seat. His place and the times that suit you: {link}',
    '{course}، {branch}. هنبلغكم أول ما يكون فيه مكان. الدور والمواعيد اللي تناسبكم: {link}'),
  t('WAIT_NEAR', 'Waiting list: nearly there', 'قايمة الانتظار: قرّبنا',
    'One more child and a new group can start', 'فاضل واحد والجروب الجديد يكمل',
    '{child} is waiting for {course}, {branch}. Do you know a friend who would like to join? Send the link: {link}',
    '{child} مستني {course}، {branch}. تعرفوا صاحب يحب يدخل معاه؟ ابعتوا له الرابط من هنا: {link}'),
  t('WAIT_OFFER', 'Waiting list: a seat is kept', 'قايمة الانتظار: فيه مكان محجوز',
    'A seat for {child} in {group}', 'فيه مكان لـ {child} في {group}',
    'It is kept for you until {when}. Answer on your home page: {link}',
    'محجوز ليك لحد {when}. رد من صفحتك الرئيسية: {link}'),
  t('WAIT_ENDING', 'Waiting list: the seat ends soon', 'قايمة الانتظار: المكان قرّب يروح',
    'The seat for {child} is kept until {when}', 'مكان {child} محجوز لحد {when} بس',
    '{group}. After that it goes to the next family. Answer here: {link}',
    '{group}. بعدها المكان بيروح للعيلة اللي بعدكم. الرد من هنا: {link}'),
]
export type WaitingTemplateKey = 'WAIT_JOINED' | 'WAIT_NEAR' | 'WAIT_OFFER' | 'WAIT_ENDING'
