# Owner 10/12 (2): professional chip names + destinations, learning-modes section, org services section, ?mode preselect.
import re
KCH2=[('التعلّم في الفرع','places.html#map'),('شركائنا','places.html#partners'),('الحصص المباشرة أونلاين','education.html#online'),('الحصص الخاصة','education.html#private'),('الكورسات المسجّلة','education.html#recorded'),('المعسكرات والورش','education.html#camps'),('فرق المسابقات','wins.html')]
OCH2=[('برامج التدريب داخل مؤسستك','solutions.html#training'),('TechNova Inside','solutions.html#inside'),('تجهيز معامل STEM','solutions.html#labs'),('تأهيل واعتماد المدرّسين','solutions.html#teachers'),('التجارب التفاعلية','solutions.html#experiences'),('تطوير الأنظمة والتطبيقات','solutions.html#software'),('حلول مخصّصة','#C')]
def chips2(items):
    return '<div class="chp">'+''.join(('<a href="#" class="reqb" data-g="استشارة · '+t+'">'+t+'</a>') if h=='#C' else f'<a href="{h}">{t}</a>' for t,h in items)+'</div>'
M_CSS=r'''
.mdg{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.mdc{display:flex;flex-direction:column;gap:10px;padding:24px;border-radius:22px;scroll-margin-top:90px}
.mdc .ic{font-size:28px}.mdc h3{margin:0;font-size:21px}.mdc ul{margin:0;padding-inline-start:18px;display:grid;gap:4px}.mdc .row{margin-top:auto;padding-top:6px}
.svg2{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.svg2 .mdc{scroll-margin-top:90px}
[id]{scroll-margin-top:90px}
@container (max-width:860px){.mdg,.svg2{grid-template-columns:1fr}}
'''
MODES_SEC='''<section class="sec" id="modes"><div class="wrap"><p class="kick t-edu">طرق التعلّم</p><h2 class="h2" style="margin-bottom:8px">اختار الطريقة اللي تناسب ابنك</h2><p class="lead muted" style="margin-bottom:22px">نفس المنهج والمتابعة في كل الطرق. والحجز كله من الموقع.</p>
<div class="mdg">
<div class="card mdc" id="online"><span class="ic">💻</span><h3>الحصص المباشرة أونلاين</h3><span class="muted">حصة لايف مع مدرّب في جروب صغير، من البيت.</span><ul class="muted"><li>نفس المستويات والمشاريع</li><li>تقرير بعد كل حصة</li><li>محتاج لابتوب وإنترنت</li></ul><div class="row"><a href="register.html?mode=online" class="btn b-navy">احجز أونلاين</a></div></div>
<div class="card mdc" id="private"><span class="ic">👤</span><h3>الحصص الخاصة</h3><span class="muted">One-to-One: مدرّب لابنك لوحده، في الفرع أو أونلاين، وبالمواعيد اللي تناسبك.</span><ul class="muted"><li>سرعة على قد ابنك</li><li>مناسبة للتقوية أو التحضير لمسابقة</li><li>المواعيد بتتحدد معاك</li></ul><div class="row"><a href="register.html?mode=private" class="btn b-navy">احجز حصص خاصة</a></div></div>
<div class="card mdc" id="recorded"><span class="ic">🎬</span><h3>الكورسات المسجّلة</h3><span class="muted">يتعلم بسرعته في أي وقت، وبيفتح على طول بعد الدفع.</span><ul class="muted"><li>فيديوهات محمية وأنشطة تفاعلية</li><li>شهادة بعد الاختبار النهائي</li><li>مفيش جروب ولا مواعيد</li></ul><div class="row"><a href="register.html?mode=recorded" class="btn b-navy">اشترك وابدأ</a></div></div>
</div></div></section>'''
SERV=[('training','🏫','برامج التدريب داخل مؤسستك','مدرّبينا بيدرّسوا طلابكم أو أعضاءكم عندكم، بمنهجنا ومتابعتنا وتقاريرنا.'),
('inside','🧩','TechNova Inside','النظام والمنهج والكيت وتدريب المدرّب، بترخيص، علشان تشغّلوا برنامج تكنولوجيا باسمكم.'),
('labs','🔬','تجهيز معامل STEM','نصمّم ونجهّز معمل التكنولوجيا: الأجهزة والكيتات والمنهج وخطة التشغيل.'),
('teachers','🎓','تأهيل واعتماد المدرّسين','تدريب مدرّسينكم على المنهج والأدوات، وشهادة اعتماد من TechNova.'),
('experiences','✨','التجارب التفاعلية','تجارب تكنولوجيا لضيوفكم أو زواركم: حلبة روبوتات، لعبة برمجة على شاشة لمس، وNova بيتكلم.'),
('software','💡','تطوير الأنظمة والتطبيقات','أنظمة إدارة ومواقع وتطبيقات على مقاس شغلكم، مع اشتراك صيانة.')]
SERV_SEC='<section class="sec" id="services"><div class="wrap"><p class="kick t-sol">خدماتنا</p><h2 class="h2" style="margin-bottom:8px">حلول تكنولوجيا متكاملة لمؤسستك</h2><p class="lead muted" style="margin-bottom:22px">اختار اللي محتاجه، أو احكيلنا وإحنا نقترح.</p><div class="svg2">'+''.join(f'<div class="card mdc" id="{i}"><span class="ic">{e}</span><h3>{t}</h3><span class="muted">{d}</span><div class="row"><a href="#" class="reqb btn b-navy" data-g="استشارة · {t}">اطلب استشارة</a></div></div>' for i,e,t,d in SERV)+'</div></div></section>'
HASH_JS=r'''
if(location.hash.length>1){[350,900,1700].forEach(function(ms){setTimeout(function(){var t=document.getElementById(decodeURIComponent(location.hash.slice(1)));if(t&&Math.abs(t.getBoundingClientRect().top)>120){document.documentElement.style.scrollBehavior='auto';t.scrollIntoView();document.documentElement.style.scrollBehavior='';}},ms);});}
'''
def post2(h,page):
    if 'J2_ON' in h: return h
    h=h.replace('</style>','/*J2_ON*/'+M_CSS+'</style>',1)
    h=re.sub(r'<div class="chp">(?:(?!</div>).)*?في الفرع.*?</div>',lambda m:chips2(KCH2),h,count=1,flags=re.S)
    h=re.sub(r'<div class="chp">(?:(?!</div>).)*?برامج تدريب عندكم.*?</div>',lambda m:chips2(OCH2),h,count=1,flags=re.S)
    if page=='places':
        h=h.replace('<section class="sec alt"><div class="wrap"><p class="kick t-edu">الأماكن الشريكة</p>','<section class="sec alt" id="partners"><div class="wrap"><p class="kick t-edu">شركائنا</p>',1)
    if page=='education':
        i=h.find('الحصة مش بتخلص في الفصل'); j=h.rfind('<section',0,i); assert i>0 and j>0
        h=h[:j]+MODES_SEC+h[j:]
        i=h.find('الإجازة أحلى بمشروع جديد'); j=h.rfind('<section class="sec alt"',0,i); assert j>0
        h=h[:j]+'<section class="sec alt" id="camps"'+h[j+len('<section class="sec alt"'):]
    if page=='solutions':
        i=h.find('id="products"'); j=h.rfind('<section',0,i); assert j>0
        h=h[:j]+SERV_SEC+h[j:]
    h=h.replace('</script>\n</body>',HASH_JS+'</script>\n</body>',1)
    return h

