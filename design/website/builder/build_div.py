# -*- coding: utf-8 -*-
import re, shutil, os
exec(open('floats.py',encoding='utf-8').read())
bp=open('build_page.py',encoding='utf-8').read()
runtime=re.search(r"runtime=r'''(.*?)'''",bp,re.S).group(1)
PAGES={'index.html':'index.html','education.html':'education.html','solutions.html':'solutions.html','rnd.html':'rnd.html'}
def nav(html):
    for lab,pg in (('Education','education.html'),('Smart Solutions','solutions.html'),('R&amp;D','rnd.html')):
        html,n=re.subn(r'<a href="#"([^>]*)><span class="en">'+re.escape(lab)+r'</span></a>',lambda m:'<a href="%s"%s><span class="en">%s</span></a>'%(pg,m.group(1),lab),html,count=1); assert n==1,lab
    return html.replace('<a href="#" aria-label="TechNova">','<a href="index.html" aria-label="TechNova">')
EXTRA=r'''
:root{--navy:#0B3B5B;--teal:#1F7E9F;--sky:#38D5EC}
html{scroll-behavior:smooth}body{margin:0;background:#061A2E}
#prog{position:fixed;top:0;right:0;left:0;height:3px;z-index:90;background:linear-gradient(90deg,#38D5EC,#1F7E9F);transform-origin:right;transform:scaleX(0);pointer-events:none}
.sec,.sec.alt,.foot{background-image:none}
.hero{background:#061A2E!important;background-image:none!important;clip-path:none!important;padding-bottom:0!important;min-height:min(78svh,720px);display:flex;align-items:center}
.hero .hbg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(calc(1.04 + var(--hp,0)*.12))}
.hero .hsh{position:absolute;inset:0;background:linear-gradient(90deg,rgba(6,26,46,.62),rgba(6,26,46,.78) 45%,rgba(6,26,46,.94)),linear-gradient(0deg,rgba(6,26,46,.9),transparent 50%)}
.hero .glow{position:absolute;inset:0;pointer-events:none;background:radial-gradient(420px circle at var(--mx,30%) var(--my,40%),rgba(56,213,236,.2),transparent 70%);mix-blend-mode:screen}
.hero>.wrap{position:relative;z-index:2;width:100%}
.hero .hero2>div{animation:dvin .8s both}.hero .hero2>div+div{animation-delay:.25s}
@keyframes dvin{from{opacity:0;transform:translateY(28px)}to{opacity:1;transform:none}}
.sysf{border-radius:16px;overflow:hidden;background:#0B2238;box-shadow:0 0 0 1px rgba(255,255,255,.14),0 26px 60px rgba(0,0,0,.5);position:relative}
.sysf .mbar{display:flex;align-items:center;gap:6px;padding:10px 12px;background:#0B2238}
.sysf .mbar i{width:9px;height:9px;border-radius:50%;background:rgba(255,255,255,.3)}.sysf .mbar span{flex:1;height:8px;border-radius:6px;background:rgba(255,255,255,.12);margin-inline-start:8px}
.sysv{position:relative;aspect-ratio:16/9;background:#fff}.sysv img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:top;animation:sysx 9s infinite}
.sysv img+img{animation-delay:-4.5s}
@keyframes sysx{0%,44%{opacity:1}50%,94%{opacity:0}100%{opacity:1}}
.sysf small{position:absolute;bottom:10px;inset-inline-start:10px;padding:5px 10px;border-radius:999px;background:rgba(6,26,46,.85);color:#BFF3FB;font-size:12px;font-weight:700}
.nav a.cur{color:var(--sky,#38D5EC);box-shadow:0 2px 0 #38D5EC}
@supports (animation-timeline:view()){
@keyframes tnrise{from{opacity:0;transform:translateY(46px)}to{opacity:1;transform:none}}
.sec>*{animation:tnrise linear both;animation-timeline:view();animation-range:entry 0% entry 38%}
}
@media (prefers-reduced-motion:reduce){.sec>*,.hero .hero2>div{animation:none}.hero .hbg{transform:none}}
@container (max-width:860px){.hero .hsh{background:linear-gradient(0deg,rgba(6,26,46,.96) 35%,rgba(6,26,46,.7))}.hero .glow{display:none}}
'''
JS=r'''
ROOT.addEventListener('click',function(e){var a=e.target.closest('a[href="#"]');if(a)e.preventDefault();var el=e.target.closest('[data-h]');if(el){var f=H[+el.getAttribute('data-h')];if(typeof f==='function')f();}});
(function(){var hv=document.querySelector('.hero'),pg=document.createElement('div');pg.id='prog';document.body.appendChild(pg);
if(hv)hv.addEventListener('pointermove',function(e){var r=hv.getBoundingClientRect();hv.style.setProperty('--mx',(e.clientX-r.left)+'px');hv.style.setProperty('--my',(e.clientY-r.top)+'px');});
var tk=0;function sc(){tk=0;var d=document.documentElement,m=d.scrollHeight-innerHeight;pg.style.transform='scaleX('+(m>0?scrollY/m:0)+')';if(hv)hv.style.setProperty('--hp',Math.min(1,scrollY/Math.max(1,hv.offsetHeight)).toFixed(3));}
addEventListener('scroll',function(){if(!tk)tk=requestAnimationFrame(sc);},{passive:true});sc();})();
'''
def nova_at(html,marker,pose,text,key,tip):
    i=html.find(marker,html.find('<section class="sec'))
    assert i>0,marker
    sec=html.rfind('<section',0,i); j=html.find('<p class="kick',sec,i)
    if j<0: j=html.rfind('<h2',sec,i)
    assert j>0,marker
    return html[:j]+'<div class="nvs" data-nova="%s|%s|%s"><img src="assets/nova-%s.webp" alt="Nova"><span>%s</span></div>'%(key,pose,tip,pose,text)+html[j:]
