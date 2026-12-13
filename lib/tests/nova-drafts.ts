/**
 * First drafts of the real tests (owner 13/12), written from D:\TechNova-Curriculum (program-profile.md, levels-map.md). They
 * are made as DRAFT tests: the owner reads, changes and publishes. `track` = the name the track starts with; `levels` = which
 * level each result starts at (1 = the first). The track test names no course: the child's age picks the track.
 */
import type { TestOutcome, TestQuestion, TestSettings } from './rules'

type Opt = [ar: string, en: string, points?: Record<string, number> | true]
const ask = (id: string, level: number, ar: string, en: string, opts: Opt[]): TestQuestion => ({
  id, level, textAr: ar, textEn: en, imageUrl: null,
  options: opts.map(([textAr, textEn, p], i) => ({ id: 'abcdef'[i], textAr, textEn, imageUrl: null, points: p && p !== true ? p : {}, correct: p === true })),
})
const res = (key: string, emoji: string, titleAr: string, titleEn: string, textAr: string, textEn: string): TestOutcome => ({ key, emoji, titleAr, titleEn, textAr, textEn, imageUrl: null, courseSlug: null, levelId: null })
const UNKNOWN: Opt = ['مش عارف', "I don't know"]
const placement: Partial<TestSettings> = { resultMode: 'SUGGEST', startLevel: 0, perLevel: 2, passRight: 2, stopAfterWrong: 2, maxQuestions: 8, askPhone: true }
const starts = (names: [ar: string, en: string][]): TestOutcome[] => names.map(([ar, en], i) => res(`l${i + 1}`, ['🌱', '🚀', '⭐', '🏆'][i], `يبدأ من المستوى ${i + 1}`, `Starts at level ${i + 1}`, ar, en))

export interface NovaDraft { kind: 'TRACK' | 'LEVEL'; nameAr: string; nameEn: string; track: string | null; levels: number[]; introAr: string; introEn: string; questions: TestQuestion[]; outcomes: TestOutcome[]; settings: Partial<TestSettings> }

