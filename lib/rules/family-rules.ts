/**
 * «قواعدي» (owner 29/11): one page for the family with EVERY rule it needs, policy and how-to.
 * «Remember and put every rule there can be; some rules change from one group to another.»
 * The general rules here are written FROM THE CURRENT SETTINGS (pure, tests in tests/family-rules.test.ts), so a changed
 * setting changes the sentence. The per-group rules come from lib/rules/group-rules.ts (the list the parent accepted).
 */

export interface Line { en: string; ar: string }
export interface Section { key: string; icon: string; en: string; ar: string; lines: Line[] }

export interface FamilyRulesInput {
  requests: { allowMidCycle: boolean; allowRefund: boolean; freezeMaxDays: number; freezePerYear: number; adultAge: number; reminderDays: number; graceDays: number }
  renewal: { sessionsBefore: number }
  wallet: { paymobFeePercent: number; paymobFeeFixed: number; hasWithdrawFees: boolean; lowBalanceDays: number }
  homework: { late: string; latePenaltyPct: number; resubmit: boolean; maxAttempts: number; excuseExtensionDays: number; parentCanSubmit: boolean; showAnswers: string }
  videos: { deviceLimit: number }
  fees: { payFirst: 'FEES' | 'TUITION' }
  referral: { rewardEnabled: boolean; rewardAmount: number; welcomeEnabled: boolean }
  complaints: { replyHours: number; autoCloseDays: number }
  groupPolicy: { entry: 'NOW' | 'AFTER_PAYMENT'; minStudents: number | null; nextMonthKeepDays: number }
  excuse: { autoApprove: boolean; daysAfter: number }
  online: { parentJoinsUntilAge: number | null }
  schools: { familyMode: 'LIST' | 'TEXT' }
}

const n = (x: number) => String(Math.round(x))
const days = (d: number) => (d === 1 ? ['1 day', 'يوم'] : d === 2 ? ['2 days', 'يومين'] : [`${d} days`, `${d} أيام`])

