// Plain names for the change log (shared by /dashboard/audit and the staff page «Last activity»). Pure, client-safe.

export const AUDIT_TYPE_AR: Record<string, string> = {
  Student: 'طالب', Guardian: 'ولي أمر', ClassSection: 'جروب', StudentEnrollment: 'تسجيل طالب في جروب', FeeInvoice: 'فاتورة', FeePayment: 'دفعة',
  Teacher: 'مدرب', Expense: 'مصروف', Campus: 'فرع', Level: 'مستوى', AcademicSubject: 'كورس', Track: 'تراك', User: 'حساب',
  DiscountAssignment: 'خصم لطالب / جروب', DiscountType: 'نوع خصم', Refund: 'استرداد', SalarySlip: 'قسيمة مرتب', MoneyAccount: 'خزنة / حساب',
  AccountRoute: 'ربط طريقة دفع بحساب', FeeType: 'رسوم إضافية', FeeRule: 'استثناء رسوم', Holiday: 'إجازة', PaymentMethod: 'طريقة دفع',
  PaymentAccount: 'حساب دفع للأهالي', AppSetting: 'إعداد', RolePermission: 'صلاحية دور', UserPermissionOverride: 'صلاحية شخص',
  LocationPermissionOverride: 'صلاحية مكان', Partner: 'شريك', PartnerDeal: 'اتفاق شريك', PartnerStatementPayment: 'دفعة كشف شريك', PartnerContract: 'عقد شريك', PartnerProgramme: 'برنامج شريك', PartnerRequest: 'طلب شريك', PartnerCollection: 'تحصيل شريك', PartnerPackage: 'باقة شريك', PartnerUserLink: 'حساب بوابة شريك', CurriculumEdition: 'نسخة منهج', Agreement: 'اتفاقية',
  GroupRule: 'قاعدة جروب', WalletTopUp: 'شحن محفظة', MoneyTransfer: 'تحويل بين الحسابات', CashCount: 'جرد خزنة', Budget: 'ميزانية', ExpenseCategoryDef: 'بند مصاريف',
  Announcement: 'إعلان',
  EnrollmentAttendance: 'حضور جروب', UserCredentials: 'بيانات دخول', UserPassword: 'كلمة سر', UserRole: 'دور موظف', SubjectOffering: 'مدرب الجروب',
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
}

/** «إضافة · ولي أمر» in Arabic, «Added · Guardian» in English; unknown names stay as they are. */
export function auditLine(action: string, type: string, ar: boolean): string {
  const a = AUDIT_ACTION[action]
  return `${a ? (ar ? a[1] : a[0]) : action} · ${ar ? AUDIT_TYPE_AR[type] ?? type : type}`
}
