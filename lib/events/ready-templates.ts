/**
 * The ready templates (S1223) — a DRAFT written by Claude on 18/12 for the owner to review: pieces, ages, prices, safety,
 * plan B, tools and preparation. Seeded once (AppSetting `events.templatesSeeded`) as DRAFT: a manager approves each one
 * after reading it. Prices are a starting point in EGP (Hurghada), not a decision.
 */
import type { TemplateInput } from './template-rules'

type P = TemplateInput['pieces'][number]
let n = 0
const piece = (kind: P['kind'], en: string, ar: string, minutes: number, band: P['band'] = 'ALL', who: P['who'] = 'INSTRUCTOR'): P => ({ id: `p${++n}`, kind, title: { en, ar }, minutes, band, who, note: null })
const t2 = (en: string, ar: string) => ({ en, ar })

// pieces used by many templates (S1251: one piece, many templates)
const WELCOME = () => piece('WELCOME', 'Welcome, name tags, ticket check', 'استقبال وبادجات الأسماء والتذاكر', 15, 'ALL', 'ASSISTANT')
const ICE = () => piece('ICEBREAK', 'Ice-breaker: robot says…', 'كسر جمود: الروبوت بيقول…', 10)
const BREAK = (m = 15) => piece('BREAK', 'Break and snack', 'استراحة وسناك', m, 'ALL', 'ASSISTANT')
const SHOW = (m = 15) => piece('SHOW', 'Show time: the children show what they made', 'العرض: الأطفال بيعرضوا اللي عملوه', m)
const AWARD = () => piece('AWARD', 'Certificates and stamps', 'الشهادات والأختام', 10, 'ALL', 'MANAGER')
const PHOTO = () => piece('PHOTO', 'Group photo', 'صورة جماعية', 5, 'ALL', 'ASSISTANT')

const SAFE_KIDS = [t2('First-aid bag is in the room', 'شنطة الإسعافات في القاعة'), t2('One adult for every 8 children', 'كبير واحد لكل 8 أطفال'), t2('Pickup codes ready at the door', 'أكواد الاستلام جاهزة على الباب')]
const SAFE_POWER = t2('Cables taped down, no loose sockets', 'الكابلات متثبتة ومفيش فيش سايبة')
const SAFE_SOLDER = t2('Soldering only with the instructor, glasses on', 'اللحام مع المدرّب بس وبالنضارة')
const SAFE_OUT = t2('Signed parent permission for every child', 'تصريح ولي الأمر متوقّع لكل طفل')

const B_NET = { case: 'INTERNET' as const, action: t2('Offline version of the activity on the laptops', 'نسخة أوفلاين من النشاط على اللابتوبات') }
const B_FEW = { case: 'FEW' as const, action: t2('Merge the age copies into one group, keep the same pieces', 'ادمج نسخ السن في مجموعة واحدة بنفس الفقرات') }
const B_TRAINER = { case: 'TRAINER_ABSENT' as const, action: t2('The second instructor takes the plan; the assistant runs the stations', 'المدرّب التاني ياخد الخطة والمساعد يمسك المحطات') }
const B_POWER = { case: 'POWER' as const, action: t2('Battery robots and paper challenges until the power is back', 'روبوتات بالبطارية وتحديات ورق لحد ما الكهربا ترجع') }
const B_RAIN = { case: 'RAIN' as const, action: t2('Move inside the branch hall; shorter outdoor piece', 'ننقل جوه قاعة الفرع ونقصّر الفقرة اللي برّه') }

const PREP = (extra: TemplateInput['prep'] = []): TemplateInput['prep'] => [
  { title: t2('Announce it (post + WhatsApp)', 'الإعلان (بوست + واتساب)'), daysBefore: 10, role: 'MARKETING' },
  { title: t2('Call the families who did not confirm', 'كلّم العيلات اللي ماأكدتش'), daysBefore: 3, role: 'SECRETARY' },
  { title: t2('Pack the tool bag and test the robots', 'جهّز شنطة الأدوات وجرّب الروبوتات'), daysBefore: 1, role: 'INSTRUCTOR' },
  ...extra,
]

const tpl = (v: Omit<TemplateInput, 'goal' | 'season' | 'costs' | 'certificate' | 'stamp' | 'planB' | 'safety' | 'kit' | 'prep' | 'pieces'> & Partial<TemplateInput>): TemplateInput => ({
  goal: 'NEW_STUDENTS', season: 'ANY', certificate: false, stamp: true, planB: [B_NET, B_FEW, B_TRAINER], safety: SAFE_KIDS, kit: [], prep: PREP(), pieces: [],
  costs: { perChild: [], fixed: [], marginPct: 40 }, ...v,
})

