'use client'

/** M1: Partners (schools, nurseries, centres, …) — the list + add a partner. Places, contracts and permissions live on each partner. */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AccessDenied } from '@/components/AccessDenied'
import type { PartnerKind } from '@/lib/partners/rules'
import { ContractBadge, kindLabel } from '@/components/partners/bits'
import { PartnersOverview } from '@/components/partners/PartnersOverview'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { PartnersHealthBoard } from '@/components/partners/PartnersHealthBoard'
import { Handshake, Loader2, MapPin, Plus, Search } from 'lucide-react'
import { PartnerWizard } from '@/components/partners/PartnerWizard'
import { PortalDemoRow, TravelTimes } from '@/components/partners/PortalExtras'
import { CompanyPartnerSettings } from '@/components/partners/PartnerSettingsCard'
import { AddonCatalogCard } from '@/components/partners/PartnerAddons'
import { Settings2 } from 'lucide-react'

interface Row {
  id: string; name: string; kind: PartnerKind; contactName: string | null; contactPhone: string | null; isActive: boolean
  places: number; activeGroups: number
  contract: { id: string; title: string; endDate: string | null; state: string; daysLeft: number | null } | null
}

export default function PartnersPage() {
  const { data: session } = useSession()
  const { data: perms } = useQuery({
    queryKey: ['my-permissions', session?.user?.role],
    queryFn: () => fetchApi<{ permissions: Record<string, string[]> }>('/api/me/permissions'),
    staleTime: 60_000,
    enabled: !!session?.user?.role,
  })
  const canRead = !!perms?.permissions?.partners?.includes('read')
  const canCreate = !!perms?.permissions?.partners?.includes('create')
  const { data: rows, isLoading, error } = useQuery({ queryKey: ['partners'], queryFn: () => fetchApi<Row[]>('/api/partners'), enabled: canRead })
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  // S2411 (owner 24/12): the partner settings of the company and of each kind (the settings centre opens it with ?settings=1)
  const [prefsOpen, setPrefsOpen] = useState(false)
  useEffect(() => { if (new URLSearchParams(window.location.search).get('settings') === '1') setPrefsOpen(true) }, [])
  if (perms && !canRead) return <AccessDenied />
  const list = (rows ?? []).filter((r) => !q || `${r.name} ${r.contactName ?? ''}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Handshake className="h-5 w-5 text-indigo-600" />{L('Partners', 'الشركاء')}</h1>
          <p className="text-sm text-slate-500">{L('Schools, nurseries, centres and other places we work with. Their places, contracts and permissions are on each partner.', 'المدارس والحضانات والسناتر وغيرها اللي بنشتغل معاها. أماكنهم وعقودهم وصلاحياتهم جوه كل شريك.')}</p>
        </div>
        {canCreate && <Button size="sm" onClick={() => setOpen(!open)}><Plus className="me-1 h-4 w-4" />{L('Add a partner (3 steps)', 'ضيف جهة (3 خطوات)')}</Button>}
      </div>

      <ScreenNumbers screen="partners" />

      <PartnersOverview canExportMoney={!!perms?.permissions?.partner_finance?.includes('export')} />

      <PartnersHealthBoard />

      {open && canCreate && <PartnerWizard onClose={() => setOpen(false)} />}

      <Link href="/dashboard/packages" className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm hover:border-indigo-400"><span><b className="block text-slate-900">{L('Packages & catalog', 'الباقات والكتالوج')}</b><span className="text-xs text-slate-500">{L('Pieces, prices, ready packages, discounts, what sells', 'القطع والأسعار والباقات الجاهزة والخصومات وإيه اللي بيتباع')}</span></span><span aria-hidden className="text-slate-400 rtl:rotate-180">→</span></Link>

      <section id="settings" className="rounded-xl border border-slate-200 bg-white">
        <button type="button" onClick={() => setPrefsOpen(!prefsOpen)} aria-expanded={prefsOpen} className="flex w-full items-center justify-between gap-2 p-3 text-start text-sm"><span><b className="flex items-center gap-1 text-slate-900"><Settings2 className="h-4 w-4 text-indigo-600" />{L('Partner settings', 'إعدادات الشركاء')}</b><span className="text-xs text-slate-500">{L('For every partner and for each kind (schools, nurseries…): the month’s report, the term report, one message with the statement', 'لكل الشركاء ولكل نوع (مدارس، حضانات…): تقرير الشهر، تقرير الترم، رسالة واحدة مع الكشف')}</span></span><span aria-hidden className="text-slate-400">{prefsOpen ? '−' : '+'}</span></button>
        {prefsOpen && <div className="border-t border-slate-200 p-3"><CompanyPartnerSettings canEdit={!!perms?.permissions?.partners?.includes('delete')} /><div className="mt-3"><AddonCatalogCard canEdit={!!perms?.permissions?.partners?.includes('update')} /></div></div>}
      </section>

      <PortalDemoRow />
      <TravelTimes canEdit={!!perms?.permissions?.platform_settings?.includes('update')} />

      <div className="relative max-w-sm">
        <Search className="absolute start-2 top-2.5 h-4 w-4 text-slate-400" />
        <Input className="h-9 ps-8" placeholder={L('Search partners', 'دوّر على شريك')} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      ) : error ? (
        <p className="text-sm text-rose-600">{(error as Error).message}</p>
      ) : list.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-slate-500">{L('No partners yet.', 'لسه مفيش شركاء.')}</CardContent></Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => (
            <Link key={p.id} href={`/dashboard/partners/${p.id}`} className="block">
              <Card className={`h-full transition hover:border-indigo-300 hover:shadow-sm ${p.isActive ? '' : 'opacity-60'}`}>
                <CardContent className="space-y-2 p-4 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">{p.name}</p>
                      <p className="text-xs text-slate-500">{kindLabel(p.kind)}{p.contactName ? ` · ${p.contactName}` : ''}</p>
                    </div>
                    {!p.isActive && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{L('Stopped', 'موقوف')}</span>}
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                    <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{L(`${p.places} place(s)`, arCount(p.places, AR_NOUN.place))}</span>
                    <span>{L(`${p.activeGroups} active group(s)`, p.activeGroups ? arCount(p.activeGroups, AR_NOUN.group) : 'مفيش جروبات شغالة')}</span>
                  </div>
                  {p.contract ? (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span className="truncate">{p.contract.title}</span>
                      <ContractBadge state={p.contract.state} daysLeft={p.contract.daysLeft} />
                    </div>
                  ) : <p className="text-xs text-slate-400">{L('No contract recorded', 'مفيش عقد متسجل')}</p>}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
