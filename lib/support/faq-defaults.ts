/**
 * S142 (owner 2/12): the first version of the help page, written by Claude for the owner to review (like the policies).
 * Made once (by `key`) the first time the help page is opened; staff may change, hide or add answers after that.
 * Keywords = what a parent or student might write (Egyptian Arabic + English), used to show the answer before they send.
 */
import type { HelpAudience, HelpCategory, SupportKind } from './rules'

export interface DefaultArticle {
  key: string; category: HelpCategory; audience: HelpAudience; requestKind: SupportKind | null; sort: number
  questionEn: string; questionAr: string; answerEn: string; answerAr: string; keywords: string
}

export const DEFAULT_ARTICLES: DefaultArticle[] = [
  // ── account ──
  { key: 'FORGOT_PASSWORD', category: 'ACCOUNT', audience: 'ALL', requestKind: 'TECH', sort: 10,
    questionEn: 'I forgot my password', questionAr: 'نسيت الباسورد',
    answerEn: 'Call or visit your branch: they check it is you and send you a new sign-in link on WhatsApp. For your safety we never send a password link to a number we have not checked.',
    answerAr: 'كلّم الفرع أو عدّي عليه: هيتأكدوا إنك انت ويبعتولك لينك دخول جديد على الواتساب. علشان أمانك، عمرنا ما بنبعت لينك باسورد لرقم ماتأكدناش منه.',
    keywords: 'باسورد, باسوورد, الباسورد, كلمة السر, كلمه السر, نسيت, مش عارف ادخل, مش قادر ادخل, password, forgot, login, sign in' },
  { key: 'CHANGE_PASSWORD', category: 'ACCOUNT', audience: 'ALL', requestKind: 'TECH', sort: 11,
    questionEn: 'How do I change my password?', questionAr: 'أغيّر الباسورد إزاي؟',
    answerEn: 'Open «More» → «Settings & password», type the old password once and the new one twice. Every other device is signed out after the change.',
    answerAr: 'افتح «المزيد» ← «الإعدادات والباسورد»، اكتب الباسورد القديم مرة والجديد مرتين. بعد التغيير كل الأجهزة التانية بتخرج لوحدها.',
    keywords: 'اغير الباسورد, تغيير الباسورد, غير الباسورد, change password, new password' },
  { key: 'SECOND_PARENT', category: 'ACCOUNT', audience: 'PARENT', requestKind: 'ADMIN', sort: 12,
    questionEn: 'Can the other parent follow the children too?', questionAr: 'ولي الأمر التاني (الأب أو الأم) يقدر يتابع الأولاد؟',
    answerEn: 'Yes. On the family home page, the «second parent» card sends them an invitation link on WhatsApp. They see the same children with their own account. The branch can also link them.',
    answerAr: 'أيوه. من الصفحة الرئيسية، كارت «ولي الأمر التاني» بيبعتله لينك دعوة على الواتساب، ويشوف نفس الأولاد بحسابه هو. والفرع كمان يقدر يربطه.',
    keywords: 'الاب, الام, ابوه, امه, جوزي, مراتي, ولي امر تاني, حساب تاني, second parent, father, mother' },
  { key: 'STUDENT_ACCOUNT', category: 'ACCOUNT', audience: 'ALL', requestKind: 'TECH', sort: 13,
    questionEn: 'Does my child have an account of their own?', questionAr: 'ابني ليه حساب لوحده؟',
    answerEn: 'Yes: the student account opens lessons, homework, quizzes, the passport and the profile. Ask the branch for the sign-in details. A parent can see everything from their own account too.',
    answerAr: 'أيوه: حساب الطالب بيفتح الدروس والواجبات والكويزات والجواز والبروفايل. اطلب بيانات الدخول من الفرع. وولي الأمر بيشوف كل حاجة من حسابه برضه.',
    keywords: 'حساب ابني, حساب الطالب, حساب بنتي, دخول الطالب, student account' },

  // ── money ──
  { key: 'HOW_TO_PAY', category: 'PAYMENT', audience: 'PARENT', requestKind: 'MONEY', sort: 20,
    questionEn: 'How do I pay an invoice?', questionAr: 'أدفع الفاتورة إزاي؟',
    answerEn: 'Open «Money» at the bottom of the screen, open the invoice and press «Pay». You can transfer (InstaPay / bank) and upload a photo of the receipt, pay at the branch, or pay online when it is available.',
    answerAr: 'افتح «الفلوس» من الشريط اللي تحت، افتح الفاتورة واضغط «ادفع». تقدر تحوّل (إنستاباي / بنك) وترفع صورة الإيصال، أو تدفع في الفرع، أو أونلاين لما يكون متاح.',
    keywords: 'ادفع, دفع, الدفع, فاتوره, الفاتورة, فلوس, اقساط, قسط, انستاباي, تحويل, pay, payment, invoice, instapay' },
  { key: 'RECEIPT_WAITING', category: 'PAYMENT', audience: 'PARENT', requestKind: 'MONEY', sort: 21,
    questionEn: 'I uploaded a transfer receipt and it is still not confirmed', questionAr: 'رفعت صورة التحويل ولسه ماتأكدش',
    answerEn: 'A staff member checks every receipt during working hours, then the invoice turns «paid» and you get a notification. If a full working day passes, send a money request and attach the transfer number.',
    answerAr: 'موظف بيراجع كل إيصال في ساعات العمل، وبعدها الفاتورة بتبقى «مدفوعة» ويوصلك إشعار. لو عدّى يوم عمل كامل، ابعت طلب فلوس واكتب رقم التحويل.',
    keywords: 'ايصال, الايصال, صوره التحويل, اتاكد, ماتاكدش, لسه مدفوع, حولت, receipt, transfer, not confirmed, proof' },
  { key: 'WALLET', category: 'PAYMENT', audience: 'PARENT', requestKind: 'MONEY', sort: 22,
    questionEn: 'What is the wallet?', questionAr: 'المحفظة يعني إيه؟',
    answerEn: 'Every payment goes into your child’s wallet first and then pays the invoice. Extra money stays there and pays the next invoice by itself. You can see every movement in the wallet statement.',
    answerAr: 'كل دفعة بتدخل محفظة ابنك الأول وبعدين بتدفع الفاتورة. الفلوس الزيادة بتفضل فيها وبتدفع الفاتورة الجاية لوحدها. وتقدر تشوف كل حركة في كشف المحفظة.',
    keywords: 'محفظه, المحفظة, رصيد, wallet, balance, top up, شحن' },
  { key: 'REFUND', category: 'PAYMENT', audience: 'PARENT', requestKind: 'MONEY', sort: 23,
    questionEn: 'Can I get my money back?', questionAr: 'أقدر أسترد فلوسي؟',
    answerEn: 'It follows the refund policy (on the «Policies» page): sessions already held are counted, and the rest goes back to the wallet or in cash as the policy says. Use «Freeze, stop or change» or send a money request.',
    answerAr: 'بيمشي حسب سياسة الاسترداد (في صفحة «السياسات»): الحصص اللي اتعملت بتتحسب، والباقي بيرجع للمحفظة أو كاش حسب السياسة. استخدم «تجميد أو إيقاف أو تغيير» أو ابعت طلب فلوس.',
    keywords: 'استرداد, استرجاع, ارجع فلوسي, فلوسي, refund, money back, cancel' },

  // ── attendance ──
  { key: 'ABSENCE_EXCUSE', category: 'ATTENDANCE', audience: 'PARENT', requestKind: 'ADMIN', sort: 30,
    questionEn: 'My child will miss a session — how do I tell you?', questionAr: 'ابني هيغيب حصة، أبلّغكم إزاي؟',
    answerEn: 'Open «My children» → «Absence excuse», choose the date and write the reason. The branch approves it and it shows as «excused». Note: an excused absence still counts as absent in the attendance %.',
    answerAr: 'افتح «أولادي» ← «اعتذار عن غياب»، اختار اليوم واكتب السبب. الفرع بيوافق وبتظهر «بعذر». خد بالك: الغياب بعذر بيتحسب غياب في نسبة الحضور.',
    keywords: 'غياب, هيغيب, غايب, عذر, اعتذار, مش هييجي, مريض, absent, absence, excuse, sick' },
  { key: 'ATTENDANCE_WRONG', category: 'ATTENDANCE', audience: 'ALL', requestKind: 'ADMIN', sort: 31,
    questionEn: 'The attendance shows absent but my child was there', questionAr: 'الحضور مكتوب غايب وابني كان حاضر',
    answerEn: 'Send an admin request with the date and the group. The branch checks with the instructor and corrects it, and you get a notification.',
    answerAr: 'ابعت طلب إداري واكتب التاريخ والجروب. الفرع هيراجع مع المدرب ويصلّحها، وهيوصلك إشعار.',
    keywords: 'الحضور غلط, غايب وهو حاضر, كان حاضر, اتسجل غياب, attendance wrong, marked absent' },

  // ── schedule ──
  { key: 'NEXT_SESSION', category: 'SCHEDULE', audience: 'ALL', requestKind: 'ADMIN', sort: 40,
    questionEn: 'When is the next session? Was it moved?', questionAr: 'الحصة الجاية إمتى؟ واتأجلت ولا لأ؟',
    answerEn: 'The «Next sessions» card on the home page shows the next dates, with holidays and make-up sessions already counted. Any change sends you a notification.',
    answerAr: 'كارت «الحصص الجاية» في الرئيسية بيوريك المواعيد الجاية، والإجازات والحصص التعويضية محسوبة فيه. وأي تغيير بيوصلك عليه إشعار.',
    keywords: 'الحصه الجايه, ميعاد, مواعيد, اتاجلت, اجازه, اتلغت, امتى الحصة, schedule, next session, holiday, cancelled' },
  { key: 'CHANGE_TIME', category: 'SCHEDULE', audience: 'PARENT', requestKind: 'ADMIN', sort: 41,
    questionEn: 'I want another time, or to freeze or stop', questionAr: 'عايز أغيّر الميعاد أو أجمّد أو أوقف',
    answerEn: 'Open «More» → «Freeze, stop or change» and choose what you need. The branch answers and suggests groups at the same point of the course.',
    answerAr: 'افتح «المزيد» ← «تجميد أو إيقاف أو تغيير» واختار اللي محتاجه. الفرع هيرد عليك ويقترح جروبات عند نفس النقطة في الكورس.',
    keywords: 'اغير الميعاد, ميعاد تاني, جروب تاني, تجميد, اجمد, ايقاف, اوقف, change time, freeze, stop, another group' },

  // ── lessons ──
  { key: 'LESSON_LOCKED', category: 'LESSONS', audience: 'ALL', requestKind: 'TECH', sort: 50,
    questionEn: 'A lesson is locked', questionAr: 'الدرس مقفول',
    answerEn: 'Lessons open step by step (after the session, or when the previous lesson or homework is done). The lesson card says when it opens or what is left. If it should be open, send a technical request.',
    answerAr: 'الدروس بتتفتح خطوة خطوة (بعد الحصة، أو لما الدرس أو الواجب اللي قبله يخلص). كارت الدرس بيقول إمتى هيتفتح أو فاضل إيه. لو المفروض يكون مفتوح، ابعت طلب تقني.',
    keywords: 'مقفول, الدرس مقفول, مش بيفتح, مقفوله, locked, lesson closed, cannot open' },
  { key: 'VIDEO_PROBLEM', category: 'TECH', audience: 'ALL', requestKind: 'TECH', sort: 51,
    questionEn: 'The video does not play', questionAr: 'الفيديو مش شغال',
    answerEn: 'Try another browser (Chrome), check the internet, and close the video on other devices: each student has a limited number of devices watching at the same time. If it still fails, send a technical request and say which lesson.',
    answerAr: 'جرّب متصفح تاني (Chrome)، اتأكد من النت، واقفل الفيديو من على الأجهزة التانية: كل طالب ليه عدد أجهزة محدود يتفرج منها في نفس الوقت. لو لسه مش شغال، ابعت طلب تقني واكتب أنهي درس.',
    keywords: 'فيديو, الفيديو, مش شغال, مش بيشتغل, بيقطع, video, not playing, buffering, error' },
  { key: 'HOMEWORK_UPLOAD', category: 'LESSONS', audience: 'ALL', requestKind: 'TECH', sort: 52,
    questionEn: 'How do I hand in homework?', questionAr: 'أسلّم الواجب إزاي؟',
    answerEn: 'Open the lesson, then the homework part, and upload the file, photo, link or code, then press «Hand in». You can see the grade and the instructor’s note there later.',
    answerAr: 'افتح الدرس، وبعدين جزء الواجب، وارفع الملف أو الصورة أو اللينك أو الكود، واضغط «سلّم». وبعدين هتلاقي الدرجة وملاحظة المدرب في نفس المكان.',
    keywords: 'واجب, الواجب, اسلم, تسليم, ارفع, homework, assignment, upload, submit' },

  // ── other ──
  { key: 'CERTIFICATE', category: 'OTHER', audience: 'ALL', requestKind: 'ADMIN', sort: 60,
    questionEn: 'When does my child get the certificate?', questionAr: 'ابني هياخد الشهادة إمتى؟',
    answerEn: 'At the end of the level, once the result is a pass and the level survey is answered. It appears under «Certificates» and can be checked with its number.',
    answerAr: 'في آخر المستوى، لما النتيجة تبقى ناجح ويتجاوب على تقييم المستوى. بتظهر في «الشهادات» وتقدر تتأكد منها برقمها.',
    keywords: 'شهاده, الشهادة, شهادات, certificate' },
  { key: 'HOW_REQUESTS_WORK', category: 'OTHER', audience: 'ALL', requestKind: null, sort: 61,
    questionEn: 'What happens after I send a request?', questionAr: 'بعد ما أبعت طلب بيحصل إيه؟',
    answerEn: 'It goes straight to the branch team with a reply time (usually within 24 hours). You follow it on the same page: new → being handled → solved. When it is solved we ask you «was it really solved?».',
    answerAr: 'بيوصل لفريق الفرع على طول وليه ميعاد رد (غالبًا خلال 24 ساعة). وبتتابعه في نفس الصفحة: جديد ← جاري الحل ← اتحل. ولما يتحل بنسألك «اتحلّت فعلًا؟».',
    keywords: 'طلب, الطلب, شكوى, محدش رد, مستني رد, request, complaint, no reply' },
]
