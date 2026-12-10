# «سجّل الآن» journey mock (owner 10/12): account first, 7 steps. Design only, nothing is sent.
import re
R_CSS=r'''
.rgw{max-width:860px;margin:0 auto}
.rgh{padding:clamp(28px,4vw,48px) 0 10px}.rgh h1{margin:6px 0 8px;font-size:clamp(30px,3.6vw,44px)}.rgh p{margin:0;color:var(--muted,#5B7486);font-size:17px}
.rgdemo{display:inline-block;margin-top:12px;font-size:13px;font-weight:700;padding:5px 12px;border-radius:999px;background:#FFF4D6;color:#7A5600}
.rgbar{display:flex;gap:6px;margin:22px 0 8px}.rgbar i{flex:1;height:6px;border-radius:9px;background:#DCE7EE;transition:background .3s}.rgbar i.on{background:#1FA9C2}
.rgst{display:flex;justify-content:space-between;font-size:14px;color:#5B7486;font-weight:600;margin-bottom:18px}
.rgc{display:none;background:#fff;border:1px solid #DCE7EE;border-radius:24px;padding:clamp(20px,3vw,32px);box-shadow:0 20px 50px -30px rgba(11,27,43,.35);color:#0B2238}.rgc.on{display:block;animation:rgin .35s both}
@keyframes rgin{from{opacity:0;transform:translateY(10px)}}
.rgc h2{margin:0 0 6px;font-size:clamp(22px,2.4vw,28px)}.rgc>p.s{margin:0 0 18px;color:#5B7486}
.rgf{display:grid;gap:12px}.rgf.two{grid-template-columns:1fr 1fr}
.rgf label{display:flex;flex-direction:column;gap:6px;font-weight:600;font-size:15px}
.rgf input,.rgf select{height:52px;border-radius:14px;border:1.5px solid #C9DCE7;padding:0 14px;font:500 16px inherit;font-family:inherit;background:#fff;color:#0B2238}
.rgf input:focus,.rgf select:focus{outline:none;border-color:#1FA9C2;box-shadow:0 0 0 4px rgba(31,169,194,.15)}
.rgo{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
.rgo button{min-height:56px;border-radius:14px;border:1.5px solid #C9DCE7;background:#fff;color:#0B2238;font:600 16px inherit;font-family:inherit;cursor:pointer;padding:10px 14px;text-align:start;display:flex;gap:10px;align-items:center}
.rgo button:hover{border-color:#1FA9C2}.rgo button.on{border-color:#1FA9C2;background:#E9F8FB;box-shadow:0 0 0 3px rgba(31,169,194,.15)}
.rgo button small{display:block;font-weight:500;color:#5B7486;font-size:13px}
.rgq{margin:18px 0 8px;font-weight:700;font-size:17px}
.rgnv{display:flex;gap:14px;align-items:flex-end;margin-bottom:14px}.rgnv img{width:72px;flex:none}.rgnv span{background:#E9F8FB;border-radius:16px 16px 16px 4px;padding:12px 14px;font-weight:600}
.rgk{display:grid;gap:10px;margin-top:12px}.rgkid{display:grid;grid-template-columns:1fr 1fr auto;gap:10px;align-items:end}
.rgx{height:52px;width:52px;border-radius:14px;border:1.5px solid #E3C9C9;background:#fff;color:#B24242;font-size:20px;cursor:pointer}
.rgadd{margin-top:10px;background:none;border:1.5px dashed #9CC3D3;border-radius:14px;height:50px;width:100%;font:700 15px inherit;font-family:inherit;color:#0E7C93;cursor:pointer}
.rgres{display:grid;grid-template-columns:auto 1fr;gap:18px;align-items:center;background:linear-gradient(135deg,#0B3B5B,#0A2236);color:#fff;border-radius:20px;padding:22px}
.rgres img{width:96px}.rgres h3{margin:2px 0;font-size:28px}.rgres .k2{color:#7BE7F5;font-weight:700;font-size:14px}.rgres p{margin:4px 0 0;color:#C7DCE8}
.rgl{list-style:none;padding:0;margin:16px 0 0;display:grid;grid-template-columns:1fr 1fr;gap:8px}.rgl li{background:#F3F8FA;border-radius:12px;padding:10px 12px;font-size:15px}
.rggr{display:grid;gap:10px;margin-top:12px}.rggr button{display:grid;grid-template-columns:1fr auto;gap:4px 12px;text-align:start;padding:14px 16px;border-radius:16px;border:1.5px solid #C9DCE7;background:#fff;font:inherit;color:#0B2238;cursor:pointer}
.rggr button.on{border-color:#1FA9C2;background:#E9F8FB}.rggr b{font-size:16px}.rggr small{color:#5B7486}.rggr em{font-style:normal;font-weight:700;color:#0E7C93;grid-row:span 2;align-self:center;font-size:14px}
.rgwait{margin-top:12px;display:block;color:#0E7C93;font-weight:700;text-decoration:none}
.rgsum{display:grid;gap:8px;background:#F3F8FA;border-radius:16px;padding:16px;margin-bottom:14px}.rgsum div{display:flex;justify-content:space-between;gap:12px;font-size:15px}.rgsum span{color:#5B7486}
.rgtime{display:flex;gap:10px;align-items:center;background:#FFF4D6;color:#6B4C00;border-radius:14px;padding:12px 14px;font-weight:700;margin:14px 0}
.rgchk{display:flex;gap:10px;align-items:flex-start;margin-top:14px;font-size:15px}.rgchk input{width:20px;height:20px;margin-top:3px}
.rgnav{display:flex;justify-content:space-between;gap:12px;margin-top:22px}
.rgnav button{min-height:52px;padding:0 24px;border-radius:14px;font:700 17px inherit;font-family:inherit;cursor:pointer;border:1.5px solid #C9DCE7;background:#fff;color:#0B2238}
.rgnav .nx{background:#0B3B5B;border-color:#0B3B5B;color:#fff;margin-inline-start:auto}
.rgerr{color:#B24242;font-weight:700;font-size:14px;min-height:20px;margin-top:8px}
.rgdone{text-align:center}.rgdone img{width:150px}.rgdone ul{list-style:none;padding:0;margin:16px auto;display:grid;gap:8px;max-width:420px;text-align:start}.rgdone li{background:#F3F8FA;border-radius:12px;padding:10px 12px}
.rgsave{font-size:13px;color:#5B7486;margin-top:10px;text-align:center}
@media (max-width:640px){.rgf.two,.rgl{grid-template-columns:1fr}.rgkid{grid-template-columns:1fr 1fr}.rgkid .rgx{grid-column:span 2;width:100%}.rgres{grid-template-columns:1fr;text-align:center}.rgres img{margin:0 auto}.rgst span:not(.c){display:none}}
'''
MODES=[('في الفرع','الكوثر · الغردقة'),('في مكان شريك','أقرب مكان ليك'),('أونلاين مباشر','مع مدرّب من البيت'),('One-to-One','حصص خاصة لابنك لوحده'),('كورس مسجّل','يبدأ على طول ويتعلم بسرعته'),('معسكر','في الإجازات')]
def opts(items,cls=''):
    return '<div class="rgo'+cls+'">'+''.join(f'<button type="button" data-v="{a}">{a}<small>{b}</small></button>' if b else f'<button type="button" data-v="{a}">{a}</button>' for a,b in items)+'</div>'
