'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { motion, AnimatePresence } from 'framer-motion'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Card, CardContent } from '@/components/ui/card'
import { AcademyLogo } from '@/components/AcademyLogo'
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck, Loader2, Home, Sparkles } from 'lucide-react'
import { notify } from '@/lib/notify'
// WHY removed react-hot-toast: The project uses `notify` (wrapping sonner) as the
// single notification façade. Mixing two toast libraries causes ID type mismatches
// and duplicate toast rendering. See lib/notify.ts for the unified API.
import imageCompression from 'browser-image-compression'
import { FL, FRow, FGroup, FieldError, SectionTitle, STEP_META, optLabel, FATHER_OCCUPATIONS, RELATIONSHIPS, BLOOD_GROUPS, PARENT_STATUSES, MARKETING_SOURCES, DELIVERY_MODES } from './_components'
import Link from 'next/link'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { useQuery } from '@tanstack/react-query'
import { DEFAULT_ADMISSION_RULES, type AdmissionRules } from '@/lib/admissions/rules'
import { DateInput } from '@/components/ui/date-input'
import { browserLang, localizeFieldMessage } from '@/lib/i18n/api-messages'

type ApiFieldError = { field: string; message: string }

const INITIAL_ADMISSION_FORM_DATA = {
  preferredCampusId: '', preferredBatchId: '', preferredShift: '', deliveryMode: 'PHYSICAL',
  firstName: '', lastName: '', fullNameAr: '', fullNameEn: '', fatherName: '', motherName: '', dateOfBirth: '',
  gender: '', bloodGroup: '', nationality: 'Egyptian',
  address: '', city: '', phoneNumber: '', emergencyContact: '', email: '',
  schoolName: '', regularSchoolGrade: '', priorProgrammingExperience: '',
  guardianFirstName: '', guardianLastName: '', guardianPhoneNumber: '', guardianEmail: '', guardianRelationship: '',
  fatherPhoneNumber: '', fatherOccupation: '', motherPhoneNumber: '', motherOccupation: '', parentStatus: 'BOTH_ALIVE',
  passportPhotoBase64: '',
  medicalNotes: '', hasSiblingAtAcademy: false, siblingName: '', siblingClass: '',
  sourceOfInfo: '', referralCode: '', termsAccepted: false,
  website: '', // anti-spam honeypot: hidden from people, filled only by bots
}

type AdmissionFormData = typeof INITIAL_ADMISSION_FORM_DATA

