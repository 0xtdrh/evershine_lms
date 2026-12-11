# Owner 11/12: speed on phones / weak networks (S387) + what Google reads (S397).
# LAST build step (after make_en). Works on every page of the folder given (default «site»); safe to run twice.
#
# SPEED
#  - hero video: the phone no longer downloads the desktop video first (it was 2.3 MB + its poster, then swapped);
#    the right poster is preloaded; on «data saver» or a 2G / 3G connection only the picture shows (no video).
#  - the founder's video in the hero starts after the page has loaded (never on data saver / slow networks).
#  - fonts no longer block the first paint.
# GOOGLE
#  - JSON-LD: Organization, FAQPage (from the questions on the page), the six programmes as Course items.
#    Absolute links need the real domain: set SITE_URL below once the owner chooses it (empty = left out).
#  - ar / en alternate links on the home pages.
#  - NO address / phone / hours yet (the owner has not confirmed them): LocalBusiness is added only when PLACE is filled.
import glob,html,json,re,sys

SITE_URL=''   # e.g. 'https://technova.example' — the owner has not chosen the domain yet
PLACE=None    # {'street': '', 'city': 'Hurghada', 'phone': '', 'hours': 'Sa-Th 10:00-22:00', 'map': ''} once confirmed
SITE=sys.argv[1] if len(sys.argv)>1 else 'site'
MARK='<!--PS11-->'

# the hero is drawn by the page's own script, so this runs in the same place the old phone swap ran (after render())
HERO_JS=('if(v){var hm=innerWidth<760,hc=navigator.connection||{},hslow=hc.saveData||/(^|-)2g|3g/.test(hc.effectiveType||"");'
         'v.poster=hm?"a/hero-m.jpg":"a/hero.jpg";if(!hslow){v.muted=true;v.src=hm?"a/hero-m.mp4":"a/hero.mp4";'
         'var hp=v.play();if(hp&&hp.catch)hp.catch(function(){});}}')
FOUNDER_JS=('<script>/*PS*/(function(){var c=navigator.connection||{};if(c.saveData||/(^|-)2g|3g/.test(c.effectiveType||""))return;'
            'function go(){document.querySelectorAll("video[data-late]").forEach(function(v){v.src=v.getAttribute("data-late");'
            'v.removeAttribute("data-late");var p=v.play();if(p&&p.catch)p.catch(function(){});});}'
            'if(document.readyState==="complete")setTimeout(go,600);else addEventListener("load",function(){setTimeout(go,600);});})();</script>')
PRELOAD=('<link rel="preload" as="image" href="a/hero-m.jpg" media="(max-width:759px)" fetchpriority="high">'
         '<link rel="preload" as="image" href="a/hero.jpg" media="(min-width:760px)" fetchpriority="high">')

def text(x): return html.unescape(re.sub(r'<[^>]+>','',x)).strip()

def speed(h):
    # hero background video
    h,n=re.subn(r'<video class="hvv" src="a/hero\.mp4" poster="a/hero\.jpg" autoplay muted loop playsinline>\s*</video>',
                '<video class="hvv" muted loop playsinline preload="none"></video>',h,count=1)
    if n:
        old="if(v&&innerWidth<760){v.poster='a/hero-m.jpg';v.src='a/hero-m.mp4';}"
        assert old in h, 'hero swap line not found'
        h=h.replace(old,HERO_JS,1)
        h=h.replace('</head>',PRELOAD+'</head>',1)
    # the founder's video
    h,k=re.subn(r'<video src="(a/founder(?:-en)?\.mp4)" poster="([^"]+)" autoplay muted loop playsinline>',
                r'<video data-late="\1" poster="\2" muted loop playsinline preload="none">',h,count=1)
    if k: j=h.rfind('</body>'); h=h[:j]+FOUNDER_JS+h[j:]
    # fonts: do not hold the first paint
    def font(m):
        tag=m.group(0)
        if 'media=' in tag: return tag
        return (tag.replace('rel="stylesheet"','rel="stylesheet" media="print" onload="this.media=\'all\'"')
                +'<noscript>'+tag+'</noscript>')
    h=re.sub(r'<link href="https://fonts\.googleapis\.com/css2[^>]*>',font,h,count=1)
    if 'fonts.gstatic.com' not in h:
        h=h.replace('<link rel="preconnect" href="https://fonts.googleapis.com">','<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',1)
    return h

def ld(name,h,en):
    out=[]
    org={'@context':'https://schema.org','@type':'EducationalOrganization','name':'TechNova',
         'description':text(re.search(r'<meta name="description" content="([^"]*)"',h).group(1)) if 'name="description"' in h else 'TechNova',
         'areaServed':'EG','knowsLanguage':['ar','en']}
    if SITE_URL: org.update({'url':SITE_URL+'/','logo':SITE_URL+'/site-preview/assets/logo.png'})
    if PLACE:
        org.update({'@type':['EducationalOrganization','LocalBusiness'],'telephone':PLACE['phone'],'openingHours':PLACE['hours'],'hasMap':PLACE['map'],
                    'address':{'@type':'PostalAddress','streetAddress':PLACE['street'],'addressLocality':PLACE['city'],'addressCountry':'EG'}})
    if name in ('index','index-en'): out.append(org)
    # the questions that are really on the page
    qa=[(text(q),text(a)) for q,a in re.findall(r'<details[^>]*><summary>.*?<span class="qt">(.*?)</span>.*?</summary>(.*?)</details>',h,re.S)]
    qa=[(q,a) for q,a in qa if q and a]
    if qa:
        out.append({'@context':'https://schema.org','@type':'FAQPage','mainEntity':[{'@type':'Question','name':q,'acceptedAnswer':{'@type':'Answer','text':a}} for q,a in qa]})
    # a programme page = a course
    if name.startswith('program-'):
        t=text(re.search(r'<h1[^>]*>(.*?)</h1>',h,re.S).group(1)) if '<h1' in h else name
        d=re.search(r'<meta name="description" content="([^"]*)"',h)
        c={'@context':'https://schema.org','@type':'Course','name':t,'description':text(d.group(1)) if d else t,'inLanguage':'ar',
           'provider':{'@type':'EducationalOrganization','name':'TechNova'}}
        if SITE_URL: c['url']=f'{SITE_URL}/site-preview/{name}.html'
        out.append(c)
    return ''.join('<script type="application/ld+json">'+json.dumps(x,ensure_ascii=False)+'</script>' for x in out)

n=0
for p in sorted(glob.glob(SITE+'/*.html')):
    name=p.replace('\\','/').split('/')[-1][:-5]
    if name=='home-v2': continue
    h=open(p,encoding='utf-8').read()
    if MARK in h: continue
    en=name.endswith('-en')
    h=speed(h)
    extra=ld(name,h,en)
    if name in ('index','index-en') and 'hreflang="ar"' not in h:
        extra+='<link rel="alternate" hreflang="ar" href="index.html"><link rel="alternate" hreflang="en" href="index-en.html">'
    h=h.replace('</head>',extra+MARK+'</head>',1)
    open(p,'w',encoding='utf-8',newline='\n').write(h); n+=1
print('perf + seo:',n,'pages')
