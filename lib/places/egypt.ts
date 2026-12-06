/**
 * Registration د1 (owner 6/12): governorates of Egypt with their main cities — the family picks the governorate, then the
 * city, and sees the branches there (else online). Stored as KEYS (Guardian.governorate / city, Campus.governorate / city)
 * so a branch and a family match exactly; old free-text cities still show as they are. Red Sea first (our home).
 * Pure: no database. Tests: tests/places-egypt.test.ts.
 */

export type City = { key: string; en: string; ar: string }
export type Governorate = { key: string; en: string; ar: string; cities: City[] }

const c = (key: string, en: string, ar: string): City => ({ key, en, ar })

export const GOVERNORATES: Governorate[] = [
  { key: 'red-sea', en: 'Red Sea', ar: 'البحر الأحمر', cities: [c('hurghada', 'Hurghada', 'الغردقة'), c('el-gouna', 'El Gouna', 'الجونة'), c('safaga', 'Safaga', 'سفاجا'), c('el-quseir', 'El Quseir', 'القصير'), c('marsa-alam', 'Marsa Alam', 'مرسى علم'), c('ras-gharib', 'Ras Gharib', 'رأس غارب'), c('shalateen', 'Shalateen', 'الشلاتين')] },
  { key: 'cairo', en: 'Cairo', ar: 'القاهرة', cities: [c('cairo', 'Cairo', 'القاهرة'), c('new-cairo', 'New Cairo', 'القاهرة الجديدة'), c('nasr-city', 'Nasr City', 'مدينة نصر'), c('heliopolis', 'Heliopolis', 'مصر الجديدة'), c('maadi', 'Maadi', 'المعادي'), c('shorouk', 'El Shorouk', 'الشروق'), c('helwan', 'Helwan', 'حلوان')] },
  { key: 'giza', en: 'Giza', ar: 'الجيزة', cities: [c('giza', 'Giza', 'الجيزة'), c('6-october', '6th of October', '6 أكتوبر'), c('sheikh-zayed', 'Sheikh Zayed', 'الشيخ زايد'), c('haram', 'Haram', 'الهرم'), c('dokki', 'Dokki', 'الدقي')] },
  { key: 'alexandria', en: 'Alexandria', ar: 'الإسكندرية', cities: [c('alexandria', 'Alexandria', 'الإسكندرية'), c('borg-el-arab', 'Borg El Arab', 'برج العرب')] },
  { key: 'qalyubia', en: 'Qalyubia', ar: 'القليوبية', cities: [c('banha', 'Banha', 'بنها'), c('shubra-el-kheima', 'Shubra El Kheima', 'شبرا الخيمة'), c('obour', 'El Obour', 'العبور'), c('qalyub', 'Qalyub', 'قليوب')] },
  { key: 'sharqia', en: 'Sharqia', ar: 'الشرقية', cities: [c('zagazig', 'Zagazig', 'الزقازيق'), c('10-ramadan', '10th of Ramadan', 'العاشر من رمضان'), c('belbeis', 'Belbeis', 'بلبيس')] },
  { key: 'dakahlia', en: 'Dakahlia', ar: 'الدقهلية', cities: [c('mansoura', 'Mansoura', 'المنصورة'), c('talkha', 'Talkha', 'طلخا'), c('mit-ghamr', 'Mit Ghamr', 'ميت غمر')] },
  { key: 'gharbia', en: 'Gharbia', ar: 'الغربية', cities: [c('tanta', 'Tanta', 'طنطا'), c('el-mahalla', 'El Mahalla', 'المحلة الكبرى'), c('kafr-el-zayat', 'Kafr El Zayat', 'كفر الزيات')] },
  { key: 'monufia', en: 'Monufia', ar: 'المنوفية', cities: [c('shibin-el-kom', 'Shibin El Kom', 'شبين الكوم'), c('menouf', 'Menouf', 'منوف'), c('sadat-city', 'Sadat City', 'مدينة السادات')] },
  { key: 'beheira', en: 'Beheira', ar: 'البحيرة', cities: [c('damanhour', 'Damanhour', 'دمنهور'), c('kafr-el-dawwar', 'Kafr El Dawwar', 'كفر الدوار')] },
  { key: 'kafr-el-sheikh', en: 'Kafr El Sheikh', ar: 'كفر الشيخ', cities: [c('kafr-el-sheikh', 'Kafr El Sheikh', 'كفر الشيخ'), c('desouk', 'Desouk', 'دسوق')] },
  { key: 'damietta', en: 'Damietta', ar: 'دمياط', cities: [c('damietta', 'Damietta', 'دمياط'), c('new-damietta', 'New Damietta', 'دمياط الجديدة'), c('ras-el-bar', 'Ras El Bar', 'رأس البر')] },
  { key: 'port-said', en: 'Port Said', ar: 'بورسعيد', cities: [c('port-said', 'Port Said', 'بورسعيد'), c('port-fouad', 'Port Fouad', 'بورفؤاد')] },
  { key: 'ismailia', en: 'Ismailia', ar: 'الإسماعيلية', cities: [c('ismailia', 'Ismailia', 'الإسماعيلية'), c('fayed', 'Fayed', 'فايد')] },
  { key: 'suez', en: 'Suez', ar: 'السويس', cities: [c('suez', 'Suez', 'السويس'), c('ain-sokhna', 'Ain Sokhna', 'العين السخنة')] },
  { key: 'north-sinai', en: 'North Sinai', ar: 'شمال سيناء', cities: [c('arish', 'El Arish', 'العريش')] },
  { key: 'south-sinai', en: 'South Sinai', ar: 'جنوب سيناء', cities: [c('sharm-el-sheikh', 'Sharm El Sheikh', 'شرم الشيخ'), c('dahab', 'Dahab', 'دهب'), c('el-tor', 'El Tor', 'الطور')] },
  { key: 'faiyum', en: 'Faiyum', ar: 'الفيوم', cities: [c('faiyum', 'Faiyum', 'الفيوم')] },
  { key: 'beni-suef', en: 'Beni Suef', ar: 'بني سويف', cities: [c('beni-suef', 'Beni Suef', 'بني سويف')] },
  { key: 'minya', en: 'Minya', ar: 'المنيا', cities: [c('minya', 'Minya', 'المنيا'), c('mallawi', 'Mallawi', 'ملوي')] },
  { key: 'asyut', en: 'Asyut', ar: 'أسيوط', cities: [c('asyut', 'Asyut', 'أسيوط')] },
  { key: 'sohag', en: 'Sohag', ar: 'سوهاج', cities: [c('sohag', 'Sohag', 'سوهاج'), c('girga', 'Girga', 'جرجا')] },
  { key: 'qena', en: 'Qena', ar: 'قنا', cities: [c('qena', 'Qena', 'قنا'), c('nag-hammadi', 'Nag Hammadi', 'نجع حمادي')] },
  { key: 'luxor', en: 'Luxor', ar: 'الأقصر', cities: [c('luxor', 'Luxor', 'الأقصر'), c('esna', 'Esna', 'إسنا')] },
  { key: 'aswan', en: 'Aswan', ar: 'أسوان', cities: [c('aswan', 'Aswan', 'أسوان'), c('kom-ombo', 'Kom Ombo', 'كوم أمبو'), c('edfu', 'Edfu', 'إدفو')] },
  { key: 'matrouh', en: 'Matrouh', ar: 'مطروح', cities: [c('marsa-matrouh', 'Marsa Matrouh', 'مرسى مطروح'), c('el-alamein', 'El Alamein', 'العلمين'), c('siwa', 'Siwa', 'سيوة')] },
  { key: 'new-valley', en: 'New Valley', ar: 'الوادي الجديد', cities: [c('kharga', 'El Kharga', 'الخارجة'), c('dakhla', 'Dakhla', 'الداخلة')] },
]

