# Owner 10/12 decisions: division names, hero lines, chips, buttons, call/consult forms, «سجّل الآن» journey.
import re,glob,os
KIDS='للأطفال والشباب'; ORGS='للمدارس والجهات'
J_CSS=r'''
.dc2{display:flex;flex-direction:column;gap:12px;padding:20px 22px;border-radius:20px;background:rgba(10,36,58,.72);border:1px solid rgba(56,213,236,.28);backdrop-filter:blur(8px);color:#fff}
.dc2.o{border-color:rgba(139,151,255,.35)}
.dc2 .t{display:flex;align-items:center;gap:12px}.dc2 .t .gi{flex:none}
.dc2 h2{margin:0;font-size:clamp(20px,2vw,24px)}.dc2 .t small{display:block;color:#BFE3EE;font-size:14px;font-weight:500;margin-top:2px}
.chp{display:flex;flex-wrap:wrap;gap:7px}.chp a{font-size:13.5px;font-weight:600;padding:5px 11px;border-radius:999px;background:rgba(56,213,236,.12);color:#CFF6FC;text-decoration:none;border:1px solid rgba(56,213,236,.25)}.chp a:hover{background:rgba(56,213,236,.25)}
.dc2.o .chp a{background:rgba(139,151,255,.12);border-color:rgba(139,151,255,.3);color:#E0E3FF}
.dc2 .ac{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:auto}.dc2 .ac .btn{min-height:46px;padding:10px 18px;font-size:16px}
.dc2 .ac .ln{color:#BFE3EE;font-weight:700;text-decoration:none;font-size:15px}.dc2 .ac .ln:hover{color:#fff}
.hl2{display:flex;flex-direction:column;gap:6px;margin:0;max-width:760px}.hl2 p{margin:0;font-size:clamp(16px,1.35vw,19px);line-height:1.75;color:#D8E9F1}.hl2 b{color:#fff}
.orgl{display:inline-flex;gap:6px;align-items:center;color:#BFE3EE;font-weight:700;text-decoration:none;font-size:15px;margin-top:4px}.orgl:hover{color:#fff}
.rq select,.rq textarea{border-radius:12px;border:1.5px solid #C9DCE7;padding:0 14px;font:500 16px inherit;font-family:inherit;background:#fff;color:#0B2238}.rq select{height:50px}.rq textarea{min-height:80px;padding:12px 14px;resize:vertical}
.rq .two{display:grid;grid-template-columns:1fr 1fr;gap:10px}.rq .opt{font-size:13px;color:#6A8294}
@container (max-width:860px){.hvc .wrap>.hl2{order:3}.hvc .wrap>.row{order:4}.hvc .wrap>.orgl{order:5;align-self:flex-start}.hvc .wrap>.hvf{order:6}.hvc .wrap>.g3{order:7}.hl2 p{font-size:15.5px}}
.rq form{max-height:calc(100dvh - 32px);overflow-y:auto;overflow-x:hidden}
.rq input,.rq select,.rq textarea{box-sizing:border-box;width:100%;min-width:0}.rq .two>*{min-width:0}
'''
CALL_FORM='''<div class="fm"><h3 id="rqh">اطلب مكالمة</h3><p id="rqp">سيب بياناتك، والسكرتيرة هتكلمك في ساعات العمل وتساعدك تختار وتسجّل.</p>
<div class="gsel" id="rqg"></div>
<div class="cl"><input type="text" placeholder="الاسم" aria-label="الاسم"><input type="tel" placeholder="رقم الموبايل (واتساب)" aria-label="رقم الموبايل" inputmode="tel" style="margin-top:12px">
<select aria-label="سن الطفل" style="margin-top:12px;width:100%"><option>سن الطفل أو الطالب</option><option>4–6 سنين</option><option>7–9 سنين</option><option>10–12 سنة</option><option>13–15 سنة</option><option>16–18 سنة</option><option>جامعة</option></select>
<input type="text" placeholder="بيحب إيه؟ (اختياري)" aria-label="بيحب إيه" style="margin-top:12px;width:100%"></div>
<div class="cs" style="display:none"><input type="text" placeholder="اسم الجهة" aria-label="اسم الجهة" style="width:100%"><div class="two" style="margin-top:12px"><select aria-label="نوع الجهة"><option>نوع الجهة</option><option>مدرسة</option><option>حضانة</option><option>مركز تعليمي</option><option>فندق أو مكان سياحي</option><option>شركة</option><option>جهة تانية</option></select><input type="text" placeholder="المدينة" aria-label="المدينة"></div>
<select aria-label="محتاجين إيه" style="margin-top:12px;width:100%"><option>محتاجين إيه؟</option><option>برامج تدريب عندكم</option><option>TechNova Inside</option><option>تجهيز معمل</option><option>تجارب تفاعلية</option><option>أنظمة وتطبيقات</option><option>حاجة تانية</option></select>
<div class="two" style="margin-top:12px"><input type="text" placeholder="اسم المسؤول" aria-label="اسم المسؤول"><input type="tel" placeholder="الموبايل" aria-label="الموبايل" inputmode="tel"></div>
<textarea placeholder="احكيلنا باختصار (اختياري)" aria-label="تفاصيل" style="margin-top:12px;width:100%"></textarea></div>
<button type="button" class="send" id="rqs">اطلب المكالمة</button><button type="button" class="x">مش دلوقتي</button></div>'''
MODE_JS=r'''
document.addEventListener('click',function(e){var r=e.target.closest('.reqb');if(!r)return;var g=r.getAttribute('data-g')||'',c=g.indexOf('استشارة')===0,f=document.querySelector('.rq');if(!f)return;
f.querySelector('.cl').style.display=c?'none':'block';f.querySelector('.cs').style.display=c?'block':'none';
document.getElementById('rqh').textContent=c?'اطلب استشارة مجانية':'اطلب مكالمة';
document.getElementById('rqp').textContent=c?'احكيلنا عن جهتك ومحتاجين إيه، وفريق الجهات هيتواصل معاك في ساعات العمل.':'سيب بياناتك، والسكرتيرة هتكلمك في ساعات العمل وتساعدك تختار وتسجّل.';
document.getElementById('rqs').textContent=c?'ابعت الطلب':'اطلب المكالمة';
setTimeout(function(){var el=document.getElementById('rqg');var s=g.replace(/^استشارة( · )?/,'');el.textContent=s;el.style.display=s?'block':'none';},0);},true);
'''
SVG_AR='<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>'
def chips(items): return '<div class="chp">'+''.join(f'<a href="{h}">{t}</a>' for t,h in items)+'</div>'
KCH=[('في الفرع','places.html'),('في أماكن شريكة','places.html'),('أونلاين','education.html'),('One-to-One','education.html'),('كورسات مسجّلة','education.html'),('معسكرات','education.html'),('مسابقات','wins.html')]
OCH=[('برامج تدريب عندكم','solutions.html'),('TechNova Inside','solutions.html'),('تجهيز معامل','solutions.html'),('تجارب تفاعلية','solutions.html'),('أنظمة وتطبيقات','solutions.html'),('حلول حسب الطلب','solutions.html')]
def doors(gi1,gi2):
    return ('<div class="g3 g2x" style="margin-top:clamp(18px,3cqi,40px)">'
     f'<div class="dc2 up"><div class="t">{gi1}<span><h2>{KIDS}</h2><small>كورسات تكنولوجيا من 4 سنين للجامعة</small></span></div>{chips(KCH)}<div class="ac"><a href="register.html" class="btn" style="background:#38D5EC;color:#062033">سجّل الآن</a><a href="education.html" class="ln">شوف البرامج ←</a></div></div>'
     f'<div class="dc2 o up"><div class="t">{gi2}<span><h2>{ORGS}</h2><small>برامج وأنظمة وحلول لمؤسستك</small></span></div>{chips(OCH)}<div class="ac"><a href="#" class="reqb btn" data-g="استشارة" style="background:#8B97FF;color:#0B1240">اطلب استشارة</a><a href="solutions.html" class="ln">شوف الحلول ←</a></div></div>'
     '</div>')
