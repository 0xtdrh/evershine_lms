'use client'

/**
 * KITS STAGE 1 (owner 24/12, docs/design-kits-inventory.md): one page for the stock. Tabs open from links (?tab=):
 * overview · units · items · stock · counts · needs · moves · bag · settings. An instructor sees «my bag» + «with me».
 */
import Link from 'next/link'
import { Suspense, useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { useUrlTab } from '@/hooks/use-url-tab'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { KeyNumbers, cardMoney } from '@/components/ui/key-numbers'
import { ListEmpty } from '@/components/ui/list-empty'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SupplyTab } from '@/components/inventory/SupplyTab'
import { RentedTab } from '@/components/inventory/RentedTab'
import { DataExchangeButtons } from '@/components/data/DataExchangeButtons'
import { L, useI18n } from '@/lib/i18n/client'
import { CATEGORIES, FORMS, isNumbered } from '@/lib/inventory/rules'
import { catLabel, condLabel, condTone, formLabel, locLabel, moveLabel, selectCls, when, type Place, type UnitRow } from '@/components/inventory/shared'
import { AlertTriangle, Backpack, ClipboardCheck, Loader2, PackageOpen, Plus, Printer, QrCode, Settings2 } from 'lucide-react'

interface Head { numbers: Record<string, number>; places: Place[]; staff: { id: string; name: string }[]; selfCheckout: boolean; teacher: boolean; manage: boolean; approve: boolean }
interface Item { id: string; code: string; nameAr: string; nameEn: string; form: string; category: string; isActive: boolean; unitCost: number | null; salePrice: number | null; rentMonthly: number | null; deposit: number | null; minStock: number; maintenanceEveryDays: number | null; components: { partId: string; qty: number; nameAr: string }[]; units: number; unitsAtPlace: number; pieces: number }

export default function InventoryPageWrap() { return <Suspense><InventoryPage /></Suspense> }

function InventoryPage() {
  const { locale } = useI18n()
  const ar = locale === 'ar'
  const [urlTab, setTab] = useUrlTab()
  const head = useQuery({ queryKey: ['inventory', 'head'], queryFn: () => fetchApi<Head>('/api/inventory') })
  const h = head.data
  const teacherOnly = !!h && h.teacher && !h.manage
  const tab = urlTab ?? (teacherOnly ? 'bag' : 'overview')
  if (head.error) return <PageFrame><ListEmpty icon={PackageOpen} title={(head.error as Error).message} failed onRetry={() => head.refetch()} /></PageFrame>
  return (
    <PageFrame phoneBar>
      <PageHeader
        icon={PackageOpen}
        title={L('Kits & tools', 'الكيتات والأدوات')}
        help={L('Every kit, device and part: where it is now, who has it, what is missing, and its whole history. Scan the QR to take or return.', 'كل كيت وجهاز وقطعة: فين دلوقتي، مع مين، ناقص إيه، وتاريخه كله. امسح الـ QR علشان تستلم أو ترجّع.')}
        primary={{ label: L('Scan QR', 'امسح QR'), icon: QrCode, href: '/dashboard/inventory/scan' }}
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap">
          {!teacherOnly && <TabsTrigger value="overview">{L('Overview', 'نظرة عامة')}</TabsTrigger>}
          <TabsTrigger value="units">{teacherOnly ? L('With me', 'معايا') : L('Units', 'الوحدات')}</TabsTrigger>
          <TabsTrigger value="bag">{teacherOnly ? L('My bag', 'شنطتي') : L('Tomorrow bags', 'شنط بكرة')}</TabsTrigger>
          {!teacherOnly && <TabsTrigger value="items">{L('Items', 'الأصناف')}</TabsTrigger>}
          {!teacherOnly && <TabsTrigger value="stock">{L('Pieces', 'الرصيد بالعدد')}</TabsTrigger>}
          {h?.manage && <TabsTrigger value="supply">{L('Order again', 'اطلب تاني')}</TabsTrigger>}
          {h?.manage && <TabsTrigger value="rented">{L('Rented kits', 'الكيتات المؤجّرة')}</TabsTrigger>}
          {!teacherOnly && <TabsTrigger value="counts">{L('Counts', 'الجرد')}</TabsTrigger>}
          {!teacherOnly && <TabsTrigger value="needs">{L('Session needs', 'احتياج الحصص')}</TabsTrigger>}
          {!teacherOnly && <TabsTrigger value="moves">{L('History', 'الحركات')}</TabsTrigger>}
          {h?.approve && <TabsTrigger value="settings">{L('Settings', 'الإعدادات')}</TabsTrigger>}
        </TabsList>
        {!h ? <div className="py-10 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400" /></div> : (
          <>
            <TabsContent value="overview"><Overview h={h} ar={ar} go={setTab} /></TabsContent>
            <TabsContent value="units"><Units h={h} /></TabsContent>
            <TabsContent value="bag"><Bag h={h} /></TabsContent>
            <TabsContent value="items"><Items h={h} ar={ar} /></TabsContent>
            <TabsContent value="stock"><Stock h={h} /></TabsContent>
            <TabsContent value="supply"><Supply h={h} /></TabsContent>
            <TabsContent value="rented"><RentedTab /></TabsContent>
            <TabsContent value="counts"><Counts h={h} /></TabsContent>
            <TabsContent value="needs"><Needs /></TabsContent>
            <TabsContent value="moves"><Moves h={h} /></TabsContent>
            <TabsContent value="settings"><SettingsTab h={h} /></TabsContent>
          </>
        )}
      </Tabs>
    </PageFrame>
  )
}