/** Every city key is unique across the list (so a city key alone names one place). */
export const governorate = (key: string | null | undefined) => GOVERNORATES.find((g) => g.key === key) ?? null

/** The city (and its governorate) of a key; null for an old free-text city. */
export function cityOf(key: string | null | undefined): (City & { governorate: Governorate }) | null {
  if (!key) return null
  for (const g of GOVERNORATES) {
    const x = g.cities.find((y) => y.key === key)
    if (x) return { ...x, governorate: g }
  }
  return null
}

/** A label for a stored city: the list's name, else the old free text as it was written. */
export function cityLabel(city: string | null | undefined, ar: boolean): string {
  if (!city) return ''
  const x = cityOf(city)
  return x ? (ar ? x.ar : x.en) : city
}

/** A city typed by hand (old accounts, «الغردقة», «Hurghada») → its key when it matches a name in the list. */
export function cityKeyFromText(text: string | null | undefined): string | null {
  const t = (text ?? '').trim().toLowerCase().replace(/^ال/, '')
  if (!t) return null
  for (const g of GOVERNORATES) for (const x of g.cities) {
    if (x.key === t || x.en.toLowerCase() === t || x.ar.replace(/^ال/, '') === t) return x.key
  }
  return null
}

/** Is this governorate + city pair valid? (the city must sit inside the governorate) */
export function validPlace(gov: string | null | undefined, city: string | null | undefined): boolean {
  const g = governorate(gov)
  return !!g && g.cities.some((x) => x.key === city)
}

type Branch = { id: string; governorate: string | null; city: string | null }

/**
 * Owner 6/12: the branches for a family — the same city first; none in the city = none at all (the family sees online /
 * recorded + «tell me when you open here»). Branches with no city set yet are never matched (staff fill it on the branch page).
 */
export function branchesFor<T extends Branch>(branches: T[], city: string | null | undefined): { inCity: T[]; covered: boolean } {
  const key = city ? (cityOf(city) ? city : cityKeyFromText(city)) : null
  if (!key) return { inCity: [], covered: false }
  const inCity = branches.filter((b) => b.city === key)
  return { inCity, covered: inCity.length > 0 }
}
