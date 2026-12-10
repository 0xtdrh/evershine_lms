# -*- coding: utf-8 -*-
import re, shutil, os
exec(open('floats.py',encoding='utf-8').read())
import json
src=open('site-v3/project/V3Home.dc.html',encoding='utf-8').read()
css=re.search(r'<style>(.*?)</style>',src,re.S).group(1)
body=src[src.find('</helmet>')+9:src.find('</x-dc>')].strip()
script=re.search(r'data-dc-script[^>]*>(.*?)</script>',src,re.S).group(1)
t=open('try/index.html',encoding='utf-8').read()
tcss=re.search(r'<style>(.*?)</style>',t,re.S).group(1)
def cut(a,b,inc=True):
    i=t.find(a); j=t.find(b,i)+(len(b) if inc else 0); assert i>=0 and j>i,(a,b); return t[i:j]
intro=cut('<div id="intro"','</div>\n\n<header',False).strip()+'\n</div>'
robot=cut('<section class="s dark" id="i2">','</section>')
build=cut('<section class="build" id="i3">','</section>')
tjs=re.search(r'<script>\n(\(function\(\)\{.*?\}\)\(\);)\n</script>',t,re.S).group(1)
# hero: video instead of slides, no css curtain
h0=body.find('<section class="hv band">'); h1=body.find('<div class="marq"'); hero=body[h0:h1]
hero,n=re.subn(r'(<div class="sl"[^>]*></div>\s*){4}','<video class="hvv" src="a/hero.mp4" poster="a/hero.jpg" autoplay muted loop playsinline></video>\n',hero); assert n==1
hero=re.sub(r'<div class="cur">.*?</div>\s*<div class="spl">.*?</div>\s*','',hero,flags=re.S)
hero=hero.replace('<section class="hv band">','<section class="hv band" id="hero">')
hero=re.sub(r'animation-delay:[\d.]+s','',hero)
body=body[:h0]+hero+body[h1:]
body=body.replace('./assets/hero-reel.mp4','a/hero.mp4').replace('./assets/','assets/')
secs=[m.start() for m in re.finditer(r'<section class="sec( alt| band)?"',body)]
tags=[re.match(r'<section class="[^"]*"',body[i:]).group(0) for i in secs]
print(tags)
# stats, band, alt(edu), sec(finder), alt(gallery), sec(comp) ...
gi=secs[4]; ci=secs[5]
robot=robot.replace('class="s dark"','class="sec band tryx"'); build=build
body=body[:gi]+build+'\n'+body[gi:ci]+robot+'\n'+body[ci:]
for f in set(re.findall(r'assets/([\w\-.]+)',body+css)):
    p='prev/assets/'+f
    if os.path.exists(p): shutil.copy(p,'site/assets/'+f)
    else: print('MISSING',f)