def fix_reqb(h,page):
    def f(m):
        a,txt=m.group(1),m.group(2); g=re.search(r'data-g="([^"]*)"',a); g=g.group(1) if g else ''
        plain=re.sub(r'<[^>]+>','',txt).strip()
        if g.startswith('استشارة'): return m.group(0)
        org = page=='solutions' or 'عرض' in g or 'Inside' in g or 'عرض' in plain or 'شراكة' in plain or 'شراكة' in g
        if org: return '<a'+a.replace('data-g="'+g+'"','data-g="استشارة'+(' · '+g if g and g!='طلب عرض' else '')+'"')+'>'+txt+'</a>'
        if plain in ('اطلب مكالمة',): return m.group(0)
        a2=re.sub(r'\s*data-g="[^"]*"','',a); a2=re.sub(r'href="[^"]*"','href="register.html"',a2); a2=a2.replace('reqb ','').replace(' reqb','').replace('class="reqb"','')
        txt2=txt.replace('اطلب مكان في','احجز مكان في').replace('اطلب مكانك','احجز مكانك').replace('اطلب مكان لابنك','سجّل الآن').replace('اطلب مكان','احجز مكان').replace('سجّل ابنك في كورس','سجّل الآن').replace('سجّل ابنك','سجّل الآن')
        return '<a'+a2+'>'+txt2+'</a>'
    return re.sub(r'<a((?:(?!</a>)[^>])*\breqb\b[^>]*)>(.*?)</a>',f,h,flags=re.S)
