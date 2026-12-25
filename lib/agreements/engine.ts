/**
 * Agreements (docs/plan-learning-platform.md §16–17).
 *  - The admin writes each agreement (AR / EN) for an audience: PARENT, STUDENT or STAFF.
 *  - Editing the title or the text publishes a NEW VERSION; everyone must accept it again (after an optional grace
 *    period during which a previous acceptance still counts).
 *  - Mandatory, active agreements block the portal until accepted (AgreementsGate).
 *  - Proof: who, which version, when, IP and device (AgreementAcceptance).
 *  - Media consent is ONE mandatory text (no per-child choice). Step 8 (owner 8/12): it is a paragraph INSIDE the privacy
 *    policy (inside TechNova + website + social media); the old separate «media-consent» draft stays off. A parent who
 *    refuses tells the branch → the staff-only Student.noMarketing flag (gallery, community, website respect it).
 *  - S2666 (owner 25/12): accepting a text marked photosFrom / publishFrom IS the photo consent (lib/albums/engine.ts reads it).
 * Draft texts are created switched OFF: the owner reviews them (ideally with a lawyer) and switches them on.
 * Server-only.
 */

import { accountName } from '@/lib/staff/account-name'
import { prisma } from '@/lib/prisma'
import { isModuleOn } from '@/lib/platform/settings'

export type AgreementAudience = 'PARENT' | 'STUDENT' | 'STAFF' | 'PARTNER'
const STAFF_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER']

export function audienceOf(role: string, partnerRole?: string | null): AgreementAudience | null {
  if (role === 'PARENT' || role === 'GUARDIAN') return 'PARENT'
  // S532 (owner 24/12): the partner's manager accepts the usage + privacy policy once, like the parents (his people do not)
  if (role === 'PARTNER') return partnerRole === 'MANAGER' ? 'PARTNER' : null
  if (role === 'STUDENT') return 'STUDENT'
  if (STAFF_ROLES.includes(role)) return 'STAFF'
  return null
}

/** Agreements this user still has to accept (current version). `blocking` = must accept now. */
export async function pendingAgreements(user: { id: string; role: string; partnerRole?: string | null }) {
  if (!(await isModuleOn('agreements'))) return []
  const audience = audienceOf(user.role, user.partnerRole)
  if (!audience) return []
  const list = await prisma.agreement.findMany({ where: { audience, isActive: true, mandatory: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] })
  if (!list.length) return []
  const accepted = await prisma.agreementAcceptance.findMany({ where: { userId: user.id, agreementId: { in: list.map((a) => a.id) } }, select: { agreementId: true, version: true } })
  const now = Date.now()
  const out = []
  for (const a of list) {
    const mine = accepted.filter((x) => x.agreementId === a.id)
    if (mine.some((x) => x.version === a.version)) continue
    const hadOlder = mine.length > 0
    const inGrace = hadOlder && a.graceDays > 0 && a.publishedAt.getTime() + a.graceDays * 86_400_000 > now
    out.push({ id: a.id, key: a.key, version: a.version, titleEn: a.titleEn, titleAr: a.titleAr, bodyEn: a.bodyEn, bodyAr: a.bodyAr, updated: hadOlder, blocking: !inGrace })
  }
  return out
}

export async function acceptAgreement(input: { agreementId: string; version: number; userId: string; role: string; partnerRole?: string | null; ip?: string | null; userAgent?: string | null }) {
  const a = await prisma.agreement.findUnique({ where: { id: input.agreementId } })
  if (!a || !a.isActive) return { ok: false, message: 'Agreement not found' }
  if (a.audience !== audienceOf(input.role, input.partnerRole)) return { ok: false, message: 'This agreement is not for your account' }
  if (a.version !== input.version) return { ok: false, message: 'This agreement was updated — please read the new version' }
  await prisma.agreementAcceptance.upsert({
    where: { agreementId_version_userId: { agreementId: a.id, version: a.version, userId: input.userId } },
    create: { agreementId: a.id, version: a.version, userId: input.userId, ip: input.ip?.slice(0, 64) ?? null, userAgent: input.userAgent?.slice(0, 300) ?? null },
    update: {},
  })
  return { ok: true }
}

/** owner 23/12: the sign-up tick IS the acceptance — record the current version of every active, mandatory agreement of the
 *  new account's audience, so the gate does not ask the family again. Never throws (the account is already made). */