# Owner 10/12 (3) «جربه»: home sections re-ordered (10 sections).
H_CSS=r'''
.wy{display:grid;grid-template-columns:repeat(6,1fr);gap:12px}.wy a{display:flex;flex-direction:column;gap:6px;padding:18px 16px;border-radius:18px;text-decoration:none;color:inherit;background:var(--card);border:1px solid rgba(56,213,236,.22);transition:transform .2s,border-color .2s}
.wy a:hover{transform:translateY(-3px);border-color:#38D5EC}.wy .ic{font-size:26px}.wy b{font-size:17px}.wy span{font-size:14px;opacity:.8;line-height:1.6}.wy i{font-style:normal;margin-top:auto;padding-top:6px;color:#38D5EC;font-weight:700;font-size:14px}
.sv7{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:22px}.sv7 a{display:flex;gap:10px;align-items:center;padding:16px;border-radius:16px;text-decoration:none;color:#fff;background:rgba(139,151,255,.1);border:1px solid rgba(139,151,255,.28);font-weight:700}
.sv7 a:hover{border-color:#8B97FF}.sv7 .ic{font-size:22px}
@container (max-width:1100px){.wy{grid-template-columns:repeat(3,1fr)}.sv7{grid-template-columns:repeat(2,1fr)}}
@container (max-width:600px){.wy{grid-template-columns:1fr 1fr}.wy a{padding:14px 12px}.sv7{grid-template-columns:1fr}}
'''
WAYS=[('🏫','التعلّم في الفرع','جروبات صغيرة في فرعنا','register.html?mode=branch','احجز'),
('🤝','شركائنا','نفس المنهج في مكان قريب منك','register.html?mode=partner','احجز'),
('💻','أونلاين مباشر','حصة لايف من البيت','register.html?mode=online','احجز'),
('👤','الحصص الخاصة','مدرّب لابنك لوحده','register.html?mode=private','احجز'),
('🎬','الكورسات المسجّلة','بسرعته وفي أي وقت','register.html?mode=recorded','اشترك'),
('⛺','المعسكرات والورش','في الإجازات','education.html#camps','شوف المواعيد')]
WAYS_SEC='<section id="modes" class="sec"><div class="wrap"><p class="kick t-edu">طرق التعلّم</p><h2 class="h2" style="margin-bottom:8px">اختار الطريقة <span class="hl">اللي تناسبكم</span></h2><p class="lead muted" style="margin-bottom:22px">نفس المنهج والمتابعة في كل طريقة، والحجز كله من الموقع.</p><div class="wy">'+''.join(f'<a href="{h}"><span class="ic">{e}</span><b>{t}</b><span>{d}</span><i>{c} ←</i></a>' for e,t,d,h,c in WAYS)+'</div></div></section>'
SV7=[('🏫','برامج التدريب داخل مؤسستك','training'),('🧩','TechNova Inside','inside'),('🔬','تجهيز معامل STEM','labs'),('🎓','تأهيل واعتماد المدرّسين','teachers'),('✨','التجارب التفاعلية','experiences'),('💡','تطوير الأنظمة والتطبيقات','software')]
def orgs_sec(labs):
    return ('<section id="biz" class="sec band"><div class="wrap"><p class="kick t-sol">للمدارس والجهات</p><h2 class="h2" style="margin-bottom:8px">حلول تكنولوجيا متكاملة لمؤسستك</h2>'
     '<p class="lead muted">برامج تدريب، ومناهج وأنظمة جاهزة، وتجارب تفاعلية، وحلول مصمَّمة خصيصًا لاحتياجاتك.</p><div class="sv7">'
     +''.join(f'<a href="solutions.html#{i}"><span class="ic">{e}</span>{t}</a>' for e,t,i in SV7)
     +'<a href="#" class="reqb" data-g="استشارة · حلول مخصّصة"><span class="ic">🛠️</span>حلول مخصّصة</a><a href="solutions.html" style="background:transparent;border-style:dashed"><span class="ic">←</span>شوف كل الحلول</a></div>'
     '<div class="row" style="margin-top:22px"><a href="#" class="reqb btn" data-g="استشارة" style="background:#8B97FF;color:#0B1240">اطلب استشارة مجانية</a></div>'
     +labs+'</div></section>')
def home_order(h):
    if 'id="modes"' in h: return h
    h=h.replace('</style>','/*J3*/'+H_CSS+'</style>',1)
    i=h.find('<template id="tpl">')
    S={}
    for sid in ['hero','doors','numbers','finder','groups','projects','wins','gift','team','biz','ai','news','faq','contact']:
        m=re.search(r'<section[^>]*id="'+sid+'"',h[i:]); a=i+m.start(); e=h.find('</section>',a)+10
        S[sid]=(a,e)
    start=S['hero'][1]; end=S['contact'][1]
    mq=re.search(r'<div class="marq".*?</div>\s*</div>',h[start:S['doors'][0]],re.S)
    marq=mq.group(0) if mq else ''
    g=lambda k:h[S[k][0]:S[k][1]]
    lm=re.search(r'<a class="labs".*?</a>',g('doors'),re.S); labs=lm.group(0) if lm else ''
    fin=g('finder')
    fin=fin.replace('<p class="kick t-edu">اكتشف مسار ابنك</p>','<p class="kick t-edu">البرامج حسب السن</p>')
    fin=fin.replace('اختار السن وهنرشّحلك البرنامج المناسب. وعشان نحدد المستوى بالظبط، فيه اختبار قصير من البيت.','6 برامج من 4 سنين للجامعة. اختار السن وشوف البرنامج، والمستوى بيتحدد وإنت بتسجّل.')
    fin=fin.replace('<a href="register.html" class="btn b-out">احجز مكان</a>','')
    fin=fin.replace('<a href="register.html" class="btn b-out">سجّل الآن</a>','<a href="register.html" class="btn" style="background:#38D5EC;color:#062033">سجّل الآن</a>')
    def cls(sec,c):
        return re.sub(r'class="sec(?: alt)?"','class="'+c+'"',sec,count=1)
    body=(marq+'\n'+WAYS_SEC+'\n'+cls(fin,'sec alt')+'\n'+cls(g('projects'),'sec')+'\n'+cls(g('wins'),'sec')+'\n'+cls(g('team'),'sec alt')+'\n'
          +orgs_sec(labs)+'\n'+cls(g('gift'),'sec')+'\n'+cls(g('news'),'sec alt')+'\n'+cls(g('faq'),'sec')+'\n'+cls(g('contact'),'sec alt'))
    h=h[:start]+'\n'+body+h[end:]
    h=h.replace('href="#doors"','href="#modes"').replace('href="#groups"','href="register.html"').replace('href="#ai"','href="education.html#ai2"')
    for k in ['id="numbers"','id="groups"','id="ai"','id="doors"']: assert k not in h,k
    return h
_p2=post2
def post2(h,page):
    h=_p2(h,page)
    return home_order(h) if page=='index' else h
_p3=post2
def post2(h,page):
    h=_p3(h,page)
    for a,b in [('index.html#ai"','education.html#ai2"'),('index.html#groups"','register.html"'),('index.html#doors"','index.html#modes"'),('index.html#numbers"','index.html"')]:
        h=h.replace('href="'+a,'href="'+b)
    return h

