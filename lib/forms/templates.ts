/**
 * Item 6 batch 6-1 (owner 1/12 «خليها قوالب اكتر»): ready forms. A template = title + intro + fields + settings + actions;
 * the builder copies it and the person changes anything. Every template passes formInputSchema (tests/forms-rules.test.ts).
 */
import type { FormAction, FormField, FormGoal, FormSettings } from './rules'
import { defaultAccountFor } from './rules'

type Tpl = {
  key: string
  group: 'JOIN' | 'EVENTS' | 'CURRENT' | 'ORG' | 'INSIDE'
  icon: string
  titleEn: string; titleAr: string
  introEn?: string; introAr?: string
  goal: FormGoal
  fields: FormField[]
  settings?: Partial<FormSettings>
  actions?: FormAction[]
}

// small builders (the ids stay readable in exports)
const id = (k: string) => k
const f = (type: FormField['type'], key: string, en: string, ar: string, extra: Partial<FormField> = {}): FormField =>
  ({ id: id(key), type, labelEn: en, labelAr: ar, required: false, step: 1, ...extra }) as FormField
const opts = (...xs: [string, string, string][]) => xs.map(([oid, en, ar]) => ({ id: oid, labelEn: en, labelAr: ar }))
const contact = (step = 1) => f('CONTACT', 'contact', 'Your name and mobile', 'اسمك ورقم موبايلك', { required: true, step })
const children = (step = 1, required = true) => f('CHILDREN', 'children', 'The children', 'الأطفال', { required, step, maxItems: 6 })
const consent = (step: number) => f('CONSENT', 'consent', 'I agree to the privacy policy', 'موافق على سياسة الخصوصية', { required: true, step, link: '/policies' })
const notifyStaff: FormAction = { kind: 'NOTIFY', roles: ['ADMIN', 'BRANCH_MANAGER', 'SECRETARY'] }
const when = f('SINGLE', 'when', 'Best time for you', 'المعاد المناسب ليك', {
  step: 2, options: opts(['morning', 'Morning', 'الصبح'], ['afternoon', 'Afternoon', 'بعد الضهر'], ['evening', 'Evening', 'بالليل'], ['weekend', 'Weekend', 'الويك إند']),
})
const way = f('SINGLE', 'way', 'How do you prefer to learn?', 'تحب الدراسة تبقى إزاي؟', {
  step: 2, options: opts(['branch', 'At a branch', 'في الفرع'], ['online', 'Online', 'أونلاين'], ['one', 'One-to-One', 'One-to-One'], ['recorded', 'Recorded course', 'كورس مسجّل']),
})
const rating = (key: string, en: string, ar: string, step = 1) => f('RATING', key, en, ar, { required: true, step })

