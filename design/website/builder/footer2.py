# Owner 10/12: new footer on every dark page (home-v2 = the light draft keeps its own). Last build step.
# CTA band → brand column (contact + social) → 4 link columns (accordions on phones) → bottom bar (© · policies · language · top).
import glob
PROGS=[('explorers','Explorers'),('builders','Builders'),('engineer','Engineer'),('innovators-foundation','Innovators Foundation'),('nova-innovators','Nova Innovators'),('nova-launch','Nova Launch')]
def col(title,links):
    li=''.join(f'<li><a href="{h}"{a}>{t}</a></li>' for t,h,a in links)
    return f'<details class="fcol" open><summary>{title}</summary><ul>{li}</ul></details>'
COLS=(col('التعليم',[('كل البرامج حسب السن','education.html','')]+[(n,f'program-{k}.html','') for k,n in PROGS]+[('أونلاين ومسجّل','education.html#modes',''),('🎁 الكورس الهدية','index.html#gift','')])
     +col('للمدارس والجهات',[('برامج التدريب داخل مؤسستك','solutions.html',''),('TechNova Inside','solutions.html',''),('التجارب التفاعلية','solutions.html#experiences',''),('تطوير الأنظمة والتطبيقات','solutions.html',''),('اطلب استشارة مجانية','#',' class="reqb" data-g="استشارة · من الفوتر"')])
     +col('اكتشف',[('الميديا','media.html',''),('المشاريع','projects.html',''),('البطولات والمسابقات','wins.html',''),('المعمل (R&amp;D)','rnd.html',''),('الأماكن والمواعيد','places.html','')])
     +col('مساعدة',[('الأسئلة الشائعة','index.html#faq',''),('تأكّد من شهادة','index.html#faq',''),('دخول ولي الأمر','#',''),('تواصل معانا','index.html#contact',''),('الوظايف','#','')]))