css=css.replace('./assets/','assets/')
for f in ('logo.png','logo-white.png'): shutil.copy('prev/assets/'+f,'site/assets/'+f)
# keep only the trial css that the new parts need
keep=tcss[tcss.find('/* idea 4'):tcss.find('/* idea 1')]+tcss[tcss.find('/* idea 2'):tcss.find('.end{')]
keep=keep.replace('.dark{background:var(--ink);color:#fff}\n','').replace('.dark .sub{color:#A9C6D6}\n','')
extra=r'''
:root{--navy:#0B3B5B;--teal:#1F7E9F;--sky:#38D5EC;--ink0:#061A2E}
html{scroll-behavior:smooth}body{margin:0;background:#061A2E}
#intro{background:#061A2E}
.hv{min-height:calc(100svh - 70px)}
#prog{position:fixed;top:0;right:0;left:0;height:3px;z-index:90;background:linear-gradient(90deg,#38D5EC,#1F7E9F);transform-origin:right;transform:scaleX(0);pointer-events:none}
.hv{overflow:hidden}
.nhead{display:flex;align-items:end;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:24px}
.b-ghost{background:transparent;color:var(--ink,inherit);border:2px solid var(--line)}
.ncard{display:flex;flex-direction:column;overflow:hidden;color:inherit;text-decoration:none}
.nimg{position:relative;display:block;aspect-ratio:16/9;overflow:hidden}.nimg img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .5s}.ncard:hover .nimg img{transform:scale(1.06)}
.nimg i{position:absolute;top:12px;inset-inline-start:12px;font-style:normal;font-weight:700;font-size:12px;padding:5px 11px;border-radius:999px;background:#38D5EC;color:#062033}
.nb{display:flex;flex-direction:column;gap:6px;padding:16px 18px 20px}.nb small{color:#1F7E9F;font-weight:700}.nb b{font-size:18px;line-height:1.45}.nb .muted{line-height:1.7;font-size:15px}
.tl{display:flex;gap:18px;flex-wrap:wrap;margin-top:22px;padding-top:22px;border-top:2px dashed var(--line)}
.te{position:relative;display:flex;flex-direction:column;gap:3px;padding-inline-start:26px;min-width:220px}.te i{position:absolute;inset-inline-start:0;top:4px;width:14px;height:14px;border-radius:50%;border:3px solid var(--line)}
.te.on i{border-color:#38D5EC;background:#38D5EC;box-shadow:0 0 0 5px rgba(56,213,236,.2)}.te small{font-weight:700;color:#1F7E9F}.te:not(.on){opacity:.6}
.tm{padding:22px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px}
.tp{width:112px;height:112px;border-radius:50%;overflow:hidden;display:grid;place-items:center;margin-bottom:8px;box-shadow:0 0 0 3px #38D5EC,0 0 0 8px rgba(56,213,236,.16)}.tp img{width:100%;height:100%;object-fit:cover}
.tp.ph{background:var(--alt);color:#1F7E9F;box-shadow:0 0 0 2px var(--line)}.tm b{font-size:18px}.tm .muted{font-size:14px;line-height:1.6}
.hvf{position:absolute;inset-inline-end:max(4%,calc((100% - 1240px)/2));top:clamp(104px,12cqi,170px);width:min(540px,39cqi);aspect-ratio:16/9;border-radius:22px;overflow:hidden;z-index:5;background:#061A2E;box-shadow:0 0 0 2px rgba(56,213,236,.75),0 0 0 9px rgba(56,213,236,.14),0 30px 70px rgba(0,0,0,.55)}
.hvf video{width:100%;height:100%;object-fit:cover;display:block}
.hvfl{position:absolute;inset:auto 0 0 0;padding:34px 16px 12px;background:linear-gradient(0deg,rgba(6,26,46,.92),transparent);color:#fff;display:flex;flex-direction:column;gap:2px;pointer-events:none}
.hvfl b{font-size:17px}.hvfl span{font-size:13px;color:#BFF3FB}
.hvsnd{position:absolute;top:12px;inset-inline-start:12px;display:inline-flex;align-items:center;gap:7px;padding:8px 13px;border:0;border-radius:999px;background:#38D5EC;color:#062033;font:700 13px inherit;font-family:inherit;cursor:pointer;z-index:2;animation:sndp 1.8s infinite}
.hvf.on .hvsnd{background:rgba(6,26,46,.7);color:#fff;animation:none}
@keyframes sndp{0%{box-shadow:0 0 0 0 rgba(56,213,236,.6)}100%{box-shadow:0 0 0 14px rgba(56,213,236,0)}}
.hv .hvt,.hv .lead{max-width:min(100%,calc(100% - min(540px,39cqi) - 44px))}
.hv .hvt{font-size:clamp(36px,5.2cqi,76px)}
.hv .hvn{width:min(150px,11cqi);inset-inline-end:1%}
@container (max-width:860px){.hvf{position:relative;inset:auto;top:auto;width:100%;aspect-ratio:16/9;order:-1}.hv .hvt,.hv .lead{max-width:100%}.hvc{padding-top:22px}}
.hv .hvv{transform:scale(calc(1.04 + var(--hp,0)*.12));filter:saturate(1.08)}
.hv .shade{background:linear-gradient(90deg,rgba(6,26,46,.30),rgba(6,26,46,.58) 42%,rgba(6,26,46,.93)),linear-gradient(0deg,rgba(6,26,46,.97),transparent 55%)}
.hv .glow{position:absolute;inset:0;pointer-events:none;background:radial-gradient(420px circle at var(--mx,30%) var(--my,40%),rgba(56,213,236,.22),transparent 70%);mix-blend-mode:screen;transition:opacity .4s}
.hd{transition:transform .25s,box-shadow .25s}.hd:hover{transform:translateY(-6px);box-shadow:0 18px 40px rgba(0,0,0,.35)}
@supports (animation-timeline:view()){
@keyframes tnrise{from{opacity:0;transform:translateY(46px)}to{opacity:1;transform:none}}
.sec>*{animation:tnrise linear both;animation-timeline:view();animation-range:entry 0% entry 38%}
}
@media (prefers-reduced-motion:reduce){.sec>*{animation:none}.hv .hvv{transform:none}}
@container (max-width:860px){.hv .shade{background:linear-gradient(0deg,rgba(6,26,46,.97) 30%,rgba(6,26,46,.62))}.hv .glow{display:none}}
.hv .hvv{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.hv:not(.go) .up,.hv:not(.go) .hvn{animation-play-state:paused}
.hvc .up:nth-child(2){animation-delay:.12s}.hvc .up:nth-child(3){animation-delay:.24s}.hvc .up:nth-child(4){animation-delay:.36s}.hvc .g3 .up{animation-delay:.55s}.hvn{animation-delay:.8s}
.idea{display:inline-flex;gap:8px;align-items:center;background:var(--eduBg);color:var(--edu);border-radius:999px;padding:5px 14px;font-size:14px;font-weight:600}
.tryx h2,.build h2{font-size:clamp(28px,3.6cqi,50px);line-height:1.25;margin:14px 0 10px}
.tryx .sub,.build .sub{color:var(--muted);font-size:clamp(16px,1.4cqi,19px);max-width:640px;margin:0}
.build{background:var(--bg)}.pin{top:60px}
.st{border-color:var(--line)}.st i{background:var(--alt)}.st.on{background:var(--eduBg);color:var(--ink);border-color:var(--eduHot)}.st.on i{background:var(--navy2);color:#fff}
.frame{border-color:var(--card);outline-color:var(--line)}.bar2{background:var(--alt)}
@container (max-width:860px){
.play,.pin .g{grid-template-columns:1fr}
.pin .g>div:first-child{order:2}.steps{gap:6px;margin-top:12px}.st{padding:8px 12px;font-size:14px}.st i{width:28px;height:28px}
.pin h2{font-size:24px;margin:6px 0}.pin .sub{display:none}
.hvc{padding-top:70px}.hv{min-height:0}
}
'''
keep=keep.replace(':root{--navy:#0B3B5B;--teal:#1F7E9F;--sky:#38D5EC;--ink:#061A2E;--paper:#F5FAFD;--text:#0E2B40;--muted:#557387}','').replace('var(--ink)','#061A2E').replace('var(--text)','inherit').replace('var(--muted)','inherit')
tjs=tjs.replace("var intro=document.getElementById('intro')","var intro=document.getElementById('intro')")
runtime=r'''
var TPL=document.getElementById('tpl').innerHTML,ROOT=document.getElementById('root'),H=[],CACHE=[],comp;
function get(k,sc){var v=sc,p=k.trim().split('.');for(var i=0;i<p.length;i++){if(v==null)return '';v=v[p[i]];}return v;}
function esc(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function fill(s,sc){return s.replace(/onclick="\{\{([^}]+)\}\}"/gi,function(m,k){H.push(get(k,sc));return 'data-h="'+(H.length-1)+'"';}).replace(/\{\{([^}]+)\}\}/g,function(m,k){return esc(get(k,sc));});}
function build(sc){var s=TPL.replace(/<sc-for list="\{\{([^}]+)\}\}" as="(\w+)"[^>]*>([\s\S]*?)<\/sc-for>/g,function(m,l,as,inner){return (get(l,sc)||[]).map(function(it){var o=Object.assign({},sc);o[as]=it;return fill(inner,o);}).join('');});return fill(s,sc);}
function render(){H=[];var html=build(comp.renderVals());
  if(!ROOT.firstElementChild){ROOT.innerHTML=html;CACHE=[].map.call(ROOT.firstElementChild.children,function(c){return c.outerHTML;});return;}
  var tmp=document.createElement('div');tmp.innerHTML=html;var nw=tmp.firstElementChild,old=ROOT.firstElementChild;old.className=nw.className;
  var kids=[].slice.call(nw.children);kids.forEach(function(c,i){var h=c.outerHTML;if(h!==CACHE[i]){old.children[i].replaceWith(c);CACHE[i]=h;}});}
function DCLogic(p){this.props=p;}
DCLogic.prototype.setState=function(o){Object.assign(this.state,o);render();};
'''
html='''<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TechNova — الرئيسية (تجربة حقيقية)</title>
<meta name="claude:search" content="نموذج تجريبي للصفحة الرئيسية لموقع شركة تكنولوجيا وتعليم بتلات أقسام. فيه افتتاحية كود، فيديو حقيقي مالي الشاشة، روبوت بيتركّب مع النزول، ولقطة بتتحرك مع الماوس، وباقي أقسام الصفحة. عربي من اليمين للشمال، فاتح وغامق.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Space+Grotesk:wght@500;700&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet">
<style>
'''+css+keep+extra+'''
</style>
</head>
<body>
'''+intro+'''
<div id="root"></div>
<template id="tpl">
'''+body+'''
</template>
<script>
'''+runtime+script.replace('class Component extends DCLogic','comp=new (class Component extends DCLogic').rstrip()+''')({});
render();
(function(){var hv=document.getElementById('hero'),v=hv&&hv.querySelector('.hvv');
if(v&&innerWidth<760){v.poster='a/hero-m.jpg';v.src='a/hero-m.mp4';}
var pg=document.createElement('div');pg.id='prog';document.body.appendChild(pg);
if(hv){var g=document.createElement('div');g.className='glow';var sh=hv.querySelector('.shade');if(sh)sh.after(g);
hv.addEventListener('pointermove',function(e){var r=hv.getBoundingClientRect();hv.style.setProperty('--mx',(e.clientX-r.left)+'px');hv.style.setProperty('--my',(e.clientY-r.top)+'px');});}
var tk=0;function sc(){tk=0;var d=document.documentElement,m=d.scrollHeight-innerHeight;pg.style.transform='scaleX('+(m>0?scrollY/m:0)+')';
if(hv)hv.style.setProperty('--hp',Math.min(1,scrollY/Math.max(1,hv.offsetHeight)).toFixed(3));}
addEventListener('scroll',function(){if(!tk)tk=requestAnimationFrame(sc);},{passive:true});sc();})();
ROOT.addEventListener('click',function(e){var sb=e.target.closest('.hvsnd');if(sb){var c=sb.parentNode,fv=c.querySelector('video'),on=!c.classList.contains('on');c.classList.toggle('on',on);fv.muted=!on;if(on){fv.currentTime=0;fv.play();}sb.querySelector('span').textContent=on?'اكتم الصوت':'شغّل الصوت';return;}var a=e.target.closest('a[href="#"]');if(a)e.preventDefault();var el=e.target.closest('[data-h]');if(el){var f=H[+el.getAttribute('data-h')];if(typeof f==='function')f();}});
'''+tjs+'''
</script>
</body>
</html>
'''
CARD='<div class="hvf up"><video src="a/founder.mp4" poster="a/founder.jpg" autoplay muted loop playsinline></video><button type="button" class="hvsnd" aria-label="شغّل الصوت"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"></path></svg><span>شغّل الصوت</span></button><div class="hvfl"><b>كيرلس رفعت</b><span>مؤسس TechNova · بيحكيلك في دقيقة</span></div></div>'
html,n1=re.subn(r'(<div class="hvc"><div class="wrap"[^>]*>)',lambda m:m.group(1)+'\n'+CARD,html,count=1); assert n1==1
html,n2=re.subn(r'<a href="#" class="hvplay">.*?</a>','',html,count=1,flags=re.S); assert n2==1
HOME_CSS=r"""
/* owner 10/12: calmer full-frame background + founder video after the buttons on phone */
.hv .shade{background:linear-gradient(0deg,#061A2E 0%,rgba(6,26,46,0) 22%),linear-gradient(to left,rgba(6,26,46,.93) 0%,rgba(6,26,46,.74) 48%,rgba(6,26,46,.42) 100%)!important}
@container (max-width:860px){
 .hv .shade{background:linear-gradient(180deg,rgba(6,26,46,.5) 0%,rgba(6,26,46,.72) 40%,rgba(6,26,46,.95) 72%,#061A2E 100%)!important}
 .hvc .wrap>.tag{order:1}.hvc .wrap>.hvt{order:2}.hvc .wrap>.lead{order:3}.hvc .wrap>.row{order:4}
 .hvc .wrap>.hvf{order:5;margin-top:22px}.hvc .wrap>.g3{order:6}
}

.nvs{display:flex;align-items:flex-end;gap:6px;margin-bottom:14px}
.nvs img{width:92px;flex:none;animation:nbob 4s ease-in-out infinite;filter:drop-shadow(0 10px 14px rgba(0,0,0,.3))}
.nvs span{position:relative;background:#38D5EC;color:#062033;font-weight:700;font-size:15px;line-height:1.6;padding:10px 16px;border-radius:18px 18px 18px 4px;margin-bottom:26px;max-width:340px;box-shadow:0 8px 22px rgba(0,0,0,.18)}
@keyframes nbob{50%{translate:0 -9px}}
.hv .hvn{animation:hrise .9s 2.5s both,nbob 4s 3.4s ease-in-out infinite;width:min(170px,12cqi)}
@container (max-width:860px){.nvs img{width:70px}.nvs span{font-size:14px;margin-bottom:18px}}
@media (prefers-reduced-motion:reduce){.nvs img,.hv .hvn{animation:none}}

.lcnt{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;text-align:center}
.lcnt>div{padding:22px 10px;border-radius:20px;background:var(--card);border:1px solid var(--line);display:flex;flex-direction:column;gap:4px}
.lcnt b{font-size:clamp(34px,4.4cqi,56px);line-height:1;color:#38D5EC}.lcnt span{font-weight:600}
.cnote{margin:14px 0 0;font-size:13px;opacity:.7;text-align:center}
.gtab{display:flex;flex-direction:column;gap:12px}
.grow{display:grid;grid-template-columns:1.2fr 1.3fr 1fr 1fr auto;gap:16px;align-items:center;padding:16px 20px;border-radius:18px;background:var(--card);border:1px solid var(--line);transition:transform .2s,border-color .2s}
.grow:hover{transform:translateY(-3px);border-color:#38D5EC}
.grow b{display:block;font-size:19px}.grow small{color:#1F7E9F;font-weight:700}.gd{font-weight:600}
.gs{display:flex;flex-direction:column;gap:6px;font-weight:700;font-size:14px}.gs i{display:block;height:7px;border-radius:9px;background:var(--line);overflow:hidden}.gs u{display:block;height:100%;background:#38D5EC;border-radius:9px}
.gleft.hot{color:#E8743B}.gfull{opacity:.6}
.grow .btn{min-height:46px;padding:10px 20px;font-size:16px}
@container (max-width:860px){.lcnt{grid-template-columns:repeat(2,minmax(0,1fr))}.grow{grid-template-columns:1fr 1fr;gap:10px}.grow .btn{grid-column:1/-1}}
"""
def before(html,marker,block):
    i=html.find(marker,html.find('<template id="tpl">')); assert i>0,marker
    j=html.rfind('<section',0,i); return html[:j]+block+html[j:]
