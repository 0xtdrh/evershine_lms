/**
 * Final test 14/12: the server's English-only refusals in Arabic (owner: no English on an Arabic screen).
 * One line per message: «English|عربي». Loaded only when a request is refused (lib/api-client.ts), so no screen gets heavier.
 * A NEW message: write it as a pair in the route itself («English · عربي») — this list is for the older ones.
 */
const LIST = `
"From" must be before "to"|«من» لازم يكون قبل «لحد»
5 thank-you notes a week|5 رسايل شكر في الأسبوع بس
You must select a campus to record an expense|اختار الفرع اللي المصروف بتاعه
Amount cannot be zero|المبلغ ماينفعش يبقى صفر
Amount cannot have more than 2 decimal places|المبلغ آخره رقمين بعد العلامة
At least one record required|اختار طالب واحد على الأقل
At least one student is required|اختار طالب واحد على الأقل
Already marked as present for today|حضوره متسجّل النهارده قبل كده
Card — this QR code is not registered or is invalid|الكارت ده مش متسجّل عندنا أو الكود غلط
Choose a password that is not your phone or registration number|اختار باسورد غير موبايلك أو رقم القيد
Choose a student or a group|اختار طالب أو جروب
Choose a group OR a track, not both|اختار جروب أو مسار، مش الاتنين
Email address is already in use by another account|الإيميل ده مستخدم في حساب تاني
End date must be after start date|تاريخ النهاية لازم يكون بعد البداية
End date is before start date|تاريخ النهاية قبل البداية
First name required|اكتب الاسم الأول
Edit reason is required|اكتب سبب التعديل
File is required|اختار ملف
Campus assignment is required for this role|الوظيفة دي لازم يبقى ليها فرع
Campus selection is required|اختار الفرع
Password must be at least 10 characters|الباسورد 10 حروف على الأقل
Qualification is required|اكتب المؤهل
Campus is required — please select a campus|اختار الفرع
City must be at least 2 characters|اسم المدينة قصير — حرفين على الأقل
A bonus/deduction is already recorded for this teacher on this session|فيه مكافأة أو خصم متسجّل للمدرب على الحصة دي قبل كده
A branch or place with this name already exists|فيه فرع أو مكان بنفس الاسم
A campus with this code already exists|فيه فرع بنفس الكود
A group is outside this period or your places|فيه جروب برّه الفترة دي أو برّه أماكنك
A group with this name and section already exists in this branch. Choose another name or section.|فيه جروب بنفس الاسم والقسم في الفرع ده. اختار اسم أو قسم تاني.
A minimum top-up rule needs an amount|قاعدة أقل شحن محتاجة مبلغ
A parent cannot refer their own child|ولي الأمر ماينفعش يرشّح ابنه
A parent renews the subscription|ولي الأمر هو اللي بيجدد الاشتراك
A partner with this name already exists|فيه شريك بنفس الاسم
A payment proof on the old invoice is waiting for review. Review it first.|فيه إيصال دفع على الفاتورة القديمة مستني مراجعة. راجعه الأول.
A percentage cannot be more than 100|النسبة ماينفعش تزيد عن 100
A period is 3 months at most|الفترة 3 شهور بالكتير
A print batch must contain at least one certificate|لازم تختار شهادة واحدة على الأقل للطباعة
A refund on the old invoice is waiting for approval. Approve or reject it first.|فيه استرداد على الفاتورة القديمة مستني موافقة. وافق عليه أو ارفضه الأول.
A revoked certificate cannot be copied|الشهادة الملغية ماينفعش تتنسخ
A room with this name already exists in this campus.|فيه قاعة بنفس الاسم في الفرع ده.
A substitute has already accepted this — ask them to decline first, or contact an admin|فيه مدرب بديل وافق قبل كده. اطلب منه يعتذر الأول، أو كلّم الإدارة.
A teacher with this CNIC already exists|فيه مدرب بنفس الرقم القومي
A teacher with this email already exists|فيه مدرب بنفس الإيميل
A track with this name already exists|فيه مسار بنفس الاسم
A user with this email already exists in the system.|فيه حساب بنفس الإيميل.
Absence requests need at least 6 hours notice before the session — use the force-majeure option for a genuine emergency|طلب الغياب لازم قبل الحصة بـ 6 ساعات على الأقل. لو ظرف طارئ اختار «ظرف قهري».
Access denied.|مالكش صلاحية هنا.
Account not found|الحساب مش موجود
Account not found in your places|الحساب مش موجود في أماكنك
Activities are played by the student|الأنشطة بيلعبها الطالب بس
Add at least one piece to the deal|ضيف بند واحد على الأقل للاتفاق
Address is required|اكتب العنوان
Address must be at least 5 characters|العنوان قصير — اكتب 5 حروف على الأقل
Admin can only manage teachers in their assigned campus|تقدر تدير مدربين أماكنك بس
Already charged for this period|اتحاسب على الفترة دي قبل كده
Already ended|خلص قبل كده
Already handed in|اتسلّم قبل كده
Already revoked|اتلغت قبل كده
Amount is too large|المبلغ كبير أوي
An agreement with this key already exists|فيه اتفاقية بنفس الكود
An excuse for this session was already sent|اتبعت عذر للحصة دي قبل كده
Another person must approve your count|لازم حد تاني يوافق على الجرد بتاعك
Another person must approve your transfer|لازم حد تاني يوافق على التحويل بتاعك
Answer the three questions (1 to 5)|جاوب التلات أسئلة (من 1 لـ 5)
Assign an instructor to this group first|حط مدرب للجروب الأول
At least one attendance record required|سجّل حضور طالب واحد على الأقل
At least one fee item is required|ضيف بند واحد على الأقل
At most 62 days at a time|62 يوم بالكتير في المرة
Attach the Excel file|ارفع ملف الإكسيل
Attach the transfer receipt|ارفع إيصال التحويل
Automatic WhatsApp needs a WhatsApp Business API account first|الواتساب التلقائي محتاج حساب WhatsApp Business API الأول
Bad action|الطلب ده مش مظبوط
Bad month|الشهر مش مظبوط
Bad request|الطلب مش مظبوط
Bad settings|الإعدادات مش مظبوطة
Bad subject|الكورس مش مظبوط
Bad times|المواعيد مش مظبوطة
Basic salary cannot be negative|المرتب الأساسي ماينفعش يكون بالسالب
Being approved right now|حد بيوافق عليه دلوقتي — استنى لحظة
Being issued right now|بتطلع دلوقتي — استنى لحظة
Calculated net salary cannot be negative|صافي المرتب ماينفعش يكون بالسالب
Campus is required for provisioning|اختار الفرع
Cannot action proof for an invoice outside your places|الفاتورة دي مش في أماكنك
Cannot approve proof for a cancelled invoice|الفاتورة ملغية — ماينفعش توافق على إيصالها
Cannot assign classes to an inactive teacher|المدرب ده موقوف — ماينفعش ياخد جروبات
Cannot delete a course that is currently offered to a group|الكورس ده شغال في جروب — ماينفعش يتمسح
Cannot delete a course that still has levels — delete its levels first|الكورس فيه مستويات — امسحها الأول
Cannot delete a level that still has groups assigned to it|المستوى ده عليه جروبات — ماينفعش يتمسح
Cannot delete a statement for a different campus|الكشف ده تبع فرع تاني
Cannot delete a track that still has courses assigned to it|المسار فيه كورسات — ماينفعش يتمسح
Cannot edit scores on published grading scheme|الدرجات دي اتنشرت — ماينفعش تتعدّل
Cannot generate invoice for a student outside your places|الطالب ده مش في أماكنك
Cannot mark attendance for an inactive teacher|المدرب ده موقوف
Cannot modify an invoice outside your places|الفاتورة دي مش في أماكنك
Cannot modify enrollment in a locked academic year.|السنة دي مقفولة — ماينفعش تعدّل فيها.
Cannot move a teacher to a different campus|ماينفعش تنقل المدرب لفرع تاني
Cannot record a payment on a cancelled invoice|الفاتورة ملغية — ماينفعش تسجّل عليها دفعة
Cannot record payment for an invoice outside your places|الفاتورة دي مش في أماكنك
Cannot regenerate a statement for a different campus|الكشف ده تبع فرع تاني
Cannot remove enrollment from a locked academic year.|السنة دي مقفولة — ماينفعش تشيل منها.
Card code is required|اكتب كود الكارت
Check the dates of the deal|راجع تواريخ الاتفاق
Check the period|راجع الفترة
Choose a category|اختار البند
Choose a classmate|اختار زميل
Choose a different group|اختار جروب تاني
Choose a face|اختار وش
Choose a group, a place or students|اختار جروب أو مكان أو طلاب
Choose a level for every rubric line|اختار تقدير لكل سطر
Choose a payment method|اختار طريقة الدفع
Choose a place or people|اختار مكان أو ناس
Choose a session|اختار حصة
Choose hours to add or a time|اختار ساعات زيادة أو ميعاد
Choose how the money is given back|اختار الفلوس هترجع إزاي
Choose how you want the money back|اختار عايز الفلوس ترجع إزاي
Choose one of your branches (company accounts need every place)|اختار فرع من فروعك (حسابات الشركة محتاجة كل الأماكن)
Choose one of your places (a price for everywhere needs every place)|اختار مكان من أماكنك (سعر لكل الأماكن محتاج صلاحية كل الأماكن)
Choose one student, or two siblings for the same session|اختار طالب واحد، أو أخين في نفس الحصة
Choose the account and the statement file|اختار الحساب وملف الكشف
Choose the child|اختار الطفل
Choose the date|اختار التاريخ
Choose the discount type for the welcome discount|اختار نوع خصم الترحيب
Choose the end of the period|اختار آخر الفترة
Choose the payment date|اختار تاريخ الدفع
Choose the period (from / to)|اختار الفترة (من / لحد)
Choose the place and the level|اختار المكان والمستوى
Choose the place, level or group|اختار المكان أو المستوى أو الجروب
Choose the start date|اختار تاريخ البداية
Choose the start of the period|اختار أول الفترة
Choose the weekly time|اختار الميعاد الأسبوعي
Choose two different accounts|اختار حسابين مختلفين
Choose what the rule applies to|اختار القاعدة على إيه
Choose where each rule applies|اختار كل قاعدة تمشي فين
Choose why the student is not continuing|اختار الطالب مش مكمّل ليه
City is required|اكتب المدينة
Class does not belong to the teacher's campus|الجروب ده مش في فرع المدرب
Class section does not belong to the teacher's campus|الجروب ده مش في فرع المدرب
Class section is required.|اختار الجروب.
Cloudinary upload folder is not configured. Set CLOUDINARY_UPLOAD_FOLDER.|رفع الملفات لسه مش متظبط — كلّم الإدارة.
Colour must look like #1d4ed8|اللون لازم يكون زي ‎#1d4ed8
Company settings need every place|إعدادات الشركة محتاجة صلاحية كل الأماكن
Content is required|اكتب المحتوى
Could not build the statement|الكشف مااتعملش — جرّب تاني
Could not make a username|ماقدرناش نعمل اسم مستخدم — جرّب تاني
Could not read the file — save it as .xlsx or .csv|الملف ماتقراش — احفظه ‎.xlsx أو ‎.csv
Could not save|مااتحفظش — جرّب تاني
Could not start the online payment. Please try again later.|الدفع الأونلاين مابدأش. جرّب كمان شوية.
Could not take a certificate number, try again|رقم الشهادة مااتاخدش — جرّب تاني
Course is required|اختار الكورس
Current password is required|اكتب الباسورد الحالي
Date must be in YYYY-MM-DD format|التاريخ مش مظبوط — اختاره من النتيجة
Date of birth is required|اكتب تاريخ الميلاد
Day must be between 1 (Monday) and 7 (Sunday).|اليوم مش مظبوط
Decline reason must be at least 5 characters|سبب الاعتذار قصير — اكتب 5 حروف على الأقل
Description should be detailed|اكتب الوصف بتفصيل أكتر
Designation is required|اكتب الوظيفة
Each manual line needs a name and an amount|كل سطر يدوي محتاج اسم ومبلغ
Edit reason must be at least 3 characters|سبب التعديل قصير — اكتب 3 حروف على الأقل
Emergency contact is required|اكتب رقم للطوارئ
Employee User ID is required|اختار الموظف
Enough for today|كفاية كده النهارده
Enter a real date of birth|اكتب تاريخ ميلاد صحيح
Enter a valid amount|اكتب مبلغ صحيح
Enter a valid phone number|اكتب رقم موبايل صحيح
Enter your email or phone number|اكتب إيميلك أو رقم موبايلك
Enter your teaching subject or specialization|اكتب تخصصك
Expense belongs to a different campus|المصروف ده تبع فرع تاني
Experience cannot be negative|سنين الخبرة ماينفعش تكون بالسالب
Experience cannot exceed 50 years|سنين الخبرة 50 بالكتير
Father name is required|اكتب اسم الأب
Father's name is required|اكتب اسم الأب
Fee description is required|اكتب وصف البند
File exceeds maximum size of 4MB|الملف أكبر من 4 ميجا
File storage is not set up|رفع الملفات لسه مش متظبط — كلّم الإدارة
File upload is not configured|رفع الملفات لسه مش متظبط — كلّم الإدارة
Finish or remove a goal first (10 open goals at most)|خلّص أو شيل هدف الأول (10 أهداف مفتوحة بالكتير)
First name cannot be empty|اكتب الاسم الأول
First name is required|اكتب الاسم الأول
First name must be at least 2 characters|الاسم الأول قصير — حرفين على الأقل
Full Arabic name is required|اكتب الاسم بالعربي كامل
Full address is required|اكتب العنوان كامل
Full name must be at least 3 characters|الاسم قصير — 3 حروف على الأقل
Give a reason|اكتب السبب
Give a short reason|اكتب سبب قصير
Give points to every written-code answer|حط درجة لكل سؤال كود مكتوب
Group missing|اختار الجروب
Guardian first name is required|اكتب اسم ولي الأمر
Guardian first name must be at least 2 characters|اسم ولي الأمر قصير — حرفين على الأقل
Guardian last name is required|اكتب اسم عيلة ولي الأمر
Guardian phone is required|اكتب موبايل ولي الأمر
INVOICE_ALREADY_PAID: Cannot change status of a fully paid invoice.|الفاتورة مدفوعة كلها — ماينفعش تغيّر حالتها.
Insufficient permissions|مالكش صلاحية تعمل ده
Interview date is required|اختار ميعاد المقابلة
Invalid JSON body|الطلب مش مظبوط — حدّث الصفحة وجرّب تاني
Invalid JSON payload|الطلب مش مظبوط — حدّث الصفحة وجرّب تاني
Invalid JSON|الطلب مش مظبوط — حدّث الصفحة وجرّب تاني
Invalid WhatsApp number|رقم الواتساب مش مظبوط
Invalid backup id|النسخة الاحتياطية دي مش مظبوطة
Invalid body|الطلب مش مظبوط — حدّث الصفحة وجرّب تاني
Invalid class ID|الجروب ده مش مظبوط
Invalid class section ID|الجروب ده مش مظبوط
Invalid date format|التاريخ مش مظبوط — اختاره من النتيجة
Invalid dates|التواريخ مش مظبوطة
Invalid emergency contact|رقم الطوارئ مش مظبوط
Invalid emergency contact phone number format|رقم الطوارئ مش مظبوط
Invalid file format. Only JPG, PNG, and PDF are allowed.|نوع الملف مش مسموح: JPG أو PNG أو PDF بس.
Invalid file format. Only PDF documents are accepted.|نوع الملف مش مسموح: PDF بس.
Invalid form data|البيانات مش مظبوطة — راجعها
Invalid guardian phone number|موبايل ولي الأمر مش مظبوط
Invalid image format. Only JPEG, PNG, and GIF are accepted.|نوع الصورة مش مسموح: JPEG أو PNG أو GIF بس.
Invalid invoice ID|الفاتورة دي مش مظبوطة
Invalid phone number|رقم الموبايل مش مظبوط
Invalid phone number format|رقم الموبايل مش مظبوط
Invalid phone number format (e.g. 01012345678)|رقم الموبايل مش مظبوط (زي 01012345678)
Invalid request|الطلب مش مظبوط
Invalid student ID|الطالب ده مش مظبوط
Invoice does not have a pending proof|الفاتورة دي مالهاش إيصال مستني مراجعة
Invoice is already fully paid|الفاتورة مدفوعة كلها
Invoice is already paid or cancelled|الفاتورة مدفوعة أو ملغية
Invoice not found, or it is already paid/cancelled.|الفاتورة مش موجودة، أو مدفوعة أو ملغية.
Join again|ادخل الحصة تاني
Keep at least one payment method active|سيب طريقة دفع واحدة شغالة على الأقل
Label required|اكتب الاسم
Last name cannot be empty|اكتب اسم العيلة
Last name is required|اكتب اسم العيلة
Last name must be at least 2 characters|اسم العيلة قصير — حرفين على الأقل
Lessons are not switched on|الدروس لسه مش شغالة
Lessons are not switched on yet|الدروس لسه مش شغالة
Level name is required|اكتب اسم المستوى
Links must start with https://|اللينك لازم يبدأ بـ https://
Managers record experience|المديرين بس اللي بيسجّلوا الخبرة
Maximum 100 records per submission|100 سطر بالكتير في المرة
Maximum 20 fee items per challan|20 بند بالكتير في الفاتورة
Message appears to be spam. Please remove excessive links and try again.|الرسالة فيها لينكات كتير. شيلها وجرّب تاني.
Message must be at least 10 characters|الرسالة قصيرة — 10 حروف على الأقل
Message too long|الرسالة طويلة أوي
Move one student at a time|انقل طالب واحد في المرة
Must be a valid hex color|اللون مش مظبوط
Must be at least 1 month|شهر واحد على الأقل
Must be at least 1 session|حصة واحدة على الأقل
Name is required|اكتب الاسم
Name too long|الاسم طويل أوي
National ID is required|اكتب الرقم القومي
Net salary cannot be negative. Adjust basic salary, allowances, or deductions.|صافي المرتب ماينفعش يكون بالسالب. راجع الأساسي والبدلات والخصومات.
Net salary cannot be negative. Adjust basic salary, overtime, or deductions.|صافي المرتب ماينفعش يكون بالسالب. راجع الأساسي والإضافي والخصومات.
No active academic year found.|مفيش سنة شغالة متحددة.
No active academic year is set|مفيش سنة شغالة متحددة
No campus context found for this account|الحساب ده مالوش فرع متحدد
No free username|مفيش اسم مستخدم فاضي
No hint for this question|السؤال ده مالوش تلميح
No lines with a date and an amount were found in the file|مفيش سطور فيها تاريخ ومبلغ في الملف
No live lesson with this code now|مفيش حصة شغالة بالكود ده دلوقتي
No main branch, and the system is already working|مفيش فرع رئيسي، والسيستم شغال بالفعل
No parent found with this referral code or phone number|مفيش ولي أمر بكود الترشيح أو الرقم ده
No picture|مفيش صورة
No student account|مفيش حساب طالب
No teacher profile for this account|الحساب ده مالوش ملف مدرب
Not allowed|مش مسموح
Not allowed to upload here|مش مسموح ترفع هنا
Not assigned to this class section|الجروب ده مش بتاعك
Not enough money in the wallet|المحفظة مفيهاش فلوس كفاية
Not handed in yet|لسه مااتسلّمش
Not in this group|مش في الجروب ده
Not used here|مش مستخدم هنا
Not your branch|ده مش فرعك
Not your student|ده مش طالب عندك
Nothing left to pay|مفيش حاجة باقية للدفع
Nothing to charge|مفيش حاجة تتحاسب
Nothing to check|مفيش حاجة للمراجعة
Nothing to decide|مفيش حاجة مستنية قرار
Nothing to hand in yet|لسه مفيش حاجة تتسلّم
Nothing to release|مفيش حاجة تتفك
Nothing to save|مفيش حاجة تتحفظ
Online payment is not available yet|الدفع الأونلاين لسه مش متاح
Only Super Admin manages permissions|السوبر أدمن بس اللي بيدير الصلاحيات
Only Super Administrators can create Account Manager accounts.|السوبر أدمن بس اللي يعمل الحساب ده.
Only Super Administrators can create administrator accounts.|السوبر أدمن بس اللي يعمل حساب أدمن.
Only Super Administrators can manage role permissions.|السوبر أدمن بس اللي بيدير الصلاحيات.
Only Super Administrators can view the reserve fund ledger|السوبر أدمن بس اللي يشوف دفتر الاحتياطي
Only Superadmin/Admin can trigger backfill.|الأدمن بس اللي يعمل ده.
Only Teachers and Admins can access attendance templates|المدربين والأدمن بس
Only a draft can be deleted|المسودة بس هي اللي تتمسح
Only a draft can change — an approved statement is frozen|المسودة بس هي اللي تتعدّل — الكشف المعتمد مقفول
Only a free goal is moved by hand|الهدف الحر بس هو اللي بيتحرّك بالإيد
Only a manager can approve discounts|المدير بس اللي يوافق على الخصومات
Only a manager can give this discount|المدير بس اللي يدي الخصم ده
Only accountants and administrators can delete salary slips|المحاسب والأدمن بس اللي يمسحوا القسيمة
Only accountants and administrators can edit salary slips|المحاسب والأدمن بس اللي يعدّلوا القسيمة
Only accountants and administrators can generate salary slips|المحاسب والأدمن بس اللي يطلّعوا القسيمة
Only admins can access attendance templates|الأدمن بس
Only branch staff print the passport|موظفين الفرع بس اللي يطبعوا الجواز
Only finance managers can access the unified ledger|مسؤولين الفلوس بس اللي يفتحوا الدفتر
Only finance staff and admins can export expenses|موظفين الحسابات والأدمن بس اللي يصدّروا المصاريف
Only finance staff and admins can view expenses|موظفين الحسابات والأدمن بس اللي يشوفوا المصاريف
Only finance staff can delete P&L statements|موظفين الحسابات بس اللي يمسحوا كشف الأرباح
Only finance staff can export fee reports|موظفين الحسابات بس اللي يصدّروا التقارير دي
Only finance staff can generate P&L statements|موظفين الحسابات بس اللي يعملوا كشف الأرباح
Only finance staff can generate invoices|موظفين الحسابات بس اللي يطلّعوا الفواتير
Only finance staff can record expenses|موظفين الحسابات بس اللي يسجّلوا المصاريف
Only finance staff can regenerate P&L statements|موظفين الحسابات بس اللي يعيدوا حساب الكشف
Only finance staff can view expense metadata settings|موظفين الحسابات بس
Only finance staff may change the group price|موظفين الحسابات بس اللي يغيّروا سعر الجروب
Only for your own places (a company period needs every place)|لأماكنك بس (فترة للشركة كلها محتاجة كل الأماكن)
Only guardians can access this endpoint|ولي الأمر بس
Only managers change homework rules|المديرين بس اللي يغيّروا قواعد الواجبات
Only parents accept group rules|ولي الأمر بس اللي يوافق على قواعد الجروب
Only parents and guardians can apply for leave on behalf of students.|ولي الأمر بس اللي يقدّم إجازة للطالب.
Only photos and videos|صور وفيديوهات بس
Only photos or PDF|صور أو PDF بس
Only someone who sees all places can make an instructor work in every place|اللي شايف كل الأماكن بس يقدر يخلّي المدرب يشتغل في كل مكان
Only someone with refund approval can do this|محتاج صلاحية الموافقة على الاسترداد
Only someone with the “Group capacity” permission can add a student to a full group|الجروب كامل — محتاج صلاحية «سعة الجروب» علشان تضيف زيادة
Only someone with the “Group capacity” permission can move a student into a full group|الجروب كامل — محتاج صلاحية «سعة الجروب» علشان تنقل له زيادة
Only student and parent portal accounts can be reset here.|هنا باسورد الطلاب وأولياء الأمور بس.
Only the parent books|ولي الأمر هو اللي بيحجز
Only the parent can ask for the next level|ولي الأمر بس اللي يطلب المستوى الجاي
Only the parent can reply|ولي الأمر بس اللي يرد
Only the parent can share the passport|ولي الأمر بس اللي يشارك الجواز
Only the person who made it can cancel it|اللي عمله بس هو اللي يلغيه
Only the student takes the quiz|الطالب بس هو اللي بيحل الكويز
Only «make default» is allowed here|هنا ينفع «خلّيه الأساسي» بس
Opening a lesson for one student is switched off in LMS settings|فتح درس لطالب واحد مقفول من إعدادات المنصة
Order must be at least 1|الترتيب يبدأ من 1
Paid or partially paid invoices cannot be cancelled|الفاتورة المدفوعة (أو جزء منها) ماينفعش تتلغي
Paid or partially paid invoices cannot be edited|الفاتورة المدفوعة (أو جزء منها) ماينفعش تتعدّل
Parents can hand in only for young children|ولي الأمر بيسلّم للأطفال الصغيرين بس
Parents see the lessons summary only|ولي الأمر بيشوف ملخص الدروس بس
Password must be at least 6 characters|الباسورد 6 حروف على الأقل
Password must be at least 8 characters|الباسورد 8 حروف على الأقل
Password must be at least 8 characters long|الباسورد 8 حروف على الأقل
Pay statements are not shown to instructors (Salary slips → settings)|كشف الأجر مقفول للمدربين (قسايم المرتب ← الإعدادات)
Phone number is required|اكتب رقم الموبايل
Pick a day|اختار يوم
Pick the kind|اختار النوع
Pick the track / course / level|اختار المسار أو الكورس أو المستوى
Please provide at least a brief description|اكتب وصف قصير على الأقل
Printing is not available for this certificate — ask the branch|طباعة الشهادة دي مش متاحة — كلّم الفرع
Reason must be at least 5 characters|السبب قصير — اكتب 5 حروف على الأقل
Refunds are not allowed for this group (refund rules)|الاسترداد مش مسموح للجروب ده (قواعد الاسترداد)
Reissue the cancelled invoice before editing it|طلّع الفاتورة الملغية من تاني قبل ما تعدّلها
Relationship is required|اختار صلة القرابة
Reply must be at least 5 characters|الرد قصير — اكتب 5 حروف على الأقل
Reserve contribution cannot exceed the SuperAdmin profit allocation|الاحتياطي ماينفعش يزيد عن نصيبك من الربح
Roll number must be 20 characters or fewer|الرقم 20 حرف بالكتير
Run Initial Setup first.|شغّل «الإعداد الأول» قبل كده.
SUPER_ADMIN only|للسوبر أدمن بس
Salary slips are not shown to instructors (Salary slips → settings)|قسايم المرتب مقفولة للمدربين (قسايم المرتب ← الإعدادات)
Send a photo (JPEG / PNG), up to 600 KB|ابعت صورة (JPEG / PNG) لحد 600 كيلو
Send the statement file|ارفع ملف الكشف
Sending money to company accounts is switched off (Accounts & Cash → Settings)|التحويل لحسابات الشركة مقفول (الحسابات والخزنة ← الإعدادات)
Set the times of at least one group first|حط مواعيد جروب واحد على الأقل الأول
Some pieces did not arrive|فيه أجزاء ماوصلتش — جرّب تاني
Some selected students are not active in this group|فيه طلاب من اللي اخترتهم مش شغالين في الجروب
Some students are not in this group|فيه طلاب مش في الجروب ده
Staff add album moments|الموظفين بس اللي بيضيفوا للألبوم
Staff only|للموظفين بس
Still running|لسه شغال
Student is already enrolled in this class section for this year|الطالب متسجّل في الجروب ده بالفعل
Student is already enrolled in this section for this year|الطالب متسجّل في الجروب ده بالفعل
Student is not in this group|الطالب مش في الجروب ده
Student not found in your places|الطالب مش موجود في أماكنك
Student not in this group|الطالب مش في الجروب ده
Students cannot access the directory|الطالب مايقدرش يفتح الدليل
Students send the photo|الطالب هو اللي بيبعت الصورة
Substitutes can only be suggested for an approved absence|البديل بيتقترح بعد ما الغياب يتوافق عليه
Super Admin always has full access and cannot be restricted.|السوبر أدمن صلاحياته كاملة ومابتتقفلش.
Super Administrator accounts must be created through the protected bootstrap process.|حساب السوبر أدمن مابيتعملش من هنا.
Teacher HR attendance is recorded by campus administration only|حضور المدرب بتسجّله إدارة الفرع بس
Teacher is required.|اختار المدرب.
Teachers cannot mark their own HR attendance|المدرب مايسجّلش حضوره بنفسه
Thank-you notes are sent by students|رسايل الشكر بيبعتها الطلاب
That group is in another branch|الجروب ده في فرع تاني
The absence must be approved before assigning a substitute|لازم الغياب يتوافق عليه قبل ما تحط بديل
The absence must be approved first|لازم الغياب يتوافق عليه الأول
The activity file could not be read|ملف النشاط ماتقراش
The amount must be more than 0|المبلغ لازم يكون أكبر من صفر
The amount must be more than zero|المبلغ لازم يكون أكبر من صفر
The attachment must be uploaded here|المرفق لازم يترفع من هنا
The catalogue needs every place|الكتالوج محتاج صلاحية كل الأماكن
The ceremony date has passed|ميعاد الحفلة عدّى
The columns were not found — use the template (the first line must stay as it is)|الأعمدة مش موجودة — استخدم النموذج (أول سطر يفضل زي ما هو)
The diary is written by the student|اليوميات بيكتبها الطالب
The discount is not active|الخصم مش شغال
The end must be on or after the start|النهاية لازم تكون بعد البداية
The file is larger than 5 MB|الملف أكبر من 5 ميجا
The file is not in the right place|الملف مش في مكانه الصح
The group already uses the newest version|الجروب على أحدث نسخة بالفعل
The invoice no longer has that much paid on it|الفاتورة مابقاش مدفوع عليها المبلغ ده
The invoice was just changed; try again|الفاتورة لسه متغيّرة حالاً — جرّب تاني
The lesson has nothing for students yet|الدرس لسه مفيهوش حاجة للطلاب
The link is not valid|اللينك مش مظبوط
The link must start with https://|اللينك لازم يبدأ بـ https://
The live lesson ended|الحصة خلصت
The new group has no level set|الجروب الجديد مالوش مستوى
The new group is finished or closed|الجروب الجديد خلص أو مقفول
The old invoice was just changed; try again|الفاتورة القديمة لسه متغيّرة حالاً — جرّب تاني
The period can be at most 6 months|الفترة 6 شهور بالكتير
The period can be at most one year|الفترة سنة بالكتير
The period is already over|الفترة خلصت
The receipt could not be uploaded. Please try again.|الإيصال ماترفعش. جرّب تاني.
The rules were just updated — please read them again|القواعد اتحدّثت — اقراها تاني
The score must be between 0 and the maximum|الدرجة لازم تكون من صفر لحد الدرجة الكاملة
The slip is empty: add a basic salary or the group pay|القسيمة فاضية: ضيف مرتب أساسي أو أجر الجروبات
The stop was removed from the video|الوقفة دي اتشالت من الفيديو
The student attended this session|الطالب حضر الحصة دي
The student is already in the new group|الطالب في الجروب الجديد بالفعل
The student is not active in this group|الطالب مش شغال في الجروب ده
The student is not in that group|الطالب مش في الجروب ده
The student is not in this group|الطالب مش في الجروب ده
The student was just changed in the old group; try again|الطالب لسه متغيّر حالاً في الجروب القديم — جرّب تاني
The substitute cannot be the same teacher who is absent|البديل ماينفعش يكون هو المدرب الغايب
There is no active deal for this period|مفيش اتفاق شغال للفترة دي
There is no pending proof to action|مفيش إيصال مستني مراجعة
There is no session of this group on that day|الجروب مالوش حصة في اليوم ده
There is not that much in this cash box|الخزنة دي مفيهاش المبلغ ده
These two are not siblings|الاتنين دول مش إخوات
This One-to-One is not in your places|الـ One-to-One ده مش في أماكنك
This One-to-One is not yours|الـ One-to-One ده مش بتاعك
This agreement is not for your account|الاتفاقية دي مش لحسابك
This agreement was updated — please read the new version|الاتفاقية اتحدّثت — اقرا النسخة الجديدة
This announcement is not in your places|الإعلان ده مش في أماكنك
This application has already been approved.|الطلب ده اتوافق عليه قبل كده.
This assignment does not take code|الواجب ده مابياخدش كود
This assignment does not take files|الواجب ده مابياخدش ملفات
This assignment does not take links|الواجب ده مابياخدش لينكات
This assignment does not take text|الواجب ده مابياخدش كتابة
This assignment has already been responded to|اترد عليه قبل كده
This branch already has a star this month|الفرع ده عنده نجم الشهر بالفعل
This can be answered only after it is marked as solved|الرد بيتفتح بعد ما تتعلّم «اتحلّت»
This complaint is closed|الشكوى دي اتقفلت
This contract is not one of the partner contracts|العقد ده مش من عقود الشريك
This course already has a level with that order number|فيه مستوى بنفس الترتيب في الكورس ده
This course cannot be renewed|الكورس ده مابيتجددش
This device already joined with another name — ask the instructor|الجهاز ده دخل باسم تاني — كلّم المدرب
This discount is applied automatically; there is no need to give it by hand|الخصم ده بيتحط لوحده — مش محتاج تديه بإيدك
This discount is not active|الخصم ده مش شغال
This discount type does not apply to that group|نوع الخصم ده مابيمشيش على الجروب ده
This discount type is switched off or outside its dates|نوع الخصم ده مقفول أو برّه تواريخه
This enrollment is already withdrawn.|الطالب متشال من الجروب بالفعل.
This enrollment is not withdrawn, so there is nothing to reinstate|الطالب موجود في الجروب أصلاً
This excuse can no longer be withdrawn|العذر ده مابقاش ينفع يتسحب
This excuse was already decided|العذر ده اتقرر فيه قبل كده
This group already has an extra session on that day|الجروب ليه حصة إضافية في اليوم ده بالفعل
This group does not allow installments — approve for the full remaining balance|الجروب ده مابيسمحش بالتقسيط — وافق على الباقي كله
This group does not allow installments — the full remaining balance must be paid at once|الجروب ده مابيسمحش بالتقسيط — لازم الباقي يتدفع كله
This group does not allow paying in installments — the full remaining balance must be paid at once|الجروب ده مابيسمحش بالتقسيط — لازم الباقي يتدفع كله
This group has no course/level|الجروب ده مالوش كورس أو مستوى
This group has no course/level assigned yet — set one before assigning an instructor|الجروب لسه مالوش كورس ومستوى — حددهم قبل المدرب
This group has no instructor assigned yet|الجروب لسه مالوش مدرب
This group has no level set|الجروب ده مالوش مستوى
This group is already completed|الجروب ده خلص بالفعل
This group is finished|الجروب ده خلص
This group is not in your places|الجروب ده مش في أماكنك
This guardian is already linked to the student|ولي الأمر ده مربوط بالطالب بالفعل
This holiday belongs to another branch or the whole company|الإجازة دي تبع فرع تاني أو الشركة كلها
This invoice is already fully paid|الفاتورة مدفوعة كلها
This invoice is already paid or cancelled|الفاتورة مدفوعة أو ملغية
This is already added|ده متضاف بالفعل
This is not a valid .h5p file|الملف ده مش H5P سليم
This is not a valid .h5p file (h5p.json missing)|الملف ده مش H5P سليم
This is not an Excel (.xlsx) file — download the template and fill it|الملف ده مش إكسيل (‎.xlsx) — نزّل النموذج واملاه
This is not your child|ده مش من ولادك
This is the instructor’s main place — change it on the instructor page|ده المكان الأساسي للمدرب — غيّره من صفحة المدرب
This leave request has already been reviewed.|طلب الإجازة ده اتراجع قبل كده.
This lesson is not in the group’s published curriculum|الدرس ده مش في المنهج المنشور بتاع الجروب
This level does not belong to the chosen course|المستوى ده مش تبع الكورس اللي اخترته
This level does not belong to the entry's course|المستوى ده مش تبع الكورس ده
This level has no published curriculum|المستوى ده مالوش منهج منشور
This live lesson has ended|الحصة دي خلصت
This month is already closed|الشهر ده مقفول بالفعل
This name is already on another device — ask the instructor|الاسم ده داخل من جهاز تاني — كلّم المدرب
This partner has places or contracts — stop it instead of deleting|الشريك ده ليه أماكن أو عقود — وقّفه بدل ما تمسحه
This person has no portal account yet.|الشخص ده لسه مالوش حساب.
This place is not one of the partner places|المكان ده مش من أماكن الشريك
This place is not yours|المكان ده مش بتاعك
This portal account is disabled. Enable it first (Credential Management).|الحساب ده متوقف. شغّله الأول من «حسابات الدخول».
This price is not in your places|السعر ده مش في أماكنك
This quiz has no questions yet|الكويز ده لسه مفيهوش أسئلة
This quiz is not done on paper|الكويز ده مش ورقي
This refund was already handled|الاسترداد ده خلص قبل كده
This report was already sent|التقرير ده اتبعت قبل كده
This report was already sent and cannot be changed|التقرير ده اتبعت ومابقاش ينفع يتعدّل
This request cannot be cancelled now|الطلب ده مابقاش ينفع يتلغي
This request has already been responded to|الطلب ده اترد عليه قبل كده
This request is already closed|الطلب ده مقفول بالفعل
This request is closed|الطلب ده مقفول
This request is not in your places|الطلب ده مش في أماكنك
This request was already handled|الطلب ده خلص قبل كده
This roll number is already assigned to another student in this section.|الرقم ده مع طالب تاني في الجروب.
This session already has a substitute assigned or pending|الحصة دي ليها بديل أو مستنية رد بديل
This session cannot be rated (already rated, too old, or the student was absent)|الحصة دي ماينفعش تتقيّم (اتقيّمت، أو قديمة، أو الطالب كان غايب)
This site is not in the tools list (an admin can add it in LMS settings)|الموقع ده مش في قايمة الأدوات (الأدمن يقدر يضيفه من إعدادات المنصة)
This student is already in the group|الطالب في الجروب بالفعل
This student is already linked to a referral|الطالب ده مربوط بترشيح بالفعل
This student is already on the waiting list for this course/level|الطالب على قايمة الانتظار للمستوى ده بالفعل
This student is in another place|الطالب ده في مكان تاني
This student is not in your places|الطالب ده مش في أماكنك
This student is not linked to your account|الطالب ده مش مربوط بحسابك
This survey is not open (already answered, or the month has not ended yet)|الاستبيان مش مفتوح (اترد عليه، أو الشهر لسه ماخلصش)
This teacher has no session for that group on this date|المدرب مالوش حصة للجروب ده في التاريخ ده
This template is used by existing certificates and cannot be deleted|التصميم ده عليه شهادات — ماينفعش يتمسح
This top-up was already handled|الشحنة دي خلصت قبل كده
This try is already handed in|المحاولة دي اتسلّمت بالفعل
This video is already finished|الفيديو ده خلص بالفعل
This video is not ready|الفيديو ده لسه مش جاهز
This viewing link has ended|لينك المشاهدة خلص — افتح الدرس تاني
Title is required|اكتب العنوان
Title is too short|العنوان قصير أوي
Title must be at least 2 characters|العنوان قصير — حرفين على الأقل
Title must be at least 3 characters|العنوان قصير — 3 حروف على الأقل
Too many open links — remove one first|فيه لينكات مفتوحة كتير — شيل واحد الأول
Track name is required|اكتب اسم المسار
Transfers are only between brothers and sisters (same parent)|التحويل بين الإخوات بس (نفس ولي الأمر)
Try again|جرّب تاني
Two payment methods have the same name|فيه طريقتين دفع بنفس الاسم
Two rules are for the same place|فيه قاعدتين لنفس المكان
Unknown action|الطلب ده مش معروف
Unknown content type|نوع المحتوى مش معروف
Unknown discount type|نوع الخصم مش معروف
Unknown discount type for the birthday discount|نوع خصم عيد الميلاد مش معروف
Unknown discount type for the early renewal discount|نوع خصم التجديد البدري مش معروف
Unknown payment method. Choose one from the list.|طريقة الدفع مش معروفة. اختار واحدة من القايمة.
Unknown upload folder|مكان الرفع مش معروف
Unknown way of opening lessons|طريقة فتح الدروس مش معروفة
Upload the image here (our own storage)|ارفع الصورة من هنا
Use 24-hour HH:mm time, for example 09:00 or 15:30.|اكتب الوقت بنظام 24 ساعة، زي 09:00 أو 15:30.
Use small letters, numbers and dashes|حروف إنجليزي صغيرة وأرقام وشرطة بس
Valid phone number is required|اكتب رقم موبايل صحيح
Waiting for approval — approve it first|مستني موافقة — وافق عليه الأول
Waiting for the instructor|مستنيين المدرب
Withdrawing from the wallet is not allowed for this student (wallet rules)|السحب من المحفظة مش مسموح للطالب ده (قواعد المحفظة)
Write a few words|اكتب كام كلمة
Write a name for the deal|اكتب اسم للاتفاق
Write a reply|اكتب رد
Write a short summary|اكتب ملخص قصير
Write a title for the contract|اكتب عنوان للعقد
Write how many sessions the package has|اكتب الباقة فيها كام حصة
Write the amount you counted|اكتب المبلغ اللي عدّيته
Write the event name|اكتب اسم الفعالية
Write the name|اكتب الاسم
Write the partner name|اكتب اسم الشريك
Write the place name|اكتب اسم المكان
Write the reason|اكتب السبب
Write the rule|اكتب القاعدة
Write what needs to change|اكتب إيه اللي محتاج يتغيّر
Write what was said|اكتب اتقال إيه
You are not assigned to this class|الجروب ده مش بتاعك
You are not authorised to access these documents.|مالكش صلاحية على المستندات دي.
You can only add holidays for your own branch|تقدر تضيف إجازات لفرعك بس
You can only apply for leave for your linked children.|تقدر تقدّم لولادك بس.
You can only create groups in your own places|تقدر تعمل جروبات في أماكنك بس
You can only delete rooms in your campus.|تقدر تمسح قاعات فرعك بس.
You can only delete sections from your campus.|تقدر تمسح جروبات فرعك بس.
You can only edit rooms in your campus.|تقدر تعدّل قاعات فرعك بس.
You can only edit sections from your campus.|تقدر تعدّل جروبات فرعك بس.
You can only manage your own children|تقدر تتحكم في ولادك بس
You can only rate for your own children|تقدر تقيّم لولادك بس
You can only view leave history for linked children.|تقدر تشوف إجازات ولادك بس.
You can only view your linked children|تقدر تشوف ولادك بس
You can only write about your own child|تقدر تكتب عن ابنك بس
You can thank classmates of your groups|تقدر تشكر زمايلك في جروباتك بس
You cannot approve announcements|مالكش صلاحية توافق على الإعلانات
You cannot approve counts|مالكش صلاحية توافق على الجرد
You cannot approve transfers|مالكش صلاحية توافق على التحويلات
You cannot change the curriculum|مالكش صلاحية تعدّل المنهج
You cannot count cash|مالكش صلاحية تجرد الخزنة
You cannot manage accounts|مالكش صلاحية تدير الحسابات
You cannot move money|مالكش صلاحية تحوّل فلوس
You cannot open this lesson now|الدرس ده مقفول عليك دلوقتي
You cannot reconcile accounts|مالكش صلاحية تطابق الحسابات
You cannot see this place|المكان ده مش من أماكنك
You do not approve photos of this group|مش إنت اللي بتوافق على صور الجروب ده
You do not have permission to review staff applications|مالكش صلاحية تراجع طلبات التوظيف
You do not have permission to transfer records|مالكش صلاحية تنقل السجلات
You do not have permission to view this salary slip|مالكش صلاحية تشوف القسيمة دي
You must accept the Terms & Conditions to proceed.|لازم توافق على الشروط الأول.
Your child is not in this group|ابنك مش في الجروب ده
Your child rates the sessions from their own portal|ابنك بيقيّم الحصص من حسابه
Invalid date of birth|تاريخ الميلاد مش مظبوط
National ID must be 14 digits|الرقم القومي لازم يكون 14 رقم
Invalid email address|الإيميل مش مظبوط (زي name@mail.com)
dateOfBirth must be an ISO datetime string|تاريخ الميلاد مش مظبوط
joiningDate must be an ISO datetime string|تاريخ التعيين مش مظبوط
Joining date is required|اكتب تاريخ التعيين
Invalid guardian email|إيميل ولي الأمر مش مظبوط
Your instructor already approved this build|المدرب وافق على التركيبة دي بالفعل
`