function AdmissionForm() {
  useI18n() // re-render on a language switch
  const { data: rulesData } = useQuery({
    queryKey: ['admission-rules'],
    queryFn: async () => ((await (await fetch('/api/admission-rules')).json())?.data as AdmissionRules) ?? DEFAULT_ADMISSION_RULES,
  })
  const rules = (rulesData?.items?.length ? rulesData : DEFAULT_ADMISSION_RULES).items
  const router = useRouter()
  const [step, setStep] = useState(1)
  const [isSubmitting, setIsSubmitting] = useState(false)
  // S12 (12/12): a clear «we got it» screen instead of jumping to the home page after 0.6 s
  const [sent, setSent] = useState(false)
  const [formData, setFormData] = useState<AdmissionFormData>(INITIAL_ADMISSION_FORM_DATA)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value, type, checked } = e.target as HTMLInputElement
    setFormData(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
    if (errors[name]) setErrors(prev => ({ ...prev, [name]: '' }))
  }

  const handleSelect = (name: string, value: string) => {
    setFormData(prev => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors(prev => ({ ...prev, [name]: '' }))
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, fieldName: string) => {
    const file = e.target.files?.[0]
    if (!file) return
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowedTypes.includes(file.type)) return notify.error(L('Only JPG, PNG or WEBP images allowed.', 'الصور المسموحة JPG أو PNG أو WEBP بس.'))
    if (file.size > 5 * 1024 * 1024) return notify.error(L('Image must be smaller than 5MB.', 'الصورة لازم تكون أقل من 5MB.'))

    const toastId = notify.loading(L('Processing image…', 'بيجهّز الصورة…'))
    try {
      const options = { maxSizeMB: 0.5, maxWidthOrHeight: fieldName === 'passportPhotoBase64' ? 800 : 1600, useWebWorker: true }
      const compressedFile = await imageCompression(file, options)
      const reader = new FileReader()
      reader.onloadend = () => {
        setFormData(prev => ({ ...prev, [fieldName]: reader.result as string }))
        notify.success(L('Image attached', 'الصورة اترفعت'), { id: toastId })
        if (errors[fieldName]) setErrors(prev => ({ ...prev, [fieldName]: '' }))
      }
      reader.readAsDataURL(compressedFile)
    } catch {
      notify.error(L('Failed to process image.', 'الصورة ماتجهزتش.'), { id: toastId })
    }
  }

  const validateStep = (currentStep: number) => {
    const newErrors: Record<string, string> = {}
    if (currentStep === 2) {
      if (!formData.firstName || formData.firstName.length < 2) newErrors.firstName = L('First name required (min 2)', 'اكتب الاسم الأول (حرفين على الأقل)')
      if (!formData.lastName || formData.lastName.length < 2) newErrors.lastName = L('Last name required (min 2)', 'اكتب اسم العيلة (حرفين على الأقل)')
      if (!formData.fullNameAr || formData.fullNameAr.length < 5) newErrors.fullNameAr = L('Full Arabic name required', 'اكتب الاسم بالكامل بالعربي')
      if (!formData.fatherName || formData.fatherName.length < 2) newErrors.fatherName = L('Father name required', 'اكتب اسم الأب')
      if (!formData.dateOfBirth) newErrors.dateOfBirth = L('Date of birth required', 'اكتب تاريخ الميلاد')
      if (!formData.gender) newErrors.gender = L('Gender required', 'اختار النوع')
      if (!formData.address || formData.address.length < 5) newErrors.address = L('Full address required', 'اكتب العنوان بالتفصيل')
      if (!formData.city) newErrors.city = L('City required', 'اكتب المدينة')
      if (!formData.phoneNumber || formData.phoneNumber.length < 10) newErrors.phoneNumber = L('Valid phone required', 'اكتب رقم تليفون صحيح')
      if (!formData.emergencyContact || formData.emergencyContact.length < 10) newErrors.emergencyContact = L('Valid emergency contact required', 'اكتب رقم طوارئ صحيح')
    } else if (currentStep === 3) {
      // photo is optional (2026-10-23)
    } else if (currentStep === 4) {
      if (!formData.guardianFirstName) newErrors.guardianFirstName = L('Guardian first name required', 'اكتب الاسم الأول لولي الأمر')
      if (!formData.guardianLastName) newErrors.guardianLastName = L('Guardian last name required', 'اكتب اسم العيلة لولي الأمر')
      if (!formData.guardianPhoneNumber) newErrors.guardianPhoneNumber = L('Guardian phone required', 'اكتب تليفون ولي الأمر')
      if (!formData.guardianRelationship) newErrors.guardianRelationship = L('Relationship required', 'اختار صلة القرابة')
    } else if (currentStep === 5) {
      if (!formData.termsAccepted) newErrors.termsAccepted = L('You must accept the terms and conditions', 'لازم توافق على الشروط')
    }
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const totalSteps = STEP_META.length

  const handleNext = () => {
    if (!validateStep(step)) return
    setStep(prev => Math.min(prev + 1, totalSteps))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handlePrev = () => {
    setStep(prev => Math.max(prev - 1, 1))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const validateAllSteps = () => {
    for (let currentStep = 1; currentStep <= totalSteps; currentStep += 1) {
      if (!validateStep(currentStep)) {
        setStep(currentStep)
        window.scrollTo({ top: 0, behavior: 'smooth' })
        notify.error(L(`Please complete step ${currentStep} (${STEP_META[currentStep - 1]?.label}) before submitting.`, `كمّل الخطوة ${currentStep} (${STEP_META[currentStep - 1]?.label}) الأول.`))
        return false
      }
    }
    return true
  }

  const handleSubmit = async () => {
    if (!validateAllSteps()) return
    setIsSubmitting(true)
    const toastId = notify.loading(L('Submitting your application…', 'بيبعت الطلب…'))
    try {
      const res = await fetch('/api/admissions/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      })
      const data = await res.json()
      if (data.success) {
        notify.success(L('Application submitted!', 'الطلب اتبعت!'), { id: toastId, duration: 4000 })
        setSent(true)
        window.scrollTo({ top: 0 })
      } else {
        notify.error(data.error || L('Submission failed', 'الطلب مااتبعتش'), { id: toastId })
        if (data.fieldErrors) {
          const apiErrs: Record<string, string> = {}
          const lang = browserLang()
          const { serverMessageAr } = await import('@/lib/i18n/server-messages-ar')
          data.fieldErrors.forEach((fe: ApiFieldError) => { apiErrs[fe.field] = (lang === 'ar' && serverMessageAr(fe.message)) || localizeFieldMessage(fe.message, lang) })
          setErrors(apiErrs)
          // Jump to first step with error
          const stepMap: Record<string, number> = {
            preferredCampusId: 1,
            fullNameAr: 2,
            fatherName: 2,
            schoolName: 3,
            regularSchoolGrade: 3,
            priorProgrammingExperience: 3,
            passportPhotoBase64: 3,
            guardianFirstName: 4,
            guardianLastName: 4,
            guardianPhoneNumber: 4,
            guardianRelationship: 4,
            termsAccepted: 5,
          }
          const firstErrField = Object.keys(apiErrs)[0]
          const firstErrBase = firstErrField?.split('.')[0]
          if (firstErrBase && stepMap[firstErrBase]) setStep(stepMap[firstErrBase])
        }
      }
    } catch {
      notify.error(L('Network error. Please try again.', 'مشكلة في النت. جرّب تاني.'), { id: toastId })
    } finally {
      setIsSubmitting(false)
    }
  }

  const progressPct = Math.round((step / STEP_META.length) * 100)

  if (sent) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 bg-gradient-to-br from-slate-50 via-indigo-50 to-blue-50">
        <Card className="w-full max-w-md text-center">
          <CardContent className="space-y-4 p-8">
            <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-500" />
            <h1 className="text-xl font-bold text-slate-800">{L('We got your application', 'طلبك وصل')}</h1>
            <p className="text-sm text-slate-600">{L(`Our registration team will call ${formData.guardianPhoneNumber || 'you'} soon to choose the course, the group and the start date.`, `فريق التسجيل هيكلّمك على ${formData.guardianPhoneNumber || 'رقمك'} قريب علشان تختاروا الكورس والجروب وميعاد البداية.`)}</p>
            <Link href="/"><Button className="w-full gap-2"><Home className="h-4 w-4" /> {L('Back to the home page', 'ارجع للرئيسية')}</Button></Link>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col items-center pb-24 bg-gradient-to-br from-slate-50 via-indigo-50 to-blue-50">
      {/* Anti-spam honeypot: off-screen, not focusable, ignored by people. */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={formData.website}
        onChange={(e) => setFormData((prev) => ({ ...prev, website: e.target.value }))}
        style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, opacity: 0 }}
      />
      {/* ── Branded Header Bar ── */}
      <div className="w-full" style={{ background: 'linear-gradient(135deg, #1B4F8A 0%, #1e3a5f 50%, #1B4F8A 100%)' }}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3 text-white/90 hover:text-white transition-colors group">
            <Home className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
            <span className="text-sm font-medium hidden sm:inline">{L('Back to Home', 'الرئيسية')}</span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="rounded-lg bg-white [&>button]:border-0"><LanguageSwitch /></span>
            <div className="rounded-full bg-white/15 p-2 backdrop-blur-sm">
              <AcademyLogo variant="primary" className="h-8 w-8 text-white" />
            </div>
            <div className="text-right">
              <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight">TechNova</h1>
              <p className="text-[11px] text-blue-200 font-medium tracking-widest uppercase">{L('Admission Application', 'استمارة التقديم')}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="w-full max-w-4xl px-4 sm:px-6 pt-6">
        {/* ── Desktop Stepper ── */}
        <div className="hidden md:block mb-8">
          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-lg overflow-hidden">
            {/* Global progress bar */}
            <div className="h-1 bg-slate-100 w-full">
              <motion.div className="h-full rounded-r-full" style={{ background: 'linear-gradient(90deg, #1B4F8A, #3b82f6, #6366f1)' }} initial={{ width: 0 }} animate={{ width: `${progressPct}%` }} transition={{ duration: 0.5, ease: 'easeOut' }} />
            </div>
            <div className="px-4 sm:px-8 py-6">
              <div className="flex items-start justify-between relative">
                {/* Connecting line */}
                <div className="absolute top-5 left-[8%] right-[8%] h-[2px] bg-slate-200 z-0" />
                <div className="absolute top-5 left-[8%] h-[2px] z-0 transition-all duration-500" style={{ width: `${Math.max(0, ((step - 1) / (STEP_META.length - 1)) * 84)}%`, background: 'linear-gradient(90deg, #1B4F8A, #3b82f6)' }} />
                {STEP_META.map((meta, idx) => {
                  const s = idx + 1
                  const isCompleted = step > s
                  const isCurrent = step === s
                  const StepIcon = meta.icon
                  return (
                    <div key={s} className="flex flex-col items-center text-center relative z-10" style={{ width: `${100 / STEP_META.length}%` }}>
                      <motion.div
                        initial={false}
                        animate={{ scale: isCurrent ? 1.1 : 1 }}
                        className={`w-10 h-10 rounded-full flex items-center justify-center text-sm transition-all duration-300 ${
                          isCompleted
                            ? 'bg-emerald-500 text-white shadow-md shadow-emerald-200'
                            : isCurrent
                              ? 'text-white shadow-lg shadow-blue-300/50'
                              : 'bg-slate-100 text-slate-400 border border-slate-200'
                        }`}
                        style={isCurrent ? { background: 'linear-gradient(135deg, #1B4F8A, #3b82f6)' } : undefined}
                      >
                        {isCompleted ? <CheckCircle2 className="w-4 h-4" /> : <StepIcon className="w-4 h-4" />}
                      </motion.div>
                      <p className={`mt-2.5 text-[10px] font-semibold uppercase tracking-[0.15em] leading-tight ${
                        isCurrent ? 'text-blue-700' : isCompleted ? 'text-emerald-600' : 'text-slate-400'
                      }`}>{meta.label}</p>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
          {/* Step description */}
          <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200/80 bg-white/90 backdrop-blur-sm px-6 py-4 shadow-sm">
            <div>
              <p className="text-xs font-bold text-blue-600 uppercase tracking-[0.2em]">{L('Step', 'خطوة')} {step} {L('of', 'من')} {STEP_META.length}</p>
              <p className="text-sm text-slate-600 mt-0.5">{STEP_META[step - 1].desc}</p>
            </div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span className="text-sm font-bold text-slate-700">{progressPct}%</span>
            </div>
          </div>
        </div>

        {/* ── Mobile Stepper ── */}
        <div className="md:hidden mb-5">
          <div className="bg-white rounded-xl shadow-sm border border-slate-200/80 overflow-hidden">
            <div className="h-1 bg-slate-100">
              <div className="h-full rounded-r-full transition-all duration-500" style={{ width: `${progressPct}%`, background: 'linear-gradient(90deg, #1B4F8A, #3b82f6)' }} />
            </div>
            <div className="px-4 py-3.5 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold text-blue-600 uppercase tracking-widest">{L('Step', 'خطوة')} {step} / {STEP_META.length}</p>
                <p className="text-sm font-semibold text-slate-800 mt-0.5">{STEP_META[step - 1].label}</p>
              </div>
              <div className="flex items-center gap-1.5">
                {STEP_META.map((_, i) => (
                  <div key={i} className={`rounded-full transition-all duration-300 ${i + 1 === step ? 'w-5 h-2 bg-blue-600' : i + 1 < step ? 'w-2 h-2 bg-emerald-400' : 'w-2 h-2 bg-slate-200'}`} />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* ── Form Card ── */}
        <Card className="shadow-xl border border-slate-200/70 overflow-hidden bg-white">
          <div className="h-1 w-full" style={{ background: 'linear-gradient(90deg, #1B4F8A 0%, #3b82f6 40%, #F5A623 100%)' }} />
          <CardContent className="p-6 sm:p-8">
            <AnimatePresence mode="wait">
              <motion.div
                key={step}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.3 }}
                className="space-y-6"
              >
                {step === 1 && (
                  <div className="space-y-6">
                    <SectionTitle>{L('Program Preferences', 'البرنامج')}</SectionTitle>

                    {/* Delivery mode (2026-10-24: "preferred shift" removed — shifts are switched off; the group's real time is its schedule) */}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FGroup>
                        <FL>{L('Preferred Delivery Mode', 'طريقة الحضور')}</FL>
                        <Select value={formData.deliveryMode} onValueChange={(val) => handleSelect('deliveryMode', val)}>
                          <SelectTrigger><SelectValue placeholder={L('Select delivery mode', 'اختار طريقة الحضور')} /></SelectTrigger>
                          <SelectContent>
                            {DELIVERY_MODES.map((mode) => (
                              <SelectItem key={mode.value} value={mode.value}>{mode.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </FGroup>

                    </div>

                    <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 shadow-sm">
                      <div className="font-semibold text-slate-900">{L('Program preferences will be verified by the admissions office', 'فريق التسجيل هيراجع اختياراتك')}</div>
                      <p className="mt-1 text-slate-500">{L('The exact course, level, and group will be confirmed by the admissions team after review.', 'الكورس والمستوى والجروب بيتحددوا مع فريق التسجيل بعد المراجعة.')}</p>
                    </div>
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-6">
                    <SectionTitle>{L('Student Details & Contact', 'بيانات الطالب')}</SectionTitle>
                    <FRow>
                      <FGroup>
                        <FL required>{L('First Name (English)', 'الاسم الأول (إنجليزي)')}</FL>
                        <Input name="firstName" value={formData.firstName} onChange={handleChange} />
                        <FieldError message={errors.firstName} />
                      </FGroup>
                      <FGroup>
                        <FL required>{L('Last Name (English)', 'اسم العيلة (إنجليزي)')}</FL>
                        <Input name="lastName" value={formData.lastName} onChange={handleChange} />
                        <FieldError message={errors.lastName} />
                      </FGroup>
                      <FGroup full>
                        <FL required>{L('Full Name (Arabic)', 'الاسم بالكامل (عربي)')}</FL>
                        <Input name="fullNameAr" value={formData.fullNameAr} onChange={handleChange} placeholder="أحمد محمد علي حسن" />
                        <FieldError message={errors.fullNameAr} />
                      </FGroup>
                      <FGroup full>
                        <FL>{L('Full Name (English, for certificates)', 'الاسم بالكامل (إنجليزي، للشهادات)')}</FL>
                        <Input name="fullNameEn" value={formData.fullNameEn} onChange={handleChange} placeholder={L('Ahmed Mohamed Ali Hassan', 'أحمد محمد علي حسن')} />
                      </FGroup>
                      <FGroup>
                        <FL required>{L("Father's Name", 'اسم الأب')}</FL>
                        <Input name="fatherName" value={formData.fatherName} onChange={handleChange} />
                        <FieldError message={errors.fatherName} />
                      </FGroup>
                      <FGroup>
                        <FL>{L("Father's Phone", 'موبايل الأب')}</FL>
                        <Input name="fatherPhoneNumber" value={formData.fatherPhoneNumber} onChange={handleChange} placeholder="01012345678" />
                      </FGroup>
                      <FGroup>
                        <FL>{L("Father's Occupation", 'شغلانة الأب')}</FL>
                        <Select value={formData.fatherOccupation} onValueChange={(val) => handleSelect('fatherOccupation', val)}>
                          <SelectTrigger><SelectValue placeholder={L('Select occupation', 'اختار الوظيفة')} /></SelectTrigger>
                          <SelectContent>
                            {FATHER_OCCUPATIONS.map(o => <SelectItem key={o} value={o}>{optLabel(o)}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </FGroup>
                      <FGroup>
                        <FL>{L("Mother's Name", 'اسم الأم')}</FL>
                        <Input name="motherName" value={formData.motherName} onChange={handleChange} />
                      </FGroup>
                      <FGroup>
                        <FL>{L("Mother's Phone", 'موبايل الأم')}</FL>
                        <Input name="motherPhoneNumber" value={formData.motherPhoneNumber} onChange={handleChange} placeholder="01012345678" />
                      </FGroup>
                      <FGroup>
                        <FL>{L("Mother's Occupation", 'شغلانة الأم')}</FL>
                        <Input name="motherOccupation" value={formData.motherOccupation} onChange={handleChange} placeholder={L('e.g. Doctor, Housewife', 'مثلاً: دكتور، ربة منزل')} />
                      </FGroup>
                      <FGroup>
                        <FL>{L('Parent Status', 'حالة الوالدين')}</FL>
                        <Select value={formData.parentStatus} onValueChange={(val) => handleSelect('parentStatus', val)}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {PARENT_STATUSES.map(p => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </FGroup>
                      <FGroup>
                        <FL required>{L('Date of Birth', 'تاريخ الميلاد')}</FL>
                        <DateInput name="dateOfBirth" value={formData.dateOfBirth} onChange={handleChange} />
                        <FieldError message={errors.dateOfBirth} />
                      </FGroup>
                      <FGroup>
                        <FL required>{L('Gender', 'النوع')}</FL>
                        <Select value={formData.gender} onValueChange={(val) => handleSelect('gender', val)}>
                          <SelectTrigger><SelectValue placeholder={L('Select Gender', 'اختار')} /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="MALE">{L('Male', 'ولد')}</SelectItem>
                            <SelectItem value="FEMALE">{L('Female', 'بنت')}</SelectItem>
                          </SelectContent>
                        </Select>
                        <FieldError message={errors.gender} />
                      </FGroup>
                      <FGroup>
                        <FL>{L('Blood Group', 'فصيلة الدم')}</FL>
                        <Select value={formData.bloodGroup} onValueChange={(val) => handleSelect('bloodGroup', val)}>
                          <SelectTrigger><SelectValue placeholder={L('Select Blood Group', 'اختار الفصيلة')} /></SelectTrigger>
                          <SelectContent>
                            {BLOOD_GROUPS.map(group => <SelectItem key={group} value={group}>{group}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </FGroup>
                      <FGroup>
                        <FL>{L('Nationality', 'الجنسية')}</FL>
                        <Input name="nationality" value={formData.nationality} onChange={handleChange} />
                      </FGroup>
                    </FRow>

                    <div className="border-t border-slate-200 pt-6">
                      <SectionTitle>{L('Contact Information', 'التواصل')}</SectionTitle>
                      <FGroup full>
                        <FL required>{L('Complete Residential Address', 'العنوان بالتفصيل')}</FL>
                        <Textarea name="address" value={formData.address} onChange={handleChange} placeholder={L('Street, area, landmark...', 'الشارع، المنطقة، علامة مميزة…')} rows={3} />
                        <FieldError message={errors.address} />
                      </FGroup>
                      <FRow>
                        <FGroup>
                          <FL required>{L('City', 'المدينة')}</FL>
                          <Input name="city" value={formData.city} onChange={handleChange} placeholder={L('e.g. Hurghada', 'مثلاً: الغردقة')} />
                          <FieldError message={errors.city} />
                        </FGroup>
                        <FGroup>
                          <FL>{L('Email Address (Optional)', 'الإيميل (اختياري)')}</FL>
                          <Input type="email" name="email" value={formData.email} onChange={handleChange} placeholder="student@example.com" />
                          <FieldError message={errors.email} />
                        </FGroup>
                        <FGroup>
                          <FL required>{L('Primary Phone Number', 'رقم التليفون')}</FL>
                          <Input name="phoneNumber" value={formData.phoneNumber} onChange={handleChange} placeholder="01012345678" />
                          <FieldError message={errors.phoneNumber} />
                        </FGroup>
                        <FGroup>
                          <FL required>{L('Emergency Contact (Different from Primary)', 'رقم للطوارئ (غير الأولاني)')}</FL>
                          <Input name="emergencyContact" value={formData.emergencyContact} onChange={handleChange} placeholder="01012345678" />
                          <FieldError message={errors.emergencyContact} />
                        </FGroup>
                      </FRow>
                    </div>
                  </div>
                )}

                {step === 3 && (
                  <div className="space-y-6">
                    <SectionTitle>{L('School Background (Optional)', 'المدرسة (اختياري)')}</SectionTitle>
                    <FRow>
                      <FGroup>
                        <FL>{L('Current School', 'المدرسة')}</FL>
                        <Input name="schoolName" value={formData.schoolName} onChange={handleChange} placeholder={L('e.g. Al-Ahyaa Language School', 'مثلاً: مدرسة الأحياء للغات')} />
                      </FGroup>
                      <FGroup>
                        <FL>{L('School Grade', 'الصف')}</FL>
                        <Input name="regularSchoolGrade" value={formData.regularSchoolGrade} onChange={handleChange} placeholder="مثلاً: الصف الرابع الابتدائي" />
                      </FGroup>
                      <FGroup full>
                        <FL>{L('Prior Programming / Robotics Experience', 'خبرة قبل كده في البرمجة / الروبوتات')}</FL>
                        <Input name="priorProgrammingExperience" value={formData.priorProgrammingExperience} onChange={handleChange} placeholder={L('e.g. Took a Scratch course before', 'مثلاً: أخد كورس Scratch قبل كده')} />
                      </FGroup>
                    </FRow>

                    <div className="mt-6 border-t border-slate-200 pt-6">
                      <SectionTitle>{L('Document Upload', 'الصورة')}</SectionTitle>
                      <div className={`p-4 border rounded-xl ${errors.passportPhotoBase64 ? 'border-red-300 bg-red-50' : 'border-slate-200'}`}>
                        <div className="flex justify-between items-start mb-3">
                          <div>
                            <FL>{L('Personal Photo (optional)', 'صورة شخصية (اختياري)')}</FL>
                            <p className="text-xs text-slate-500 mt-1">{L('A clear recent photo of the student. Any casual photo works — no formal passport-style photo needed. Max 5MB.', 'صورة واضحة حديثة للطالب، أي صورة عادية تنفع. أقصى حجم 5MB.')}</p>
                          </div>
                          {formData.passportPhotoBase64 && <CheckCircle2 className="w-5 h-5 text-emerald-500" />}
                        </div>
                        <div className="flex items-center gap-4">
                          {formData.passportPhotoBase64 && (
                            <div className="w-16 h-16 rounded overflow-hidden border border-slate-200 shrink-0 relative">
                              <Image src={formData.passportPhotoBase64} alt={L('Preview', 'معاينة')} fill className="object-cover" />
                            </div>
                          )}
                          <div className="flex-1">
                            <Input type="file" accept="image/jpeg, image/png, image/webp" onChange={(e) => handleFileUpload(e, 'passportPhotoBase64')} className="cursor-pointer file:cursor-pointer" />
                          </div>
                        </div>
                        <FieldError message={errors.passportPhotoBase64} />
                      </div>
                    </div>
                  </div>
                )}

                {step === 4 && (
                  <div className="space-y-6">
                    <SectionTitle>{L('Guardian Information', 'بيانات ولي الأمر')}</SectionTitle>
                    <div className="bg-blue-50/50 p-4 rounded-lg border border-blue-100 mb-6">
                      <p className="text-sm text-blue-800">
                        {L('The guardian is the person legally and financially responsible for the student. An academy portal account may be created using these details.', 'ولي الأمر هو المسؤول عن الطالب. هيتعمل له حساب على البوابة بالبيانات دي.')}
                      </p>
                    </div>
                    <FRow>
                      <FGroup>
                        <FL required>{L('Guardian First Name', 'الاسم الأول لولي الأمر')}</FL>
                        <Input name="guardianFirstName" value={formData.guardianFirstName} onChange={handleChange} />
                        <FieldError message={errors.guardianFirstName} />
                      </FGroup>
                      <FGroup>
                        <FL required>{L('Guardian Last Name', 'اسم العيلة لولي الأمر')}</FL>
                        <Input name="guardianLastName" value={formData.guardianLastName} onChange={handleChange} />
                      </FGroup>
                      <FGroup>
                        <FL required>{L('Relationship to Student', 'صلة القرابة')}</FL>
                        <Select value={formData.guardianRelationship} onValueChange={(val) => handleSelect('guardianRelationship', val)}>
                          <SelectTrigger><SelectValue placeholder={L('Select Relationship', 'اختار القرابة')} /></SelectTrigger>
                          <SelectContent>
                            {RELATIONSHIPS.map(r => <SelectItem key={r} value={r}>{optLabel(r)}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <FieldError message={errors.guardianRelationship} />
                      </FGroup>
                      <FGroup>
                        <FL required>{L('Guardian Phone', 'تليفون ولي الأمر')}</FL>
                        <Input name="guardianPhoneNumber" value={formData.guardianPhoneNumber} onChange={handleChange} />
                        <FieldError message={errors.guardianPhoneNumber} />
                      </FGroup>
                      <FGroup>
                        <FL>{L('Guardian Email', 'إيميل ولي الأمر')}</FL>
                        <Input type="email" name="guardianEmail" value={formData.guardianEmail} onChange={handleChange} />
                      </FGroup>
                    </FRow>

                    <div className="mt-6 border-t border-slate-200 pt-6">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          id="hasSiblingAtAcademy"
                          checked={formData.hasSiblingAtAcademy}
                          onChange={(e) => setFormData(prev => ({ ...prev, hasSiblingAtAcademy: e.target.checked }))}
                          className="w-4 h-4"
                        />
                        <label htmlFor="hasSiblingAtAcademy" className="text-sm text-slate-700 cursor-pointer">{L('Has a sibling currently studying at TechNova?', 'له أخ أو أخت بيدرسوا في TechNova؟')}</label>
                      </div>
                      {formData.hasSiblingAtAcademy && (
                        <FRow>
                          <FGroup>
                            <FL>{L('Sibling Name', 'اسم الأخ / الأخت')}</FL>
                            <Input name="siblingName" value={formData.siblingName} onChange={handleChange} />
                          </FGroup>
                          <FGroup>
                            <FL>{L('Sibling Class/Group', 'الجروب بتاعه')}</FL>
                            <Input name="siblingClass" value={formData.siblingClass} onChange={handleChange} />
                          </FGroup>
                        </FRow>
                      )}
                    </div>

                    <div className="mt-6 border-t border-slate-200 pt-6">
                      <FGroup full>
                        <FL>{L('Medical Notes', 'ملاحظات صحية')} <span className="text-slate-400 font-normal">{L('(optional — allergies, conditions staff should know about)', '(اختياري — حساسية أو أي حاجة لازم نعرفها)')}</span></FL>
                        <Input name="medicalNotes" value={formData.medicalNotes} onChange={handleChange} placeholder={L('Leave blank if none', 'سيبه فاضي لو مفيش')} />
                      </FGroup>
                    </div>
                  </div>
                )}

                {step === 5 && (
                  <div className="space-y-6">
                    <SectionTitle>{L('Review & Submit', 'راجع وابعت')}</SectionTitle>

                    {/* Summary Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {/* Applicant Card */}
                      <div className="rounded-xl border border-slate-200 overflow-hidden">
                        <div className="px-5 py-3 border-b bg-gradient-to-br from-blue-50 to-indigo-50">
                          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                            <div className="w-2 h-2 rounded-full bg-blue-600" /> {L('Applicant', 'الطالب')}
                          </h4>
                        </div>
                        <dl className="p-5 space-y-3 text-sm">
                          <div className="flex justify-between"><dt className="text-slate-500">{L('Name', 'الاسم')}</dt><dd className="font-semibold text-slate-900">{formData.firstName} {formData.lastName}</dd></div>
                          <div className="flex justify-between"><dt className="text-slate-500">{L('Name (Arabic)', 'الاسم (عربي)')}</dt><dd className={`font-semibold ${formData.fullNameAr ? 'text-slate-900' : 'text-red-600'}`}>{formData.fullNameAr || L('Missing — go back to Step 2', 'ناقص — ارجع للخطوة 2')}</dd></div>
                          <div className="flex justify-between"><dt className="text-slate-500">{L('Father', 'الأب')}</dt><dd className="font-medium text-slate-800">{formData.fatherName}</dd></div>
                          <div className="flex justify-between"><dt className="text-slate-500">{L('DOB', 'الميلاد')}</dt><dd className="font-medium text-slate-800">{formData.dateOfBirth ? formData.dateOfBirth.split('-').reverse().join('/') : '—'}</dd></div>
                          <div className="flex justify-between"><dt className="text-slate-500">{L('Phone', 'التليفون')}</dt><dd className="font-medium text-slate-800">{formData.phoneNumber || '—'}</dd></div>
                          <div className="flex justify-between"><dt className="text-slate-500">{L('City', 'المدينة')}</dt><dd className="font-medium text-slate-800">{formData.city || '—'}</dd></div>
                        </dl>
                      </div>

                      {/* Program & Guardian Card */}
                      <div className="space-y-5">
                        <div className="rounded-xl border border-slate-200 overflow-hidden">
                          <div className="px-5 py-3 border-b bg-gradient-to-br from-green-50 to-emerald-50">
                            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                              <div className="w-2 h-2 rounded-full bg-emerald-500" /> {L('Program', 'البرنامج')}
                            </h4>
                          </div>
                          <dl className="p-5 space-y-3 text-sm">
                            <div className="flex justify-between"><dt className="text-slate-500">{L('Delivery Mode', 'طريقة الحضور')}</dt><dd className="font-bold text-blue-700">{DELIVERY_MODES.find((m) => m.value === formData.deliveryMode)?.label ?? '—'}</dd></div>
                          </dl>
                        </div>
                        <div className="rounded-xl border border-slate-200 overflow-hidden">
                          <div className="px-5 py-3 border-b bg-gradient-to-br from-yellow-50 to-yellow-100">
                            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                              <div className="w-2 h-2 rounded-full bg-amber-500" /> {L('Guardian', 'ولي الأمر')}
                            </h4>
                          </div>
                          <dl className="p-5 space-y-3 text-sm">
                            <div className="flex justify-between"><dt className="text-slate-500">{L('Name', 'الاسم')}</dt><dd className="font-semibold text-slate-900">{formData.guardianFirstName} {formData.guardianLastName}</dd></div>
                            <div className="flex justify-between"><dt className="text-slate-500">{L('Phone', 'التليفون')}</dt><dd className="font-medium text-slate-800">{formData.guardianPhoneNumber || '—'}</dd></div>
                            <div className="flex justify-between"><dt className="text-slate-500">{L('Relation', 'القرابة')}</dt><dd className="font-medium text-slate-800">{formData.guardianRelationship ? optLabel(formData.guardianRelationship) : '—'}</dd></div>
                          </dl>
                        </div>
                      </div>
                    </div>

                    {/* Marketing Source */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-5">
                      <SectionTitle>{L('How Did You Come to Know about Us', 'عرفتنا منين؟')}</SectionTitle>
                      <FGroup full>
                        <Select value={formData.sourceOfInfo} onValueChange={(val) => handleSelect('sourceOfInfo', val)}>
                          <SelectTrigger><SelectValue placeholder={L('Select Source', 'اختار')} /></SelectTrigger>
                          <SelectContent>
                            {MARKETING_SOURCES.map(m => <SelectItem key={m} value={m}>{optLabel(m)}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </FGroup>
                      <FGroup full>
                        <Input name="referralCode" value={formData.referralCode} onChange={handleChange} placeholder={L('Referral code from a friend (optional) — TN-REF-…', 'كود ترشيح من صاحب (اختياري) — TN-REF-…')} />
                      </FGroup>
                    </div>

                    {/* Rules & Regulations */}
                    <div className="rounded-xl border border-slate-200 overflow-hidden">
                      <div className="px-5 py-3 border-b flex items-center gap-2" style={{ background: 'linear-gradient(135deg, #1B4F8A, #1e3a5f)' }}>
                        <ShieldCheck className="w-4 h-4 text-white" />
                        <h4 className="text-sm font-bold text-white">{L('Rules and Regulations', 'الشروط')}</h4>
                      </div>
                      <div className="p-5 max-h-52 overflow-y-auto space-y-2.5 text-[13px] text-slate-600 leading-relaxed">
                        {rules.map((r, i) => L(r.en || r.ar, r.ar || r.en)).map((rule, i) => (
                          <p key={i} className="flex gap-2">
                            <span className="text-blue-600 font-bold shrink-0">{i + 1}.</span>
                            {rule}
                          </p>
                        ))}
                      </div>
                      <div className={`mx-5 mb-5 p-4 rounded-xl flex items-start gap-3 border transition-colors ${errors.termsAccepted ? 'bg-red-50 border-red-200' : 'border-blue-200 bg-blue-50/50'}`}>
                        <Checkbox
                          id="termsAccepted"
                          checked={Boolean(formData.termsAccepted)}
                          onCheckedChange={(c) => {
                            setFormData((p) => ({...p, termsAccepted: !!c}))
                            if (errors.termsAccepted) setErrors(p => ({...p, termsAccepted: ''}))
                          }}
                          className="mt-0.5"
                        />
                        <div className="grid gap-1">
                          <label htmlFor="termsAccepted" className="text-sm font-semibold text-slate-900 cursor-pointer">
                            {L('I accept the Rules and Regulations', 'أنا موافق على الشروط')}
                          </label>
                          <p className="text-xs text-slate-500">
                            {L('By ticking this box, you digitally sign this admission request and bind yourself to the institutional policies of TechNova.', 'لما تعلّم هنا بتوافق على طلب التسجيل ده وعلى سياسات TechNova المنشورة.')}
                          </p>
                          <FieldError message={errors.termsAccepted} />
                        </div>
                      </div>
                    </div>

                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </CardContent>

          {/* Navigation Footer */}
          <div className="px-6 py-4 sm:px-8 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 bg-gradient-to-b from-slate-50 to-slate-100">
            {step > 1 ? (
              <Button type="button" variant="outline" onClick={handlePrev} disabled={isSubmitting} className="w-full sm:w-auto border-slate-300 text-slate-700 hover:bg-white transition-all">
                <ArrowLeft className="w-4 h-4 mr-2 rtl:rotate-180" /> {L('Back', 'رجوع')}
              </Button>
            ) : (
              <Link href="/" className="w-full sm:w-auto">
                <Button type="button" variant="outline" className="w-full border-slate-300 text-slate-700 hover:bg-white">
                  <Home className="w-4 h-4 mr-2" /> {L('Home', 'الرئيسية')}
                </Button>
              </Link>
            )}

            {/* 2026-10-23 (live test): was `step < 6` after the form went to 5 steps → the submit button never showed */}
            {step < totalSteps ? (
              <Button type="button" onClick={handleNext} className="w-full sm:w-auto text-white shadow-lg transition-all hover:shadow-xl" style={{ background: 'linear-gradient(135deg, #1B4F8A, #3b82f6)' }}>
                {L('Next Step', 'الخطوة الجاية')} <ArrowRight className="w-4 h-4 ml-2 rtl:rotate-180" />
              </Button>
            ) : (
              <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} className="w-full sm:w-auto">
                <Button type="button" onClick={handleSubmit} disabled={isSubmitting} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-500/20 min-w-[180px]">
                  {isSubmitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> {L('Processing...', 'بيبعت…')}</> : <><CheckCircle2 className="w-4 h-4 mr-2" /> {L('Submit Application', 'ابعت الطلب')}</>}
                </Button>
              </motion.div>
            )}
          </div>
        </Card>

        {/* Footer note */}
        <div className="text-center mt-6 mb-4">
          <p className="text-xs text-slate-400">© {new Date().getFullYear()} {L('TechNova · All information is confidential and secured', 'TechNova · كل البيانات سرية ومحمية')}</p>
        </div>
      </div>
    </div>
  )
}

/** Public form: Arabic by default for families (the switch in the header changes it). */
export default function AdmissionFormPage() {
  useI18n() // re-render on a language switch
  return <I18nProvider defaults={{ staff: 'ar', portal: 'ar' }}><AdmissionForm /></I18nProvider>
}
