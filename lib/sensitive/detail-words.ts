/** «Who saw what»: the stored detail is short English («expenses · 12 rows»); this is how it reads in Arabic. */
export const DETAIL_AR: Record<string, string> = {
  'attendance (instructor)': 'الحضور (المدرب)', 'attendance (teacher portal)': 'الحضور (صفحة المدرب)', attendance: 'الحضور', 'business growth': 'تطور البزنس', 'enrolment codes': 'أكواد التسجيل',
  'expense ledger': 'مصاريف التشغيل', expenses: 'المصاريف', 'fees defaulters': 'المتأخرين في الدفع', 'fees paid': 'اللي دفعوا', 'form answers': 'إجابات فورم', 'instructors list': 'قايمة المدربين',
  'invoices list': 'قايمة الفواتير', 'job applications': 'طلبات التوظيف', 'monthly report': 'تقرير الشهر', 'online applications': 'طلبات الالتحاق', partners: 'الشركاء', 'pay statement': 'كشف أجر',
  'profit and loss': 'الأرباح والخسائر', profitability: 'الربحية', results: 'النتايج', 'staff list': 'قايمة الموظفين', 'student rankings': 'ترتيب الطلاب', 'students list': 'قايمة الطلاب',
  'team rankings': 'ترتيب الفريق', 'website inquiries': 'رسايل الموقع', certificates: 'الشهادات', 'edit form': 'فورم التعديل', 'pickup person': 'اللي بيستلم الطفل', 'wallet statement': 'كشف المحفظة',
  students: 'الطلاب', guardians: 'أولياء الأمور', groups: 'الجروبات', instructors: 'المدربين', invoices: 'الفواتير', payments: 'المدفوعات', waitingList: 'قايمة الانتظار', movements: 'حركات الخزن', courseStructure: 'المسارات والكورسات',
  print: 'طباعة', excel: 'Excel', guardian: 'ولي الأمر',
}
export const detailAr = (d: string) => d.split(' · ').map((p) => DETAIL_AR[p] ?? p.replace(/^(\d+) rows$/, '$1 صف').replace(/^group (?=\S)/, 'جروب ').replace(/^exam (?=\S)/, 'امتحان ').replace(/^guardian(?= |$)/, 'ولي الأمر')).join(' · ')