/** «Group not found» → «الجروب مش موجود» */
const THINGS: Record<string, string> = {
  Activity: 'النشاط مش موجود', Agreement: 'الاتفاقية مش موجودة', Assignment: 'الواجب مش موجود', Attempt: 'المحاولة مش موجودة', Booking: 'الحجز مش موجود', Branch: 'الفرع مش موجود',
  Certificate: 'الشهادة مش موجودة', Child: 'الطفل مش موجود', Content: 'المحتوى مش موجود', Contract: 'العقد مش موجود', Excuse: 'العذر مش موجود', Family: 'العيلة مش موجودة', Fee: 'الرسم مش موجود',
  File: 'الملف مش موجود', Goal: 'الهدف مش موجود', Group: 'الجروب مش موجود', Instructor: 'المدرب مش موجود', Teacher: 'المدرب مش موجود', Invoice: 'الفاتورة مش موجودة', Lesson: 'الدرس مش موجود', Level: 'المستوى مش موجود',
  Link: 'اللينك مش موجود', 'Live lesson': 'الحصة مش موجودة', Note: 'الملاحظة مش موجودة', 'One-to-One': 'الـ One-to-One مش موجود', Parent: 'ولي الأمر مش موجود', Partner: 'الشريك مش موجود', Period: 'الفترة مش موجودة',
  Place: 'المكان مش موجود', Price: 'السعر مش موجود', Question: 'السؤال مش موجود', Quiz: 'الكويز مش موجود', 'Recorded course': 'الكورس المسجّل مش موجود', Refund: 'الاسترداد مش موجود', Report: 'التقرير مش موجود',
  Request: 'الطلب مش موجود', Session: 'الحصة مش موجودة', Statement: 'الكشف مش موجود', Student: 'الطالب مش موجود', Submission: 'التسليم مش موجود', 'Top-up': 'الشحنة مش موجودة', Upload: 'الملف مش موجود', User: 'الحساب مش موجود',
  Video: 'الفيديو مش موجود', 'Voice note': 'التسجيل مش موجود', 'Salary slip': 'القسيمة مش موجودة', 'Leave request': 'طلب الإجازة مش موجود', 'Discount type': 'نوع الخصم مش موجود', Campus: 'الفرع مش موجود', Track: 'المسار مش موجود', Course: 'الكورس مش موجود',
}

