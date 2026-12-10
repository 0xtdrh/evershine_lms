# Owner 10/12 «كله» (2,3,5): last build step on every dark page.
# - images below the top load only when needed (lazy), never inside <script> strings
# - phone bottom bar: «سجّل ابنك», hides while the footer is on screen (the footer has the same buttons)
# - link preview tags (description + og/twitter). In the real site og:image/url must be absolute (site domain).
import glob,re
DESC={'index':'TechNova في الغردقة: تعلّم برمجة وروبوتات وذكاء اصطناعي بمشاريع حقيقية من 4 سنين لحد الجامعة، وحلول تكنولوجيا للمدارس والجهات.'}
CSS='<style>/*PL*/@media (max-width:700px){html.ft-in .mbar{transform:translateY(110%)!important}}</style>'
JS='''<script>/*PL*/(function(){var f=document.querySelector('footer');if(!f||!('IntersectionObserver' in window))return;new IntersectionObserver(function(e){document.documentElement.classList.toggle('ft-in',e[0].isIntersecting)},{threshold:0}).observe(f)})();</script>'''
def lazy(h):
    first=h.find('</section>')  # the top section stays eager
    out=[];pos=0
    for m in re.finditer(r'<script\b.*?</script>',h,re.S):
        out.append(('html',h[pos:m.start()],pos));out.append(('js',m.group(0),m.start()));pos=m.end()
    out.append(('html',h[pos:],pos))
    res=''
    for kind,txt,start in out:
        if kind=='html':
            def f(m):
                tag=m.group(0)
                if start+m.start()<first or 'loading=' in tag or "'+" in tag: return tag
                return tag.replace('<img ','<img loading="lazy" decoding="async" ',1)
            txt=re.sub(r'<img [^>]*>',f,txt)
        res+=txt
    return res
n=0
for p in glob.glob('site/*.html'):
    if p.endswith('home-v2.html'): continue
    h=open(p,encoding='utf-8').read()
    if '/*PL*/' in h: continue
    name=p.replace('\\','/').split('/')[-1][:-5]
    h=lazy(h)
    h=h.replace('<div class="mbar"><a href="register.html" class="p">سجّل الآن</a>','<div class="mbar"><a href="register.html" class="p">سجّل ابنك</a>')
    t=re.search(r'<title>([^<]*)</title>',h).group(1).replace(' (تجربة حقيقية)','').replace(' (تجربة)','')
    d=DESC.get(name,t+' — TechNova: تعليم التكنولوجيا وبناؤها في الغردقة.')
    meta=(f'<meta name="description" content="{d}"><meta property="og:type" content="website"><meta property="og:site_name" content="TechNova">'
          f'<meta property="og:title" content="{t}"><meta property="og:description" content="{d}"><meta property="og:image" content="a/og.jpg">'
          f'<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:locale" content="ar_EG">'
          f'<meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#061A2E">')
    h=h.replace('</head>',meta+CSS+'</head>',1)
    j=h.rfind('</body>'); h=h[:j]+JS+h[j:]
    open(p,'w',encoding='utf-8').write(h); n+=1
print('polish pages',n)
