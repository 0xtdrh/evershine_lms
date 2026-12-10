# J18 (owner 10/12, v2): FAQ side cards.
# Certificate check = the system rule (lib/site/verify.ts): the number alone gives the STATE only (valid / revoked /
# replaced / not found), never the child's name; the QR on the paper (secret code) opens the full details.
# Places = 1 branch + 6 partner places as cards, city filter, «nearest to me» (browser location, asked first).
CERT_DEMO=[
 ('TN-CERT-2026-00001','سليمة'),
 ('TN-CERT-2026-00007','اتلغت'),
 ('TN-CERT-2025-00042','اتبدّلت'),
 ('TN-CERT-2026-00015','مدرّب'),
 ('TN-CERT-2026-99999','مش موجودة'),
]
CITIES=[('hrg','الغردقة',27.2579,33.8116),('sga','سفاجا',26.7292,33.9365),('qsr','القصير',26.1046,34.2779)]
PLACES=[
 # key, city, name, kind(main|partner), area, days, ages, programs, demo?
 ('p0','hrg','الفرع الرئيسي','main','الكوثر · الغردقة','كل أيام الأسبوع','من 4 سنين للجامعة',['كل البرامج','معمل','مسابقات'],False),
 ('p1','hrg','مكان شريك 1','partner','الغردقة','السبت والتلات','6 – 12 سنة',['برمجة','روبوتات'],True),
 ('p2','hrg','مكان شريك 2','partner','الغردقة','الأحد والأربع','4 – 8 سنين',['مستكشفين صغار'],True),
 ('p3','hrg','مكان شريك 3','partner','الغردقة','الاتنين والخميس','8 – 14 سنة',['برمجة','AI'],True),
 ('p4','hrg','مكان شريك 4','partner','الغردقة','الجمعة','6 – 12 سنة',['روبوتات'],True),
 ('p5','sga','مكان شريك 5','partner','سفاجا','السبت','6 – 12 سنة',['برمجة','روبوتات'],True),
 ('p6','qsr','مكان شريك 6','partner','القصير','الأحد','6 – 12 سنة',['برمجة','روبوتات'],True),
]
def _place_cards():
    out=''
    for k,c,n,kind,area,days,ages,progs,demo in PLACES:
        tag='<span class="lpk main">فرع TechNova</span>' if kind=='main' else '<span class="lpk">مكان شريك</span>'
        out+=(f'<article class="lpc" data-city="{c}">'
              f'<div class="lph{" main" if kind=="main" else ""}"><span>{"🏫" if kind=="main" else "🤝"}</span><small>صورة المكان</small>{tag}{"<em class=lpd>مثال</em>" if demo else ""}<b class="lpdist" hidden></b></div>'
              f'<div class="lpb"><b>{n}</b><small>📍 {area}</small><ul><li>📅 {days}</li><li>🧒 {ages}</li></ul>'
              f'<div class="lpg">{"".join(f"<span>{p}</span>" for p in progs)}</div>'
              f'<div class="lpa"><a href="places.html" class="btn b-sky">المواعيد</a><a href="#" class="btn b-out">🧭 الطريق</a></div></div></article>')
    out+=('<article class="lpc on-line" data-city="online"><div class="lph"><span>💻</span><small>من البيت</small><span class="lpk">أونلاين</span></div>'
          '<div class="lpb"><b>أونلاين</b><small>🌍 من أي مكان في مصر</small><ul><li>🎥 حصص مباشرة</li><li>📼 كورسات مسجّلة</li></ul>'
          '<div class="lpa"><a href="education.html" class="btn b-sky">البرامج الأونلاين</a></div></div></article>')
    return out