export async function acceptOnSignup(userId: string, role: string, ip?: string | null, userAgent?: string | null) {
  try {
    const audience = audienceOf(role)
    if (!audience) return 0
    const list = await prisma.agreement.findMany({ where: { audience, isActive: true, mandatory: true }, select: { id: true, version: true } })
    if (!list.length) return 0
    const r = await prisma.agreementAcceptance.createMany({ data: list.map((a) => ({ agreementId: a.id, version: a.version, userId, ip: ip?.slice(0, 64) ?? null, userAgent: userAgent?.slice(0, 300) ?? null })), skipDuplicates: true })
    return r.count
  } catch (e) { console.warn('[AGREE_SIGNUP]', e); return 0 }
}

/** Who accepted the current version and who has not (staff report). */
export async function agreementStatus(agreementId: string) {
  const a = await prisma.agreement.findUnique({ where: { id: agreementId } })
  if (!a) return null
  const roles = a.audience === 'PARENT' ? ['PARENT', 'GUARDIAN'] : a.audience === 'STUDENT' ? ['STUDENT'] : a.audience === 'PARTNER' ? ['PARTNER'] : STAFF_ROLES
  const users = await prisma.user.findMany({
    where: { isActive: true, role: { in: roles as never }, ...(a.audience === 'PARTNER' && { partnerRole: 'MANAGER' as never }) },
    select: { id: true, email: true, displayName: true, role: true, guardian: { select: { firstName: true, lastName: true, phoneNumber: true } }, student: { select: { firstName: true, lastName: true, registrationNumber: true } } },
  })
  const acc = await prisma.agreementAcceptance.findMany({ where: { agreementId: a.id, version: a.version }, select: { userId: true, acceptedAt: true, ip: true, userAgent: true } })
  const accMap = new Map(acc.map((x) => [x.userId, x]))
  const name = (u: (typeof users)[number]) =>
    u.guardian ? `${u.guardian.firstName} ${u.guardian.lastName}`.trim() : u.student ? `${u.student.firstName} ${u.student.lastName}` : accountName(u)
  const rows = users.map((u) => ({
    userId: u.id, name: name(u), role: u.role,
    contact: u.guardian?.phoneNumber ?? u.student?.registrationNumber ?? u.email,
    acceptedAt: accMap.get(u.id)?.acceptedAt ?? null,
    device: accMap.get(u.id)?.userAgent ?? null,
  }))
  return { agreement: { id: a.id, key: a.key, titleEn: a.titleEn, titleAr: a.titleAr, version: a.version, audience: a.audience }, accepted: rows.filter((r) => r.acceptedAt).length, pending: rows.filter((r) => !r.acceptedAt).length, rows }
}