const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^This group is full \((\d+)\/(\d+)\)\..*$/, (m) => `الجروب كامل (${m[1]}/${m[2]}). حط الطالب على قايمة الانتظار، أو اختار جروب تاني، أو ضيفه زيادة.`],
  [/^The new group is full \((\d+)\/(\d+)\)\..*$/, (m) => `الجروب الجديد كامل (${m[1]}/${m[2]}). اختار جروب تاني، أو انقله زيادة بصلاحية «سعة الجروب».`],
  [/^The maximum for this discount is ([\d.,]+)(%| EGP)$/, (m) => `أقصى حد للخصم ده ${m[1]}${m[2] === '%' ? '%' : ' ج.م'}`],
  [/^Pay the fee first \(cannot move on\): ([\s\S]+)$/, (m) => `لازم الرسوم تتدفع الأول (مايكملوش): ${m[1]}`],
]

let map: Map<string, string> | null = null

/** The Arabic of an English-only server message, or null when we have none. */
export function serverMessageAr(msg: string): string | null {
  map ??= new Map(LIST.trim().split('\n').map((l) => { const i = l.indexOf('|'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
  const text = msg.trim()
  const exact = map.get(text) ?? map.get(text.replace(/\.$/, ''))
  if (exact) return exact
  const missing = text.match(/^(.{1,40}) not found\.?$/)
  if (missing && THINGS[missing[1]]) return THINGS[missing[1]]
  for (const [re, ar] of PATTERNS) { const m = text.match(re); if (m) return ar(m) }
  return null
}