NEWS=[('مسابقة','يوليو 2026','فريق TechNova في مسابقة Fibonacci للروبوتات','طلابنا شاركوا بروبوتاتهم في الإسكندرية ورجعوا بشهادات وميداليات.','assets/v3-comp-stage.jpg'),
('تسجيل','مفتوح دلوقتي','مجموعات جديدة للبرمجة والروبوتكس','احجز مكان ابنك في المجموعة المناسبة لسنّه، في الفرع أو أونلاين.','assets/v3-class.jpg'),
('محتوى','سلسلة','«AI ببساطة»: الذكاء الاصطناعي في حلقات قصيرة','حلقات بنشرح فيها الذكاء الاصطناعي بلغة بسيطة لأي حد.','assets/v3-instructor.jpg')]
html=before(html,'كل قسم بيقوّي التاني','<section class="sec alt"><div class="wrap"><div class="nhead"><div><p class="kick t-edu">آخر الأخبار</p><h2 class="h2">إيه الجديد في <span class="hl">TechNova</span>؟</h2></div><a href="#" class="btn b-ghost">كل الأخبار</a></div><div class="g3">'+''.join('<a href="#" class="card lift ncard"><span class="nimg"><img src="%s" alt=""><i>%s</i></span><span class="nb"><small>%s</small><b>%s</b><span class="muted">%s</span></span></a>'%(im,tg,dt,ti,tx) for tg,dt,ti,tx,im in NEWS)+'</div></div></section>\n')
a1='<p class="kick t-edu">طلابنا برّه الفصل</p>'; assert a1 in html
html=html.replace(a1,'<p class="kick t-edu">إنجازاتنا</p>')
a2='</div></div></section>\n<section class="sec" style="padding-block:36px">'; assert html.count(a2)==1
html=html.replace(a2,'</div>\n<div class="tl"><div class="te on"><i></i><small>يوليو 2026</small><b>مسابقة <span class="en">Fibonacci</span> للروبوتات</b><span class="muted">الإسكندرية · شهادات وميداليات</span></div><div class="te"><i></i><small>الجاية</small><b>المسابقة اللي بنجهّز لها</b><span class="muted">هتتضاف هنا أول ما تحصل</span></div><a href="#" class="btn b-ghost" style="align-self:center;margin-inline-start:auto">صفحة الإنجازات</a></div>\n'+a2[len('</div>'):])
PERSON='<svg aria-hidden="true" width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"></circle><path d="M4 21a8 8 0 0 1 16 0"></path></svg>'
TEAM='<div class="card tm"><span class="tp"><img src="a/founder.jpg" alt="كيرلس رفعت"></span><b>كيرلس رفعت</b><small class="t-edu">المؤسس والمدير التنفيذي</small><span class="muted">بيقود TechNova وبيدرّس بنفسه.</span></div>'+''.join('<div class="card tm"><span class="tp ph">%s</span><b>مدرّب %d</b><small class="t-edu">%s</small><span class="muted">الاسم والصورة والنبذة هيتضافوا.</span></div>'%(PERSON,k,r) for k,r in ((1,'روبوتكس'),(2,'برمجة'),(3,'ذكاء اصطناعي')))
html=before(html,'اللي الأهالي بيسألوا عنه','<section class="sec alt"><div class="wrap"><p class="kick t-edu">الفريق</p><h2 class="h2" style="margin-bottom:8px">مين اللي <span class="hl">بيعلّم ابنك</span>؟</h2><p class="lead muted" style="margin-bottom:24px">مدرّبين بيشتغلوا في التكنولوجيا فعلاً، مش بيشرحوها بس.</p><div class="g4">'+TEAM+'</div></div></section>\n')
html=html.replace('<a href="#"><span class="en">Education</span></a>','<a href="education.html"><span class="en">Education</span></a>').replace('<a href="#"><span class="en">Smart Solutions</span></a>','<a href="solutions.html"><span class="en">Smart Solutions</span></a>').replace('<a href="#"><span class="en">R&amp;D</span></a>','<a href="rnd.html"><span class="en">R&amp;D</span></a>').replace('<a href="#" aria-label="TechNova">','<a href="index.html" aria-label="TechNova">')
for pg,col in (('education.html','eduHot'),('solutions.html','solHot'),('rnd.html','labHot')):
    o='<a href="#" class="hd up" style="--c:var(--%s);'%col; assert o in html,col; html=html.replace(o,o.replace('href="#"','href="%s"'%pg),1)