// ---------- overview ----------
function Overview({ h, ar, go }: { h: Head; ar: boolean; go: (t: string) => void }) {
  const n = h.numbers
  const short = useQuery({ queryKey: ['inventory', 'shortages'], queryFn: () => fetchApi<{ groupId: string; groupName: string; campusName: string; date: string; itemAr: string; itemEn: string; need: number; available: number; short: number }[]>('/api/inventory/shortages') })
  const missing = useQuery({ queryKey: ['inventory', 'teacher-missing'], enabled: h.approve, queryFn: () => fetchApi<{ teacherId: string; name: string; returns: number; pieces: number }[]>('/api/inventory/teacher-missing') })
  const link = (q: string) => `/dashboard/inventory?tab=units&${q}`
  return (
    <div className="space-y-4">
      <KeyNumbers items={[
        { key: 'units', label: L('Units', 'الوحدات'), value: n.units, href: link('') },
        { key: 'teachers', label: L('With instructors', 'مع المدربين'), value: n.withTeachers, href: link('locType=TEACHER') },
        { key: 'missing', label: L('Missing parts / damaged', 'ناقصة / تالفة'), value: n.missingParts + n.damaged, tone: n.missingParts + n.damaged ? 'wait' : undefined, href: link('condition=MISSING') },
        { key: 'low', label: L('Low pieces', 'رصيد قليل'), value: n.lowStock, tone: n.lowStock ? 'bad' : undefined, onClick: () => go('supply') },
        { key: 'late', label: L('Not back on time', 'متأخرة في الرجوع'), value: n.overdue, tone: n.overdue ? 'bad' : undefined, href: link('overdue=1') },
        { key: 'maint', label: L('Maintenance due', 'صيانة جت'), value: n.maintenanceDue, tone: n.maintenanceDue ? 'wait' : undefined, href: link('maintenance=1') },
        { key: 'lost', label: L('Lost', 'ضايعة'), value: n.lost, href: link('locType=LOST') },
        { key: 'value', label: L('Stock value', 'قيمة المخزون'), value: cardMoney(n.value, ar) },
      ]} />
      <section className="rounded-lg border border-slate-200 p-3">
        <h3 className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4 text-amber-500" />{L('Groups with fewer kits than students (a warning only)', 'جروبات كيتاتها أقل من طلابها (تحذير بس)')}</h3>
        {short.isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : !short.data?.length ? <p className="text-sm text-emerald-700">{L('Every group starting soon has its kits.', 'كل الجروبات اللي جاية كيتاتها كفاية.')}</p> : (
          <ul className="divide-y text-sm">{short.data.map((r) => (
            <li key={`${r.groupId}${r.itemAr}`} className="flex flex-wrap justify-between gap-2 py-2"><span><b>{r.groupName}</b> · {r.campusName} · {r.date.split('-').reverse().join('/')}</span><span>{L(r.itemEn || r.itemAr, r.itemAr)}: {L(`need ${r.need}, have ${r.available}`, `محتاج ${r.need}، موجود ${r.available}`)} <b className="text-red-600">−{r.short}</b></span></li>
          ))}</ul>
        )}
      </section>
      {h.approve && (
        <section className="rounded-lg border border-slate-200 p-3">
          <h3 className="mb-1 font-semibold">{L('Parts that came back missing with instructors (30 days)', 'قطع رجعت ناقصة مع المدربين (30 يوم)')}</h3>
          <p className="mb-2 text-xs text-slate-500">{L('For you to look at — nothing is deducted from anyone by itself.', 'علشان تتابع — مفيش حاجة بتتخصم من حد لوحدها.')}</p>
          {!missing.data?.length ? <p className="text-sm text-slate-500">{L('Nothing missing.', 'مفيش ناقص.')}</p> : (
            <ul className="divide-y text-sm">{missing.data.map((m) => <li key={m.teacherId} className="flex justify-between py-1.5"><span>{m.name}</span><span>{L(`${m.pieces} part(s) in ${m.returns} return(s)`, `${m.pieces} قطعة في ${m.returns} مرة`)}</span></li>)}</ul>
          )}
        </section>
      )}
    </div>
  )
}

