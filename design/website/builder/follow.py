# J20 (owner 10/12 «كله» 1): «هتتابع ابنك إزاي» — real system features (journey map, session report, passport stamps,
# skills, certificate with QR) shown as phone mock screens. Data = «مثال».
FW=[
 ('journey','🗺️','رحلة ابنك','خريطة جزر: كل مستوى جزيرة، وكل حصة محطة. ابنك بيشوف هو وصل لفين، وفاضله إيه، ونجومه.'),
 ('report','📝','تقرير بعد الحصة','بعد كل حصة بيوصلك هو حضر ولا لأ، واتعلّم إيه، والواجب، وكلمة من المدرّب.'),
 ('passport','🛂','جواز سفر وأختام','كل إنجاز بختم في جواز سفر ابنك: أول مشروع، حضور كامل، مسابقة… حاجة يفتخر بيها.'),
 ('skills','📊','مهاراته بتكبر','بتشوف مهاراته بتزيد إزاي: تفكير منطقي، برمجة، إلكترونيات، شغل جماعي.'),
 ('cert','🎓','شهادة ليها رقم وQR','آخر كل مستوى شهادة برقم خاص، أي حد يقدر يتأكد منها من الموقع.'),
]
def _screen(k):
    if k=='journey':
        st=''.join(f'<i class="fwst {c}" style="left:{x}%;top:{y}%">{t}</i>' for c,x,y,t in
            [('d',14,74,'★'),('d',32,56,'★'),('d',50,68,'★'),('n',66,46,'4'),('',82,28,'5')])
        return f'''<div class="fws fwj"><div class="fwt">🗺️ رحلة يوسف</div><div class="fwmap"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M14 74 Q22 56 32 56 T50 68 T66 46 T82 28" fill="none" stroke="#38D5EC" stroke-width="1.6" stroke-dasharray="3 3"/></svg>{st}<span class="fwisl">جزيرة Builders</span></div>
<div class="fwrow"><b>3 من 12 حصة</b><span>⭐⭐⭐</span></div><div class="fwbar"><i style="width:25%"></i></div><p class="fwnote">المحطة الجاية: «الحساس بيشوف» 🔦</p></div>'''
    if k=='report':
        return '''<div class="fws"><div class="fwt">📝 تقرير حصة النهارده</div><div class="fwli"><span>✅ حضر</span><span>⏱️ 90 دقيقة</span></div>
<div class="fwbox"><b>اتعلّم إيه؟</b><p>عمل عربية بتمشي لوحدها وبتقف قدام الحاجز باستخدام حساس المسافة.</p></div>
<div class="fwbox"><b>📚 الواجب</b><p>يغيّر المسافة اللي العربية بتقف عندها ويصوّر فيديو.</p></div>
<div class="fwbox me"><b>💬 كلمة المدرّب</b><p>يوسف ركّز جدًا النهارده وساعد زميله 👏</p></div></div>'''
    if k=='passport':
        sp=''.join(f'<span class="fwsp" style="--r:{r}deg;--c:{c}">{e}<small>{t}</small></span>' for e,t,c,r in
            [('🚀','أول مشروع','#38D5EC',-8),('🔥','حضور كامل','#F59E0B',6),('🏆','مسابقة','#F6C35B',-4),('🤝','زميل مساعد','#4ADE80',9),('💡','فكرة جديدة','#A78BFA',-6),('🔒','','#475569',0)])
        return f'<div class="fws fwp"><div class="fwt">🛂 جواز سفر يوسف</div><div class="fwpg">{sp}</div><p class="fwnote">5 أختام · الختم الجاي: «مخترع صغير»</p></div>'
    if k=='skills':
        sk=''.join(f'<div class="fwsk"><span>{n}</span><div class="fwbar"><i style="width:{v}%;background:{c}"></i></div><b>{v}%</b></div>' for n,v,c in
            [('تفكير منطقي',78,'#38D5EC'),('برمجة',64,'#1F7E9F'),('إلكترونيات',52,'#F59E0B'),('شغل جماعي',85,'#4ADE80'),('عرض الفكرة',47,'#A78BFA')])
        return f'<div class="fws"><div class="fwt">📊 مهارات يوسف</div>{sk}<p class="fwnote">⬆️ البرمجة زادت 12% الشهر ده</p></div>'
    return '''<div class="fws fwc"><div class="fwt">🎓 الشهادات</div><div class="fwcert"><img src="assets/logo.png" alt=""><b>شهادة إتمام مستوى</b><small>Builders · المستوى 1</small><div class="fwqr" aria-hidden="true"></div><span class="en" dir="ltr">TN-CERT-2026-00001</span></div>
<p class="fwnote">أي حد يقدر يتأكد منها من الموقع ← «تأكّد من شهادة»</p></div>'''
def _html():
    items=''.join(f'<button type="button" class="fwi{" on" if i==0 else ""}" data-k="{k}" role="tab" aria-selected="{"true" if i==0 else "false"}"><span class="fwic">{e}</span><span><b>{t}</b><small>{d}</small></span></button>' for i,(k,e,t,d) in enumerate(FW))
    screens=''.join(f'<div class="fwsc{" on" if i==0 else ""}" data-k="{k}">{_screen(k)}</div>' for i,(k,_,_,_) in enumerate(FW))
    return f'''<section id="follow" class="sec fw"><div class="wrap">
<p class="kick t-edu">مش بس حصة</p><h2 class="h2" style="margin-bottom:8px">هتتابع ابنك <span class="hl">خطوة بخطوة</span></h2><p class="lead muted">كل ده موجود في حساب ولي الأمر، من الموبايل.</p>
<div class="fwg"><div class="fwl" role="tablist" aria-label="هتتابع إيه">{items}</div>
<div class="fwph"><div class="fwfr"><div class="fwnotch"></div>{screens}<em class="fwdemo">شكل توضيحي · بيانات مثال</em></div></div></div>
<div class="fwcta"><a href="register.html" class="btn b-sky">سجّل ابنك</a><span>وهيتعملّك حساب ولي أمر تتابع منه كل ده.</span></div>
</div></section>'''
FW_CSS='''
#follow .fwg{display:grid;grid-template-columns:1.2fr 1fr;gap:40px;align-items:center;margin-top:26px}
#follow .fwl{display:grid;gap:10px}
#follow .fwi{display:flex;gap:14px;align-items:flex-start;text-align:start;padding:14px 16px;border-radius:18px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.03);color:inherit;font:inherit;cursor:pointer;position:relative;overflow:hidden;transition:background .2s,border-color .2s}
#follow .fwi:hover{background:rgba(56,213,236,.06)}
#follow .fwi.on{border-color:#38D5EC;background:rgba(56,213,236,.1)}
#follow .fwi.on::after{content:'';position:absolute;bottom:0;inset-inline-start:0;height:3px;background:#38D5EC;animation:fwp 6s linear forwards}
#follow.paused .fwi.on::after{animation:none;width:100%}
@keyframes fwp{from{width:0}to{width:100%}}
#follow .fwic{flex:none;width:44px;height:44px;border-radius:13px;display:grid;place-items:center;font-size:22px;background:rgba(56,213,236,.14)}
#follow .fwi b{display:block;font-size:17px}#follow .fwi small{display:block;opacity:.8;line-height:1.7;font-size:14px;margin-top:2px}
#follow .fwi:not(.on) small{display:none}
#follow .fwph{display:grid;place-items:center}
#follow .fwfr{position:relative;width:290px;height:560px;border-radius:40px;padding:14px;background:#0B1F33;border:2px solid rgba(56,213,236,.35);box-shadow:0 30px 60px rgba(0,0,0,.45),inset 0 0 0 6px #061423}
#follow .fwnotch{position:absolute;top:14px;left:50%;transform:translateX(-50%);width:90px;height:20px;border-radius:0 0 14px 14px;background:#061423;z-index:2}
#follow .fwsc{display:none;height:100%;border-radius:28px;overflow:hidden;background:#F4F8FB;color:#0A1C2B}
#follow .fwsc.on{display:block;animation:fwin .45s ease}
@keyframes fwin{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
#follow .fws{height:100%;padding:38px 14px 14px;display:flex;flex-direction:column;gap:10px;font-size:13px}
#follow .fwt{font-weight:900;font-size:15px}
#follow .fwnote{margin:auto 0 0;font-size:12px;background:#E3F3F8;border-radius:10px;padding:8px 10px;color:#0E5873}
#follow .fwbar{display:flex;height:8px;border-radius:9px;background:#DCE7EE;overflow:hidden;flex:1}#follow .fwbar i{display:block;height:100%;background:#38D5EC;border-radius:9px}
#follow .fwmap{direction:ltr;position:relative;height:250px;border-radius:18px;background:radial-gradient(ellipse 30% 22% at 28% 66%,#9FE3C7 98%,transparent),radial-gradient(ellipse 26% 22% at 74% 38%,#B7EBD6 98%,transparent),linear-gradient(180deg,#7FD3EA,#4FB6D8)}
#follow .fwmap svg{position:absolute;inset:0;width:100%;height:100%}
#follow .fwst{position:absolute;transform:translate(-50%,-50%);width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-weight:900;background:#fff;color:#94A3B8;border:3px solid #CBD5E1;font-size:13px}
#follow .fwst.d{background:#F6C35B;color:#7C4A03;border-color:#fff}#follow .fwst.n{background:#107090;color:#fff;border-color:#fff;box-shadow:0 0 0 5px rgba(16,112,144,.3);animation:fwpulse 1.6s infinite}
@keyframes fwpulse{50%{box-shadow:0 0 0 10px rgba(16,112,144,0)}}
#follow .fwisl{position:absolute;bottom:8px;inset-inline-start:8px;background:rgba(255,255,255,.85);border-radius:8px;padding:2px 8px;font-size:11px;font-weight:800}
#follow .fws>.fwbar{flex:none}#follow .fwrow{display:flex;justify-content:space-between;align-items:center}
#follow .fwli{display:flex;gap:8px}#follow .fwli span{background:#DCFCE7;color:#166534;border-radius:999px;padding:3px 10px;font-weight:700}
#follow .fwli span+span{background:#E2E8F0;color:#334155}
#follow .fwbox{background:#fff;border-radius:12px;padding:10px;box-shadow:0 1px 3px rgba(0,0,0,.06)}#follow .fwbox p{margin:4px 0 0;line-height:1.7}
#follow .fwbox.me{background:#FEF9E7}
#follow .fwpg{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:12px;border-radius:14px;background:#0E3B5A;background-image:repeating-linear-gradient(45deg,rgba(255,255,255,.03) 0 6px,transparent 6px 12px)}
#follow .fwsp{aspect-ratio:1;border-radius:50%;border:3px dashed var(--c);color:var(--c);display:grid;place-items:center;align-content:center;font-size:26px;transform:rotate(var(--r));background:rgba(255,255,255,.05)}
#follow .fwsp small{font-size:10px;font-weight:800;color:#fff}
#follow .fwsk{display:flex;align-items:center;gap:8px}#follow .fwsk span{width:82px;flex:none;font-weight:700}#follow .fwsk b{width:34px;text-align:end;font-size:12px}
#follow .fwcert{background:#fff;border:3px double #1F7E9F;border-radius:14px;padding:16px;display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center}
#follow .fwcert img{height:30px}#follow .fwcert b{font-size:15px}#follow .fwcert small{color:#4A6272}
#follow .fwqr{width:86px;height:86px;margin:6px 0;background:conic-gradient(#0A1C2B 25%,#fff 0 50%,#0A1C2B 0 75%,#fff 0) 0 0/17px 17px;border:5px solid #0A1C2B;border-radius:6px}
#follow .fwcert .en{font-size:11px;color:#4A6272}
#follow .fwdemo{position:absolute;bottom:-30px;left:0;right:0;text-align:center;font-style:normal;font-size:12px;color:#F6C35B}
#follow .fwcta{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:44px}#follow .fwcta .btn{width:auto}#follow .fwcta span{opacity:.8}
@container (max-width:860px){#follow .fwg{grid-template-columns:1fr;gap:20px}#follow .fwl{display:flex;overflow-x:auto;scrollbar-width:none;gap:8px}#follow .fwi{flex:none;padding:8px 12px;align-items:center}#follow .fwi small{display:none!important}#follow .fwic{width:32px;height:32px;font-size:17px}#follow .fwi b{font-size:14px}#follow .fwph{order:2}#follow .fwdesc{display:block}}
@media (max-width:860px){#follow .fwg{grid-template-columns:1fr;gap:20px}#follow .fwl{display:flex;overflow-x:auto;scrollbar-width:none;gap:8px}#follow .fwi{flex:none;padding:8px 12px;align-items:center}#follow .fwi small{display:none!important}#follow .fwic{width:32px;height:32px;font-size:17px}#follow .fwi b{font-size:14px}#follow .fwph{order:2}}
#follow .fwdesc{display:none;margin:0;text-align:center;opacity:.85;line-height:1.8}
@media (max-width:860px){#follow .fwdesc{display:block}}
@media (max-width:360px){#follow .fwfr{width:262px;height:520px}}
@media (prefers-reduced-motion:reduce){#follow .fwsc.on,#follow .fwst.n{animation:none}#follow .fwi.on::after{animation:none;width:100%}}
'''
FW_JS='''
(function(){var s=document.getElementById('follow');if(!s)return;var it=[].slice.call(s.querySelectorAll('.fwi')),sc=s.querySelectorAll('.fwsc'),d=s.querySelector('.fwdesc'),i=0,t=null,seen=false;
function go(n,user){i=(n+it.length)%it.length;it.forEach(function(b,j){b.classList.toggle('on',j===i);b.setAttribute('aria-selected',j===i)});sc.forEach(function(x,j){x.classList.toggle('on',j===i)});
if(d)d.textContent=it[i].querySelector('small').textContent;var b=it[i];if(b.parentNode.scrollWidth>b.parentNode.clientWidth)b.parentNode.scrollTo({left:b.offsetLeft-b.parentNode.clientWidth/2+b.offsetWidth/2,behavior:'smooth'});
var a=b;a.style.animation='none';a.offsetWidth;a.style.animation='';if(user){s.classList.add('paused');clearInterval(t);t=null}}
it.forEach(function(b,j){b.addEventListener('click',function(){go(j,true)})});
var rm=matchMedia('(prefers-reduced-motion: reduce)').matches;
if('IntersectionObserver' in window)new IntersectionObserver(function(e){e.forEach(function(x){if(x.isIntersecting&&!seen&&!rm&&!s.classList.contains('paused')){seen=true;t=setInterval(function(){go(i+1)},6000)}})},{threshold:.4}).observe(s);
go(0);})();
'''
_p20=post2
def post2(h,page):
    h=_p20(h,page)
    if page=='index' and '/*J20*/' not in h:
        html=_html().replace('<div class="fwph">','<p class="fwdesc"></p><div class="fwph">')
        a=h.find('<section id="media"'); assert a>0
        h=h[:a]+html+h[a:]
        k=h.rfind('</style>',0,h.find('</head>')); h=h[:k]+'/*J20*/'+FW_CSS+h[k:]
        j=h.rfind('</script>',0,h.rfind('</body>')); h=h[:j]+FW_JS+h[j:]
    return h