def nova_at(html,marker,pose,text,key,tip):
    i=html.find(marker,html.find('<template id="tpl">')); assert i>0,marker
    j=html.rfind('<p class="kick',0,i+1); assert j>0,marker
    return html[:j]+'<div class="nvs" data-nova="%s|%s|%s"><img src="assets/nova-%s.webp" alt="Nova"><span>%s</span></div>'%(key,pose,tip,pose,text)+html[j:]
html=nova_at(html,'اكتشف مسار ابنك</p>','thinking','قولّي سنّه… وأنا أرشّحلك البرنامج المناسب.','find','مش عارف تبدأ منين؟ اختار السن.')
html=nova_at(html,'>إنجازاتنا</p>','celebrating','فخور بيهم! ودي أول مسابقة مش آخرها.','comp','طلابنا رجعوا بميداليات!')
html=nova_at(html,'مين اللي <span class="hl">بيعلّم ابنك','explaining','تعالى أعرّفك على الفريق.','team','اتعرّف على المدرّبين.')
html=nova_at(html,'اللي الأهالي بيسألوا عنه','thinking','عندك سؤال؟ غالباً إجابته هنا… ولو مش هنا اسألني.','faq','عندك سؤال؟ دوس عليّا.')
html=html.replace('</style>\n</head>',FLOAT_CSS+HOME_CSS+'</style>\n</head>',1).replace('<div id="root"></div>','<div id="root"></div>'+float_html('عايز أسأل عن كورسات TechNova'),1)
i=html.rfind('</script>'); html=html[:i]+FLOAT_JS+html[i:]
CNT=[(48,'طالب نشط دلوقتي'),(312,'حصة اتعملت السنة دي'),(27,'شهادة صدرت'),(7,'أماكن بنعلّم فيها')]
html=before(html,'إيه الجديد في','<section class="sec" style="padding-block:44px"><div class="wrap"><div class="lcnt">'+''.join('<div><b class="en" data-count="%d">0</b><span>%s</span></div>'%c for c in CNT)+'</div><p class="cnote">الأرقام دي هتيجي من النظام مباشرة وبتتحدّث لوحدها · اللي ظاهر هنا <b>مثال</b> للتصميم.</p></div></section>\n')
GR=[('Explorers','4–6 سنين','السبت · 4:00 م','الفرع الرئيسي',3,8),('Builders','7–9 سنين','الأحد والأربعاء · 5:30 م','الفرع الرئيسي',1,10),('Engineer','10–12 سنة','الجمعة · 11:00 ص','أونلاين مباشر',5,10),('Innovators Foundation','13–15 سنة','الثلاثاء · 6:00 م','مكان شريك',0,8)]
def grow(n,a,d,pl,left,cap):
    full=left==0; pct=int(100*(cap-left)/cap)
    st='<span class="gfull">اكتملت</span>' if full else '<span class="gleft%s">فاضل %d</span>'%(' hot' if left<=2 else '',left)
    bt='<a href="#" class="btn b-ghost reqb" data-g="قايمة انتظار · %s (%s)">قايمة الانتظار</a>'%(n,a) if full else '<a href="#" class="btn b-sky reqb" data-g="%s (%s) · %s · %s">اطلب مكان</a>'%(n,a,d,pl)
    return '<div class="grow"><div><b class="en">%s</b><small>%s</small></div><div class="gd">%s</div><div class="gd muted">%s</div><div class="gs">%s<i><u style="width:%d%%"></u></i></div>%s</div>'%(n,a,d,pl,st,pct,bt)
