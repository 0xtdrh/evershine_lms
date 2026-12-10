/**
 * S489 (8/12): the old template e-mails (lib/notifications.ts) as built-in message templates — Arabic + English, staff may
 * change the text on the message templates page, every send is in the message log. Never a password or a password rule in
 * an e-mail (the old ones said «your password is your CNIC» — a Pakistani template leftover, removed).
 */
import type { TemplateInput } from './engine'

type Built = TemplateInput & { key: string }
const mail = (key: string, nameEn: string, nameAr: string, subjectEn: string, subjectAr: string, bodyEn: string, bodyAr: string): Built =>
  ({ key, nameEn, nameAr, purpose: 'SERVICE', channels: ['EMAIL'], isActive: true, subjectEn, subjectAr, bodyEn, bodyAr })

export const SYSTEM_EMAILS: Built[] = [
  mail('ADMISSION_RECEIVED', 'Admission: request received', 'التقديم: وصلنا الطلب', 'We got your admission request — TechNova', 'وصلنا طلب التقديم — TechNova',
    'Hello {name},\n\nThank you for choosing TechNova. We got your admission request and our team is reviewing it now. We will contact you soon.\n\nTechNova',
    'أهلاً {name}،\n\nشكرًا إنك اخترت TechNova. وصلنا طلب التقديم وفريقنا بيراجعه دلوقتي، وهنتواصل معاك قريب.\n\nTechNova'),
  mail('ADMISSION_APPROVED', 'Admission: approved', 'التقديم: اتقبل', 'Welcome to TechNova — admission approved', 'أهلاً بيك في TechNova — الطلب اتقبل',
    'Hello {name},\n\nGood news: the admission is approved. Registration number: {reg}.\n\nThe branch will give you the sign-in details for the family portal.\n\n{link}\n\nTechNova',
    'أهلاً {name}،\n\nأخبار حلوة: طلب التقديم اتقبل. رقم القيد: {reg}.\n\nالفرع هيديك بيانات الدخول لبوابة الأسرة.\n\n{link}\n\nTechNova'),
  mail('ADMISSION_DECLINED', 'Admission: not accepted', 'التقديم: ماتقبلش', 'About your admission request — TechNova', 'بخصوص طلب التقديم — TechNova',
    'Hello {name},\n\nWe reviewed your admission request and we cannot go ahead with it this time.{reasonEn}\n\nThank you for your interest in TechNova.',
    'أهلاً {name}،\n\nراجعنا طلب التقديم، وللأسف مش هنقدر نكمّل فيه المرة دي.{reasonAr}\n\nشكرًا لاهتمامك بـ TechNova.'),
  mail('INQUIRY_RECEIVED', 'Website message: received', 'رسالة الموقع: وصلت', 'We got your message — TechNova', 'وصلتنا رسالتك — TechNova',
    'Hello {name},\n\nThank you for writing to TechNova. We got your message and we will answer within 24 hours. If it is urgent, call us or send a WhatsApp.\n\nTechNova',
    'أهلاً {name}،\n\nشكرًا إنك كتبت لـ TechNova. وصلتنا رسالتك وهنرد عليك خلال 24 ساعة. لو الموضوع مستعجل كلّمنا أو ابعت واتساب.\n\nTechNova'),
  mail('INQUIRY_REPLY', 'Website message: our answer', 'رسالة الموقع: ردنا', 'Our answer to your message — TechNova', 'ردنا على رسالتك — TechNova',
    'Hello {name},\n\nThank you for waiting. Our answer:\n\n{reply}\n\nTechNova',
    'أهلاً {name}،\n\nشكرًا إنك استنيت. ردنا:\n\n{reply}\n\nTechNova'),
  mail('STAFF_APP_RECEIVED', 'Job application: received', 'طلب وظيفة: وصل', 'We got your job application — TechNova', 'وصلنا طلب الوظيفة — TechNova',
    'Hello {name},\n\nThank you for wanting to join TechNova. We got your application ({position}) and we will contact you about the next step within 3–5 working days.\n\nTechNova',
    'أهلاً {name}،\n\nشكرًا إنك عايز تنضم لـ TechNova. وصلنا طلبك ({position}) وهنتواصل معاك بخصوص الخطوة الجاية خلال 3–5 أيام عمل.\n\nTechNova'),
  mail('STAFF_APP_APPROVED', 'Job application: accepted', 'طلب وظيفة: اتقبل', 'Welcome to the TechNova team', 'أهلاً بيك في فريق TechNova',
    'Hello {name},\n\nYour application ({position}) is accepted and your account is ready. Employee number: {employeeId}.\n\nThe office will give you the sign-in details; change the password the first time you sign in.\n\n{link}\n\nTechNova',
    'أهلاً {name}،\n\nطلبك ({position}) اتقبل وحسابك جاهز. رقم الموظف: {employeeId}.\n\nالمكتب هيديك بيانات الدخول، وغيّر الباسورد أول مرة تدخل.\n\n{link}\n\nTechNova'),
  mail('STAFF_APP_DECLINED', 'Job application: not accepted', 'طلب وظيفة: ماتقبلش', 'About your job application — TechNova', 'بخصوص طلب الوظيفة — TechNova',
    'Hello {name},\n\nThank you for your interest in TechNova. We cannot go ahead with your application this time.{reasonEn}\n\nYou are welcome to apply again after 90 days.',
    'أهلاً {name}،\n\nشكرًا لاهتمامك بـ TechNova. للأسف مش هنقدر نكمّل في طلبك المرة دي.{reasonAr}\n\nتقدر تقدّم تاني بعد 90 يوم.'),
  mail('STAFF_INTERVIEW', 'Job application: interview', 'طلب وظيفة: ميعاد مقابلة', 'Your interview at TechNova', 'ميعاد المقابلة في TechNova',
    'Hello {name},\n\nYour application is shortlisted. Interview: {when}.{notesEn}\n\nPlease bring your national ID, your certificates, any experience letters and two photos.\nPlace: TechNova, El Kawthar, Hurghada.\n\nTechNova',
    'أهلاً {name}،\n\nطلبك اتقبل للمرحلة الجاية. ميعاد المقابلة: {when}.{notesAr}\n\nهات معاك البطاقة والشهادات وأي شهادات خبرة وصورتين.\nالمكان: TechNova، الكوثر، الغردقة.\n\nTechNova'),
  // to the company inbox (ADMIN_NOTIFICATION_EMAIL)
  mail('ADMIN_NEW_INQUIRY', 'Office: new website message', 'المكتب: رسالة جديدة من الموقع', 'New website message — {name}', 'رسالة جديدة من الموقع — {name}',
    'New website message.\n\nName: {name}\nPhone: {phone}\n\n{message}\n\n{link}', 'رسالة جديدة من الموقع.\n\nالاسم: {name}\nالموبايل: {phone}\n\n{message}\n\n{link}'),
  mail('ADMIN_NEW_ADMISSION', 'Office: new admission request', 'المكتب: طلب تقديم جديد', 'New admission request — {name}', 'طلب تقديم جديد — {name}',
    'New admission request from the website.\n\nStudent: {name}\nLevel: {level}\nRequest: {ref}\n\n{link}', 'طلب تقديم جديد من الموقع.\n\nالطالب: {name}\nالمستوى: {level}\nالطلب: {ref}\n\n{link}'),
  mail('ADMIN_NEW_STAFF_APP', 'Office: new job application', 'المكتب: طلب وظيفة جديد', 'New job application — {name}', 'طلب وظيفة جديد — {name}',
    'New job application.\n\nName: {name}\nPosition: {position}\nRequest: {ref}\n\n{link}', 'طلب وظيفة جديد.\n\nالاسم: {name}\nالوظيفة: {position}\nالطلب: {ref}\n\n{link}'),
]