FOOT=f'''<footer class="foot f2">
<div class="wrap fcta"><img loading="lazy" decoding="async" src="assets/nova-celebrating.webp" alt=""><div><b>جاهز ابنك يبدأ؟</b><small>اختار البرنامج المناسب لسنّه في دقيقة.</small></div><div class="fctab"><a href="register.html" class="btn b-sky">سجّل ابنك</a><a href="#" class="btn b-out reqb" data-g="استشارة · من الفوتر">للجهات: اطلب استشارة</a></div></div>
<div class="wrap fmain">
<div class="fbrand"><img loading="lazy" decoding="async" src="assets/logo-white.png" alt="TechNova"><p>بنعلّم التكنولوجيا… وبنبنيها.<br>من 4 سنين لحد الجامعة، وللمدارس والجهات.</p>
<ul class="fct"><li>📍 الكوثر · الغردقة</li><li>📞 <a href="tel:01233344758" class="en" dir="ltr">01233344758</a> <em class="fdemo">مثال</em></li><li>💬 <a href="#" class="fwa">واتساب</a></li></ul>
<div class="fsoc"><a href="#" aria-label="فيسبوك">f</a><a href="#" aria-label="إنستجرام">◎</a><a href="#" aria-label="تيك توك">♪</a><a href="#" aria-label="يوتيوب">▶</a></div>
<span class="fapp">📱 تطبيق TechNova قريبًا</span></div>
<div class="fcols">{COLS}</div>
</div>
<div class="fbar"><div class="wrap"><span>© 2026 TechNova · كل الحقوق محفوظة</span><nav><a href="#">الشروط والأحكام</a><a href="#">سياسة الخصوصية</a><a href="#">سياسة الاسترداد</a></nav><a href="#top" class="ftop" aria-label="لفوق">↑</a></div></div>
</footer>'''
CSS='''<style>/*F2*/
.foot.f2{background:#04121F;color:#B9D3DF;padding:0;position:relative}
.f2 a{color:#C9DCE7;text-decoration:none}.f2 a:hover{color:#38D5EC}
.f2 .fcta{position:relative;z-index:2;margin-top:-34px;margin-bottom:22px;display:flex;align-items:center;gap:16px;flex-wrap:wrap;background:linear-gradient(110deg,#107090,#0B3B5B);border:1px solid rgba(56,213,236,.35);border-radius:22px;padding:18px 24px;box-shadow:0 18px 40px rgba(0,0,0,.35)}
.f2 .fcta img{height:84px;margin-block:-24px -14px}
.f2 .fcta>div:nth-child(2){flex:1;min-width:200px}.f2 .fcta b{display:block;color:#fff;font-size:21px}.f2 .fcta small{opacity:.85}
.f2 .fctab{display:flex;gap:8px;flex-wrap:wrap}.f2 .fctab .btn{width:auto}
.f2 .fmain{display:grid;grid-template-columns:1.15fr 3fr;gap:36px;padding-block:8px 34px}
.f2 .fbrand img{height:50px;display:block;margin-bottom:12px}.f2 .fbrand p{margin:0 0 14px;line-height:1.8}
.f2 .fct{list-style:none;margin:0 0 14px;padding:0;display:grid;gap:8px;font-size:15px}
.f2 .fdemo{font-style:normal;font-size:11px;color:#F6C35B;border:1px dashed rgba(246,195,91,.6);border-radius:6px;padding:0 6px}
.f2 .fsoc{display:flex;gap:8px;margin-bottom:14px}.f2 .fsoc a{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;border:1px solid rgba(56,213,236,.35);color:#38D5EC;font-weight:900}
.f2 .fsoc a:hover{background:rgba(56,213,236,.14)}
.f2 .fapp{display:inline-block;font-size:13px;border-radius:999px;padding:5px 12px;background:rgba(56,213,236,.1);color:#A8EEF7}
.f2 .fcols{display:grid;grid-template-columns:repeat(4,1fr);gap:20px}
.f2 .fcol summary{list-style:none;color:#fff;font-weight:800;font-size:16px;margin-bottom:10px;cursor:default;pointer-events:none}
.f2 .fcol summary::-webkit-details-marker{display:none}.f2 .fcol summary::before,.f2 .fcol summary::after{display:none}
.f2 .fcol ul{list-style:none;margin:0;padding:0;display:grid;gap:2px}.f2 .fcol a{display:inline-block;padding:6px 0;font-size:15px}
.f2 .fbar{border-top:1px solid rgba(255,255,255,.1);font-size:14px}
.f2 .fbar .wrap{display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding-block:16px}
.f2 .fbar nav{display:flex;gap:16px;flex-wrap:wrap;margin-inline-start:auto}
.f2 .ftop{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;background:#38D5EC;color:#062033!important;font-weight:900}
@media (max-width:900px){.f2 .fmain{grid-template-columns:1fr}.f2 .fcols{grid-template-columns:1fr 1fr}}
@media (max-width:600px){.f2 .fcta{margin-inline:16px;width:auto;flex-direction:column;align-items:stretch;text-align:center}.f2 .fcta img{display:none}.f2 .fctab .btn{flex:1}
.f2 .fcols{grid-template-columns:1fr;gap:0}.f2 .fcol{border-bottom:1px solid rgba(255,255,255,.1)}
.f2 .fcol summary{pointer-events:auto;cursor:pointer;display:flex;justify-content:space-between;padding:14px 0;margin:0}
.f2 .fcol summary::after{display:block!important;content:'+';color:#38D5EC;font-size:20px;line-height:1}.f2 .fcol[open] summary::after{content:'−'}
.f2 .fcol ul{padding-bottom:10px}.f2 .fbar nav{margin-inline-start:0}.f2 .fbar .wrap{justify-content:center;text-align:center}}
</style>'''
JS='''<script>/*F2*/(function(){var m=matchMedia('(max-width:600px)');function s(){document.querySelectorAll('.f2 .fcol').forEach(function(d){d.open=!m.matches})}s();m.addEventListener('change',s);
var fw=document.querySelector('.f2 .fwa'),w=document.querySelector('a.wa');if(fw&&w)fw.addEventListener('click',function(e){e.preventDefault();w.click()});
var t=document.querySelector('.f2 .ftop');if(t)t.addEventListener('click',function(e){e.preventDefault();scrollTo({top:0,behavior:'smooth'})})})();</script>'''
n=0
for f in glob.glob('site/*.html'):
    if f.endswith('home-v2.html'): continue
    h=open(f,encoding='utf-8').read()
    if '/*F2*/' in h: continue
    a=h.find('<footer class="foot">'); e=h.find('</footer>',a)+9
    assert a>0, f
    h=h[:a]+FOOT+h[e:]
    h=h.replace('</head>',CSS+'</head>',1)
    j=h.rfind('</body>'); h=h[:j]+JS+h[j:]
    open(f,'w',encoding='utf-8').write(h); n+=1
print('footer pages',n)