# Owner 10/12 (4): «سلّم البرامج» instead of the age finder; team section removed.
exec(re.search(r'PROGS=\[.*?\n\]',open('programs.py',encoding='utf-8').read(),re.S).group(0))
L_CSS=r'''
.lad{position:relative;display:grid;grid-template-columns:repeat(6,1fr);gap:14px;margin-top:26px}
.lad:before{content:"";position:absolute;top:150px;inset-inline:6%;height:3px;background:linear-gradient(to left,#38D5EC,#8B97FF);opacity:.5;border-radius:3px}
.lad .st{position:relative;display:flex;flex-direction:column;border-radius:20px;overflow:hidden;background:var(--card);border:1px solid rgba(56,213,236,.2);text-decoration:none;color:inherit;transition:transform .2s,border-color .2s}
.lad .st:hover{transform:translateY(-4px);border-color:#38D5EC}
.lad .st img{width:100%;aspect-ratio:4/3;object-fit:cover;display:block}
.lad .n{position:absolute;top:136px;inset-inline-start:14px;width:30px;height:30px;border-radius:50%;background:#38D5EC;color:#062033;display:grid;place-items:center;font-weight:800;font-size:15px;box-shadow:0 0 0 4px var(--card)}
.lad .in{display:flex;flex-direction:column;gap:6px;padding:20px 14px 16px;flex:1}
.lad .ag{align-self:flex-start;font-size:13px;font-weight:700;padding:3px 10px;border-radius:999px;background:rgba(56,213,236,.14);color:#38D5EC}
.lad b{font-size:18px}.lad p{margin:0;font-size:14px;line-height:1.65;opacity:.85}
.lad .pj{margin-top:auto;padding-top:8px;font-size:13.5px;line-height:1.6;border-top:1px dashed rgba(255,255,255,.15)}.lad .pj span{opacity:.7}
.lad .in>i{display:block;width:auto;white-space:nowrap;align-self:flex-start;font-style:normal;color:#38D5EC;font-weight:700;font-size:14px;margin-top:6px}
.ladf{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-top:26px}.ladf span{opacity:.8}
@container (max-width:1100px){.lad{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:10px}.lad .st{flex:0 0 250px;scroll-snap-align:start}.lad:before{display:none}}
'''
def ladder():
    cards=''.join(f'<a class="st" href="program-{p["s"]}.html"><img src="assets/{p["img"]}" alt="" loading="lazy"><span class="n">{k}</span><div class="in"><span class="ag">{p["a"]}</span><b class="en">{p["n"]}</b><p>{p["one"]}</p><div class="pj"><span>المشروع: </span>{p["proj"]}</div><i>تفاصيل البرنامج ←</i></div></a>' for k,p in enumerate(PROGS,1))
    return ('<section id="finder" class="sec alt"><div class="wrap"><p class="kick t-edu">البرامج حسب السن</p><h2 class="h2" style="margin-bottom:8px">طريق واحد <span class="hl">من 4 سنين للجامعة</span></h2>'
            '<p class="lead muted">كل برنامج بيبني على اللي قبله، وكل مستوى بيخلص بمشروع حقيقي.</p><div class="lad">'+cards+'</div>'
            '<div class="ladf"><a href="register.html" class="btn" style="background:#38D5EC;color:#062033">سجّل الآن</a><span>مش عارف تختار؟ Nova هيحدد البرنامج والمستوى وإنت بتسجّل.</span></div></div></section>')
_p4=post2
def post2(h,page):
    h=_p4(h,page)
    if page=='index' and 'class="lad"' not in h:
        h=h.replace('</style>','/*J4*/'+L_CSS+'</style>',1)
        a=h.find('<section id="finder"'); e=h.find('</section>',a)+10; h=h[:a]+ladder()+h[e:]
        a=h.find('<section id="team"'); e=h.find('</section>',a)+10; assert a>0; h=h[:a]+h[e:]
        h=re.sub(r'class="sec alt"(?=><div class="wrap">\s*<div class="nvs" data-nova="comp)','class="sec"',h)
    h=h.replace('href="index.html#team"','href="index.html#contact"').replace('href="#team"','href="#contact"')
    return h

# Owner 10/12 (5): ladder extras — age box highlight, tool chips, visible path.
TOOLS={'explorers':['كروت البرمجة','روبوتات صغيرة'],'builders':['Scratch','روبوتات'],'engineer':['Arduino','إلكترونيات'],
       'innovators-foundation':['Python','Web'],'nova-innovators':['AI','تطبيقات'],'nova-launch':['Git','مشروع تخرج']}
L2_CSS=r'''
.lage{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:18px;padding:12px 16px;border-radius:16px;background:rgba(56,213,236,.08);border:1px solid rgba(56,213,236,.25);width:fit-content;max-width:100%}
.lage label{font-weight:700}.lage input{width:84px;min-height:44px;padding:6px 10px;border-radius:12px;border:1px solid rgba(56,213,236,.4);background:#061A2E;color:#fff;font-size:18px;text-align:center}
.lage output{font-size:14px;color:#38D5EC;font-weight:700}
.lpath{position:relative;display:grid;grid-template-columns:repeat(6,1fr);gap:14px;margin-top:26px}
.lpath:before{content:"";position:absolute;top:50%;inset-inline:8%;border-top:3px dotted rgba(56,213,236,.55);transform:translateY(-50%)}
.lpath span{position:relative;justify-self:center;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-weight:800;background:#0A2A44;color:#38D5EC;border:2px solid #38D5EC;transition:all .25s}
.lpath span.hit{background:#38D5EC;color:#062033;transform:scale(1.15);box-shadow:0 0 0 6px rgba(56,213,236,.2)}
.lpath:after{content:"←";position:absolute;inset-inline-end:2%;top:50%;transform:translateY(-55%);color:#38D5EC;font-weight:800}
.lad{margin-top:12px}.lad:before{display:none}.lad .n{display:none}
.lad .tl{display:flex;gap:6px;flex-wrap:wrap}.lad .tl em{font-style:normal;font-size:12.5px;font-weight:700;padding:2px 9px;border-radius:999px;background:rgba(139,151,255,.14);color:#C9CEFF;border:1px solid rgba(139,151,255,.3)}
.lad .st.hit{border-color:#38D5EC;box-shadow:0 0 0 3px rgba(56,213,236,.35);transform:translateY(-4px)}
.lad .st .fit{display:none;z-index:2;position:absolute;top:10px;inset-inline-start:10px;padding:4px 10px;border-radius:999px;background:#38D5EC;color:#062033;font-weight:800;font-size:13px}
.lad .st.hit .fit{display:block}.lad.dim .st:not(.hit){opacity:.55}
@container (max-width:1100px){.lpath{display:none}.lad .n{display:grid}}
'''
LAD_JS=r'''
document.addEventListener('input',function(ev){var t=ev.target;if(!t||t.id!=='lagein')return;var a=parseInt(t.value,10),o=document.getElementById('lageout'),R=[[4,6],[7,9],[10,12],[13,15],[16,18],[19,99]],k=-1;
if(a>=4)R.forEach(function(r,i){if(a>=r[0]&&a<=r[1])k=i});
var cs=document.querySelectorAll('.lad .st'),ps=document.querySelectorAll('.lpath span'),L=document.querySelector('.lad');
cs.forEach(function(c,i){c.classList.toggle('hit',i===k)});ps.forEach(function(p,i){p.classList.toggle('hit',i===k)});if(L)L.classList.toggle('dim',k>=0);
if(o)o.textContent=!t.value?'':(a>0&&a<4?'برامجنا بتبدأ من 4 سنين.':(k>=0?'البرنامج المناسب: '+cs[k].querySelector('b').textContent:''));
if(k>=0&&L&&L.scrollWidth>L.clientWidth+4){var c=cs[k],lr=L.getBoundingClientRect(),cr=c.getBoundingClientRect();L.scrollBy({left:(cr.left+cr.width/2)-(lr.left+lr.width/2)});}});
'''
_p5=post2
def post2(h,page):
    h=_p5(h,page)
    if page=='index' and 'id="lagein"' not in h:
        h=h.replace('</style>','/*J5*/'+L2_CSS+'</style>',1)
        h=h.replace('<div class="lad">','<div class="lage"><label for="lagein">ابنك عنده كام سنة؟</label><input id="lagein" type="number" inputmode="numeric" min="3" max="30" placeholder="السن"><output id="lageout" aria-live="polite"></output></div>'
                    '<div class="lpath" aria-hidden="true">'+''.join(f'<span>{k}</span>' for k in range(1,7))+'</div><div class="lad">',1)
        for p in PROGS:
            h=h.replace(f'<a class="st" href="program-{p["s"]}.html"><img',f'<a class="st" href="program-{p["s"]}.html"><span class="fit">مناسب لابنك</span><img',1)
            h=h.replace(f'<b class="en">{p["n"]}</b><p>',f'<b class="en">{p["n"]}</b><div class="tl">'+''.join(f'<em>{x}</em>' for x in TOOLS[p['s']])+'</div><p>',1)
        i=h.rfind('</script>',0,h.rfind('</body>')); h=h[:i]+LAD_JS+HASH_JS+h[i:]
    return h