html=before(html,'من القطعة للروبوت','<section class="sec alt"><div class="wrap"><div class="nvs" data-nova="grp|pointing|شايف «فاضل 1»؟ الحق مكانك."><img src="assets/nova-pointing.webp" alt="Nova"><span>الأماكن بتخلص! اختار مجموعتك واطلب مكان.</span></div><p class="kick t-edu">المجموعات الجاية</p><h2 class="h2" style="margin-bottom:8px">اختار المجموعة و<span class="hl">اطلب مكان</span></h2><p class="lead muted" style="margin-bottom:22px">الجدول ده من نظامنا مباشرة. اطلب المكان، وهنكلمك نأكد الحجز — مفيش دفع قبل التأكيد.</p><div class="gtab">'+''.join(grow(*g) for g in GR)+'</div><p class="cnote">المواعيد والأعداد هنا <b>مثال</b> للتصميم؛ في الموقع الحقيقي هتيجي من النظام.</p></div></section>\n')
exec(open('twodiv.py',encoding='utf-8').read())
html=two(html,'index')
exec(open('ux.py',encoding='utf-8').read())
html=ux(html,'index')
exec(open('quiz.py',encoding='utf-8').read())
html=quiz(html,'index')
open('site/index.html','w',encoding='utf-8',newline='\n').write(html)
print(len(html))

# comparison pill → home-v2 (owner 10/12: compare dark vs light home)
_p='site/index.html';_h=open(_p,encoding='utf-8').read()
if 'id="cmp2"' not in _h:
    _h=_h.replace('</body>','<a id="cmp2" href="home-v2.html" style="position:fixed;top:84px;left:16px;z-index:60;background:#fff;color:#0B3B5B;font:700 14px \'IBM Plex Sans Arabic\',sans-serif;padding:8px 14px;border-radius:999px;text-decoration:none;box-shadow:0 8px 24px -8px rgba(0,0,0,.5)">شوف النسخة الفاتحة ←</a></body>',1)
    open(_p,'w',encoding='utf-8').write(_h)

# strip words (owner 10/12): Hotel Systems -> Smart Experiences, Scratch -> Game Development (strip only)
_p='site/index.html';_h=open(_p,encoding='utf-8').read()
_h=_h.replace('<span class="en">Hotel Systems</span>','<span class="en">Smart Experiences</span>').replace('<span class="en">Scratch</span><i>◆</i>','<span class="en">Game Development</span><i>◆</i>')
assert 'Hotel Systems' not in _h
open(_p,'w',encoding='utf-8').write(_h)
