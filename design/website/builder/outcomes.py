# Owner 11/12 (S838): «هيطلع بإيه؟» — on every programme page, the real product the student makes at the end of EACH level.
# Source of truth: D:/TechNova-Curriculum/03-standards/program-architecture.md §4 (fixed by the owner). When it changes, change LEVELS here.
# Photos / short videos of real student work come later (with the parents' consent): until then the card says so, nothing invented.
# Nova Launch has no fixed levels (cohorts on demand) → no section. Runs on the folder given (default «site»); safe to run twice.
import glob,sys
SITE=sys.argv[1] if len(sys.argv)>1 else 'site'
LEVELS={
 'explorers':[('أنماط وأوامر','طريق كنز'),('أول برنامج','قصة متحركة'),('التكرار والأحداث','لعبة بسيطة'),('دوائر وطاقة','جهاز مضيء'),('micro:bit','جهاز تفاعلي'),
              ('حساسات وشروط','مقياس ذكي'),('الآلة بتتعلم','لعبة تصنيف'),('تصميم جهاز مفيد','نموذج جهاز'),('مشروع التخرج','لعبة أو جهاز من اختياره')],
 'builders':[('Arduino والإشارات','حارس الشعاب'),('الحساسات','بيت ذكي'),('الموتورات','عربية روبوت'),('تفادي العوائق','روبوت بحث'),('المتغيرات والبيانات','محطة قياس'),
             ('AI والبيانات','نموذج يتعرف على الصور'),('تتبع خط وتحديات','روبوت مسابقات'),('Tinkercad وتصميم','جسم روبوت من تصميمه'),('اختراع التخرج','حل لمشكلة حقيقية')],
 'engineer':[('Arduino وC++','نظام إضاءة ذكي'),('حساسات وموتورات','جهاز إنذار'),('روبوت وأتمتة','روبوت بسيط'),('ESP32 ولاسلكي','عربية بالموبايل'),('دوال ومصفوفات','برنامج منظم'),
             ('تتبع وحركة ذاتية','روبوت ذاتي'),('Python','لعبة أو أداة'),('بيانات وتطبيقات','تطبيق بيانات'),('Software','تطبيق ويب'),('IoT','جهاز بيتحكم فيه من النت'),
             ('AI','برنامج يتعرف على الصور'),('مشروع التخرج','نظام أو روبوت متكامل')],
 'innovators-foundation':[('Python','برنامج أو لعبة'),('ESP32 أو Arduino','جهاز بيحس ويستجيب'),('روبوت أو IoT، وGit','نظام شغال')],
 'nova-innovators':[('Robotics تطبيقي','روبوت متقدم'),('IoT متقدم','نظام متصل'),('AI تطبيقي','نموذج رؤية أو بيانات'),('Software كامل','تطبيق'),('Robotics أو AI متقدم','مشروع متقدم'),
                    ('منتج جماعي','منتج أولي'),('وحدات قصيرة','مشروع مصغر'),('Portfolio','ملف أعمال'),('مشروع التخرج','منتج فردي أو جماعي')],
}
CSS=('<style>/*LV*/.lvo{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;counter-reset:lv}'
     '.lvo>div{position:relative;padding:14px 14px 14px 12px;border-radius:16px;background:var(--card);border:1px solid var(--line);display:flex;flex-direction:column;gap:4px;min-width:0}'
     '.lvo>div::before{counter-increment:lv;content:"المستوى " counter(lv);font-size:12px;font-weight:700;color:var(--edu);background:var(--eduBg);align-self:flex-start;padding:2px 10px;border-radius:999px;margin-bottom:4px}'
     '.lvo b{font-size:17px;line-height:1.4}.lvo small{font-size:13px;opacity:.75;line-height:1.5}'
     '.lvo>div.last{border-color:var(--edu);box-shadow:0 0 0 1px var(--edu) inset}'
     '@media (max-width:900px){.lvo{grid-template-columns:repeat(2,minmax(0,1fr))}}@media (max-width:420px){.lvo b{font-size:15.5px}}</style>')
n=0
for key,levels in LEVELS.items():
    p=f'{SITE}/program-{key}.html'
    h=open(p,encoding='utf-8').read()
    if '/*LV*/' in h: continue
    cards=''.join(f'<div{" class=\"last\"" if i==len(levels)-1 else ""}><b>{prod}</b><small>{topic}</small></div>' for i,(topic,prod) in enumerate(levels))
    block=('<div id="levels"><p class="kick t-edu">مستوى بمستوى</p><h2 class="h2" style="margin-bottom:8px">هيطلع بإيه من كل مستوى؟</h2>'
           f'<p class="muted" style="margin:0 0 14px;line-height:1.8">كل مستوى 12 حصة، وفي آخره حاجة حقيقية بيعملها بإيده. دي الـ {len(levels)} منتجات بتوع البرنامج بالترتيب:</p>'
           f'<div class="lvo">{cards}</div>'
           '<p class="muted" style="font-size:14px;margin:12px 0 0">صور وفيديوهات من شغل طلابنا في كل مستوى هتتضاف هنا قريبًا.</p></div>\n')
    mark='<div><p class="kick t-edu">شكل الحصة</p>'
    assert h.count(mark)==1, (p,'lesson-shape block not found')
    h=h.replace(mark,block+mark,1).replace('</head>',CSS+'</head>',1)
    open(p,'w',encoding='utf-8',newline='\n').write(h); n+=1
print('outcomes:',n,'programme pages')