export const NOVA_DRAFTS: Record<string, NovaDraft> = {
  path: {
    kind: 'TRACK', nameAr: 'نكتشف الطريق', nameEn: 'Find the path', track: null, levels: [],
    introAr: 'أسئلة عن اللي بيحبه. مفيش إجابة غلط.', introEn: 'Questions about what they love. There is no wrong answer.',
    questions: [
      ask('day', 0, 'لو معاك يوم فاضي، تعمل إيه؟', 'You have a free day. What do you do?', [['🚗 أركّب عربية', '🚗 Build a car', { build: 3 }], ['🎮 أعمل لعبة', '🎮 Make a game', { code: 3 }], ['💡 أخترع حاجة تنفع الناس', '💡 Invent something useful', { invent: 3 }], ['🔍 أعرف الحاجات شغالة إزاي', '🔍 Find out how things work', { build: 1, invent: 2 }]]),
      ask('broken', 0, 'لعبتك وقفت. هتعمل إيه؟', 'Your toy stopped. What do you do?', [['🔧 أفكّها وأشوف جواها', '🔧 Open it and look inside', { build: 3 }], ['🧩 أفكر السبب إيه خطوة خطوة', '🧩 Work out why, step by step', { code: 3 }], ['🎨 أعمل منها حاجة جديدة', '🎨 Turn it into something new', { invent: 3 }], ['🤝 أسأل حد ونصلّحها سوا', '🤝 Ask someone and fix it together', { build: 1, invent: 1 }]]),
      ask('robot', 0, 'عندك روبوت. أول حاجة هتعملها؟', 'You have a robot. What first?', [['🛞 أركّبله عجل وإيدين', '🛞 Give it wheels and arms', { build: 3 }], ['⌨️ أقوله يعمل إيه بالظبط', '⌨️ Tell it exactly what to do', { code: 3 }], ['🏥 أخليه يساعد حد محتاج', '🏥 Make it help someone', { invent: 3 }], ['🏁 أدخل بيه مسابقة', '🏁 Enter a competition', { build: 2, code: 1 }]]),
      ask('fun', 0, 'إيه أكتر حاجة بتبسطك؟', 'What makes you happiest?', [['⚙️ حاجة عملتها بإيدي تتحرك', '⚙️ Something I made moves', { build: 3 }], ['🏆 أحل لغز صعب', '🏆 Solve a hard puzzle', { code: 3 }], ['✨ فكرة محدش فكر فيها', '✨ An idea nobody had', { invent: 3 }], ['🎤 أوري الناس اللي عملته', '🎤 Show people what I made', { invent: 2, build: 1 }]]),
      ask('team', 0, 'في مشروع مع صحابك، بتختار إيه؟', 'In a project with friends, you pick…', [['🔩 التركيب', '🔩 Building', { build: 3 }], ['💻 الكمبيوتر', '💻 The computer', { code: 3 }], ['📝 الفكرة والرسم', '📝 The idea and the drawing', { invent: 3 }]]),
    ],
    outcomes: [
      res('build', '🛠️', 'بنّاء روبوتات', 'Robot builder', 'الاختيارات راحت ناحية التركيب والشغل بالإيد، والكورس كله مشاريع بتتبني وتتحرك.', 'Building by hand is the favourite part, and the course is full of projects that get built and move.'),
      res('code', '💻', 'مبرمج', 'Programmer', 'الاختيارات راحت ناحية الألغاز والخطوات المظبوطة، والبرمجة في الكورس كده بالظبط.', 'Puzzles and exact steps are the favourite part, and that is what programming in the course is.'),
      res('invent', '💡', 'مخترع', 'Inventor', 'الاختيارات راحت ناحية الأفكار الجديدة، والكورس بيحوّل الفكرة لحاجة شغالة.', 'New ideas are the favourite part, and the course turns an idea into something that works.'),
    ],
    settings: { answeredBy: 'AGE', childFromAge: 8, maxQuestions: 12, resultMode: 'SUGGEST', askPhone: true },
  },
  explorer: {
    kind: 'LEVEL', nameAr: 'مستوى NovaExplorer', nameEn: 'NovaExplorer level', track: 'novaexplorer', levels: [1, 2, 3, 4],
    introAr: 'اقرا السؤال للطفل وسيبه يختار. بيقف لوحده لو صعب.', introEn: 'Read the question to the child and let them choose. It stops when it gets hard.',
    questions: [
      ask('a1', 0, '🔴 🔵 🔴 🔵 … إيه اللي بعده؟', '🔴 🔵 🔴 🔵 … What comes next?', [['🔴 أحمر', '🔴 Red', true], ['🔵 أزرق', '🔵 Blue'], ['🟢 أخضر', '🟢 Green'], ['❓ مش عارف', "❓ I don't know"]]),
      ask('a2', 0, 'عايز تغسل إيدك. إيه أول خطوة؟', 'You want to wash your hands. What is the first step?', [['🚰 أفتح المية', '🚰 Turn on the water', true], ['🧻 أنشّف إيدي', '🧻 Dry my hands'], ['🚪 أخرج من الحمام', '🚪 Leave the bathroom'], ['❓ مش عارف', "❓ I don't know"]]),
      ask('b1', 1, 'قلنا للروبوت: قدّام، قدّام، لف. مشي كام خطوة قبل ما يلف؟', 'We told the robot: forward, forward, turn. How many steps before it turns?', [['1', '1'], ['2', '2', true], ['3', '3'], UNKNOWN]),
      ask('b2', 1, 'الروبوت دخل في الحيطة. نعمل إيه؟', 'The robot hit the wall. What do we do?', [['نغيّر الخطوات ونجرب تاني', 'Change the steps and try again', true], ['نزعّق له', 'Shout at it'], ['نبطّل لعب', 'Stop playing'], UNKNOWN]),
      ask('c1', 2, 'كرّر مرتين: نطّة ولفّة. القطة هتنط كام مرة؟', 'Repeat twice: jump and spin. How many jumps?', [['1', '1'], ['2', '2', true], ['4', '4'], UNKNOWN]),
      ask('c2', 2, 'لما تدوس على القطة تقول «مياو». إيه اللي خلاها تتكلم؟', 'When you tap the cat it says «meow». What made it talk?', [['الدوسة عليها', 'The tap', true], ['الوقت', 'The time'], ['لونها', 'Its colour'], UNKNOWN]),
    ],
    outcomes: starts([['البداية بالترتيب والأوامر البسيطة، خطوة خطوة.', 'Starts with ordering and simple commands, step by step.'], ['ترتيب الخطوات ممتاز، فالبداية بأول برنامج.', 'Orders steps well, so starts with the first program.'], ['فهم الأوامر وتصليح الغلط تمام، فالبداية بالتكرار والألعاب.', 'Understands commands and fixes mistakes, so starts with loops and games.'], ['التكرار وفكرة إن الضغطة بتشغّل حاجة تمام، فالبداية بالدواير والأجهزة.', 'Understands loops and events, so starts with circuits and devices.']]),
    settings: { ...placement, answeredBy: 'PARENT', minAge: 4, maxAge: 7 },
  },
  builders: {
    kind: 'LEVEL', nameAr: 'مستوى NovaBuilders', nameEn: 'NovaBuilders level', track: 'novabuilder', levels: [1, 2, 3, 4],
    introAr: 'الأسئلة بتصعب واحدة واحدة وبتقف لوحدها. لو مش عارف، دوس «مش عارف».', introEn: 'The questions get harder and stop by themselves. Not sure? Tap “I don’t know”.',
    questions: [
      ask('a1', 0, 'كرّر 3 مرات: نوّر اللمبة، استنى ثانية، اطفيها. اللمبة هتنوّر كام مرة؟', 'Repeat 3 times: light on, wait a second, light off. How many times does it light?', [['مرة واحدة', 'Once'], ['3 مرات', '3 times', true], ['على طول', 'All the time'], UNKNOWN]),
      ask('a2', 0, 'عايز اللمبة تنوّر بس وإنت دايس على الزرار. تختار إيه؟', 'You want the light on only while the button is pressed. Which one?', [['نوّر على طول', 'Light on all the time'], ['لو الزرار مضغوط نوّر، غير كده اطفي', 'If the button is pressed light on, otherwise off', true], ['كرّر 10 مرات: نوّر', 'Repeat 10 times: light on'], UNKNOWN]),
      ask('b1', 1, 'العدّاد = 0. كل ما حد يدخل البيت، العدّاد يزيد 1. دخل 4. العدّاد بقى كام؟', 'Counter = 0. Each person who enters adds 1. 4 people entered. What is the counter?', [['0', '0'], ['1', '1'], ['4', '4', true], UNKNOWN]),
      ask('b2', 1, 'الإنذار يشتغل لو ليل «و» فيه حركة. دلوقتي نهار وفيه حركة. يحصل إيه؟', 'The alarm works if it is night AND something moves. It is day and something moves. What happens?', [['يشتغل', 'It works'], ['مايشتغلش', 'It does not work', true], ['يشتغل نص المدة', 'It works half the time'], UNKNOWN]),
      ask('c1', 2, 'الإشارة بتمشي: أخضر، أصفر، أحمر، وترجع أخضر. دلوقتي أصفر. بعد تغييرين تبقى إيه؟', 'The light goes green, yellow, red, then green again. Now it is yellow. After two changes?', [['أحمر', 'Red'], ['أخضر', 'Green', true], ['أصفر', 'Yellow'], UNKNOWN]),
      ask('c2', 2, 'العربية ماشية على خط أسود، والخط بقى على شمالها. تلف فين عشان ترجع عليه؟', 'The car follows a black line and the line is now on its left. Where does it turn to get back?', [['يمين', 'Right'], ['شمال', 'Left', true], ['ترجع لورا', 'Backwards'], UNKNOWN]),
    ],
    outcomes: starts([['بداية جديدة في البرمجة والإلكترونيات، فالأحسن من الأول.', 'New to programming and electronics, so the beginning is best.'], ['التكرار والشرط تمام، فالبداية بالبيت الذكي.', 'Understands loops and conditions, so starts with the smart home.'], ['العدّاد و«لو ده وده» تمام، فالبداية بالتقاطع الذكي.', 'Understands counters and “if this and that”, so starts with the smart crossing.'], ['الحالات وتتبع الخط تمام، فالبداية بالعربية المستكشفة.', 'Understands states and line following, so starts with the explorer car.']]),
    settings: { ...placement, answeredBy: 'CHILD', minAge: 7, maxAge: 11 },
  },
  engineer: {
    kind: 'LEVEL', nameAr: 'مستوى NovaEngineer', nameEn: 'NovaEngineer level', track: 'novaengineer', levels: [1, 2, 3, 4],
    introAr: 'الأسئلة بتصعب واحدة واحدة وبتقف لوحدها. لو مش عارف، دوس «مش عارف».', introEn: 'The questions get harder and stop by themselves. Not sure? Tap “I don’t know”.',
    questions: [
      ask('a1', 0, 'x = 5، وبعدها x = x + 2. قيمة x بقت كام؟', 'x = 5, then x = x + 2. What is x now?', [['2', '2'], ['5', '5'], ['7', '7', true], UNKNOWN]),
      ask('a2', 0, 'for (int i = 0; i < 4; i++) { blink(); }  اللمبة هترمش كام مرة؟', 'for (int i = 0; i < 4; i++) { blink(); }  How many blinks?', [['3', '3'], ['4', '4', true], ['5', '5'], UNKNOWN]),
      ask('b1', 1, 'if (temp > 30 && fan == 0) { fan = 1; }  والحرارة 25 و fan = 0. قيمة fan بعدها؟', 'if (temp > 30 && fan == 0) { fan = 1; }  temp is 25 and fan = 0. What is fan after it?', [['0', '0', true], ['1', '1'], ['25', '25'], UNKNOWN]),
      ask('b2', 1, 'ليه بنحط مقاومة مع الـ LED؟', 'Why do we put a resistor with an LED?', [['عشان تنوّر أكتر', 'To make it brighter'], ['عشان تقلل التيار وتحميها', 'To lower the current and protect it', true], ['عشان تغيّر لونها', 'To change its colour'], UNKNOWN]),
      ask('c1', 2, 'روبوت بعجلتين، والعجلة الشمال أسرع من اليمين. هيروح فين؟', 'A two-wheel robot: the left wheel is faster than the right. Where does it go?', [['يلف يمين', 'Turns right', true], ['يلف شمال', 'Turns left'], ['يمشي مستقيم', 'Goes straight'], UNKNOWN]),
      ask('c2', 2, 'حساس المسافة بيبعت صوت ويستناه يرجع. ليه بنقسم الوقت على 2؟', 'The distance sensor sends a sound and waits for it to return. Why divide the time by 2?', [['عشان الصوت راح ورجع', 'Because the sound went and came back', true], ['عشان فيه حساسين', 'Because there are two sensors'], ['عشان نسرّع البرنامج', 'To make the program faster'], UNKNOWN]),
    ],
    outcomes: starts([['البداية مع الكود المكتوب من الأول، بمشروع الإضاءة الذكية.', 'Starts written code from the beginning, with the smart lighting project.'], ['المتغير والتكرار في الكود تمام، فالبداية بجهاز الإنذار.', 'Understands variables and loops in code, so starts with the alarm.'], ['الشروط المركبة وأساس الدواير تمام، فالبداية بالروبوت.', 'Understands combined conditions and basic circuits, so starts with the robot.'], ['حركة الروبوت والحساسات تمام، فالبداية بالعربية اللي بتتساق من الموبايل.', 'Understands robot movement and sensors, so starts with the phone-driven car.']]),
    settings: { ...placement, answeredBy: 'CHILD', minAge: 10, maxAge: 15 },
  },
  professional: {
    kind: 'LEVEL', nameAr: 'مستوى NovaProfessional', nameEn: 'NovaProfessional level', track: 'novapro', levels: [1, 2, 3],
    introAr: 'الأسئلة بتصعب واحدة واحدة وبتقف لوحدها. لو مش عارف، دوس «مش عارف».', introEn: 'The questions get harder and stop by themselves. Not sure? Tap “I don’t know”.',
    questions: [
      ask('a1', 0, 'total = 0\nfor n in [2, 3, 5]:\n    total += n\nقيمة total في الآخر؟', 'total = 0\nfor n in [2, 3, 5]:\n    total += n\nWhat is total at the end?', [['5', '5'], ['10', '10', true], ['235', '235'], UNKNOWN]),
      ask('a2', 0, 'روبوت بيتتبع خط وبيتهز يمين وشمال. أنهي حل أنسب؟', 'A line-following robot shakes left and right. Which fix is best?', [['تصحيح صغير على قد الانحراف', 'A small correction sized to the error', true], ['زوّد السرعة', 'Raise the speed'], ['شيل الحساس', 'Remove the sensor'], UNKNOWN]),
      ask('b1', 1, 'جهازين ESP32 محتاجين يبعتوا قراءات لأكتر من شاشة. أنسب حل؟', 'Two ESP32 boards must send readings to several screens. Best fit?', [['MQTT: واحد ينشر والباقي يشترك', 'MQTT: one publishes, the others subscribe', true], ['سلك USB لكل شاشة', 'A USB cable for each screen'], ['نكتب القراءات بالإيد', 'Write the readings by hand'], UNKNOWN]),
      ask('b2', 1, 'نموذج AI جاب 99% على بيانات التدريب و60% على بيانات جديدة. ده معناه إيه؟', 'An AI model scored 99% on training data and 60% on new data. What does it mean?', [['حفظ البيانات ومش بيعمّم', 'It memorised the data and does not generalise', true], ['النموذج ممتاز', 'The model is excellent'], ['الكمبيوتر بطيء', 'The computer is slow'], UNKNOWN]),
    ],
    outcomes: starts([['البداية من الأول، مع مراجعة للأساسيات.', 'Starts from the beginning, with the basics refreshed.'], ['أساس البرمجة والروبوت قوي، فالبداية بالأنظمة المتصلة.', 'Strong basics in code and robots, so starts with connected systems.'], ['الأنظمة المتصلة وأساس الـ AI تمام، فالبداية بالـ AI التطبيقي.', 'Understands connected systems and AI basics, so starts with applied AI.']]),
    settings: { ...placement, answeredBy: 'CHILD', minAge: 14, maxAge: 22 },
  },
}
