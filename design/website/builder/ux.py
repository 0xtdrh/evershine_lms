# UX pass: home order, phone menu, working buttons, phone floats, anchors
UX_CSS=r'''
.smp{display:inline-block;font-size:13px;padding:3px 10px;border-radius:999px;background:rgba(255,193,7,.16);color:#E0A800;font-weight:700;vertical-align:middle;font-family:'IBM Plex Sans Arabic',sans-serif;letter-spacing:0}
.build{height:250vh!important}
.dots{position:fixed;left:18px;top:50%;transform:translateY(-50%);z-index:70;display:flex;flex-direction:column;gap:4px;font-family:'IBM Plex Sans Arabic',sans-serif;opacity:0;pointer-events:none;transition:opacity .3s}
html.dots-on .dots{opacity:1;pointer-events:auto}
.dots a{display:flex;align-items:center;gap:10px;direction:ltr;text-decoration:none;padding:4px 0;color:#9DB6C6}
.dots i{width:9px;height:9px;border-radius:50%;background:rgba(157,182,198,.45);transition:all .2s;flex:none}
.dots span{font-size:13px;font-weight:600;opacity:0;transform:translateX(-6px);transition:all .2s;background:rgba(6,22,36,.9);color:#EAF6FB;padding:3px 10px;border-radius:8px;white-space:nowrap}
.dots a:hover span,.dots a:focus-visible span{opacity:1;transform:none}
.dots a.on i{background:#38D5EC;height:22px;border-radius:9px}
@media (max-width:1180px){.dots{display:none}}
:focus-visible{outline:3px solid #38D5EC!important;outline-offset:3px;border-radius:10px}
#prog{display:none!important}
::selection{background:#38D5EC;color:#062033}
#root header{transition:box-shadow .25s,background .25s}#root header .wrap{transition:padding .25s}#root header img{transition:height .25s}
html.hs #root header{box-shadow:0 10px 30px rgba(0,0,0,.22)}html.hs #root header>.wrap{padding-block:8px!important}html.hs #root header>.wrap>a>img{height:36px!important}
.skp{position:fixed;top:-60px;right:16px;z-index:200;background:#38D5EC;color:#062033;padding:10px 16px;border-radius:12px;font-weight:700;text-decoration:none;font-family:'IBM Plex Sans Arabic',sans-serif}.skp:focus{top:12px}
img{content-visibility:auto}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}
html{scroll-behavior:smooth}[id]{scroll-margin-top:86px}
.nav a[aria-current]{color:#38D5EC;font-weight:700}
.mnb{display:none;width:44px;height:44px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer;align-items:center;justify-content:center;flex:none}
.mm{position:fixed;inset:0;z-index:120;background:#061624;color:#EAF6FB;display:flex;flex-direction:column;padding:18px 22px 26px;display:none;font-family:'IBM Plex Sans Arabic',sans-serif;direction:rtl}
.mm.on{display:flex;animation:mmi .22s ease-out}@keyframes mmi{from{opacity:0}to{opacity:1}}
.tst{font-family:'IBM Plex Sans Arabic',sans-serif}
.mm .mmh{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
.mm .mmh img{height:40px}
.mm .mmx{width:44px;height:44px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:transparent;color:#fff;font-size:24px;cursor:pointer}
.mm nav{display:flex;flex-direction:column;overflow:auto}
.mm nav a{color:#EAF6FB;text-decoration:none;font-size:21px;font-weight:700;padding:17px 4px;border-bottom:1px solid rgba(255,255,255,.1);display:flex;justify-content:space-between;align-items:center}
.mm nav a small{font-size:14px;font-weight:500;color:#9DB6C6}
.mm .mmc{margin-top:auto;display:grid;gap:10px;padding-top:18px}
.mm .mmc a{display:flex;justify-content:center;align-items:center;min-height:52px;border-radius:14px;font-weight:700;font-size:18px;text-decoration:none}
.mm .mmc .p{background:#38D5EC;color:#062033}.mm .mmc .s{border:1px solid rgba(255,255,255,.3);color:#fff}
.tst{position:fixed;left:50%;bottom:92px;transform:translate(-50%,20px);background:#0B2238;color:#fff;border:1px solid rgba(255,255,255,.18);padding:11px 18px;border-radius:999px;font-weight:600;font-size:15px;z-index:130;opacity:0;transition:opacity .25s,transform .25s;pointer-events:none;white-space:nowrap;box-shadow:0 12px 30px rgba(0,0,0,.4)}
.tst.on{opacity:1;transform:translate(-50%,0)}
.aud{display:flex;align-items:center;gap:14px;margin:0 0 6px}.aud b{font-size:14px;letter-spacing:.02em;padding:6px 14px;border-radius:999px;background:var(--solBg);color:var(--sol);white-space:nowrap}.aud i{flex:1;height:1px;background:var(--line)}
@container (max-width:860px){.mnb{display:flex}.foot .list a{display:inline-block;padding:9px 0}.hidephone{display:none!important}}
.prg{position:fixed;top:0;right:0;height:3px;width:0;background:linear-gradient(90deg,#38D5EC,#7BE7F5);z-index:140;pointer-events:none}
.mbar{display:none}
@container (max-width:860px){.swp{display:flex!important;overflow-x:auto;scroll-snap-type:x mandatory;gap:12px;margin-inline:-20px;padding-inline:20px;scroll-padding-inline:20px;scrollbar-width:none;-webkit-overflow-scrolling:touch}.swp::-webkit-scrollbar{display:none}.swp>*{flex:0 0 80%;scroll-snap-align:start;min-width:0}.swp.sm>*{flex-basis:62%}.build{height:230vh}.swh{display:block!important}}
.swh{display:none;font-size:13px;color:var(--muted);margin:10px 0 0}
@media (max-width:700px){.mbar{position:fixed;bottom:0;left:0;right:0;z-index:78;display:grid;grid-template-columns:1fr auto;gap:10px;padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:rgba(6,22,36,.94);backdrop-filter:blur(10px);border-top:1px solid rgba(255,255,255,.12);font-family:'IBM Plex Sans Arabic',sans-serif;direction:rtl;transform:translateY(110%);transition:transform .3s}html.fl-on .mbar{transform:none}
.mbar a{display:flex;align-items:center;justify-content:center;gap:8px;min-height:50px;border-radius:14px;font-weight:700;font-size:17px;text-decoration:none}.mbar .p{background:#38D5EC;color:#062033}.mbar .w{background:#1FAF5A;color:#fff;padding:0 18px}
.wa{display:none!important}.nvb{bottom:86px!important;width:56px!important;height:56px!important}.nvt{bottom:100px!important}.nvp{bottom:150px!important}.tst{bottom:150px}body{padding-bottom:74px}}
@media (max-width:700px){.wa,.nvb,.nvt{transition:opacity .3s,transform .3s}html:not(.fl-on) .wa,html:not(.fl-on) .nvb,html:not(.fl-on) .nvt{opacity:0!important;pointer-events:none!important}}
'''
MM_HTML='''<a class="skp" href="#main">تخطّى للمحتوى</a><div class="mm" id="mm" role="dialog" aria-label="القايمة"><div class="mmh"><img src="assets/logo-white.png" alt="TechNova"><button class="mmx" type="button" aria-label="اقفل">×</button></div>
<nav><a href="index.html">الرئيسية</a><a href="education.html">التعليم <small>كورسات لابنك</small></a><a href="solutions.html">المنتجات والحلول <small>للجهات</small></a><a href="index.html#ai">الذكاء الاصطناعي</a><a href="rnd.html">المعمل</a><a href="places.html">الأماكن <small>فرع + 6 شركاء</small></a><a href="projects.html">مشاريع الطلاب</a><a href="wins.html">الإنجازات</a><a href="index.html#faq">أسئلة شائعة</a><a href="index.html#contact">تواصل</a></nav>
<div class="mmc"><a href="#" class="p reqb" data-g="">سجّل ابنك</a><a href="solutions.html" class="s">منتجات وحلول لجهتك</a></div></div>
<div class="tst" id="tst"></div><div class="prg" id="prg"></div>
<div class="mbar"><a href="#" class="p reqb" data-g="">سجّل ابنك</a><a href="#" class="w wa2" aria-label="واتساب">واتساب</a></div>
'''
UX_JS=r'''
(function(){var mm=document.getElementById('mm'),tst=document.getElementById('tst'),tt=0;
function toast(x){tst.textContent=x;tst.classList.add('on');clearTimeout(tt);tt=setTimeout(function(){tst.classList.remove('on');},2200);}
function here(a){try{var u=new URL(a.getAttribute('href'),location.href);return u.hash&&u.pathname.split('/').pop()===(location.pathname.split('/').pop()||'index.html')?u.hash:'';}catch(e){return '';}}
document.addEventListener('click',function(e){var t=e.target;
if(t.closest('.mnb')){mm.classList.add('on');return;}
if(t.closest('.mmx')){mm.classList.remove('on');return;}
var a=t.closest('a');if(!a)return;
if(a.closest('.mm'))mm.classList.remove('on');if(a.classList.contains('wa2')){e.preventDefault();toast('رقم واتساب هيتضاف');return;}
var h=here(a);if(h){var el=document.querySelector(h);if(el){e.preventDefault();el.scrollIntoView({behavior:'smooth'});history.replaceState(null,'',h);}return;}
if(a.getAttribute('href')==='#'&&!a.closest('.reqb')&&!a.classList.contains('wa')&&!a.classList.contains('wa2')&&!a.closest('[data-h]')){toast('الصفحة دي لسه في التصميم');}
});
var prg=document.getElementById('prg');function fl(){var d=document.documentElement;d.classList.toggle('fl-on',scrollY>420);d.classList.toggle('hs',scrollY>30);prg.style.width=Math.min(100,100*scrollY/Math.max(1,d.scrollHeight-innerHeight))+'%';}addEventListener('scroll',fl,{passive:true});fl();
if(location.hash){setTimeout(function(){var el=document.querySelector(location.hash);if(el)el.scrollIntoView();},600);}
})();
'''

