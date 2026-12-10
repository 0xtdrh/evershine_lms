# Owner 10/12 (11): «للمدارس والجهات» on the home page: a line per service + honest status, who we serve, 3 steps, small labs card.
SV8=[('🏫','برامج التدريب داخل مؤسستك','برمجة وروبوتات وذكاء اصطناعي لطلابك أو موظفينك، في مكانك وبمدربينا.','training',True),
     ('🧩','TechNova Inside','منهج وأدوات ومنصّة جاهزة، ومدرّسينك هم اللي بيشرحوا وإحنا بنتابع.','inside',True),
     ('🔬','تجهيز معامل STEM','نصمّم المعمل ونوفّر الأجهزة ونجهّز المنهج اللي بيشتغل عليه.','labs',False),
     ('🎓','تأهيل واعتماد المدرّسين','تدريب مدرّسينك على تعليم البرمجة والروبوتات، وشهادة من TechNova.','teachers',False),
     ('✨','التجارب التفاعلية','ألعاب وشاشات ومعارض تفاعلية للفعاليات والأماكن العامة والفنادق.','experiences',True),
     ('💡','تطوير الأنظمة والتطبيقات','مواقع وتطبيقات وأنظمة إدارة مصمَّمة على مقاس شغلك.','software',True)]
WHO=['🏫 مدارس','🧸 حضانات','🏨 فنادق ومنتجعات','🏢 شركات','🤝 جمعيات ومؤسسات']
STEPS=[('1','استشارة','بنسمع منك: المكان، والعدد، والهدف.'),('2','عرض سعر','بنبعتلك عرض واضح بالتفاصيل والمواعيد.'),('3','تنفيذ ومتابعة','بننفّذ، وبنتابع النتيجة معاك بتقارير.')]
O_CSS=r'''
#biz .og{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:22px}
#biz .oc{position:relative;display:flex;flex-direction:column;gap:6px;padding:18px;border-radius:18px;text-decoration:none;color:#fff;background:rgba(139,151,255,.09);border:1px solid rgba(139,151,255,.26);transition:border-color .2s,transform .2s}
#biz .oc:hover{border-color:#8B97FF;transform:translateY(-2px)}
#biz .oc .ic{font-size:26px}#biz .oc b{font-size:17px}#biz .oc small{opacity:.78;line-height:1.7;font-size:14px}
#biz .oc .st{position:absolute;top:14px;inset-inline-end:14px;font-size:12px;font-weight:800;padding:3px 10px;border-radius:999px}
#biz .oc .st.ok{background:rgba(52,211,153,.15);color:#34D399;border:1px solid rgba(52,211,153,.35)}
#biz .oc .st.soon{background:rgba(255,176,32,.15);color:#FFB020;border:1px solid rgba(255,176,32,.35)}
#biz .oc .mo{margin-top:auto;font-weight:700;color:#C9CEFF;font-size:14px}
#biz .oc.cus{background:transparent;border-style:dashed}
#biz .who{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:22px}#biz .who b{margin-inline-end:4px}
#biz .who span{padding:7px 14px;border-radius:999px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);font-weight:700;font-size:14px}
#biz .stp{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:22px;counter-reset:s}
#biz .stp div{display:flex;gap:12px;align-items:flex-start;padding:16px;border-radius:16px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}
#biz .stp i{flex:none;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-weight:800;background:#8B97FF;color:#0B1240}
#biz .stp b{display:block;font-size:16px}#biz .stp small{opacity:.78;font-size:14px;line-height:1.6}
#biz .octa{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:22px}
#biz .labs{padding:12px 16px;margin-top:22px}#biz .labs img{width:44px}#biz .labs b{font-size:15px}#biz .labs span{font-size:13.5px}
@container (max-width:1000px){#biz .og{grid-template-columns:1fr 1fr}}
@container (max-width:860px){#biz .og,#biz .stp{grid-template-columns:1fr}#biz .who{flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px}#biz .who span{flex:none}}
'''
def orgs2(labs):
    cards=''.join(f'<a class="oc" href="solutions.html#{i}"><span class="st {"ok" if ok else "soon"}">{"متاحة" if ok else "قريبًا"}</span><span class="ic">{e}</span><b>{t}</b><small>{d}</small><span class="mo">التفاصيل ←</span></a>' for e,t,d,i,ok in SV8)
    return ('<section id="biz" class="sec band"><div class="wrap"><p class="kick t-sol">للمدارس والجهات</p><h2 class="h2" style="margin-bottom:8px">حلول تكنولوجيا متكاملة لمؤسستك</h2>'
      '<p class="lead muted">برامج تدريب، ومناهج وأنظمة جاهزة، وتجارب تفاعلية، وحلول مصمَّمة خصيصًا لاحتياجاتك.</p>'
      '<div class="who"><b>بنشتغل مع:</b>'+''.join(f'<span>{w}</span>' for w in WHO)+'</div>'
      '<div class="og">'+cards+'</div>'
      '<h3 style="margin:30px 0 0;font-size:20px">إزاي بنشتغل معاك؟</h3><div class="stp">'+''.join(f'<div><i>{n}</i><span><b>{t}</b><small>{d}</small></span></div>' for n,t,d in STEPS)+'</div>'
      '<div class="octa"><a href="#" class="reqb btn" data-g="استشارة" style="background:#8B97FF;color:#0B1240">اطلب استشارة مجانية</a>'
      '<a href="#" class="reqb btn b-out" data-g="استشارة · حلول مخصّصة" style="color:#fff">🛠️ عندك فكرة مختلفة؟ حلول مخصّصة</a>'
      '<a href="solutions.html" class="btn b-ghost" style="color:#fff">شوف كل الحلول ←</a></div>'
      +labs+'</div></section>')
