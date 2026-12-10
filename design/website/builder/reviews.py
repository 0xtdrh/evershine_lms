# J21 (owner 10/12 «كله» 4): parents' reviews — REAL ones only (owner rule: no fake reviews). Until they come: «قريبًا»
# + a way for current parents to send theirs. In the real site: reviews come from the system ratings / NPS (only with consent).
RV_HTML='''<section id="reviews" class="sec rv"><div class="wrap">
<p class="kick t-edu">أولياء الأمور</p><h2 class="h2" style="margin-bottom:8px">رأي <span class="hl">أولياء الأمور</span></h2>
<p class="lead muted">هنا هتلاقي آراء حقيقية من أولياء أمور TechNova، بأساميهم وبموافقتهم. مش هنكتب آراء من عندنا.</p>
<div class="rvg">
<div class="rvc"><div class="rvq">“</div><div class="rvl"><i></i><i></i><i style="width:60%"></i></div><div class="rvp"><span class="rva"></span><span><i></i><i style="width:50%"></i></span></div><em>مكان رأي حقيقي · قريبًا</em></div>
<div class="rvc"><div class="rvq">“</div><div class="rvl"><i></i><i style="width:80%"></i><i style="width:45%"></i></div><div class="rvp"><span class="rva"></span><span><i></i><i style="width:50%"></i></span></div><em>مكان رأي حقيقي · قريبًا</em></div>
<div class="rvc"><div class="rvq">“</div><div class="rvl"><i></i><i></i><i style="width:70%"></i></div><div class="rvp"><span class="rva"></span><span><i></i><i style="width:50%"></i></span></div><em>مكان رأي حقيقي · قريبًا</em></div>
</div>
<div class="rvs"><img loading="lazy" decoding="async" src="assets/nova-celebrating.webp" alt=""><div><b>ابنك معانا؟ رأيك يفرق مع أسر تانية</b><small>ابعتلنا رأيك في سطرين، ولو تحب صورة أو فيديو قصير لابنك وهو بيشتغل. مش هننشر حاجة غير بموافقتك.</small></div><a href="#" class="btn b-sky rvsend">ابعت رأيك على واتساب</a></div>
</div></section>'''
RV_CSS='''
#reviews .rvg{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:24px}
#reviews .rvc{position:relative;border-radius:20px;padding:22px;border:1px dashed rgba(56,213,236,.35);background:rgba(255,255,255,.03);display:flex;flex-direction:column;gap:16px;min-height:200px}
#reviews .rvq{font-size:54px;line-height:.6;color:#38D5EC;opacity:.5;font-family:Georgia,serif}
#reviews .rvl{display:grid;gap:9px}#reviews .rvl i,#reviews .rvp span i{display:block;height:10px;border-radius:6px;background:linear-gradient(90deg,rgba(255,255,255,.08),rgba(255,255,255,.16),rgba(255,255,255,.08));background-size:200% 100%;animation:rvsh 2.4s linear infinite;width:100%}
@keyframes rvsh{to{background-position:-200% 0}}
#reviews .rvp{display:flex;align-items:center;gap:10px;margin-top:auto}#reviews .rva{width:40px;height:40px;border-radius:50%;background:rgba(255,255,255,.1);flex:none}#reviews .rvp>span:last-child{flex:1;display:grid;gap:7px}
#reviews .rvc em{position:absolute;top:16px;inset-inline-end:16px;font-style:normal;font-size:12px;color:#F6C35B;border:1px dashed rgba(246,195,91,.6);border-radius:8px;padding:1px 8px}
#reviews .rvs{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-top:22px;padding:18px 20px;border-radius:20px;background:linear-gradient(110deg,rgba(16,112,144,.35),rgba(56,213,236,.08));border:1px solid rgba(56,213,236,.3)}
#reviews .rvs img{height:70px;margin-block:-10px}#reviews .rvs>div{flex:1;min-width:220px}#reviews .rvs b{display:block;font-size:17px}#reviews .rvs small{opacity:.85;line-height:1.7}#reviews .rvs .btn{width:auto}
@container (max-width:860px){#reviews .rvg{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none}#reviews .rvc{flex:0 0 78%;scroll-snap-align:start;min-height:170px}#reviews .rvs img{display:none}#reviews .rvs .btn{flex:1}}
@media (max-width:860px){#reviews .rvg{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none}#reviews .rvc{flex:0 0 78%;scroll-snap-align:start;min-height:170px}#reviews .rvs img{display:none}#reviews .rvs .btn{flex:1}}
@media (prefers-reduced-motion:reduce){#reviews .rvl i,#reviews .rvp span i{animation:none}}
'''
RV_JS='''
(function(){var b=document.querySelector('#reviews .rvsend'),w=document.querySelector('a.wa');if(b&&w)b.addEventListener('click',function(e){e.preventDefault();var o=w.getAttribute('data-wa');w.setAttribute('data-wa','رأيي في TechNova: ');w.click();if(o!=null)w.setAttribute('data-wa',o)})})();
'''
_p21=post2
def post2(h,page):
    h=_p21(h,page)
    if page=='index' and '/*J21*/' not in h:
        a=h.find('<section id="biz"'); assert a>0
        h=h[:a]+RV_HTML+h[a:]
        k=h.rfind('</style>',0,h.find('</head>')); h=h[:k]+'/*J21*/'+RV_CSS+h[k:]
        j=h.rfind('</script>',0,h.rfind('</body>')); h=h[:j]+RV_JS+h[j:]
    return h
