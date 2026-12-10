# -*- coding: utf-8 -*-
FLOAT_CSS=r'''
.fl,.fl *{box-sizing:border-box}.fl{font-family:'IBM Plex Sans Arabic',system-ui,sans-serif;direction:rtl}
.wa{position:fixed;bottom:18px;left:18px;z-index:80;display:flex;align-items:center;gap:8px;height:54px;padding:0 16px 0 18px;border-radius:999px;background:#1FAF5A;color:#fff;font-weight:700;font-size:15px;text-decoration:none;box-shadow:0 10px 28px rgba(0,0,0,.35);transition:transform .2s}
.wa:hover{transform:translateY(-3px)}.wa svg{flex:none}
.nvb{position:fixed;bottom:14px;right:16px;z-index:80;width:66px;height:66px;border-radius:50%;border:0;padding:0;cursor:pointer;background:#0B3B5B;box-shadow:0 0 0 3px #38D5EC,0 10px 28px rgba(0,0,0,.4);overflow:visible}
.nvb img{width:74px;position:absolute;bottom:0;left:50%;transform:translateX(-50%);pointer-events:none}
.nvb i{position:absolute;top:-4px;left:-4px;width:18px;height:18px;border-radius:50%;background:#38D5EC;animation:nvp 1.8s infinite}
@keyframes nvp{0%{box-shadow:0 0 0 0 rgba(56,213,236,.7)}100%{box-shadow:0 0 0 12px rgba(56,213,236,0)}}
.nvp{position:fixed;bottom:92px;right:16px;z-index:81;width:min(340px,calc(100vw - 32px));border-radius:18px;background:#fff;color:#0B2238;box-shadow:0 24px 60px rgba(0,0,0,.45);overflow:hidden;display:none}
.nvp.on{display:block;animation:nvin .25s}
@keyframes nvin{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.nvp header{background:#0B3B5B;color:#fff;padding:12px 16px;font-weight:700;display:flex;justify-content:space-between;align-items:center}
.nvp header button{background:none;border:0;color:#fff;font-size:20px;cursor:pointer;line-height:1}
.nvp .nb2{padding:14px 16px;display:flex;flex-direction:column;gap:8px;max-height:52vh;overflow:auto}
.nvp .msg{background:#EAF6FB;border-radius:14px 14px 14px 4px;padding:10px 12px;line-height:1.7;font-size:15px}
.nvp .q{text-align:right;border:1.5px solid #BFE6F2;background:#fff;border-radius:12px;padding:9px 12px;font:600 14px inherit;font-family:inherit;color:#0B3B5B;cursor:pointer}
.nvp .q:hover{background:#EAF6FB}
.nvp .go{display:block;text-align:center;background:#38D5EC;color:#062033;font-weight:700;border-radius:12px;padding:11px;text-decoration:none}
.rq{position:fixed;inset:0;z-index:95;background:rgba(6,26,46,.72);display:none;align-items:center;justify-content:center;padding:16px}
.rq.on{display:flex}
.rq form{width:min(440px,100%);background:#fff;color:#0B2238;border-radius:20px;padding:22px;display:flex;flex-direction:column;gap:12px;box-shadow:0 30px 80px rgba(0,0,0,.5)}
.rq h3{margin:0;font-size:22px}.rq p{margin:0;color:#4A6478;line-height:1.7;font-size:15px}
.rq .gsel{background:#EAF6FB;border-radius:12px;padding:10px 12px;font-weight:700;color:#0B3B5B}
.rq input{height:50px;border-radius:12px;border:1.5px solid #C9DCE7;padding:0 14px;font:500 16px inherit;font-family:inherit}
.rq .send{height:52px;border:0;border-radius:14px;background:#0B3B5B;color:#fff;font:700 17px inherit;font-family:inherit;cursor:pointer}
.rq .x{align-self:flex-start;background:none;border:0;color:#4A6478;cursor:pointer;font:600 14px inherit;font-family:inherit}
.rq .ok{display:none;text-align:center;padding:18px 0}.rq.done .ok{display:block}.rq.done .fm{display:none}
.rq .fm{display:flex;flex-direction:column;gap:12px}

.nvb img{transition:opacity .2s}
.nvs{display:flex;align-items:flex-end;gap:6px;margin-bottom:14px}
.nvs img{width:92px;flex:none;animation:nbob 4s ease-in-out infinite;filter:drop-shadow(0 10px 14px rgba(0,0,0,.3))}
.nvs span{position:relative;background:#38D5EC;color:#062033;font-weight:700;font-size:15px;line-height:1.6;padding:10px 16px;border-radius:18px 18px 18px 4px;margin-bottom:26px;max-width:340px;box-shadow:0 8px 22px rgba(0,0,0,.18)}
@keyframes nbob{50%{translate:0 -9px}}
@container (max-width:860px){.nvs img{width:70px}.nvs span{font-size:14px;margin-bottom:18px}}
@media (prefers-reduced-motion:reduce){.nvs img{animation:none}}
.nvb{animation:nvbob 4s ease-in-out infinite}
@keyframes nvbob{50%{translate:0 -6px}}
.nvt{position:fixed;bottom:34px;right:94px;z-index:80;max-width:min(250px,calc(100vw - 180px));background:#fff;color:#0B2238;font-weight:700;font-size:14px;line-height:1.6;padding:10px 14px;border-radius:16px 16px 4px 16px;box-shadow:0 12px 30px rgba(0,0,0,.35);opacity:0;transform:translateX(12px) scale(.94);transform-origin:right bottom;transition:opacity .3s,transform .3s;pointer-events:none}
.nvt.on{opacity:1;transform:none;pointer-events:auto;cursor:pointer}
.rq .ok img{width:120px;display:block;margin:0 auto 6px;animation:nvpop .6s both}
@keyframes nvpop{0%{transform:scale(.3) rotate(-12deg);opacity:0}70%{transform:scale(1.1)}100%{transform:none;opacity:1}}
@media (max-width:640px){.wa span{display:none}.wa{width:54px;padding:0;justify-content:center}}
'''
def float_html(wa_text):
    return '''
<div class="fl">
<a class="wa" href="#" data-wa="'''+wa_text+'''" aria-label="كلّمنا على واتساب"><svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21l1.6-4.7A8.5 8.5 0 1 1 8 19.600L3 21z"></path><path d="M9 8.500c0 3.500 3 6.500 6.500 6.500l1-1.800-2-1-0.800 0.800c-1-0.500-1.700-1.200-2.200-2.200l0.800-0.800-1-2L9 8.500z"></path></svg><span>كلّمنا واتساب</span></a>
<button type="button" class="nvb" aria-label="اسأل Nova"><img src="assets/nova-pointing.webp" alt=""><i></i></button>
<div class="nvt" id="nvt"></div>
<div class="nvp" role="dialog" aria-label="اسأل Nova"><header><span>أنا Nova · أساعدك في إيه؟</span><button type="button" class="nvx" aria-label="اقفل">×</button></header>
<div class="nb2"><div class="msg" id="nvmsg">اختار سؤال وأنا أجاوبك على طول 👇</div>
<button type="button" class="q" data-a="بنبدأ من 4 سنين لحد الجامعة. قولّي سن ابنك في «ابنك عنده كام سنة؟» وهرشّحلك البرنامج المناسب.">ابني عنده كام سنة يبدأ؟</button>
<button type="button" class="q" data-a="في فرعنا في الغردقة، وعند شركائنا، وأونلاين مباشر، وكورسات مسجّلة. اختار اللي يناسبك وإنت بتطلب مكان.">الحصص فين؟</button>
<button type="button" class="q" data-a="اختار المجموعة من الجدول ودوس «اطلب مكان»، وهنكلمك في ساعات العمل نأكد الحجز. مفيش دفع قبل التأكيد.">أسجّل إزاي؟</button>
<button type="button" class="q" data-a="السعر حسب البرنامج والمكان. اطلب مكان أو كلّمنا واتساب وهنبعتلك السعر بالظبط.">الأسعار كام؟</button>
<a href="#" class="go reqb" data-g="">اطلب مكان لابنك</a></div></div>
<div class="rq" role="dialog" aria-label="اطلب مكان"><form onsubmit="return false">
<div class="fm"><h3>اطلب مكان</h3><p>سيب اسمك وموبايلك، وهنكلمك في ساعات العمل نأكد الحجز. مفيش دفع دلوقتي.</p>
<div class="gsel" id="rqg"></div>
<input type="text" placeholder="اسم ولي الأمر" aria-label="اسم ولي الأمر"><input type="tel" placeholder="رقم الموبايل" aria-label="رقم الموبايل" inputmode="tel">
<button type="button" class="send">ابعت الطلب</button><button type="button" class="x">مش دلوقتي</button></div>
<div class="ok"><img src="assets/nova-celebrating.webp" alt=""><h3>طلبك وصل ✅</h3><p>هنكلمك في أقرب وقت في ساعات العمل. (ده نموذج تصميم — الطلب ما اتبعتش فعلاً.)</p><button type="button" class="x" style="align-self:center;margin-top:10px">تمام</button></div>
</form></div>
</div>'''
FLOAT_JS=r'''
(function(){var p=document.querySelector('.nvp'),rq=document.querySelector('.rq');
document.addEventListener('click',function(e){var t=e.target;
if(t.closest('.nvb')||t.closest('.nvt')){p.classList.toggle('on');tip.classList.remove('on');return;}
if(t.closest('.nvx')){p.classList.remove('on');return;}
var q=t.closest('.nvp .q');if(q){document.getElementById('nvmsg').textContent=q.getAttribute('data-a');return;}
var r=t.closest('.reqb');if(r){e.preventDefault();var g=r.getAttribute('data-g')||'';var el=document.getElementById('rqg');el.textContent=g;el.style.display=g?'block':'none';rq.classList.remove('done');rq.classList.add('on');p.classList.remove('on');return;}
if(t.closest('.rq .send')){rq.classList.add('done');return;}
if(t.closest('.rq .x')||t===rq){rq.classList.remove('on');return;}
if(t.closest('.wa')){e.preventDefault();}
});
var tip=document.getElementById('nvt'),nimg=document.querySelector('.nvb img'),seen={},tm=0;
function say(k,txt,pose){if(seen[k]||p.classList.contains('on')||rq.classList.contains('on'))return;seen[k]=1;tip.textContent=txt;tip.classList.add('on');if(pose)nimg.src='assets/nova-'+pose+'.webp';clearTimeout(tm);tm=setTimeout(function(){tip.classList.remove('on');},6000);}
setTimeout(function(){say('hi','أهلاً! أنا Nova. لو محتاج مساعدة دوس عليّا.','pointing');},4500);
var marks=document.querySelectorAll('[data-nova]');if(marks.length&&'IntersectionObserver' in window){var io2=new IntersectionObserver(function(es){es.forEach(function(en){if(en.isIntersecting){var d=en.target.getAttribute('data-nova').split('|');say(d[0],d[2],d[1]);}});},{threshold:.5});marks.forEach(function(m){io2.observe(m);});}
var cs=document.querySelectorAll('[data-count]');if(cs.length&&'IntersectionObserver' in window){var io=new IntersectionObserver(function(es){es.forEach(function(en){if(!en.isIntersecting)return;io.unobserve(en.target);var el=en.target,n=+el.getAttribute('data-count'),t0=performance.now();(function st(now){var k=Math.min(1,(now-t0)/1400);el.textContent=Math.round(n*(1-Math.pow(1-k,3)));if(k<1)requestAnimationFrame(st);})(t0);});},{threshold:.4});cs.forEach(function(c){io.observe(c);});}
})();
'''