_p11=post2
def post2(h,page):
    h=_p11(h,page)
    if page=='index' and '/*J11*/' not in h:
        a=h.find('<section id="biz"'); e=h.find('</section>',a)+10; s=h[a:e]
        lm=re.search(r'<a class="labs".*?</a>',s,re.S)
        h=h[:a]+orgs2(lm.group(0) if lm else '')+h[e:]
        h=h.replace('</style>','/*J11*/'+O_CSS+'</style>',1)
        assert h.count('id="biz"')==1 and 'class="oc"' in h
    return h

# Owner 10/12 (12): «إنت مين؟» type buttons, quick quote (fills the consult form), organisations FAQ.
TYPES=[('school','🏫 مدرسة','مدرسة','نادي برمجة وروبوتات بعد اليوم الدراسي، أو حصص جوه الجدول، ومعاهم تقارير لكل طالب.'),
       ('nursery','🧸 حضانة','حضانة','أنشطة لعب وتفكير منطقي للأطفال من 4 سنين، بأدوات مناسبة لسنّهم.'),
       ('hotel','🏨 فندق','فندق أو مكان سياحي','نادي تكنولوجيا للأطفال جوه الفندق، وتجارب تفاعلية للضيوف، وأنظمة للشغل اليومي.'),
       ('company','🏢 شركة','شركة','تدريب موظفين على الأدوات الرقمية والذكاء الاصطناعي، وأنظمة وتطبيقات على مقاس شغلكم.'),
       ('assoc','🤝 جمعية','جهة تانية','برامج للأطفال والشباب في المجتمع، ومعامل وأنشطة في المناسبات.')]
FIT={'training':'school nursery hotel company assoc','inside':'school nursery','labs':'school assoc','teachers':'school nursery','experiences':'hotel company assoc school','software':'company hotel school assoc'}
FORM_NEED={'training':'برامج تدريب عندكم','inside':'TechNova Inside','labs':'تجهيز معمل','teachers':'تأهيل المدرّسين','experiences':'تجارب تفاعلية','software':'أنظمة وتطبيقات'}
OFAQ=[('المدربين بييجوا عندنا؟','أيوه. في «برامج التدريب» مدربينا بييجوا مكانكم في المواعيد اللي نتفق عليها. وفي «TechNova Inside» مدرّسينكم هم اللي بيشرحوا وإحنا بندرّبهم ونتابع.'),
      ('مين بيوفّر الأجهزة؟','حسب الاتفاق: ممكن نجيب الأدوات معانا في كل حصة، أو نجهّز عندكم معمل ثابت. بنوضّح ده في عرض السعر.'),
      ('المدة قد إيه؟','البرنامج بيتقسم لمستويات، كل مستوى حوالي شهر. ممكن تبدأوا بمستوى واحد وتقرروا بعده.'),
      ('هنتابع النتيجة إزاي؟','بتوصلكم تقارير حضور وتقدّم لكل طالب، وفي آخر كل مستوى عرض مشاريع وشهادات من TechNova.')]
