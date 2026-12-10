# two customer-facing divisions (Education + Products & Solutions), Lab inside the company, AI as a layer
PS='المنتجات والحلول'
CHK='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"></path></svg>'
ARR='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"></path></svg>'
TWO_CSS=r'''
.g2x{grid-template-columns:repeat(2,minmax(0,1fr))!important}
.labs{display:flex;align-items:center;gap:16px;margin-top:18px;padding:16px 22px;border:1px dashed var(--line);border-radius:18px;background:var(--card);color:var(--ink);text-decoration:none}
.labs img{width:64px;flex:none}.labs b{display:block;font-size:17px}.labs span{color:var(--muted);font-size:15px;line-height:1.6}.labs i{margin-inline-start:auto;font-style:normal;font-weight:700;color:var(--lab);white-space:nowrap}
.ai{background:linear-gradient(135deg,#071B30,#0B3350);color:#EAF6FB;border-radius:26px;padding:clamp(22px,3.4cqi,44px);position:relative;overflow:hidden}
.ai:before{content:"AI";position:absolute;inset-inline-end:-10px;top:-38px;font:700 190px/1 "Space Grotesk",sans-serif;color:rgba(56,213,236,.07);pointer-events:none}
.ai h2{color:#fff}.ai .lead{color:#C9DCE7;max-width:640px}
.aig{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:22px}
.aic{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);border-radius:18px;padding:20px}
.aic h3{margin:0 0 12px;font-size:19px;color:#8CE8F6}
.aic li{display:flex;gap:10px;align-items:flex-start;margin-bottom:10px;line-height:1.7}.aic ul{list-style:none;margin:0;padding:0}
.aic li svg{flex:none;margin-top:5px;color:#38D5EC}
.soon{display:inline-block;font-size:12px;font-weight:700;padding:2px 9px;border-radius:999px;background:rgba(255,255,255,.12);color:#C9DCE7;margin-inline-start:6px;white-space:nowrap}
.pst{align-self:flex-start;font-size:12px;font-weight:700;padding:3px 10px;border-radius:999px;background:var(--solBg);color:var(--sol)}
.pst.now{background:#DDF7E7;color:#0C6B3A}
.pfe{display:grid;grid-template-columns:1.1fr 1fr;gap:26px;align-items:center;padding:clamp(20px,3cqi,34px);border-top:5px solid var(--solHot);margin-bottom:18px}
.pfe img{width:100%;border-radius:14px;border:1px solid var(--line);display:block}
.pfe .four{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:6px 0 4px}
.pfe .four div{border:1px solid var(--line);border-radius:12px;padding:10px 12px;font-weight:700;font-size:15px}
.pfe .four small{display:block;font-weight:500;color:var(--muted);font-size:13px;margin-top:2px}
@container (max-width:860px){.g2x{grid-template-columns:1fr!important}.aig,.pfe{grid-template-columns:1fr}.labs{flex-wrap:wrap}.labs i{margin-inline-start:0}}
'''
def _li(t,soon=False): return '<li>'+CHK+'<span>'+t+('<span class="soon">قريب</span>' if soon else '')+'</span></li>'
def ai_block(title,lead,cols,sid='ai'):
    return '<section class="sec" id="%s"><div class="wrap"><div class="ai"><p class="kick" style="color:#8CE8F6">الذكاء الاصطناعي</p><h2 class="h2">%s</h2><p class="lead">%s</p><div class="aig">'%(sid,title,lead)+''.join('<div class="aic"><h3>%s</h3><ul>%s</ul></div>'%(h,''.join(_li(*x) for x in items)) for h,items in cols)+'</div></div></div></section>\n'
def _sec_before(html,marker,block,start=0):
    i=html.find(marker,start); assert i>0,marker
    j=html.rfind('<section',0,i); assert j>0,marker
    return html[:j]+block+html[j:]
