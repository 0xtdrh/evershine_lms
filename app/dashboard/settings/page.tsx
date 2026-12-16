'use client'

import { ask } from '@/components/ui/confirm-dialog'
import { useEffect, useState } from 'react'
import { signOut, useSession } from 'next-auth/react'
import { PORTAL_ROLES, passwordProblem } from '@/lib/security/password-policy'
import { MyDateOfBirthCard } from '@/components/birthdays/DateOfBirthCards'
import { AppearanceCard } from '@/components/settings/AppearanceCard'
import { PasskeyCard } from '@/components/security/Passkey'
import { AppCard } from '@/components/pwa/AppCard'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi, fetchPaginatedApi } from '@/lib/api-client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { 
  UserCircle, 
  Shield, 
  Search, 
  Key, 
  ShieldAlert, 
  Check, 
  Loader2, 
  Sparkles, 
  Plus, 
  AlertTriangle, 
  UserCheck, 
  Activity, 
  Building,
  ArrowRight,
  Info
} from 'lucide-react'
import { notify } from '@/lib/notify'
import { campusLabel } from '@/lib/places/label'
import { L, useI18n } from '@/lib/i18n/client'
import { browserLang, localizeMessage } from '@/lib/i18n/api-messages'
import { roleName } from '@/lib/i18n/roles'

/** The server's answer (a sentence or { message }) in the screen language */
const said = (e: unknown) => localizeMessage(typeof e === 'string' ? e : (e as { message?: string } | null)?.message, browserLang())

