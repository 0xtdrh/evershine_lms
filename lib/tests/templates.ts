/**
 * 6-6: two SAMPLE tests so staff can see how it works. Marked as samples — the real questions / results are written after the
 * curriculum update (owner 1/12).
 */
import type { TestOutcome, TestQuestion, TestSettings } from './rules'

type Template = { titleEn: string; titleAr: string; introEn: string; introAr: string; questions: TestQuestion[]; outcomes: TestOutcome[]; settings: Partial<TestSettings> }
const o = (id: string, ar: string, en: string, extra: Record<string, unknown> = {}) => ({ id, textAr: ar, textEn: en, imageUrl: null, points: {}, correct: false, ...extra })

export const TEST_TEMPLATES: Record<'TRACK' | 'LEVEL', Template> = {
  TRACK: {
    titleEn: 'Which track suits my child? (sample)', titleAr: 'أنهي مسار يناسب ابني؟ (نموذج)',
    introEn: 'A few fun questions — there is no wrong answer.', introAr: 'كام سؤال لطيف — مفيش إجابة غلط.',
    questions: [
      { id: 'q1', textAr: 'لو عندك ساعة فاضية تحب تعمل إيه؟', textEn: 'With a free hour, what would you do?', imageUrl: null, level: 0, options: [o('a', 'أفك لعبة وأركّبها', 'Take a toy apart and rebuild it', { points: { robots: 2 } }), o('b', 'ألعب لعبة على الكمبيوتر وأفكّر إزاي اتعملت', 'Play a computer game and wonder how it was made', { points: { code: 2 } }), o('c', 'أرسم أو أصمم حاجة', 'Draw or design something', { points: { design: 2 } })] },
      { id: 'q2', textAr: 'إيه أكتر حاجة بتبسطك؟', textEn: 'What makes you happiest?', imageUrl: null, level: 0, options: [o('a', 'حاجة تتحرك بإيدي', 'Something I built moves', { points: { robots: 2 } }), o('b', 'أحل لغز صعب', 'Solving a hard puzzle', { points: { code: 2 } }), o('c', 'حاجة شكلها حلو عملتها', 'Something beautiful I made', { points: { design: 2 } })] },
      { id: 'q3', textAr: 'نفسك تعمل إيه لما تكبر؟', textEn: 'What would you like to make one day?', imageUrl: null, level: 0, options: [o('a', 'روبوت بيساعد الناس', 'A robot that helps people', { points: { robots: 2, code: 1 } }), o('b', 'لعبة أو تطبيق', 'A game or an app', { points: { code: 2, design: 1 } }), o('c', 'فيلم كرتون', 'A cartoon', { points: { design: 2 } })] },
    ],
    outcomes: [
      { key: 'robots', titleAr: 'مهندس روبوتات المستقبل', titleEn: 'Future robot engineer', textAr: 'بيحب يبني ويشوف الحاجة بتتحرك — مسار الروبوتكس مناسب جداً.', textEn: 'Loves building things that move — the robotics track fits.', imageUrl: null, emoji: '🤖', courseSlug: null, levelId: null },
      { key: 'code', titleAr: 'مبرمج صغير', titleEn: 'Little programmer', textAr: 'بيحب الألغاز والألعاب — مسار البرمجة هيبسطه.', textEn: 'Loves puzzles and games — the coding track fits.', imageUrl: null, emoji: '💻', courseSlug: null, levelId: null },
      { key: 'design', titleAr: 'مصمم مبدع', titleEn: 'Creative designer', textAr: 'خياله واسع — التصميم والأنيميشن مناسبين ليه.', textEn: 'Big imagination — design and animation fit.', imageUrl: null, emoji: '🎨', courseSlug: null, levelId: null },
    ],
    settings: { answeredBy: 'AGE', childFromAge: 9, maxQuestions: 12, resultMode: 'SUGGEST', askPhone: true },
  },
  LEVEL: {
    titleEn: 'Placement test (sample)', titleAr: 'اختبار تحديد المستوى (نموذج)',
    introEn: 'The questions get harder step by step; it stops when it is enough.', introAr: 'الأسئلة بتصعب واحدة واحدة، وبتقف لما يكفي.',
    questions: [
      { id: 'e1', textAr: 'الروبوت بيمشي لقدّام 2 خطوة ولفّ يمين. هيبص فين؟', textEn: 'The robot moves 2 steps and turns right. Where does it face?', imageUrl: null, level: 0, options: [o('a', 'يمين', 'Right', { correct: true }), o('b', 'شمال', 'Left'), o('c', 'ورا', 'Back')] },
      { id: 'e2', textAr: 'أنهي واحد حساس؟', textEn: 'Which one is a sensor?', imageUrl: null, level: 0, options: [o('a', 'موتور', 'Motor'), o('b', 'حساس مسافة', 'Distance sensor', { correct: true }), o('c', 'عجلة', 'Wheel')] },
      { id: 'm1', textAr: 'كرر 3 مرات: امشي خطوة. الروبوت هيمشي كام خطوة؟', textEn: 'Repeat 3 times: move 1 step. How many steps?', imageUrl: null, level: 1, options: [o('a', '1', '1'), o('b', '3', '3', { correct: true }), o('c', '6', '6')] },
      { id: 'm2', textAr: 'لو الحساس شاف حيطة: لفّ. ده اسمه إيه؟', textEn: 'If the sensor sees a wall: turn. What is this called?', imageUrl: null, level: 1, options: [o('a', 'شرط', 'A condition', { correct: true }), o('b', 'تكرار', 'A loop'), o('c', 'متغير', 'A variable')] },
      { id: 'h1', textAr: 'x = 2، كرر 3 مرات: x = x × 2. x كام في الآخر؟', textEn: 'x = 2, repeat 3 times: x = x × 2. What is x?', imageUrl: null, level: 2, options: [o('a', '8', '8'), o('b', '16', '16', { correct: true }), o('c', '12', '12')] },
      { id: 'h2', textAr: 'أنهي أحسن علشان الروبوت يمشي على خط أسود؟', textEn: 'Which is best to follow a black line?', imageUrl: null, level: 2, options: [o('a', 'حساس لون / ضوء', 'Colour / light sensor', { correct: true }), o('b', 'حساس صوت', 'Sound sensor'), o('c', 'مفيش داعي لحساس', 'No sensor needed')] },
    ],
    outcomes: [
      { key: 'start', titleAr: 'يبدأ من الأول', titleEn: 'Starts from the beginning', textAr: 'هيبدأ من المستوى الأول بثقة.', textEn: 'Starts confidently at level 1.', imageUrl: null, emoji: '🌱', courseSlug: null, levelId: null },
      { key: 'l2', titleAr: 'المستوى التاني', titleEn: 'Level 2', textAr: 'فاهم الأساسيات — يقدر يبدأ من المستوى التاني.', textEn: 'Knows the basics — can start at level 2.', imageUrl: null, emoji: '🚀', courseSlug: null, levelId: null },
      { key: 'l3', titleAr: 'المستوى التالت', titleEn: 'Level 3', textAr: 'فاهم التكرار والشروط — المستوى التالت.', textEn: 'Knows loops and conditions — level 3.', imageUrl: null, emoji: '⭐', courseSlug: null, levelId: null },
      { key: 'l4', titleAr: 'متقدم', titleEn: 'Advanced', textAr: 'مستواه متقدم — هنحدد معاكم أنسب مكان.', textEn: 'Advanced — we will choose the best place together.', imageUrl: null, emoji: '🏆', courseSlug: null, levelId: null },
    ],
    settings: { answeredBy: 'CHILD', maxQuestions: 10, resultMode: 'SUGGEST', startLevel: 0, perLevel: 2, passRight: 2, stopAfterWrong: 2, askPhone: true },
  },
}