def two(html,page):
    import re
    t0=html.find('<template id="tpl">'); assert t0>0
    head,html=html[:t0],html[t0:]
    head=head.replace('</style>\n</head>',TWO_CSS+'</style>\n</head>',1); assert 'g2x' in head
    # nav + names
    html,n=re.subn(r'<a href="rnd\.html"[^>]*><span class="en">R&amp;D</span></a>','<a href="index.html#ai"><span class="en">AI</span></a>',html); assert n>=1,page
    html=html.replace('<span class="en">Smart Solutions</span>',PS).replace('شوف Smart Solutions','شوف '+PS).replace('قسم Smart Solutions','قسم '+PS)
    html=re.sub(r'<p class="en"( style="color:#EAF6FB;font-weight:700;margin:0 0 12px")>Smart Solutions</p>',r'<p\1>'+PS+'</p>',html)
    html=html.replace('<li><a href="#"><span class="en">R&amp;D</span> · المعمل</a></li>','<li><a href="rnd.html">المعمل</a></li>')
    html=html.replace('<li><a href="#">أنظمة الفنادق</a></li>','<li><a href="solutions.html">TechNova Inside</a></li><li><a href="solutions.html">حلول الفنادق والأماكن</a></li>')
    html=html.replace('>Smart Solutions</text>','>Products</text>').replace('>بنبنيها لشغلك</text>','>منتجات وحلول لجهتك</text>').replace('>R&amp;D</text>','>Lab</text>').replace('aria-label="الأقسام التلاتة بتخدم بعض"','aria-label="القسمين والمعمل بيخدموا بعض"')
    html=re.sub(r'<p class="en (t-sol"[^>]*)>Smart Solutions</p>',r'<p class="\1>'+PS+'</p>',html)
    if page=='index':
        # hero: two doors
        i=html.find('<a href="rnd.html" class="hd up"'); j=html.find('</a>',i)+4; assert i>0
        html=html[:i]+html[j:]
        k=html.rfind('<div class="g3"',0,i); html=html[:k]+'<div class="g3 g2x"'+html[k+len('<div class="g3"'):]
        html=html.replace('<b class="en" style="font-size:18px;display:block">Smart Solutions</b><span class="muted" style="font-size:15px">أنظمة ومواقع وتطبيقات</span>','<b style="font-size:18px;display:block">'+PS+'</b><span class="muted" style="font-size:15px">للمدارس والمراكز والفنادق والشركات</span>',1)
        html=html.replace('كورسات لابنك ولجهتك','كورسات برمجة وروبوتات و AI لابنك',1)
        html,n=re.subn(r'TechNova تلات أقسام بيكمّلوا بعض:[^<]*','بنعلّم ولادك البرمجة والروبوتات والذكاء الاصطناعي، وبنحوّل اللي بنعلّمه لمنتجات وحلول للمدارس والفنادق والشركات.',html,count=1); assert n==1
        html=html.replace('اطلب حل لشغلك','منتجات وحلول لجهتك',1)
        # doors section
        html=html.replace('<p class="kick muted">تلات أقسام · شركة واحدة</p>','<p class="kick muted">قسمين · شركة واحدة</p>',1)
        a=html.find('عايز إيه من TechNova؟'); g=html.find('<div class="g3">',a); assert g>0
        html=html[:g]+'<div class="g3 g2x">'+html[g+len('<div class="g3">'):]
        d2=html.find('<a href="#" class="card lift door"',g+30); d2=html.find('<a href="#" class="card lift door"',d2+30) if 'eduHot' in html[d2:d2+120] else d2
        d3=html.find('<a href="#" class="card lift door"',d2+30); e3=html.find('</a>',d3)+4; assert 0<d2<d3<e3 and 'labHot' in html[d3:d3+140]
        door=('<a href="solutions.html" class="card lift door" style="border-top-color:var(--solHot);--tint:var(--solBg)">'
         '<div class="doorimg" style="background:#061A2E"><img src="a/sys1.jpg" alt="شاشة حقيقية من نظام TechNova" style="object-position:top"></div>'
         '<div class="row"><span class="icon i-sol"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13 6l-2 12"></path></svg></span><div><p class="t-sol" style="margin:0;font-weight:700;font-size:20px">'+PS+'</p><p class="muted" style="margin:0;font-size:14px">للمدارس والمراكز والفنادق والشركات</p></div></div>'
         '<h3 class="h3">عايز منتج أو حل لجهتي</h3><ul class="list muted">'
         +''.join('<li><span class="t-sol">'+CHK+'</span><span>'+x+'</span></li>' for x in ('<b class="en">TechNova Inside</b>: نظام + منهج + تدريب لأي أكاديمية أو مدرسة','نادي تكنولوجيا وتجارب تفاعلية للفنادق والأماكن','محتوى تفاعلي عربي ومشاريع حسب الطلب'))
         +'</ul><span class="t-sol arr">ادخل قسم '+PS+' '+ARR+'</span></a>')
        html=html[:d2]+door+html[e3:]
        e=html.find('</div>',d2+len(door))+6
        html=html[:e]+'<a class="labs" href="rnd.html"><img src="assets/nova-screwdriver.webp" alt=""><div><b>ورا القسمين: معمل TechNova</b><span>المعمل بيبني المنهج والكيت والأدوات اللي القسمين بيشتغلوا بيها. مش بيبيع، بيصنع.</span></div><i>شوف المعمل ←</i></a>'+html[e:]
        html=html.replace('href="#" class="card lift door" style="border-top-color:var(--eduHot)','href="education.html" class="card lift door" style="border-top-color:var(--eduHot)',1)
        html=html.replace('كورسات برمجة وروبوتكس و AI: في الفرع، أونلاين، ومسجّلة','كورسات برمجة وروبوتات و AI: في الفرع، أونلاين، ومسجّلة',1).replace('<span>منتجات تعليمية: كيت ومناهج</span>','<span>معسكرات، ورش، وفرق مسابقات</span>',1).replace('<span>تعاونات تعليمية مع المدارس والحضانات والنوادي</span>','<span>في 7 أماكن في الغردقة</span>',1)
        # why section
        html=html.replace('ليه تلات أقسام؟','ليه قسمين ومعمل؟',1).replace('مش تلات شركات جنب بعض.','مش شركتين جنب بعض.',1)
        html=html.replace('<p class="kick t-lab en">R&amp;D</p>','<p class="kick t-lab">معمل TechNova</p>',1).replace('<p class="kick t-sol en">Smart Solutions</p>','<p class="kick t-sol">'+PS+'</p>',1)
        html=_sec_before(html,'class="lcnt"',ai_block('الـ AI عندنا في القسمين','مش قسم لوحده. بنعلّمه لولادك، وبنبني بيه منتجاتنا.',[('في التعليم',[('مسار AI للأطفال والشباب: يدرّب نموذج بإيده، مش يتفرج',),('سلسلة «AI ببساطة» المجانية',),('Nova مدرّس مساعد في الواجب: يدّي تلميح مش الإجابة',True)]),('في '+PS,[('نظام بينبّه بدري بالطالب اللي محتاج متابعة',True),('Nova بيتكلم مع الأطفال في الفنادق والأماكن',True),('مساعد واتساب يرد على عملاء شركتك',True)])]))
    if page=='solutions':
        html=html.replace('TechNova Smart Solutions','TechNova · '+PS)
        html,n=re.subn(r'(<h1 class="h1"[^>]*>)[^<]*',r'\1منتجات وحلول متجرّبة عندنا قبل ما توصلك',html,count=1); assert n==1
        html,n=re.subn(r'أنظمة فنادق، مواقع، تطبيقات موبايل، وبرامج على مقاس شغلك\.[^<]*','نظام، منهج، وتجارب تكنولوجية للمدارس والمراكز والفنادق. كل حاجة بنبيعها شغالة في أكاديميتنا كل يوم.',html,count=1); assert n==1
        html=html.replace('>احكيلنا عن مشروعك</a><a href="#" class="btn b-line">شوف شغلنا</a>','>اطلب عرض</a><a href="#products" class="btn b-line">شوف المنتجات</a>',1)
        k=html.find('بنبني إيه؟'); s=html.rfind('<section',0,k); e=html.find('</section>',k)+10; assert 0<s<k<e
        icons=re.findall(r'<span class="icon i-sol">.*?</span>',html[s:e],flags=re.S); assert len(icons)==6
        def pc(ic,st,now,h,p): return '<div class="card lift" style="padding:22px;display:flex;flex-direction:column;gap:12px">'+ic+'<span class="pst%s">%s</span><h3 class="h3">%s</h3><p class="muted" style="margin:0;line-height:1.7">%s</p></div>'%(' now' if now else '',st,h,p)
        P=[(icons[1],'قريب',0,'برامج المدارس','برنامج جوّه اليوم الدراسي، تجهيز معمل STEM، وتدريب واعتماد المدرّسين.'),
           (icons[5],'في المعمل',0,'الكيت','روبوت بمنهجه في علبة: جملة للمدارس واشتراك شهري للبيت.'),
           (icons[0],'تجربة أولى',0,'Kids Tech Club للفنادق','نادي تكنولوجيا للأطفال جوّه الفندق، بلغات النزلاء.'),
           (icons[4],'في المعمل',0,'تجارب تفاعلية للأماكن','حلبة روبوتات، Nova بيتكلم، ولعبة برمجة على شاشة لمس — بالإيجار الشهري للفنادق والمولات.'),
           (icons[2],'متاح',1,'محتوى تفاعلي عربي بالطلب','دروس تفاعلية ومحاكي روبوت بالعربي لمدرستك أو منصتك.'),
           (icons[3],'متاح',1,'مشاريع حسب الطلب','مواقع وأنظمة على مقاس شغلك، ومعاها صيانة شهرية.')]
        sec=('<section class="sec" id="products"><div class="wrap">'
         '<div class="nvs" data-nova="what|pointing|شوف عندنا إيه لجهتك."><img src="assets/nova-pointing.webp" alt="Nova"><span>كل منتج هنا متجرّب في أكاديميتنا الأول.</span></div>'
         '<p class="kick t-sol">المنتجات</p><h2 class="h2" style="margin-bottom:24px">عندنا إيه لجهتك؟</h2>'
         '<div class="card pfe"><div style="display:flex;flex-direction:column;gap:12px"><span class="pst now">المنتج الأساسي</span><h3 class="h2 en" style="margin:0">TechNova Inside</h3><p class="lead muted" style="margin:0">افتح أكاديمية تكنولوجيا جوّه مدرستك أو مركزك، من غير ما تبدأ من الصفر.</p>'
         '<div class="four"><div>النظام<small>تسجيل، حضور، فواتير، وأولياء أمور</small></div><div>المنهج<small>مستويات جاهزة من 4 سنين</small></div><div>الكيت<small>روبوت لكل مستوى</small></div><div>تدريب المدرّب<small>واعتماده</small></div></div>'
         '<div class="row"><a href="#" class="btn b-sky reqb" data-g="TechNova Inside · طلب عرض">اطلب عرض</a></div></div>'
         '<div><img src="a/sys1.jpg" alt="شاشة حقيقية من نظام TechNova"><small class="muted" style="display:block;margin-top:8px">شاشة حقيقية من النظام اللي شغال عندنا كل يوم</small></div></div>'
         '<div class="g3">'+''.join(pc(*x) for x in P)+'</div>'
         '<p class="muted" style="margin:14px 0 0;font-size:14px">«قريب» و«في المعمل» يعني لسه مش متاح للبيع. بنكتبها بصراحة.</p></div></section>')
        html=html[:s]+sec+html[e:]
        html=_sec_before(html,'من أول مكالمة للتشغيل',ai_block('AI جوّه منتجاتنا','بنبني فوق أقوى النماذج الموجودة، بحدود واضحة وموافقة ولي الأمر.',[('في النظام',[('تنبيه بدري بالطالب اللي محتاج متابعة',True),('مسودة تقرير الحصة تتكتب لوحدها والمدرّب يراجع',True)]),('في الأماكن والشركات',[('Nova بيتكلم مع الأطفال في التجارب التفاعلية',True),('مساعد واتساب يرد على عملاءك',True)])],'ai2'))
    if page=='education':
        html=_sec_before(html,'معسكرات وورش',ai_block('مسار AI لولادك','ابنك مش هيستخدم الـ AI وبس، هيفهمه ويبني بيه.',[('بيتعلم إيه؟',[('يدرّب نموذج بإيده على صور وأصوات',),('يبني مشروع بيستخدم AI في آخر المستوى',),('يعرف حدوده وإزاي يستخدمه صح',)]),('ومعاه',[('سلسلة «AI ببساطة» المجانية',),('Nova مدرّس مساعد في الواجب',True)])],'ai2'))
    html=html.replace("'Smart Solutions'","'"+PS+"'"); head=head.replace('بتلات أقسام','بقسمين ومعمل')
    assert 'Smart Solutions' not in html,(page,html[html.find('Smart Solutions')-80:html.find('Smart Solutions')+40])
    return head+html