// ---------- units ----------
function Units({ h }: { h: Head }) {
  const qc = useQueryClient()
  const [f, setF] = useState<Record<string, string>>({})
  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    const init: Record<string, string> = {}
    for (const k of ['locType', 'condition', 'overdue', 'maintenance', 'campusId', 'itemId']) { const v = p.get(k); if (v) init[k] = v }
    setF(init)
  }, [])
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString()
  const units = useQuery({ queryKey: ['inventory', 'units', qs], queryFn: () => fetchApi<UnitRow[]>(`/api/inventory/units?${qs}`) })
  const items = useQuery({ queryKey: ['inventory', 'items'], enabled: !h.teacher, queryFn: () => fetchApi<Item[]>('/api/inventory/items') })
  const [adding, setAdding] = useState(false)
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }))
  const ids = (units.data ?? []).map((u) => u.id)
  return (
    <div className="space-y-3">
      {h.manage && (
        <div className="flex flex-wrap items-end gap-2">
          <Input className="w-48" placeholder={L('Code, serial or name', 'الكود أو السيريال أو الاسم')} value={f.q ?? ''} onChange={(e) => set('q', e.target.value)} />
          <select className={`${selectCls} w-40`} value={f.campusId ?? ''} onChange={(e) => set('campusId', e.target.value)}><option value="">{L('Every place', 'كل الأماكن')}</option>{h.places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <select className={`${selectCls} w-40`} value={f.locType ?? ''} onChange={(e) => set('locType', e.target.value)}><option value="">{L('Anywhere', 'أي مكان')}</option>{['PLACE', 'TEACHER', 'STUDENT', 'MAINTENANCE', 'LOST', 'GONE'].map((k) => <option key={k} value={k}>{locLabel(k)}</option>)}</select>
          <select className={`${selectCls} w-36`} value={f.condition ?? ''} onChange={(e) => set('condition', e.target.value)}><option value="">{L('Any condition', 'أي حالة')}</option>{['OK', 'MISSING', 'DAMAGED'].map((k) => <option key={k} value={k}>{condLabel(k)}</option>)}</select>
          <div className="ms-auto flex gap-2">
            <Button variant="outline" size="sm" asChild><a href={`/reports/inventory-labels?ids=${ids.slice(0, 200).join(',')}`} target="_blank" rel="noreferrer"><Printer className="me-1 h-4 w-4" />{L('Print QR labels', 'اطبع ملصقات QR')}</a></Button>
            <DataExchangeButtons dataset="inventoryUnits" filters={{ campusId: f.campusId }} />
            <Button size="sm" onClick={() => setAdding(true)}><Plus className="me-1 h-4 w-4" />{L('New units', 'وحدات جديدة')}</Button>
          </div>
        </div>
      )}
      {units.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : !units.data?.length ? (
        <ListEmpty icon={PackageOpen} title={h.manage ? L('No units here', 'مفيش وحدات هنا') : L('Nothing with you now', 'مفيش حاجة معاك دلوقتي')} hint={h.manage ? L('Add the items first, then «New units» for each kit or device.', 'ضيف الأصناف الأول، وبعدين «وحدات جديدة» لكل كيت أو جهاز.') : L('Scan a kit to take it.', 'امسح كيت علشان تستلمه.')} />
      ) : (
        <ul className="divide-y rounded-lg border border-slate-200">
          {units.data.map((u) => (
            <li key={u.id}>
              <Link href={`/dashboard/inventory/units/${u.id}`} className="flex flex-wrap items-center justify-between gap-2 p-3 hover:bg-slate-50">
                <span className="min-w-0"><b className="font-mono text-sm">{u.code}</b> · {L(u.itemEn || u.itemAr, u.itemAr)}{u.label && <span className="text-slate-500"> · {u.label}</span>}
                  <span className="block text-xs text-slate-500">{u.campusName}{u.shelf && ` · ${L('shelf', 'رف')} ${u.shelf}`}{u.serial && ` · SN ${u.serial}`}</span></span>
                <span className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="rounded bg-slate-100 px-2 py-0.5">{locLabel(u.locType)}{u.holderName && `: ${u.holderName}`}</span>
                  <span className={`rounded px-2 py-0.5 ${condTone(u.condition)}`}>{condLabel(u.condition)}{u.missingCount ? ` (${u.missingCount})` : ''}</span>
                  {u.overdue && <span className="rounded bg-red-100 px-2 py-0.5 text-red-700">{L('Late', 'متأخرة')}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {adding && <NewUnits h={h} items={(items.data ?? []).filter((i) => i.isActive && isNumbered(i.form))} onClose={() => { setAdding(false); qc.invalidateQueries({ queryKey: ['inventory'] }) }} />}
    </div>
  )
}

function NewUnits({ h, items, onClose }: { h: Head; items: Item[]; onClose: () => void }) {
  const [v, setV] = useState({ itemId: items[0]?.id ?? '', campusId: h.places[0]?.id ?? '', count: '1', serials: '', label: '', shelf: '' })
  const save = useMutation({
    mutationFn: () => fetchApi<{ id: string; code: string }[]>('/api/inventory/units', { method: 'POST', body: JSON.stringify({ itemId: v.itemId, campusId: v.campusId, count: Number(v.count) || 1, serials: v.serials.split(/[\n,]/).map((s) => s.trim()).filter(Boolean), label: v.label || undefined, shelf: v.shelf || undefined }) }),
    onSuccess: (r) => { notify.success(L(`${r.length} unit(s) made: ${r.map((x) => x.code).join(', ')}`, `اتعمل ${r.length} وحدة: ${r.map((x) => x.code).join('، ')}`)); window.open(`/reports/inventory-labels?ids=${r.map((x) => x.id).join(',')}`, '_blank'); onClose() },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{L('New units (each gets its QR)', 'وحدات جديدة (كل واحدة ليها QR)')}</DialogTitle></DialogHeader>
        {!items.length ? <p className="text-sm">{L('Add a numbered item (unit or set) first.', 'ضيف صنف بالوحدة (وحدة أو طقم) الأول.')}</p> : (
          <div className="space-y-2 text-sm">
            <label className="block">{L('Item', 'الصنف')}<select className={selectCls} value={v.itemId} onChange={(e) => setV({ ...v, itemId: e.target.value })}>{items.map((i) => <option key={i.id} value={i.id}>{L(i.nameEn || i.nameAr, i.nameAr)} ({formLabel(i.form)})</option>)}</select></label>
            <label className="block">{L('Place', 'المكان')}<select className={selectCls} value={v.campusId} onChange={(e) => setV({ ...v, campusId: e.target.value })}>{h.places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="block">{L('How many', 'كام وحدة')}<Input inputMode="numeric" value={v.count} onChange={(e) => setV({ ...v, count: e.target.value.replace(/\D/g, '') })} /></label>
            <label className="block">{L('Serials (one per line, optional)', 'السيريالات (كل واحد في سطر، اختياري)')}<textarea className="w-full rounded-md border border-slate-300 p-2" rows={2} value={v.serials} onChange={(e) => setV({ ...v, serials: e.target.value })} /></label>
            <Input placeholder={L('Short name, e.g. Bag (numbered 1, 2…)', 'اسم قصير، مثلًا شنطة (بيترقم 1، 2…)')} value={v.label} onChange={(e) => setV({ ...v, label: e.target.value })} />
            <Input placeholder={L('Shelf (optional)', 'الرف (اختياري)')} value={v.shelf} onChange={(e) => setV({ ...v, shelf: e.target.value })} />
            <Button className="w-full" disabled={save.isPending || !v.itemId || !v.campusId} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Make + print labels', 'اعمل + اطبع الملصقات')}</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

// ---------- items ----------
const EMPTY_ITEM = { nameAr: '', nameEn: '', code: '', form: 'SET', category: 'KIT', unitCost: '', salePrice: '', rentMonthly: '', deposit: '', minStock: '0', maintenanceEveryDays: '', isActive: true, components: [] as { partId: string; qty: number }[] }
function Items({ h, ar }: { h: Head; ar: boolean }) {
  const qc = useQueryClient()
  const items = useQuery({ queryKey: ['inventory', 'items', 'all'], queryFn: () => fetchApi<Item[]>('/api/inventory/items?all=1') })
  const [edit, setEdit] = useState<(typeof EMPTY_ITEM & { id?: string }) | null>(null)
  const money = (n: number | null) => (n == null ? L('closed', 'مقفول') : cardMoney(n, ar))
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-end gap-2">
        <DataExchangeButtons dataset="inventoryItems" />
        {h.manage && !!items.data?.some((i) => !isNumbered(i.form)) && <Button size="sm" variant="outline" asChild><a href="/reports/inventory-labels?items=all" target="_blank" rel="noreferrer"><Printer className="me-1 h-4 w-4" />{L('Shelf labels', 'ملصقات الرفوف')}</a></Button>}
        {h.manage && <Button size="sm" onClick={() => setEdit({ ...EMPTY_ITEM })}><Plus className="me-1 h-4 w-4" />{L('New item', 'صنف جديد')}</Button>}
      </div>
      {!items.data?.length ? <ListEmpty icon={PackageOpen} title={L('No items yet', 'لسه مفيش أصناف')} hint={L('Start from the biggest: the bag / kit as a «set» with its parts inside, devices as «numbered unit», screws and LEDs as «counted pieces», batteries as «consumables».', 'ابدأ من الأكبر: الشنطة / الكيت «طقم» وجواه القطع، الأجهزة «وحدة برقم»، المسامير والـ LED «كمية بالعدد»، البطاريات «مستهلكات».')} /> : (
        <ul className="divide-y rounded-lg border border-slate-200">
          {items.data.map((i) => (
            <li key={i.id} className={`flex flex-wrap items-center justify-between gap-2 p-3 ${i.isActive ? '' : 'opacity-50'}`}>
              <span><b>{L(i.nameEn || i.nameAr, i.nameAr)}</b> <span className="font-mono text-xs text-slate-500">{i.code}</span>
                <span className="block text-xs text-slate-500">{formLabel(i.form)} · {catLabel(i.category)}{i.components.length ? ` · ${L('parts', 'القطع')}: ${i.components.map((c) => `${c.nameAr}×${c.qty}`).join('، ')}` : ''}</span>
                <span className="block text-xs text-slate-500">{L('Sale', 'بيع')}: {money(i.salePrice)} · {L('Rent / month', 'إيجار / شهر')}: {money(i.rentMonthly)}</span></span>
              <span className="flex items-center gap-2 text-sm">{isNumbered(i.form) ? L(`${i.units} unit(s)`, `${i.units} وحدة`) : L(`${i.pieces} piece(s)`, `${i.pieces} قطعة`)}
                {h.manage && <Button size="sm" variant="outline" onClick={() => setEdit({ id: i.id, nameAr: i.nameAr, nameEn: i.nameEn, code: i.code, form: i.form, category: i.category, unitCost: String(i.unitCost ?? ''), salePrice: String(i.salePrice ?? ''), rentMonthly: String(i.rentMonthly ?? ''), deposit: String(i.deposit ?? ''), minStock: String(i.minStock), maintenanceEveryDays: String(i.maintenanceEveryDays ?? ''), isActive: i.isActive, components: i.components.map((c) => ({ partId: c.partId, qty: c.qty })) })}>{L('Edit', 'تعديل')}</Button>}</span>
            </li>
          ))}
        </ul>
      )}
      {edit && <ItemForm v={edit} all={items.data ?? []} onClose={() => { setEdit(null); qc.invalidateQueries({ queryKey: ['inventory'] }) }} />}
    </div>
  )
}

function ItemForm({ v: init, all, onClose }: { v: typeof EMPTY_ITEM & { id?: string }; all: Item[]; onClose: () => void }) {
  const [v, setV] = useState(init)
  const n = (s: string) => (s === '' ? null : Number(s))
  const save = useMutation({
    mutationFn: () => fetchApi(init.id ? `/api/inventory/items/${init.id}` : '/api/inventory/items', {
      method: init.id ? 'PATCH' : 'POST',
      body: JSON.stringify({ nameAr: v.nameAr, nameEn: v.nameEn, code: v.code || undefined, form: v.form, category: v.category, unitCost: n(v.unitCost), salePrice: n(v.salePrice), rentMonthly: n(v.rentMonthly), deposit: n(v.deposit), minStock: Number(v.minStock) || 0, maintenanceEveryDays: n(v.maintenanceEveryDays), isActive: v.isActive, components: v.form === 'SET' ? v.components.filter((c) => c.partId && c.qty > 0) : [] }),
    }),
    onSuccess: () => { notify.success(L('Item saved', 'الصنف اتحفظ')); onClose() },
    onError: (e: Error) => notify.error(e.message),
  })
  const num = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value.replace(/[^\d.]/g, '') })
  const parts = all.filter((i) => i.id !== init.id && i.form !== 'SET')
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{init.id ? L('Edit item', 'تعديل صنف') : L('New item', 'صنف جديد')}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <label className="col-span-2">{L('Name (Arabic)', 'الاسم (عربي)')}<Input value={v.nameAr} onChange={(e) => setV({ ...v, nameAr: e.target.value })} /></label>
          <label>{L('Name (English)', 'الاسم (إنجليزي)')}<Input value={v.nameEn} onChange={(e) => setV({ ...v, nameEn: e.target.value })} /></label>
          <label>{L('Code (empty = automatic)', 'الكود (فاضي = تلقائي)')}<Input value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} /></label>
          <label>{L('Form', 'الشكل')}<select className={selectCls} value={v.form} onChange={(e) => setV({ ...v, form: e.target.value })}>{FORMS.map((f) => <option key={f} value={f}>{formLabel(f)}</option>)}</select></label>
          <label>{L('Category', 'الفئة')}<select className={selectCls} value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c} value={c}>{catLabel(c)}</option>)}</select></label>
          <label>{L('Cost', 'التكلفة')}<Input inputMode="decimal" value={v.unitCost} onChange={num('unitCost')} /></label>
          <label>{L('Minimum (alert)', 'الحد الأدنى (تنبيه)')}<Input inputMode="numeric" value={v.minStock} onChange={num('minStock')} /></label>
          <label>{L('Sale price (empty = closed)', 'سعر البيع (فاضي = مقفول)')}<Input inputMode="decimal" value={v.salePrice} onChange={num('salePrice')} /></label>
          <label>{L('Rent / month (empty = closed)', 'الإيجار / شهر (فاضي = مقفول)')}<Input inputMode="decimal" value={v.rentMonthly} onChange={num('rentMonthly')} /></label>
          <label>{L('Deposit (optional)', 'التأمين (اختياري)')}<Input inputMode="decimal" value={v.deposit} onChange={num('deposit')} /></label>
          <label>{L('Maintenance every (days)', 'صيانة كل (يوم)')}<Input inputMode="numeric" value={v.maintenanceEveryDays} onChange={num('maintenanceEveryDays')} /></label>
          {v.form === 'SET' && (
            <div className="col-span-2 space-y-1 rounded border border-slate-200 p-2">
              <p className="font-semibold">{L('Parts inside (component list)', 'القطع اللي جواه (قايمة المكوّنات)')}</p>
              {v.components.map((c, i) => (
                <div key={i} className="flex gap-1">
                  <select className={selectCls} value={c.partId} onChange={(e) => setV({ ...v, components: v.components.map((x, j) => (j === i ? { ...x, partId: e.target.value } : x)) })}><option value="">—</option>{parts.map((p) => <option key={p.id} value={p.id}>{p.nameAr}</option>)}</select>
                  <Input className="w-20" inputMode="numeric" value={String(c.qty)} onChange={(e) => setV({ ...v, components: v.components.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value.replace(/\D/g, '')) || 0 } : x)) })} />
                  <Button variant="ghost" size="sm" onClick={() => setV({ ...v, components: v.components.filter((_, j) => j !== i) })}>×</Button>
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={() => setV({ ...v, components: [...v.components, { partId: '', qty: 1 }] })}>{L('Add a part', 'ضيف قطعة')}</Button>
              {!parts.length && <p className="text-xs text-slate-500">{L('Add the parts as items first (counted pieces).', 'ضيف القطع كأصناف الأول (كمية بالعدد).')}</p>}
            </div>
          )}
          <label className="col-span-2 flex items-center gap-2"><input type="checkbox" checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} />{L('In use', 'شغال')}</label>
          <Button className="col-span-2" disabled={save.isPending || !v.nameAr.trim()} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'حفظ')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ---------- stock (counted items) ----------
interface StockRow { id: string; itemId: string; itemAr: string; itemEn: string; form: string; campusId: string; campusName: string; qty: number; min: number; low: boolean; shelf: string | null }
function Stock({ h }: { h: Head }) {
  const qc = useQueryClient()
  const [campusId, setCampus] = useState('')
  const rows = useQuery({ queryKey: ['inventory', 'stock', campusId], queryFn: () => fetchApi<StockRow[]>(`/api/inventory/stock${campusId ? `?campusId=${campusId}` : ''}`) })
  const items = useQuery({ queryKey: ['inventory', 'items'], queryFn: () => fetchApi<Item[]>('/api/inventory/items') })
  const counted = (items.data ?? []).filter((i) => !isNumbered(i.form))
  const [m, setM] = useState({ itemId: '', campusId: h.places[0]?.id ?? '', kind: 'RECEIVE', qty: '', toCampusId: '', note: '' })
  const save = useMutation({
    mutationFn: () => fetchApi('/api/inventory/stock', { method: 'POST', body: JSON.stringify({ ...m, qty: Number(m.qty) || 0, toCampusId: m.toCampusId || undefined, note: m.note || undefined }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setM({ ...m, qty: '', note: '' }); qc.invalidateQueries({ queryKey: ['inventory'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const KINDS: [string, string, string][] = [['RECEIVE', 'Received', 'استلام'], ['CONSUME', 'Used', 'صرف'], ['DAMAGE', 'Damaged', 'تالف'], ['LOST', 'Lost', 'ضايع'], ['TRANSFER', 'Move to a place', 'نقل لمكان'], ['ADJUST', 'Set the count', 'تعديل العدد']]
  return (
    <div className="space-y-3">
      {h.manage && (
        <div className="grid gap-2 rounded-lg border border-slate-200 p-3 text-sm sm:grid-cols-6">
          <select className={`${selectCls} sm:col-span-2`} value={m.itemId} onChange={(e) => setM({ ...m, itemId: e.target.value })}><option value="">{L('Item…', 'الصنف…')}</option>{counted.map((i) => <option key={i.id} value={i.id}>{L(i.nameEn || i.nameAr, i.nameAr)}</option>)}</select>
          <select className={selectCls} value={m.campusId} onChange={(e) => setM({ ...m, campusId: e.target.value })}>{h.places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <select className={selectCls} value={m.kind} onChange={(e) => setM({ ...m, kind: e.target.value })}>{KINDS.map(([k, en, a]) => <option key={k} value={k}>{L(en, a)}</option>)}</select>
          {m.kind === 'TRANSFER' && <select className={selectCls} value={m.toCampusId} onChange={(e) => setM({ ...m, toCampusId: e.target.value })}><option value="">{L('To…', 'إلى…')}</option>{h.places.filter((p) => p.id !== m.campusId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
          <Input inputMode="numeric" placeholder={m.kind === 'ADJUST' ? L('New count', 'العدد الجديد') : L('How many', 'كام')} value={m.qty} onChange={(e) => setM({ ...m, qty: e.target.value.replace(/\D/g, '') })} />
          <Button disabled={save.isPending || !m.itemId || m.qty === ''} onClick={() => save.mutate()}>{L('Save', 'حفظ')}</Button>
        </div>
      )}
      <select className={`${selectCls} w-48`} value={campusId} onChange={(e) => setCampus(e.target.value)}><option value="">{L('Every place', 'كل الأماكن')}</option>{h.places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      {!rows.data?.length ? <ListEmpty icon={PackageOpen} title={L('No pieces recorded', 'مفيش رصيد متسجل')} hint={L('Receive counted items (LEDs, screws, batteries) here.', 'استلم الأصناف اللي بالعدد (LED، مسامير، بطاريات) من هنا.')} /> : (
        <ul className="divide-y rounded-lg border border-slate-200">{rows.data.map((r) => (
          <li key={r.id} className="flex items-center justify-between p-3 text-sm"><span><b>{L(r.itemEn || r.itemAr, r.itemAr)}</b><span className="block text-xs text-slate-500">{r.campusName} · {formLabel(r.form)}{r.min ? ` · ${L('min', 'الحد')} ${r.min}` : ''}</span></span>
            <span className={`text-lg font-bold tabular-nums ${r.low ? 'text-red-600' : ''}`}>{r.qty}</span></li>
        ))}</ul>
      )}
    </div>
  )
}

function Supply({ h }: { h: Head }) {
  const items = useQuery({ queryKey: ['inventory', 'items'], queryFn: () => fetchApi<Item[]>('/api/inventory/items') })
  return <SupplyTab places={h.places} items={items.data ?? []} />
}

// ---------- counts ----------
interface CountRow { id: string; campusId: string; campusName: string; ym: string; status: string; startedBy: string; decidedBy: string; createdAt: string; summary: { unitsMissing: number; unitsFound: number; piecesDiff: number; clean: boolean } }
function Counts({ h }: { h: Head }) {
  const qc = useQueryClient()
  const rows = useQuery({ queryKey: ['inventory', 'counts'], queryFn: () => fetchApi<CountRow[]>('/api/inventory/counts') })
  const [campusId, setCampus] = useState(h.places[0]?.id ?? '')
  const start = useMutation({
    mutationFn: () => fetchApi<{ id: string }>('/api/inventory/counts', { method: 'POST', body: JSON.stringify({ campusId }) }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['inventory'] }); window.location.href = `/dashboard/inventory/counts/${r.id}` },
    onError: (e: Error) => notify.error(e.message),
  })
  const ST: Record<string, [string, string]> = { OPEN: ['Counting', 'بيتعد'], SUBMITTED: ['Waiting approval', 'مستني موافقة'], APPROVED: ['Approved', 'اتوافق'], REJECTED: ['Refused', 'اترفض'] }
  return (
    <div className="space-y-3">
      {h.manage && (
        <div className="flex flex-wrap gap-2">
          <select className={`${selectCls} w-48`} value={campusId} onChange={(e) => setCampus(e.target.value)}>{h.places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <Button disabled={!campusId || start.isPending} onClick={() => start.mutate()}><ClipboardCheck className="me-1 h-4 w-4" />{L('Start the count', 'ابدأ الجرد')}</Button>
        </div>
      )}
      {!rows.data?.length ? <ListEmpty icon={ClipboardCheck} title={L('No counts yet', 'لسه مفيش جرد')} hint={L('Once a month: scan every unit and count the pieces from your phone.', 'مرة في الشهر: امسح كل وحدة وعدّ القطع من الموبايل.')} /> : (
        <ul className="divide-y rounded-lg border border-slate-200">{rows.data.map((c) => (
          <li key={c.id}><Link href={`/dashboard/inventory/counts/${c.id}`} className="flex flex-wrap justify-between gap-2 p-3 text-sm hover:bg-slate-50">
            <span><b>{c.campusName}</b> · {c.ym} · {c.startedBy}</span>
            <span className="flex gap-2"><span className="rounded bg-slate-100 px-2">{L(ST[c.status]?.[0] ?? c.status, ST[c.status]?.[1] ?? c.status)}</span>
              {c.summary.clean ? <span className="text-emerald-700">{L('no difference', 'مفيش فرق')}</span> : <span className="text-amber-700">{L(`${c.summary.unitsMissing} not found · ${c.summary.unitsFound} extra · ${c.summary.piecesDiff} pieces`, `${c.summary.unitsMissing} مش لاقيينها · ${c.summary.unitsFound} زيادة · ${c.summary.piecesDiff} قطعة فرق`)}</span>}</span>
          </Link></li>
        ))}</ul>
      )}
    </div>
  )
}

// ---------- needs ----------
interface NeedRow { id: string; levelId: string; sessionNo: number; itemId: string; itemAr: string; qty: number; perStudents: number; consume: boolean }
function Needs() {
  const qc = useQueryClient()
  const levels = useQuery({ queryKey: ['inventory', 'levels'], queryFn: () => fetchApi<{ id: string; name: string; numberOfSessions: number; subject?: { name: string } }[]>('/api/levels') })
  const items = useQuery({ queryKey: ['inventory', 'items'], queryFn: () => fetchApi<Item[]>('/api/inventory/items') })
  const [levelId, setLevel] = useState('')
  const rows = useQuery({ queryKey: ['inventory', 'needs', levelId], enabled: !!levelId, queryFn: () => fetchApi<NeedRow[]>(`/api/inventory/needs?levelId=${levelId}`) })
  const [v, setV] = useState({ itemId: '', sessionNo: '0', qty: '1', perStudents: '1', consume: false })
  const save = useMutation({
    mutationFn: () => fetchApi('/api/inventory/needs', { method: 'PUT', body: JSON.stringify({ levelId, itemId: v.itemId, sessionNo: Number(v.sessionNo) || 0, qty: Number(v.qty) || 0, perStudents: Number(v.perStudents) || 0, consume: v.consume }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['inventory', 'needs'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const del = useMutation({ mutationFn: (id: string) => fetchApi(`/api/inventory/needs?id=${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory', 'needs'] }) })
  const levelList = useMemo(() => (Array.isArray(levels.data) ? levels.data : []), [levels.data])
  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-600">{L('What a session needs: for the whole level, or one session by its number (the session row wins). Per student, per two students, or for the whole group. Consumables marked «used up» come off the place\'s stock when attendance is saved.', 'الحصة محتاجة إيه: للمستوى كله أو لحصة برقمها (سطر الحصة يكسب). لكل طالب، لكل اتنين، أو للجروب كله. المستهلكات المعلّمة «بتخلص» بتتخصم من رصيد المكان لما الحضور يتحفظ.')}</p>
      <select className={`${selectCls} max-w-md`} value={levelId} onChange={(e) => setLevel(e.target.value)}><option value="">{L('Choose a level…', 'اختار مستوى…')}</option>{levelList.map((l) => <option key={l.id} value={l.id}>{l.subject?.name ? `${l.subject.name} — ` : ''}{l.name}</option>)}</select>
      {levelId && (
        <>
          <div className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-6">
            <select className={`${selectCls} sm:col-span-2`} value={v.itemId} onChange={(e) => setV({ ...v, itemId: e.target.value })}><option value="">{L('Item…', 'الصنف…')}</option>{(items.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.nameAr}</option>)}</select>
            <label>{L('Session (0 = all)', 'الحصة (0 = كلها)')}<Input inputMode="numeric" value={v.sessionNo} onChange={(e) => setV({ ...v, sessionNo: e.target.value.replace(/\D/g, '') })} /></label>
            <label>{L('How many', 'العدد')}<Input inputMode="numeric" value={v.qty} onChange={(e) => setV({ ...v, qty: e.target.value.replace(/\D/g, '') })} /></label>
            <label>{L('For every N students (0 = group)', 'لكل كام طالب (0 = الجروب)')}<Input inputMode="numeric" value={v.perStudents} onChange={(e) => setV({ ...v, perStudents: e.target.value.replace(/\D/g, '') })} /></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={v.consume} onChange={(e) => setV({ ...v, consume: e.target.checked })} />{L('Used up', 'بتخلص')}</label>
            <Button className="sm:col-span-6" disabled={!v.itemId || save.isPending} onClick={() => save.mutate()}>{L('Save', 'حفظ')}</Button>
          </div>
          {!rows.data?.length ? <ListEmpty compact title={L('Nothing needed yet for this level', 'لسه مفيش احتياج للمستوى ده')} /> : (
            <ul className="divide-y rounded-lg border border-slate-200">{rows.data.map((r) => (
              <li key={r.id} className="flex items-center justify-between p-2"><span>{r.sessionNo ? L(`Session ${r.sessionNo}`, `حصة ${r.sessionNo}`) : L('Every session', 'كل الحصص')} · <b>{r.itemAr}</b> × {r.qty} {r.perStudents ? L(`per ${r.perStudents} student(s)`, `لكل ${r.perStudents} طالب`) : L('for the group', 'للجروب')}{r.consume ? ` · ${L('used up', 'بتخلص')}` : ''}</span>
                <Button variant="ghost" size="sm" onClick={() => del.mutate(r.id)}>×</Button></li>
            ))}</ul>
          )}
        </>
      )}
    </div>
  )
}

// ---------- history ----------
interface MoveRow { id: string; at: string; kind: string; qty: number; itemAr: string; itemEn: string; unitId: string | null; unitCode: string | null; campusName: string; from: string; to: string; missing: number; by: string; note: string | null }
function Moves({ h }: { h: Head }) {
  const [campusId, setCampus] = useState('')
  const rows = useQuery({ queryKey: ['inventory', 'moves', campusId], queryFn: () => fetchApi<MoveRow[]>(`/api/inventory/moves${campusId ? `?campusId=${campusId}` : ''}`) })
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <select className={`${selectCls} w-48`} value={campusId} onChange={(e) => setCampus(e.target.value)}><option value="">{L('Every place', 'كل الأماكن')}</option>{h.places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <div className="ms-auto"><DataExchangeButtons dataset="inventoryMoves" filters={{ campusId }} /></div>
      </div>
      {!rows.data?.length ? <ListEmpty compact title={L('Nothing happened yet', 'لسه مفيش حركات')} /> : (
        <ul className="divide-y rounded-lg border border-slate-200 text-sm">{rows.data.map((m) => (
          <li key={m.id} className="flex flex-wrap justify-between gap-2 p-2">
            <span><b>{moveLabel(m.kind)}</b> · {m.unitCode ? <Link className="font-mono text-blue-700" href={`/dashboard/inventory/units/${m.unitId}`}>{m.unitCode}</Link> : `${m.qty} ×`} {L(m.itemEn || m.itemAr, m.itemAr)}
              <span className="block text-xs text-slate-500">{[m.from && `${L('from', 'من')} ${m.from}`, m.to && `${L('to', 'إلى')} ${m.to}`, m.missing ? L(`${m.missing} missing`, `ناقص ${m.missing}`) : '', m.note].filter(Boolean).join(' · ')}</span></span>
            <span className="text-xs text-slate-500">{when(m.at)} · {m.by}</span>
          </li>
        ))}</ul>
      )}
    </div>
  )
}

// ---------- tomorrow's bag ----------
interface Bag { date: string; toTake: number; sessions: { groupId: string; groupName: string; campusName: string; time: string; students: number; mode: 'KEEP' | 'CARRY'; materials: { item: string; count: number; short: number }[]; lines: { itemId: string; itemAr: string; itemEn: string; need: number; short: number; units: { id: string; code: string; label: string | null; withMe: boolean; condition: string; campusName: string }[] }[]; pieces: { itemAr: string; qty: number }[] }[] }
function Bag({ h }: { h: Head }) {
  const [who, setWho] = useState('')
  const [date, setDate] = useState('')
  const bag = useQuery({ queryKey: ['inventory', 'bag', who, date], queryFn: () => fetchApi<Bag>(`/api/inventory/bag?${new URLSearchParams({ ...(who && { teacherUserId: who }), ...(date && { date }) })}`) })
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {h.manage && <select className={`${selectCls} w-56`} value={who} onChange={(e) => setWho(e.target.value)}><option value="">{L('Me', 'أنا')}</option>{h.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
        <input type="date" className={`${selectCls} w-44`} value={date || bag.data?.date || ''} onChange={(e) => setDate(e.target.value)} />
        <Button asChild size="sm" variant="outline"><Link href="/dashboard/inventory/scan"><QrCode className="me-1 h-4 w-4" />{L('Scan to take', 'امسح واستلم')}</Link></Button>
      </div>
      {bag.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : !bag.data?.sessions.length ? <ListEmpty icon={Backpack} title={L('No sessions that day', 'مفيش حصص اليوم ده')} /> : (
        <div className="space-y-3">
          <p className="text-sm font-semibold">{L(`${bag.data.toTake} unit(s) to take`, `${bag.data.toTake} وحدة تاخدها`)}</p>
          {bag.data.sessions.map((s) => (
            <section key={s.groupId} className="rounded-lg border border-slate-200 p-3 text-sm">
              <h3 className="font-semibold">{s.time} · {s.groupName} · {s.campusName} <span className="text-xs font-normal text-slate-500">({L(`${s.students} student(s)`, `${s.students} طالب`)} · {s.mode === 'CARRY' ? L('you carry the kits', 'انت بتشيل الكيتات') : L('kits stay at the place', 'الكيتات عند المكان')})</span></h3>
              {!s.lines.length && !s.pieces.length && !s.materials.length ? <p className="text-slate-500">{L('This session needs nothing from the stock.', 'الحصة دي مش محتاجة حاجة من المخزون.')}</p> : null}
              {s.lines.map((l) => (
                <div key={l.itemId} className="mt-1">
                  <p>{L(l.itemEn || l.itemAr, l.itemAr)} × {l.need}{l.short ? <b className="ms-2 text-red-600">{L(`short ${l.short}`, `ناقص ${l.short}`)}</b> : null}</p>
                  {s.mode === 'CARRY' && <ul className="ms-3 list-disc text-xs text-slate-600">{l.units.map((u) => <li key={u.id}><Link className="font-mono text-blue-700" href={`/dashboard/inventory/units/${u.id}`}>{u.code}</Link>{u.label && ` · ${u.label}`} · {u.withMe ? L('already with you', 'معاك خلاص') : u.campusName}{u.condition !== 'OK' && ` · ${condLabel(u.condition)}`}</li>)}</ul>}
                </div>
              ))}
              {s.materials.length ? (
                <div className="mt-1" data-testid="bag-plan"><p className="text-xs text-slate-500">🧭 {L('From the lesson plan', 'من خطة الحصة')}</p>
                  <ul className="flex flex-wrap gap-1.5">{s.materials.map((m, i) => <li key={i} className={`rounded-full px-2.5 py-1 text-xs ${m.short ? 'bg-rose-50 font-semibold text-rose-700' : 'bg-slate-100 text-slate-700'}`}>{m.item} × {m.count}{m.short ? ` · ${L(`short ${m.short}`, `ناقص ${m.short}`)}` : ''}</li>)}</ul></div>
              ) : null}
              {s.pieces.length ? <p className="mt-1 text-xs text-slate-600">{L('Pieces', 'قطع')}: {s.pieces.map((p) => `${p.itemAr} × ${p.qty}`).join('، ')}</p> : null}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

// ---------- settings ----------
interface Settings { placeModes: Record<string, 'KEEP' | 'CARRY'>; teacherReturnHours: number; teacherSelfCheckout: boolean; consumeOnAttendance: boolean; shortageWarning: boolean; shortageDaysBefore: number; countDay: number; countAutoApproveNoDiff: boolean; teacherMissingToManager: boolean; scanOnly: boolean; rentDays: number; scanToLeave: boolean }
function SettingsTab({ h }: { h: Head }) {
  const qc = useQueryClient()
  const s = useQuery({ queryKey: ['inventory', 'settings'], queryFn: () => fetchApi<Settings>('/api/inventory/settings') })
  const [v, setV] = useState<Settings | null>(null)
  useEffect(() => { if (s.data) setV(s.data) }, [s.data])
  const save = useMutation({
    mutationFn: () => fetchApi('/api/inventory/settings', { method: 'PUT', body: JSON.stringify(v) }),
    onSuccess: () => { notify.success(L('Settings saved', 'الإعدادات اتحفظت')); qc.invalidateQueries({ queryKey: ['inventory'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!v) return <Loader2 className="h-5 w-5 animate-spin" />
  const box = (k: keyof Settings, en: string, a: string) => <label className="flex items-center gap-2"><input type="checkbox" checked={!!v[k]} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />{L(en, a)}</label>
  const num = (k: keyof Settings, en: string, a: string) => <label className="flex items-center justify-between gap-2">{L(en, a)}<Input className="w-24" inputMode="numeric" value={String(v[k])} onChange={(e) => setV({ ...v, [k]: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></label>
  return (
    <div className="max-w-xl space-y-4 text-sm">
      <section className="space-y-2 rounded-lg border border-slate-200 p-3">
        <h3 className="flex items-center gap-2 font-semibold"><Settings2 className="h-4 w-4" />{L('Where the kits of each place live', 'كيتات كل مكان فين')}</h3>
        {h.places.map((p) => (
          <label key={p.id} className="flex items-center justify-between gap-2">{p.name}
            <select className={`${selectCls} w-56`} value={v.placeModes[p.id] ?? p.mode} onChange={(e) => setV({ ...v, placeModes: { ...v.placeModes, [p.id]: e.target.value as 'KEEP' | 'CARRY' } })}>
              <option value="KEEP">{L('They stay at the place', 'بتفضل عند المكان')}</option><option value="CARRY">{L('The instructor carries them', 'المدرب بيشيلها')}</option>
            </select></label>
        ))}
      </section>
      <section className="space-y-2 rounded-lg border border-slate-200 p-3">
        {num('teacherReturnHours', 'Return a unit within (hours)', 'الوحدة ترجع خلال (ساعة)')}
        {box('teacherSelfCheckout', 'Instructors take units themselves by scanning', 'المدرب يستلم بنفسه بالمسح')}
        {box('consumeOnAttendance', 'Use up consumables when attendance is saved', 'خصم المستهلكات لما الحضور يتحفظ')}
        {box('shortageWarning', 'Warn when a group has fewer kits than students', 'نبّه لما كيتات الجروب أقل من طلابه')}
        {num('shortageDaysBefore', 'Warn this many days before', 'نبّه قبلها بكام يوم')}
        {num('countDay', 'Monthly count from day', 'الجرد الشهري من يوم')}
        {box('countAutoApproveNoDiff', 'A count with no difference is approved by itself', 'الجرد اللي مفيهوش فرق يتوافق لوحده')}
        {box('teacherMissingToManager', 'Show instructors\' missing parts to the manager (never deducted)', 'اعرض ناقص المدربين للمدير (مابيتخصمش)')}
        {box('scanToLeave', 'A kit leaves only by a scan (without one, a reason is written)', 'الكيت مايخرجش غير بالمسح (من غيره لازم سبب مكتوب)')}
        {box('scanOnly', 'Never without a scan, even with a reason (label gone: print it again)', 'ممنوع يخرج من غير مسح خالص، حتى بسبب (الملصق ضاع؟ اطبعه تاني)')}
        {num('rentDays', 'Days in a rent month', 'أيام شهر الإيجار')}
      </section>
      <Button disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'حفظ')}</Button>
    </div>
  )
}
