# Program pages: built from the finished education.html (header, footer, floats, menu, quiz kept)
import re, html as H
PROGS=[
 dict(s='explorers',n='Explorers',a='4–6 سنين',img='v3-girls-car.jpg',one='أول خطوة في التكنولوجيا: تفكير منطقي وروبوتات بسيطة باللعب والقصة.',
  learn=[('تفكير منطقي','يرتّب خطوات ويحل ألغاز بسيطة'),('أول برمجة','أوامر بالكروت والصور من غير كتابة'),('روبوتات صغيرة','يحرّك روبوت ويوجّهه على مسار'),('شغل جماعي','يشارك ويستنى دوره ويعرض شغله')],
  proj='روبوت صغير بيمشي على مسار رسمه بنفسه',fit='لو ابنك بيحب يركّب ويسأل «ليه؟» كتير.'),
 dict(s='builders',n='Builders',a='7–9 سنين',img='v3-scratch.jpg',one='برمجة بالبلوكات وبناء روبوتات بتتحرك وبتستجيب.',
  learn=[('برمجة بالبلوكات','Scratch وألعاب بيعملها بنفسه'),('تركيب روبوتات','يبني ويوصّل ويشغّل'),('حل المشكلات','يلاقي الغلط ويصلّحه'),('العرض والتقديم','يشرح مشروعه قدّام زمايله')],
  proj='لعبة بيبرمجها بنفسه وروبوت بيتحرك بأوامره',fit='لو ابنك بيحب الألعاب ونفسه يعمل لعبته.'),
 dict(s='engineer',n='Engineer',a='10–12 سنة',img='v3-arduino-girl.jpg',one='إلكترونيات وحساسات، وأول كود حقيقي يشغّل جهاز بإيده.',
  learn=[('إلكترونيات','دواير وتوصيل وقطع حقيقية'),('Arduino','يكتب كود يشغّل حساسات ومواتير'),('تصميم','يرسم فكرته قبل ما يبنيها'),('تجربة وقياس','يجرّب ويقيس ويحسّن')],
  proj='جهاز Arduino بحساسات بيحل مشكلة صغيرة في البيت',fit='لو ابنك بيفك الأجهزة ونفسه يعرف بتشتغل إزاي.'),
 dict(s='innovators-foundation',n='Innovators Foundation',a='13–15 سنة',img='v3-boys-laptop.jpg',one='Python ومشاريع بتحل مشكلة حقيقية.',
  learn=[('Python','من الأساسيات لبرامج كاملة'),('تفكير المبرمج','يقسّم المشكلة ويبني الحل'),('مواقع وتطبيقات','أول خطوة في الويب'),('مشروع بفريق','يشتغل زي فريق تطوير')],
  proj='برنامج Python بيحل مشكلة حقيقية اختارها بنفسه',fit='لو ابنك قاعد على الموبايل والكمبيوتر وعايز يعمل حاجة بيهم.'),
 dict(s='nova-innovators',n='Nova Innovators',a='16–18 سنة',img='v3-instructor.jpg',one='ذكاء اصطناعي وتطبيقات، ومنتج كامل من الفكرة للتشغيل.',
  learn=[('الذكاء الاصطناعي','يستخدم أدوات AI ويفهم بتشتغل إزاي'),('تطبيقات','يبني تطبيق أو موقع كامل'),('بيانات','يجمع بيانات ويحللها'),('منتج','من الفكرة لحد ما ناس تستخدمه')],
  proj='تطبيق أو مشروع AI كامل يعرضه في يوم العرض',fit='لو ابنك بيفكر في كلية هندسة أو حاسبات.'),
 dict(s='nova-launch',n='Nova Launch',a='جامعة',img='v3-hero-3.jpg',one='مسار مهني ومشروع تخرج حقيقي يدخل بيه سوق الشغل.',
  learn=[('تخصص','يختار مسار: ويب، AI، روبوتكس، أو أجهزة'),('أدوات الشغل','Git وطريقة شغل الفرق'),('مشروع حقيقي','لعميل أو لمشكلة حقيقية'),('ملف أعمال','يطلع بملف يقدّم بيه على شغل')],
  proj='مشروع تخرج حقيقي في ملف أعماله',fit='لو عايز تطلع من الجامعة بخبرة عملية.'),
]
CK='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"></path></svg>'
PG_CSS=r'''
.bc{display:flex;gap:8px;flex-wrap:wrap;font-size:14px;color:#9DB6C6;margin-bottom:14px}.bc a{color:#C9DCE7;text-decoration:none}.bc a:hover{color:#38D5EC}.bc i{font-style:normal;opacity:.6}
.pgh{background:#061A2E;color:#fff;position:relative;overflow:hidden}
.pgh .wrap{display:grid;grid-template-columns:1.15fr .85fr;gap:40px;align-items:center;padding-block:clamp(36px,5cqi,72px)}
.pgh h1{font-family:'Space Grotesk','IBM Plex Sans Arabic',sans-serif;font-size:clamp(36px,5cqi,64px);line-height:1.05;margin:12px 0 10px;letter-spacing:-.01em}
.pgh .one{font-size:clamp(17px,1.5cqi,21px);color:#C9DCE7;line-height:1.8;max-width:560px;margin:0 0 18px}
.pgh .facts{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:22px}.pgh .facts span{font-size:14px;padding:7px 12px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.12)}
.pgh .pgph{border-radius:24px;overflow:hidden;aspect-ratio:4/3;box-shadow:0 30px 60px rgba(0,0,0,.4)}.pgh .pgph img{width:100%;height:100%;object-fit:cover;display:block}
.pgl{display:grid;grid-template-columns:1fr 340px;gap:36px;align-items:start}
.pga{position:sticky;top:96px;display:flex;flex-direction:column;gap:12px;padding:22px}
.pga dl{margin:0;display:grid;gap:10px}.pga dl div{display:flex;justify-content:space-between;gap:12px;font-size:15px;border-bottom:1px dashed var(--line);padding-bottom:8px}.pga dt{color:var(--muted)}.pga dd{margin:0;font-weight:700;text-align:left}
.lrn{display:grid;grid-template-columns:1fr 1fr;gap:12px}.lrn .card{padding:18px;display:flex;gap:12px;align-items:flex-start}.lrn .ck{flex:none;width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:var(--eduBg,rgba(56,213,236,.14));color:var(--edu,#38D5EC)}.lrn b{display:block;margin-bottom:2px}.lrn small{color:var(--muted);font-size:14px;line-height:1.6}
.proj{display:grid;grid-template-columns:200px 1fr;gap:18px;align-items:center;padding:16px}.proj img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:16px}
.steps{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;counter-reset:s}.steps div{padding:16px;border-radius:16px;border:1px solid var(--line);background:var(--card)}.steps div::before{counter-increment:s;content:counter(s);display:inline-flex;width:28px;height:28px;border-radius:50%;align-items:center;justify-content:center;background:#38D5EC;color:#062033;font-weight:800;margin-bottom:8px}.steps b{display:block}.steps small{color:var(--muted);font-size:14px}
.path{display:flex;gap:8px;overflow-x:auto;padding-bottom:6px;scrollbar-width:none}.path a{flex:1 0 140px;padding:14px;border-radius:16px;border:1px solid var(--line);background:var(--card);text-decoration:none;color:var(--ink);display:flex;flex-direction:column;gap:2px}.path a small{color:var(--muted);font-size:13px}.path a.cur{border-color:#38D5EC;box-shadow:0 0 0 2px #38D5EC inset;background:rgba(56,213,236,.08)}.path a b{font-family:'Space Grotesk','IBM Plex Sans Arabic',sans-serif}
.gt{width:100%;border-collapse:separate;border-spacing:0 8px}.gt td{padding:14px;background:var(--card);border-block:1px solid var(--line)}.gt td:first-child{border-inline-start:1px solid var(--line);border-radius:0 14px 14px 0}.gt td:last-child{border-inline-end:1px solid var(--line);border-radius:14px 0 0 14px;text-align:left}.gt small{color:var(--muted);display:block}
.smp{display:inline-block;font-size:12px;padding:3px 9px;border-radius:999px;background:rgba(255,193,7,.16);color:#E0A800;font-weight:700;margin-inline-start:8px;vertical-align:middle}
.pgs{display:flex;flex-direction:column;gap:56px}
@container (max-width:860px){.pgh .wrap,.pgl{grid-template-columns:1fr}.pga{display:none}.lrn,.steps{grid-template-columns:1fr 1fr}.proj{grid-template-columns:1fr}.proj img{aspect-ratio:16/9}.gt td{display:block;border-radius:0!important;border-inline:1px solid var(--line)!important}.gt td:first-child{border-radius:14px 14px 0 0!important;border-bottom:0}.gt td:last-child{border-radius:0 0 14px 14px!important;border-top:0;text-align:right}.gt tr{display:block;margin-bottom:10px}}
@container (max-width:480px){.lrn,.steps{grid-template-columns:1fr}}
'''
def body(p,i):
    e=H.escape
    learn=''.join('<div class="card"><span class="ck">%s</span><span><b>%s</b><small>%s</small></span></div>'%(CK,e(a),e(b)) for a,b in p['learn'])
    path=''.join('<a href="program-%s.html" class="%s"><small>%s</small><b>%s</b></a>'%(q['s'],'cur' if q is p else '',e(q['a']),e(q['n'])) for q in PROGS)
    rows=[('السبت والتلاتاء','5:00 م','الفرع الرئيسي','3 أماكن فاضية'),('الأحد والأربعاء','6:30 م','مكان شريك','مكانين فاضيين'),('الجمعة','11:00 ص','أونلاين مباشر','5 أماكن فاضية')]
    gt=''.join('<tr><td><b>%s</b><small>%s</small></td><td>%s<small>%s</small></td><td><a href="#" class="reqb btn b-navy" style="min-height:42px;width:auto;padding:8px 16px;font-size:15px" data-g="%s · %s · %s">اطلب مكان</a></td></tr>'%(d,t,w,s,e(p['n']),d,t) for d,t,w,s in rows)
    nxt=PROGS[i+1] if i+1<len(PROGS) else None
    faq=[('ابني مش عارف أي حاجة، ينفع يبدأ؟','أيوه. المستوى الأول معمول لحد بيبدأ من الصفر، والمدرّب بيتابع كل طالب لوحده.'),
         ('لو ابني عنده خبرة؟','بنعمل جلسة قصيرة لتحديد المستوى، ويبدأ من المستوى اللي يناسبه بدل ما يعيد حاجات يعرفها.'),
         ('محتاج يجيب لابتوب أو أدوات؟','الأدوات والقطع موجودة في الحصة. لو فيه حاجة محتاجها في البيت هنقولّك من الأول.'),
         ('بعد ما يخلص البرنامج؟',('بيكمّل في <a href="program-%s.html">%s</a>، أو يكمّل مستويات أعلى في نفس البرنامج.'%(nxt['s'],nxt['n'])) if nxt else 'بيطلع بمشروع وملف أعمال، ونساعده يلاقي فرصة تدريب أو شغل.')]
    fq=''.join('<details%s><summary>%s</summary><p>%s</p></details>'%(' open' if k==0 else '',e(q),a) for k,(q,a) in enumerate(faq))
    return f'''
<section class="pgh" id="main"><div class="wrap">
<div><nav class="bc" aria-label="أنت فين"><a href="index.html">الرئيسية</a><i>›</i><a href="education.html">التعليم</a><i>›</i><span class="en">{e(p['n'])}</span></nav>
<span class="tag" style="background:rgba(56,213,236,.14);color:#38D5EC">برنامج {e(p['a'])}</span>
<h1>{e(p['n'])}</h1><p class="one">{e(p['one'])}</p>
<div class="facts"><span>👦 {e(p['a'])}</span><span>📚 كل مستوى 12 حصة</span><span>🏁 مشروع في آخر كل مستوى</span><span>📍 فرع · شركاء · أونلاين</span></div>
<div class="row"><a href="#" class="reqb btn" style="background:#38D5EC;color:#061624" data-g="{e(p['n'])} · {e(p['a'])}">اطلب مكان</a><a href="#times" class="btn b-line">شوف المواعيد</a></div></div>
<div class="pgph"><img src="assets/{p['img']}" alt="طلاب في حصة {e(p['n'])}"></div>
</div></section>
<section class="sec"><div class="wrap pgl"><div class="pgs">
<div><p class="kick t-edu">هيتعلم إيه</p><h2 class="h2" style="margin-bottom:16px">اللي ابنك هيطلع بيه</h2><div class="lrn">{learn}</div><p class="muted" style="font-size:14px;margin:12px 0 0">التفاصيل الكاملة لكل مستوى بتظهر في حساب ولي الأمر بعد التسجيل.</p></div>
<div><p class="kick t-edu">المشروع</p><h2 class="h2" style="margin-bottom:16px">في الآخر هيبني حاجة حقيقية</h2><div class="card proj"><img src="assets/{p['img']}" alt="" loading="lazy"><div><b style="font-size:20px;display:block;margin-bottom:6px">{e(p['proj'])}</b><span class="muted" style="line-height:1.8">بيعرضه في يوم العرض قدّام الأهالي، وبياخد شهادة برقم تتأكد منه على الموقع.</span></div></div></div>
<div><p class="kick t-edu">شكل الحصة</p><h2 class="h2" style="margin-bottom:16px">كل حصة 4 خطوات</h2><div class="steps"><div><b>نفهم</b><small>فكرة جديدة بمثال من الحياة</small></div><div><b>نبني</b><small>بإيده، مش بيتفرّج</small></div><div><b>نجرّب</b><small>يغلط ويصلّح لوحده</small></div><div><b>نعرض</b><small>يشرح اللي عمله</small></div></div><p class="muted" style="font-size:14px;margin:12px 0 0">وبعد الحصة: تقرير قصير يوصلك على الموبايل.</p></div>
<div id="times"><p class="kick t-edu">المواعيد</p><h2 class="h2" style="margin-bottom:6px">المجموعات الجاية <span class="smp">مثال</span></h2><p class="muted" style="margin:0 0 6px">المواعيد الحقيقية هتيجي من النظام أول بأول.</p><table class="gt"><tbody>{gt}</tbody></table><a href="#" class="reqb" data-g="{e(p['n'])} · قايمة الانتظار" style="font-weight:700">مفيش ميعاد مناسب؟ سيب رقمك وهنكلمك أول ما ميعاد يفتح</a></div>
<div><p class="kick t-edu">المسار</p><h2 class="h2" style="margin-bottom:16px">ابنك فين في رحلة TechNova</h2><div class="path">{path}</div></div>
<div class="faq"><p class="kick muted">أسئلة</p><h2 class="h2" style="margin-bottom:14px">أسئلة عن {e(p['n'])}</h2>{fq}</div>
</div>
<aside class="card pga"><b style="font-size:20px" class="en">{e(p['n'])}</b><dl><div><dt>السن</dt><dd>{e(p['a'])}</dd></div><div><dt>المستوى</dt><dd>12 حصة</dd></div><div><dt>في الآخر</dt><dd>مشروع + شهادة</dd></div><div><dt>المكان</dt><dd>فرع · شركاء · أونلاين</dd></div><div><dt>السعر</dt><dd>بيتحدد مع الحجز</dd></div></dl>
<a href="#" class="reqb btn b-navy" data-g="{e(p['n'])} · {e(p['a'])}">اطلب مكان</a><a href="#" class="qzb btn b-out">مش متأكد؟ اعمل الاختبار</a><small class="muted" style="text-align:center">{e(p['fit'])}</small></aside>
</div></section>
'''
def make_programs():
    src=open('site/education.html',encoding='utf-8').read()
    t0=src.find('<template id="tpl">'); t1=src.find('</template>',t0); tpl=src[t0:t1]
    a=tpl.find('</header>')+9; b=tpl.find('<footer'); assert a>9 and b>a
    head=src[:t0].replace('</style>\n</head>',PG_CSS+'</style>\n</head>',1); assert '.pgh{' in head
    for i,p in enumerate(PROGS):
        h=head+tpl[:a]+body(p,i)+tpl[b:]+src[t1:]
        h=re.sub(r'<title>[^<]*</title>','<title>%s — برنامج %s | TechNova (تجربة)</title>'%(p['n'],p['a']),h,1)
        h=re.sub(r'(<meta name="description" content=")[^"]*','\\g<1>'+H.escape(p['one']),h,1)
        h=h.replace('<div class="mbar"><a href="#" class="p reqb" data-g="">سجّل ابنك</a>','<div class="mbar"><a href="#" class="p reqb" data-g="%s · %s">اطلب مكان في %s</a>'%(p['n'],p['a'],p['n']),1)
        open('site/program-%s.html'%p['s'],'w',encoding='utf-8').write(h); print('program',p['s'],len(h))
def link_programs():
    sl={p['n']:p['s'] for p in PROGS}
    for f in ('site/index.html','site/education.html'):
        h=open(f,encoding='utf-8').read()
        if 'slug:' in h: continue
        for n,s in sl.items(): h=h.replace("{ name: '%s', age:"%n,"{ slug: '%s', name: '%s', age:"%(s,n))
        assert h.count('slug:')==6,f
        h=h.replace('<a href="#" class="t-edu" style="font-weight:700;margin-top:6px">التفاصيل والمواعيد</a>','<a href="program-{{p.slug}}.html" class="t-edu" style="font-weight:700;margin-top:6px">التفاصيل والمواعيد ←</a>')
        h=h.replace('<a href="#" class="reqb btn b-navy" data-g="">سجّل في البرنامج ده</a>','<a href="program-{{prog.slug}}.html" class="btn b-navy">تفاصيل البرنامج</a><a href="#" class="reqb btn b-out" data-g="">اطلب مكان</a>')
        open(f,'w',encoding='utf-8').write(h)
link_programs(); make_programs()
