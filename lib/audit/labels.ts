// Plain names for the change log (shared by /dashboard/audit and the staff page «Last activity»). Pure, client-safe.

export const AUDIT_TYPE_AR: Record<string, string> = {
  StaffDeputy: 'نايب موظف', QualityVisit: 'زيارة جودة', StaffExit: 'تسليم موظف ساب الشغل', StaffApplicationRequest: 'متقدم للشغل', PayDeal: 'اتفاق أجر', StaffAdvance: 'سلفة موظف', PayExtra: 'مكافأة أو خصم', NewStudentCredit: 'طالب جديد لموظف',
  FamilyPackage: 'باقة عائلات', PackageSubscription: 'باقة طفل', MakeupBooking: 'حصة تعويض',
  Student: 'طالب', Guardian: 'ولي أمر', ClassSection: 'جروب', StudentEnrollment: 'تسجيل طالب في جروب', FeeInvoice: 'فاتورة', FeePayment: 'دفعة',
  Teacher: 'مدرب', Expense: 'مصروف', Campus: 'فرع', Level: 'مستوى', AcademicSubject: 'كورس', Track: 'تراك', User: 'حساب',
  DiscountAssignment: 'خصم لطالب / جروب', DiscountType: 'نوع خصم', Refund: 'استرداد', SalarySlip: 'قسيمة مرتب', MoneyAccount: 'خزنة / حساب',
  AccountRoute: 'ربط طريقة دفع بحساب', FeeType: 'رسوم إضافية', FeeRule: 'استثناء رسوم', Holiday: 'إجازة', PaymentMethod: 'طريقة دفع',
  PaymentAccount: 'حساب دفع للأهالي', AppSetting: 'إعداد', RolePermission: 'صلاحية دور', UserPermissionOverride: 'صلاحية شخص',
  LocationPermissionOverride: 'صلاحية مكان', SchoolDesk: 'بيانات مدرسة على اللوحة', Incident: 'حادثة', StudentPhotoConsent: 'موافقة على صور طفل', Partner: 'شريك', PartnerDeal: 'اتفاق شريك', PartnerStatementPayment: 'دفعة كشف شريك', PartnerContract: 'عقد شريك', PartnerProgramme: 'برنامج شريك', PartnerRequest: 'طلب شريك', PartnerCollection: 'تحصيل شريك', PartnerPackage: 'باقة شريك', PartnerUserLink: 'حساب بوابة شريك', EventHost: 'صاحب فعالية خاصة', EventHostPayment: 'دفعة فعالية خاصة', EventIncident: 'حادثة في فعالية', CurriculumEdition: 'نسخة منهج', Agreement: 'اتفاقية',
  GroupRule: 'قاعدة جروب', WalletTopUp: 'شحن محفظة', MoneyTransfer: 'تحويل بين الحسابات', CashCount: 'جرد خزنة', InvSupplier: 'مورد', WeekFile: 'ملف حصة مطبوع', InvOrder: 'طلب مخزون', InvRentAsk: 'طلب كيت مؤجّر', InvItem: 'صنف مخزون', InvUnit: 'وحدة مخزون (كيت / جهاز)', InvStock: 'رصيد مخزون', InvNeed: 'احتياج حصة من المخزون', InvCount: 'جرد مخزون', Budget: 'ميزانية', ExpenseCategoryDef: 'بند مصاريف',
  WalletRule: 'قاعدة المحفظة', RefundRule: 'قاعدة استرداد', BookingRule: 'قاعدة حجز', FeePolicy: 'سياسة تأخير الدفع', TeacherPenaltyPolicy: 'سياسة خصومات المدربين', PlacePrice: 'سعر في مكان', OneToOnePrice: 'سعر One-to-One', EventPrice: 'سعر فعالية',
  StudentFeeCharge: 'رسوم على طالب', InvoiceInstallment: 'قسط', WalletWithdrawal: 'سحب من المحفظة', EnrolmentCode: 'كود تسجيل', CourseUnlock: 'كورس مفتوح لأسرة', PackageTemplate: 'باقة جاهزة', PackageOffer: 'عرض باقة', PartnerAddonOrder: 'طلب إضافي لشريك',
  UserPlaceAccess: 'مكان متاح لموظف', UserGroupAccess: 'جروب متاح لموظف', Admin: 'بيانات أدمن', GuardianInvite: 'دعوة ولي أمر تاني', PickupPerson: 'شخص مسموح يستلم الطفل', TeacherAbsence: 'غياب مدرب', SubstituteAssignment: 'مدرب بديل', SessionTeacher: 'مين اشتغل الحصة',
  Announcement: 'إعلان',
  EnrollmentAttendance: 'حضور جروب', UserCredentials: 'بيانات دخول', UserPassword: 'كلمة سر', UserRole: 'دور موظف', SubjectOffering: 'مدرب الجروب', TeacherPlacePay: 'أجر مدرب في مكان', TeacherPayAdjustment: 'زيادة أو خصم لمدرب',
  JobTitle: 'مسمى وظيفي', JobTitlePermission: 'صلاحية مسمى وظيفي', TemporaryGrant: 'صلاحية مؤقتة', StaffFile: 'ملف موظف', StaffDocument: 'ورق موظف', FormDef: 'فورم',
  PartnerStatement: 'كشف حساب شريك', PartnerPaymentProof: 'إيصال تحويل شريك', GroupEntry: 'دخول جروب بعد الدفع', GroupTransfer: 'نقل طالب لجروب',
  SECRETARYProfile: 'بيانات سكرتيرة', ACCOUNTANTProfile: 'بيانات محاسب', AccountantProfile: 'بيانات محاسب', ADMINProfile: 'بيانات أدمن', BRANCH_MANAGERProfile: 'بيانات مدير فرع',
  Admission: 'طلب تسجيل', GuardianAccess: 'دخول ولي أمر', FinanceSettings: 'إعدادات الفلوس', Room: 'قاعة', TestDataWipe: 'مسح بيانات التجربة', CertificateReveal: 'إظهار شهادة',
  Referral: 'ترشيح', DatabaseBackup: 'نسخة احتياطية', LeaveRequest: 'طلب إجازة', TeacherAttendance: 'حضور مدرب', TeacherDocument: 'ورق مدرب', StudentBulkImport: 'استيراد طلاب',
}