const DRAFTS: { key: string; audience: AgreementAudience; titleEn: string; titleAr: string; bodyEn: string; bodyAr: string; sortOrder: number; isPublic?: boolean }[] = [
  // S532 (owner 24/12): the partner's manager accepts once in the portal (version + device + IP kept), like the parents
  {
    key: 'partner-policy', audience: 'PARTNER', sortOrder: 0,
    titleEn: 'Partner portal: terms of use and privacy', titleAr: 'بوابة الشركاء: شروط الاستخدام والخصوصية',
    bodyEn: 'DRAFT — to be reviewed by a lawyer before switching on.\n\n1. The portal is for the partner\'s own work with TechNova: groups, sessions, requests, statements and reports.\n2. The manager is responsible for the accounts he asks us to open for his people, and tells us when one of them leaves.\n3. Children\'s data: the portal shows numbers and class lists only as needed for the work. Names, photos or reports may not be copied, shared or published outside the partner without the family\'s and TechNova\'s agreement (Egyptian Personal Data Protection Law 151 of 2020).\n4. Money: every amount paid to TechNova gets a receipt; every amount TechNova pays is confirmed as received in the portal.\n5. The agreement (contract / deal) between us decides prices, cancellations and payment dates; this text does not change it.\n6. TechNova may change this text; a new version is asked for again.',
    bodyAr: 'مسودة — يراجعها محامٍ قبل التشغيل.\n\n1. البوابة لشغل الجهة مع TechNova: الجروبات والحصص والطلبات والكشوف والتقارير.\n2. المدير مسؤول عن الحسابات اللي بيطلب نفتحها لفريقه، وبيبلّغنا لما حد منهم يمشي.\n3. بيانات الأطفال: البوابة بتعرض الأرقام وكشوف الفصول على قد الشغل بس. ممنوع نسخ أو مشاركة أو نشر الأسماء أو الصور أو التقارير برّه الجهة من غير موافقة الأسرة وTechNova (قانون حماية البيانات الشخصية المصري رقم 151 لسنة 2020).\n4. الفلوس: كل مبلغ يتدفع لـ TechNova له إيصال، وكل مبلغ TechNova بتدفعه بيتأكد استلامه في البوابة.\n5. الاتفاق بينّا (العقد / الاتفاق المالي) هو اللي بيحدد الأسعار والإلغاء ومواعيد الدفع؛ النص ده مابيغيّروش.\n6. TechNova ممكن تعدّل النص ده؛ أي نسخة جديدة بتتطلب الموافقة تاني.',
  },
  // owner 23/12: ONE usage policy (terms + privacy + photos) that every parent accepts once (sign-up tick or the gate).
  {
    key: 'usage-policy', audience: 'PARENT', sortOrder: 0, isPublic: true,
    titleEn: 'Terms of use and privacy', titleAr: 'شروط الاستخدام والخصوصية',
    bodyEn: 'DRAFT — to be reviewed by a lawyer before switching on. This file puts the terms, privacy and photos in ONE place: if you switch it on, you do not need «Terms and conditions» or «Privacy policy» on their own (delete this line before switching on).\n\n1. About: TechNova provides STEM, robotics and programming courses for children and young people at its branches, at partner places and online.\n2. Account and registration: the parent registers the child and is responsible for correct data, paying the fees and keeping the account password secret.\n3. Groups, fees and attendance: each group shows its times, fee and rules before joining. Fees are paid in advance as shown on each invoice, an absence counts as a used session, and refunds follow the published refund policy.\n4. Data and privacy: we collect only the data needed to teach your child and run the service (names, contact details, attendance, results, payments). It is stored securely, seen only by TechNova staff who need it, never sold, and shared only with the service providers we use (hosting, payments, messaging). You can ask to see or correct your data at any time (Egypt Personal Data Protection Law No. 151 of 2020).\n5. Photos, videos and publishing: TechNova photographs and films the sessions, activities and events your child takes part in, and uses them for:\n   a. internal follow-up of teaching quality;\n   b. sending them to the parent about their own child, in the session album, the reports and the passport (the families of the children in the same photo and the place of the session see the album too);\n   c. publishing on the TechNova pages (website, social media, printed material).\n   Accepting these terms is a yes to the photos and to publishing them. To stop them, or only the publishing, tell your branch at any time: the photos are hidden in the system at once and we review what was published on our pages. It does not affect the teaching or your account.\n6. Behaviour and safety: children must respect instructors, staff and classmates and take care of the equipment. Serious or repeated misbehaviour may lead to suspension.\n7. Changes: TechNova may change the instructor, time or place when needed and will tell you in the portal. If these terms change, the new version is shown for you to accept.',
    bodyAr: 'مسودة — يراجعها محامٍ قبل التشغيل. الملف ده بيجمع الشروط والخصوصية والتصوير في مكان واحد: لو شغّلته، مش محتاج تشغّل «الشروط والأحكام» ولا «سياسة الخصوصية» لوحدهم (امسح السطر ده قبل التشغيل).\n\n١. عن الخدمة: تقدم TechNova كورسات STEM وروبوتيكس وبرمجة للأطفال والشباب في فروعها وأماكن شركائها وأونلاين.\n٢. الحساب والتسجيل: ولي الأمر هو اللي بيسجّل الطفل، وهو المسؤول عن صحة البيانات ودفع الرسوم وعن سرّية باسورد الحساب.\n٣. الجروبات والرسوم والحضور: لكل جروب مواعيده ورسومه وقواعده وبتظهر قبل الانضمام. الرسوم بتتدفع مقدمًا كما في كل فاتورة، والغياب بيتحسب من الحصص، والاسترداد حسب سياسة الاسترداد المنشورة.\n٤. البيانات والخصوصية: بنجمع البيانات اللازمة لتعليم طفلك وتشغيل الخدمة بس (الأسماء، والتواصل، والحضور، والنتائج، والمدفوعات). البيانات محفوظة بأمان، وما بيشوفهاش غير موظفين TechNova المحتاجين لها، وما بتتباعش أبدًا، وبتتشارك بس مع مقدمي الخدمات اللي بنستخدمهم (الاستضافة والدفع والرسائل). تقدر تطلب تشوف بياناتك أو تصححها في أي وقت (قانون حماية البيانات الشخصية رقم 151 لسنة 2020).\n٥. التصوير والنشر: TechNova بتصوّر الحصص والأنشطة والفعاليات اللي طفلك بيشارك فيها صورًا وفيديو، وبتستخدمها في:\n   أ. المتابعة الداخلية لجودة التعليم.\n   ب. إرسالها لولي الأمر عن طفله في ألبوم الحصة والتقارير والجواز (وأهالي الأطفال اللي في نفس الصورة ومكان الحصة بيشوفوا الألبوم كمان).\n   ج. النشر على صفحات TechNova (الموقع، ووسائل التواصل الاجتماعي، والمطبوعات).\n   موافقتك على الشروط دي موافقة على التصوير والنشر. عايز توقف التصوير، أو النشر بس؟ بلّغ الفرع في أي وقت: الصور بتختفي من السيستم على طول، وبنراجع اللي اتنشر على صفحاتنا، ومش بيأثر على تعليم طفلك ولا حسابك.\n٦. السلوك والأمان: لازم الأطفال يحترموا المدربين والموظفين وزمايلهم ويحافظوا على الأدوات. السلوك السيئ الخطير أو المتكرر ممكن يؤدي للإيقاف.\n٧. التغييرات: ممكن TechNova تغيّر المدرب أو المعاد أو المكان عند الحاجة وهتبلغك من البوابة. ولو الشروط دي اتغيّرت، هتظهرلك النسخة الجديدة توافق عليها.',
  },
  {
    key: 'parent-rules', audience: 'PARENT', sortOrder: 1,
    titleEn: 'TechNova rules for parents', titleAr: 'قواعد TechNova لأولياء الأمور',
    bodyEn: 'DRAFT — please review and edit before switching on.\n\n1. Fees are paid in advance for each month / level as shown in the portal.\n2. Absences are counted as used sessions; please send an excuse from the portal when your child cannot attend.\n3. Please be on time to drop off and pick up your child.\n4. Communication with TechNova goes through the portal and the official numbers.\n5. Respect for instructors, staff and other students is required; misconduct may lead to suspension.\n6. Damage caused on purpose to equipment may be charged.\n7. TechNova may change session times or instructors when needed and will notify you in the portal.',
    bodyAr: 'مسودة — من فضلك راجعها وعدّلها قبل التشغيل.\n\n١. الرسوم تُدفع مقدمًا لكل شهر / مستوى كما هو موضح في البوابة.\n٢. الغياب يُحتسب من الحصص؛ من فضلك ابعت عذر من البوابة لو ابنك مش هيقدر يحضر.\n٣. من فضلك الالتزام بمواعيد التوصيل والاستلام.\n٤. التواصل مع TechNova من خلال البوابة والأرقام الرسمية.\n٥. احترام المدربين والموظفين والطلبة الآخرين مطلوب، وأي سلوك غير لائق ممكن يؤدي للإيقاف.\n٦. أي تلف متعمد في الأدوات ممكن يُحاسب عليه.\n٧. ممكن TechNova تغيّر مواعيد الحصص أو المدرب عند الحاجة، وهيتم إبلاغك من البوابة.',
  },
  {
    key: 'privacy-policy', audience: 'PARENT', sortOrder: 2, isPublic: true,
    titleEn: 'Privacy policy', titleAr: 'سياسة الخصوصية',
    bodyEn: 'DRAFT — to be reviewed by a lawyer (Egypt Personal Data Protection Law No. 151 of 2020).\n\nTechNova collects the data needed to teach your child and run the service (names, contact details, attendance, results, payments). Data is stored securely, used only by TechNova staff who need it, never sold, and shared only with service providers we use (e.g. hosting, payments, messaging) under their protection rules. You can ask to see or correct your data at any time.\n\nPhotos and videos: TechNova may photograph and film sessions, activities and events your child takes part in, and use these photos, videos and your child\'s projects inside TechNova (the passport, galleries, reports) and on the TechNova website and social media. If you do not want your child shown on the website or social media, tell the branch: it is marked on your child\'s file and respected everywhere.',
    bodyAr: 'مسودة — يراجعها محامٍ (قانون حماية البيانات الشخصية المصري رقم 151 لسنة 2020).\n\nتجمع TechNova البيانات اللازمة لتعليم ابنك وتشغيل الخدمة (الأسماء، وبيانات التواصل، والحضور، والنتائج، والمدفوعات). البيانات محفوظة بأمان، ولا يستخدمها إلا موظفو TechNova المحتاجون لها، ولا تُباع أبدًا، ولا تُشارك إلا مع مقدمي الخدمات الذين نستخدمهم (مثل الاستضافة والدفع والرسائل) وفق قواعد حمايتهم. يمكنك طلب الاطلاع على بياناتك أو تصحيحها في أي وقت.\n\nالصور والفيديوهات: تقوم TechNova بتصوير الحصص والأنشطة والفعاليات التي يشارك فيها ابنك/ابنتك صورًا وفيديو، واستخدام هذه الصور والفيديوهات ومشاريع ابنك/ابنتك داخل TechNova (الجواز والمعارض والتقارير) وعلى موقع TechNova ووسائل التواصل الاجتماعي. لو مش عايز ابنك/ابنتك يظهر على الموقع أو السوشيال، بلّغ الفرع: هيتعلّم على ملفه ويتحترم في كل مكان.',
  },
  {
    key: 'media-consent', audience: 'PARENT', sortOrder: 3,
    titleEn: 'Photos and videos', titleAr: 'الصور والفيديوهات',
    bodyEn: 'DRAFT — to be reviewed by a lawyer.\n\nI agree that TechNova may photograph and film sessions, activities and events in which my child takes part, and may use these photos, videos and my child\'s projects in the TechNova Passport, galleries, reports and TechNova marketing (website, social media, printed material).',
    bodyAr: 'مسودة — يراجعها محامٍ.\n\nأوافق على أن تقوم TechNova بتصوير الحصص والأنشطة والفعاليات التي يشارك فيها ابني/ابنتي صورًا وفيديو، واستخدام هذه الصور والفيديوهات ومشاريع ابني/ابنتي في جواز TechNova والمعارض والتقارير ودعاية TechNova (الموقع، ووسائل التواصل الاجتماعي، والمطبوعات).',
  },
  {
    key: 'platform-fee', audience: 'PARENT', sortOrder: 4,
    titleEn: 'Platform subscription', titleAr: 'اشتراك المنصة',
    bodyEn: 'DRAFT — only needed if the platform fee is switched on.\n\nA monthly platform fee is charged for every active student to run the TechNova portal and learning platform. If it is not paid after the grace period, access to the portal may be limited as shown in the portal.',
    bodyAr: 'مسودة — مطلوبة فقط لو رسوم المنصة متشغلة.\n\nتُحصّل رسوم شهرية للمنصة على كل طالب نشط لتشغيل بوابة TechNova والمنصة التعليمية. وفي حالة عدم الدفع بعد فترة السماح، قد يتم تقييد الوصول إلى البوابة كما هو موضح فيها.',
  },
  // Rules & policies (2026-10-16): more drafts written by Claude — to be reviewed with a lawyer before switching on.
  {
    key: 'terms', audience: 'PARENT', sortOrder: 5, isPublic: true,
    titleEn: 'Terms and conditions', titleAr: 'الشروط والأحكام',
    bodyEn: 'DRAFT — to be reviewed by a lawyer before switching on.\n\n1. About: TechNova provides STEM, robotics and programming courses for children and young people at its branches, at partner places and online.\n2. Registration: a child is registered by the parent / guardian, who is responsible for the information given and for paying the fees.\n3. Groups: each group has its days, times, fee and rules, shown before joining; the parent accepts them in the portal.\n4. Fees: fees are paid in advance as shown on each invoice (see the payment policy). Prices may change for new months or levels; you will be told before.\n5. Attendance: absences count as used sessions; see the attendance and make-up policy.\n6. Refunds: see the refund policy.\n7. Behaviour and safety: children must respect instructors, staff and other children and take care of the equipment. Serious or repeated misconduct may lead to suspension without refund for the sessions already used.\n8. Changes: TechNova may change an instructor, a time or a place when needed and will tell you in the portal; if a new time does not suit you, you may move to another group or ask for a refund of the sessions not yet used.\n9. Online lessons and the portal: accounts are personal; do not share passwords or lesson material.\n10. Responsibility: TechNova takes reasonable care of children during sessions. Parents are responsible for drop-off and pick-up on time.\n11. Personal data and photos: see the privacy policy and the photos and videos agreement.\n12. Contact and complaints: through the portal (complaints and suggestions) or the official numbers.\n13. These terms follow Egyptian law.',
    bodyAr: 'مسودة — يراجعها محامٍ قبل التشغيل.\n\n١. عن الخدمة: تقدم TechNova كورسات STEM وروبوتيكس وبرمجة للأطفال والشباب في فروعها وأماكن شركائها وأونلاين.\n٢. التسجيل: يسجّل الطفلَ وليُّ الأمر، وهو المسؤول عن صحة البيانات ودفع الرسوم.\n٣. الجروبات: لكل جروب أيامه ومواعيده ورسومه وقواعده، وبتظهر قبل الانضمام، وولي الأمر بيوافق عليها من البوابة.\n٤. الرسوم: تُدفع مقدمًا كما هو موضح في كل فاتورة (راجع سياسة الدفع). الأسعار ممكن تتغير للشهور أو المستويات الجديدة، وهيتم إبلاغك قبلها.\n٥. الحضور: الغياب بيتحسب من الحصص؛ راجع سياسة الحضور والتعويض.\n٦. الاسترداد: راجع سياسة الاسترداد.\n٧. السلوك والأمان: لازم الأطفال يحترموا المدربين والموظفين وزمايلهم ويحافظوا على الأدوات. السلوك السيئ الخطير أو المتكرر ممكن يؤدي للإيقاف من غير استرداد للحصص المستخدمة.\n٨. التغييرات: ممكن TechNova تغيّر المدرب أو المعاد أو المكان عند الحاجة وهتبلغك من البوابة؛ ولو المعاد الجديد مايناسبكش تقدر تنقل لجروب تاني أو تطلب استرداد الحصص اللي ماتاخدتش.\n٩. الدروس الأونلاين والبوابة: الحسابات شخصية؛ ممنوع مشاركة كلمة المرور أو محتوى الدروس.\n١٠. المسؤولية: TechNova بتهتم بالأطفال بشكل معقول أثناء الحصص، وولي الأمر مسؤول عن التوصيل والاستلام في المعاد.\n١١. البيانات والصور: راجع سياسة الخصوصية واتفاقية الصور والفيديوهات.\n١٢. التواصل والشكاوى: من البوابة (الشكاوى والاقتراحات) أو الأرقام الرسمية.\n١٣. الشروط دي خاضعة للقانون المصري.',
  },
  {
    key: 'refund-policy', audience: 'PARENT', sortOrder: 6, isPublic: true,
    titleEn: 'Refund policy', titleAr: 'سياسة الاسترداد',
    bodyEn: 'DRAFT — to be reviewed by a lawyer before switching on.\n\n1. You can ask for a refund from the portal or at the branch.\n2. The amount refunded = what you paid, minus the sessions already used (attended or held, as the group rules say), minus an administration fee if the group has one. The exact rule of each group is shown in its rules before joining.\n3. Some groups or offers are not refundable; this is written in the group rules.\n4. A refund can be paid back in cash / by transfer, or kept in the TechNova wallet of the child to pay later invoices.\n5. Refunds are reviewed and approved by TechNova, normally within 7 working days.\n6. Discounts given on an invoice are not paid out in cash.\n7. If TechNova cancels a group or a session and cannot offer a replacement, the unused sessions are refunded in full.\n8. Online payments are refunded the same way they were paid when possible; payment gateway fees may not be refundable.',
    bodyAr: 'مسودة — يراجعها محامٍ قبل التشغيل.\n\n١. تقدر تطلب الاسترداد من البوابة أو من الفرع.\n٢. المبلغ اللي بيرجع = اللي دفعته، ناقص الحصص اللي اتاخدت (اللي حضرها أو اللي اتعملت حسب قواعد الجروب)، ناقص مصاريف إدارية لو الجروب فيه. قاعدة كل جروب بالظبط مكتوبة في قواعده قبل الانضمام.\n٣. بعض الجروبات أو العروض مابيترجعش فيها فلوس، وده مكتوب في قواعد الجروب.\n٤. الاسترداد بيرجع كاش / تحويل، أو بيفضل في محفظة الطفل في TechNova عشان يدفع الفواتير الجاية.\n٥. TechNova بتراجع الاسترداد وتوافق عليه، عادة خلال 7 أيام عمل.\n٦. الخصومات اللي على الفاتورة مابترجعش كاش.\n٧. لو TechNova لغت جروب أو حصة ومقدرتش تعوّضها، الحصص اللي ماتاخدتش بترجع كاملة.\n٨. الدفع الأونلاين بيرجع بنفس الطريقة لو ينفع، ومصاريف بوابة الدفع ممكن ماترجعش.',
  },
  {
    key: 'attendance-policy', audience: 'PARENT', sortOrder: 7,
    titleEn: 'Attendance, absence and make-up', titleAr: 'الحضور والغياب والتعويض',
    bodyEn: 'DRAFT — please review and edit before switching on.\n\n1. Attendance is recorded every session and is shown in the portal.\n2. An absence counts as a used session.\n3. If your child cannot come, send an excuse from the portal; within the time the group rules allow, it is accepted automatically or reviewed by TechNova. An excused absence still counts as a used session unless TechNova offers a make-up.\n4. Make-up: when possible TechNova may offer a session in another group of the same level at a similar time.\n5. Holidays move sessions to the next scheduled day; no session is lost.\n6. If TechNova cancels a session it is added at the end or made up.\n7. Two absences in a row: TechNova contacts you to check everything is fine.\n8. Please arrive on time; late arrival does not extend the session.',
    bodyAr: 'مسودة — من فضلك راجعها وعدّلها قبل التشغيل.\n\n١. الحضور بيتسجل كل حصة وبيظهر في البوابة.\n٢. الغياب بيتحسب من الحصص.\n٣. لو ابنك مش هيقدر يحضر ابعت عذر من البوابة؛ في المدة اللي قواعد الجروب بتسمح بيها بيتقبل تلقائي أو TechNova بتراجعه. الغياب بعذر برضه بيتحسب من الحصص إلا لو TechNova عرضت تعويض.\n٤. التعويض: لما ينفع، ممكن TechNova تعرض حصة في جروب تاني من نفس المستوى في معاد قريب.\n٥. الإجازات بتأجّل الحصة لمعاد الجروب اللي بعده، ومفيش حصة بتضيع.\n٦. لو TechNova لغت حصة بتتضاف في الآخر أو بتتعوّض.\n٧. غياب مرتين ورا بعض: TechNova بتتواصل معاك تطمن.\n٨. من فضلك الالتزام بالمعاد؛ التأخير مابيطوّلش الحصة.',
  },
  {
    key: 'payment-policy', audience: 'PARENT', sortOrder: 8,
    titleEn: 'Payment policy', titleAr: 'سياسة الدفع',
    bodyEn: 'DRAFT — please review and edit before switching on.\n\n1. Each month (or level) has an invoice, shown in the portal with its due date.\n2. You can pay at the branch, by transfer to the accounts shown in the portal (then upload the receipt), or online when available.\n3. TechNova wallet: money you put in the wallet pays new invoices automatically. Every payment and refund appears in the wallet statement.\n4. Some groups need the full fee before they start; some allow paying part or in instalments — this is written in the rules of each group.\n5. A student who has not paid by the middle of the month may be excluded from the group.\n6. Every payment has a numbered receipt (TN-RCPT-…), on paper or on WhatsApp.\n7. Discounts (siblings, offers, early renewal, …) appear on the invoice.\n8. The only bank details are the ones shown in the portal; TechNova will never ask you to pay to a personal account.',
    bodyAr: 'مسودة — من فضلك راجعها وعدّلها قبل التشغيل.\n\n١. لكل شهر (أو مستوى) فاتورة بتظهر في البوابة بمعاد استحقاقها.\n٢. تقدر تدفع في الفرع، أو تحويل على الحسابات اللي في البوابة (وترفع الإيصال)، أو أونلاين لما يتاح.\n٣. محفظة TechNova: الفلوس اللي في المحفظة بتدفع الفواتير الجديدة تلقائي، وكل دفعة واسترداد بيظهروا في كشف المحفظة.\n٤. بعض الجروبات لازم الرسوم كاملة قبل البداية، وبعضها بيسمح بجزء أو تقسيط — ده مكتوب في قواعد كل جروب.\n٥. الطالب اللي مادفعش لحد نص الشهر ممكن يتشال من الجروب.\n٦. كل دفعة ليها إيصال مرقّم (TN-RCPT-…) ورقي أو على واتساب.\n٧. الخصومات (إخوات، عروض، تجديد بدري، …) بتظهر على الفاتورة.\n٨. الحسابات البنكية هي اللي في البوابة بس، وTechNova عمرها ما هتطلب منك تحوّل على حساب شخصي.',
  },
  {
    key: 'student-rules', audience: 'STUDENT', sortOrder: 1,
    titleEn: 'Rules for students', titleAr: 'قواعد الطلبة',
    bodyEn: 'DRAFT — please review and edit.\n\n1. Be kind and respectful to everyone.\n2. Take care of the robots, kits and computers.\n3. Do your homework and ask when you need help.\n4. Do not share your password or the lessons with anyone.',
    bodyAr: 'مسودة — من فضلك راجعها وعدّلها.\n\n١. كن لطيفًا ومحترمًا مع الجميع.\n٢. حافظ على الروبوتات والأدوات والأجهزة.\n٣. اعمل واجبك واسأل لما تحتاج مساعدة.\n٤. لا تشارك كلمة المرور أو الدروس مع أي حد.',
  },
]