O_CSS2=r'''
#biz .otabs{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:22px}#biz .otabs b{margin-inline-end:4px}
#biz .otabs button{min-height:42px;padding:6px 16px;border-radius:999px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.05);color:#fff;font:inherit;font-weight:700;cursor:pointer}
#biz .otabs button.on{background:#8B97FF;color:#0B1240;border-color:#8B97FF}
#biz .oex{margin-top:12px;padding:12px 16px;border-radius:14px;background:rgba(139,151,255,.12);border-inline-start:4px solid #8B97FF;line-height:1.8}#biz .oex[hidden]{display:none}
#biz .oc[hidden]{display:none}
#biz .oq{margin-top:26px;padding:20px;border-radius:20px;background:rgba(255,255,255,.05);border:1px solid rgba(139,151,255,.3)}
#biz .oq h3{margin:0 0 4px;font-size:20px}#biz .oq p{margin:0 0 14px;opacity:.78}
#biz .oq .f{display:grid;grid-template-columns:repeat(3,1fr) auto;gap:10px}
#biz .oq select{min-height:48px;border-radius:12px;border:1px solid rgba(139,151,255,.4);background:#0B1240;color:#fff;padding:0 12px;font:inherit;width:100%;min-width:0;box-sizing:border-box}
#biz .oq .btn{min-height:48px;white-space:nowrap}
#biz .ofaq{margin-top:26px;display:grid;grid-template-columns:1fr 1fr;gap:10px}
#biz .ofaq details{padding:14px 16px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}
#biz .ofaq summary{cursor:pointer;font-weight:800;list-style:none}#biz .ofaq summary::-webkit-details-marker{display:none}
#biz .ofaq summary::before{content:'+';display:inline-block;width:22px;color:#8B97FF;font-weight:900}#biz .ofaq details[open] summary::before{content:'−'}
#biz .ofaq p{margin:8px 0 0;opacity:.82;line-height:1.8;font-size:14.5px}
@container (max-width:860px){#biz .otabs{flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px}#biz .otabs button{flex:none}#biz .oq .f,#biz .ofaq{grid-template-columns:1fr}}
'''
O_JS=r'''
(function(){var EX=__EX__;
document.addEventListener('click',function(ev){var t=ev.target;if(!t.closest)return;
var b=t.closest('#biz .otabs button');if(b){var k=b.dataset.t;document.querySelectorAll('#biz .otabs button').forEach(function(x){x.classList.toggle('on',x===b)});
document.querySelectorAll('#biz .oc[data-fit]').forEach(function(c){c.hidden=!(k==='all'||(' '+c.dataset.fit+' ').indexOf(' '+k+' ')>=0)});
var e=document.getElementById('oex');if(k==='all'){e.hidden=true}else{e.hidden=false;e.innerHTML='<b>مثال لشغلنا مع '+EX[k][0]+':</b> '+EX[k][1]}
var s=document.getElementById('oqt');if(s&&k!=='all')s.value=k;return}
var g=t.closest('#oqgo');if(g){var ty=document.getElementById('oqt').value,n=document.getElementById('oqn').value,sv=document.getElementById('oqs').value;
setTimeout(function(){var cs=document.querySelector('.rq .cs');if(!cs)return;var sl=cs.querySelectorAll('select');
function pick(sel,txt){if(!sel||!txt)return;var o=[].find.call(sel.options,function(o){return o.text===txt});if(!o){o=new Option(txt,txt);sel.add(o)}sel.value=o.value}
if(ty)pick(sl[0],EX[ty][2]);if(sv)pick(sl[1],__NEED__[sv]);var ta=cs.querySelector('textarea');if(ta&&n)ta.value='العدد تقريبًا: '+n+(ta.value?'\n'+ta.value:'')},80)}});
})();
'''
import json as _jj
O_JS=O_JS.replace('__EX__',_jj.dumps({k:[n.split(' ',1)[1],d,f] for k,n,f,d in TYPES},ensure_ascii=False)).replace('__NEED__',_jj.dumps(FORM_NEED,ensure_ascii=False))
def orgs3(labs):
    s=orgs2(labs)
    s=re.sub(r'<div class="who">.*?</div>','<div class="otabs" role="tablist"><b>إنت مين؟</b><button type="button" data-t="all" class="on">الكل</button>'+''.join(f'<button type="button" data-t="{k}">{n}</button>' for k,n,f,d in TYPES)+'</div><div class="oex" id="oex" hidden></div>',s,count=1,flags=re.S)
    for i,f in FIT.items(): s=s.replace(f'<a class="oc" href="solutions.html#{i}">',f'<a class="oc" data-fit="{f}" href="solutions.html#{i}">',1)
    tops=''.join(f'<option value="{k}">{n.split(" ",1)[1]}</option>' for k,n,f,d in TYPES)
    sops=''.join(f'<option value="{i}">{t}</option>' for e,t,d,i,ok in SV8)
    quote=('<div class="oq"><h3>اطلب عرض سعر في دقيقة</h3><p>3 أسئلة، وبعدها السكرتارية هتكلّمك وهي عارفة طلبك.</p><div class="f">'
           f'<select id="oqt" aria-label="نوع المكان"><option value="">نوع المكان</option>{tops}</select>'
           '<select id="oqn" aria-label="العدد"><option value="">العدد تقريبًا</option><option>أقل من 20</option><option>20–50</option><option>50–150</option><option>أكتر من 150</option></select>'
           f'<select id="oqs" aria-label="الخدمة"><option value="">الخدمة</option>{sops}</select>'
           '<a href="#" class="reqb btn" id="oqgo" data-g="استشارة · عرض سعر" style="background:#8B97FF;color:#0B1240">كمّل ←</a></div></div>')
    faq='<h3 style="margin:30px 0 0;font-size:20px">أسئلة الجهات</h3><div class="ofaq">'+''.join(f'<details><summary>{q}</summary><p>{a}</p></details>' for q,a in OFAQ)+'</div>'
    k=s.find('<div class="octa">'); s=s[:k]+quote+faq+s[k:]
    return s