export default function SettingsPage() {
  useI18n() // re-render on a language switch
  const queryClient = useQueryClient()
  const { data: session } = useSession()
  const isAdmin = session?.user?.role === 'SUPER_ADMIN' || session?.user?.role === 'ADMIN'
  const canManageIdentity = ['SUPER_ADMIN', 'ACCOUNTANT', 'ADMIN', 'GUARDIAN'].includes(session?.user?.role ?? '')
  const canRequestIdentity = session?.user?.role === 'STUDENT'

  const [activeTab, setActiveTab] = useState<'profile' | 'credentials' | 'admins'>('profile')
  // ?tab=admins&add=1 (from Instructors & staff → Add staff) opens the admins tab and the add form
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search)
      const t = q.get('tab')
      if (t === 'admins' || t === 'credentials') setActiveTab(t)
      if (t === 'admins' && q.get('add') === '1') setIsCreateAdminOpen(true)
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Search & Filter States (Credentials Tab)
  const [searchQuery, setSearchQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('ALL')
  const [page, setPage] = useState(1)

  // Dialog State (Credentials Tab)
  const [selectedUser, setSelectedUser] = useState<any>(null)
  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [isResetting, setIsResetting] = useState(false)
  const [credentialsError, setCredentialsError] = useState<string | null>(null)

  // ─── Self-Password Change States ──────────────────────────────────────────────
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPasswordSelf, setNewPasswordSelf] = useState('')
  const [confirmPasswordSelf, setConfirmPasswordSelf] = useState('')
  const [isChangingPassword, setIsChangingPassword] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [displayName, setDisplayName] = useState('')
  const [profileImageFile, setProfileImageFile] = useState<File | null>(null)
  const [profileImagePreview, setProfileImagePreview] = useState('')
  const [identitySaving, setIdentitySaving] = useState(false)
  const [identityRequestSaving, setIdentityRequestSaving] = useState(false)
  const [identityNotice, setIdentityNotice] = useState<string | null>(null)
  const [profileLoading, setProfileLoading] = useState(true)
  const [profileError, setProfileError] = useState<string | null>(null)

  // ─── Admin Management States ──────────────────────────────────────────────────
  const [adminSearch, setAdminSearch] = useState('')
  const [adminRoleFilter, setAdminRoleFilter] = useState<'ALL' | 'SUPER_ADMIN' | 'ADMIN' | 'BRANCH_MANAGER' | 'SECRETARY' | 'MARKETING'>('ALL')
  const [adminPage, setAdminPage] = useState(1)

  // Dialog Trigger States
  const [isCreateAdminOpen, setIsCreateAdminOpen] = useState(false)
  const [editingAdmin, setEditingAdmin] = useState<any>(null)
  const [adminSubmitError, setAdminSubmitError] = useState<string | null>(null)

  // Create Form Fields
  const [adminFirstName, setAdminFirstName] = useState('')
  const [adminLastName, setAdminLastName] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [adminRole, setAdminRole] = useState<'ADMIN' | 'SUPER_ADMIN' | 'BRANCH_MANAGER' | 'SECRETARY' | 'MARKETING'>('ADMIN')
  const [adminCampusId, setAdminCampusId] = useState('')
  const [adminDepartment, setAdminDepartment] = useState('')
  const [isCreatingAdmin, setIsCreatingAdmin] = useState(false)

  // Edit Form Fields
  const [editFirstName, setEditFirstName] = useState('')
  const [editLastName, setEditLastName] = useState('')
  const [editRole, setEditRole] = useState<'ADMIN' | 'SUPER_ADMIN' | 'BRANCH_MANAGER' | 'SECRETARY' | 'MARKETING'>('ADMIN')
  const [editCampusId, setEditCampusId] = useState('')
  const [editDepartment, setEditDepartment] = useState('')
  const [isSavingAdminEdit, setIsSavingAdminEdit] = useState(false)

  // Query: Get Users Query (Credentials Tab - Standard Users)
  const { data: usersData, isLoading: isLoadingUsers, refetch } = useQuery({
    queryKey: ['admin-users-search', searchQuery, roleFilter, page],
    queryFn: () => fetchPaginatedApi<any>(
      `/api/users?query=${encodeURIComponent(searchQuery)}&role=${roleFilter === 'ALL' ? '' : roleFilter}&page=${page}&limit=10`
    ),
    enabled: isAdmin && activeTab === 'credentials',
  })

  const users = usersData?.data ?? []
  const totalUsers = usersData?.pagination.total ?? 0

  // Query: Get Admin Users List (Admin Control Tab)
  const { data: adminsData, isLoading: isLoadingAdmins, refetch: refetchAdmins } = useQuery({
    queryKey: ['admin-accounts-list', adminSearch, adminRoleFilter, adminPage],
    queryFn: () => fetchPaginatedApi<any>(
      `/api/users?query=${encodeURIComponent(adminSearch)}&role=${adminRoleFilter === 'ALL' ? 'ADMIN,SUPER_ADMIN,BRANCH_MANAGER,SECRETARY,MARKETING' : adminRoleFilter}&page=${adminPage}&limit=10`
    ),
    enabled: isAdmin && activeTab === 'admins',
  })

  // Query: Get Active Campus Directory for Selection
  const { data: campusesData } = useQuery({
    queryKey: ['active-campuses-list'],
    queryFn: () => fetchPaginatedApi<any>('/api/campuses?limit=100'),
    enabled: isAdmin && (activeTab === 'admins'),
  })

  const adminsList = adminsData?.data ?? []
  const totalAdmins = adminsData?.pagination.total ?? 0
  const activeCampuses = campusesData?.data ?? []

  // Summary numbers for the Admin tab — counted on the server over EVERY matching account
  // (they used to count only the 10 rows of the page on screen)
  const adminRolesParam = adminRoleFilter === 'ALL' ? 'ADMIN,SUPER_ADMIN,BRANCH_MANAGER,SECRETARY,MARKETING' : adminRoleFilter
  const { data: adminsSummary, refetch: refetchAdminsSummary } = useQuery({
    queryKey: ['admin-accounts-list', 'summary', adminSearch, adminRoleFilter],
    queryFn: () => fetchApi<{ superAdmins: number; campuses: number }>(
      `/api/users?query=${encodeURIComponent(adminSearch)}&role=${adminRolesParam}&summary=1`
    ),
    enabled: isAdmin && activeTab === 'admins',
  })
  const superAdminsCount = adminsSummary?.superAdmins ?? 0
  const uniqueCampusesCount = adminsSummary?.campuses ?? 0

  // Password strength logic
  const calculatePasswordStrength = (pass: string) => {
    if (!pass) return 0
    let score = 0
    if (pass.length >= 8) score += 20
    if (/[A-Z]/.test(pass)) score += 20
    if (/[a-z]/.test(pass)) score += 20
    if (/[0-9]/.test(pass)) score += 20
    if (/[^A-Za-z0-9]/.test(pass)) score += 20
    return score
  }

  const getStrengthFeedback = (score: number) => {
    if (score <= 40) return { label: L('Weak password', 'باسورد ضعيف'), color: 'bg-rose-500', text: 'text-rose-500' }
    if (score <= 80) return { label: L('Medium', 'متوسط'), color: 'bg-amber-500', text: 'text-amber-500' }
    return { label: L('Strong', 'قوي'), color: 'bg-emerald-500', text: 'text-emerald-500' }
  }

  const strengthScore = calculatePasswordStrength(newPasswordSelf)
  const strengthFeedback = getStrengthFeedback(strengthScore)

  useEffect(() => {
    let mounted = true
    const loadProfile = async () => {
      if (!session?.user?.id) {
        if (mounted) setProfileLoading(false)
        return
      }

      try {
        const result = await fetch('/api/profile/me', { credentials: 'include' })
        const json = await result.json()
        if (!result.ok || !json.success) {
          throw new Error(said(json.error) || L('Failed to load profile data', 'بيانات الحساب ماجاتش'))
        }

        const profile = json.data ?? { displayName: session?.user?.name ?? '', profilePictureUrl: '' }
        if (!mounted) return
        setDisplayName(profile.displayName ?? session?.user?.name ?? '')
        setProfileImagePreview(profile.profilePictureUrl ?? '')
      } catch (err: any) {
        if (!mounted) return
        setProfileError(err.message || L('Your details did not load', 'بياناتك ماجاتش'))
      } finally {
        if (mounted) setProfileLoading(false)
      }
    }

    loadProfile()
    return () => {
      mounted = false
    }
  }, [session?.user?.id, session?.user?.name])

  if (profileLoading) {
    return (
      <div className="max-w-5xl mx-auto py-12">
        <div className="animate-pulse space-y-3">
          <div className="h-6 w-48 rounded-lg bg-slate-200" />
          <div className="h-48 rounded-3xl bg-slate-200" />
        </div>
      </div>
    )
  }

  if (profileError) {
    return (
      <div className="max-w-5xl mx-auto py-12">
        <div className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          <p className="font-semibold">{L('Unable to load profile settings.', 'معرفناش نحمّل الإعدادات.')}</p>
          <p>{profileError}</p>
        </div>
      </div>
    )
  }
  // Handle Save Profile Form (Fallback action)
  const handleSavePersonal = async (e: React.FormEvent) => {
    e.preventDefault()
    setIdentitySaving(true)
    setIdentityNotice(null)
    try {
      if (canManageIdentity) {
        const formData = new FormData()
        if (displayName.trim()) {
          formData.append('displayName', displayName.trim())
        }
        if (profileImageFile) {
          formData.append('profileImage', profileImageFile)
        }

        const response = await fetch('/api/profile/me', {
          method: 'PATCH',
          body: formData,
          credentials: 'include',
        })

        const result = await response.json()
        if (result.success) {
          notify.success(L('Profile updated successfully', 'الحساب اتحدّث'))
          setProfileImageFile(null)
          setProfileImagePreview('')
          setDisplayName('')
        } else {
          throw new Error(said(result.error) || L('Not saved, try again', 'مااتحفظش، جرّب تاني'))
        }
      }
    } catch (err: any) {
      setIdentityNotice(err.message || L('Not saved, try again', 'مااتحفظش، جرّب تاني'))
      notify.error(L('Not saved, try again', 'معرفناش نحدّث الحساب'))
    } finally {
      setIdentitySaving(false)
    }
  }

  const handleIdentityRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    setIdentityRequestSaving(true)
    setIdentityNotice(null)
    try {
      if (canRequestIdentity) {
        await fetchApi('/api/profile/requests', {
          method: 'POST',
          body: JSON.stringify({ requestedField: 'displayName', proposedValue: displayName.trim() || undefined, reason: 'Requested profile update' }),
        })
        setIdentityNotice(L('Your request was sent to the Super Admin.', 'طلبك اتبعت للمدير العام يراجعه.'))
        notify.success(L('Profile change requested', 'اتبعت طلب التغيير'))
      }
    } catch (err: any) {
      setIdentityNotice(err.message || L('The request was not sent, try again', 'الطلب مااتبعتش، جرّب تاني'))
      notify.error(L('The request was not sent, try again', 'معرفناش نبعت الطلب'))
    } finally {
      setIdentityRequestSaving(false)
    }
  }

  // Handle Password Update Form
  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setPasswordError(null)

    if (!currentPassword || !newPasswordSelf || !confirmPasswordSelf) {
      setPasswordError(L('Please fill in all password fields.', 'اكتب الباسورد الحالي والجديد وأكّده.'))
      return
    }

    if (newPasswordSelf !== confirmPasswordSelf) {
      setPasswordError(L('The two new passwords do not match.', 'الباسورد الجديد مش زي التأكيد.'))
      return
    }

    // the same rule the server applies (staff 10+ letters and numbers, families 8+), never a different one on the screen
    const weak = passwordProblem(session?.user?.role, newPasswordSelf)
    if (weak) {
      setPasswordError(L(weak.en, weak.ar))
      return
    }

    setIsChangingPassword(true)
    try {
      await fetchApi('/api/users/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword,
          newPassword: newPasswordSelf,
          confirmPassword: confirmPasswordSelf,
        }),
      })
      notify.success(L('Success', 'تمام'), { description: L('Password updated. Please sign in again with the new password.', 'الباسورد اتغيّر. ادخل تاني بالباسورد الجديد.') })
      // The server signed out every session of this account (lib/session-guard.ts).
      await signOut({ callbackUrl: '/login?changed=1' })
      setCurrentPassword('')
      setNewPasswordSelf('')
      setConfirmPasswordSelf('')
    } catch (err: any) {
      setPasswordError(err.message || L('The current password is wrong, or the new one is not allowed.', 'الباسورد الحالي غلط، أو الجديد مش مسموح.'))
      notify.error(L('Password Update Failed', 'الباسورد ماتغيّرش'))
    } finally {
      setIsChangingPassword(false)
    }
  }

  // Handle credentials reset (Credentials Tab)
  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setCredentialsError(null)
    if (!selectedUser) return

    if (!newEmail && !newPassword) {
      setCredentialsError(L('Type a new e-mail or password', 'اكتب إيميل أو باسورد جديد'))
      return
    }

    setIsResetting(true)
    try {
      await fetchApi('/api/users/reset-credentials', {
        method: 'POST',
        body: JSON.stringify({
          userId: selectedUser.id,
          newEmail: newEmail !== selectedUser.email ? newEmail : undefined,
          newPassword: newPassword || undefined,
        })
      })
      notify.success(L('Credentials updated successfully!', 'الدخول اتغيّر!'))
      setSelectedUser(null)
      setNewPassword('')
      refetch()
    } catch (err: any) {
      setCredentialsError(err.message || L('Not saved, try again', 'مااتحفظش، جرّب تاني'))
    } finally {
      setIsResetting(false)
    }
  }

  const openResetDialog = (user: any) => {
    setSelectedUser(user)
    setNewEmail(user.email)
    setNewPassword('')
    setCredentialsError(null)
  }

  // Handle Create Admin Form Submit
  const handleCreateAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setAdminSubmitError(null)

    if (!adminFirstName || !adminLastName || !adminEmail || !adminPassword || (adminRole !== 'MARKETING' && !adminCampusId)) {
      setAdminSubmitError(L('Please complete all required fields.', 'املا الخانات المطلوبة.'))
      return
    }

    setIsCreatingAdmin(true)
    try {
      await fetchApi('/api/users/create-admin', {
        method: 'POST',
        body: JSON.stringify({
          firstName: adminFirstName,
          lastName: adminLastName,
          email: adminEmail,
          password: adminPassword,
          role: adminRole,
          campusId: adminCampusId,
          department: adminDepartment || undefined,
        }),
      })
      notify.success(L('Admin Created', 'الحساب اتعمل'), { description: `${adminFirstName} ${adminLastName} has been provisioned as an administrator.` })
      setIsCreateAdminOpen(false)
      // Reset form
      setAdminFirstName('')
      setAdminLastName('')
      setAdminEmail('')
      setAdminPassword('')
      setAdminRole('ADMIN')
      setAdminCampusId('')
      setAdminDepartment('')
      refetchAdmins(); refetchAdminsSummary()
    } catch (err: any) {
      setAdminSubmitError(err.message || L('The account was not made, try again', 'الحساب مااتعملش، جرّب تاني'))
    } finally {
      setIsCreatingAdmin(false)
    }
  }

  // Handle Edit Admin Form Submit
  const handleEditAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setAdminSubmitError(null)
    if (!editingAdmin) return

    if (!editFirstName || !editLastName || (editRole !== 'MARKETING' && !editCampusId)) {
      setAdminSubmitError(L('First name, last name and branch are required.', 'الاسم الأول والأخير والفرع مطلوبين.'))
      return
    }

    setIsSavingAdminEdit(true)
    try {
      await fetchApi(`/api/users/${editingAdmin.id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({
          firstName: editFirstName,
          lastName: editLastName,
          role: editRole,
          campusId: editCampusId,
          department: editDepartment || null,
        }),
      })
      notify.success(L('Admin Updated', 'الحساب اتحدّث'), { description: L('Administrator profile assignments saved successfully.', 'بيانات الحساب اتحفظت.') })
      setEditingAdmin(null)
      refetchAdmins(); refetchAdminsSummary()
    } catch (err: any) {
      setAdminSubmitError(err.message || L('Not saved, try again', 'مااتحفظش، جرّب تاني'))
    } finally {
      setIsSavingAdminEdit(false)
    }
  }

  // Toggle Admin Account access status
  const handleToggleAdminStatus = async (adminUser: any) => {
    if (session?.user?.id === adminUser.id) {
      notify.error(L('Safety Gate', 'تنبيه'), { description: L('You cannot deactivate your own account.', 'ماينفعش توقف حسابك إنت.') })
      return
    }

    const nextStatus = !adminUser.isActive
    const confirmation = (await ask(nextStatus ? L(`Let ${adminUser.name} sign in again?`, `ترجّع دخول ${adminUser.name}؟`) : L(`Stop ${adminUser.name} from signing in?`, `توقف دخول ${adminUser.name}؟`)))
    if (!confirmation) return

    try {
      await fetchApi(`/api/users/${adminUser.id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({
          isActive: nextStatus,
        }),
      })
      notify.success(L('Status Updated', 'الحالة اتغيّرت'), { description: adminUser.name })
      await queryClient.invalidateQueries({ queryKey: ['admin-users-search'] })
      await queryClient.invalidateQueries({ queryKey: ['admin-accounts-list'] })
    } catch (err: any) {
      notify.error(L('Failed to update status', 'معرفناش نغيّر الحالة'), { description: err.message })
    }
  }

  // Toggle User Account access status (Students, Teachers, Accountants, Guardians, Parents, Admins)
  const handleToggleUserStatus = async (targetUser: any) => {
    if (session?.user?.id === targetUser.id) {
      notify.error(L('Safety Gate', 'تنبيه'), { description: L('You cannot deactivate your own account.', 'ماينفعش توقف حسابك إنت.') })
      return
    }

    const nextStatus = !targetUser.isActive
    const confirmation = (await ask(nextStatus ? L(`Let ${targetUser.name} sign in again?`, `ترجّع دخول ${targetUser.name}؟`) : L(`Stop ${targetUser.name} from signing in?`, `توقف دخول ${targetUser.name}؟`)))
    if (!confirmation) return

    try {
      await fetchApi(`/api/users/${targetUser.id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({
          isActive: nextStatus,
        }),
      })
      notify.success(L('Status Updated', 'الحالة اتغيّرت'), { description: targetUser.name })
      await queryClient.invalidateQueries({ queryKey: ['admin-users-search'] })
      await queryClient.invalidateQueries({ queryKey: ['admin-accounts-list'] })
    } catch (err: any) {
      notify.error(L('Failed to update status', 'معرفناش نغيّر الحالة'), { description: err.message })
    }
  }

  const openEditAdminDialog = (adminUser: any) => {
    setEditingAdmin(adminUser)
    setAdminSubmitError(null)
    setEditFirstName(adminUser.adminProfile?.firstName || adminUser.name.split(' ')[0] || '')
    setEditLastName(adminUser.adminProfile?.lastName || adminUser.name.split(' ').slice(1).join(' ') || '')
    setEditRole(adminUser.role)
    setEditCampusId(adminUser.adminProfile?.campusId || '')
    setEditDepartment(adminUser.adminProfile?.department === 'N/A' ? '' : adminUser.adminProfile?.department || '')
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-12">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2">
            {L('Settings', 'الإعدادات')} <Sparkles className="w-5 h-5 text-indigo-500 animate-pulse" />
          </h1>
          <p className="text-xs text-gray-500 font-medium">{L('Manage your personal settings and administrative controls.', 'إعدادات حسابك، وإدارة حسابات الدخول والإداريين.')}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 items-start">
        {/* Navigation Sidebar */}
        <div className="md:col-span-1">
          <Card className="rounded-xl border shadow-sm bg-white p-3 space-y-1">
            <button
              onClick={() => setActiveTab('profile')}
              className={`w-full flex items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-bold transition-all duration-200 text-left border-l-2 ${
                activeTab === 'profile'
                  ? 'bg-indigo-600/5 text-indigo-700 border-indigo-600 shadow-sm'
                  : 'text-gray-600 border-transparent hover:bg-gray-50 hover:text-gray-900'
              }`}
            >
              <UserCircle className="w-4 h-4" /> {L('Profile & Security', 'حسابي والأمان')}
            </button>
            {isAdmin && (
              <>
                <button
                  onClick={() => setActiveTab('credentials')}
                  className={`w-full flex items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-bold transition-all duration-200 text-left border-l-2 ${
                    activeTab === 'credentials'
                      ? 'bg-indigo-600/5 text-indigo-700 border-indigo-600 shadow-sm'
                      : 'text-gray-600 border-transparent hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  <ShieldAlert className="w-4 h-4" /> {L('Reset User Credentials', 'باسورد وإيميل المستخدمين')}
                </button>
                <button
                  onClick={() => setActiveTab('admins')}
                  className={`w-full flex items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-bold transition-all duration-200 text-left border-l-2 ${
                    activeTab === 'admins'
                      ? 'bg-indigo-600/5 text-indigo-700 border-indigo-600 shadow-sm'
                      : 'text-gray-600 border-transparent hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  <Shield className="w-4 h-4" /> {L('Admin & Access Control', 'الإداريين والسكرتارية')}
                </button>
              </>
            )}
          </Card>
        </div>

        {/* Dynamic Content Area */}
        <div className="md:col-span-3 space-y-6">
          {activeTab === 'profile' && (
            <>
              {/* Profile Card */}
              <Card className="rounded-xl border shadow-sm bg-white overflow-hidden transition-all hover:shadow-md duration-300">
                <CardHeader className="border-b bg-gray-50/50 py-4">
                  <CardTitle className="text-sm font-bold text-gray-900">{L('Profile Information', 'بيانات حسابي')}</CardTitle>
                  <CardDescription className="text-xs">{L('Your basic account details.', 'البيانات الأساسية لحسابك.')}</CardDescription>
                </CardHeader>
                <CardContent className="pt-6">
                  <form onSubmit={handleSavePersonal} className="space-y-4">
                    <div className="space-y-1">
                      <Label className="text-xs font-bold text-gray-700">{L('Email Address', 'الإيميل')}</Label>
                      <Input value={session?.user?.email || ''} disabled className="bg-gray-50 text-gray-500 text-xs h-9 border-gray-200 cursor-not-allowed" />
                      <div className="flex items-center gap-1.5 mt-1 text-[10px] text-gray-400">
                        <Info className="w-3.5 h-3.5" />
                        <span>{L('Email cannot be modified by yourself. Contact system administrator.', 'مش هتقدر تغيّر الإيميل بنفسك. كلّم الأدمن.')}</span>
                      </div>
                    </div>
                    
                    <div className="space-y-1">
                      <Label className="text-xs font-bold text-gray-700">{L('User Role', 'الدور')}</Label>
                      <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 border rounded-lg max-w-xs transition-colors hover:bg-gray-100/50">
                        <Shield className="w-4 h-4 text-indigo-600 animate-pulse" />
                        <span className="text-xs font-bold text-gray-700">{roleName(session?.user?.role, L('en', 'ar') as 'en' | 'ar')}</span>
                      </div>
                    </div>

                    {(canManageIdentity || canRequestIdentity) && (
                      <div className="space-y-4">
                        <div className="space-y-1">
                          <Label className="text-xs font-bold text-gray-700">{L('Display Name', 'الاسم اللي بيظهر')}</Label>
                          <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={L('Enter your preferred display name', 'اكتب اسمك')} className="text-xs h-9 bg-white" />
                        </div>
                        
                        <div className="space-y-2">
                          <Label className="text-xs font-bold text-gray-700">{L('Profile Picture', 'الصورة')}</Label>
                          <div className="flex items-center gap-4">
                            <div className="relative">
                              {profileImagePreview ? (
                                <img 
                                  src={profileImagePreview} 
                                  alt={L('Preview', 'معاينة')} 
                                  className="w-20 h-20 rounded-lg object-cover border border-gray-200 shadow-sm"
                                />
                              ) : (
                                <div className="w-20 h-20 rounded-lg bg-gradient-to-br from-indigo-100 to-purple-100 border border-gray-200 flex items-center justify-center">
                                  <UserCircle className="w-10 h-10 text-indigo-400" />
                                </div>
                              )}
                            </div>
                            <div className="flex-1">
                              <div className="relative">
                                <Input
                                  type="file"
                                  accept="image/*"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0]
                                    if (file) {
                                      // Validate file size (max 5MB)
                                      if (file.size > 5 * 1024 * 1024) {
                                        notify.error(L('Image must be less than 5MB', 'الصورة لازم تكون أقل من 5MB'))
                                        return
                                      }
                                      setProfileImageFile(file)
                                      const reader = new FileReader()
                                      reader.onloadend = () => {
                                        setProfileImagePreview(reader.result as string)
                                      }
                                      reader.readAsDataURL(file)
                                    }
                                  }}
                                  className="text-xs h-9 bg-white cursor-pointer file:bg-indigo-600 file:text-white file:border-0 file:rounded file:px-3 file:py-1 file:text-xs file:font-bold file:cursor-pointer hover:file:bg-indigo-700 transition-all"
                                />
                              </div>
                              <p className="text-[10px] text-gray-400 mt-1">{L('JPG, PNG, or GIF (Max 5MB)', 'JPG أو PNG أو GIF (أقصى 5MB)')}</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {identityNotice && (
                      <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-700">{identityNotice}</div>
                    )}

                    <div className="flex flex-wrap gap-3">
                      <Button type="submit" disabled={identitySaving} className="text-xs h-9 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-bold px-5 transition-all">
                        {identitySaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        {canRequestIdentity ? L('Send the request', 'ابعت الطلب') : L('Save changes', 'احفظ التغييرات')}
                      </Button>
                      {canRequestIdentity && (
                        <Button type="button" variant="outline" disabled={identityRequestSaving} onClick={handleIdentityRequest} className="text-xs h-9 font-bold px-5">
                          {identityRequestSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                          {L('Request Approval', 'اطلب الموافقة')}
                        </Button>
                      )}
                    </div>
                  </form>
                </CardContent>
              </Card>

              <AppearanceCard />
              <AppCard />

              {session?.user?.role !== 'STUDENT' && session?.user?.role !== 'TEACHER' && <MyDateOfBirthCard />}

              {/* Passkey (schools part ب piece 3): families turn the fingerprint / face sign-in on and see their devices; staff get nothing */}
              <PasskeyCard />

              {/* Password Card */}
              <Card className="rounded-xl border shadow-sm bg-white overflow-hidden transition-all hover:shadow-md duration-300">
                <CardHeader className="border-b bg-gray-50/50 py-4">
                  <CardTitle className="text-sm font-bold text-gray-900">{L('Change Password', 'تغيير الباسورد')}</CardTitle>
                  <CardDescription className="text-xs">{L('Ensure your account is using a long, random password to stay secure.', 'استخدم باسورد طويل وصعب علشان حسابك يفضل آمن.')}</CardDescription>
                </CardHeader>
                <CardContent className="pt-6">
                  <form onSubmit={handleChangePasswordSubmit} className="space-y-4">
                    {/* Error Banner */}
                    {passwordError && (
                      <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 animate-shake">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                        <span className="text-xs font-medium">{passwordError}</span>
                      </div>
                    )}

                    <div className="space-y-3.5">
                      <div className="space-y-1">
                        <Label className="text-xs font-bold text-gray-700">{L('Current Password', 'الباسورد الحالي')}</Label>
                        <Input
                          type="password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="••••••••"
                          className="text-xs h-9 bg-white focus-visible:ring-indigo-500"
                        />
                      </div>
                      
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <Label className="text-xs font-bold text-gray-700">{L('New Password', 'الباسورد الجديد')}</Label>
                          <Input
                            type="password"
                            value={newPasswordSelf}
                            onChange={(e) => setNewPasswordSelf(e.target.value)}
                            placeholder={PORTAL_ROLES.includes(String(session?.user?.role ?? '')) ? L('•••••••• (8+ characters)', '•••••••• (8 حروف على الأقل)') : L('•••••••• (10+ letters and numbers)', '•••••••• (10 حروف وأرقام على الأقل)')}
                            className="text-xs h-9 bg-white focus-visible:ring-indigo-500"
                          />
                          {/* Strength Indicator */}
                          {newPasswordSelf && (
                            <div className="mt-1.5 space-y-1">
                              <div className="flex justify-between items-center text-[9px] font-bold">
                                <span className={strengthFeedback.text}>{strengthFeedback.label}</span>
                                <span className="text-gray-400">{strengthScore}%</span>
                              </div>
                              <div className="h-1 w-full bg-gray-150 rounded-full overflow-hidden">
                                <div 
                                  className={`h-full ${strengthFeedback.color} transition-all duration-300`} 
                                  style={{ width: `${strengthScore}%` }} 
                                />
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs font-bold text-gray-700">{L('Confirm New Password', 'أكّد الباسورد الجديد')}</Label>
                          <Input
                            type="password"
                            value={confirmPasswordSelf}
                            onChange={(e) => setConfirmPasswordSelf(e.target.value)}
                            placeholder="••••••••"
                            className="text-xs h-9 bg-white focus-visible:ring-indigo-500"
                          />
                        </div>
                      </div>
                    </div>
                    
                    <Button
                      type="submit"
                      disabled={isChangingPassword}
                      className="text-xs h-9 font-bold bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white px-5 shadow-sm transition-all"
                    >
                      {isChangingPassword ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                          {L('Updating Password...', 'بيغيّر الباسورد…')}
                        </>
                      ) : (
                        L('Change the password', 'غيّر الباسورد')
                      )}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </>
          )}

          {activeTab === 'credentials' && isAdmin && (
            <Card className="rounded-xl border shadow-sm bg-white overflow-hidden transition-all hover:shadow-md duration-300">
              <CardHeader className="border-b bg-gray-50/50 py-4">
                <CardTitle className="text-sm font-bold text-gray-900">{L('Credential Control Center', 'باسورد وإيميل المستخدمين')}</CardTitle>
                <CardDescription className="text-xs">{L('Quick search and reset email/password credentials for any active staff, student, or guardian account.', 'دوّر على أي موظف أو طالب أو ولي أمر وغيّر الإيميل أو الباسورد بتاعه.')}</CardDescription>
              </CardHeader>
              <CardContent className="pt-6 space-y-6">
                {/* Search & Filter Bar */}
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                    <Input
                      placeholder={L('Search by Name or Email...', 'دوّر بالاسم أو الإيميل…')}
                      value={searchQuery}
                      onChange={(e) => { setSearchQuery(e.target.value); setPage(1) }}
                      className="pl-9 text-xs h-9 bg-white"
                    />
                  </div>
                  <Select value={roleFilter} onValueChange={(val) => { setRoleFilter(val); setPage(1) }}>
                    <SelectTrigger className="w-full sm:w-44 text-xs h-9 bg-white">
                      <SelectValue placeholder={L('All Roles', 'كل الأدوار')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL" className="text-xs">{L('All Roles', 'كل الأدوار')}</SelectItem>
                      <SelectItem value="SUPER_ADMIN" className="text-xs">{L('Super Admin', 'سوبر أدمن')}</SelectItem>
                      <SelectItem value="ADMIN" className="text-xs">{L('Admin', 'إداري')}</SelectItem>
                      <SelectItem value="BRANCH_MANAGER" className="text-xs">{L('Branch Manager', 'مدير فرع')}</SelectItem>
                      <SelectItem value="SECRETARY" className="text-xs">{L('Secretary', 'سكرتارية')}</SelectItem>
                      <SelectItem value="MARKETING" className="text-xs">{L('Marketing', 'تسويق')}</SelectItem>
                      <SelectItem value="TEACHER" className="text-xs">{L('Teacher', 'مدرب')}</SelectItem>
                      <SelectItem value="STUDENT" className="text-xs">{L('Student', 'طالب')}</SelectItem>
                      <SelectItem value="ACCOUNTANT" className="text-xs">{L('Account Manager', 'محاسب')}</SelectItem>
                      <SelectItem value="PARENT" className="text-xs">{L('Parent', 'ولي أمر')}</SelectItem>
                      <SelectItem value="GUARDIAN" className="text-xs">{L('Guardian', 'ولي أمر')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Users List */}
                {isLoadingUsers ? (
                  <div className="flex flex-col items-center justify-center py-12 gap-2">
                    <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
                    <p className="text-xs text-gray-400 font-bold">{L('Loading user database...', 'بيحمّل المستخدمين…')}</p>
                  </div>
                ) : users.length === 0 ? (
                  <div className="text-center py-12 border border-dashed rounded-xl bg-gray-50">
                    <UserCircle className="w-8 h-8 mx-auto text-gray-350" />
                    <p className="text-xs text-gray-500 font-medium mt-2">{L('No matching users found.', 'مفيش نتايج.')}</p>
                  </div>
                ) : (
                  <div className="border rounded-xl overflow-hidden bg-white shadow-sm transition-all">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-gray-50/75 border-b text-[10px] uppercase font-bold text-gray-500 tracking-wider">
                            <th className="px-4 py-3">{L('Associated Profile', 'الشخص')}</th>
                            <th className="px-4 py-3">{L('Login Email', 'إيميل الدخول')}</th>
                            <th className="px-4 py-3">{L('System Role', 'الدور')}</th>
                            <th className="px-4 py-3">{L('Status', 'الحالة')}</th>
                            <th className="px-4 py-3 text-right">{L('Actions', 'إجراء')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y text-xs text-gray-700">
                          {users.map((u: any) => (
                            <tr key={u.id} className="hover:bg-indigo-50/20 transition-colors duration-150">
                              <td className="px-4 py-3.5 font-bold text-gray-900">{u.name}</td>
                              <td className="px-4 py-3.5 font-mono text-[11px] text-gray-500">{u.email}</td>
                              <td className="px-4 py-3.5">
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                                  {roleName(u.role, L('en', 'ar') as 'en' | 'ar')}
                                </span>
                              </td>
                              <td className="px-4 py-3.5">
                                <button
                                  onClick={() => handleToggleUserStatus(u)}
                                  disabled={
                                    session?.user?.id === u.id ||
                                    (session?.user?.role === 'ADMIN' && (u.role === 'ADMIN' || u.role === 'SUPER_ADMIN'))
                                  }
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all ${
                                    session?.user?.id === u.id ||
                                    (session?.user?.role === 'ADMIN' && (u.role === 'ADMIN' || u.role === 'SUPER_ADMIN'))
                                      ? 'opacity-60 cursor-not-allowed bg-gray-50 text-gray-400 border-gray-200' 
                                      : 'hover:opacity-85 shadow-sm active:scale-95'
                                  } ${
                                    u.isActive 
                                      ? 'bg-green-50 text-green-700 border-green-200 shadow-green-50' 
                                      : 'bg-rose-50 text-rose-700 border-rose-200 shadow-rose-50'
                                  }`}
                                >
                                  {u.isActive ? L('Active', 'شغّال') : L('Suspended', 'موقوف')}
                                </button>
                              </td>
                              <td className="px-4 py-3.5 text-right">
                                <Button
                                  size="sm"
                                  disabled={session?.user?.role === 'ADMIN' && u.role === 'SUPER_ADMIN'}
                                  onClick={() => openResetDialog(u)}
                                  className="h-7 text-[10px] font-bold bg-indigo-50 hover:bg-indigo-100 active:scale-95 text-indigo-700 gap-1 border border-indigo-150 rounded-md transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  <Key className="w-3 h-3" /> {L('Reset Credentials', 'غيّر الدخول')}
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Pagination Bar */}
                    {totalUsers > 10 && (
                      <div className="flex items-center justify-between border-t bg-gray-50 px-4 py-3">
                        <span className="text-[10px] text-gray-500 font-bold">
                          {L('Showing', 'عرض')} {users.length} {L('of', 'من')} {totalUsers} {L('Accounts', 'حساب')}
                        </span>
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={page === 1}
                            onClick={() => setPage(p => Math.max(1, p - 1))}
                            className="h-7 text-[10px] active:scale-95"
                          >
                            {L('Previous', 'السابق')}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={page * 10 >= totalUsers}
                            onClick={() => setPage(p => p + 1)}
                            className="h-7 text-[10px] active:scale-95"
                          >
                            {L('Next', 'التالي')}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {activeTab === 'admins' && isAdmin && (
            <div className="space-y-6 animate-fadeIn">
              {/* Core Analytics Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card className="rounded-xl border shadow-sm bg-white p-4.5 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md hover:border-indigo-100 flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-600">
                    <UserCheck className="w-5 h-5 animate-pulse" />
                  </div>
                  <div>
                    <p className="text-[10px] uppercase font-black tracking-wider text-gray-400">{L('Total Administrators', 'كل الإداريين')}</p>
                    <h3 className="text-xl font-black text-gray-900 leading-none mt-1">{totalAdmins}</h3>
                  </div>
                </Card>
                <Card className="rounded-xl border shadow-sm bg-white p-4.5 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md hover:border-amber-100 flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-100 text-amber-600">
                    <Shield className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[10px] uppercase font-black tracking-wider text-gray-400">{L('Super Admins', 'سوبر أدمن')}</p>
                    <h3 className="text-xl font-black text-gray-900 leading-none mt-1">{superAdminsCount}</h3>
                  </div>
                </Card>
                <Card className="rounded-xl border shadow-sm bg-white p-4.5 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md hover:border-emerald-100 flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-100 text-emerald-600">
                    <Building className="w-5 h-5 animate-bounce duration-1000" />
                  </div>
                  <div>
                    <p className="text-[10px] uppercase font-black tracking-wider text-gray-400">{L('Campus Divisions', 'الفروع')}</p>
                    <h3 className="text-xl font-black text-gray-900 leading-none mt-1">{uniqueCampusesCount}</h3>
                  </div>
                </Card>
              </div>

              {/* Access Control Card */}
              <Card className="rounded-xl border shadow-sm bg-white overflow-hidden transition-all hover:shadow-md duration-300">
                <CardHeader className="border-b bg-gray-50/50 py-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div>
                    <CardTitle className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                      {L('Admin Directory', 'الإداريين والسكرتارية')} <Activity className="w-4 h-4 text-emerald-500 animate-pulse" />
                    </CardTitle>
                    <CardDescription className="text-xs">{L('Manage administrative users, assign school campuses, and delegate permissions.', 'حسابات الإداريين ومديري الفروع والسكرتارية والتسويق، وكل واحد في أنهي فرع.')}</CardDescription>
                  </div>
                  <Button
                    onClick={() => {
                      setAdminSubmitError(null)
                      setIsCreateAdminOpen(true)
                    }}
                    className="bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-xs font-bold h-9 px-4 rounded-lg flex items-center gap-1.5 shadow-sm border border-indigo-500 transition-all"
                  >
                    <Plus className="w-4 h-4" /> {L('Add Administrator', 'ضيف إداري / سكرتيرة')}
                  </Button>
                </CardHeader>
                <CardContent className="pt-6 space-y-6">
                  {/* Search & Filter */}
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                      <Input
                        placeholder={L('Search admin profiles by name, email, department...', 'دوّر بالاسم أو الإيميل أو القسم…')}
                        value={adminSearch}
                        onChange={(e) => { setAdminSearch(e.target.value); setAdminPage(1) }}
                        className="pl-9 text-xs h-9 bg-white focus-visible:ring-indigo-500"
                      />
                    </div>
                    <Select
                      value={adminRoleFilter}
                      onValueChange={(val) => { setAdminRoleFilter(val as any); setAdminPage(1) }}
                    >
                      <SelectTrigger className="w-full sm:w-44 text-xs h-9 bg-white">
                        <SelectValue placeholder={L('All Admin Roles', 'كل الأدوار')} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL" className="text-xs">{L('All Admin Roles', 'كل الأدوار')}</SelectItem>
                        <SelectItem value="SUPER_ADMIN" className="text-xs">{L('Super Admin', 'سوبر أدمن')}</SelectItem>
                        <SelectItem value="ADMIN" className="text-xs">{L('Admin', 'إداري')}</SelectItem>
                        <SelectItem value="BRANCH_MANAGER" className="text-xs">{L('Branch Manager', 'مدير فرع')}</SelectItem>
                        <SelectItem value="SECRETARY" className="text-xs">{L('Secretary', 'سكرتارية')}</SelectItem>
                        <SelectItem value="MARKETING" className="text-xs">{L('Marketing', 'تسويق')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Admins Table */}
                  {isLoadingAdmins ? (
                    <div className="flex flex-col items-center justify-center py-12 gap-2">
                      <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
                      <p className="text-xs text-gray-400 font-bold">{L('Loading administrator directory...', 'بيحمّل…')}</p>
                    </div>
                  ) : adminsList.length === 0 ? (
                    <div className="text-center py-12 border border-dashed rounded-xl bg-gray-50">
                      <Shield className="w-8 h-8 mx-auto text-gray-300 animate-pulse" />
                      <p className="text-xs text-gray-500 font-medium mt-2">{L('No administrators found matching current criteria.', 'مفيش نتايج.')}</p>
                    </div>
                  ) : (
                    <div className="border rounded-xl overflow-hidden bg-white shadow-sm transition-all duration-300">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-gray-50/75 border-b text-[10px] uppercase font-bold text-gray-500 tracking-wider">
                              <th className="px-4 py-3">{L('Administrator', 'الاسم')}</th>
                              <th className="px-4 py-3">{L('Email Address', 'الإيميل')}</th>
                              <th className="px-4 py-3">{L('Campus Scope', 'الفرع')}</th>
                              <th className="px-4 py-3">{L('Department', 'القسم')}</th>
                              <th className="px-4 py-3">{L('Role', 'الدور')}</th>
                              <th className="px-4 py-3">{L('Status', 'الحالة')}</th>
                              <th className="px-4 py-3 text-right">{L('Actions', 'إجراء')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y text-xs text-gray-700">
                            {adminsList.map((u: any) => {
                              const avatarInitials = u.name 
                                ? u.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()
                                : 'AD'

                              return (
                                <tr key={u.id} className="hover:bg-indigo-50/10 transition-colors duration-150">
                                  <td className="px-4 py-3.5">
                                    <div className="flex items-center gap-2.5">
                                      <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center text-[10px] font-black shadow-sm tracking-tighter">
                                        {avatarInitials}
                                      </div>
                                      <span className="font-bold text-gray-900">{u.name}</span>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3.5 font-mono text-[11px] text-gray-500">{u.email}</td>
                                  <td className="px-4 py-3.5">
                                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-blue-50 border border-blue-100 text-blue-800 text-[10px] font-bold shadow-sm shadow-blue-50/50">
                                      {u.adminProfile?.campusName || 'Unassigned'}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3.5 text-gray-600 font-medium">{u.adminProfile?.department || 'N/A'}</td>
                                  <td className="px-4 py-3.5">
                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[9px] font-black border tracking-wider uppercase shadow-sm ${
                                      u.role === 'SUPER_ADMIN' 
                                        ? 'bg-amber-50/80 border-amber-200 text-amber-800 shadow-amber-50/50' 
                                        : 'bg-indigo-50/80 border-indigo-200 text-indigo-800 shadow-indigo-50/50'
                                    }`}>
                                      {roleName(u.role, L('en', 'ar') as 'en' | 'ar')}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3.5">
                                    <button
                                      onClick={() => handleToggleAdminStatus(u)}
                                      disabled={
                                        session?.user?.id === u.id ||
                                        (session?.user?.role === 'ADMIN' && (u.role === 'ADMIN' || u.role === 'SUPER_ADMIN'))
                                      }
                                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all ${
                                        session?.user?.id === u.id ||
                                        (session?.user?.role === 'ADMIN' && (u.role === 'ADMIN' || u.role === 'SUPER_ADMIN'))
                                          ? 'opacity-60 cursor-not-allowed bg-gray-50 text-gray-400 border-gray-200' 
                                          : 'hover:opacity-85 shadow-sm active:scale-95'
                                      } ${
                                        u.isActive 
                                          ? 'bg-green-50 text-green-700 border-green-200 shadow-green-50' 
                                          : 'bg-rose-50 text-rose-700 border-rose-200 shadow-rose-50'
                                      }`}
                                    >
                                      {u.isActive ? L('Active', 'شغّال') : L('Suspended', 'موقوف')}
                                    </button>
                                  </td>
                                  <td className="px-4 py-3.5 text-right">
                                    <Button
                                      size="sm"
                                      disabled={session?.user?.role === 'ADMIN' && u.role === 'SUPER_ADMIN'}
                                      onClick={() => openEditAdminDialog(u)}
                                      className="h-7 text-[10px] font-bold bg-white hover:bg-gray-50 active:scale-95 text-gray-700 border border-gray-250 rounded-md shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                      {L('Edit Scope', 'تعديل')}
                                    </Button>
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Pagination */}
                      {totalAdmins > 10 && (
                        <div className="flex items-center justify-between border-t bg-gray-50 px-4 py-3">
                          <span className="text-[10px] text-gray-500 font-bold">
                            {L('Showing', 'عرض')} {adminsList.length} {L('of', 'من')} {totalAdmins} {L('Administrators', 'إداري')}
                          </span>
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={adminPage === 1}
                              onClick={() => setAdminPage(p => Math.max(1, p - 1))}
                              className="h-7 text-[10px] active:scale-95"
                            >
                              {L('Previous', 'السابق')}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={adminPage * 10 >= totalAdmins}
                              onClick={() => setAdminPage(p => p + 1)}
                              className="h-7 text-[10px] active:scale-95"
                            >
                              {L('Next', 'التالي')}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>

      {/* Credentials Reset Modal Dialog */}
      {selectedUser && (
        <Dialog open={!!selectedUser} onOpenChange={(open) => !open && setSelectedUser(null)}>
          <DialogContent className="sm:max-w-md p-6 rounded-xl border bg-white shadow-xl animate-scaleIn">
            <DialogHeader className="pb-4 border-b">
              <div className="flex items-center gap-2 text-rose-700">
                <ShieldAlert className="w-5 h-5 animate-bounce" />
                <DialogTitle className="text-base font-black text-gray-900">{L('Reset Credentials', 'غيّر الدخول')}</DialogTitle>
              </div>
              <DialogDescription className="text-xs text-gray-500">
                {L('Updating credentials for', 'تغيير الدخول لـ')} <span className="font-bold text-gray-800">{selectedUser.name}</span> ({roleName(selectedUser.role, L('en', 'ar') as 'en' | 'ar')}).
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleResetSubmit} className="space-y-4 pt-4">
              {/* Error Banner */}
              {credentialsError && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 animate-shake">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span className="text-xs font-medium">{credentialsError}</span>
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs font-bold text-gray-700">{L('Login Email Address', 'إيميل الدخول')}</Label>
                <Input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                  className="text-xs h-9 bg-white focus-visible:ring-indigo-500 border-gray-200"
                />
                <p className="text-[9px] text-gray-400">{L('Updating this will automatically sync emails in the corresponding student/staff profile.', 'الإيميل الجديد بيتحدّث في ملف الشخص كمان.')}</p>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-gray-700">{L('New Password', 'الباسورد الجديد')}</Label>
                <Input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={L('•••••••• (10+ letters and numbers)', '•••••••• (10 حروف وأرقام على الأقل)')}
                  className="text-xs h-9 bg-white focus-visible:ring-indigo-500 border-gray-200"
                />
                <p className="text-[9px] text-gray-400">{L('Leave empty to keep the current password unchanged.', 'سيبه فاضي لو مش عايز تغيّر الباسورد.')}</p>
              </div>

              <DialogFooter className="pt-4 border-t gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => setSelectedUser(null)} className="text-xs h-9 active:scale-95 transition-transform">
                  {L('Cancel', 'إلغاء')}
                </Button>
                <Button
                  type="submit"
                  disabled={isResetting}
                  className="text-xs h-9 bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-2 px-5 shadow-sm border border-indigo-500 active:scale-95 transition-transform"
                >
                  {isResetting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {L('Saving changes...', 'بيحفظ…')}
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      {L('Save Credentials', 'احفظ')}
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Create Administrator Modal Dialog */}
      {isCreateAdminOpen && (
        <Dialog open={isCreateAdminOpen} onOpenChange={(open) => !open && setIsCreateAdminOpen(false)}>
          <DialogContent className="sm:max-w-md p-6 rounded-xl border bg-white shadow-xl animate-scaleIn">
            <DialogHeader className="pb-4 border-b">
              <div className="flex items-center gap-2 text-indigo-750">
                <Shield className="w-5 h-5 text-indigo-650 animate-pulse" />
                <DialogTitle className="text-base font-black text-gray-900">{L('Add New Administrator', 'حساب جديد (إداري / مدير فرع / سكرتارية / تسويق)')}</DialogTitle>
              </div>
              <DialogDescription className="text-xs text-gray-500">
                {L('Provision a new administrator account and assign their school campus profile.', 'اعمل حساب واختار الدور والفرع. المدرب بيتعمل من «المدربين والموظفين»، والمحاسب من «إدارة الحسابات».')}
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleCreateAdminSubmit} className="space-y-4 pt-4">
              {/* Error Banner */}
              {adminSubmitError && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 animate-shake">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span className="text-xs font-medium">{adminSubmitError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-gray-700">{L('First Name', 'الاسم الأول')} <span className="text-rose-500">*</span></Label>
                  <Input
                    value={adminFirstName}
                    onChange={(e) => setAdminFirstName(e.target.value)}
                    required
                    placeholder={L('e.g. John', 'مثلاً: أحمد')}
                    className="text-xs h-9 bg-white focus-visible:ring-indigo-500 border-gray-200"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-gray-700">{L('Last Name', 'اسم العيلة')} <span className="text-rose-500">*</span></Label>
                  <Input
                    value={adminLastName}
                    onChange={(e) => setAdminLastName(e.target.value)}
                    required
                    placeholder={L('e.g. Doe', 'مثلاً: محمود')}
                    className="text-xs h-9 bg-white focus-visible:ring-indigo-500 border-gray-200"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-gray-700">{L('Login Email Address', 'إيميل الدخول')} <span className="text-rose-500">*</span></Label>
                <Input
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  required
                  placeholder={L('admin.name@technova.com', 'name@technova.com')}
                  className="text-xs h-9 bg-white focus-visible:ring-indigo-500 border-gray-200"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-gray-700">{L('Password', 'الباسورد')} <span className="text-rose-500">*</span></Label>
                <Input
                  type="password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  required
                  placeholder={L('•••••••• (10+ letters and numbers)', '•••••••• (10 حروف وأرقام على الأقل)')}
                  className="text-xs h-9 bg-white focus-visible:ring-indigo-500 border-gray-200"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-gray-700">{L('System Role', 'الدور')} <span className="text-rose-500">*</span></Label>
                  <Select value={adminRole} onValueChange={(val) => setAdminRole(val as any)}>
                    <SelectTrigger className="text-xs h-9 bg-white border-gray-200 focus:ring-indigo-500">
                      <SelectValue placeholder={L('Select Role', 'اختار الدور')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ADMIN" className="text-xs">{L('Admin', 'إداري')}</SelectItem>
                      {session?.user?.role === 'SUPER_ADMIN' && (
                        <SelectItem value="SUPER_ADMIN" className="text-xs">{L('Super Admin', 'سوبر أدمن')}</SelectItem>
                      )}
                      <SelectItem value="BRANCH_MANAGER" className="text-xs">{L('Branch Manager', 'مدير فرع')}</SelectItem>
                      <SelectItem value="SECRETARY" className="text-xs">{L('Secretary', 'سكرتارية')}</SelectItem>
                      <SelectItem value="MARKETING" className="text-xs">{L('Marketing', 'تسويق')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-gray-700">{L('Campus Scope', 'الفرع')} {adminRole !== 'MARKETING' && <span className="text-rose-500">*</span>}{adminRole === 'MARKETING' && <span className="text-gray-400 font-normal">{L('(optional)', '(اختياري)')}</span>}</Label>
                  <Select value={adminCampusId} onValueChange={setAdminCampusId}>
                    <SelectTrigger className="text-xs h-9 bg-white border-gray-200 focus:ring-indigo-500">
                      <SelectValue placeholder={L('Select Campus', 'اختار الفرع')} />
                    </SelectTrigger>
                    <SelectContent>
                      {activeCampuses.map((c: any) => (
                        <SelectItem key={c.id} value={c.id} className="text-xs">
                          {campusLabel(c)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-gray-700">{L('Department / Title', 'القسم / الوظيفة')} <span className="text-gray-400">{L('(Optional)', '(اختياري)')}</span></Label>
                <Input
                  value={adminDepartment}
                  onChange={(e) => setAdminDepartment(e.target.value)}
                  placeholder={L('e.g. Academic Head, HR Manager', 'مثلاً: مسؤول التسجيل')}
                  className="text-xs h-9 bg-white focus-visible:ring-indigo-500 border-gray-200"
                />
              </div>

              <DialogFooter className="pt-4 border-t gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => setIsCreateAdminOpen(false)} className="text-xs h-9 active:scale-95 transition-transform">
                  {L('Cancel', 'إلغاء')}
                </Button>
                <Button
                  type="submit"
                  disabled={isCreatingAdmin}
                  className="text-xs h-9 bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-2 px-5 shadow-sm border border-indigo-500 active:scale-95 transition-transform"
                >
                  {isCreatingAdmin ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {L('Provisioning...', 'بيعمل الحساب…')}
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      {L('Create Administrator', 'اعمل الحساب')}
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Edit Administrator Modal Dialog */}
      {editingAdmin && (
        <Dialog open={!!editingAdmin} onOpenChange={(open) => !open && setEditingAdmin(null)}>
          <DialogContent className="sm:max-w-md p-6 rounded-xl border bg-white shadow-xl animate-scaleIn">
            <DialogHeader className="pb-4 border-b">
              <div className="flex items-center gap-2 text-indigo-750">
                <Shield className="w-5 h-5 text-indigo-600 animate-pulse" />
                <DialogTitle className="text-base font-black text-gray-900">{L('Edit Administrator Assignments', 'تعديل الحساب')}</DialogTitle>
              </div>
              <DialogDescription className="text-xs text-gray-500">
                {L('Update assignments and administrative details for', 'تعديل الدور والفرع لـ')} <span className="font-bold text-gray-800">{editingAdmin.name}</span>.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleEditAdminSubmit} className="space-y-4 pt-4">
              {/* Error Banner */}
              {adminSubmitError && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 animate-shake">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span className="text-xs font-medium">{adminSubmitError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-gray-700">{L('First Name', 'الاسم الأول')} <span className="text-rose-500">*</span></Label>
                  <Input
                    value={editFirstName}
                    onChange={(e) => setEditFirstName(e.target.value)}
                    required
                    className="text-xs h-9 bg-white focus-visible:ring-indigo-500 border-gray-200"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-gray-700">{L('Last Name', 'اسم العيلة')} <span className="text-rose-500">*</span></Label>
                  <Input
                    value={editLastName}
                    onChange={(e) => setEditLastName(e.target.value)}
                    required
                    className="text-xs h-9 bg-white focus-visible:ring-indigo-500 border-gray-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-gray-700">{L('System Role', 'الدور')} <span className="text-rose-500">*</span></Label>
                  <Select value={editRole} onValueChange={(val) => setEditRole(val as any)}>
                    <SelectTrigger className="text-xs h-9 bg-white border-gray-200 focus:ring-indigo-500">
                      <SelectValue placeholder={L('Select Role', 'اختار الدور')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ADMIN" className="text-xs">{L('Admin', 'إداري')}</SelectItem>
                      {session?.user?.role === 'SUPER_ADMIN' && (
                        <SelectItem value="SUPER_ADMIN" className="text-xs">{L('Super Admin', 'سوبر أدمن')}</SelectItem>
                      )}
                      <SelectItem value="BRANCH_MANAGER" className="text-xs">{L('Branch Manager', 'مدير فرع')}</SelectItem>
                      <SelectItem value="SECRETARY" className="text-xs">{L('Secretary', 'سكرتارية')}</SelectItem>
                      <SelectItem value="MARKETING" className="text-xs">{L('Marketing', 'تسويق')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-gray-700">{L('Campus Assignment', 'الفرع')} <span className="text-rose-500">*</span></Label>
                  <Select value={editCampusId} onValueChange={setEditCampusId}>
                    <SelectTrigger className="text-xs h-9 bg-white border-gray-200 focus:ring-indigo-500">
                      <SelectValue placeholder={L('Select Campus', 'اختار الفرع')} />
                    </SelectTrigger>
                    <SelectContent>
                      {activeCampuses.map((c: any) => (
                        <SelectItem key={c.id} value={c.id} className="text-xs">
                          {campusLabel(c)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-gray-700">{L('Department / Title', 'القسم / الوظيفة')} <span className="text-gray-400">{L('(Optional)', '(اختياري)')}</span></Label>
                <Input
                  value={editDepartment}
                  onChange={(e) => setEditDepartment(e.target.value)}
                  placeholder={L('e.g. Academic Head, HR Manager', 'مثلاً: مسؤول التسجيل')}
                  className="text-xs h-9 bg-white focus-visible:ring-indigo-500 border-gray-200"
                />
              </div>

              <DialogFooter className="pt-4 border-t gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => setEditingAdmin(null)} className="text-xs h-9 active:scale-95 transition-transform">
                  {L('Cancel', 'إلغاء')}
                </Button>
                <Button
                  type="submit"
                  disabled={isSavingAdminEdit}
                  className="text-xs h-9 bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-2 px-5 shadow-sm border border-indigo-500 active:scale-95 transition-transform"
                >
                  {isSavingAdminEdit ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {L('Saving changes...', 'بيحفظ…')}
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      {L('Save Assignments', 'احفظ')}
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