export const READY_TEMPLATES: TemplateInput[] = [
  tpl({ key: 'open-day-stations', kind: 'OPEN_DAY', titleEn: 'Open day with stations', titleAr: 'يوم مفتوح بمحطات', goal: 'NEW_STUDENTS',
    summaryEn: 'Families walk between 4 short stations (robot, game coding, electronics, 3D) and leave with a level suggestion.', summaryAr: 'العيلات بتلف على 4 محطات قصيرة (روبوت، برمجة لعبة، إلكترونيات، تصميم 3D) وبتمشي ومعاها اقتراح مستوى.',
    ageFrom: 5, ageTo: 14, seats: 40, price: 0,
    pieces: [WELCOME(), piece('TALK', 'Who we are in 5 minutes', 'إحنا مين في 5 دقايق', 5, 'ALL', 'MANAGER'), piece('STATION', 'Station: move a robot', 'محطة: حرّك روبوت', 15), piece('STATION', 'Station: code a small game', 'محطة: برمج لعبة صغيرة', 15), piece('STATION', 'Station: light an LED', 'محطة: نوّر LED', 15), piece('STATION', 'Station: design in 3D', 'محطة: صمّم 3D', 15), piece('TALK', 'Questions + the level test', 'أسئلة + اختبار المستوى', 20, 'ALL', 'MANAGER'), PHOTO()],
    costs: { perChild: [{ name: 'Snack + sticker', amount: 15 }], fixed: [{ name: 'Print (flyers, signs)', amount: 250 }], marginPct: 0 },
    kit: [{ name: 'Robots', qty: 4, perChild: false }, { name: 'Laptops', qty: 6, perChild: false }, { name: 'LED kits', qty: 10, perChild: false }, { name: 'Name badges', qty: 1, perChild: true }],
    prep: PREP([{ title: t2('Book the level test link for each family', 'جهّز لينك اختبار المستوى لكل عيلة'), daysBefore: 1, role: 'SECRETARY' }]) }),

  tpl({ key: 'trial-workshop', kind: 'WORKSHOP', titleEn: 'Trial workshop: my first robot', titleAr: 'ورشة تجربة: أول روبوت ليا', goal: 'NEW_STUDENTS',
    summaryEn: 'Two hours: the child builds and codes a small robot, then shows it to the parent.', summaryAr: 'ساعتين: الطفل بيبني روبوت صغير ويبرمجه، وبعدين يعرضه لولي الأمر.',
    ageFrom: 6, ageTo: 12, seats: 12,
    pieces: [WELCOME(), ICE(), piece('ACTIVITY', 'Build the robot (blocks)', 'بناء الروبوت (بلوكات)', 30, '4-6'), piece('ACTIVITY', 'Build and wire the robot', 'بناء وتوصيل الروبوت', 35, '7-10'), piece('CHALLENGE', 'Code it to finish the track', 'برمجه يكمّل التراك', 25), BREAK(10), SHOW(15), AWARD()],
    costs: { perChild: [{ name: 'Consumables', amount: 25 }, { name: 'Snack', amount: 15 }], fixed: [{ name: 'Instructor', amount: 400 }], marginPct: 50 },
    kit: [{ name: 'Robot kits', qty: 1, perChild: true }, { name: 'Tablets / laptops', qty: 6, perChild: false }, { name: 'Track mat', qty: 1, perChild: false }] }),

  tpl({ key: 'robotics-birthday', kind: 'OTHER', titleEn: 'Robotics birthday party', titleAr: 'عيد ميلاد روبوتيكس', goal: 'INCOME',
    summaryEn: 'A birthday in the branch: a robot challenge, a cake moment and a robot gift for the birthday child.', summaryAr: 'عيد ميلاد في الفرع: تحدي روبوت، ولحظة التورتة، وروبوت هدية لصاحب العيد.',
    ageFrom: 5, ageTo: 12, seats: 15, price: 250, certificate: false,
    pieces: [WELCOME(), ICE(), piece('CHALLENGE', 'Robot race in teams', 'سباق روبوتات فرق', 30), piece('BREAK', 'Cake and songs', 'التورتة والأغاني', 20, 'ALL', 'ASSISTANT'), piece('ACTIVITY', 'Each child codes a light show', 'كل طفل يبرمج عرض أنوار', 25), piece('AWARD', 'Gift for the birthday child', 'هدية صاحب العيد', 5, 'ALL', 'MANAGER'), PHOTO()],
    costs: { perChild: [{ name: 'Snack + favour', amount: 40 }], fixed: [{ name: 'Room + 2 staff', amount: 700 }, { name: 'Gift robot', amount: 350 }], marginPct: 40 },
    kit: [{ name: 'Race robots', qty: 4, perChild: false }, { name: 'LED boards', qty: 8, perChild: false }, { name: 'Decoration box', qty: 1, perChild: false }],
    prep: [{ title: t2('Confirm the guest list and the cake with the family', 'أكّد قايمة الضيوف والتورتة مع العيلة'), daysBefore: 3, role: 'SECRETARY' }, { title: t2('Prepare the gift robot with the child\'s name', 'جهّز الروبوت الهدية باسم الطفل'), daysBefore: 1, role: 'INSTRUCTOR' }] }),

  tpl({ key: 'summer-camp-5-days', kind: 'CAMP', titleEn: 'Summer camp: 5 days of robots', titleAr: 'معسكر صيفي: 5 أيام روبوتات', goal: 'INCOME', season: 'SUMMER',
    summaryEn: 'Five mornings: build, code, compete, and a show for the families on the last day.', summaryAr: 'خمس أيام الصبح: بناء وبرمجة ومسابقة، وعرض للأهالي آخر يوم.',
    ageFrom: 7, ageTo: 14, seats: 20, price: 1500, certificate: true,
    pieces: [WELCOME(), ICE(), piece('ACTIVITY', 'Day block: build', 'فقرة اليوم: بناء', 60), BREAK(20), piece('ACTIVITY', 'Day block: code', 'فقرة اليوم: برمجة', 60), piece('CHALLENGE', 'Daily mini challenge', 'تحدي اليوم الصغير', 30), piece('TALK', 'What did we learn today', 'اتعلمنا إيه النهارده', 10)],
    safety: [...SAFE_KIDS, SAFE_POWER, t2('Water and sun plan for outdoor time', 'مية وخطة للشمس في وقت برّه')], planB: [B_NET, B_POWER, B_TRAINER, B_RAIN],
    costs: { perChild: [{ name: 'Kit to take home', amount: 300 }, { name: 'Snacks (5 days)', amount: 100 }, { name: 'T-shirt', amount: 120 }], fixed: [{ name: '2 instructors × 5 days', amount: 5000 }], marginPct: 35 },
    kit: [{ name: 'Robot kits', qty: 1, perChild: true }, { name: 'Laptops', qty: 10, perChild: false }, { name: 'Competition arena', qty: 1, perChild: false }, { name: 'T-shirts', qty: 1, perChild: true }],
    prep: PREP([{ title: t2('Order the kits and T-shirts', 'اطلب الكيتات والتيشيرتات'), daysBefore: 21, role: 'MANAGER' }, { title: t2('Invite the families to the last-day show', 'ادعي الأهالي لعرض آخر يوم'), daysBefore: 2, role: 'SECRETARY' }]) }),

  tpl({ key: 'winter-camp-3-days', kind: 'CAMP', titleEn: 'Mid-year camp: 3 days', titleAr: 'معسكر نص السنة: 3 أيام', goal: 'INCOME', season: 'MIDYEAR',
    summaryEn: 'Three days in the mid-year holiday: a game in Scratch, a robot, and a mini competition.', summaryAr: 'تلات أيام في إجازة نص السنة: لعبة سكراتش، وروبوت، ومسابقة صغيرة.',
    ageFrom: 6, ageTo: 13, seats: 16, price: 900, certificate: true,
    pieces: [WELCOME(), ICE(), piece('ACTIVITY', 'Morning project', 'مشروع الصبح', 60), BREAK(20), piece('ACTIVITY', 'Second project', 'المشروع التاني', 50), piece('CHALLENGE', 'Team challenge', 'تحدي الفرق', 30)],
    costs: { perChild: [{ name: 'Consumables', amount: 120 }, { name: 'Snacks', amount: 60 }], fixed: [{ name: '2 instructors × 3 days', amount: 3000 }], marginPct: 35 },
    kit: [{ name: 'Laptops', qty: 8, perChild: false }, { name: 'Robot kits', qty: 8, perChild: false }] }),

  tpl({ key: 'ramadan-nights', kind: 'WORKSHOP', titleEn: 'Ramadan nights: build a lantern that lights up', titleAr: 'ليالي رمضان: فانوس بينوّر لوحده', goal: 'NAME', season: 'RAMADAN',
    summaryEn: 'After iftar: the child builds a lantern with a light sensor and a small tune.', summaryAr: 'بعد الفطار: الطفل بيعمل فانوس بحسّاس ضوء ونغمة صغيرة.',
    ageFrom: 7, ageTo: 14, seats: 15, price: 200,
    pieces: [WELCOME(), piece('ACTIVITY', 'Cut and fold the lantern', 'قص وتطبيق الفانوس', 25), piece('ACTIVITY', 'Wire the LED and the light sensor', 'توصيل الـLED وحساس الضوء', 30), piece('ACTIVITY', 'Code the tune', 'برمجة النغمة', 20), SHOW(10), PHOTO()],
    safety: [...SAFE_KIDS, t2('Scissors and glue guns only with an adult', 'المقص ومسدس الشمع مع كبير بس')],
    costs: { perChild: [{ name: 'Lantern kit (LED, sensor, buzzer)', amount: 70 }, { name: 'Dates and juice', amount: 15 }], fixed: [{ name: 'Instructor (evening)', amount: 450 }], marginPct: 40 },
    kit: [{ name: 'Lantern kits', qty: 1, perChild: true }, { name: 'Glue guns', qty: 3, perChild: false }, { name: 'Laptops', qty: 6, perChild: false }] }),

  tpl({ key: 'kids-hackathon', kind: 'COMPETITION', titleEn: 'Kids hackathon: one day, one problem', titleAr: 'هاكاثون الأطفال: يوم واحد ومشكلة واحدة', goal: 'NAME',
    summaryEn: 'Teams of 3 solve a real problem of Hurghada (water, sea, tourists) and pitch it to judges.', summaryAr: 'فرق من 3 بيحلّوا مشكلة حقيقية في الغردقة (المية، البحر، السياح) ويعرضوها على لجنة.',
    ageFrom: 10, ageTo: 17, seats: 30, price: 150, certificate: true,
    pieces: [WELCOME(), piece('TALK', 'The problem + the rules', 'المشكلة + القواعد', 15, 'ALL', 'MANAGER'), piece('ACTIVITY', 'Ideas in teams', 'أفكار في فرق', 30), piece('ACTIVITY', 'Build the prototype', 'بناء النموذج', 120), BREAK(30), piece('SHOW', 'Pitch to the judges (3 min each)', 'العرض على اللجنة (3 دقايق لكل فريق)', 45), AWARD(), PHOTO()],
    safety: [...SAFE_KIDS, SAFE_POWER, SAFE_SOLDER],
    costs: { perChild: [{ name: 'Consumables', amount: 60 }, { name: 'Lunch', amount: 70 }], fixed: [{ name: 'Judges gift + prizes', amount: 1500 }, { name: '3 mentors', amount: 1500 }], marginPct: 20 },
    kit: [{ name: 'Arduino kits', qty: 10, perChild: false }, { name: 'Laptops', qty: 10, perChild: false }, { name: 'Prizes', qty: 3, perChild: false }],
    prep: PREP([{ title: t2('Invite 3 judges', 'ادعي 3 حكّام'), daysBefore: 14, role: 'MANAGER' }]) }),

  tpl({ key: 'demo-day', kind: 'OPEN_DAY', titleEn: 'Demo Day: our students show their projects', titleAr: 'Demo Day: طلابنا بيعرضوا مشاريعهم', goal: 'OUR_STUDENTS',
    summaryEn: 'Each group shows its best project to the families; new families come to see.', summaryAr: 'كل مجموعة بتعرض أحسن مشروع ليها للأهالي، والعيلات الجديدة بتيجي تتفرج.',
    ageFrom: 5, ageTo: 17, seats: 80, price: 0, certificate: false,
    pieces: [WELCOME(), piece('TALK', 'Opening', 'الافتتاح', 10, 'ALL', 'MANAGER'), piece('SHOW', 'Group stands: families walk around', 'ستاندات المجموعات: الأهالي بيلفّوا', 60), piece('AWARD', 'Best project votes', 'تصويت أحسن مشروع', 15, 'ALL', 'MANAGER'), PHOTO()],
    costs: { perChild: [{ name: 'Snack', amount: 15 }], fixed: [{ name: 'Stands and print', amount: 800 }], marginPct: 0 },
    kit: [{ name: 'Tables', qty: 8, perChild: false }, { name: 'Screens', qty: 3, perChild: false }, { name: 'Extension cables', qty: 6, perChild: false }],
    prep: PREP([{ title: t2('Each instructor picks the project of his group', 'كل مدرّب يختار مشروع مجموعته'), daysBefore: 10, role: 'INSTRUCTOR' }]) }),

  tpl({ key: 'meet-an-engineer', kind: 'TALK', titleEn: 'Meet an engineer', titleAr: 'قابل مهندس', goal: 'NAME',
    summaryEn: 'A real engineer (marine, hotels, telecom) tells the children what a day of work looks like, with a small challenge.', summaryAr: 'مهندس حقيقي (بحري، فنادق، اتصالات) بيحكي للأطفال يومه شكله إيه، ومعاه تحدي صغير.',
    ageFrom: 9, ageTo: 17, seats: 30, price: 50,
    pieces: [WELCOME(), piece('TALK', 'The engineer\'s story', 'حكاية المهندس', 25, 'ALL', 'ANY'), piece('CHALLENGE', 'His challenge in teams', 'التحدي بتاعه في فرق', 25), piece('TALK', 'Questions', 'أسئلة', 15, 'ALL', 'ANY'), PHOTO()],
    costs: { perChild: [{ name: 'Snack', amount: 15 }], fixed: [{ name: 'Gift for the guest', amount: 300 }], marginPct: 20 },
    kit: [{ name: 'Projector', qty: 1, perChild: false }, { name: 'Challenge materials', qty: 1, perChild: true }],
    prep: PREP([{ title: t2('Confirm the guest and his slides', 'أكّد الضيف والسلايدز بتاعته'), daysBefore: 5, role: 'MANAGER' }]) }),

  tpl({ key: 'science-trip', kind: 'TRIP', titleEn: 'Trip: how machines work (factory / station)', titleAr: 'رحلة: المكن بيشتغل إزاي (مصنع / محطة)', goal: 'OUR_STUDENTS',
    summaryEn: 'A guided visit to a real place (desalination plant, marina workshop) with a worksheet.', summaryAr: 'زيارة مع مرشد لمكان حقيقي (محطة تحلية، ورشة مارينا) ومعاها ورقة نشاط.',
    ageFrom: 8, ageTo: 16, seats: 25, price: 250,
    pieces: [piece('WELCOME', 'Meet at the branch, head count', 'التجمع في الفرع والعدّ', 15, 'ALL', 'ASSISTANT'), piece('ACTIVITY', 'Bus ride + quiz', 'الأتوبيس + مسابقة', 30, 'ALL', 'ASSISTANT'), piece('TALK', 'Guided visit', 'الزيارة مع المرشد', 60, 'ALL', 'ANY'), piece('ACTIVITY', 'Worksheet: draw the machine', 'ورقة النشاط: ارسم المكنة', 20), piece('ACTIVITY', 'Back to the branch, pickup with codes', 'الرجوع للفرع والاستلام بالأكواد', 30, 'ALL', 'ASSISTANT')],
    safety: [...SAFE_KIDS, SAFE_OUT, t2('Head count on every move', 'العدّ عند كل حركة'), t2('Bus licence and driver checked', 'رخصة الأتوبيس والسواق اتراجعوا')], planB: [B_RAIN, B_FEW, { case: 'OTHER', action: t2('Place cancels: a robot day in the branch instead', 'المكان اعتذر: يوم روبوتات في الفرع بداله') }],
    costs: { perChild: [{ name: 'Snack + water', amount: 25 }], fixed: [{ name: 'Bus', amount: 1800 }, { name: 'Insurance / entry', amount: 500 }], marginPct: 25 },
    kit: [{ name: 'Vests with the logo', qty: 1, perChild: true }, { name: 'First-aid bag', qty: 1, perChild: false }, { name: 'Worksheets', qty: 1, perChild: true }],
    prep: PREP([{ title: t2('Collect the signed permissions', 'اجمع التصاريح المتوقّعة'), daysBefore: 2, role: 'SECRETARY' }, { title: t2('Book the bus', 'احجز الأتوبيس'), daysBefore: 10, role: 'MANAGER' }]) }),

  tpl({ key: 'parent-child-workshop', kind: 'WORKSHOP', titleEn: 'Parent and child build together', titleAr: 'ورشة الطفل مع أبوه أو أمه', goal: 'NEW_STUDENTS',
    summaryEn: 'One parent and one child build a small car together; the parent sees how we teach.', summaryAr: 'ولي أمر وطفل بيبنوا عربية صغيرة مع بعض، وولي الأمر بيشوف إحنا بنعلّم إزاي.',
    ageFrom: 5, ageTo: 11, seats: 10, price: 300,
    pieces: [WELCOME(), ICE(), piece('ACTIVITY', 'Build the car together', 'بناء العربية مع بعض', 40), piece('CHALLENGE', 'Race: who goes straight', 'سباق: مين يمشي مستقيم', 20), BREAK(10), piece('TALK', 'What your child learns with us', 'طفلك بيتعلم إيه معانا', 10, 'ALL', 'MANAGER'), PHOTO()],
    costs: { perChild: [{ name: 'Car kit (take home)', amount: 120 }, { name: 'Coffee + snack', amount: 25 }], fixed: [{ name: 'Instructor', amount: 400 }], marginPct: 40 },
    kit: [{ name: 'Car kits', qty: 1, perChild: true }, { name: 'Screwdrivers', qty: 10, perChild: false }] }),

  tpl({ key: 'sumo-robot-challenge', kind: 'COMPETITION', titleEn: 'Sumo robot challenge', titleAr: 'تحدي روبوتات السومو', goal: 'OUR_STUDENTS',
    summaryEn: 'Teams prepare a sumo robot and push it out of the ring; a league then a final.', summaryAr: 'الفرق بتجهّز روبوت سومو ويطلّعوا التاني برّه الحلبة؛ دوري وبعدين نهائي.',
    ageFrom: 9, ageTo: 16, seats: 24, price: 100, certificate: true,
    pieces: [WELCOME(), piece('TALK', 'Rules + weigh-in', 'القواعد + الوزن', 15, 'ALL', 'MANAGER'), piece('ACTIVITY', 'Last tuning', 'آخر ضبط', 30), piece('CHALLENGE', 'League rounds', 'جولات الدوري', 60), BREAK(15), piece('CHALLENGE', 'Final', 'النهائي', 20), AWARD(), PHOTO()],
    safety: [...SAFE_KIDS, SAFE_POWER, t2('Batteries checked, no swollen packs', 'البطاريات اتراجعت ومفيش بطارية منفوخة')],
    costs: { perChild: [{ name: 'Snack', amount: 20 }], fixed: [{ name: 'Prizes + medals', amount: 1000 }, { name: 'Referees', amount: 600 }], marginPct: 20 },
    kit: [{ name: 'Sumo ring', qty: 1, perChild: false }, { name: 'Scale', qty: 1, perChild: false }, { name: 'Spare batteries', qty: 10, perChild: false }] }),

  tpl({ key: 'line-follower-race', kind: 'COMPETITION', titleEn: 'Line-follower race', titleAr: 'سباق الروبوت متتبع الخط', goal: 'OUR_STUDENTS',
    summaryEn: 'Fastest robot on the black line wins; three tries each, the best time counts.', summaryAr: 'أسرع روبوت على الخط الأسود يكسب؛ 3 محاولات لكل واحد وأحسن وقت هو اللي بيتحسب.',
    ageFrom: 9, ageTo: 16, seats: 20, price: 100, certificate: true,
    pieces: [WELCOME(), piece('ACTIVITY', 'Practice laps', 'لفّات تجربة', 30), piece('CHALLENGE', 'Timed tries', 'المحاولات بالوقت', 60), AWARD(), PHOTO()],
    costs: { perChild: [{ name: 'Snack', amount: 20 }], fixed: [{ name: 'Track print', amount: 400 }, { name: 'Prizes', amount: 800 }], marginPct: 20 },
    kit: [{ name: 'Race track', qty: 1, perChild: false }, { name: 'Stopwatch / gate', qty: 1, perChild: false }] }),

  tpl({ key: 'scratch-game-jam', kind: 'WORKSHOP', titleEn: 'Scratch game jam', titleAr: 'يوم ألعاب سكراتش', goal: 'NEW_STUDENTS',
    summaryEn: 'Each child makes a playable game in 2 hours and plays the others\' games.', summaryAr: 'كل طفل بيعمل لعبة تتلعب في ساعتين ويلعب ألعاب صحابه.',
    ageFrom: 7, ageTo: 12, seats: 14, price: 150,
    pieces: [WELCOME(), ICE(), piece('ACTIVITY', 'Pick a character and a goal', 'اختار شخصية وهدف', 15), piece('ACTIVITY', 'Code the game', 'برمج اللعبة', 60), BREAK(10), piece('SHOW', 'Play each other\'s games', 'العبوا ألعاب بعض', 20), AWARD()],
    safety: SAFE_KIDS,
    costs: { perChild: [{ name: 'Snack', amount: 15 }], fixed: [{ name: 'Instructor', amount: 400 }], marginPct: 50 },
    kit: [{ name: 'Laptops', qty: 1, perChild: true }, { name: 'Headphones', qty: 1, perChild: true }] }),

  tpl({ key: 'arduino-first-light', kind: 'WORKSHOP', titleEn: 'Arduino: first light', titleAr: 'أردوينو: أول نور', goal: 'NEW_STUDENTS',
    summaryEn: 'From an LED to a traffic light: the child wires and codes a real circuit.', summaryAr: 'من LED لإشارة مرور: الطفل بيوصّل ويبرمج دائرة حقيقية.',
    ageFrom: 10, ageTo: 16, seats: 12, price: 200,
    pieces: [WELCOME(), piece('TALK', 'What is a circuit', 'يعني إيه دائرة', 10), piece('ACTIVITY', 'Blink an LED', 'نوّر وطفّي LED', 20), piece('ACTIVITY', 'Build a traffic light', 'اعمل إشارة مرور', 40), BREAK(10), piece('CHALLENGE', 'Add a button for walkers', 'ضيف زرار للمشاة', 20), SHOW(10)],
    safety: [...SAFE_KIDS, SAFE_POWER],
    costs: { perChild: [{ name: 'LEDs, resistors, wires', amount: 30 }], fixed: [{ name: 'Instructor', amount: 450 }], marginPct: 50 },
    kit: [{ name: 'Arduino kits', qty: 1, perChild: true }, { name: 'Laptops', qty: 1, perChild: true }] }),

  tpl({ key: 'app-inventor-day', kind: 'WORKSHOP', titleEn: 'Make your first phone app', titleAr: 'اعمل أول تطبيق موبايل', goal: 'NEW_STUDENTS',
    summaryEn: 'With App Inventor the child makes an app and installs it on the parent\'s phone.', summaryAr: 'بـApp Inventor الطفل بيعمل تطبيق وينزّله على موبايل ولي أمره.',
    ageFrom: 10, ageTo: 16, seats: 12, price: 200,
    pieces: [WELCOME(), piece('ACTIVITY', 'Design the screen', 'صمّم الشاشة', 25), piece('ACTIVITY', 'Code the buttons', 'برمج الزراير', 35), BREAK(10), piece('SHOW', 'Install it on the phone', 'نزّله على الموبايل', 20), AWARD()],
    costs: { perChild: [{ name: 'Snack', amount: 15 }], fixed: [{ name: 'Instructor', amount: 450 }], marginPct: 50 },
    kit: [{ name: 'Laptops', qty: 1, perChild: true }, { name: 'Test phones', qty: 3, perChild: false }] }),

  tpl({ key: 'ai-for-kids', kind: 'WORKSHOP', titleEn: 'AI for kids: teach the computer to see', titleAr: 'الذكاء الاصطناعي للأطفال: علّم الكمبيوتر يشوف', goal: 'NAME',
    summaryEn: 'The child trains a model to know hand signs, then plays a game with it.', summaryAr: 'الطفل بيدرّب موديل يعرف إشارات الإيد، وبعدين يلعب بيه لعبة.',
    ageFrom: 8, ageTo: 15, seats: 14, price: 200,
    pieces: [WELCOME(), piece('TALK', 'How a machine learns (with a game)', 'المكنة بتتعلم إزاي (بلعبة)', 15), piece('ACTIVITY', 'Train the model with the camera', 'درّب الموديل بالكاميرا', 30), piece('ACTIVITY', 'Use it in a Scratch game', 'استخدمه في لعبة سكراتش', 30), BREAK(10), SHOW(15)],
    costs: { perChild: [{ name: 'Snack', amount: 15 }], fixed: [{ name: 'Instructor', amount: 450 }], marginPct: 50 },
    kit: [{ name: 'Laptops with camera', qty: 1, perChild: true }] }),

  tpl({ key: 'parents-talk-screen-time', kind: 'TALK', titleEn: 'Parents\' talk: screens, games and learning', titleAr: 'لقاء أولياء الأمور: الشاشات والألعاب والتعلّم', goal: 'OUR_STUDENTS',
    summaryEn: 'One hour for parents: how to turn screen time into making time, with questions.', summaryAr: 'ساعة لأولياء الأمور: إزاي نحوّل وقت الشاشة لوقت صناعة، ومعاها أسئلة.',
    ageFrom: null, ageTo: null, seats: 40, price: 0, stamp: false,
    pieces: [WELCOME(), piece('TALK', 'The talk', 'الكلام', 30, 'ALL', 'MANAGER'), piece('TALK', 'Questions', 'أسئلة', 20, 'ALL', 'MANAGER'), piece('ACTIVITY', 'Meet the instructors', 'تعرّفوا على المدرّبين', 15)],
    safety: [t2('Chairs and sound tested', 'الكراسي والصوت اتجربوا')],
    costs: { perChild: [{ name: 'Coffee', amount: 15 }], fixed: [], marginPct: 0 },
    kit: [{ name: 'Projector + mic', qty: 1, perChild: false }] }),

  tpl({ key: 'back-to-school-open-house', kind: 'OPEN_DAY', titleEn: 'Back to school open house', titleAr: 'يوم مفتوح مع رجوع المدارس', goal: 'NEW_STUDENTS', season: 'BACK_TO_SCHOOL',
    summaryEn: 'The new term\'s timetable, short trials and the level test before the groups start.', summaryAr: 'مواعيد الترم الجديد، وتجارب قصيرة، واختبار المستوى قبل ما المجموعات تبدأ.',
    ageFrom: 5, ageTo: 16, seats: 50, price: 0,
    pieces: [WELCOME(), piece('STATION', 'Try a robot', 'جرّب روبوت', 20), piece('STATION', 'Try coding', 'جرّب البرمجة', 20), piece('TALK', 'The new groups and times', 'المجموعات والمواعيد الجديدة', 15, 'ALL', 'MANAGER'), piece('ACTIVITY', 'Level test + booking at the desk', 'اختبار المستوى + الحجز على المكتب', 30, 'ALL', 'ASSISTANT')],
    costs: { perChild: [{ name: 'Snack', amount: 15 }], fixed: [{ name: 'Print', amount: 300 }], marginPct: 0 },
    kit: [{ name: 'Robots', qty: 4, perChild: false }, { name: 'Laptops', qty: 6, perChild: false }] }),

  tpl({ key: 'online-coding-hour', kind: 'ONLINE', titleEn: 'Online coding hour', titleAr: 'ساعة برمجة أونلاين', goal: 'NEW_STUDENTS',
    summaryEn: 'One live hour from home: a small game in the browser, nothing to install.', summaryAr: 'ساعة لايف من البيت: لعبة صغيرة في المتصفح ومن غير ما ننزّل حاجة.',
    ageFrom: 8, ageTo: 14, seats: 25, price: 0,
    pieces: [piece('WELCOME', 'Join and test sound', 'الدخول وتجربة الصوت', 5, 'ALL', 'ASSISTANT'), piece('ACTIVITY', 'Code along', 'برمجوا معانا', 40), piece('SHOW', 'Show your screen', 'اعرض شاشتك', 10), piece('TALK', 'Next steps', 'الخطوة الجاية', 5, 'ALL', 'MANAGER')],
    safety: [t2('Waiting room on, no public link in groups', 'غرفة الانتظار شغالة ومفيش لينك عام في الجروبات')], planB: [B_NET, B_TRAINER],
    costs: { perChild: [], fixed: [{ name: 'Instructor', amount: 300 }], marginPct: 0 },
    kit: [{ name: 'Meeting link', qty: 1, perChild: false }] }),

  tpl({ key: 'eco-robot-recycled', kind: 'WORKSHOP', titleEn: 'Eco robot from recycled things', titleAr: 'روبوت من الكراكيب', goal: 'NAME',
    summaryEn: 'Bottles, caps and a small motor become a robot that draws.', summaryAr: 'الإزايز والغطيان وموتور صغير بيبقوا روبوت بيرسم.',
    ageFrom: 6, ageTo: 12, seats: 15, price: 150,
    pieces: [WELCOME(), ICE(), piece('ACTIVITY', 'Build the body from recycled things', 'اعمل الجسم من الكراكيب', 30), piece('ACTIVITY', 'Add the motor and the pens', 'ركّب الموتور والأقلام', 25), BREAK(10), SHOW(15), PHOTO()],
    safety: [...SAFE_KIDS, t2('No sharp edges on cut bottles', 'مفيش حروف حادة في الإزايز المقصوصة')],
    costs: { perChild: [{ name: 'Motor + battery', amount: 35 }, { name: 'Snack', amount: 15 }], fixed: [{ name: 'Instructor', amount: 400 }], marginPct: 45 },
    kit: [{ name: 'Motors + batteries', qty: 1, perChild: true }, { name: 'Recycled box', qty: 1, perChild: false }, { name: 'Glue guns', qty: 3, perChild: false }] }),

  tpl({ key: 'space-day', kind: 'WORKSHOP', titleEn: 'Space day: a rover on Mars', titleAr: 'يوم الفضاء: مركبة على المريخ', goal: 'NAME',
    summaryEn: 'Teams code a rover to reach the samples on a Mars map without falling in a crater.', summaryAr: 'الفرق بتبرمج مركبة توصل للعينات على خريطة المريخ من غير ما تقع في حفرة.',
    ageFrom: 7, ageTo: 13, seats: 16, price: 150,
    pieces: [WELCOME(), piece('TALK', 'Why Mars?', 'ليه المريخ؟', 10), piece('CHALLENGE', 'Rover mission', 'مهمة المركبة', 40, '7-10'), piece('CHALLENGE', 'Rover mission with sensors', 'مهمة المركبة بالحساسات', 45, '11+'), BREAK(10), SHOW(15), AWARD()],
    costs: { perChild: [{ name: 'Snack', amount: 15 }], fixed: [{ name: 'Instructor', amount: 400 }, { name: 'Map print', amount: 200 }], marginPct: 45 },
    kit: [{ name: 'Rover robots', qty: 6, perChild: false }, { name: 'Mars map', qty: 1, perChild: false }] }),

  tpl({ key: 'girls-in-tech', kind: 'WORKSHOP', titleEn: 'Girls in tech day', titleAr: 'يوم البنات والتكنولوجيا', goal: 'NAME',
    summaryEn: 'Girls build a smart jewellery light and meet a woman engineer.', summaryAr: 'البنات بيعملوا إكسسوار بينوّر ويقابلوا مهندسة.',
    ageFrom: 8, ageTo: 15, seats: 15, price: 150,
    pieces: [WELCOME(), ICE(), piece('ACTIVITY', 'Sew a light circuit', 'خياطة دائرة النور', 40), piece('TALK', 'Meet the engineer', 'قابلي المهندسة', 20, 'ALL', 'ANY'), BREAK(10), SHOW(10), PHOTO()],
    costs: { perChild: [{ name: 'LED sewing kit', amount: 60 }, { name: 'Snack', amount: 15 }], fixed: [{ name: 'Instructor', amount: 400 }], marginPct: 40 },
    kit: [{ name: 'LED sewing kits', qty: 1, perChild: true }, { name: 'Needles + thread', qty: 1, perChild: true }] }),

  tpl({ key: 'graduation-ceremony', kind: 'OTHER', titleEn: 'Level graduation ceremony', titleAr: 'حفلة تخرّج المستوى', goal: 'OUR_STUDENTS',
    summaryEn: 'Certificates on stage, a short show of the projects and photos with the families.', summaryAr: 'الشهادات على المسرح، وعرض قصير للمشاريع، وصور مع الأهالي.',
    ageFrom: 5, ageTo: 17, seats: 60, price: 0, certificate: false,
    pieces: [WELCOME(), piece('TALK', 'Opening word', 'كلمة الافتتاح', 10, 'ALL', 'MANAGER'), SHOW(20), piece('AWARD', 'Certificates on stage', 'الشهادات على المسرح', 30, 'ALL', 'MANAGER'), PHOTO()],
    safety: [t2('Stage steps safe for small children', 'سلم المسرح آمن للأطفال الصغيرين'), ...SAFE_KIDS.slice(2)],
    costs: { perChild: [{ name: 'Gown / cap rent', amount: 30 }], fixed: [{ name: 'Hall + sound', amount: 1200 }], marginPct: 0 },
    kit: [{ name: 'Printed certificates', qty: 1, perChild: true }, { name: 'Sound system', qty: 1, perChild: false }],
    prep: [{ title: t2('Print and sign the certificates', 'اطبع الشهادات وامضيها'), daysBefore: 3, role: 'MANAGER' }, { title: t2('Invite the families', 'ادعي الأهالي'), daysBefore: 7, role: 'SECRETARY' }] }),

  tpl({ key: 'school-tech-day', kind: 'OPEN_DAY', titleEn: 'Tech day at a school', titleAr: 'يوم تكنولوجيا في مدرسة', goal: 'NEW_STUDENTS',
    summaryEn: 'We go to a school with 3 stations; each class visits for 20 minutes; a flyer for each child.', summaryAr: 'بنروح مدرسة بـ3 محطات، كل فصل بيزور 20 دقيقة، وفلاير لكل طفل.',
    ageFrom: 6, ageTo: 14, seats: 150, price: 0,
    pieces: [piece('WELCOME', 'Set up the stations', 'تجهيز المحطات', 30, 'ALL', 'ASSISTANT'), piece('STATION', 'Class rounds (20 min each)', 'دورات الفصول (20 دقيقة لكل فصل)', 180), piece('ACTIVITY', 'Pack up', 'لمّ الحاجة', 20, 'ALL', 'ASSISTANT')],
    safety: [...SAFE_KIDS.slice(0, 1), SAFE_POWER, t2('The school\'s written approval', 'موافقة المدرسة مكتوبة')], planB: [B_NET, B_POWER, B_TRAINER],
    costs: { perChild: [{ name: 'Flyer', amount: 2 }], fixed: [{ name: 'Transport', amount: 400 }, { name: '3 staff', amount: 1200 }], marginPct: 0 },
    kit: [{ name: 'Robots', qty: 4, perChild: false }, { name: 'Laptops', qty: 4, perChild: false }, { name: 'Roll-up banner', qty: 1, perChild: false }],
    prep: PREP([{ title: t2('Agree the timetable with the school', 'اتفق على الجدول مع المدرسة'), daysBefore: 10, role: 'MANAGER' }]) }),
]