_p12=post2
def post2(h,page):
    if page!='index': return _p12(h,page)
    h=_p12(h,page)
    if '/*J12*/' in h: return h
    a=h.find('<section id="biz"'); e=h.find('</section>',a)+10; s=h[a:e]
    lm=re.search(r'<a class="labs".*?</a>',s,re.S)
    h=h[:a]+orgs3(lm.group(0) if lm else '')+h[e:]
    h=h.replace('</style>','/*J12*/'+O_CSS2+'</style>',1)
    j=h.rfind('</script>',0,h.rfind('</body>')); h=h[:j]+O_JS+h[j:]
    assert 'id="oqgo"' in h and 'data-fit=' in h and 'class="ofaq"' in h
    return h

# Owner 10/12 (13): more body types + more solutions (honest «قريبًا»), Nova guide, calmer purple background.
TYPES+=[('center','📚 مركز تعليمي','مركز تعليمي','TechNova Inside: منهج وأدوات جاهزة تضيف بيها برمجة وروبوتات لمركزك، ومدرّسينك هم اللي بيشرحوا.'),
        ('uni','🎓 جامعة','جامعة','ورش ومسابقات وهاكاثونات للطلاب، وأنظمة وتطبيقات للكليات.'),
        ('club','⚽ نادي / مركز شباب','نادي أو مركز شباب','معسكرات صيفية وورش يوم واحد، وتجارب تفاعلية في الفعاليات.'),
        ('gov','🏛️ جهة حكومية','جهة حكومية','فعاليات ومسابقات تكنولوجيا للأطفال والشباب، وتجارب تفاعلية في المعارض.')]
SV8+=[('🏕️','معسكرات وورش في مكانك','معسكر صيفي أو ورشة يوم واحد للأطفال والشباب، في المكان والمواعيد اللي تناسبكم.','camps',False),
      ('🏆','تنظيم مسابقات وهاكاثونات','نجهّز المسابقة من الفكرة للتحكيم والجوايز، للمدارس والجامعات والفعاليات.','events',False),
      ('📦','كيتات ومناهج تعليمية','كيتات روبوتات وإلكترونيات ومناهج جاهزة تشتغل بيها عندكم.','kits',False)]
FIT={'training':'school nursery hotel company assoc center uni club gov','inside':'school nursery center','labs':'school assoc center uni',
     'teachers':'school nursery center','experiences':'hotel company assoc school club gov','software':'company hotel school assoc center uni gov',
     'camps':'school hotel club assoc center','events':'school uni club company gov assoc','kits':'school nursery center assoc'}