export const AUDIT_ACTION: Record<string, [en: string, ar: string, tone: string]> = {
  CREATE: ['Added', 'إضافة', 'bg-emerald-50 text-emerald-700 border-emerald-200'], UPDATE: ['Changed', 'تعديل', 'bg-indigo-50 text-indigo-700 border-indigo-200'],
  DELETE: ['Deleted', 'مسح', 'bg-rose-50 text-rose-700 border-rose-200'], UPDATE_MANY: ['Changed many', 'تعديل جماعي', 'bg-indigo-50 text-indigo-700 border-indigo-200'],
  DELETE_MANY: ['Deleted many', 'مسح جماعي', 'bg-rose-50 text-rose-700 border-rose-200'], CREATE_MANY: ['Added many', 'إضافة جماعية', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
  // ZG08 test (18/12): the hand-written actions showed in English on the Arabic screen («APPROVE»)
  ON_BEHALF: ['Decided on behalf of a colleague', 'قرار نيابة عن زميل', 'bg-indigo-50 text-indigo-700 border-indigo-200'],
  APPROVE: ['Approved', 'اعتماد', 'bg-emerald-50 text-emerald-700 border-emerald-200'], REJECT: ['Rejected', 'رفض', 'bg-rose-50 text-rose-700 border-rose-200'],
  READ: ['Opened', 'فتح', 'bg-slate-50 text-slate-700 border-slate-200'], DOWNLOAD: ['Downloaded', 'تنزيل', 'bg-slate-50 text-slate-700 border-slate-200'],
  PAYMENT: ['Payment', 'دفع', 'bg-emerald-50 text-emerald-700 border-emerald-200'], ACCEPT_TERMS: ['Accepted the terms', 'موافقة على الشروط', 'bg-slate-50 text-slate-700 border-slate-200'],
  CANCEL: ['Cancelled', 'إلغاء', 'bg-rose-50 text-rose-700 border-rose-200'], REOPEN: ['Reopened', 'فتح تاني', 'bg-amber-50 text-amber-700 border-amber-200'],
  LOCK: ['Locked', 'قفل', 'bg-amber-50 text-amber-700 border-amber-200'], UNLOCK: ['Unlocked', 'فتح القفل', 'bg-amber-50 text-amber-700 border-amber-200'],
  CLOSE: ['Closed', 'قفل', 'bg-amber-50 text-amber-700 border-amber-200'], CONFIRM: ['Confirmed', 'تأكيد', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
  PUBLISH: ['Published', 'نشر', 'bg-emerald-50 text-emerald-700 border-emerald-200'], MOVE: ['Moved', 'نقل', 'bg-indigo-50 text-indigo-700 border-indigo-200'],
  VIEW_AS: ['Viewed as', 'عرض كأنه', 'bg-slate-50 text-slate-700 border-slate-200'], FORCE: ['Forced', 'بالإجبار', 'bg-amber-50 text-amber-700 border-amber-200'],
  INSTRUCTOR_LEFT_GROUP: ['Instructor left the group', 'مدرب ساب الجروب', 'bg-amber-50 text-amber-700 border-amber-200'], FORCE_TEACHER: ['Instructor forced', 'مدرب بالإجبار', 'bg-amber-50 text-amber-700 border-amber-200'], FORCE_ROOMS: ['Room forced', 'قاعة بالإجبار', 'bg-amber-50 text-amber-700 border-amber-200'],
  START_ANYWAY: ['Started anyway', 'بدأ بالإجبار', 'bg-amber-50 text-amber-700 border-amber-200'],
}

/** «إضافة · ولي أمر» in Arabic, «Added · Guardian» in English; unknown names stay as they are. */
export function auditLine(action: string, type: string, ar: boolean): string {
  const a = AUDIT_ACTION[action]
  return `${a ? (ar ? a[1] : a[0]) : action} · ${ar ? AUDIT_TYPE_AR[type] ?? type : type}`
}