/** Creates the draft texts once (switched OFF). */
export async function ensureDraftAgreements(userId: string) {
  const existing = new Set((await prisma.agreement.findMany({ select: { key: true } })).map((a) => a.key))
  const todo = DRAFTS.filter((d) => !existing.has(d.key))
  if (todo.length) await prisma.agreement.createMany({ data: todo.map((d) => ({ ...d, isActive: false, mandatory: true, updatedById: userId })), skipDuplicates: true })
  // step 8 (owner 8/12): photo consent lives INSIDE the privacy policy. A privacy draft nobody edited yet (still the old
  // text, still off) gets the new text once; an edited or switched-on one is never touched.
  const privacy = DRAFTS.find((d) => d.key === 'privacy-policy')!
  await prisma.agreement.updateMany({ where: { key: 'privacy-policy', isActive: false, bodyAr: OLD_PRIVACY_AR }, data: { bodyEn: privacy.bodyEn, bodyAr: privacy.bodyAr } })
  // S2666 (owner 25/12): the photo paragraph says «publishing» clearly. Only in a draft that is still off and nobody accepted.
  const usage = await prisma.agreement.findUnique({ where: { key: 'usage-policy' } })
  if (usage && !usage.isActive && usage.bodyAr.includes(OLD_PHOTOS[0]) && !(await prisma.agreementAcceptance.count({ where: { agreementId: usage.id } })))
    await prisma.agreement.update({ where: { id: usage.id }, data: { bodyAr: usage.bodyAr.replace(OLD_PHOTOS[0], NEW_PHOTOS[0]), bodyEn: usage.bodyEn.replace(OLD_PHOTOS[1], NEW_PHOTOS[1]) } })
  // our own drafts that speak of photos count as a yes once they are switched on and accepted; an edited one is ticked by hand
  for (const d of DRAFTS.filter((x) => PHOTO_DRAFTS.includes(x.key)))
    await prisma.agreement.updateMany({ where: { key: d.key, isActive: false, photosFrom: null, version: 1, ...(d.key === 'usage-policy' ? { bodyAr: { contains: NEW_PHOTOS[0] } } : { bodyAr: d.bodyAr }) }, data: { photosFrom: 1, publishFrom: 1 } })
}