FORM_NEED.update({'camps':'معسكرات وورش','events':'تنظيم مسابقات','kits':'كيتات ومناهج'})
O_JS=O_JS.split('(function(){var EX=')[0]+'(function(){var EX='+_jj.dumps({k:[n.split(' ',1)[1],d,f] for k,n,f,d in TYPES},ensure_ascii=False)+O_JS[O_JS.find(';',O_JS.find('(function(){var EX=')):].replace(re.search(r'pick\(sl\[1\],(\{.*?\})\[sv\]',O_JS).group(1),_jj.dumps(FORM_NEED,ensure_ascii=False))
NOVA_JS=r'''
document.addEventListener('click',function(ev){var b=ev.target.closest&&ev.target.closest('#biz .otabs button');if(!b)return;var s=document.getElementById('onvs');if(!s)return;
s.textContent=b.dataset.t==='all'?'قولّي مكانك إيه، وأنا أوريك نقدر نعمل إيه 👇':'تمام! دي الحاجات اللي تناسب '+b.textContent.replace(/^\S+\s/,'')+' 👇'});
'''
O_CSS3=r'''
#biz.band{background-color:#0A0F33;background-image:radial-gradient(760px 420px at 88% 0%,rgba(139,151,255,.30),transparent 70%),radial-gradient(640px 380px at 6% 100%,rgba(56,213,236,.14),transparent 70%),linear-gradient(180deg,#0A0F33 0%,#0D1545 100%);background-size:auto}
#biz.band::before{content:'';position:absolute;inset:0;pointer-events:none;opacity:.55;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160' fill='none' stroke='%238B97FF' stroke-opacity='.16' stroke-width='1.4'%3E%3Cpath d='M0 40h44l20 20h52M160 112h-36l-18-18H66M80 0v26M80 160v-30'/%3E%3Ccircle cx='116' cy='60' r='3.5'/%3E%3Ccircle cx='66' cy='94' r='3.5'/%3E%3Ccircle cx='80' cy='26' r='3'/%3E%3Ccircle cx='80' cy='130' r='3'/%3E%3C/svg%3E");-webkit-mask-image:linear-gradient(180deg,#000 0%,transparent 55%,#000 100%);mask-image:linear-gradient(180deg,#000 0%,transparent 55%,#000 100%)}
#biz>.wrap{position:relative;z-index:1}
#biz .onova{position:absolute;top:0;inset-inline-end:0;display:flex;align-items:flex-end;gap:10px;max-width:420px}
#biz .onova span{min-width:210px}
#biz .otabs{gap:6px}#biz .otabs button{padding:6px 12px;font-size:14.5px}
#biz .onova img{width:120px;flex:none;filter:drop-shadow(0 10px 24px rgba(139,151,255,.45));animation:onv 4s ease-in-out infinite}
#biz .onova span{position:relative;margin-bottom:58px;padding:10px 14px;border-radius:16px;background:#fff;color:#0B1240;font-weight:800;font-size:14px;line-height:1.6;box-shadow:0 8px 24px rgba(0,0,0,.25)}
#biz .onova span::after{content:'';position:absolute;bottom:12px;inset-inline-end:-8px;border:8px solid transparent;border-inline-start-color:#fff;border-inline-end:0}
@keyframes onv{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
@media (prefers-reduced-motion:reduce){#biz .onova img{animation:none}}
#biz .oc{background:rgba(255,255,255,.045);backdrop-filter:blur(2px)}#biz .oc:hover{background:rgba(139,151,255,.12)}
#biz .og{grid-template-columns:repeat(3,1fr)}
@container (max-width:1100px){#biz .onova{position:static;margin:16px 0 0;max-width:none}#biz .onova img{width:84px}#biz .onova span{margin-bottom:30px}}
@container (max-width:1000px){#biz .og{grid-template-columns:1fr 1fr}}
@container (max-width:860px){#biz .og{grid-template-columns:1fr}}
'''
_p13=post2
def post2(h,page):
    h=_p13(h,page)
    if page!='index' or '/*J13*/' in h: return h
    a=h.find('<section id="biz"'); e=h.find('</section>',a)+10; s=h[a:e]
    s=s.replace('<div class="otabs"','<div class="onova" aria-hidden="true"><span id="onvs">قولّي مكانك إيه، وأنا أوريك نقدر نعمل إيه 👇</span><img src="assets/nova-explaining.webp" alt=""></div><div class="otabs"',1)
    for e2,t,d,i,ok in SV8:
        if i in ('camps','events','kits'):
            s=s.replace(f'<a class="oc" data-fit="{FIT[i]}" href="solutions.html#{i}">',f'<a class="oc reqb" data-g="استشارة · {t}" data-fit="{FIT[i]}" href="#">',1)
            s=s.replace(f'{d}</small><span class="mo">التفاصيل ←</span>',f'{d}</small><span class="mo">اسأل عنها ←</span>',1)
    h=h[:a]+s+h[e:]
    h=h.replace('</style>','/*J13*/'+O_CSS3+'</style>',1)
    j=h.rfind('</script>',0,h.rfind('</body>')); h=h[:j]+NOVA_JS+h[j:]
    assert 'class="onova"' in h and h.count('class="oc reqb"')==3, h.count('class="oc reqb"')
    return h