export function buildFamilyRules(i: FamilyRulesInput): Section[] {
  const s: Section[] = []
  const sec = (key: string, icon: string, en: string, ar: string, lines: Line[]) => { if (lines.length) s.push({ key, icon, en, ar, lines }) }

  // ── joining a group ─────────────────────────────────────────────────────
  sec('join', '🚪', 'Joining a group', 'دخول الجروب', [
    i.groupPolicy.entry === 'AFTER_PAYMENT'
      ? { en: 'Your child\'s seat is held after booking, and he / she joins the group once the first invoice is paid.', ar: 'مكان ابنك بيتحجز بعد الحجز، وبيدخل الجروب أول ما الفاتورة الأولى تتدفع.' }
      : { en: 'Your child joins the group as soon as the booking is confirmed.', ar: 'ابنك بيدخل الجروب أول ما الحجز يتأكد.' },
    ...(i.groupPolicy.minStudents ? [{ en: `A new group starts when it has at least ${n(i.groupPolicy.minStudents)} students; until then we tell you the expected start date. If it is cancelled, your money goes to the wallet or to another group.`, ar: `الجروب الجديد بيبدأ لما يكون فيه ${n(i.groupPolicy.minStudents)} طلاب على الأقل، ولحد كده بنقولك تاريخ البداية المتوقع. ولو اتلغى فلوسك بتروح المحفظة أو جروب تاني.` }] : []),
    { en: 'When a group is full, your child goes on the waiting list and we call you when a seat is free.', ar: 'لو الجروب كامل ابنك بيدخل قايمة الانتظار، وبنكلمك أول ما مكان يفضى.' },
    { en: 'Before the first session you accept the group\'s rules (below). Any change in them asks you again.', ar: 'قبل أول حصة بتوافق على قواعد الجروب (تحت). وأي تغيير فيها بيتطلب موافقتك تاني.' },
  ])

  // ── money ──────────────────────────────────────────────────────────────
  const fee = i.wallet.paymobFeePercent > 0 || i.wallet.paymobFeeFixed > 0
  sec('money', '💳', 'Paying', 'الدفع والفلوس', [
    { en: 'Every payment goes into your child\'s wallet first, then pays the invoices automatically (the oldest first).', ar: 'أي فلوس بتدفعها بتدخل محفظة ابنك الأول، وبعدين بتدفع الفواتير لوحدها (الأقدم الأول).' },
    i.fees.payFirst === 'FEES'
      ? { en: 'Extra fees (e.g. the platform fee) are paid before the group fee.', ar: 'الرسوم الإضافية (زي رسوم المنصة) بتتدفع قبل رسوم الجروب.' }
      : { en: 'The group fee is paid before extra fees.', ar: 'رسوم الجروب بتتدفع قبل الرسوم الإضافية.' },
    { en: 'You pay at the branch, by bank transfer / InstaPay (upload the receipt; staff check it), or online when available.', ar: 'تقدر تدفع في الفرع، أو بتحويل / InstaPay (ترفع صورة الإيصال والفرع بيراجعها)، أو أونلاين لما يكون متاح.' },
    ...(fee ? [{ en: `Online payment adds the gateway fee (${i.wallet.paymobFeePercent}% + ${i.wallet.paymobFeeFixed} EGP).`, ar: `الدفع أونلاين بيتزود عليه رسوم البوابة (${i.wallet.paymobFeePercent}% + ${i.wallet.paymobFeeFixed} جنيه).` }] : []),
    { en: 'Every payment has a numbered receipt you can open and print.', ar: 'كل دفعة ليها إيصال برقم تقدر تفتحه وتطبعه.' },
    { en: `We remind you ${days(i.wallet.lowBalanceDays)[0]} before the month ends when the wallet is not enough for the next invoice.`, ar: `بنفكّرك قبل آخر الشهر بـ ${days(i.wallet.lowBalanceDays)[1]} لو المحفظة مش كفاية للفاتورة الجاية.` },
    { en: 'Money can move between brothers / sisters\' wallets.', ar: 'تقدر تنقل فلوس بين محافظ الإخوات.' },
    i.wallet.hasWithdrawFees
      ? { en: 'You can ask to take wallet money out; a fee may apply depending on how it is paid back.', ar: 'تقدر تطلب سحب فلوس المحفظة، وممكن يكون فيه رسوم حسب طريقة الصرف.' }
      : { en: 'You can ask to take wallet money out.', ar: 'تقدر تطلب سحب فلوس المحفظة.' },
  ])

  // ── next month ─────────────────────────────────────────────────────────
  sec('renewal', '🔁', 'Next month', 'الشهر الجاي والتجديد', [
    { en: `${i.renewal.sessionsBefore} session(s) before the month ends we ask «continuing next month?». Answer so we keep the seat.`, ar: `قبل آخر الشهر بـ ${i.renewal.sessionsBefore === 1 ? 'حصة' : i.renewal.sessionsBefore === 2 ? 'حصتين' : `${i.renewal.sessionsBefore} حصص`} بنسألك «مكمّلين الشهر الجاي؟». رد علشان نحجز المكان.` },
    { en: 'No answer means your child continues: he / she moves to next month and the invoice is made. You can still answer «not continuing».', ar: 'لو مارديتش ابنك بيكمّل: بيتنقل للشهر الجاي وفاتورته بتطلع، وتقدر برضه ترد «مش مكمّلين».' },
    { en: `An unpaid next-month seat is kept for ${days(i.groupPolicy.nextMonthKeepDays)[0]}.`, ar: `مكان الشهر الجاي اللي مادفعش بيفضل محجوز ${days(i.groupPolicy.nextMonthKeepDays)[1]}.` },
    { en: 'Discounts continue with the group for as long as they were given.', ar: 'الخصومات بتكمّل مع الجروب طول مدتها.' },
  ])

  // ── absence ────────────────────────────────────────────────────────────
  sec('absence', '📅', 'Absence and excuses', 'الغياب والأعذار', [
    { en: 'An absence counts as a used session (also an excused one) and in the attendance percentage.', ar: 'الغياب بيتحسب حصة (حتى لو بعذر) وبيدخل في نسبة الحضور.' },
    i.excuse.autoApprove
      ? { en: `Send an excuse from the app (before the session or up to ${days(i.excuse.daysAfter)[0]} after); it is accepted at once.`, ar: `ابعت العذر من الأبلكيشن (قبل الحصة أو لحد ${days(i.excuse.daysAfter)[1]} بعدها) وبيتقبل على طول.` }
      : { en: `Send an excuse from the app (before the session or up to ${days(i.excuse.daysAfter)[0]} after); the branch reviews it.`, ar: `ابعت العذر من الأبلكيشن (قبل الحصة أو لحد ${days(i.excuse.daysAfter)[1]} بعدها) والفرع بيراجعه.` },
    { en: 'An excuse sent before the session tells the instructor in advance.', ar: 'العذر اللي بيتبعت قبل الحصة بيوصل للمدرب قبلها.' },
    { en: 'Missed lessons stay open in «My lessons» so your child can catch up.', ar: 'الدروس اللي فاتت بتفضل مفتوحة في «دروسي» علشان ابنك يلحقها.' },
    { en: 'Holidays move the sessions; you are told the next session date.', ar: 'الإجازات بتأجّل الحصص، وبيوصلك معاد الحصة الجاية.' },
  ])

  // ── freeze / stop / change ─────────────────────────────────────────────
  const r = i.requests
  sec('freeze', '⏸️', 'Freeze, stop and change', 'التجميد والإيقاف والتغيير', [
    { en: 'FREEZE = a pause (travel, exams, illness): your child\'s point in the course is kept, with priority to come back to it.', ar: 'التجميد = وقفة مؤقتة (سفر، امتحانات، مرض): مكان ابنك في المنهج بيتحفظ، وليه أولوية يرجع له.' },
    { en: 'STOP = leaving. The record and the point in the course are kept too, so coming back later is easy (without priority).', ar: 'الإيقاف = خروج. السجل ونقطته في المنهج بيتحفظوا برضه، فالرجوع بعدين سهل (من غير أولوية).' },
    { en: `A freeze is at most ${n(r.freezeMaxDays)} days, ${n(r.freezePerYear)} time(s) a year. We remind you ${days(r.reminderDays)[0]} before the return day; after ${days(r.graceDays)[0]} without coming back it becomes a stop.`, ar: `أطول تجميد ${n(r.freezeMaxDays)} يوم، و${n(r.freezePerYear)} مرات في السنة. بنفكّرك قبل يوم الرجوع بـ ${days(r.reminderDays)[1]}، ولو عدّى ${days(r.graceDays)[1]} من غير رجوع بيتحول إيقاف.` },
    r.allowMidCycle
      ? { en: 'A freeze or stop can start in the middle of a paid month.', ar: 'التجميد أو الإيقاف ممكن يبدأ في نص الشهر المدفوع.' }
      : { en: 'A freeze or stop starts at the end of the paid month (not in the middle).', ar: 'التجميد أو الإيقاف بيبدأ من آخر الشهر المدفوع (مش في نصه).' },
    r.allowRefund
      ? { en: 'Money for sessions not taken goes back to the wallet (sessions held are counted).', ar: 'فلوس الحصص اللي مااتخدتش بترجع المحفظة (الحصص اللي اتعملت بتتحسب).' }
      : { en: 'Money already paid does not come back (the seat was held for your child).', ar: 'الفلوس اللي اتدفعت مش بترجع (المكان كان محجوز لابنك).' },
    { en: 'No new invoice while frozen; discounts come back with your child.', ar: 'مفيش فاتورة جديدة طول التجميد، والخصومات بترجع معاه.' },
    { en: 'You can also ask to change the time, move to online, One-to-One, a recorded course or another branch. You choose, the branch confirms.', ar: 'وتقدر كمان تطلب تغيير المعاد، أو تحويل لأونلاين أو One-to-One أو كورس مسجّل أو فرع تاني. انت بتختار والفرع بيأكد.' },
    { en: `From age ${n(r.adultAge)} the student can make these requests alone; younger students only suggest, the parent decides.`, ar: `من سن ${n(r.adultAge)} الطالب يقدر يطلب لوحده، والأصغر بيقترح بس وولي الأمر هو اللي بيقرر.` },
  ])

  // ── lessons, homework, quizzes, videos ─────────────────────────────────
  const h = i.homework
  sec('learning', '📚', 'Lessons, homework and videos', 'الدروس والواجبات والفيديوهات', [
    { en: 'Lessons open in «My lessons» as the group moves on.', ar: 'الدروس بتتفتح في «دروسي» مع تقدم الجروب.' },
    h.late === 'CLOSED'
      ? { en: 'Homework is not accepted after its deadline.', ar: 'الواجب مش بيتقبل بعد آخر معاد.' }
      : h.latePenaltyPct > 0
        ? { en: `Late homework is accepted with ${n(h.latePenaltyPct)}% off the mark.`, ar: `الواجب المتأخر بيتقبل مع خصم ${n(h.latePenaltyPct)}% من الدرجة.` }
        : h.late === 'MARK_LATE'
          ? { en: 'Late homework is accepted and marked «late».', ar: 'الواجب المتأخر بيتقبل ومكتوب عليه «متأخر».' }
          : { en: 'Late homework is accepted.', ar: 'الواجب المتأخر بيتقبل.' },
    h.resubmit ? { en: `Homework can be handed in again (up to ${n(h.maxAttempts)} tries).`, ar: `تقدر تسلّم الواجب تاني (لحد ${n(h.maxAttempts)} محاولات).` } : { en: 'Homework is handed in once.', ar: 'الواجب بيتسلّم مرة واحدة.' },
    ...(h.excuseExtensionDays > 0 ? [{ en: `An accepted excuse gives ${days(h.excuseExtensionDays)[0]} more for that homework.`, ar: `العذر المقبول بيدّي ${days(h.excuseExtensionDays)[1]} زيادة للواجب ده.` }] : []),
    ...(h.parentCanSubmit ? [{ en: 'For young children the parent may hand in the homework.', ar: 'للأطفال الصغيرين ولي الأمر يقدر يسلّم الواجب.' }] : []),
    { en: 'Quizzes have a timer kept on our server; closing the page does not stop it.', ar: 'الكويزات ليها وقت محسوب عندنا، وقفل الصفحة مش بيوقفه.' },
    { en: 'Copying is detected and the instructor is told.', ar: 'النقل بيتكشف والمدرب بيتبلّغ.' },
    { en: `Protected videos play on at most ${n(i.videos.deviceLimit)} device(s) at a time, with your child's name inside the picture. Do not share or record them.`, ar: `الفيديوهات المحمية بتشتغل على ${n(i.videos.deviceLimit)} جهاز بالكتير في نفس الوقت، واسم ابنك ظاهر جوه الصورة. ممنوع تتشارك أو تتسجل.` },
    ...(i.online.parentJoinsUntilAge ? [{ en: `In online classes, the parent opens the class for children up to age ${n(i.online.parentJoinsUntilAge)}; older students join from their own account.`, ar: `في الحصص الأونلاين، ولي الأمر بيفتح الحصة للأطفال لحد ${n(i.online.parentJoinsUntilAge)} سنين، والأكبر بيدخل من حسابه.` }] : []),
  ])

  // ── reports, certificates ──────────────────────────────────────────────
  sec('progress', '🏅', 'Reports, certificates and passport', 'التقارير والشهادات والجواز', [
    { en: 'After sessions you may receive a session report; every month a monthly report; at the end of a level the level report.', ar: 'بعد الحصص ممكن يوصلك تقرير الحصة، وكل شهر تقرير شهري، وفي آخر المستوى تقرير المستوى.' },
    { en: 'The certificate is given when the level is passed and the end-of-level survey is answered.', ar: 'الشهادة بتطلع لما المستوى يتنجح فيه وتجاوب على استبيان آخر المستوى.' },
    { en: 'Stamps in the passport are earned by attendance, homework and achievements.', ar: 'أختام الجواز بتتكسب بالحضور والواجبات والإنجازات.' },
  ])

  // ── family account ─────────────────────────────────────────────────────
  sec('account', '👨‍👩‍👧', 'Your family account', 'حساب العيلة', [
    { en: 'You sign in with your mobile number and your password. Never share the password.', ar: 'بتدخل برقم موبايلك والباسورد بتاعك. ماتدّيش الباسورد لحد.' },
    { en: 'One mother and one father follow each child: invite the other parent from the home page.', ar: 'كل طفل بيتابعه أم واحدة وأب واحد: ادعي ولي الأمر التاني من الرئيسية.' },
    { en: 'Changing your mobile number is done by the branch (it is your sign-in).', ar: 'تغيير رقم الموبايل بيتعمل من الفرع (لأنه رقم دخولك).' },
    i.schools.familyMode === 'LIST'
      ? { en: 'Choose your child\'s school from the list; a school not there is added after the branch reviews it.', ar: 'اختار مدرسة ابنك من القايمة، ولو مش موجودة بتتضاف بعد ما الفرع يراجعها.' }
      : { en: 'Write your child\'s school name on the child card.', ar: 'اكتب اسم مدرسة ابنك في كارت الطفل.' },
  ])

  // ── referrals ──────────────────────────────────────────────────────────
  if (i.referral.rewardEnabled || i.referral.welcomeEnabled) sec('referral', '🎁', 'Invite a friend', 'رشّح صاحبك', [
    ...(i.referral.welcomeEnabled ? [{ en: 'A family you invite with your code gets a welcome discount.', ar: 'العيلة اللي بترشحها بكودك بتاخد خصم ترحيب.' }] : []),
    ...(i.referral.rewardEnabled ? [{ en: `You get ${n(i.referral.rewardAmount)} EGP in the wallet when their first invoice is paid.`, ar: `انت بتاخد ${n(i.referral.rewardAmount)} جنيه في المحفظة لما أول فاتورة ليهم تتدفع.` }] : []),
  ])

  // ── complaints ─────────────────────────────────────────────────────────
  sec('complaints', '💬', 'Complaints and contact', 'الشكاوى والتواصل', [
    { en: `A complaint from the app gets an answer within ${n(i.complaints.replyHours)} hours; it goes higher if it is late.`, ar: `الشكوى من الأبلكيشن بيترد عليها خلال ${n(i.complaints.replyHours)} ساعة، ولو اتأخرت بتطلع للمسؤول الأعلى.` },
    { en: `You confirm when it is solved; it closes by itself after ${days(i.complaints.autoCloseDays)[0]} without an answer.`, ar: `انت اللي بتأكد إنها اتحلت، ولو مارديتش بتتقفل لوحدها بعد ${days(i.complaints.autoCloseDays)[1]}.` },
    { en: 'A low session rating opens a follow-up from the branch.', ar: 'التقييم الضعيف للحصة بيخلّي الفرع يتابع معاك.' },
    { en: 'Important announcements ask you to press «I read it».', ar: 'الإعلانات المهمة بتطلب منك تدوس «قريتها».' },
  ])

  // ── privacy ────────────────────────────────────────────────────────────
  sec('privacy', '🔒', 'Privacy and photos', 'الخصوصية والصور', [
    { en: 'Your child\'s files, photos and homework are private: only you, the student and his / her instructors see them.', ar: 'ملفات ابنك وصوره وواجباته خاصة: انت والطالب ومدربينه بس اللي بيشوفوها.' },
    { en: 'Photos and videos of sessions are used inside TechNova and on our website and social media (part of the privacy policy). If you do not want your child shown online, tell the branch and it is respected everywhere.', ar: 'صور وفيديوهات الحصص بتتستخدم جوه TechNova وعلى الموقع والسوشيال (جزء من سياسة الخصوصية). مش عايز ابنك يظهر أونلاين؟ بلّغ الفرع وهيتحترم في كل مكان.' },
    { en: 'Instructors never see what you paid.', ar: 'المدربين مش بيشوفوا انت دفعت كام.' },
  ])
  return s
}

/** All lines as one text (for the search box). */
export const searchText = (sec: Section) => [sec.en, sec.ar, ...sec.lines.flatMap((l) => [l.en, l.ar])].join(' ').toLowerCase()