export const TEMPLATES: Tpl[] = [
  // ── joining ──
  { key: 'INTEREST', group: 'JOIN', icon: '🙋', goal: 'INTEREST', titleEn: 'I want to register my child', titleAr: 'عايز أسجّل ابني',
    introEn: 'Tell us about your child and we will call you with the right course.', introAr: 'قولنا عن ابنك وهنكلّمك بالكورس المناسب.',
    fields: [contact(1), children(1), f('REF', 'track', 'Which track interests you?', 'مهتم بأنهي مسار؟', { step: 2, refKind: 'TRACK' }), way, when, f('REF', 'branch', 'Nearest branch', 'أقرب فرع', { step: 2, refKind: 'CAMPUS' }), consent(2)],
    actions: [notifyStaff, { kind: 'ASSIGN' }] },
  { key: 'REGISTER', group: 'JOIN', icon: '📝', goal: 'REGISTER', titleEn: 'Course registration', titleAr: 'التسجيل في كورس',
    fields: [contact(1), children(1), f('REF', 'level', 'The course', 'الكورس', { step: 2, refKind: 'LEVEL', required: true }), way, consent(2)],
    actions: [notifyStaff, { kind: 'ASSIGN' }] },
  { key: 'TRACK_TEST', group: 'JOIN', icon: '🧭', goal: 'INTEREST', titleEn: 'Which track suits your child?', titleAr: 'ابنك يناسبه أنهي مسار؟',
    introEn: 'A few easy questions (the full test comes with the curriculum update).', introAr: 'أسئلة سهلة (الاختبار الكامل جاي مع تحديث المنهج).',
    fields: [contact(1), children(1), f('MULTI', 'likes', 'What does your child like doing?', 'ابنك بيحب يعمل إيه؟', { step: 2, required: true,
      options: opts(['build', 'Building things', 'يبني حاجات'], ['games', 'Video games', 'ألعاب الفيديو'], ['draw', 'Drawing / design', 'الرسم والتصميم'], ['fix', 'Opening devices', 'يفك الأجهزة'], ['math', 'Puzzles and maths', 'الألغاز والرياضة']) }),
      f('YES_NO', 'before', 'Did your child learn programming before?', 'ابنك اتعلم برمجة قبل كده؟', { step: 2 }), consent(2)],
    actions: [notifyStaff] },
  { key: 'PLACEMENT', group: 'JOIN', icon: '🎯', goal: 'INTEREST', titleEn: 'Placement — where does your child start?', titleAr: 'تحديد المستوى — ابنك يبدأ منين؟',
    introEn: 'For children who learned before (the full test comes with the curriculum update).', introAr: 'للي اتعلم قبل كده (الاختبار الكامل جاي مع تحديث المنهج).',
    fields: [contact(1), children(1), f('REF', 'track', 'The track', 'المسار', { step: 2, refKind: 'TRACK', required: true }), f('LONG_TEXT', 'learned', 'What did your child learn before, and where?', 'ابنك اتعلم إيه قبل كده وفين؟', { step: 2 }), consent(2)],
    actions: [notifyStaff] },
  { key: 'ONLINE', group: 'JOIN', icon: '💻', goal: 'INTEREST', titleEn: 'Online or One-to-One request', titleAr: 'طلب أونلاين أو One-to-One',
    fields: [contact(1), children(1), f('SINGLE', 'kind', 'Which one?', 'أنهي واحد؟', { step: 2, required: true, options: opts(['online', 'Online group', 'جروب أونلاين'], ['one', 'One-to-One', 'One-to-One']) }), f('SHORT_TEXT', 'city', 'City / country', 'المدينة / البلد', { step: 2 }), when, consent(2)],
    actions: [notifyStaff, { kind: 'ASSIGN' }] },
  { key: 'RECORDED', group: 'JOIN', icon: '🎬', goal: 'INTEREST', titleEn: 'Recorded course request', titleAr: 'طلب كورس مسجّل',
    fields: [contact(1), children(1), f('REF', 'level', 'The course', 'الكورس', { step: 1, refKind: 'LEVEL' }), consent(1)], actions: [notifyStaff] },
  { key: 'GIFT', group: 'JOIN', icon: '🎁', goal: 'INTEREST', titleEn: 'Open the free gift course', titleAr: 'افتح الكورس الهدية المجاني',
    fields: [contact(1), children(1), consent(1)], actions: [notifyStaff], settings: { theme: 'KIDS' } },
  { key: 'CONSULT', group: 'JOIN', icon: '💬', goal: 'MEETING', titleEn: 'Free 15-minute consultation', titleAr: 'استشارة مجانية 15 دقيقة',
    fields: [contact(1), f('SINGLE', 'about', 'About what?', 'عن إيه؟', { step: 1, options: opts(['start', 'Where to start', 'نبدأ منين'], ['next', 'What comes next', 'نكمّل إزاي'], ['career', 'A career in tech', 'شغل في التكنولوجيا']) }), when, consent(2)],
    settings: { account: 'NONE' }, actions: [notifyStaff, { kind: 'ASSIGN' }] },
  // ── events ──
  { key: 'WORKSHOP', group: 'EVENTS', icon: '🛠️', goal: 'EVENT', titleEn: 'Workshop registration', titleAr: 'التسجيل في ورشة',
    fields: [contact(1), children(1), f('LONG_TEXT', 'notes', 'Anything we should know?', 'حاجة لازم نعرفها؟', { step: 2 }), consent(2)], settings: { maxResponses: 30 }, actions: [notifyStaff] },
  { key: 'CAMP', group: 'EVENTS', icon: '🏕️', goal: 'EVENT', titleEn: 'Holiday camp', titleAr: 'كامب الإجازة',
    fields: [contact(1), children(1), f('SINGLE', 'week', 'Which week?', 'أنهي أسبوع؟', { step: 2, required: true, options: opts(['w1', 'Week 1', 'الأسبوع الأول'], ['w2', 'Week 2', 'الأسبوع التاني']) }), f('YES_NO', 'pickup', 'Need a ride?', 'محتاجين مواصلة؟', { step: 2 }), consent(2)], actions: [notifyStaff] },
  { key: 'COMPETITION', group: 'EVENTS', icon: '🏆', goal: 'COMPETITION', titleEn: 'Competition entry', titleAr: 'الاشتراك في مسابقة',
    introEn: 'Team entries come with the events system.', introAr: 'تسجيل الفرق جاي مع نظام الفعاليات.',
    fields: [contact(1), children(1), f('SHORT_TEXT', 'project', 'Project name', 'اسم المشروع', { step: 2 }), f('LONG_TEXT', 'idea', 'The idea in two lines', 'الفكرة في سطرين', { step: 2 }), consent(2)], actions: [notifyStaff] },
  { key: 'EXHIBITION', group: 'EVENTS', icon: '🖼️', goal: 'EVENT', titleEn: 'Project exhibition', titleAr: 'معرض المشاريع',
    fields: [contact(1), children(1), f('SHORT_TEXT', 'project', 'Project name', 'اسم المشروع', { step: 2, required: true }), consent(2)], actions: [notifyStaff] },
  { key: 'OPEN_DAY', group: 'EVENTS', icon: '🚪', goal: 'EVENT', titleEn: 'Open day', titleAr: 'اليوم المفتوح',
    fields: [contact(1), f('NUMBER', 'count', 'How many children are coming?', 'جايين كام طفل؟', { step: 1, min: 1, max: 6, required: true }), consent(1)], actions: [notifyStaff] },
  { key: 'TRIP', group: 'EVENTS', icon: '🚌', goal: 'CONSENT', titleEn: 'Trip registration and consent', titleAr: 'التسجيل والموافقة على الرحلة',
    fields: [children(1), f('CONSENT', 'trip_ok', 'I agree that my child goes on the trip', 'موافق إن ابني يطلع الرحلة', { step: 1, required: true }), f('SHORT_TEXT', 'emergency', 'Emergency mobile', 'موبايل للطوارئ', { step: 1, required: true })],
    settings: { audience: ['PARENT'] }, actions: [notifyStaff] },
  // ── our families ──
  { key: 'RENEWAL', group: 'CURRENT', icon: '🔁', goal: 'RENEWAL', titleEn: 'Next month', titleAr: 'الشهر الجاي',
    fields: [children(1), f('SINGLE', 'continue', 'Is your child continuing next month?', 'ابنك مكمّل الشهر الجاي؟', { step: 1, required: true, options: opts(['yes', 'Yes', 'أيوه'], ['no', 'No', 'لأ'], ['maybe', 'Not sure yet', 'لسه مش متأكد']) })],
    settings: { audience: ['PARENT'] }, actions: [notifyStaff] },
  { key: 'TIME_CHOICE', group: 'CURRENT', icon: '🕓', goal: 'SURVEY', titleEn: 'Choose a time for the new group', titleAr: 'اختار ميعاد الجروب الجديد',
    fields: [f('SINGLE', 'slot', 'Which time suits you?', 'أنهي ميعاد يناسبك؟', { step: 1, required: true, options: opts(['a', 'Sat & Mon 4 pm', 'السبت والاتنين 4م'], ['b', 'Sun & Tue 5 pm', 'الحد والتلات 5م'], ['c', 'Fri 11 am', 'الجمعة 11ص']) })],
    settings: { audience: ['PARENT'] } },
  { key: 'SATISFACTION', group: 'CURRENT', icon: '😊', goal: 'SURVEY', titleEn: 'How happy are you with TechNova?', titleAr: 'مبسوط من TechNova؟',
    fields: [rating('overall', 'Overall', 'بشكل عام'), rating('instructor', 'The instructor', 'المدرب'), f('LONG_TEXT', 'better', 'What should we do better?', 'نعمل إيه أحسن؟', { step: 1 })], settings: { audience: ['PARENT'] } },
  { key: 'INSTRUCTOR_RATING', group: 'CURRENT', icon: '⭐', goal: 'SURVEY', titleEn: 'Rate the instructor', titleAr: 'قيّم المدرب',
    fields: [rating('explains', 'Explains clearly', 'بيشرح بوضوح'), rating('patience', 'Patient with the children', 'صبور مع الأطفال'), rating('time', 'On time', 'ملتزم بالمعاد'), f('LONG_TEXT', 'note', 'A note', 'ملاحظة', { step: 1 })], settings: { audience: ['PARENT', 'STUDENT'] } },
  { key: 'SCHOLARSHIP', group: 'CURRENT', icon: '🎓', goal: 'SCHOLARSHIP', titleEn: 'Scholarship or instalments request', titleAr: 'طلب منحة أو تقسيط',
    fields: [contact(1), children(1), f('SINGLE', 'need', 'What do you need?', 'محتاج إيه؟', { step: 2, required: true, options: opts(['scholarship', 'A scholarship / discount', 'منحة أو خصم'], ['instalments', 'Instalments', 'تقسيط']) }), f('LONG_TEXT', 'why', 'Tell us more', 'احكيلنا أكتر', { step: 2, required: true }), consent(2)],
    actions: [{ kind: 'APPROVAL' }, notifyStaff] },
  // owner 9/12: photo consent lives only inside the privacy policy — no photo form template
  { key: 'TRIP_CONSENT', group: 'CURRENT', icon: '🚌', goal: 'CONSENT', titleEn: 'Trip / outside activity consent', titleAr: 'موافقة على رحلة أو نشاط برّه',
    fields: [children(1), f('SINGLE', 'go', 'May your child join?', 'ابنك يقدر يشارك؟', { step: 1, required: true, options: opts(['yes', 'Yes', 'أيوه'], ['ask', 'I want more details', 'عايز أعرف تفاصيل أكتر'], ['no', 'No', 'لأ']) })], settings: { audience: ['PARENT'] } },
  { key: 'UPDATE_DATA', group: 'CURRENT', icon: '✏️', goal: 'UPDATE', titleEn: 'Update your data', titleAr: 'حدّث بياناتك',
    fields: [children(1), f('SHORT_TEXT', 'school', 'School', 'المدرسة', { step: 1 }), f('PHONE', 'phone2', 'Another mobile', 'موبايل تاني', { step: 1 }), f('LONG_TEXT', 'health', 'Health notes', 'ملاحظات صحية', { step: 1, sensitive: true })], settings: { audience: ['PARENT'] } },
  { key: 'MEETING', group: 'CURRENT', icon: '🤝', goal: 'MEETING', titleEn: 'Meet the instructor or the manager', titleAr: 'مقابلة مع المدرب أو المدير',
    fields: [children(1), f('SINGLE', 'with', 'With whom?', 'مع مين؟', { step: 1, required: true, options: opts(['instructor', 'The instructor', 'المدرب'], ['manager', 'The branch manager', 'مدير الفرع']) }), when], settings: { audience: ['PARENT'] }, actions: [notifyStaff, { kind: 'ASSIGN' }] },
  { key: 'RSVP', group: 'CURRENT', icon: '✅', goal: 'EVENT', titleEn: 'Are you coming?', titleAr: 'هتيجي؟',
    fields: [f('SINGLE', 'coming', 'Coming?', 'جاي؟', { step: 1, required: true, options: opts(['yes', 'Yes', 'أيوه'], ['no', 'No', 'لأ'], ['maybe', 'Maybe', 'يمكن']) }), f('NUMBER', 'count', 'How many people?', 'كام فرد؟', { step: 1, min: 1, max: 10 })], settings: { audience: ['PARENT'] } },
  // ── organisations and others ──
  { key: 'SCHOOL', group: 'ORG', icon: '🏫', goal: 'ORG', titleEn: 'A programme for your school', titleAr: 'برنامج لمدرستك',
    fields: [f('SHORT_TEXT', 'org', 'School name', 'اسم المدرسة', { step: 1, required: true }), contact(1), f('NUMBER', 'students', 'About how many students?', 'عدد الطلاب تقريبًا', { step: 2 }), f('MULTI', 'grades', 'Which stages?', 'أنهي مراحل؟', { step: 2, options: opts(['kg', 'KG', 'KG'], ['primary', 'Primary', 'ابتدائي'], ['prep', 'Preparatory', 'إعدادي'], ['secondary', 'Secondary', 'ثانوي']) }), consent(2)],
    actions: [notifyStaff, { kind: 'ASSIGN' }] },
  { key: 'PARTNER', group: 'ORG', icon: '🤝', goal: 'ORG', titleEn: 'Become a partner', titleAr: 'عايز تبقى شريك',
    fields: [f('SHORT_TEXT', 'org', 'Place / company name', 'اسم المكان أو الشركة', { step: 1, required: true }), contact(1), f('SHORT_TEXT', 'city', 'City', 'المدينة', { step: 1 }), f('LONG_TEXT', 'idea', 'What do you have in mind?', 'في دماغك إيه؟', { step: 2 }), consent(2)], actions: [notifyStaff] },
  { key: 'COMPANY', group: 'ORG', icon: '🏢', goal: 'ORG', titleEn: 'Places for your employees’ children', titleAr: 'أماكن لأولاد موظفينك',
    fields: [f('SHORT_TEXT', 'org', 'Company name', 'اسم الشركة', { step: 1, required: true }), contact(1), f('NUMBER', 'places', 'About how many places?', 'عدد الأماكن تقريبًا', { step: 1 }), consent(1)], actions: [notifyStaff] },
  { key: 'DEMAND', group: 'ORG', icon: '📍', goal: 'DEMAND', titleEn: 'Open TechNova near us', titleAr: 'افتحوا TechNova عندنا',
    fields: [contact(1), f('SHORT_TEXT', 'city', 'City / area', 'المدينة / المنطقة', { step: 1, required: true }), f('NUMBER', 'kids', 'How many children would join?', 'كام طفل هيشترك؟', { step: 1 }), consent(1)] },
  { key: 'NEWSLETTER', group: 'ORG', icon: '📰', goal: 'NEWSLETTER', titleEn: 'News and offers', titleAr: 'الأخبار والعروض',
    fields: [f('SHORT_TEXT', 'name', 'Your name', 'اسمك', { step: 1, required: true }), f('PHONE', 'phone', 'Mobile (WhatsApp)', 'موبايل (واتساب)', { step: 1, required: true }), f('CONSENT', 'marketing', 'I agree to get news and offers', 'موافق يوصلني أخبار وعروض', { step: 1, required: true })] },
  { key: 'PRODUCT', group: 'ORG', icon: '📦', goal: 'PRODUCT', titleEn: 'Order a kit or a product', titleAr: 'اطلب كيت أو منتج',
    fields: [contact(1), f('SHORT_TEXT', 'item', 'What do you want?', 'عايز إيه؟', { step: 1, required: true }), f('NUMBER', 'qty', 'Quantity', 'العدد', { step: 1, min: 1, max: 100 }), f('LONG_TEXT', 'address', 'Delivery address', 'عنوان التوصيل', { step: 2 }), consent(2)], actions: [notifyStaff] },
  { key: 'CONTACT', group: 'ORG', icon: '✉️', goal: 'CONTACT', titleEn: 'Contact us', titleAr: 'تواصل معانا',
    fields: [f('SHORT_TEXT', 'name', 'Your name', 'اسمك', { step: 1, required: true }), f('PHONE', 'phone', 'Mobile', 'الموبايل', { step: 1, required: true }), f('EMAIL', 'email', 'E-mail', 'الإيميل', { step: 1 }), f('LONG_TEXT', 'message', 'Your message', 'رسالتك', { step: 1, required: true })], actions: [notifyStaff] },
  { key: 'COMPLAINT', group: 'ORG', icon: '📣', goal: 'COMPLAINT', titleEn: 'A complaint or a suggestion', titleAr: 'شكوى أو اقتراح',
    fields: [f('SHORT_TEXT', 'name', 'Your name', 'اسمك', { step: 1, required: true }), f('PHONE', 'phone', 'Mobile', 'الموبايل', { step: 1, required: true }), f('LONG_TEXT', 'message', 'Tell us', 'احكيلنا', { step: 1, required: true })], actions: [notifyStaff] },
  { key: 'JOB', group: 'ORG', icon: '💼', goal: 'JOB', titleEn: 'Work with us', titleAr: 'اشتغل معانا',
    fields: [f('SHORT_TEXT', 'name', 'Full name', 'الاسم بالكامل', { step: 1, required: true }), f('PHONE', 'phone', 'Mobile', 'الموبايل', { step: 1, required: true }), f('SINGLE', 'role', 'The job', 'الوظيفة', { step: 1, options: opts(['instructor', 'Instructor', 'مدرب'], ['volunteer', 'Volunteer', 'متطوّع'], ['office', 'Office work', 'شغل إداري']) }), f('LONG_TEXT', 'about', 'About you', 'عرّفنا بنفسك', { step: 2 }), consent(2)], actions: [notifyStaff] },
  // ── inside TechNova ──
  { key: 'SCHOOL_VISIT', group: 'INSIDE', icon: '🗒️', goal: 'INTERNAL', titleEn: 'School visit report', titleAr: 'تقرير زيارة مدرسة',
    fields: [f('SHORT_TEXT', 'school', 'School', 'المدرسة', { step: 1, required: true }), f('DATE', 'date', 'Date', 'التاريخ', { step: 1, required: true }), f('LONG_TEXT', 'result', 'What happened', 'إيه اللي حصل', { step: 1, required: true })], settings: { audience: ['STAFF'] } },
  { key: 'INCIDENT', group: 'INSIDE', icon: '⚠️', goal: 'INTERNAL', titleEn: 'Incident or broken device', titleAr: 'حادثة أو جهاز عطلان',
    fields: [f('REF', 'branch', 'Branch', 'الفرع', { step: 1, refKind: 'CAMPUS', required: true }), f('LONG_TEXT', 'what', 'What happened', 'إيه اللي حصل', { step: 1, required: true })], settings: { audience: ['STAFF'] }, actions: [notifyStaff] },
  { key: 'STUDENT_NOTE', group: 'INSIDE', icon: '🧑‍🏫', goal: 'INTERNAL', titleEn: 'Instructor note on a student', titleAr: 'ملاحظة المدرب عن طالب',
    fields: [f('SHORT_TEXT', 'student', 'Student (name or registration no.)', 'الطالب (الاسم أو رقم القيد)', { step: 1, required: true }), f('LONG_TEXT', 'note', 'The note', 'الملاحظة', { step: 1, required: true })], settings: { audience: ['TEACHER', 'STAFF'] } },
]

export const TEMPLATE_GROUPS: Record<Tpl['group'], [string, string]> = {
  JOIN: ['Joining', 'التسجيل والدخول'], EVENTS: ['Events', 'الفعاليات'], CURRENT: ['Our families', 'لعيلاتنا'], ORG: ['Schools, companies and others', 'مدارس وشركات وغيرهم'], INSIDE: ['Inside TechNova', 'جوه TechNova'],
}

/** A template ready for the builder (account follows the goal unless the template says otherwise). */
export function fromTemplate(key: string) {
  const t = TEMPLATES.find((x) => x.key === key)
  if (!t) return null
  return {
    template: t.key, titleEn: t.titleEn, titleAr: t.titleAr, introEn: t.introEn ?? null, introAr: t.introAr ?? null,
    fields: t.fields,
    settings: { goal: t.goal, account: defaultAccountFor(t.goal), audience: ['PUBLIC'], link: null, opensAt: null, closesAt: null, maxResponses: null, onePer: 'NONE', theme: 'PARENTS', thanksEn: 'Thank you! We will contact you soon.', thanksAr: 'شكرًا! هنتواصل معاك قريب.', editUntil: null, ...t.settings } as FormSettings,
    actions: t.actions ?? [],
  }
}