# Owner 10/12 (6): ladder — «هيتعلم إيه؟» opens in the card, sign-up per program, reassurance line («تقييم» not «اختبار»).
L3_CSS=r'''
.lad .st{cursor:default}.lad .st>img{cursor:pointer}
.lad details{font-size:14px;border-radius:12px;background:rgba(56,213,236,.06);border:1px solid rgba(56,213,236,.18)}
.lad summary{cursor:pointer;padding:8px 12px;font-weight:700;color:#38D5EC;list-style:none}.lad summary::-webkit-details-marker{display:none}
.lad summary:after{content:" ▾"}.lad details[open] summary:after{content:" ▴"}
.lad details ul{margin:0;padding:0 12px 10px;list-style:none;display:grid;gap:7px}.lad details li b{display:block;font-size:14px}.lad details li span{font-size:13px;opacity:.75;line-height:1.55}
.lad .acts{display:flex;flex-direction:column;gap:8px;margin-top:auto;padding-top:10px}
.lad .acts .go{display:flex;justify-content:center;align-items:center;min-height:42px;border-radius:12px;background:#38D5EC;color:#062033;font-weight:800;font-size:14.5px;text-decoration:none;text-align:center;padding:6px 10px}
.lad .acts .dt{color:#38D5EC;font-weight:700;font-size:14px;text-decoration:none;text-align:center}
.lad .pj{margin-top:0}
.lsure{display:flex;gap:10px;align-items:flex-start;margin-top:14px;padding:12px 16px;border-radius:14px;background:rgba(139,151,255,.08);border:1px solid rgba(139,151,255,.25);max-width:720px;line-height:1.7}
.lsure b{color:#C9CEFF}
'''
def lad_more(h):
    if 'class="lsure"' in h: return h
    h=h.replace('</style>','/*J6*/'+L3_CSS+'</style>',1)
    for p in PROGS:
        s=p['s']; a=h.find(f'<a class="st" href="program-{s}.html">'); assert a>0,s
        e=h.find('</a>',h.find('<i>تفاصيل البرنامج ←</i>',a))+4
        c=h[a:e]
        c=c.replace(f'<a class="st" href="program-{s}.html">','<div class="st">',1)
        c=c.replace('<img ',f'<img onclick="location.href=\'program-{s}.html\'" ',1)
        learn='<details><summary>هيتعلم إيه؟</summary><ul>'+''.join(f'<li><b>{t}</b><span>{d}</span></li>' for t,d in p['learn'])+'</ul></details>'
        c=c.replace('<div class="pj">',learn+'<div class="pj">',1)
        c=c.replace('<i>تفاصيل البرنامج ←</i></div></a>',f'<div class="acts"><a class="go" href="register.html?program={s}">سجّل في {p["n"]}</a><a class="dt" href="program-{s}.html">تفاصيل البرنامج ←</a></div></div></div>')
        h=h[:a]+c+h[e:]
    h=h.replace('<p class="lead muted">كل برنامج بيبني على اللي قبله، وكل مستوى بيخلص بمشروع حقيقي.</p>',
      '<p class="lead muted">كل برنامج بيبني على اللي قبله، وكل مستوى بيخلص بمشروع حقيقي.</p><div class="lsure"><span>💡</span><span><b>أول مرة؟</b> مش لازم يبدأ من الأول. هيبدأ من برنامج سنّه، والمستوى بيتحدد بتقييم بسيط وإنت بتسجّل.</span></div>',1)
    h=h.replace('مش عارف تختار؟ Nova هيحدد البرنامج والمستوى وإنت بتسجّل.','مش عارف تختار؟ Nova هيساعدك تحدد البرنامج والمستوى وإنت بتسجّل.')
    assert h.count('<details><summary>هيتعلم إيه؟')==6 and 'class="lsure"' in h
    return h
_p6=post2
def post2(h,page):
    h=_p6(h,page)
    return lad_more(h) if page=='index' else h
_p7=post2
def post2(h,page):
    h=_p7(h,page)
    return h.replace('نعمل اختبار تحديد مستوى','نعمل تقييم بسيط للمستوى').replace('aria-label="اختبار المسار"','aria-label="تحديد المسار"')

