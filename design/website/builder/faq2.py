# J17 (owner 10/12): parents' FAQ — org-FAQ look, topic tabs, search, 15 questions (answers from the system rules; CHECK = owner must confirm).
FQ_CATS=[('reg','التسجيل والسن'),('time','المواعيد والأماكن'),('pay','الدفع'),('follow','المتابعة والشهادات')]
FQ=[
('reg','🧒','ابني عنده 4 سنين، ينفع؟','أيوه، برامجنا من 4 سنين لحد الجامعة، وكل سن ليه برنامج بأدوات وطريقة شرح تناسبه.',0),
('reg','🎯','ابني يبدأ من أنهي مستوى؟','بنحدد البرنامج بالسن، والمستوى باختبار قصير أو جلسة تحديد مستوى مع المدرب.',0),
('reg','📝','التسجيل بيتم إزاي؟','من الموقع في 3 خطوات: تختار البرنامج والميعاد، وتأكّد، والمكان بيتحجز لابنك لحد ما تدفع أول فاتورة. أو تسجّل من الفرع.',0),
('reg','💻','محتاج لابتوب؟','في حصص الفرع والأماكن الشريكة الأجهزة والأدوات موجودة. للحصص الأونلاين محتاج لابتوب أو كمبيوتر.',1),
('time','📍','الحصص فين وإمتى؟','في الفرع الرئيسي، وعند الأماكن الشريكة، وأونلاين. المواعيد بتتحدد حسب الجروب وبتظهرلك وإنت بتسجّل.',0),
('time','👥','الجروب فيه كام طفل؟','كل جروب ليه عدد أقصى علشان المدرب يتابع كل طفل. لما الجروب يكمل، بنسجّلك في قايمة الانتظار ونبلّغك أول ما يفضى مكان أو يفتح جروب جديد.',0),
('time','🏖️','لو في إجازة أو عيد؟','الحصة بتتأجل ومش بتضيع على ابنك، وبيوصلك إشعار بالميعاد الجديد.',0),
('time','🙋','لو ابني غاب عن حصة؟','تسجّل العذر من حسابك، ومحتوى الحصة بيفضل متاح له على المنصة.',0),
('pay','💳','الدفع بيتم إزاي؟','كل دورة ليها فاتورة باسم ابنك. تدفع في الفرع أو بتحويل، والإيصال بيظهر على حسابك.',0),
('pay','👨‍👩‍👧','في خصم إخوات؟','أيوه، لو عندك أكتر من طفل معانا، خصم الإخوات بيتحسب لوحده على الفاتورة.',0),
('pay','🔁','الاشتراك بيتجدد إزاي؟','قبل آخر الدورة بحصتين بيوصلك سؤال على حسابك: ابنك هيكمل الدورة الجاية؟ وإنت بتجاوب بضغطة.',0),
('pay','↩️','لو عايز أوقف أو أسترد فلوسي؟','تقدر توقف قبل الدورة الجاية. الاسترداد بيتم حسب سياسة الاسترداد المنشورة، وبيتخصم منه الحصص اللي ابنك حضرها.',1),
('follow','📱','أتابع ابني إزاي؟','من حساب ولي الأمر: الحضور، والتقارير، والواجبات، والفواتير، كله من الموبايل.',0),
('follow','📊','بيوصلني تقرير عن ابني؟','أيوه، تقرير كل شهر وتقرير في آخر كل مستوى: الحضور، والمهارات، والمشاريع اللي عملها.',0),
('follow','🏅','في شهادة في الآخر؟','أيوه، بعد كل مستوى شهادة برقم خاص، وأي حد يقدر يتأكد منها من الموقع.',0),
]
def _fq_html():
    tabs='<button type="button" class="on" data-c="all">الكل</button>'+''.join(f'<button type="button" data-c="{k}">{n}</button>' for k,n in FQ_CATS)
    items=''.join(f'<details data-c="{c}"{" open" if i==0 else ""}><summary><span class="qi">{ic}</span><span class="qt">{q}</span><span class="pm">+</span></summary><p>{a}{"<em class=\"fqchk\">لسه هتأكد</em>" if chk else ""}</p></details>' for i,(c,ic,q,a,chk) in enumerate(FQ))
    return f'''<div class="faq fq2">
<div class="fqh"><img loading="lazy" decoding="async" src="assets/nova-thinking.webp" alt="Nova"><div><p class="kick muted">أسئلة شائعة</p><h2 class="h2">اللي الأهالي بيسألوا عنه</h2></div></div>
<div class="fqsrch"><input type="search" id="fqq" placeholder="دوّر على سؤالك… مثلًا: خصم، شهادة، لابتوب" aria-label="دوّر في الأسئلة"></div>
<div class="fqtabs" role="tablist">{tabs}</div>
<div class="fqlist">{items}</div>
<button type="button" class="fqmore" id="fqmore">كل الأسئلة ({len(FQ)}) ↓</button>
<p class="fqnone" id="fqnone" hidden>مفيش سؤال بالكلام ده… اسألنا على طول 👇</p>
<div class="fqm"><span>مش لاقي إجابتك؟</span><span class="fqmb"><a href="#" class="btn b-sky fqwa">اسألنا على واتساب</a><button type="button" class="btn b-out fqnova">اسأل Nova</button></span></div>
</div>'''
FQ_CSS='''
#faq .fq2 details{padding:0;border-radius:16px;background:rgba(255,255,255,.045);border:1px solid rgba(56,213,236,.2);overflow:hidden;margin:0;transition:background .2s,border-color .2s}
#faq .fq2 details:hover{border-color:rgba(56,213,236,.5)}
#faq .fq2 details[open]{background:rgba(56,213,236,.1);border-color:#38D5EC;box-shadow:0 10px 30px rgba(6,32,51,.4)}
#faq .fq2 summary{display:flex;align-items:center;gap:12px;padding:13px 16px;font-size:16px;cursor:pointer;list-style:none}
#faq .fq2 summary::-webkit-details-marker{display:none}#faq .fq2 summary::before,#faq .fq2 summary::after{display:none!important}
#faq .fq2 .qi{flex:none;width:40px;height:40px;border-radius:12px;display:grid;place-items:center;font-size:19px;background:rgba(56,213,236,.14)}
#faq .fq2 .qt{flex:1;font-weight:800}
#faq .fq2 .pm{flex:none;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.08);color:#A8EEF7;font-weight:900;font-size:18px;transition:transform .25s,background .2s}
#faq .fq2 details[open] .pm{transform:rotate(45deg);background:#38D5EC;color:#062033}
#faq .fq2 details p{margin:0;padding:0 16px 16px;padding-inline-start:68px;opacity:.9;line-height:1.9;font-size:15px}
#faq .fqchk{display:inline-block;margin-inline-start:8px;font-style:normal;font-size:12px;color:#F6C35B;border:1px dashed rgba(246,195,91,.6);border-radius:8px;padding:0 8px}
#faq .fqh{display:flex;align-items:center;gap:14px;margin-bottom:14px}
#faq .fqh img{width:70px;flex:none;filter:drop-shadow(0 8px 16px rgba(56,213,236,.35))}#faq .fqh .h2{margin:2px 0 0}#faq .fqh .kick{margin:0}
#faq .fqsrch input{width:100%;box-sizing:border-box;background:rgba(255,255,255,.06);border:1px solid rgba(56,213,236,.3);border-radius:14px;padding:12px 16px;color:#fff;font:inherit;font-size:15px}
#faq .fqsrch input::placeholder{color:#8FB3C5}#faq .fqsrch input:focus{outline:2px solid #38D5EC;outline-offset:1px}
#faq .fqtabs{display:flex;gap:8px;overflow-x:auto;padding:12px 0 14px;scrollbar-width:none}
#faq .fqtabs button{flex:none;border-radius:999px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#fff;padding:7px 14px;font:inherit;font-size:14px;cursor:pointer}
#faq .fqtabs button.on{background:#38D5EC;border-color:#38D5EC;color:#062033;font-weight:800}
#faq .fqlist{display:grid;gap:10px}
#faq .fqmore{display:block;width:100%;margin-top:10px;padding:12px;border-radius:14px;border:1px solid rgba(56,213,236,.35);background:rgba(56,213,236,.08);color:#A8EEF7;font:inherit;font-weight:800;cursor:pointer}#faq .fqmore:hover{background:rgba(56,213,236,.16)}#faq .fqmore[hidden]{display:none}
#faq .fqnone{text-align:center;opacity:.8;margin:14px 0}
#faq .fqm{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:14px;padding:14px 16px;border-radius:16px;border:1px dashed rgba(56,213,236,.45)}
#faq .fqm>span:first-child{font-weight:800}#faq .fqmb{display:flex;gap:8px;flex-wrap:wrap}#faq .fqm .btn{min-height:42px}
@container (max-width:860px){#faq .fq2 details p{padding-inline-start:16px}#faq .fqh img{width:56px}}
@media (max-width:860px){#faq .fq2 details p{padding-inline-start:16px}#faq .fqh img{width:56px}}
'''
FQ_JS='''
(function(){var r=document.querySelector('#faq .fq2');if(!r)return;var q=r.querySelector('#fqq'),tabs=r.querySelectorAll('.fqtabs button'),items=r.querySelectorAll('.fqlist details'),none=r.querySelector('#fqnone'),more=r.querySelector('#fqmore'),cat='all',all=false;
function norm(s){return (s||'').toLowerCase().replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[\\u064B-\\u0652\\u0640]/g,'')}
function run(){var t=norm(q.value.trim()),n=0,cut=cat==='all'&&!t&&!all;items.forEach(function(d,i){var ok=(cat==='all'||d.dataset.c===cat)&&(!t||norm(d.textContent).indexOf(t)>=0)&&!(cut&&i>=6);d.hidden=!ok;if(ok)n++});none.hidden=n>0;more.hidden=!cut}
more.addEventListener('click',function(){all=true;run()});run();
tabs.forEach(function(b){b.addEventListener('click',function(){tabs.forEach(function(x){x.classList.toggle('on',x===b)});cat=b.dataset.c;run()})});
q.addEventListener('input',run);
r.querySelectorAll('.fqlist details').forEach(function(d){d.addEventListener('toggle',function(){if(d.open)r.querySelectorAll('.fqlist details[open]').forEach(function(o){if(o!==d)o.open=false})})});
var nb=r.querySelector('.fqnova');nb.addEventListener('click',function(){var b=document.querySelector('.nvb');if(b)b.click()});
var wa=r.querySelector('.fqwa'),w=document.querySelector('a.wa');if(wa&&w){wa.href=w.href;wa.addEventListener('click',function(e){e.preventDefault();w.click()})}
})();
'''
_p17=post2
def post2(h,page):
    h=_p17(h,page)
    if page=='index' and '/*J17*/' not in h:
        a=h.find('<section id="faq"'); s=h.find('<div class="faq">',a); assert 0<a<s
        e=h.find('\n<div style="display:flex;flex-direction:column;gap:18px">',s); assert e>0
        h=h[:s]+_fq_html()+h[e:]
        k=h.rfind('</style>',0,h.find('</head>')); h=h[:k]+'/*J17*/'+FQ_CSS+h[k:]
        j=h.rfind('</script>',0,h.rfind('</body>')); h=h[:j]+FQ_JS+h[j:]
    return h