# Owner 10/12 (14): nicer organisations FAQ (icon per question, round +, open card highlighted, Nova + «سؤال تاني؟»).
OFAQ_IC=['🚐','🧰','⏱️','📊']
OFAQ_CSS=r'''
#biz .ofaqh{display:flex;align-items:center;gap:12px;margin:34px 0 0}
#biz .ofaqh img{width:58px;filter:drop-shadow(0 6px 14px rgba(139,151,255,.4))}#biz .ofaqh b{display:block;font-size:21px}#biz .ofaqh small{opacity:.75}
#biz .ofaq{gap:12px;margin-top:16px;align-items:start}
#biz .ofaq details{padding:0;border-radius:18px;background:rgba(255,255,255,.045);border:1px solid rgba(139,151,255,.22);transition:background .2s,border-color .2s;overflow:hidden}
#biz .ofaq details:hover{border-color:rgba(139,151,255,.5)}
#biz .ofaq details[open]{background:rgba(139,151,255,.13);border-color:#8B97FF;box-shadow:0 10px 30px rgba(11,18,64,.35)}
#biz .ofaq summary{display:flex;align-items:center;gap:12px;padding:16px 18px;font-size:16px}
#biz .ofaq summary::before{display:none}
#biz .ofaq .qi{flex:none;width:42px;height:42px;border-radius:12px;display:grid;place-items:center;font-size:20px;background:rgba(139,151,255,.18)}
#biz .ofaq .qt{flex:1}
#biz .ofaq .pm{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.08);color:#C9CEFF;font-weight:900;font-size:18px;transition:transform .25s,background .2s}
#biz .ofaq details[open] .pm{transform:rotate(45deg);background:#8B97FF;color:#0B1240}
#biz .ofaq p{margin:0;padding:0 18px 18px 18px;padding-inline-start:72px;opacity:.88;line-height:1.9;font-size:15px}
#biz .ofaqm{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:12px;padding:14px 18px;border-radius:16px;border:1px dashed rgba(139,151,255,.4)}
#biz .ofaqm .btn{min-height:42px}
@container (max-width:860px){#biz .ofaq p{padding-inline-start:18px}}
'''
_p14=post2
def post2(h,page):
    h=_p14(h,page)
    if page!='index' or '/*J14*/' in h: return h
    a=h.find('<h3 style="margin:30px 0 0;font-size:20px">أسئلة الجهات</h3>'); assert a>0
    e=h.find('</div>',h.find('<div class="ofaq">',a))+6
    items=''.join(f'<details><summary><span class="qi">{ic}</span><span class="qt">{q}</span><span class="pm" aria-hidden="true">+</span></summary><p>{an}</p></details>' for ic,(q,an) in zip(OFAQ_IC,OFAQ))
    new=('<div class="ofaqh"><img src="assets/nova-thinking.webp" alt=""><div><b>أسئلة الجهات</b><small>أكتر حاجات بتتسأل قبل ما نبدأ مع أي جهة.</small></div></div>'
         '<div class="ofaq">'+items+'</div>'
         '<div class="ofaqm"><span>عندك سؤال تاني؟</span><a href="#" class="reqb btn b-out" data-g="استشارة · سؤال" style="color:#fff">اسألنا ←</a></div>')
    h=h[:a]+new+h[e:]
    h=h.replace('</style>','/*J14*/'+OFAQ_CSS+'</style>',1)
    assert h.count('class="qi"')==4
    return h
