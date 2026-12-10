# J19 (owner 10/12): «تواصل» — 3 ways (WhatsApp / call / visit), a form that changes by who you are (parent / organisation)
# → in the real site it lands in the CRM (touchContact), social links. Unknown facts are marked «مثال».
_PROGS=['Explorers (4–6)','Builders','Engineer','Innovators Foundation','Nova Innovators','Nova Launch']
_ORGT=['مدرسة','حضانة','فندق','شركة','جمعية','مركز تعليمي','جامعة','نادي / مركز شباب','جهة حكومية','حاجة تانية']
def _opts(xs,first): return f'<option value="">{first}</option>'+''.join(f'<option>{x}</option>' for x in xs)
CT_HTML=f'''<section id="contact" class="sec alt ct2"><div class="wrap">
<div class="cth2"><img loading="lazy" decoding="async" src="assets/nova-pointing.webp" alt="Nova"><div><p class="kick muted">تواصل</p><h2 class="h2">إحنا هنا علشانك</h2><p class="lead">اختار الطريقة اللي تريّحك، وهنرد عليك في ساعات العمل.</p></div></div>
<div class="cways">
<a class="cw wa2" href="#" data-wa="عايز أسأل عن كورسات TechNova"><span class="cwi">💬</span><b>واتساب</b><small>أسرع طريقة، ابعت سؤالك ونرد عليك</small><span class="cwg">ابعت رسالة ←</span></a>
<a class="cw" href="tel:01233344758"><span class="cwi">📞</span><b>اتصل بينا</b><small class="en" dir="ltr">01233344758</small><span class="cwg">اتصل دلوقتي ←</span><em class="cdemo">رقم مثال</em></a>
<div class="cw"><span class="cwi">📍</span><b>زورنا في الفرع</b><small>الكوثر · الغردقة<br>السبت – الخميس · 10 الصبح – 9 بالليل</small><a class="cwg" href="#" target="_blank" rel="noopener">افتح على الخريطة ←</a><em class="cdemo">المواعيد مثال</em></div>
</div>
<div class="cform card">
<div class="cfh"><h3 class="h3">سيب رقمك وهنكلمك</h3><div class="cwho" role="tablist" aria-label="إنت مين؟"><span>إنت مين؟</span><button type="button" class="on" data-w="p">👨‍👩‍👧 ولي أمر</button><button type="button" data-w="o">🏢 جهة أو مؤسسة</button></div></div>
<form id="cfm" novalidate>
<div class="cgrid">
<label class="for-o" hidden>اسم الجهة<input name="org" type="text" autocomplete="organization"></label>
<label class="for-o" hidden>نوع الجهة<select name="otype">{_opts(_ORGT,'اختار…')}</select></label>
<label>اسمك<input name="name" type="text" autocomplete="name" required></label>
<label>الموبايل<input name="phone" type="tel" dir="ltr" inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx" required></label>
<label class="for-p">سن ابنك<select name="age">{_opts([f"{i} سنين" if i<11 else f"{i} سنة" for i in range(4,18)]+['جامعة'],'اختار…')}</select></label>
<label class="for-p">البرنامج اللي يهمك<select name="prog">{_opts(_PROGS+['مش عارف، ساعدوني أختار'],'اختار…')}</select></label>
<label class="wide">{'<span class="for-p">عايز تسأل عن إيه؟ (اختياري)</span><span class="for-o" hidden>محتاجين إيه؟</span>'}<textarea name="msg" rows="3"></textarea></label>
</div>
<p class="cerr" id="cerr" hidden></p>
<div class="cfa"><button class="btn b-sky" type="submit">ابعت ←</button><small>🔒 رقمك بيستخدم علشان نكلمك بس، ومش بيتشارك مع حد.</small></div>
</form>
<div class="cdone" id="cdone" hidden></div>
</div>
<div class="csoc"><span>تابعنا</span><a href="#" aria-label="فيسبوك">f</a><a href="#" aria-label="إنستجرام">◎</a><a href="#" aria-label="تيك توك">♪</a><a href="#" aria-label="يوتيوب">▶</a><em class="cdemo">اللينكات قريبًا</em></div>
</div></section>'''
CT_CSS='''
#contact.ct2 .cth2{display:flex;align-items:center;gap:16px;margin-bottom:22px}
#contact.ct2 .cth2 img{width:96px;flex:none;filter:drop-shadow(0 10px 20px rgba(56,213,236,.35))}
#contact.ct2 .cth2 .h2{margin:2px 0 4px}#contact.ct2 .cth2 .lead{margin:0;opacity:.85}#contact.ct2 .cth2 .kick{margin:0}
#contact .cways{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:18px}
#contact .cw{position:relative;display:flex;flex-direction:column;gap:6px;padding:20px;border-radius:20px;background:rgba(255,255,255,.05);border:1px solid rgba(56,213,236,.25);color:inherit;text-decoration:none;transition:transform .2s,border-color .2s,background .2s}
#contact a.cw:hover,#contact .cw:hover{transform:translateY(-3px);border-color:#38D5EC;background:rgba(56,213,236,.08)}
#contact .cw.wa2{background:linear-gradient(150deg,rgba(37,211,102,.18),rgba(255,255,255,.04));border-color:rgba(37,211,102,.5)}
#contact .cwi{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;font-size:22px;background:rgba(56,213,236,.14)}
#contact .cw b{font-size:18px}#contact .cw small{opacity:.8;line-height:1.7;font-size:14px}
#contact .cwg{margin-top:auto;padding-top:6px;color:#38D5EC;font-weight:800;text-decoration:none}#contact .wa2 .cwg{color:#4ADE80}
#contact .cdemo{position:absolute;top:12px;inset-inline-end:12px;font-style:normal;font-size:11px;color:#F6C35B;border:1px dashed rgba(246,195,91,.6);border-radius:8px;padding:0 7px}
#contact .cform{padding:24px}
#contact .cfh{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}#contact .cfh .h3{margin:0}
#contact .cwho{display:flex;align-items:center;gap:6px;flex-wrap:wrap}#contact .cwho>span{opacity:.75;font-size:14px}
#contact .cwho button{border-radius:999px;border:1px solid var(--line);background:transparent;color:inherit;padding:7px 14px;font:inherit;font-size:14px;cursor:pointer}
#contact .cwho button.on{background:#38D5EC;border-color:#38D5EC;color:#062033;font-weight:800}
#contact .cgrid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
#contact .cgrid label{display:flex;flex-direction:column;gap:6px;font-weight:700;font-size:14px}#contact .cgrid label[hidden],#contact .cgrid [hidden]{display:none}
#contact .cgrid .wide{grid-column:1/-1}
#contact .cgrid input,#contact .cgrid select,#contact .cgrid textarea{min-height:48px;border:1px solid var(--line);border-radius:12px;padding:0 14px;font-family:inherit;font-size:16px;background:var(--bg);color:var(--ink);font-weight:400}
#contact .cgrid textarea{padding:10px 14px;resize:vertical}
#contact .cgrid .bad{border-color:#F87171;box-shadow:0 0 0 2px rgba(248,113,113,.25)}
#contact .cerr{margin:12px 0 0;color:#FCA5A5;font-size:14px}#contact .cerr[hidden]{display:none}
#contact .cfa{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:16px}#contact .cfa .btn{min-width:160px;width:auto}#contact .cfa small{opacity:.7}
#contact .cdone[hidden]{display:none}
#contact .cdone{text-align:center;padding:26px 10px}#contact .cdone .big{font-size:44px}#contact .cdone b{display:block;font-size:20px;margin:6px 0}
#contact .cdone p{margin:6px 0;opacity:.85;line-height:1.8}#contact .cdone .cdemo{position:static;display:inline-block;margin-top:8px}
#contact .csoc{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:18px;position:relative}
#contact .csoc>span{font-weight:800;opacity:.85}#contact .csoc a{width:42px;height:42px;border-radius:50%;display:grid;place-items:center;border:1px solid rgba(56,213,236,.35);color:#38D5EC;text-decoration:none;font-weight:900}
#contact .csoc a:hover{background:rgba(56,213,236,.12)}#contact .csoc .cdemo{position:static}
@container (max-width:860px){#contact .cways{grid-template-columns:1fr}#contact .cgrid{grid-template-columns:1fr}#contact.ct2 .cth2 img{width:70px}}
@media (max-width:860px){#contact .cways{grid-template-columns:1fr}#contact .cgrid{grid-template-columns:1fr}#contact.ct2 .cth2 img{width:70px}}
'''
CT_JS='''
(function(){var root=document.getElementById('contact');if(!root||!root.classList.contains('ct2'))return;var who='p',f=root.querySelector('#cfm'),err=root.querySelector('#cerr'),done=root.querySelector('#cdone');
function setWho(w){who=w;root.querySelectorAll('.cwho button').forEach(function(b){b.classList.toggle('on',b.dataset.w===w)});root.querySelectorAll('.for-p').forEach(function(e){e.hidden=w!=='p'});root.querySelectorAll('.for-o').forEach(function(e){e.hidden=w!=='o'})}
root.querySelectorAll('.cwho button').forEach(function(b){b.addEventListener('click',function(){setWho(b.dataset.w)})});
window.tnContactAs=function(w,note){setWho(w);if(note)f.msg.value=note;root.scrollIntoView({behavior:'smooth'})};
var wa=root.querySelector('.wa2'),g=document.querySelector('a.wa');if(wa&&g)wa.addEventListener('click',function(e){e.preventDefault();g.click()});
f.phone.addEventListener('input',function(){f.phone.value=f.phone.value.replace(/[٠-٩]/g,function(d){return '٠١٢٣٤٥٦٧٨٩'.indexOf(d)}).replace(/[^0-9+ ]/g,'')});
f.addEventListener('submit',function(e){e.preventDefault();var bad=[];f.querySelectorAll('.bad').forEach(function(x){x.classList.remove('bad')});
var ph=f.phone.value.replace(/\\s+/g,'').replace(/^\\+?20/,'0');
if(f.name.value.trim().length<2)bad.push([f.name,'اكتب اسمك']);
if(!/^01[0125]\\d{8}$/.test(ph))bad.push([f.phone,'رقم الموبايل لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015']);
if(who==='o'&&f.org.value.trim().length<2)bad.push([f.org,'اكتب اسم الجهة']);
if(who==='o'&&!f.msg.value.trim())bad.push([f.msg,'قولّنا محتاجين إيه في سطر']);
if(bad.length){bad.forEach(function(b){b[0].classList.add('bad')});err.textContent=bad.map(function(b){return '• '+b[1]}).join('  ');err.hidden=false;bad[0][0].focus();return}
err.hidden=true;var first=f.name.value.trim().split(/\\s+/)[0];
done.innerHTML='<div class="big">🎉</div><b>وصلتنا يا '+first.replace(/[<>&]/g,'')+'!</b><p>'+(who==='p'?'هنكلمك على الرقم ده خلال ساعات العمل علشان نساعدك تختار البرنامج والميعاد المناسب لابنك.':'هنكلمك خلال ساعات العمل علشان نفهم احتياجكم ونبعتلكم عرض واضح.')+'</p><p>مستعجل؟ كلّمنا على واتساب على طول.</p><button type="button" class="btn b-out" id="cagain">ابعت طلب تاني</button><br><em class="cdemo">مثال: في الموقع الحقيقي الطلب بيدخل على السيستم (CRM) ويتوزّع على الموظف</em>';
f.hidden=true;done.hidden=false;done.querySelector('#cagain').addEventListener('click',function(){f.reset();setWho(who);done.hidden=true;f.hidden=false})});
})();
'''
_p19=post2
def post2(h,page):
    h=_p19(h,page)
    if page=='index' and '/*J19*/' not in h:
        a=h.find('<section id="contact"'); assert a>0; e=h.find('</section>',a)+10
        h=h[:a]+CT_HTML+h[e:]
        k=h.rfind('</style>',0,h.find('</head>')); h=h[:k]+'/*J19*/'+CT_CSS+h[k:]
        j=h.rfind('</script>',0,h.rfind('</body>')); h=h[:j]+CT_JS+h[j:]
    return h