# Owner 10/12 (7): one «TechNova Media» section replaces projects + wins + news.
MED=[('v','class','in','لقطات من جوه الحصة','من غير تمثيل ولا تحضير','2026-10'),
('v','sensor','proj','طالبين (12 و13 سنة) بيشرحوا حساس الضوء','توصيل الحساس بالـ Arduino والكود سطر سطر','2026-10'),
('i','assets/v3-comp-stage.jpg','comp','فريقنا على مسرح Fibonacci','الإسكندرية · يوليو 2026',''),
('v','ai1','ai','«AI ببساطة» · لو الـ AI اختفى؟','الحلقة 1','2026-10'),
('i','assets/v3-arduino-girl.jpg','proj','دايرة Arduino','من مستوى Engineer',''),
('v','why','ours','ليه اسمنا TechNova؟','حكاية الاسم','2026-10'),
('v','ai2','ai','«AI ببساطة» · الـ AI بيفكر إزاي؟','الحلقة 2','2026-11'),
('i','assets/v3-girls-car.jpg','in','تركيب وتوصيل','جوه الحصة',''),
('v','prog','ours','البرمجة مش كود','البرمجة بتحصل في الدماغ الأول','2026-10'),
('i','assets/v3-comp-medals.jpg','comp','شهادات وميداليات','Fibonacci · يوليو 2026',''),
('v','ai3','ai','«AI ببساطة» · ChatGPT بيكتب إزاي؟','الحلقة 3','2026-11'),
('v','kero','ours','ابنك مش محتاج موهبة… محتاج بداية','من المؤسس','2026-10'),
('i','assets/v3-scratch.jpg','in','برمجة بالبلوكات','مستوى Builders',''),
('v','ai4','ai','«AI ببساطة» · ليه الـ AI بيغلط بثقة؟','الحلقة 4','2026-11'),
('i','assets/v3-comp-sumo.jpg','comp','حلبة الروبوتات','Fibonacci · يوليو 2026',''),
('v','ai0','ai','«AI ببساطة» · المقدمة','ليه عملنا السلسلة','2026-10'),
('n','assets/v3-class.jpg','news','مجموعات جديدة للبرمجة والروبوتكس','التسجيل مفتوح، في الفرع أو أونلاين','register.html'),
('n','assets/v3-comp-stage.jpg','news','فريق TechNova في مسابقة Fibonacci','رجعوا بشهادات وميداليات · يوليو 2026','wins.html'),
('n','assets/v3-instructor.jpg','news','سلسلة «AI ببساطة»','الذكاء الاصطناعي في حلقات قصيرة','education.html#ai2')]
MTABS=[('all','الكل'),('in','جوه الحصة'),('proj','مشاريع'),('comp','مسابقات'),('ai','AI ببساطة'),('ours','فيديوهاتنا'),('news','أخبار')]
M_CSS2=r'''
.mfeat{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:22px;align-items:center;margin:22px 0 18px}
.mfeat .fv{position:relative;border-radius:22px;overflow:hidden;aspect-ratio:16/10;background:#061A2E;cursor:pointer}
.mfeat .fv img{width:100%;height:100%;object-fit:cover;filter:brightness(.8)}.mfeat .fv .pl{position:absolute;inset:0;margin:auto;width:76px;height:76px}
.mfeat .tx{display:flex;flex-direction:column;gap:10px}.mfeat .tx h3{margin:0;font-size:clamp(22px,2.4vw,30px)}
.mtabs{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 16px}.mtabs button{min-height:40px;padding:6px 14px;border-radius:999px;border:1px solid rgba(56,213,236,.3);background:transparent;color:inherit;font:inherit;font-weight:700;cursor:pointer}
.mtabs button.on{background:#38D5EC;color:#062033;border-color:#38D5EC}
.mgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
.mi{position:relative;border-radius:16px;overflow:hidden;background:var(--card);cursor:pointer;border:1px solid rgba(255,255,255,.06);text-decoration:none;color:inherit;display:flex;flex-direction:column;transition:transform .2s,border-color .2s}
.mi:hover{transform:translateY(-3px);border-color:rgba(56,213,236,.5)}
.mi .ph{position:relative;display:block;aspect-ratio:4/5;background:#0A2A44;overflow:hidden}
.mi .ph img,.mi .ph video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.mi .cp{display:flex;flex-direction:column;gap:2px;padding:10px 12px 12px}.mi .cp b{font-size:14.5px;line-height:1.45}.mi .cp small{opacity:.7;font-size:12.5px}
.mi .tg{position:absolute;top:8px;inset-inline-start:8px;z-index:2;font-size:12px;font-weight:800;padding:3px 9px;border-radius:999px;background:rgba(6,26,46,.85);color:#38D5EC}
.mi .pl{position:absolute;inset:0;margin:auto;z-index:2;width:46px;height:46px;filter:drop-shadow(0 4px 10px rgba(0,0,0,.4))}
.mi.n img{display:block;width:100%;height:140px;object-fit:cover}
.mi[hidden]{display:none}.mmore{display:flex;justify-content:center;margin-top:16px}
.mfoot{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:22px}.mfoot .soc{opacity:.75;font-size:14px}
.mlb{position:fixed;inset:0;z-index:9999;background:rgba(2,10,20,.92);display:none;align-items:center;justify-content:center;padding:16px}.mlb.on{display:flex}
.mlb video,.mlb img{max-width:min(92vw,520px);max-height:86vh;border-radius:16px;background:#000}.mlb img{max-width:92vw}
.mlb .x{position:absolute;top:14px;inset-inline-end:14px;width:46px;height:46px;border-radius:50%;border:0;background:#fff;color:#062033;font-size:22px;font-weight:800;cursor:pointer}
.mlb .ct{position:absolute;bottom:14px;inset-inline:16px;text-align:center;color:#fff;font-weight:700}
@container (max-width:1000px){.mgrid{grid-template-columns:repeat(3,1fr)}}
@container (max-width:860px){.mfeat{grid-template-columns:1fr}.mgrid{grid-template-columns:1fr 1fr}.mtabs{flex-wrap:nowrap;overflow-x:auto;padding-bottom:6px}.mtabs button{flex:none}}
'''
PLAY='<svg class="pl" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="rgba(56,213,236,.92)"/><path d="M26 20l18 12-18 12z" fill="#062033"/></svg>'
TAGN={'in':'جوه الحصة','proj':'مشروع','comp':'مسابقة','ai':'AI ببساطة','ours':'فيديو','news':'خبر'}
def media_sec():
    def item(k,x):
        kind,src,c,t,d,extra=x; hid=' hidden' if k>=8 else ''
        if kind=='v':
            return f'<div class="mi" data-c="{c}" data-v="a/v/{src}.mp4" data-t="{t}" role="button" tabindex="0"{hid}><span class="ph"><img src="a/v/{src}.jpg" alt="" loading="lazy"><span class="tg">{TAGN[c]}</span>{PLAY}</span><span class="cp"><b>{t}</b><small>{d}</small></span></div>'
        if kind=='i':
            return f'<div class="mi" data-c="{c}" data-i="{src}" data-t="{t}" role="button" tabindex="0"{hid}><span class="ph"><img src="{src}" alt="{t}" loading="lazy"><span class="tg">{TAGN[c]}</span></span><span class="cp"><b>{t}</b><small>{d}</small></span></div>'
        return f'<a class="mi n" data-c="{c}" href="{extra}"{hid}><img src="{src}" alt="" loading="lazy"><span class="cp"><span class="tg" style="position:static;align-self:flex-start;margin-bottom:6px">خبر</span><b>{t}</b><small>{d}</small></span></a>'
    return ('<section id="media" class="sec"><div class="wrap"><p class="kick t-edu">TechNova Media</p><h2 class="h2" style="margin-bottom:8px">شوف بنفسك: <span class="hl">من جوه الحصة للمسابقة</span></h2>'
     '<p class="lead muted">لقطات حقيقية من حصصنا ومشاريع طلابنا ومسابقاتهم، وحلقات «AI ببساطة».</p>'
     '<div class="mfeat"><div class="fv mi0" data-v="a/v/alex.mp4" data-t="فاكرين إسكندرية؟" role="button" tabindex="0"><img src="a/v/alex.jpg" alt="" loading="lazy">'+PLAY+'</div>'
     '<div class="tx"><span class="tag" style="align-self:flex-start;background:rgba(56,213,236,.14);color:#38D5EC">مسابقة · يوليو 2026</span><h3>فاكرين إسكندرية؟</h3><p class="muted" style="margin:0;line-height:1.8">أيام تجهيز الروبوتات، ويوم مسابقة Fibonacci Egypt، والميداليات والفرحة في الآخر.</p><div class="row"><a href="#" class="btn b-navy mplay">▶ شغّل الفيديو</a><a href="wins.html" class="btn b-out">كل الإنجازات</a></div></div></div>'
     '<div class="mtabs" role="tablist">'+''.join(f'<button type="button" data-f="{k}"{" class=\"on\"" if k=="all" else ""}>{n}</button>' for k,n in MTABS)+'</div>'
     '<div class="mgrid">'+''.join(item(k,x) for k,x in enumerate(MED))+'</div>'
     '<div class="mmore"><button type="button" class="btn b-out" id="mmore">اعرض أكتر</button></div>'
     '<div class="mfoot"><a href="projects.html" class="btn b-ghost">كل المشاريع</a><a href="wins.html" class="btn b-ghost">كل الإنجازات</a><span class="soc">تابعنا على Instagram · TikTok · YouTube (اللينكات هتتضاف)</span></div>'
     '</div></section>')