NOVAS={'V3Education':[('برنامج لكل سن','thinking','مش عارف أنهي برنامج؟ كل سن وليه برنامجه.','prog','اختار البرنامج حسب سن ابنك.'),('نكمّل التعلم في البيت','explaining','الحصة مش بتخلص في الفصل… المنصة بتكمّل معاه في البيت.','plat','تابع ابنك حصة بحصة من موبايلك.'),('معسكرات وورش','celebrating','الإجازة أحلى بمشروع جديد!','camp','فيه معسكرات وورش في الإجازات.')],
'V3Solutions':[('بنبني إيه؟','pointing','دي الحاجات اللي بنبنيها… وأي حاجة تانية احكيلي عنها.','what','محتاج نظام أو موقع أو تطبيق؟'),('من أول مكالمة للتشغيل','explaining','خطوة خطوة، وإنت شايف كل مرحلة بعينك.','steps','عايز تعرف بنشتغل إزاي؟'),('احكيلنا عن مشروعك','thinking','احكيلي المشكلة… والحل علينا.','brief','احكيلنا عن مشروعك وهنكلمك.')],
'V3RnD':[('منتجات المعمل','screwdriver','هنا بنبني ونجرّب قبل ما أي حاجة تطلع ليك.','lab','شوف المعمل بيبني إيه.'),('المعمل بيخدم القسمين إزاي؟','explaining','اللي بنبنيه مرة بنستخدمه مرتين: في التعليم وفي الحلول.','both','المعمل بيخدم القسمين.')]}
exec(open('twodiv.py',encoding='utf-8').read())
exec(open('ux.py',encoding='utf-8').read())
exec(open('quiz.py',encoding='utf-8').read())
def page(src,out,title,desc,vid,cur):
    s=open('site-v3/project/%s.dc.html'%src,encoding='utf-8').read()
    css=re.search(r'<style>(.*?)</style>',s,re.S).group(1).replace('./assets/','assets/')
    body=s[s.find('</helmet>')+9:s.find('</x-dc>')].strip().replace('./assets/','assets/')
    script=re.search(r'data-dc-script[^>]*>(.*?)</script>',s,re.S).group(1)
    body,n=re.subn(r'<div class="grid"></div>\s*<div class="slash"></div>\s*<svg class="wires".*?</svg>','<video class="hbg" src="a/%s.mp4" poster="a/%s.jpg" autoplay muted loop playsinline></video><div class="hsh"></div><div class="glow"></div>'%(vid,vid),body,count=1,flags=re.S); assert n==1,src
    body=nav(body)
    for nv in NOVAS[src]: body=nova_at(body,*nv)
    if src=='V3Solutions':
        i=body.find('<div class="mock"'); j=body.find('<div class="card" style="background:rgba(255,255,255,',i); assert 0<i<j
        body=body[:i]+'<div class="sysf"><div class="mbar"><i></i><i></i><i></i><span></span></div><div class="sysv"><img src="a/sys1.jpg" alt="شاشة التسجيل في نظام TechNova"><img src="a/sys2.jpg" alt="شاشة التأكد من الشهادة في نظام TechNova"></div><small>شاشات حقيقية من نظام TechNova</small></div>'+body[j:]
    for f in set(re.findall(r'assets/([\w\-.]+)',body+css)):
        p='prev/assets/'+f
        if os.path.exists(p): shutil.copy(p,'site/assets/'+f)
        elif not os.path.exists('site/assets/'+f) and '{' not in f: print('MISSING',src,f)
    html='''<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>'''+title+'''</title>
<meta name="claude:search" content="'''+desc+'''">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Space+Grotesk:wght@500;700&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet">
<style>
'''+css+EXTRA+FLOAT_CSS+'''
</style>
</head>
<body>
<div id="root"></div>'''+float_html('عايز أسأل عن '+title.replace(' (تجربة)',''))+'''
<template id="tpl">
'''+body+'''
</template>
<script>
'''+runtime+script.replace('class Component extends DCLogic','comp=new (class Component extends DCLogic').rstrip()+''')({});
render();
'''+JS+FLOAT_JS+'''
</script>
</body>
</html>
'''
    html=two(html,out[:-5])
    html=ux(html,out[:-5])
    html=quiz(html,out[:-5])
    open('site/'+out,'w',encoding='utf-8',newline='\n').write(html); print(out,len(html))
page('V3Education','education.html','TechNova Education (تجربة)','نموذج تجريبي لصفحة قسم التعليم في موقع شركة تكنولوجيا: برامج حسب السن، المنصة، الجهات، المعسكرات والمسابقات.','hero','education.html')
page('V3Solutions','solutions.html','TechNova — المنتجات والحلول (تجربة)','نموذج تجريبي لصفحة قسم المنتجات والحلول: TechNova Inside ومنتجات للمدارس والفنادق، خطوات الشغل، ونموذج طلب عرض.','sol','solutions.html')
page('V3RnD','rnd.html','معمل TechNova (تجربة)','نموذج تجريبي لصفحة المعمل: منتجات المعمل وإزاي بيخدم التعليم والحلول.','rnd','rnd.html')
exec(open('programs.py',encoding='utf-8').read())
exec(open('pages.py',encoding='utf-8').read())
