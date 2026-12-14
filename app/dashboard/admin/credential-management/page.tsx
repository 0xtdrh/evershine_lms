'use client'

/**
 * /dashboard/admin/credential-management — Super Admin Credential Hub
 *
 * Capabilities:
 *  1. Create Account Manager (POST /api/users/create-accountant)
 *  2. Search all users across the system
 *  3. Reset email/password for any user (POST /api/users/reset-credentials)
 *
 * WHY separate from normal user CRUD:
 * Credential management is a highly sensitive security operation. Grouping it here
 * provides a strict SUPER_ADMIN barrier and a centralized audit trail focus.
 */

import { AccountPlacesCard } from '@/components/places/AccountPlacesCard'
import { UserPermissionsCard } from '@/components/permissions/UserPermissionsCard'
import { useState, useMemo } from 'react'
import { useSession } from 'next-auth/react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi, fetchPaginatedApi } from '@/lib/api-client'
import { AccessDenied } from '@/components/AccessDenied'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { notify } from '@/lib/notify'
import { Search, ShieldAlert, KeyRound, UserPlus, Loader2, RefreshCw } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { roleName } from '@/lib/i18n/roles'

// ─── Types ───────────────────────────────────────────────────────────────────

interface Campus { id: string; name: string }

interface SystemUser {
  id: string
  email: string
  role: string
  isActive: boolean
  name: string
  lastLogin: string | null
  adminProfile?: { campusName: string; department: string } | null
  accountantProfile?: { campusName: string; employeeId: string; phoneNumber: string } | null
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function CredentialManagementPage() {
  useI18n() // re-render on a language switch
  const { data: session, status } = useSession()
  const role = (session?.user?.role as string) || ''
  const isSuperAdmin = role === 'SUPER_ADMIN'

  if (status === 'loading') return null
  if (!isSuperAdmin) {
    return (
      <AccessDenied
        title={L('Credential Management', 'إدارة الحسابات')}
        message="Only Super Administrators are authorized to manage system credentials."
      />
    )
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <div className="flex items-center gap-2 mb-1 text-red-600">
          <ShieldAlert className="h-4 w-4" />
          <p className="text-sm font-semibold uppercase tracking-[0.2em]">{L('Accounts & passwords', 'الحسابات وكلمات السر')}</p>
        </div>
        <h1 className="text-2xl font-black text-slate-900">{L('Credential Management', 'إدارة الحسابات')}</h1>
        <p className="text-sm text-slate-500">
          {L('Provision finance staff and reset credentials for any user in the system.', 'اعمل حسابات المحاسبين وغيّر بيانات دخول أي مستخدم.')}
        </p>
      </div>

      <Tabs defaultValue="reset" className="space-y-4">
        <TabsList>
          <TabsTrigger value="reset" className="gap-2">
            <KeyRound className="h-4 w-4" /> {L('Reset Credentials', 'تغيير بيانات الدخول')}
          </TabsTrigger>
          <TabsTrigger value="provision" className="gap-2">
            <UserPlus className="h-4 w-4" /> {L('Provision Account Manager', 'حساب محاسب جديد')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="reset">
          <ResetCredentialsTab />
        </TabsContent>

        <TabsContent value="provision">
          <ProvisionAccountantTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ─── Tab 1: Reset Credentials ────────────────────────────────────────────────

function ResetCredentialsTab() {
  const { data: sessionData } = useSession()
  const isSuperAdmin = sessionData?.user?.role === 'SUPER_ADMIN'
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const [selectedUser, setSelectedUser] = useState<SystemUser | null>(null)
  
  // Reset Form State
  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')

  const { data: searchData, isFetching } = useQuery({
    queryKey: ['system-users-search', query],
    queryFn: () => fetchPaginatedApi<SystemUser>(`/api/users?query=${encodeURIComponent(query)}&limit=10`),
    enabled: query.length >= 2,
    staleTime: 10_000,
  })
  const users = useMemo(() => searchData?.data ?? [], [searchData?.data])

  const resetMutation = useMutation({
    mutationFn: async () => {
      if (!selectedUser) throw new Error(L('No user selected', 'اختار الشخص الأول'))
      if (!newEmail && !newPassword) throw new Error(L('Type a new e-mail or password', 'اكتب إيميل أو باسورد جديد'))
      
      await fetchApi('/api/users/reset-credentials', {
        method: 'POST',
        body: JSON.stringify({
          userId: selectedUser.id,
          newEmail: newEmail || undefined,
          newPassword: newPassword || undefined,
        }),
      })
    },
    onSuccess: () => {
      notify.success(L('Credentials reset successfully', 'بيانات الدخول اتغيّرت'), {
        description: selectedUser?.name,
      })
      queryClient.invalidateQueries({ queryKey: ['system-users-search'] })
      setSelectedUser(null)
      setNewEmail('')
      setNewPassword('')
      setQuery('')
    },
    onError: (e: unknown) => {
      notify.error(L('Reset failed', 'التغيير فشل'), { description: e instanceof Error ? e.message : L('Unknown error', 'حصل خطأ') })
    },
  })

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      {/* Left: Search */}
      <Card className="h-fit">
        <CardHeader>
          <CardTitle className="text-base">{L('1. Locate User', '1. دوّر على المستخدم')}</CardTitle>
          <CardDescription>{L('Search globally by name or email.', 'دوّر بالاسم أو الإيميل.')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              placeholder={L('Search users…', 'دوّر في المستخدمين…')}
              className="ps-9"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {isFetching && (
            <p className="text-xs text-slate-400 flex items-center gap-2">
              <Loader2 className="h-3 w-3 animate-spin" /> {L('Searching…', 'بيدوّر…')}
            </p>
          )}
          {users.length > 0 && !selectedUser && (
            <div className="max-h-96 overflow-y-auto rounded-lg border border-slate-200 divide-y">
              {users.map(u => (
                <button
                  key={u.id}
                  onClick={() => { setSelectedUser(u); setQuery('') }}
                  className="w-full text-start p-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-sm text-slate-900">{u.name}</p>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">
                      {roleName(u.role, L('en', 'ar') as 'en' | 'ar')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{u.email}</p>
                  {u.adminProfile && <p className="text-xs text-indigo-600 mt-1">{u.adminProfile.campusName}</p>}
                  {u.accountantProfile && <p className="text-xs text-teal-600 mt-1">{u.accountantProfile.campusName} (Acc)</p>}
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Right: Reset Action */}
      <Card className={!selectedUser ? 'opacity-50 pointer-events-none' : ''}>
        <CardHeader>
          <CardTitle className="text-base">{L('2. Security Override', '2. التغيير')}</CardTitle>
          <CardDescription>
            {selectedUser 
              ? L(`Update credentials for ${selectedUser.name} (${roleName(selectedUser.role, 'en')}).`, `غيّر بيانات دخول ${selectedUser.name} (${roleName(selectedUser.role, 'ar')}).`)
              : L('Select a user to perform a security override.', 'اختار المستخدم الأول.')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {selectedUser && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 mb-4">
              <p className="text-sm font-semibold text-red-900 mb-1">{L('Audit Warning', 'تنبيه')}</p>
              <p className="text-xs text-red-800">
                {L('This action forcefully invalidates current sessions for', 'ده هيخرّج من كل الأجهزة المستخدم')} <strong>{selectedUser.email}</strong>{L('. A permanent audit record will log this override under your Super Admin credentials.', '. وهيتسجل باسمك في سجل المراجعة.')}
              </p>
            </div>
          )}

          <div className="space-y-4 max-w-md">
            <div className="space-y-1">
              <Label htmlFor="new-email">{L('New Email Address', 'الإيميل الجديد')}</Label>
              <Input
                id="new-email"
                type="email"
                placeholder={selectedUser?.email ?? "Leave blank to keep current"}
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-password">{L('New Password', 'الباسورد الجديد')}</Label>
              <Input
                id="new-password"
                type="text" // Type text so admin can see what they are setting
                placeholder={L('Leave blank to keep current', 'سيبه فاضي علشان يفضل زي ما هو')}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <p className="text-[10px] text-slate-400">{L('Must be at least 8 characters if provided.', 'لو هتكتبه لازم 8 حروف على الأقل.')}</p>
            </div>

            <div className="pt-4 flex gap-3">
              <Button
                variant="destructive"
                onClick={() => resetMutation.mutate()}
                disabled={resetMutation.isPending || (!newEmail && !newPassword)}
                className="gap-2"
              >
                {resetMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                {L('Execute Override', 'نفّذ')}
              </Button>
              <Button variant="outline" onClick={() => setSelectedUser(null)}>
                {L('Cancel', 'إلغاء')}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
      {isSuperAdmin && selectedUser && !['SUPER_ADMIN', 'STUDENT', 'PARENT', 'GUARDIAN'].includes(selectedUser.role) && (
        <>
          <div className="lg:col-span-2"><AccountPlacesCard userId={selectedUser.id} name={selectedUser.name} /></div>
          <div className="lg:col-span-2"><UserPermissionsCard userId={selectedUser.id} name={selectedUser.name} role={selectedUser.role} /></div>
        </>
      )}
    </div>
  )
}

// ─── Tab 2: Provision Account Manager ───────────────────────────────────────

function ProvisionAccountantTab() {
  const [formData, setFormData] = useState({
    firstName: '', lastName: '', email: '', password: '', phoneNumber: '', campusId: '', employeeId: ''
  })

  // Fetch campuses for the dropdown
  const { data: campusData } = useQuery({
    queryKey: ['campuses', 'paged'],
    queryFn: () => fetchPaginatedApi<Campus>('/api/campuses?limit=100'),
  })
  const campuses = campusData?.data ?? []

  const provisionMutation = useMutation({
    mutationFn: async () => {
      await fetchApi('/api/users/create-accountant', {
        method: 'POST',
        body: JSON.stringify(formData),
      })
    },
    onSuccess: () => {
      notify.success(L('Account Manager provisioned', 'حساب المحاسب اتعمل'), {
        description: `${formData.firstName} ${formData.lastName} can now access the finance portal.`,
      })
      setFormData({ firstName: '', lastName: '', email: '', password: '', phoneNumber: '', campusId: '', employeeId: '' })
    },
    onError: (e: unknown) => {
      notify.error(L('Provisioning failed', 'عمل الحساب فشل'), { description: e instanceof Error ? e.message : L('Unknown error', 'حصل خطأ') })
    },
  })

  return (
    <Card id="accountant" className="max-w-3xl scroll-mt-20 border-teal-100">
      <CardHeader className="bg-teal-50/50 border-b border-teal-100 pb-6 rounded-t-xl">
        <CardTitle className="text-teal-900">{L('Provision Account Manager', 'حساب محاسب جديد')}</CardTitle>
        <CardDescription className="text-teal-700/70">
          {L('Create a new user with the ACCOUNTANT role. This grants them access to the Fee Collection Hub, Expense Ledger, and Campus Financial Reports.', 'اعمل مستخدم بدور محاسب. هيقدر يدخل التحصيل والمصاريف والتقارير المالية.')}
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-6">
        <form 
          className="grid gap-6 md:grid-cols-2"
          onSubmit={(e) => { e.preventDefault(); provisionMutation.mutate() }}
        >
          <div className="space-y-1">
            <Label htmlFor="acc-first">{L('First Name', 'الاسم الأول')} <span className="text-red-500">*</span></Label>
            <Input id="acc-first" required value={formData.firstName} onChange={(e) => setFormData(p => ({ ...p, firstName: e.target.value }))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="acc-last">{L('Last Name', 'اسم العيلة')} <span className="text-red-500">*</span></Label>
            <Input id="acc-last" required value={formData.lastName} onChange={(e) => setFormData(p => ({ ...p, lastName: e.target.value }))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="acc-email">{L('Email (Login ID)', 'الإيميل (للدخول)')} <span className="text-red-500">*</span></Label>
            <Input id="acc-email" type="email" required value={formData.email} onChange={(e) => setFormData(p => ({ ...p, email: e.target.value }))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="acc-pass">{L('Temporary Password', 'باسورد مؤقت')} <span className="text-red-500">*</span></Label>
            <Input id="acc-pass" required minLength={8} value={formData.password} onChange={(e) => setFormData(p => ({ ...p, password: e.target.value }))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="acc-phone">{L('Phone Number', 'التليفون')} <span className="text-red-500">*</span></Label>
            <Input id="acc-phone" required value={formData.phoneNumber} onChange={(e) => setFormData(p => ({ ...p, phoneNumber: e.target.value }))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="acc-campus">{L('Assigned Campus', 'الفرع')} <span className="text-red-500">*</span></Label>
            <Select value={formData.campusId} onValueChange={(v) => setFormData(p => ({ ...p, campusId: v }))}>
              <SelectTrigger id="acc-campus"><SelectValue placeholder={L('Select campus...', 'اختار الفرع...')} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{L('All Campuses (Global Access)', 'كل الفروع')}</SelectItem>
                {campuses.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1 md:col-span-2 max-w-sm">
            <Label htmlFor="acc-emp">{L('Employee ID (Optional)', 'الرقم الوظيفي (اختياري)')}</Label>
            <Input id="acc-emp" placeholder={L('Auto-generated if left blank', 'بيتعمل لوحده لو فاضي')} value={formData.employeeId} onChange={(e) => setFormData(p => ({ ...p, employeeId: e.target.value }))} />
            <p className="text-[10px] text-slate-500 mt-1">{L('Leave blank to auto-generate (e.g. ACC-2026-0001)', 'سيبه فاضي وهيتعمل لوحده (مثلاً ACC-2026-0001)')}</p>
          </div>
          
          <div className="md:col-span-2 pt-4 border-t border-slate-100">
            <Button type="submit" disabled={provisionMutation.isPending} className="bg-teal-600 hover:bg-teal-700 text-white w-full sm:w-auto">
              {provisionMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin me-2" /> : <UserPlus className="h-4 w-4 me-2" />}
              {L('Create Account Manager', 'اعمل حساب المحاسب')}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