MLB='<div class="mlb" id="mlb" role="dialog" aria-modal="true" aria-label="عرض الميديا"><button class="x" type="button" aria-label="اقفل">×</button><div id="mlbb"></div><div class="ct" id="mlbt"></div></div>'
M_JS=r'''
(function(){function lb(){return document.getElementById('mlb')}
function open(v,i,t){var L=lb(),b=document.getElementById('mlbb');if(!L)return;b.innerHTML='';var e;if(v){e=document.createElement('video');e.src=v;e.controls=true;e.autoplay=true;e.playsInline=true;}else{e=document.createElement('img');e.src=i;e.alt=t||'';}b.appendChild(e);document.getElementById('mlbt').textContent=t||'';L.classList.add('on');document.body.style.overflow='hidden';}
function close(){var L=lb();if(!L)return;L.classList.remove('on');document.getElementById('mlbb').innerHTML='';document.body.style.overflow='';}
function shown(){var f=(document.querySelector('.mtabs button.on')||{}).dataset;f=f?f.f:'all';var n=0,all=document.querySelectorAll('.mgrid .mi'),more=document.getElementById('mmore'),exp=more&&more.dataset.x==='1';
all.forEach(function(m){var ok=f==='all'||m.dataset.c===f;if(ok)n++;m.hidden=!ok||(f==='all'&&!exp&&n>8);});if(more)more.parentNode.style.display=(f==='all'&&!exp&&n>8)?'':'none';}
document.addEventListener('click',function(ev){var t=ev.target;
var tb=t.closest&&t.closest('.mtabs button');if(tb){document.querySelectorAll('.mtabs button').forEach(function(b){b.classList.toggle('on',b===tb)});shown();return;}
if(t.id==='mmore'){t.dataset.x='1';shown();return;}
var pl=t.closest&&t.closest('.mplay');if(pl){ev.preventDefault();var f=document.querySelector('.mi0');open(f.dataset.v,null,f.dataset.t);return;}
var mi=t.closest&&t.closest('.mi0,.mgrid .mi[data-v],.mgrid .mi[data-i]');if(mi){open(mi.dataset.v,mi.dataset.i,mi.dataset.t);return;}
if(t.closest&&t.closest('#mlb')&&(t.classList.contains('x')||t.id==='mlb'))close();});
document.addEventListener('keydown',function(ev){if(ev.key==='Escape')close();if((ev.key==='Enter'||ev.key===' ')&&ev.target.classList&&ev.target.classList.contains('mi')&&ev.target.dataset.c){ev.preventDefault();ev.target.click();}});
if(matchMedia('(hover:hover)').matches){document.addEventListener('mouseover',function(ev){var m=ev.target.closest&&ev.target.closest('.mgrid .mi[data-v]');if(!m||m.querySelector('video'))return;var v=document.createElement('video');v.src=m.dataset.v;v.muted=true;v.loop=true;v.autoplay=true;v.playsInline=true;var ph=m.querySelector('.ph');ph.insertBefore(v,ph.children[1]);m.addEventListener('mouseleave',function o(){v.remove();m.removeEventListener('mouseleave',o)});});}
})();
'''
def media_home(h):
    if 'id="media"' in h: return h
    h=h.replace('</style>','/*J7*/'+M_CSS2+'</style>',1)
    S={}
    for sid in ['projects','wins','news']:
        a=h.find(f'<section id="{sid}"'); assert a>0,sid; S[sid]=(a,h.find('</section>',a)+10)
    na,ne=S['news']; h=h[:na]+h[ne:]
    wa,we=S['wins']; pa,pe=S['projects']; assert pe<=wa
    h=h[:pa]+media_sec()+h[we:]
    for o in ['#projects"','#wins"','#news"']: h=h.replace('href="'+o,'href="#media"').replace('href="index.html'+o,'href="index.html#media"')
    i=h.rfind('</script>',0,h.rfind('</body>')); h=h[:i]+M_JS+h[i:]
    b=h.rfind('</body>'); h=h[:b]+MLB+h[b:]
    return h
_p8=post2
def post2(h,page):
    h=_p8(h,page)
    if page=='index': h=media_home(h)
    else: h=h.replace('href="index.html#projects"','href="index.html#media"').replace('href="index.html#wins"','href="index.html#media"').replace('href="index.html#news"','href="index.html#media"')
    return h