def post(h,page):
    if 'J_CSS_ON' in h: return h
    h=h.replace('</style>','/*J_CSS_ON*/'+J_CSS+'</style>',1)
    # call/consult form
    h=re.sub(r'<div class="fm"><h3>اطلب مكان</h3>.*?<button type="button" class="x">مش دلوقتي</button></div>',lambda m:CALL_FORM,h,count=1,flags=re.S)
    h=h.replace('aria-label="اطلب مكان"><form','aria-label="اطلب مكالمة أو استشارة"><form',1)
    h=h.replace('<p>هنكلمك في أقرب وقت في ساعات العمل. (ده نموذج تصميم — الطلب ما اتبعتش فعلاً.)</p>','<p>هنتواصل معاك في أقرب وقت في ساعات العمل. (ده نموذج تصميم: الطلب ما اتبعتش فعلاً.)</p>')
    h=h.replace('<a href="#" class="go reqb" data-g="">اطلب مكان لابنك</a>','<a href="register.html" class="go">سجّل الآن</a>')
    # header / menu / phone bar
    h=re.sub(r'<a href="#" class="reqb btn b-navy"([^>]*) data-g="">سجّل ابنك</a>',r'<a href="register.html" class="btn b-navy"\1>سجّل الآن</a>',h)
    h=h.replace('<div class="mmc"><a href="#" class="p reqb" data-g="">سجّل ابنك</a><a href="solutions.html" class="s">منتجات وحلول لجهتك</a></div>','<div class="mmc"><a href="register.html" class="p">سجّل الآن</a><a href="#" class="s reqb" data-g="">اطلب مكالمة</a><a href="#" class="s reqb" data-g="استشارة">للجهات: اطلب استشارة</a></div>')
    h=h.replace('<div class="mbar"><a href="#" class="p reqb" data-g="">سجّل ابنك</a>','<div class="mbar"><a href="register.html" class="p">سجّل الآن</a>')
    h=re.sub(r'(<div class="mbar"><a href="#" class="p reqb") data-g="[^"]*">[^<]*</a>',r'<div class="mbar"><a href="register.html" class="p">سجّل الآن</a>',h)
    h=h.replace('<a href="#" class="qzb">اكتشف مسار ابنك <small>دقيقة واحدة</small></a>','<a href="register.html">سجّل الآن <small>حساب + تحديد المسار</small></a>')
    h=h.replace('<a href="education.html">التعليم <small>كورسات لابنك</small></a>',f'<a href="education.html">{KIDS} <small>كورسات من 4 سنين للجامعة</small></a>')
    h=h.replace('<a href="solutions.html">المنتجات والحلول <small>للجهات</small></a>',f'<a href="solutions.html">{ORGS} <small>برامج وأنظمة وحلول</small></a>')
    h=re.sub(r'(<a href="education\.html"[^>]*>)\s*التعليم\s*</a>',r'\1'+KIDS+'</a>',h)
    h=re.sub(r'(<a href="solutions\.html"[^>]*>)\s*المنتجات والحلول\s*</a>',r'\1'+ORGS+'</a>',h)
    h=h.replace('TechNova Education',KIDS).replace('TechNova · المنتجات والحلول',ORGS).replace('<title>TechNova — المنتجات والحلول','<title>TechNova — '+ORGS)
    # quiz buttons → journey
    h=re.sub(r'<a href="#" class="([^"]*)\bqzb\b([^"]*)"([^>]*)>([^<]*)</a>',lambda m:'<a href="register.html" class="'+(m.group(1)+m.group(2)).strip()+'"'+m.group(3)+'>'+('سجّل الآن' if ('اختبار' in m.group(4) or 'مسار' in m.group(4) or 'Nova' in m.group(4)) else m.group(4))+'</a>',h)
    h=fix_reqb(h,page)
    if page=='index':
        h=re.sub(r'<p class="lead up" style=";margin:0">[^<]*</p>','<div class="hl2 up"><p><b>'+KIDS+':</b> تعلُّم التكنولوجيا وبناؤها بمشاريع حقيقية، من عمر 4 سنوات حتى الجامعة.</p><p><b>'+ORGS+':</b> حلول تكنولوجيا متكاملة لمؤسستك: برامج تدريب، ومناهج وأنظمة جاهزة، وتجارب تفاعلية، وحلول مصمَّمة خصيصًا لاحتياجاتك.</p></div>',h,count=1)
        h=re.sub(r'<div class="row up" style=";align-items:center">.*?</div>','<div class="row up" style=";align-items:center"><a href="register.html" class="btn" style="background:#38D5EC;color:#062033">سجّل الآن</a><a href="#" class="reqb btn" data-g="" style="background:transparent;color:#fff;border:2px solid rgba(255,255,255,.7)">اطلب مكالمة</a></div><a href="#" class="reqb orgl up" data-g="استشارة">'+ORGS+': اطلب استشارة '+SVG_AR+'</a>',h,count=1,flags=re.S)
        m=re.search(r'<div class="g3 g2x"[^>]*>(<a href="education\.html".*?</a>)(<a href="solutions\.html".*?</a>)</div>',h,re.S)
        assert m,'doors'
        g1=re.search(r'<span class="gi">.*?</span>',m.group(1),re.S).group(0); g2=re.search(r'<span class="gi">.*?</span>',m.group(2),re.S).group(0)
        h=h[:m.start()]+doors(g1,g2)+h[m.end():]
        assert 'سجّل ابنك في كورس' not in h and 'hl2' in h
    h=h.replace('</script>\n</body>',MODE_JS+'</script>\n</body>',1) if '</script>\n</body>' in h else h.replace('</body>','<script>'+MODE_JS+'</script></body>',1)
    return h
exec(open('journey2.py',encoding='utf-8').read())
if __name__=='__main__':
    for p in glob.glob('site/*.html'):
        n=os.path.basename(p)[:-5]
        if n in ('home-v2',): continue
        h=open(p,encoding='utf-8').read(); h2=post2(post(h,n),n)
        open(p,'w',encoding='utf-8').write(h2); print(n,len(h),'->',len(h2),'reqb',h2.count('reqb'),'reg',h2.count('register.html'))
