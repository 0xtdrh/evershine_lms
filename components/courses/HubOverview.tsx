'use client'

/** First tab: what is missing (each with a button to its tab), then one card for each part. */
import { L, useI18n } from '@/lib/i18n/client'
import { modesText } from '@/lib/delivery/modes'
import type { HubAccess, HubDetail, HubItem } from '@/lib/courses/hub-engine'
import type { HubTab } from '@/lib/courses/hub-rules'
import { Line, Panel } from './parts'
import { AR_NOUN, arCount, levelsText, LEVEL_NOUN, missingText, money, perText, tabText } from './text'

export function HubOverview({ item, detail, access, go, editDetails }: { item: HubItem; detail?: HubDetail; access: HubAccess; go: (t: HubTab) => void; editDetails: () => void }) {
  const ar = useI18n().locale === 'ar'
  const live = item.levels.filter((l) => l.isActive)
  const pr = item.priceRange
  const open = (t: HubTab) => <button type="button" className="min-h-11 px-2 text-sm font-bold text-indigo-700 hover:underline" onClick={() => go(t)}>{L('Open', 'افتح')}</button>
  const published = live.filter((l) => l.curriculum.published != null).length
  const recorded = detail?.recorded.filter((r) => r.isActive) ?? []
  const recordedPrices = recorded.map((r) => r.oneTimePrice ?? r.subscriptionPrice).filter((x): x is number => x != null)
  const special = detail?.places.filter((p) => Object.keys(p.prices).length).length ?? 0
  const same = live.length > 0 && live.every((l) => l.sessions === live[0].sessions && l.months === live[0].months)
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {item.missing.length > 0 && (
        <div className="md:col-span-2">
          <Panel tone="todo" title={L('Missing to be complete', 'ناقص علشان يكمل')} testId="hub-missing">
            <ul className="divide-y divide-amber-200/70">
              {item.missing.map((m) => { const t = missingText(m); return (
                <li key={m.key} className="flex items-center justify-between gap-3 py-1.5 text-sm text-slate-800">
                  <span>{t.text}</span>
                  <button type="button" className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-amber-300 bg-white px-4 font-semibold text-slate-800 hover:bg-amber-100" onClick={() => (m.key === 'noAges' ? editDetails() : go(m.tab))}>{t.action}</button>
                </li>
              ) })}
            </ul>
          </Panel>
        </div>
      )}
      {access.levels && (
        <Panel title={tabText('levels')} action={open('levels')}>
          <Line label={L('Levels', 'المستويات')}>{live.length}</Line>
          {same && <Line label={L('Each level', 'كل مستوى')}>{L(`${live[0].sessions} sessions in ${live[0].months} month(s)`, `${arCount(live[0].sessions, AR_NOUN.session)} في ${arCount(live[0].months, AR_NOUN.month)}`)}</Line>}
          <Line label={L('Normal price', 'السعر العادي')}>{!pr ? '—' : `${pr.min === pr.max ? money(pr.min) : L(`${pr.min.toLocaleString('en-US')} to ${money(pr.max)}`, `من ${pr.min.toLocaleString('en-US')} لحد ${money(pr.max)}`)}${pr.per === 'MIXED' ? '' : ` ${perText(pr.per)}`}`}</Line>
          <Line label={L('Places with a special price', 'أماكن ليها سعر خاص')}>{special}</Line>
        </Panel>
      )}
      {access.curriculum && (
        <Panel title={tabText('curriculum')} action={open('curriculum')}>
          <Line label={L('Published', 'منهجها منشور')}>{L(`${published} of ${live.length} levels`, `${published} من ${arCount(live.length, LEVEL_NOUN)}`)}</Line>
          <Line label={L('Lessons for students', 'دروس عند الطلاب')}>{live.reduce((n, l) => n + l.curriculum.lessons, 0)}</Line>
          <Line label={L('Still a draft', 'لسه مسودة')}>{levelsText(live.filter((l) => l.curriculum.draft || l.curriculum.review).length)}</Line>
        </Panel>
      )}
      {(access.levels || access.recorded || access.oneToOne) && (
        <Panel title={tabText('ways')} action={open('ways')}>
          <Line label={L('In a group', 'في جروب')}>{modesText(item.modes.filter((m) => m !== 'RECORDED'), ar ? 'ar' : 'en') || '—'}</Line>
          {access.recorded && <Line label={L('Recorded', 'مسجّل')}>{!recorded.length ? L('Not sold yet', 'لسه مش للبيع') : Math.max(0, ...recordedPrices) === 0 ? L('Free', 'مجاني') : L(`from ${money(Math.min(...recordedPrices.filter((p) => p > 0)))}`, `من ${money(Math.min(...recordedPrices.filter((p) => p > 0)))}`)}</Line>}
          {access.oneToOne && <Line label="One-to-One">{detail?.oneToOne.length ? L(`${new Set(detail.oneToOne.map((o) => o.levelId)).size} level(s) priced`, `${arCount(new Set(detail.oneToOne.map((o) => o.levelId)).size, LEVEL_NOUN)} ليها سعر`) : L('No price yet', 'لسه من غير سعر')}</Line>}
        </Panel>
      )}
      {access.display && (
        <Panel title={tabText('display')} action={open('display')}>
          <Line label={L('On the website', 'على الموقع')}>{item.listing?.show ? L('Shown', 'ظاهرة') : L('Not shown', 'مش ظاهرة')}</Line>
          <Line label={L('Short description', 'الوصف القصير')}>{item.listing?.hasSummary ? L('Written', 'مكتوب') : L('Not yet', 'لسه')}</Line>
          <Line label={L('Photo', 'الصورة')}>{item.listing?.hasImage ? L('Yes', 'موجودة') : L('Not yet', 'لسه')}</Line>
          <Line label={L('Video', 'الفيديو')}>{item.listing?.hasVideo ? L('Yes', 'موجود') : L('Not yet', 'لسه')}</Line>
        </Panel>
      )}
      {access.groups && (
        <Panel title={tabText('groups')} action={open('groups')}>
          <Line label={L('Running groups', 'جروبات شغالة')}>{item.groups}</Line>
          <Line label={L('Students now', 'الطلاب دلوقتي')}>{item.students}</Line>
        </Panel>
      )}
    </div>
  )
}
