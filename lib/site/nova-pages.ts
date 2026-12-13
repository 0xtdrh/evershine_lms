/**
 * First drafts of the five course pages (owner 13/12), written from D:\TechNova-Curriculum. The editor puts one in an EMPTY page
 * with one press; nothing shows to families until the owner reads it and publishes. Ages, sessions and prices are never written
 * here: the system shows them.
 */
import { trackIs } from '@/lib/tests/pair'
import type { CoursePage } from './course-page'

type Bi = [ar: string, en: string]
interface Draft { track: string; summary: Bi; outcomes: Bi[]; needs: Bi[]; projects: Bi[]; faq: [q: Bi, a: Bi][] }

const NO_COMPUTER: [Bi, Bi] = [['لازم يكون عنده لابتوب؟', 'Do they need a laptop?'], ['لأ. كل الأجهزة والقطع موجودة في الفرع. اللابتوب مطلوب بس في اللايف أونلاين والمسجّل.', 'No. The computers and parts are at the branch. A laptop is needed only for live online and recorded.']]
const MISSED: [Bi, Bi] = [['لو غاب حصة؟', 'What if they miss a session?'], ['بلّغ الفرع قبلها، والمدرب بيوضّح له اللي فاته.', 'Tell the branch before it, and the instructor helps them catch up.']]
const NEW_HERE: [Bi, Bi] = [['مابرمجش قبل كده. ينفع؟', 'They never programmed. Is it fine?'], ['أيوه. المستوى الأول بيبدأ من الصفر، والاختبار بيقولنا لو يقدر يبدأ أعلى.', 'Yes. Level 1 starts from zero, and the test tells us if they can start higher.']]

