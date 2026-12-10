# J16 (owner 10/12): «كورس هدية» section — facts (مثال), 3 steps, a sample lesson screen, Nova with the gift, reassurance line.
GIFT_HTML='''<section id="gift" class="sec gf"><div class="wrap"><div class="gfb">
<div class="gft">
<p class="kick">🎁 هدية لكل أسرة جديدة</p>
<h2 class="h2">جرّب قبل ما تسجّل: <span>كورس هدية</span></h2>
<p class="lead">كورس مسجّل قصير، ابنك يتفرّج عليه من البيت ويجرّب المنصة وطريقتنا في الشرح، وبعدها تقرّر.</p>
<div class="gfok">✓ مجانًا بجد، ومن غير ما تدفع أي حاجة ولا تحط بيانات كارت.</div>
<div class="gfc"><span>🎬 6 دروس قصيرة</span><span>⏱️ حوالي 15 دقيقة للدرس</span><span>🧒 من 7 لـ 14 سنة</span><span>💻 من أي موبايل أو لابتوب</span><em>الأرقام مثال</em></div>
<ol class="gfs">
<li><i>1</i><div><b>اعمل حساب للأسرة</b><small>دقيقة واحدة: اسمك، رقمك، وسن ابنك.</small></div></li>
<li><i>2</i><div><b>ابنك يتفرّج ويحلّ</b><small>بعد كل درس سؤال سريع أو تمرين صغير.</small></div></li>
<li><i>3</i><div><b>شهادة صغيرة وكود خصم</b><small>لما يخلّص: شهادة باسمه وكود خصم على أول شهر لو حب يكمّل.</small></div></li>
</ol>
<div class="gfa"><a href="register.html" class="btn b-sky">خد الكورس الهدية ←</a><a href="#gfs" class="btn b-out gfsee">شوف شكل الدرس</a></div>
</div>
<div class="gfv" id="gfs">
<div class="gfscr" aria-label="مثال لشكل الدرس على المنصة">
<div class="gfbar"><b>مثال: أول خطوة في البرمجة</b><span>درس 2 من 6</span></div>
<div class="gfpr"><i style="width:33%"></i></div>
<div class="gfbody">
<div class="gfvid"><img src="assets/nova-explaining.webp" alt=""><span class="gfplay"></span><small>04:12 / 12:30</small></div>
<ul class="gfls"><li class="d">✓ مين هو الروبوت؟</li><li class="on">▶ أوامر بالترتيب</li><li>3. التكرار</li><li>4. لو… يبقى</li><li>5. مشروعك الأول</li><li>6. 🏅 الشهادة</li></ul>
</div>
<div class="gfq"><b>سؤال سريع:</b> الروبوت هيتحرّك كام خطوة لو كررنا «خطوة» 3 مرات؟<div><span>2</span><span class="ok">3 ✓</span><span>6</span></div></div>
<span class="gftag">مثال</span>
</div>
<img class="gfnova" src="assets/nova-celebrating.webp" alt="Nova">
</div>
</div></div></section>'''
GIFT_CSS='''
#gift.gf{padding-block:56px;position:relative}
#gift .gfb{display:grid;grid-template-columns:1.05fr 1fr;gap:40px;align-items:center;background:linear-gradient(135deg,#0B3B5B 0%,#0A3352 55%,#107090 130%);border:1px solid rgba(56,213,236,.25);border-radius:28px;padding:40px;position:relative;overflow:hidden}
#gift .gfb::before{content:'';position:absolute;inset:auto -80px -120px auto;width:380px;height:380px;border-radius:50%;background:radial-gradient(circle,rgba(56,213,236,.28),transparent 70%);pointer-events:none}
#gift .gft{position:relative;z-index:1}
#gift .kick{color:#A8EEF7}#gift .h2{margin:6px 0 10px}#gift .h2 span{color:#38D5EC}
#gift .lead{color:#DCEBF5;margin:0 0 14px;line-height:1.8}
#gift .gfok{display:inline-block;background:rgba(56,213,236,.14);border:1px solid rgba(56,213,236,.45);color:#fff;font-weight:800;border-radius:12px;padding:9px 14px;margin-bottom:14px}
#gift .gfc{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:18px}
#gift .gfc span{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);border-radius:999px;padding:6px 12px;font-size:14px;color:#fff}
#gift .gfc em{font-style:normal;font-size:12px;color:#F6C35B;border:1px dashed rgba(246,195,91,.6);border-radius:8px;padding:2px 8px}
#gift .gfs{list-style:none;margin:0 0 20px;padding:0;display:grid;gap:10px}
#gift .gfs li{display:flex;gap:12px;align-items:flex-start}
#gift .gfs i{flex:none;width:32px;height:32px;border-radius:50%;background:#38D5EC;color:#062033;font-style:normal;font-weight:900;display:grid;place-items:center}
#gift .gfs b{display:block;color:#fff}#gift .gfs small{color:#BFD9E6;font-size:14px;line-height:1.6}
#gift .gfa{display:flex;gap:10px;flex-wrap:wrap}
#gift .gfsee{display:none}
#gift .gfv{position:relative;z-index:1;padding-bottom:30px}
#gift .gfscr{position:relative;background:#F5FAFC;color:#0A1C2B;border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,.45);overflow:hidden;border:6px solid #0A1C2B;transform:rotate(-1.5deg)}
#gift .gfbar{display:flex;justify-content:space-between;gap:8px;align-items:center;background:#062033;color:#fff;padding:10px 14px;font-size:13px}
#gift .gfbar span{color:#38D5EC;font-weight:800;white-space:nowrap}
#gift .gfpr{height:6px;background:#DCE7EE}#gift .gfpr i{display:block;height:100%;background:linear-gradient(90deg,#1F7E9F,#38D5EC)}
#gift .gfbody{display:grid;grid-template-columns:1.6fr 1fr;gap:10px;padding:12px}
#gift .gfvid{position:relative;aspect-ratio:16/10;border-radius:12px;background:linear-gradient(135deg,#0A3352,#1F7E9F);display:grid;place-items:center;overflow:hidden}
#gift .gfvid img{position:absolute;inset-inline-end:3%;bottom:-6%;height:80%}
#gift .gfplay{width:46px;height:46px;border-radius:50%;background:rgba(255,255,255,.92);position:relative}
#gift .gfplay::after{content:'';position:absolute;left:18px;top:14px;border-left:14px solid #107090;border-top:9px solid transparent;border-bottom:9px solid transparent}
#gift .gfvid small{position:absolute;bottom:6px;inset-inline-end:8px;color:#fff;font-size:11px;background:rgba(0,0,0,.35);border-radius:6px;padding:1px 6px}
#gift .gfls{list-style:none;margin:0;padding:0;display:grid;gap:5px;font-size:12px}
#gift .gfls li{background:#fff;border:1px solid #DCE7EE;border-radius:8px;padding:6px 8px;color:#4A6272}
#gift .gfls li.d{color:#15803D}#gift .gfls li.on{background:#E1F3F8;border-color:#1F7E9F;color:#062033;font-weight:800}
#gift .gfq{margin:0 12px 14px;background:#fff;border:1px solid #DCE7EE;border-radius:12px;padding:10px 12px;font-size:13px;line-height:1.6}
#gift .gfq div{display:flex;gap:8px;margin-top:8px}
#gift .gfq span{flex:1;text-align:center;border:1px solid #C9DCE7;border-radius:8px;padding:5px 0;font-weight:800}
#gift .gfq span.ok{background:#DCFCE7;border-color:#22C55E;color:#15803D}
#gift .gftag{position:absolute;top:44px;inset-inline-start:10px;background:#F6C35B;color:#3B2A00;font-size:11px;font-weight:900;border-radius:6px;padding:2px 8px}
#gift .gfnova{position:absolute;bottom:-6px;inset-inline-end:-18px;height:150px;filter:drop-shadow(0 10px 20px rgba(0,0,0,.45));animation:gfbob 3.2s ease-in-out infinite}
@keyframes gfbob{50%{transform:translateY(-8px)}}
@media (prefers-reduced-motion:reduce){#gift .gfnova{animation:none}}
@container (max-width:1000px){#gift .gfb{grid-template-columns:1fr;padding:28px 22px}#gift .gfscr{transform:none}#gift .gfnova{height:110px;inset-inline-end:-6px}}
@container (max-width:560px){#gift .gfbody{grid-template-columns:1fr}#gift .gfls{grid-template-columns:1fr 1fr}#gift .gfb{padding:24px 16px;border-radius:22px}#gift .gfa .btn{flex:1 1 100%;text-align:center}#gift .gfsee{display:inline-flex;justify-content:center}#gift .gfnova{display:none}#gift .gfv{padding-bottom:0}}
@media (max-width:1000px){#gift .gfb{grid-template-columns:1fr;padding:28px 22px}#gift .gfscr{transform:none}#gift .gfnova{height:110px;inset-inline-end:-6px}}
@media (max-width:560px){#gift .gfbody{grid-template-columns:1fr}#gift .gfls{grid-template-columns:1fr 1fr}#gift .gfb{padding:24px 16px;border-radius:22px}#gift .gfa .btn{flex:1 1 100%;text-align:center}#gift .gfsee{display:inline-flex;justify-content:center}#gift .gfnova{display:none}#gift .gfv{padding-bottom:0}}
'''
_p16=post2
def post2(h,page):
    h=_p16(h,page)
    if page=='index' and '/*J16*/' not in h:
        a=h.find('<section id="gift"'); assert a>0
        e=h.find('</section>',a)+10
        h=h[:a]+GIFT_HTML+h[e:]
        k=h.rfind('</style>',0,h.find('</head>')); h=h[:k]+'/*J16*/'+GIFT_CSS+h[k:]
    return h