BODY='''<section class="sec"><div class="wrap"><div class="rgw">
<div class="rgh"><nav class="bc" aria-label="مكانك"><a href="index.html">الرئيسية</a> / <span>سجّل الآن</span></nav><h1>سجّل الآن</h1><p>اعمل حسابك، وNova هيساعدك تختار البرنامج والجروب المناسب. كله في دقايق.</p><span class="rgdemo">نموذج تصميم: مفيش بيانات بتتبعت</span></div>
<div class="rgbar" aria-hidden="true"><i class="on"></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
<div class="rgst"><span class="c" id="rgcount">خطوة 1 من 7</span><span id="rgname">الحساب</span></div>
<div class="rgc on" data-s="1" data-n="الحساب"><h2>إنشاء الحساب</h2><p class="s">الاسم والموبايل بس. وكل خطوة بعد كده بتتحفظ في حسابك.</p>
<div class="rgf two"><label>الاسم<input id="rgn" type="text" autocomplete="name" placeholder="اسمك"></label><label>الموبايل (واتساب)<input id="rgm" type="tel" inputmode="tel" placeholder="01xxxxxxxxx"></label></div>
<div class="rgf" style="margin-top:12px"><label>كلمة السر<input type="password" autocomplete="new-password" placeholder="10 حروف وأرقام على الأقل"></label></div>
<p class="rgsave">عندك حساب؟ <a href="#">ادخل وكمّل من مكان ما وقفت</a></p></div>
<div class="rgc" data-s="2" data-n="مين هيتعلم"><h2>مين هيتعلم؟</h2><p class="s">ولي أمر بيسجّل لابنه، ولا طالب بيسجّل لنفسه؟</p>
'''+opts([('ابني أو بنتي','ممكن أكتر من واحد'),('أنا (طالب)','بسجّل لنفسي')])+'''
<div class="rgk" id="rgkids"><div class="rgkid"><label class="rgf">اسم الطفل<input type="text" class="kn" placeholder="الاسم"></label><label class="rgf">تاريخ الميلاد<input type="date" class="kd"></label><button type="button" class="rgx" aria-label="شيل">×</button></div></div>
<button type="button" class="rgadd">+ إضافة ابن تاني</button></div>
<div class="rgc" data-s="3" data-n="تحديد المسار"><div class="rgnv"><img src="assets/nova-thinking.webp" alt=""><span>أسئلة بسيطة علشان أعرف أنسب مسار.</span></div>
<div class="rgq">بيحب إيه أكتر؟</div>'''+opts([('🤖 الروبوتات',''),('🎮 الألعاب والتطبيقات',''),('🧠 الذكاء الاصطناعي',''),('🤷 لسه مش عارف','')],' qi')+'''
<div class="rgq">اتعلم برمجة أو روبوتات قبل كده؟</div>'''+opts([('لأ، أول مرة',''),('أيوه، اتعلم قبل كده','')],' qx')+'''
<p class="s" id="rglvl" style="display:none;margin-top:12px;background:#E9F8FB;border-radius:12px;padding:12px">هيظهرله تقييم مستوى بسيط (حوالي 10 دقايق) بعد التسجيل، والمدرّب بيراجعه.</p></div>
<div class="rgc" data-s="4" data-n="النتيجة"><h2>البرنامج المناسب</h2><p class="s">ده ترشيح Nova حسب السن واللي بيحبه.</p>
<div class="rgres"><img src="assets/nova-celebrating.webp" alt=""><div><span class="k2" id="rgage">7–9 سنين</span><h3 class="en" id="rgprog">Builders</h3><p id="rglev">يبدأ من المستوى الأول</p></div></div>
<ul class="rgl"><li>🛠️ مشروع في آخر كل مستوى</li><li>📅 12 حصة في المستوى</li><li>📱 تقرير بعد كل حصة</li><li>🎓 شهادة برقم تتأكد منه</li></ul>
<p class="s" style="margin-top:14px">السعر بيظهر في الخطوة الجاية حسب المكان والطريقة. <a href="#" id="rgdet">تفاصيل البرنامج</a></p></div>
<div class="rgc" data-s="5" data-n="الطريقة والميعاد"><h2>الطريقة والميعاد</h2><p class="s">اختار يتعلم إزاي، وبعدين الجروب.</p>'''+opts(MODES,' qm')+'''
<div id="rggroups" style="display:none"><div class="rgq">الجروبات اللي فيها مكان <span class="smp" style="font-size:12px">مثال</span></div>
<div class="rggr"><button type="button"><b>السبت والتلات · 5:00 م</b><em>فاضل 3 أماكن</em><small>يبدأ 3 يناير · الكوثر</small></button><button type="button"><b>الأحد والأربع · 6:30 م</b><em>فاضل مكانين</em><small>يبدأ 4 يناير · الكوثر</small></button><button type="button"><b>الجمعة · 11:00 ص</b><em>فاضل 5 أماكن</em><small>يبدأ 9 يناير · الكوثر</small></button></div>
<a href="#" class="rgwait reqb" data-g="مفيش ميعاد مناسب">مفيش ميعاد مناسب؟ سيب طلبك وهنبلّغك أول ما يفتح ميعاد ←</a></div>
<p class="s" id="rgrec" style="display:none;margin-top:12px;background:#E9F8FB;border-radius:12px;padding:12px">الكورس المسجّل مفيهوش جروب: بعد الدفع بيفتح على طول ويتعلم بسرعته.</p></div>
<div class="rgc" data-s="6" data-n="المراجعة"><h2>راجع وأكّد</h2><p class="s">اتأكد من كل حاجة قبل ما تأكد الحجز.</p>
<div class="rgsum"><div><span>الطالب</span><b id="rgs1">—</b></div><div><span>البرنامج</span><b id="rgs2">—</b></div><div><span>الطريقة</span><b id="rgs3">—</b></div><div><span>الميعاد</span><b id="rgs4">—</b></div><div><span>السعر</span><b>بيتحدد مع الحجز <span class="smp" style="font-size:12px">مثال</span></b></div></div>
<div class="rgf two"><label>كود خصم (اختياري)<input type="text" placeholder="TN-…"></label><label>كود صاحب (اختياري)<input type="text" placeholder="TN-REF-…"></label></div>
<div class="rgtime">⏳ مكانك محجوز 24 ساعة عمل لحد ما تدفع</div>
<div class="rgq" style="margin-top:4px">طريقة الدفع</div>'''+opts([('في الفرع','كاش أو كارت'),('تحويل أو InstaPay','وارفع الإيصال'),('أونلاين','قريب')],' qp')+'''
<label class="rgchk"><input type="checkbox" id="rgok"><span>قريت <a href="#">قواعد الجروب</a> وموافق عليها</span></label></div>
<div class="rgc rgdone" data-s="7" data-n="تم"><img src="assets/nova-celebrating.webp" alt=""><h2>الحجز اتعمل 🎉</h2><p class="s">ابعتنالك التفاصيل على واتساب.</p>
<ul><li>✅ تأكيد الحجز على واتساب</li><li>⏰ تذكير قبل أول حصة بيوم، وقبلها بـ 3 ساعات</li><li>📱 الحضور والتقارير والفواتير من حسابك</li></ul>
<div class="row" style="justify-content:center"><a href="index.html" class="btn b-navy">الرئيسية</a></div></div>
<div class="rgerr" id="rgerr" role="alert"></div>
<div class="rgnav" id="rgnav"><button type="button" class="bk">رجوع</button><button type="button" class="nx">التالي</button></div>
</div></div></section>'''
R_JS=r'''
(function(){if(!document.getElementById('rgnav'))return;var s=1,N=7,P=[['explorers','Explorers','4–6 سنين'],['builders','Builders','7–9 سنين'],['engineer','Engineer','10–12 سنة'],['innovators-foundation','Innovators Foundation','13–15 سنة'],['nova-innovators','Nova Innovators','16–18 سنة'],['nova-launch','Nova Launch','جامعة']],st={};
function $(q){return document.querySelector(q)}function C(n){return $('.rgc[data-s="'+n+'"]')}
function age(){var d=$('.kd')&&$('.kd').value;if(st.who==='أنا (طالب)'&&!d)return 19;if(!d)return 8;var b=new Date(d),n=new Date();var a=n.getFullYear()-b.getFullYear();if(n<new Date(n.getFullYear(),b.getMonth(),b.getDate()))a--;return a}
var pq=(location.search.match(/program=([\w-]+)/)||[])[1];function prog(){if(pq){for(var i=0;i<P.length;i++)if(P[i][0]===pq)return P[i]}var a=age();return a<=6?P[0]:a<=9?P[1]:a<=12?P[2]:a<=15?P[3]:a<=18?P[4]:P[5]}
function err(t){$('#rgerr').textContent=t||''}
function check(){if(s===1){if(!$('#rgn').value.trim()||!/^01\d{9}$/.test($('#rgm').value.replace(/\s/g,'')))return 'اكتب الاسم ورقم موبايل مصري صحيح (11 رقم).'}
if(s===2&&!st.who)return 'اختار مين هيتعلم.';if(s===2&&st.who!=='أنا (طالب)'&&(!$('.kn').value.trim()||!$('.kd').value))return 'اكتب اسم الطفل وتاريخ ميلاده.';
if(s===3&&(!st.qi||!st.qx))return 'جاوب على السؤالين.';if(s===5&&!st.qm)return 'اختار الطريقة.';if(s===5&&st.qm!=='كورس مسجّل'&&!st.gr)return 'اختار جروب، أو سيب طلب لو مفيش ميعاد مناسب.';
if(s===6&&!st.qp)return 'اختار طريقة الدفع.';if(s===6&&!$('#rgok').checked)return 'لازم توافق على قواعد الجروب.';return ''}
function show(){document.querySelectorAll('.rgc').forEach(function(c){c.classList.toggle('on',+c.dataset.s===s)});document.querySelectorAll('.rgbar i').forEach(function(i,k){i.classList.toggle('on',k<s)});
$('#rgcount').textContent='خطوة '+s+' من '+N;$('#rgname').textContent=C(s).dataset.n;$('.rgnav .bk').style.visibility=s>1&&s<N?'visible':'hidden';$('#rgnav').style.display=s===N?'none':'flex';
$('.rgnav .nx').textContent=s===6?'أكّد الحجز':s===1?'اعمل الحساب':'التالي';err('');
if(s===4){var p=prog();$('#rgprog').textContent=p[1];$('#rgage').textContent=p[2];$('#rglev').textContent=st.qx==='أيوه، اتعلم قبل كده'?'المستوى بيتحدد بعد تقييم بسيط':'يبدأ من المستوى الأول';$('#rgdet').href='program-'+p[0]+'.html'}
if(s===6){$('#rgs1').textContent=st.who==='أنا (طالب)'?$('#rgn').value:($('.kn').value||'—');$('#rgs2').textContent=prog()[1];$('#rgs3').textContent=st.qm||'—';$('#rgs4').textContent=st.qm==='كورس مسجّل'?'يبدأ بعد الدفع':(st.gr||'—')}
var t=document.querySelector('.rgh');if(t&&scrollY>t.offsetTop+200)window.scrollTo({top:t.offsetTop,behavior:'smooth'})}
document.addEventListener('click',function(e){var b=e.target.closest('.rgo button');if(b){var g=b.parentNode;g.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b)});var k=g.classList.contains('qi')?'qi':g.classList.contains('qx')?'qx':g.classList.contains('qm')?'qm':g.classList.contains('qp')?'qp':'who';st[k]=b.dataset.v;
if(k==='who'){$('#rgkids').style.display=$('.rgadd').style.display=b.dataset.v==='أنا (طالب)'?'none':''}if(k==='qx')$('#rglvl').style.display=b.dataset.v==='أيوه، اتعلم قبل كده'?'block':'none';
if(k==='qm'){var r=b.dataset.v==='كورس مسجّل';$('#rggroups').style.display=r?'none':'block';$('#rgrec').style.display=r?'block':'none'}err('');return}
var gb=e.target.closest('.rggr button');if(gb){document.querySelectorAll('.rggr button').forEach(function(x){x.classList.toggle('on',x===gb)});st.gr=gb.querySelector('b').textContent;err('');return}
if(e.target.closest('.rgadd')){var k1=document.querySelector('.rgkid').cloneNode(true);k1.querySelectorAll('input').forEach(function(i){i.value=''});$('#rgkids').appendChild(k1);return}
var x=e.target.closest('.rgx');if(x){if(document.querySelectorAll('.rgkid').length>1)x.closest('.rgkid').remove();return}
if(e.target.closest('.rgnav .nx')){var m=check();if(m){err(m);return}s=Math.min(N,s+1);show();return}
if(e.target.closest('.rgnav .bk')){s=Math.max(1,s-1);show();return}});
var MD={partner:'في مكان شريك',camp:'معسكر',online:'أونلاين مباشر',private:'One-to-One',recorded:'كورس مسجّل',branch:'في الفرع'},mq=(location.search.match(/mode=(\w+)/)||[])[1];if(mq&&MD[mq]){document.querySelectorAll('.qm button').forEach(function(b){if(b.dataset.v===MD[mq]){b.classList.add('on');st.qm=b.dataset.v;var r=st.qm==='كورس مسجّل';$('#rggroups').style.display=r?'none':'block';$('#rgrec').style.display=r?'block':'none';}});var hp=document.querySelector('.rgh p');if(hp)hp.textContent='اعمل حسابك، والطريقة اللي اخترتها ('+MD[mq]+') هتكون متعلّمة في خطوة الميعاد.';}
if(pq){var nm=P.filter(function(x){return x[0]===pq})[0];var hp2=document.querySelector('.rgh p');if(nm&&hp2)hp2.textContent='اعمل حسابك، وبرنامج '+nm[1]+' هيكون متختار. لو السن مش مناسب Nova هينبّهك.';}
show();})();
'''
def make_register():
    PG_CSS=re.search(r"PG_CSS=r'''(.*?)'''",open('programs.py',encoding='utf-8').read(),re.S).group(1)
    src=open('site/education.html',encoding='utf-8').read()
    t0=src.find('<template id="tpl">'); t1=src.find('</template>',t0); tpl=src[t0:t1]
    a=tpl.find('</header>')+9; b=tpl.find('<footer')
    head=src[:t0].replace('</style>','/*REG*/'+PG_CSS+R_CSS+'</style>',1)
    tl=src[t1:]; k=tl.rfind('</script>'); tl=tl[:k]+R_JS+tl[k:]
    bt=tpl[:a]+BODY+tpl[b:]
    bt=re.sub(r' aria-current="page"[^>]*?(?=>)','',bt,1)
    h=head+bt+tl
    h=re.sub(r'<title>[^<]*</title>','<title>سجّل الآن | TechNova (تجربة)</title>',h,1)
    h=re.sub(r'<div class="mbar">.*?</div>','',h,count=1,flags=re.S)
    open('site/register.html','w',encoding='utf-8').write(h); print('register',len(h))
make_register()