DOTS=[('hero','البداية'),('doors','القسمين'),('finder','البرامج'),('groups','المواعيد'),('projects','المشاريع'),('wins','الإنجازات'),('team','الفريق'),('biz','للجهات'),('ai','AI'),('news','الأخبار'),('faq','أسئلة'),('contact','تواصل')]
DOTS_HTML='<nav class="dots" aria-label="أقسام الصفحة">'+''.join('<a href="#%s"><i></i><span>%s</span></a>'%(k,v) for k,v in DOTS)+'</nav>\n'
DOTS_JS=r'''
(function(){var ds=[].slice.call(document.querySelectorAll('.dots a'));if(!ds.length||!('IntersectionObserver' in window))return;
var io=new IntersectionObserver(function(es){es.forEach(function(en){if(en.isIntersecting){var id=en.target.id;ds.forEach(function(a){a.classList.toggle('on',a.getAttribute('href')==='#'+id);});}});},{rootMargin:'-45% 0px -50% 0px'});
ds.forEach(function(a){var el=document.querySelector(a.getAttribute('href'));if(el)io.observe(el);});
function vis(){document.documentElement.classList.toggle('dots-on',scrollY>500);}addEventListener('scroll',vis,{passive:true});vis();})();
'''
def ux(html,page):
    import re
    t0=html.find('<template id="tpl">'); t1=html.find('</template>',t0); assert 0<t0<t1
    head,tpl,tail=html[:t0],html[t0:t1],html[t1:]
    head=head.replace('</style>\n</head>',UX_CSS+'</style>\n</head>',1); assert '.mnb' in head
    head=head+MM_HTML
    def link(txt,href):
        nonlocal tpl
        tpl=re.sub(r'<a href="#"([^>]*)>(\s*(?:<span class="en">)?)'+re.escape(txt)+r'((?:</span>)?\s*)</a>',lambda m:'<a href="%s"%s>%s%s%s</a>'%(href,m.group(1),m.group(2),txt,m.group(3)),tpl)
    def req(txt,g=''):
        nonlocal tpl
        def f(m):
            at=m.group(1)
            at=at.replace('class="','class="reqb ',1) if 'class="' in at else at+' class="reqb"'
            return '<a href="#"%s data-g="%s">%s</a>'%(at,g,m.group(2))
        tpl=re.sub(r'<a href="#"((?:(?!reqb)[^>])*)>(\s*'+re.escape(txt)+r'\s*(?:<[^a][^>]*>[^<]*</[^a>]+>)?\s*)</a>',f,tpl)
    # phone menu button
    tpl,n=re.subn(r'(<a href="#" class="btn b-navy" style="min-height:44px[^>]*>سجّل ابنك</a>)',r'\1<button class="mnb" type="button" aria-label="القايمة"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"></path></svg></button>',tpl,count=1); assert n==1,page
    for x in ('سجّل ابنك','سجّل ابنك في كورس','سجّل في البرنامج ده'): req(x)
    req('جرّب حصة مجاناً','حصة تجريبية'); req('خد الكورس الهدية','الكورس الهدية'); req('اطلب عرض للمدرسة','طلب عرض لمدرسة'); req('اطلب عرض','طلب عرض لجهة'); req('اطلب عرض للفندق','طلب عرض لفندق')
    for txt,href in (('منتجات وحلول لجهتك','solutions.html'),('شوف المعمل','rnd.html'),('كل الكورسات والمواعيد','education.html'),('الكورسات والبرامج','education.html'),('أونلاين ومسجّل','education.html'),('اكتشف مسار ابنك','index.html#finder'),('للجهات','index.html#faq'),('تواصل','index.html#contact'),('مواقع وتطبيقات','solutions.html'),('تطوير البرامج','solutions.html'),('التعاونات التعليمية','solutions.html'),('المنتجات التعليمية','solutions.html'),('عن TechNova','index.html#team'),('صفحة الإنجازات','wins.html'),('شوف معرض المشاريع','projects.html'),('كل الأماكن والمواعيد','places.html')): link(txt,href)
    tpl=re.sub(r'(<a href="education.html"[^>]*>)<span class="en">Education</span></a>',r'\1التعليم</a>',tpl)
    tpl=tpl.replace('<a href="#" class="btn b-out">شوف Education</a>','<a href="education.html" class="btn b-out">شوف قسم التعليم</a>')
    tpl=re.sub(r'<a href="#"((?:(?!reqb)[^>])*)class="((?:(?!reqb)[^"])*)"([^>]*)>(\s*\{\{[^}]*cta[^}]*\}\}\s*)</a>',r'<a href="#"\1class="reqb \2" data-g="طلب عرض"\3>\4</a>',tpl)
    tpl=tpl.replace('>للجهات</a>','>الأسئلة</a>')
    if page=='index':
        def swp(mark,old,new):
            nonlocal tpl
            i=tpl.find(mark); assert i>0,mark; i=tpl.rfind('<section',0,i); j=tpl.find(old,i); assert 0<j<tpl.find('</section>',i),(mark,old)
            tpl=tpl[:j]+new+tpl[j+len(old):]
        swp('مشاريع اتبنت','<div class="gal">','<div class="gal swp">')
        swp('للمسابقة</span>','<div class="comp">','<div class="comp swp">')
        swp('بيعلّم ابنك','<div class="g4">','<div class="g4 swp sm">')
        swp('إيه الجديد في','<div class="g3">','<div class="g3 swp">')
    if page!='solutions': link('احكيلنا عن مشروعك','solutions.html')
    # first section after the header = main; lazy images after the first section
    hb=tpl.find('</header>'); s1=tpl.find('<section',hb)
    if s1>0: tpl=tpl[:s1]+tpl[s1:].replace('<section','<section id="main"',1) if ' id="' not in tpl[s1:tpl.find('>',s1)] else tpl[:s1]+'<span id="main"></span>'+tpl[s1:]
    s2=tpl.find('</section>',s1)
    if s2>0: tpl=tpl[:s2]+re.sub(r'<img (?![^>]*loading=)',r'<img loading="lazy" decoding="async" ',tpl[s2:])
    cur={'education':'education.html','solutions':'solutions.html'}.get(page)
    if cur:
        i=tpl.find('<nav class="nav"'); j=tpl.find('</nav>',i)
        tpl=tpl[:i]+tpl[i:j].replace('<a href="%s"'%cur,'<a href="%s" aria-current="page"'%cur,1)+tpl[j:]
    if page=='index':
        s0=tpl.find('<section'); e_=tpl.rfind('</section>')+10
        pre,body,post=tpl[:s0],tpl[s0:e_],tpl[e_:]
        secs=[x for x in re.split(r'(?=<section)',body) if x.strip()]; assert all(x.count('</section>')==1 for x in secs),'sections not flat'
        def pick(mark):
            r=[s for s in secs if mark in s]; assert len(r)==1,(mark,len(r)); return r[0]
        def withid(s,i): return s if ' id="' in s[:s.find('>')] else s.replace('<section','<section id="%s"'%i,1)
        order=[('id="hero"',None),('عايز إيه من TechNova؟','doors'),('class="lcnt"','numbers'),('كام سنة؟</span>','finder'),('class="gtab"','groups'),('مشاريع اتبنت','projects'),('للمسابقة</span>','wins'),('خد الكورس الهدية','gift'),('بيعلّم ابنك','team'),('تكنولوجيا بتحل مشكلة','biz'),('id="ai"',None),('إيه الجديد في','news'),('الأهالي بيسألوا','faq'),('زورنا أو كلّمنا','contact')]
        out=[]
        for mark,i in order:
            s=pick(mark); out.append(withid(s,i) if i else s)
        dropped=[s for s in secs if s not in [pick(m) for m,_ in order]]; assert len(dropped)==6,len(dropped)
        body=''.join(out)
        # audience divider before the business block
        k=body.find('<section id="biz"'); w=body.find('<div class="wrap">',k)+len('<div class="wrap">'); assert k>0
        body=body[:w]+'<div class="aud"><b>للمدارس والمراكز والفنادق والشركات</b><i></i></div>'+body[w:]
        body=body.replace('اختار المجموعة و<span class="hl">اطلب مكان</span></h2>','اختار المجموعة و<span class="hl">اطلب مكان</span> <span class="smp">مثال</span></h2>',1)
        body=body.replace('الجدول ده من نظامنا مباشرة.','الجدول هيتسحب من نظامنا مباشرة.',1)
        tpl=pre+body+post
        for x,y in (("mf=preload('a/m/m',M)","mf=stage?preload('a/m/m',M):[]"),("  stage.addEventListener('mousemove'","  if(stage)stage.addEventListener('mousemove'"),("  stage.addEventListener('touchmove'","  if(stage)stage.addEventListener('touchmove'"),("sf=preload('a/s/',S)","sf=sec?preload('a/s/',S):[]"),("function onScroll(){tick=false;","function onScroll(){tick=false;if(!sec)return;")):
            assert x in tail,x; tail=tail.replace(x,y,1)
        head=head+DOTS_HTML
        tail=tail[:tail.rfind('</script>')]+DOTS_JS+tail[tail.rfind('</script>'):]
        tail=tail.replace("var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;","var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;try{if(sessionStorage.getItem('tn_i'))reduce=true;sessionStorage.setItem('tn_i','1');}catch(e){}",1); assert 'tn_i' in tail
    i=tail.rfind('</script>'); tail=tail[:i]+UX_JS+tail[i:]
    tail=tail.replace("setTimeout(function(){say('hi',","if(innerWidth>700)setTimeout(function(){say('hi',",1)
    return head+tpl+tail