def _cert():
    chips=''.join(f'<button type="button" data-n="{n}">{lbl}</button>' for n,lbl in CERT_DEMO)
    return f'''<div class="card vc"><div class="vch"><span class="vci">🎓</span><div><h3 class="h3">تأكّد من شهادة</h3><small>أي شهادة من TechNova ليها رقم خاص، تقدر تتأكد منه هنا.</small></div></div>
<form class="vcf" id="vcf" novalidate><input class="inp en" id="vcn" dir="ltr" type="text" autocomplete="off" placeholder="TN-CERT-2026-00001" aria-label="رقم الشهادة"><button class="btn b-sky" type="submit">تأكّد</button></form>
<p class="vchint">الرقم مكتوب تحت على الشهادة، وشكله كده: <span class="en" dir="ltr">TN-CERT-2026-00001</span></p>
<div class="vctry"><span>جرّب بنفسك (أرقام مثال):</span>{chips}</div>
<div class="vcr" id="vcr" hidden aria-live="polite"></div>
<details class="vcp"><summary>🔒 ليه اسم ابنك مش بيظهر بالرقم لوحده؟</summary><p>علشان محدش يكتب أرقام ورا بعض ويعرف أسامي الأطفال. الرقم بيقول بس الشهادة سليمة ولا لأ. الاسم والتفاصيل بتظهر لما تمسح الـ QR اللي على الشهادة نفسها، لأن فيه كود سرّي مع صاحب الشهادة بس.</p></details>
</div>'''
def _places():
    chips='<button type="button" class="on" data-city="all">الكل</button>'+''.join(f'<button type="button" data-city="{k}">{n}</button>' for k,n,_,_ in CITIES)+'<button type="button" data-city="online">أونلاين</button>'
    return f'''<div class="card lc"><div class="lch"><div><p class="kick muted">فين تلاقينا</p><h3 class="h3">فرع + 6 أماكن شريكة + أونلاين</h3></div><button type="button" class="btn b-out lnear" id="lnear">📍 الأقرب ليّا</button></div>
<div class="lchips">{chips}</div>
<p class="lmsg" id="lmsg" hidden></p>
<div class="lrow" id="lrow">{_place_cards()}</div>
<div class="lfoot"><span class="lcount" id="lcount"></span><a href="places.html" class="lall">كل الأماكن والمواعيد ←</a></div>
</div>'''
CL_HTML='<div class="clc">'+_cert()+_places()+'</div>'
CL_CSS='''
#faq .clc{display:flex;flex-direction:column;gap:18px;min-width:0}
#faq .vc{padding:24px;border:1px solid rgba(56,213,236,.3);background:linear-gradient(160deg,rgba(56,213,236,.1),rgba(255,255,255,.03))}
#faq .vch{display:flex;gap:12px;align-items:center;margin-bottom:14px}
#faq .vci{flex:none;width:48px;height:48px;border-radius:14px;display:grid;place-items:center;font-size:24px;background:rgba(56,213,236,.16)}
#faq .vch .h3{margin:0}#faq .vch small{opacity:.8;line-height:1.6}
#faq .vcf{display:flex;gap:8px}#faq .vcf .inp{flex:1;min-width:0;min-height:48px;text-transform:uppercase;letter-spacing:.5px}
#faq .vcf .btn{flex:none;width:auto!important;min-height:48px}
#faq .vchint{margin:8px 0 0;font-size:13px;opacity:.7}
#faq .vctry{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:10px;font-size:13px}
#faq .vctry>span{opacity:.75;margin-inline-end:2px}
#faq .vctry button{border-radius:999px;border:1px dashed rgba(56,213,236,.5);background:transparent;color:#A8EEF7;padding:3px 10px;font:inherit;font-size:12px;cursor:pointer}
#faq .vctry button:hover{background:rgba(56,213,236,.12)}
#faq .vcr{margin-top:14px}#faq .vcr[hidden]{display:none}
#faq .ct{position:relative;background:#FBFDFE;color:#0A1C2B;border-radius:14px;padding:16px 16px 14px;border:3px double #1F7E9F;overflow:hidden}
#faq .ct.st-bad{border-color:#DC2626}#faq .ct.st-old{border-color:#D97706}#faq .ct.st-none{border-color:#94A3B8;background:#F1F5F9}
#faq .cth{display:flex;align-items:center;gap:8px;font-size:12px;color:#4A6272}#faq .cth img{height:22px}
#faq .ctt{font-weight:900;font-size:17px;margin:8px 0 2px}#faq .ctn{font-size:13px;color:#4A6272}
#faq .ctname{margin:10px 0;padding:8px 10px;border-radius:10px;background:#EEF4F7;font-size:13px;color:#4A6272}
#faq .ctmsg{font-size:14px;line-height:1.7;margin:0}
#faq .cts{position:absolute;top:12px;inset-inline-end:12px;transform:rotate(-10deg);border:3px solid currentColor;border-radius:10px;padding:4px 10px;font-weight:900;font-size:14px;background:rgba(255,255,255,.8)}
#faq .st-ok .cts{color:#15803D}#faq .st-bad .cts{color:#DC2626}#faq .st-old .cts{color:#D97706}#faq .st-none .cts{color:#64748B}#faq .st-staff .cts{color:#107090}
#faq .ct .btn{margin-top:10px;min-height:38px;font-size:14px}
#faq .ctdemo{display:inline-block;margin-top:8px;font-size:11px;color:#92400E;background:#FEF3C7;border-radius:6px;padding:1px 8px}
#faq .vcerr{border-radius:12px;padding:12px;background:rgba(246,195,91,.1);border:1px solid rgba(246,195,91,.5);font-size:14px;line-height:1.7}
#faq .vcp{margin-top:12px;border-top:1px dashed rgba(255,255,255,.15);padding-top:10px}
#faq .vcp summary{cursor:pointer;font-size:14px;font-weight:800;color:#A8EEF7;list-style:none}#faq .vcp summary::-webkit-details-marker{display:none}
#faq .vcp summary::before,#faq .vcp summary::after{display:none!important}
#faq .vcp p{margin:8px 0 0;font-size:14px;line-height:1.8;opacity:.9}
#faq .lc{padding:22px;min-width:0}
#faq .lch{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap}
#faq .lch .kick{margin:0}#faq .lch .h3{margin:2px 0 0;font-size:18px}
#faq .lnear{min-height:40px;font-size:14px;width:auto!important}
#faq .lchips{display:flex;gap:6px;overflow-x:auto;padding:12px 0;scrollbar-width:none}
#faq .lchips button{flex:none;border-radius:999px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#fff;padding:6px 13px;font:inherit;font-size:14px;cursor:pointer}
#faq .lchips button.on{background:#38D5EC;border-color:#38D5EC;color:#062033;font-weight:800}
#faq .lmsg{margin:0 0 10px;font-size:14px;border-radius:12px;padding:10px 12px;background:rgba(56,213,236,.1)}
#faq .lmsg[hidden]{display:none}
#faq .lrow{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:8px;scrollbar-width:thin}
#faq .lpc{flex:0 0 236px;scroll-snap-align:start;border-radius:16px;overflow:hidden;background:rgba(255,255,255,.05);border:1px solid rgba(56,213,236,.25);display:flex;flex-direction:column}
#faq .lpc[hidden]{display:none}
#faq .lpc.near{border-color:#38D5EC;box-shadow:0 0 0 2px rgba(56,213,236,.4)}
#faq .lph{position:relative;height:104px;display:grid;place-items:center;align-content:center;gap:2px;background:linear-gradient(135deg,#0A3352,#107090)}
#faq .lph.main{background:linear-gradient(135deg,#107090,#38D5EC)}
#faq .lph>span:first-child{font-size:30px}#faq .lph>small{font-size:11px;opacity:.75}
#faq .lpk{position:absolute;top:8px;inset-inline-start:8px;font-size:11px;font-weight:800;border-radius:999px;padding:2px 8px;background:rgba(6,26,46,.65);color:#fff}
#faq .lpk.main{background:#fff;color:#062033}
#faq .lpd{position:absolute;top:8px;inset-inline-end:8px;font-style:normal;font-size:11px;color:#3B2A00;background:#F6C35B;border-radius:6px;padding:1px 7px}
#faq .lpdist{position:absolute;bottom:8px;inset-inline-end:8px;font-size:12px;background:#38D5EC;color:#062033;border-radius:999px;padding:2px 9px}
#faq .lpdist[hidden]{display:none}
#faq .lpb{padding:12px;display:flex;flex-direction:column;gap:4px;flex:1}
#faq .lpb>b{font-size:16px}#faq .lpb>small{opacity:.8;font-size:13px}
#faq .lpb ul{list-style:none;margin:4px 0;padding:0;font-size:13px;opacity:.9;display:grid;gap:2px}
#faq .lpg{display:flex;flex-wrap:wrap;gap:5px;margin:4px 0 8px}#faq .lpg span{font-size:11px;border:1px solid rgba(255,255,255,.18);border-radius:999px;padding:1px 8px}
#faq .lpa{display:flex;gap:6px;margin-top:auto}#faq .lpa .btn{flex:1;min-height:36px;padding-inline:8px;font-size:13px;width:auto!important}
#faq .lfoot{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px;font-size:14px}
#faq .lcount{opacity:.75}#faq .lall{color:#38D5EC;font-weight:800;text-decoration:none}
'''
CL_JS='''
(function(){var f=document.getElementById('vcf');if(!f)return;var n=document.getElementById('vcn'),r=document.getElementById('vcr');
var LOGO=(document.querySelector('header img')||{}).src||'assets/logo.png';
var DEMO={'TN-CERT-2026-00001':['ok','✓ سليمة','شهادة إتمام مستوى','الشهادة دي سليمة وصادرة من TechNova.'],
'TN-CERT-2026-00007':['bad','⛔ اتلغت','شهادة إتمام مستوى','الشهادة دي اتلغت ومبقتش سارية. لو دي شهادتك كلّمنا.'],
'TN-CERT-2025-00042':['old','🔄 اتبدّلت','شهادة إتمام مستوى','الشهادة دي اتبدّلت بشهادة أحدث (مثلًا بعد تصحيح بيانات).','TN-CERT-2026-00108'],
'TN-CERT-2026-00108':['ok','✓ سليمة','شهادة إتمام مستوى','دي الشهادة الأحدث، وهي سليمة وصادرة من TechNova.'],
'TN-CERT-2026-00015':['staff','✓ مدرّب معتمد','شهادة اعتماد مدرّب','مدرّب معتمد من TechNova، والشهادة سارية.']};
function card(v){var d=DEMO[v];if(!d)return '<div class="ct st-none"><span class="cts">❓ مش موجودة</span><div class="cth"><img src="'+LOGO+'" alt="">TechNova</div><div class="ctt">مفيش شهادة بالرقم ده</div><div class="ctn en" dir="ltr">'+v+'</div><p class="ctmsg" style="margin-top:8px">اتأكد إنك كتبت الرقم صح زي ما هو على الشهادة. لو لسه مش لاقيها كلّمنا.</p><span class="ctdemo">مثال: في الموقع الحقيقي السيستم هو اللي بيرد</span></div>';
var h='<div class="ct st-'+d[0]+'"><span class="cts">'+d[1]+'</span><div class="cth"><img src="'+LOGO+'" alt="">TechNova</div><div class="ctt">'+d[2]+'</div><div class="ctn en" dir="ltr">'+v+'</div>';
if(d[0]!=='staff')h+='<div class="ctname">🔒 الاسم مخفي. امسح الـ QR اللي على الشهادة علشان تشوف الاسم والتفاصيل.</div>';else h+='<div class="ctname">👤 اسم المدرّب بيظهر هنا (شهادات المدرّبين مش بيانات أطفال).</div>';
h+='<p class="ctmsg">'+d[3]+'</p>';if(d[4])h+='<button type="button" class="btn b-navy ctnew" data-n="'+d[4]+'">افتح الشهادة الأحدث ←</button>';
return h+'<span class="ctdemo">مثال: في الموقع الحقيقي السيستم هو اللي بيرد</span></div>'}
function err(t){r.innerHTML='<div class="vcerr">'+t+'</div>';r.hidden=false}
function check(){var v=n.value.trim().replace(/\\s+/g,'');if(!v){err('✍️ اكتب رقم الشهادة الأول. الرقم مكتوب تحت على الشهادة.');n.focus();return}
if(!/^TN-CERT-\\d{4}-\\d{5}$/.test(v)){err('🤔 الرقم ده شكله مش صح. لازم يكون كده: <span class="en" dir="ltr">TN-CERT-2026-00001</span> (السنة 4 أرقام، وبعدها 5 أرقام).');return}
r.innerHTML=card(v);r.hidden=false;var b=r.querySelector('.ctnew');if(b)b.addEventListener('click',function(){n.value=b.dataset.n;check()})}
n.addEventListener('input',function(){var p=n.selectionStart,v=n.value.toUpperCase().replace(/[٠-٩]/g,function(d){return '٠١٢٣٤٥٦٧٨٩'.indexOf(d)});if(v!==n.value){n.value=v;try{n.setSelectionRange(p,p)}catch(e){}}r.hidden=true});
f.addEventListener('submit',function(e){e.preventDefault();check()});
document.querySelectorAll('#faq .vctry button').forEach(function(b){b.addEventListener('click',function(){n.value=b.dataset.n;check()})});
var lc=document.querySelector('#faq .lc'),row=lc.querySelector('#lrow'),cards=[].slice.call(row.querySelectorAll('.lpc')),cnt=lc.querySelector('#lcount'),msg=lc.querySelector('#lmsg');
function filt(c){lc.querySelectorAll('.lchips button').forEach(function(b){b.classList.toggle('on',b.dataset.city===c)});var k=0;cards.forEach(function(x){var ok=c==='all'||x.dataset.city===c;x.hidden=!ok;if(ok)k++});row.scrollLeft=0;cnt.textContent=k===1?'مكان واحد':k===2?'مكانين':k+' أماكن'}
lc.querySelectorAll('.lchips button').forEach(function(b){b.addEventListener('click',function(){filt(b.dataset.city)})});filt('all');
var C={hrg:[27.2579,33.8116],sga:[26.7292,33.9365],qsr:[26.1046,34.2779]};
function km(a,b){var R=6371,t=Math.PI/180,dl=(b[0]-a[0])*t,dn=(b[1]-a[1])*t,x=Math.sin(dl/2)*Math.sin(dl/2)+Math.cos(a[0]*t)*Math.cos(b[0]*t)*Math.sin(dn/2)*Math.sin(dn/2);return 2*R*Math.asin(Math.sqrt(x))}
function near(pos){var best=null,bd=1e9;Object.keys(C).forEach(function(k){var d=km(pos,C[k]);if(d<bd){bd=d;best=k}});filt('all');
cards.forEach(function(x){var b=x.querySelector('.lpdist'),c=C[x.dataset.city];x.classList.toggle('near',x.dataset.city===best);if(c){b.textContent='≈ '+Math.round(km(pos,c))+' كم';b.hidden=false}});
cards.sort(function(a,b){var ca=C[a.dataset.city],cb=C[b.dataset.city];return (ca?km(pos,ca):1e9)-(cb?km(pos,cb):1e9)}).forEach(function(x){row.appendChild(x)});
msg.textContent=bd>150?'📍 إنت بعيد عن أماكننا. الأونلاين هو الأنسب ليك، أو اختار أقرب مكان.':'📍 رتّبنا الأماكن من الأقرب ليك.';msg.hidden=false}
lc.querySelector('#lnear').addEventListener('click',function(){if(!navigator.geolocation){msg.textContent='المتصفح ده مش بيسمح بتحديد المكان. اختار المدينة من فوق.';msg.hidden=false;return}
msg.textContent='📍 بنحدد مكانك… (المتصفح هيسألك الأول)';msg.hidden=false;
navigator.geolocation.getCurrentPosition(function(p){near([p.coords.latitude,p.coords.longitude])},function(){msg.textContent='مقدرناش نعرف مكانك. اختار المدينة من فوق، أو جرّب تاني وسيب المتصفح يحدد المكان.';msg.hidden=false},{timeout:8000,maximumAge:600000})});
window.__tnNear=near;
})();
'''
_p18=post2
def post2(h,page):
    h=_p18(h,page)
    if page=='index' and '/*J18*/' not in h:
        a=h.find('<section id="faq"'); s=h.find('\n<div style="display:flex;flex-direction:column;gap:18px">',a); end=h.find('</section>',a)
        assert 0<a<s<end
        cut=h.rfind('</div>',s,end)  # keep only the wrap's closing </div>
        h=h[:s]+'\n'+CL_HTML+'\n'+h[cut:]
        k=h.rfind('</style>',0,h.find('</head>')); h=h[:k]+'/*J18*/'+CL_CSS+h[k:]
        j=h.rfind('</script>',0,h.rfind('</body>')); h=h[:j]+CL_JS+h[j:]
    return h