/** The privacy draft before step 8 (no photo paragraph) — only used to recognise an unedited draft. */
const OLD_PRIVACY_AR = 'مسودة — يراجعها محامٍ (قانون حماية البيانات الشخصية المصري رقم 151 لسنة 2020).\n\nتجمع TechNova البيانات اللازمة لتعليم ابنك وتشغيل الخدمة (الأسماء، وبيانات التواصل، والحضور، والنتائج، والمدفوعات). البيانات محفوظة بأمان، ولا يستخدمها إلا موظفو TechNova المحتاجون لها، ولا تُباع أبدًا، ولا تُشارك إلا مع مقدمي الخدمات الذين نستخدمهم (مثل الاستضافة والدفع والرسائل) وفق قواعد حمايتهم. يمكنك طلب الاطلاع على بياناتك أو تصحيحها في أي وقت.'

const PHOTO_DRAFTS = ['usage-policy', 'privacy-policy', 'media-consent']
/** The photo paragraph [Arabic, English]: before S2666 (only to recognise an unedited draft) and now. */
const OLD_PHOTOS = [
  '\n٥. التصوير: TechNova بتصوّر الحصص والأنشطة والفعاليات اللي طفلك بيشارك فيها صورًا وفيديو، وبتستخدمها في:\n   أ. المتابعة الداخلية لجودة التعليم.\n   ب. إرسالها لولي الأمر عن طفله (التقارير، والجواز، وأعمال الطفل).\n   ج. تسويق TechNova (الموقع، ووسائل التواصل الاجتماعي، والمطبوعات).\n   لو مش عايز طفلك يظهر في التسويق (ج)، بلّغ الفرع: بيتسجّل على ملف طفلك وبيتحترم في كل مكان، ومش بيأثر على تعليمه ولا حسابك.',
  '\n5. Photos and videos: TechNova photographs and films the sessions, activities and events your child takes part in, and uses them for:\n   a. internal follow-up of teaching quality;\n   b. sending them to the parent about their own child (reports, passport, the child\'s work);\n   c. TechNova marketing (website, social media, printed material).\n   If you do not want your child shown in marketing (c), tell the branch: it is marked on your child\'s file and respected everywhere, and it does not affect the teaching or your account.',
]
const NEW_PHOTOS = [
  '\n٥. التصوير والنشر: TechNova بتصوّر الحصص والأنشطة والفعاليات اللي طفلك بيشارك فيها صورًا وفيديو، وبتستخدمها في:\n   أ. المتابعة الداخلية لجودة التعليم.\n   ب. إرسالها لولي الأمر عن طفله في ألبوم الحصة والتقارير والجواز (وأهالي الأطفال اللي في نفس الصورة ومكان الحصة بيشوفوا الألبوم كمان).\n   ج. النشر على صفحات TechNova (الموقع، ووسائل التواصل الاجتماعي، والمطبوعات).\n   موافقتك على الشروط دي موافقة على التصوير والنشر. عايز توقف التصوير، أو النشر بس؟ بلّغ الفرع في أي وقت: الصور بتختفي من السيستم على طول، وبنراجع اللي اتنشر على صفحاتنا، ومش بيأثر على تعليم طفلك ولا حسابك.',
  '\n5. Photos, videos and publishing: TechNova photographs and films the sessions, activities and events your child takes part in, and uses them for:\n   a. internal follow-up of teaching quality;\n   b. sending them to the parent about their own child, in the session album, the reports and the passport (the families of the children in the same photo and the place of the session see the album too);\n   c. publishing on the TechNova pages (website, social media, printed material).\n   Accepting these terms is a yes to the photos and to publishing them. To stop them, or only the publishing, tell your branch at any time: the photos are hidden in the system at once and we review what was published on our pages. It does not affect the teaching or your account.',
]