# Owner 10/12 (8): media extras — reels player (swipe / arrows / auto next), end card CTA, moving featured video,
# WhatsApp share with a link to the same video (#v=<id>), «AI ببساطة» as a series row.
SER=[('ai0','المقدمة','ليه عملنا السلسلة'),('ai1','الحلقة 1','لو الـ AI اختفى؟'),('ai2','الحلقة 2','الـ AI بيفكر إزاي؟'),('ai3','الحلقة 3','ChatGPT بيكتب إزاي؟'),('ai4','الحلقة 4','ليه الـ AI بيغلط بثقة؟')]
M_CSS3=r'''
.mfeat .fv video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(.85)}
.mfeat .fv .snd{position:absolute;bottom:12px;inset-inline-start:12px;z-index:2;padding:6px 12px;border-radius:999px;background:rgba(6,26,46,.8);color:#fff;font-weight:700;font-size:13px}
.mser{margin:4px 0 20px;padding:16px;border-radius:20px;background:rgba(139,151,255,.07);border:1px solid rgba(139,151,255,.22)}
.mser .hd{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px}.mser .hd b{font-size:18px}
.mser .row2{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}
.mser .ep{display:flex;gap:10px;align-items:center;padding:8px;border-radius:14px;background:var(--card);border:1px solid rgba(255,255,255,.06);cursor:pointer;color:inherit;text-align:start;font:inherit}
.mser .ep:hover{border-color:#8B97FF}.mser .ep img{width:54px;height:68px;object-fit:cover;border-radius:10px;flex:none}.mser .ep b{display:block;font-size:13px;color:#C9CEFF}.mser .ep span{font-size:13px;line-height:1.4}
.mlb .stg{position:relative;display:flex;align-items:center;justify-content:center;touch-action:pan-x}
.mlb .nv{position:absolute;inset-inline-end:16px;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;gap:10px}
.mlb .nv button,.mlb .sh{width:46px;height:46px;border-radius:50%;border:0;background:rgba(255,255,255,.14);color:#fff;font-size:20px;font-weight:800;cursor:pointer}
.mlb .nv button:hover,.mlb .sh:hover{background:rgba(255,255,255,.28)}
.mlb .sh{position:absolute;top:14px;inset-inline-start:14px;width:auto;padding:0 16px;border-radius:999px;background:#25D366;font-size:14px}
.mlb .cnt{position:absolute;top:24px;left:50%;transform:translateX(-50%);color:#fff;opacity:.75;font-size:13px;font-weight:700}
.mlb .end{position:absolute;inset:0;margin:auto;width:min(86vw,360px);height:fit-content;display:none;flex-direction:column;gap:10px;align-items:center;text-align:center;padding:22px;border-radius:20px;background:rgba(6,26,46,.95);border:1px solid rgba(56,213,236,.4);color:#fff;z-index:3}
.mlb .end.on{display:flex}.mlb .end b{font-size:20px}.mlb .end .btn{min-width:200px}.mlb .end small{opacity:.75}
.mlb .hint{position:absolute;bottom:44px;left:50%;transform:translateX(-50%);color:#fff;opacity:.6;font-size:12.5px}
@container (max-width:860px){.mser .row2{display:flex;overflow-x:auto}.mser .ep{flex:0 0 200px}}
@media (max-width:700px){.mlb .nv{display:none}.mlb video{max-width:100vw;max-height:80vh;border-radius:0}}
@media (hover:hover){.mlb .hint{display:none}}
'''
_old_media_sec=media_sec
def media_sec():
    h=_old_media_sec()
    for x in MED:
        if x[0]=='v': h=h.replace(f'data-v="a/v/{x[1]}.mp4"',f'data-v="a/v/{x[1]}.mp4" data-id="{x[1]}"',1)
    h=h.replace('<div class="fv mi0" data-v="a/v/alex.mp4" data-t="فاكرين إسكندرية؟" role="button" tabindex="0"><img src="a/v/alex.jpg" alt="" loading="lazy">',
                '<div class="fv mi0" data-v="a/v/alex.mp4" data-id="alex" data-t="فاكرين إسكندرية؟" role="button" tabindex="0"><img src="a/v/alex.jpg" alt="" loading="lazy"><video muted loop playsinline preload="none" data-src="a/v/alex.mp4" poster="a/v/alex.jpg"></video><span class="snd">🔊 دوس للصوت</span>',1)
    ser=('<div class="mser"><div class="hd"><b>سلسلة «AI ببساطة»</b><button type="button" class="btn b-out mserall">▶ اتفرج على السلسلة كلها</button></div><div class="row2">'
         +''.join(f'<button type="button" class="ep" data-id="{k}"><img src="a/v/{k}.jpg" alt="" loading="lazy"><span><b>{n}</b>{t}</span></button>' for k,n,t in SER)+'</div></div>')
    h=h.replace('<div class="mtabs"',ser+'<div class="mtabs"',1)
    return h
MLB=('<div class="mlb" id="mlb" role="dialog" aria-modal="true" aria-label="عرض الميديا"><button class="x" type="button" aria-label="اقفل">×</button>'
     '<button class="sh" type="button" id="mlbsh">شارك على واتساب</button><span class="cnt" id="mlbc" dir="ltr"></span>'
     '<div class="stg" id="mlbb"></div><div class="nv"><button type="button" id="mlbp" aria-label="اللي قبله">▲</button><button type="button" id="mlbn" aria-label="اللي بعده">▼</button></div>'
     '<div class="end" id="mlbe"></div><span class="hint">اسحب لفوق للفيديو اللي بعده</span><div class="ct" id="mlbt"></div></div>')
VMETA={x[1]:(x[3],x[2]) for x in MED if x[0]=='v'}; VMETA['alex']=('فاكرين إسكندرية؟','comp')
import json as _json
M_JS=r'''
(function(){var META=__META__,SERIES=__SER__,list=[],idx=0,mode='',timer=null;
function $(i){return document.getElementById(i)}
function vids(){var f=(document.querySelector('.mtabs button.on')||{dataset:{f:'all'}}).dataset.f;var a=['alex'];document.querySelectorAll('.mgrid .mi[data-id]').forEach(function(m){if(f==='all'||m.dataset.c===f)a.push(m.dataset.id)});return a.filter(function(v,i){return a.indexOf(v)===i})}
function show(i){clearTimeout(timer);idx=(i+list.length)%list.length;var id=list[idx],b=$('mlbb');b.innerHTML='';$('mlbe').classList.remove('on');
var v=document.createElement('video');v.src='a/v/'+id+'.mp4';v.poster='a/v/'+id+'.jpg';v.controls=true;v.autoplay=true;v.playsInline=true;b.appendChild(v);
v.addEventListener('ended',function(){endCard(id)});$('mlbt').textContent=(META[id]||[''])[0];$('mlbc').textContent=(idx+1)+' / '+list.length;
$('mlbsh').style.display='';try{history.replaceState(null,'','#v='+id)}catch(e){}}
function endCard(id){var e=$('mlbe'),ai=META[id]&&META[id][1]==='ai',si=SERIES.indexOf(id),nxt=list[(idx+1)%list.length];
var h=ai&&si>=0&&si<SERIES.length-1?'<b>شوف الحلقة الجاية</b><button type="button" class="btn b-sky mnext">▶ '+(META[SERIES[si+1]]||[''])[0]+'</button>':'<b>عايز ابنك يعمل كده؟</b><a href="register.html" class="btn b-sky">سجّل الآن</a>';
h+='<small id="mlbcd">الفيديو اللي بعده خلال 5 ثواني</small><button type="button" class="btn b-out mnext">الفيديو اللي بعده ▼</button><button type="button" class="btn b-ghost mstay" style="color:#fff">خليني هنا</button>';
e.innerHTML=h;e.classList.add('on');var n=5;timer=setInterval(function(){n--;var c=$('mlbcd');if(c)c.textContent='الفيديو اللي بعده خلال '+n+' ثواني';if(n<=0){clearInterval(timer);if(ai&&si>=0&&si<SERIES.length-1&&mode==='series'){show(idx+1)}else show(idx+1)}},1000);}
function openList(l,start,m){list=l;mode=m||'';var L=$('mlb');L.classList.add('on');document.body.style.overflow='hidden';show(Math.max(0,l.indexOf(start)));}
function openImg(src,t){list=[];var L=$('mlb'),b=$('mlbb');b.innerHTML='<img src="'+src+'" alt="">';$('mlbt').textContent=t||'';$('mlbc').textContent='';$('mlbsh').style.display='none';$('mlbe').classList.remove('on');L.classList.add('on');document.body.style.overflow='hidden';}
function close(){clearInterval(timer);clearTimeout(timer);var L=$('mlb');if(!L)return;L.classList.remove('on');$('mlbb').innerHTML='';$('mlbe').classList.remove('on');document.body.style.overflow='';try{if(location.hash.indexOf('#v=')===0)history.replaceState(null,'',location.pathname+location.search)}catch(e){}}
function shown(){var f=(document.querySelector('.mtabs button.on')||{}).dataset;f=f?f.f:'all';var n=0,all=document.querySelectorAll('.mgrid .mi'),more=$('mmore'),exp=more&&more.dataset.x==='1';
all.forEach(function(m){var ok=f==='all'||m.dataset.c===f;if(ok)n++;m.hidden=!ok||(f==='all'&&!exp&&n>8);});if(more)more.parentNode.style.display=(f==='all'&&!exp&&n>8)?'':'none';}
document.addEventListener('click',function(ev){var t=ev.target;if(!t.closest)return;
var tb=t.closest('.mtabs button');if(tb){document.querySelectorAll('.mtabs button').forEach(function(b){b.classList.toggle('on',b===tb)});shown();return;}
if(t.id==='mmore'){t.dataset.x='1';shown();return;}
if(t.closest('.mserall')){openList(SERIES.slice(),SERIES[0],'series');return;}
var ep=t.closest('.mser .ep');if(ep){openList(SERIES.slice(),ep.dataset.id,'series');return;}
if(t.closest('.mplay')){ev.preventDefault();openList(vids(),'alex');return;}
var mi=t.closest('.mi0,.mgrid .mi[data-id]');if(mi){openList(vids(),mi.dataset.id);return;}
var im=t.closest('.mgrid .mi[data-i]');if(im){openImg(im.dataset.i,im.dataset.t);return;}
if(t.closest('#mlb')){if(t.id==='mlbn'||t.closest('.mnext')){show(idx+1);return;}if(t.id==='mlbp'){show(idx-1);return;}
if(t.closest('.mstay')){clearInterval(timer);$('mlbe').classList.remove('on');return;}
if(t.id==='mlbsh'){var id=list[idx],u=location.href.split('#')[0]+'#v='+id;window.open('https://wa.me/?text='+encodeURIComponent(((META[id]||[''])[0])+' | TechNova\n'+u),'_blank','noopener');return;}
if(t.classList.contains('x')||t.id==='mlb')close();}});
document.addEventListener('keydown',function(ev){var on=$('mlb')&&$('mlb').classList.contains('on');if(ev.key==='Escape')close();
if(on&&list.length&&(ev.key==='ArrowDown'||ev.key==='ArrowLeft')){ev.preventDefault();show(idx+1)}if(on&&list.length&&(ev.key==='ArrowUp'||ev.key==='ArrowRight')){ev.preventDefault();show(idx-1)}
if(!on&&(ev.key==='Enter'||ev.key===' ')&&ev.target.classList&&ev.target.classList.contains('mi')&&ev.target.dataset.c){ev.preventDefault();ev.target.click();}});
var ty=null;document.addEventListener('touchstart',function(ev){if(ev.target.closest&&ev.target.closest('#mlb')&&list.length)ty=ev.touches[0].clientY},{passive:true});
document.addEventListener('touchend',function(ev){if(ty===null)return;var d=ev.changedTouches[0].clientY-ty;ty=null;if(Math.abs(d)>60)show(idx+(d<0?1:-1))},{passive:true});
if(matchMedia('(hover:hover)').matches){document.addEventListener('mouseover',function(ev){var m=ev.target.closest&&ev.target.closest('.mgrid .mi[data-v]');if(!m||m.querySelector('video'))return;var v=document.createElement('video');v.src=m.dataset.v;v.muted=true;v.loop=true;v.autoplay=true;v.playsInline=true;var ph=m.querySelector('.ph');ph.insertBefore(v,ph.children[1]);m.addEventListener('mouseleave',function o(){v.remove();m.removeEventListener('mouseleave',o)});});}
function feat(){var fv=document.querySelector('.mfeat .fv video');if(!fv)return false;if(!('IntersectionObserver' in window)){fv.src=fv.dataset.src;fv.play();return true}
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){if(!fv.src)fv.src=fv.dataset.src;var p=fv.play();if(p&&p.catch)p.catch(function(){})}else fv.pause()})},{threshold:.35});io.observe(fv);return true}
var tries=0;(function w(){if(!feat()&&tries++<40)setTimeout(w,250)})();
(function deep(){var m=location.hash.match(/^#v=([\w-]+)/);if(!m)return;var t=0;(function g(){var s=document.getElementById('media');if(!s){if(t++<40)setTimeout(g,250);return}s.scrollIntoView();openList(vids(),m[1]);})();})();
})();
'''.replace('__META__',_json.dumps(VMETA,ensure_ascii=False)).replace('__SER__',_json.dumps([k for k,_,_ in SER]))
SERTITLE={'ai0':'«AI ببساطة» · المقدمة'}
_old_media_home=media_home
def media_home(h):
    if 'id="media"' in h: return h
    h=_old_media_home(h)
    return h.replace('</style>','/*J8*/'+M_CSS3+'</style>',1)