const DRAFTS: Draft[] = [
  {
    track: 'novaexplorer',
    summary: ['أول خطوة في البرمجة والروبوتات، باللعب. الطفل بيرتب خطوات، ويشغّل روبوت، ويعمل أول قصة وأول لعبة بنفسه.', 'The first step into programming and robots, through play. The child orders steps, moves a robot, and makes a first story and a first game.'],
    outcomes: [['يرتب خطوات لحل مشكلة بسيطة', 'Order the steps of a simple problem'], ['يعمل برنامج بالبلوكات فيه تكرار وشرط', 'Make a block program with a loop and a condition'], ['يوصّل دايرة بسيطة بأمان', 'Connect a simple circuit safely'], ['يعرف إن الآلة بتتعلم من أمثلة وممكن تغلط', 'Know that a machine learns from examples and can be wrong'], ['يشتغل مع زميله ويحكي عمل إيه', 'Work with a friend and tell what they made']],
    needs: [['مش محتاج يعرف يقرا', 'Reading is not needed'], ['هدوم مريحة للعب والحركة', 'Comfortable clothes to play and move']],
    projects: [['طريق الكنز', 'Treasure path'], ['قصة متحركة', 'Animated story'], ['أول لعبة', 'First game'], ['جهاز بينوّر', 'A device that lights up'], ['جهاز بيرد عليك', 'A device that answers you'], ['مقياس ذكي', 'Smart meter']],
    faq: [NEW_HERE, NO_COMPUTER, MISSED],
  },
  {
    track: 'novabuilder',
    summary: ['بيبني أجهزة وروبوتات حقيقية بإيده ويبرمجها بالبلوكات. العربية اللي بيعملها في المستوى الأول بتكبر معاه: تقف على الإشارة، وتتفادى العوائق، وتشوف بالكاميرا.', 'They build real devices and robots by hand and program them with blocks. The car from level 1 grows with them: it stops at the light, avoids obstacles and sees with a camera.'],
    outcomes: [['يبرمج بالبلوكات بالمتغيرات والشروط والتكرار', 'Program with blocks: variables, conditions and loops'], ['يوصّل لمبات وزراير وحساسات وموتورات بأمان', 'Connect lights, buttons, sensors and motors safely'], ['يخلي البرنامج ياخد قرار من قراءة حساس', 'Make the program decide from a sensor reading'], ['يبني روبوت ويختبره ويحسّنه', 'Build, test and improve a robot'], ['يدرّب نموذج ذكاء اصطناعي بسيط ويعرف بيغلط إمتى', 'Train a simple AI model and know when it is wrong']],
    needs: [['يقرا تعليمات قصيرة', 'Can read short instructions']],
    projects: [['عربية نوفا', 'Nova car'], ['بيت ذكي', 'Smart home'], ['تقاطع ذكي', 'Smart crossing'], ['العربية المستكشفة', 'Explorer car'], ['محطة الطقس', 'Weather station'], ['العربية اللي بتشوف', 'The car that sees']],
    faq: [NEW_HERE, NO_COMPUTER, [['بياخد المشروع معاه البيت؟', 'Do they take the project home?'], ['اسأل الفرع عن نظام القطع في المستوى بتاعه.', 'Ask the branch how the parts work in their level.']], MISSED],
  },
  {
    track: 'novaengineer',
    summary: ['من البلوكات للكود الحقيقي. بيكتب C++ وPython، ويبني روبوتات وأنظمة ذكية، ويشرح قراراته زي المهندس.', 'From blocks to real code. They write C++ and Python, build robots and smart systems, and explain their choices like an engineer.'],
    outcomes: [['يكتب برامج بـ C++ وPython', 'Write programs in C++ and Python'], ['يستخدم Arduino والحساسات والموتورات', 'Use Arduino, sensors and motors'], ['ينظم الكود بالدوال ويصلّح أخطاءه', 'Organise code with functions and fix its errors'], ['يبني روبوت بيتحرك لوحده', 'Build a robot that moves by itself'], ['يوثّق مشروعه ويعرضه', 'Document and present a project']],
    needs: [['يعرف يكتب على الكيبورد حروف إنجليزي', 'Can type English letters on a keyboard']],
    projects: [['نظام إضاءة ذكي', 'Smart lighting'], ['جهاز إنذار', 'Alarm'], ['أول روبوت', 'First robot'], ['عربية بتتساق من الموبايل', 'Phone-driven car'], ['برنامج منظم من الصفر', 'A well-organised program'], ['روبوت ذاتي الحركة', 'Self-driving robot']],
    faq: [NEW_HERE, NO_COMPUTER, MISSED],
  },
  {
    track: 'novapro',
    summary: ['شغل متقدم في الروبوتات وإنترنت الأشياء والذكاء الاصطناعي والبرمجيات. الطالب بيطلع بمنتجات وملف أعمال يساعدوه يختار دراسته.', 'Advanced work in robotics, IoT, AI and software. The student leaves with products and a portfolio that help choose what to study.'],
    outcomes: [['يبني مشروع متقدم في كل مجال', 'Build an advanced project in each field'], ['يستخدم Git ويشتغل في فريق على منتج', 'Use Git and work in a team on a product'], ['يختبر شغله ويوثّقه', 'Test and document the work'], ['يفهم مخاطر الذكاء الاصطناعي والخصوصية', 'Understand AI risks and privacy'], ['يعرض منتجه ويدافع عن قراراته', 'Present a product and defend the choices']],
    needs: [['أساس برمجة. لو لسه مبتدئ، الاختبار بيحدد يبدأ منين', 'Programming basics. A beginner takes the test to know where to start']],
    projects: [['روبوت متقدم', 'Advanced robot'], ['نظام متصل', 'Connected system'], ['نموذج بيشوف أو بيحلل بيانات', 'A model that sees or reads data'], ['تطبيق كامل', 'Full application'], ['مشروع متقدم من اختيار الجروب', 'An advanced project the group picks'], ['منتج جماعي', 'Team product']],
    faq: [[['بيساعد في الجامعة؟', 'Does it help for university?'], ['بيطلع بملف أعمال ومشاريع شغالة يقدر يعرضها.', 'They leave with a portfolio and working projects to show.']], MISSED],
  },
]

/** The draft of this track over an empty page, or null (no draft was written for it). */
export function novaPage(trackName: string, levelIds: string[], page: CoursePage): CoursePage | null {
  const d = DRAFTS.find((x) => trackIs(trackName, x.track))
  if (!d) return null
  const bi = ([ar, en]: Bi) => ({ ar, en })
  return {
    ...page, summaryAr: d.summary[0], summaryEn: d.summary[1],
    sections: {
      ...page.sections, outcomes: { items: d.outcomes.map(bi) }, requirements: { items: d.needs.map(bi) },
      levelProjects: { items: d.projects.slice(0, levelIds.length).map((p, i) => ({ levelId: levelIds[i], title: bi(p), text: { ar: '', en: '' } })) },
      faq: { items: d.faq.map(([q, a]) => ({ q: bi(q), a: bi(a) })) },
    },
  }
}
/** Nothing written yet: only then the ready draft is offered. */
export const pageIsEmpty = (p: CoursePage) => !p.summaryAr && !p.summaryEn && !p.sections.outcomes?.items?.length && !p.sections.faq?.items?.length