# Owner 10/12 (9): home keeps a short part of Media + a button to the full media page (media.html).
HM_CSS=r'''
.mall{display:flex;justify-content:center;margin-top:18px}.mall .btn{min-width:260px}
.mgrid.short{grid-template-columns:repeat(3,1fr)}
@container (max-width:860px){.mgrid.short{grid-template-columns:1fr 1fr}}
'''
def media_short(h):
    a=h.find('<section id="media"'); e=h.find('</section>',a)+10; s=h[a:e]
    s=re.sub(r'<div class="mser">.*?</div></div>','',s,count=1,flags=re.S)
    s=re.sub(r'<div class="mtabs".*?</div>','',s,count=1,flags=re.S)
    g0=s.find('<div class="mgrid">'); g1=s.find('<div class="mmore">')
    items=re.findall(r'<(?:div|a) class="mi[^"]*"[^>]*>.*?</span></(?:div|a)>(?=<(?:div|a) class="mi|</div>)',s[g0+19:g1],re.S)
    keep=[x.replace(' hidden','',1) for x in items if 'data-c="news"' not in x][:6]
    n=len(items)+1
    s=s[:g0]+'<div class="mgrid short">'+''.join(keep)+'</div>'+f'<div class="mall"><a href="media.html" class="btn b-navy">افتح مكتبة الميديا كاملة ({n}) ←</a></div>'+s[s.find('<div class="mfoot">'):]
    s=re.sub(r'<div class="mfoot">.*?</div>','',s,count=1,flags=re.S)
    return h[:a]+s+h[e:]
_old_media_home2=media_home
def media_home(h):
    if 'id="media"' in h: return h
    h=_old_media_home2(h)
    h=h.replace('</style>','/*J9*/'+HM_CSS+'</style>',1)
    h=media_short(h)
    assert 'href="media.html"' in h and 'class="mser"' not in h
    return h

# Owner 10/12 (10): media v2 from ONE data list (media2.py): new title, series rows, albums, stories, search/filters/sort, links.
exec(open('media2.py',encoding='utf-8').read())
_p10=post2
def post2(h,page):
    h=_p10(h,page)
    if page=='index' and '/*J10*/' not in h:
        a=h.find('<section id="media"'); e=h.find('</section>',a)+10
        h=h[:a]+home_sec()+h[e:]
        assert h.count(M_JS)==1 and h.count(MLB)==1, (h.count(M_JS),h.count(MLB))
        h=h.replace(M_JS,MD_JS).replace(MLB,MD_LB).replace('</style>','/*J10*/'+MD_CSS+'</style>',1)
    return h.replace('href="wins.html#fibo"','href="album-alexandria.html"')

# Owner 10/12 (11)
exec(open("orgs2.py",encoding="utf-8").read())

# Owner 10/12 (12): solutions background
exec(open("orgsbg.py",encoding="utf-8").read())

# Owner 10/12 (13): gift course section
exec(open("gift2.py",encoding="utf-8").read())

# Owner 10/12 (14): parents FAQ
exec(open("faq2.py",encoding="utf-8").read())

# Owner 10/12 (15): certificate check + places map
exec(open("certloc.py",encoding="utf-8").read())

# Owner 10/12 (16): contact section
exec(open("contact2.py",encoding="utf-8").read())

# Owner 10/12 (17): follow your child section
exec(open("follow.py",encoding="utf-8").read())

# Owner 10/12 (18): parents reviews (coming soon)
exec(open("reviews.py",encoding="utf-8").read())
