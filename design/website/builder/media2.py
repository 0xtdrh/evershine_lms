# Owner 10/12 (10): media rebuilt from ONE data list (mirrors the future system table: upload OR link, category,
# program, series, album, date, views). Home = short part; media.html = full library; album-<id>.html = one event.
import json as _j
PROGN={'explorers':'Explorers','builders':'Builders','engineer':'Engineer','innovators-foundation':'Innovators Foundation','nova-innovators':'Nova Innovators','nova-launch':'Nova Launch'}
CATS=[('class','داخل الحصص'),('proj','مشاريع الطلاب'),('event','المسابقات والفعاليات'),('learn','سلاسل تعليمية'),('about','عن TechNova'),('news','أخبار')]
CATN=dict(CATS)
# k: video | image | link (u = YouTube / Facebook / Instagram / TikTok / Drive link) | news
ITEMS=[
 dict(id='alex',k='video',src='a/v/alex.mp4',th='a/v/alex.jpg',cat='event',album='alexandria',date='2026-10-05',t='فاكرين إسكندرية؟',s='أيام التجهيز، ويوم المسابقة، والميداليات'),
 dict(id='fibo',k='video',src='a/v/fibo.mp4',th='a/v/fibo.jpg',cat='event',album='alexandria',date='2026-07-12',t='Fibonacci Egypt: يوم المسابقة',s='الإسكندرية · يوليو 2026'),
 dict(id='class',k='video',src='a/v/class.mp4',th='a/v/class.jpg',cat='class',date='2026-10-12',t='لقطات من جوه الحصة',s='من غير تمثيل ولا تحضير'),
 dict(id='sensor',k='video',src='a/v/sensor.mp4',th='a/v/sensor.jpg',cat='proj',prog=['engineer','innovators-foundation'],date='2026-10-20',t='طالبين (12 و13 سنة) بيشرحوا حساس الضوء',s='توصيل الحساس بالـ Arduino والكود سطر سطر'),
 dict(id='ai0',k='video',src='a/v/ai0.mp4',th='a/v/ai0.jpg',cat='learn',series='ai',ep='المقدمة',date='2026-10-15',t='«AI ببساطة» · المقدمة',s='ليه عملنا السلسلة'),
 dict(id='ai1',k='video',src='a/v/ai1.mp4',th='a/v/ai1.jpg',cat='learn',series='ai',ep='الحلقة 1',date='2026-10-22',t='«AI ببساطة» · لو الـ AI اختفى؟',s='الحلقة 1'),
 dict(id='ai2',k='video',src='a/v/ai2.mp4',th='a/v/ai2.jpg',cat='learn',series='ai',ep='الحلقة 2',date='2026-11-05',t='«AI ببساطة» · الـ AI بيفكر إزاي؟',s='الحلقة 2'),
 dict(id='ai3',k='video',src='a/v/ai3.mp4',th='a/v/ai3.jpg',cat='learn',series='ai',ep='الحلقة 3',date='2026-11-15',t='«AI ببساطة» · ChatGPT بيكتب إزاي؟',s='الحلقة 3'),
 dict(id='ai4',k='video',src='a/v/ai4.mp4',th='a/v/ai4.jpg',cat='learn',series='ai',ep='الحلقة 4',date='2026-11-25',t='«AI ببساطة» · ليه الـ AI بيغلط بثقة؟',s='الحلقة 4'),
 dict(id='why',k='video',src='a/v/why.mp4',th='a/v/why.jpg',cat='about',date='2026-10-08',t='ليه اسمنا TechNova؟',s='حكاية الاسم'),
 dict(id='prog',k='video',src='a/v/prog.mp4',th='a/v/prog.jpg',cat='about',date='2026-10-18',t='البرمجة مش كود',s='البرمجة بتحصل في الدماغ الأول'),
 dict(id='kero',k='video',src='a/v/kero.mp4',th='a/v/kero.jpg',cat='about',date='2026-10-26',t='ابنك مش محتاج موهبة… محتاج بداية',s='من المؤسس'),
 dict(id='p-stage',k='image',src='assets/v3-comp-stage.jpg',cat='event',album='alexandria',date='2026-07-12',t='فريقنا على مسرح Fibonacci',s='الإسكندرية · يوليو 2026'),
 dict(id='p-medals',k='image',src='assets/v3-comp-medals.jpg',cat='event',album='alexandria',date='2026-07-12',t='شهادات وميداليات',s='Fibonacci · يوليو 2026'),
 dict(id='p-sumo',k='image',src='assets/v3-comp-sumo.jpg',cat='event',album='alexandria',date='2026-07-12',t='حلبة الروبوتات',s='Fibonacci · يوليو 2026'),
 dict(id='p-arduino',k='image',src='assets/v3-arduino-girl.jpg',cat='class',prog=['engineer'],date='2026-10-01',t='دايرة Arduino',s='مستوى Engineer'),
 dict(id='p-car',k='image',src='assets/v3-girls-car.jpg',cat='class',prog=['explorers'],date='2026-10-01',t='تركيب وتوصيل',s='مستوى Explorers'),
 dict(id='p-scratch',k='image',src='assets/v3-scratch.jpg',cat='class',prog=['builders'],date='2026-10-01',t='برمجة بالبلوكات',s='مستوى Builders'),
 dict(id='p-laptop',k='image',src='assets/v3-boys-laptop.jpg',cat='class',prog=['innovators-foundation'],date='2026-10-01',t='شغل فريق',s='جوه الحصة'),
 dict(id='n-groups',k='news',src='assets/v3-class.jpg',cat='news',href='register.html',date='2026-12-01',t='مجموعات جديدة للبرمجة والروبوتكس',s='التسجيل مفتوح، في الفرع أو أونلاين'),
 dict(id='n-fibo',k='news',src='assets/v3-comp-stage.jpg',cat='news',href='album-alexandria.html',date='2026-07-13',t='فريق TechNova في مسابقة Fibonacci',s='رجعوا بشهادات وميداليات'),
 dict(id='n-ai',k='news',src='assets/v3-instructor.jpg',cat='news',href='media.html#series',date='2026-10-15',t='سلسلة «AI ببساطة»',s='الذكاء الاصطناعي في حلقات قصيرة'),
]
for _k in range(1,19):
    ITEMS.append(dict(id=f'al{_k:02d}',k='image',src=f'a/al/alex{_k:02d}.jpg',th=f'a/al/alex{_k:02d}-t.jpg',cat='event',album='alexandria',only_album=True,date='2026-07-12',t='Fibonacci Egypt · الإسكندرية',s='يوليو 2026'))
SERIES=[dict(id='ai',name='AI ببساطة',desc='الذكاء الاصطناعي في حلقات قصيرة بلغة بسيطة، لأي حد.'),
        dict(id='izzay',name='إزاي وليه؟',desc='حلقات كرتون قصيرة بتشرح التكنولوجيا اللي حوالينا.',soon=True)]
ALBUMS=[dict(id='alexandria',name='مسابقة Fibonacci Egypt',where='الإسكندرية · يوليو 2026',cover='a/al/alex01-t.jpg',desc='طلابنا شاركوا بروبوتاتهم في مسابقة Fibonacci Egypt، ورجعوا بشهادات وميداليات.')]
STORIES=[('🏆','مشروع الشهر','كل شهر مشروع طالب في الأول، باسمه الأول وسنّه.'),('🔁','قبل وبعد','الطالب في أول حصة، وهو بيعرض مشروعه في آخر المستوى.'),('💬','آراء الأهالي','أولياء أمور بيحكوا ولادهم اتغيّروا إزاي.')]
BY={x['id']:x for x in ITEMS}
LIB=[x for x in ITEMS if not x.get('only_album')]
PLAY='<svg class="mpl" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="rgba(56,213,236,.92)"/><path d="M26 20l18 12-18 12z" fill="#062033"/></svg>'
def _th(x): return x.get('th') or x['src']
def card(x):
    q=x['t']+' '+x['s']
    if x['k']=='news':
        return (f'<a class="mc n" href="{x["href"]}" data-id="{x["id"]}" data-c="news" data-d="{x.get("date","")}" data-q="{q}">'
                f'<span class="ph"><img src="{x["src"]}" alt="" loading="lazy"><span class="tg">خبر</span><span class="nw">جديد</span></span><span class="cp"><b>{x["t"]}</b><small>{x["s"]}</small></span></a>')
    pr=' '.join(x.get('prog',[])); pl=PLAY if x['k'] in ('video','link') else ''
    return (f'<div class="mc" role="button" tabindex="0" data-id="{x["id"]}" data-c="{x["cat"]}" data-k="{x["k"]}" data-p="{pr}" data-d="{x.get("date","")}" data-q="{q}">'
            f'<span class="ph"><img src="{_th(x)}" alt="" loading="lazy"><span class="tg">{CATN[x["cat"]]}</span><span class="nw">جديد</span>{pl}</span>'
            f'<span class="cp"><b>{x["t"]}</b><small>{x["s"]}</small></span></div>')
def featured(x):
    return (f'<div class="mfeat"><div class="fv" role="button" tabindex="0" data-id="{x["id"]}"><img src="{_th(x)}" alt="" loading="lazy">'
            f'<video muted loop playsinline preload="none" data-src="{x["src"]}" poster="{_th(x)}"></video><span class="snd">🔊 دوس للصوت</span>{PLAY}</div>'
            f'<div class="tx"><span class="tag" style="align-self:flex-start;background:rgba(56,213,236,.14);color:#38D5EC">مسابقة · يوليو 2026</span><h3>{x["t"]}</h3>'
            '<p class="muted" style="margin:0;line-height:1.8">أيام تجهيز الروبوتات، ويوم مسابقة Fibonacci Egypt، والميداليات والفرحة في الآخر.</p>'
            f'<div class="row"><a href="#" class="btn b-navy mplay" data-id="{x["id"]}">▶ شغّل الفيديو</a><a href="album-alexandria.html" class="btn b-out">ألبوم المسابقة</a></div></div></div>')
def _head(h1):
    tag='h1' if h1 else 'h2'
    return (f'<p class="kick t-edu">TechNova Media</p><{tag} class="h2" style="margin-bottom:8px">شوف TechNova <span class="hl">بعينك</span></{tag}>'
            '<p class="lead muted">حصص، ومشاريع، ومسابقات، وسلاسل تعليمية. كلها لقطات حقيقية.</p>')
def home_sec():
    pick=['class','sensor','ai1','p-arduino','why','p-stage']
    return ('<section id="media" class="sec"><div class="wrap">'+_head(False)+featured(BY['alex'])
            +'<div class="mgrid short">'+''.join(card(BY[i]) for i in pick)+'</div>'
            +f'<div class="mall"><a href="media.html" class="btn b-navy">افتح مكتبة الميديا ({len(LIB)}) ←</a></div></div></section>')
def series_rows():
    out=''
    for s in SERIES:
        if s.get('soon'):
            out+=f'<div class="mser soon"><div class="hd"><div><b>{s["name"]}</b><span class="muted">{s["desc"]}</span></div><span class="sn">قريبًا</span></div></div>'; continue
        eps=[x for x in ITEMS if x.get('series')==s['id']]
        out+=(f'<div class="mser" data-s="{s["id"]}"><div class="hd"><div><b>{s["name"]}</b><span class="muted">{s["desc"]} · {len(eps)} حلقات</span></div>'
              f'<button type="button" class="btn b-out mserall" data-s="{s["id"]}">▶ اتفرج على السلسلة كلها</button></div><div class="row2">'
              +''.join(f'<button type="button" class="ep" data-id="{x["id"]}" data-s="{s["id"]}"><img src="{_th(x)}" alt="" loading="lazy"><span><b>{x["ep"]}</b>{x["t"].split(" · ")[-1]}</span></button>' for x in eps)
              +'</div></div>')
    return out
def full_sec():
    albums=''.join(f'<a class="malb" href="album-{a["id"]}.html"><img src="{a["cover"]}" alt="" loading="lazy"><span><b>{a["name"]}</b><small>{a["where"]} · {sum(1 for x in ITEMS if x.get("album")==a["id"])} صورة وفيديو</small></span></a>' for a in ALBUMS)
    albums+='<div class="malb soon"><span><b>ألبومات جاية</b><small>كل مسابقة أو فعالية جديدة هيبقى ليها ألبوم هنا.</small></span></div>'
    stories=''.join(f'<div class="mst"><span class="ic">{e}</span><b>{t}</b><span class="muted">{d}</span><span class="sn">قريبًا</span></div>' for e,t,d in STORIES)
    opts=''.join(f'<option value="{k}">{v}</option>' for k,v in PROGN.items())
    chips='<button type="button" data-f="all" class="on">الكل</button>'+''.join(f'<button type="button" data-f="{k}">{v}</button>' for k,v in CATS)
    tool=('<div class="mtool"><input type="search" id="mq" placeholder="دوّر في الميديا…" aria-label="بحث">'
          f'<select id="mp" aria-label="البرنامج"><option value="">كل البرامج</option>{opts}</select>'
          '<select id="mk" aria-label="النوع"><option value="">صور وفيديو</option><option value="video">فيديو بس</option><option value="image">صور بس</option></select>'
          '<select id="ms" aria-label="الترتيب"><option value="new">الأحدث</option><option value="old">الأقدم</option><option value="views">الأكثر مشاهدة</option></select></div>')
    return ('<section id="media" class="sec" style="padding-top:clamp(28px,4vw,48px)"><div class="wrap"><nav class="muted bc"><a href="index.html">الرئيسية</a> / الميديا</nav>'
      +_head(True)+featured(BY['alex'])
      +'<div class="mjump"><a href="#series">السلاسل</a><a href="#albums">الألبومات</a><a href="#stories">قصص طلابنا</a><a href="#library">كل الصور والفيديوهات</a></div></div></section>'
      +'<section id="series" class="sec alt"><div class="wrap"><p class="kick t-edu">السلاسل</p><h2 class="h2" style="margin-bottom:16px">سلاسل TechNova</h2>'+series_rows()+'</div></section>'
      +'<section id="albums" class="sec"><div class="wrap"><p class="kick t-edu">الألبومات</p><h2 class="h2" style="margin-bottom:16px">ألبومات المسابقات والفعاليات</h2><div class="malbs">'+albums+'</div></div></section>'
      +'<section id="stories" class="sec alt"><div class="wrap"><p class="kick t-edu">قصص طلابنا</p><h2 class="h2" style="margin-bottom:16px">من أول حصة لحد المشروع</h2><div class="msts">'+stories+'</div></div></section>'
      +'<section id="library" class="sec"><div class="wrap"><p class="kick t-edu">المكتبة</p><h2 class="h2" style="margin-bottom:12px">كل الصور والفيديوهات</h2>'+tool
      +'<div class="mtabs" role="tablist">'+chips+'</div><p class="mcount muted" id="mcount"></p><div class="mgrid" id="mlib">'+''.join(card(x) for x in LIB)+'</div>'
      +'<p class="mempty" id="mempty" hidden>مفيش نتايج. جرّب كلمة تانية أو شيل الفلتر.</p>'
      +'<div class="mfoot"><span class="soc">تابعنا على Instagram · TikTok · YouTube (اللينكات هتتضاف)</span></div></div></section>'
      +'<section class="sec alt" style="padding-block:40px"><div class="wrap" style="display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap"><div><h2 class="h2" style="margin:0 0 6px">عايز ابنك يكون في الفيديو الجاي؟</h2><p class="muted" style="margin:0">اختار البرنامج المناسب لسنّه وسجّل في دقايق.</p></div><a href="register.html" class="btn" style="background:#38D5EC;color:#062033">سجّل الآن</a></div></section>')
def album_sec(aid):
    a=[x for x in ALBUMS if x['id']==aid][0]; its=[x for x in ITEMS if x.get('album')==aid]
    vids=[x for x in its if x['k'] in ('video','link')]; pics=[x for x in its if x['k']=='image']
    return ('<section id="media" class="sec" style="padding-top:clamp(28px,4vw,48px)"><div class="wrap"><nav class="muted bc"><a href="index.html">الرئيسية</a> / <a href="media.html">الميديا</a> / '+a['name']+'</nav>'
      f'<p class="kick t-edu">ألبوم · {a["where"]}</p><h1 class="h2" style="margin-bottom:8px">{a["name"]}</h1><p class="lead muted">{a["desc"]}</p>'
      f'<p class="muted" style="margin-top:6px">{len(vids)} فيديو · {len(pics)} صورة</p>'
      '<h2 style="margin:22px 0 12px;font-size:22px">الفيديوهات</h2><div class="mgrid short">'+''.join(card(x) for x in vids)+'</div>'
      '<h2 style="margin:26px 0 12px;font-size:22px">الصور</h2><div class="mgrid pics">'+''.join(card(x) for x in pics)+'</div>'
      '<div class="mall"><a href="media.html" class="btn b-out">← رجوع لمكتبة الميديا</a></div></div></section>'
      '<section class="sec alt" style="padding-block:40px"><div class="wrap" style="display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap"><div><h2 class="h2" style="margin:0 0 6px">عايز ابنك في المسابقة الجاية؟</h2><p class="muted" style="margin:0">فرق المسابقات بتتكوّن من طلاب برامجنا.</p></div><a href="register.html" class="btn" style="background:#38D5EC;color:#062033">سجّل الآن</a></div></section>')
MD_CSS=r'''
.bc{font-size:14px;margin-bottom:10px}.bc a{color:inherit}
.mfeat{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:22px;align-items:center;margin:22px 0 18px}
.mfeat .fv{position:relative;border-radius:22px;overflow:hidden;aspect-ratio:16/10;background:#061A2E;cursor:pointer}
.mfeat .fv img,.mfeat .fv video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:none;background:transparent}
.mfeat .fv video{opacity:0}.mfeat .fv.playing video{opacity:1}.mfeat .fv.playing>img{visibility:hidden}.mfeat .fv.playing .mpl{opacity:0;transition:opacity .3s}
.mfeat .fv::after{content:'';position:absolute;inset:0;background:rgba(2,10,20,.12);pointer-events:none;z-index:1}
.mfeat .fv .mpl{position:absolute;inset:0;margin:auto;width:76px;height:76px;z-index:2;padding:0;background:none;transform:none}
.mfeat .fv .snd{position:absolute;bottom:12px;inset-inline-start:12px;z-index:2;padding:6px 12px;border-radius:999px;background:rgba(6,26,46,.8);color:#fff;font-weight:700;font-size:13px}
.mfeat .tx{display:flex;flex-direction:column;gap:10px}.mfeat .tx h3{margin:0;font-size:clamp(22px,2.4vw,30px)}
.mjump{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.mjump a{padding:8px 16px;border-radius:999px;border:1px solid rgba(56,213,236,.3);color:inherit;text-decoration:none;font-weight:700}.mjump a:hover{border-color:#38D5EC}
#series,#albums,#stories,#library{scroll-margin-top:80px}
.mgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.mgrid.short{grid-template-columns:repeat(3,1fr)}.mgrid.pics{grid-template-columns:repeat(4,1fr)}
.mc{position:relative;border-radius:16px;overflow:hidden;background:var(--card);cursor:pointer;border:1px solid rgba(255,255,255,.06);text-decoration:none;color:inherit;display:flex;flex-direction:column;transition:transform .2s,border-color .2s}
.mc:hover{transform:translateY(-3px);border-color:rgba(56,213,236,.5)}.mc[hidden]{display:none}
.mc .ph{position:relative;display:block;aspect-ratio:4/5;background:#0A2A44;overflow:hidden}.mgrid.pics .mc .ph{aspect-ratio:4/3}.mc.n .ph{aspect-ratio:4/5}
.mc .ph img,.mc .ph video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.mc .cp{display:flex;flex-direction:column;gap:2px;padding:10px 12px 12px}.mc .cp b{font-size:14.5px;line-height:1.45}.mc .cp small{opacity:.7;font-size:12.5px}
.mc .tg{position:absolute;top:8px;inset-inline-start:8px;z-index:2;font-size:12px;font-weight:800;padding:3px 9px;border-radius:999px;background:rgba(6,26,46,.85);color:#38D5EC}
.mc .nw{display:none;position:absolute;top:8px;inset-inline-end:8px;z-index:2;font-size:12px;font-weight:800;padding:3px 9px;border-radius:999px;background:#FFB020;color:#3A2600}.mc.isnew .nw{display:block}
.mc .mpl{position:absolute;inset:0;margin:auto;z-index:2;width:46px;height:46px;padding:0;background:none;transform:none}
.mgrid.pics .mc .cp,.mgrid.pics .mc .tg{display:none}
.mall{display:flex;justify-content:center;margin-top:18px}.mall .btn{min-width:260px}
.mser{margin-bottom:14px;padding:16px;border-radius:20px;background:rgba(139,151,255,.07);border:1px solid rgba(139,151,255,.22)}
.mser.soon{border-style:dashed}
.mser .hd{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:0}.mser .hd b{font-size:19px;display:block}.mser .hd .muted{font-size:14px}
.mser .row2{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin-top:12px}
.mser .ep{display:flex;gap:10px;align-items:center;padding:8px;border-radius:14px;background:var(--card);border:1px solid rgba(255,255,255,.06);cursor:pointer;color:inherit;text-align:start;font:inherit}
.mser .ep:hover{border-color:#8B97FF}.mser .ep img{width:54px;height:68px;object-fit:cover;border-radius:10px;flex:none}.mser .ep b{display:block;font-size:13px;color:#C9CEFF}.mser .ep span{font-size:13px;line-height:1.4}
.sn{font-size:13px;font-weight:800;padding:4px 12px;border-radius:999px;background:rgba(255,176,32,.15);color:#FFB020;border:1px solid rgba(255,176,32,.35)}
.malbs{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.malb{display:flex;flex-direction:column;border-radius:18px;overflow:hidden;background:var(--card);border:1px solid rgba(255,255,255,.06);color:inherit;text-decoration:none}
.malb img{width:100%;aspect-ratio:16/10;object-fit:cover}.malb span{display:flex;flex-direction:column;gap:4px;padding:12px 14px}.malb b{font-size:17px}.malb small{opacity:.75}
.malb.soon{justify-content:center;border-style:dashed;border-color:rgba(255,255,255,.2);min-height:160px}
.msts{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.mst{display:flex;flex-direction:column;gap:8px;padding:20px;border-radius:18px;background:var(--card);border:1px dashed rgba(255,255,255,.18)}.mst .ic{font-size:28px}.mst b{font-size:18px}.mst .sn{align-self:flex-start}
.mtool{display:grid;grid-template-columns:2fr 1fr 1fr 1fr;gap:10px;margin-bottom:12px}
.mtool input,.mtool select{min-height:46px;border-radius:12px;border:1px solid rgba(56,213,236,.3);background:#061A2E;color:#fff;padding:0 12px;font:inherit;width:100%;box-sizing:border-box;min-width:0}
.mtabs{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 10px}.mtabs button{min-height:40px;padding:6px 14px;border-radius:999px;border:1px solid rgba(56,213,236,.3);background:transparent;color:inherit;font:inherit;font-weight:700;cursor:pointer}
.mtabs button.on{background:#38D5EC;color:#062033;border-color:#38D5EC}.mcount{font-size:14px;margin:0 0 10px}.mempty{text-align:center;padding:30px;opacity:.8}
.mfoot{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:22px}.mfoot .soc{opacity:.75;font-size:14px}
.mlb{position:fixed;inset:0;z-index:9999;background:rgba(2,10,20,.94);display:none;align-items:center;justify-content:center;padding:16px}.mlb.on{display:flex}
.mlb .stg{display:flex;align-items:center;justify-content:center}
.mlb video,.mlb img{max-width:min(92vw,520px);max-height:84vh;border-radius:16px;background:#000}.mlb img{max-width:92vw}
.mlb iframe{width:min(92vw,880px);aspect-ratio:16/9;border:0;border-radius:16px;background:#000}
.mlb .x{position:absolute;top:14px;inset-inline-end:14px;width:46px;height:46px;border-radius:50%;border:0;background:#fff;color:#062033;font-size:22px;font-weight:800;cursor:pointer;z-index:4}
.mlb .ct{position:absolute;bottom:14px;inset-inline:16px;text-align:center;color:#fff;font-weight:700}
.mlb .nv{position:absolute;inset-inline-end:16px;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;gap:10px}
.mlb .nv button{width:46px;height:46px;border-radius:50%;border:0;background:rgba(255,255,255,.14);color:#fff;font-size:20px;font-weight:800;cursor:pointer}
.mlb .sh{position:absolute;top:14px;inset-inline-start:14px;height:46px;padding:0 16px;border-radius:999px;border:0;background:#25D366;color:#fff;font-weight:800;cursor:pointer;z-index:4}
.mlb .cnt{position:absolute;top:26px;left:50%;transform:translateX(-50%);color:#fff;opacity:.75;font-size:13px;font-weight:700}
.mlb .end{position:absolute;inset:0;margin:auto;width:min(86vw,360px);height:fit-content;display:none;flex-direction:column;gap:10px;align-items:center;text-align:center;padding:22px;border-radius:20px;background:rgba(6,26,46,.96);border:1px solid rgba(56,213,236,.4);color:#fff;z-index:3}
.mlb .end.on{display:flex}.mlb .end b{font-size:20px}.mlb .end .btn{min-width:200px}.mlb .end small{opacity:.75}
.mlb .hint{position:absolute;bottom:44px;left:50%;transform:translateX(-50%);color:#fff;opacity:.6;font-size:12.5px}
@media (hover:hover){.mlb .hint{display:none}}
@container (max-width:1000px){.mgrid,.mgrid.pics{grid-template-columns:repeat(3,1fr)}.mtool{grid-template-columns:1fr 1fr 1fr}.mtool input{grid-column:1/-1}}
@container (max-width:860px){.mfeat,.malbs,.msts{grid-template-columns:1fr}.mgrid,.mgrid.short,.mgrid.pics{grid-template-columns:1fr 1fr}.mtool{grid-template-columns:1fr 1fr}.mtool input{grid-column:1/-1}.mtool select:last-child{grid-column:1/-1}.mtabs{flex-wrap:nowrap;overflow-x:auto;padding-bottom:6px}.mtabs button{flex:none}.mser .row2{display:flex;overflow-x:auto}.mser .ep{flex:0 0 200px}}
@media (max-width:700px){.mlb .nv{display:none}.mlb video{max-width:100vw;max-height:80vh;border-radius:0}}
'''
MD_LB=('<div class="mlb" id="mlb" role="dialog" aria-modal="true" aria-label="عرض الميديا"><button class="x" type="button" aria-label="اقفل">×</button>'
     '<button class="sh" type="button" id="mlbsh">شارك على واتساب</button><span class="cnt" id="mlbc" dir="ltr"></span>'
     '<div class="stg" id="mlbb"></div><div class="nv"><button type="button" id="mlbp" aria-label="اللي قبله">▲</button><button type="button" id="mlbn" aria-label="اللي بعده">▼</button></div>'
     '<div class="end" id="mlbe"></div><span class="hint">اسحب لفوق للي بعده</span><div class="ct" id="mlbt"></div></div>')
_DATA={x['id']:dict(k=x['k'],src=x.get('src'),u=x.get('u'),t=x['t'],s=x.get('series')) for x in ITEMS if x['k']!='news'}
_SER={s['id']:[x['id'] for x in ITEMS if x.get('series')==s['id']] for s in SERIES if not s.get('soon')}
MD_JS=(r'''
(function(){var D=__D__,S=__S__,list=[],idx=0,timer=null,TODAY=new Date();
function $(i){return document.getElementById(i)}
function views(){try{return JSON.parse(localStorage.getItem('tn_mv')||'{}')}catch(e){return {}}}
function addView(id){try{var v=views();v[id]=(v[id]||0)+1;localStorage.setItem('tn_mv',JSON.stringify(v))}catch(e){}}
function yt(u){var m=u.match(/(?:youtu\.be\/|v=|shorts\/|embed\/)([\w-]{11})/);return m?'https://www.youtube-nocookie.com/embed/'+m[1]+'?autoplay=1':null}
function visibleIds(){var a=[],seen={};document.querySelectorAll('.mgrid .mc[data-k]').forEach(function(m){var id=m.dataset.id;if(!m.hidden&&D[id]&&!seen[id]){seen[id]=1;a.push(id)}});return a}
function show(i){clearInterval(timer);if(!list.length)return;idx=(i+list.length)%list.length;var id=list[idx],x=D[id],b=$('mlbb'),e;b.innerHTML='';$('mlbe').classList.remove('on');
if(x.k==='video'){e=document.createElement('video');e.src=x.src;e.controls=true;e.autoplay=true;e.playsInline=true;e.addEventListener('ended',function(){endCard(id)});addView(id)}
else if(x.k==='link'){var y=yt(x.u);if(y){e=document.createElement('iframe');e.src=y;e.allow='autoplay; encrypted-media; fullscreen';e.allowFullscreen=true;addView(id)}else{e=document.createElement('a');e.href=x.u;e.target='_blank';e.rel='noopener';e.className='btn b-sky';e.textContent='افتح الفيديو ←'}}
else{e=document.createElement('img');e.src=x.src;e.alt=x.t}
b.appendChild(e);$('mlbt').textContent=x.t;$('mlbc').textContent=list.length>1?(idx+1)+' / '+list.length:'';try{history.replaceState(null,'','#v='+id)}catch(er){}}
function endCard(id){var x=D[id],e=$('mlbe'),sl=x.s&&S[x.s],si=sl?sl.indexOf(id):-1,h;
if(sl&&si>=0&&si<sl.length-1)h='<b>شوف الحلقة الجاية</b><button type="button" class="btn b-sky mgo" data-id="'+sl[si+1]+'">▶ '+D[sl[si+1]].t.split(' · ').pop()+'</button>';
else h='<b>عايز ابنك يعمل كده؟</b><a href="register.html" class="btn b-sky">سجّل الآن</a>';
if(list.length>1)h+='<small id="mlbcd">اللي بعده خلال 5 ثواني</small><button type="button" class="btn b-out mnext">اللي بعده ▼</button>';
h+='<button type="button" class="btn b-ghost mstay" style="color:#fff">خليني هنا</button>';e.innerHTML=h;e.classList.add('on');if(list.length<2)return;
var n=5;timer=setInterval(function(){n--;var c=$('mlbcd');if(c)c.textContent='اللي بعده خلال '+n+' ثواني';if(n<=0){clearInterval(timer);show(idx+1)}},1000)}
function open(l,start){list=l;$('mlb').classList.add('on');document.body.style.overflow='hidden';show(Math.max(0,l.indexOf(start)))}
function close(){clearInterval(timer);var L=$('mlb');if(!L||!L.classList.contains('on'))return;L.classList.remove('on');$('mlbb').innerHTML='';$('mlbe').classList.remove('on');document.body.style.overflow='';try{if(location.hash.indexOf('#v=')===0)history.replaceState(null,'',location.pathname+location.search)}catch(e){}}
function apply(){var g=$('mlib');if(!g)return;var tb=document.querySelector('.mtabs button.on'),f=tb?tb.dataset.f:'all',q=($('mq').value||'').trim().toLowerCase(),p=$('mp').value,k=$('mk').value,s=$('ms').value,n=0,v=views();
var cs=[].slice.call(g.children);cs.sort(function(a,b){if(s==='views'){var d=(v[b.dataset.id]||0)-(v[a.dataset.id]||0);if(d)return d}var c=(b.dataset.d||'').localeCompare(a.dataset.d||'');return s==='old'?-c:c});
cs.forEach(function(m){g.appendChild(m);var ok=(f==='all'||m.dataset.c===f)&&(!q||m.dataset.q.toLowerCase().indexOf(q)>=0)&&(!p||(' '+(m.dataset.p||'')+' ').indexOf(' '+p+' ')>=0)&&(!k||(k==='video'?(m.dataset.k==='video'||m.dataset.k==='link'):m.dataset.k===k));m.hidden=!ok;if(ok)n++});
$('mcount').textContent=n+' نتيجة';$('mempty').hidden=n>0}
function marks(){document.querySelectorAll('.mc[data-d]').forEach(function(m){var d=m.dataset.d;if(!d)return;var age=(TODAY-new Date(d+'T00:00:00'))/864e5;if(age>=0&&age<=14)m.classList.add('isnew')})}
document.addEventListener('input',function(ev){if(ev.target.id==='mq')apply()});
document.addEventListener('change',function(ev){if(['mp','mk','ms'].indexOf(ev.target.id)>=0)apply()});
document.addEventListener('click',function(ev){var t=ev.target;if(!t.closest)return;
var tb=t.closest('.mtabs button');if(tb){document.querySelectorAll('.mtabs button').forEach(function(b){b.classList.toggle('on',b===tb)});apply();return}
var sa=t.closest('.mserall');if(sa){open(S[sa.dataset.s].slice(),S[sa.dataset.s][0]);return}
var ep=t.closest('.mser .ep');if(ep){open(S[ep.dataset.s].slice(),ep.dataset.id);return}
var pl=t.closest('.mplay')||t.closest('.mfeat .fv');if(pl){ev.preventDefault();var l=visibleIds();if(l.indexOf(pl.dataset.id)<0)l.unshift(pl.dataset.id);open(l,pl.dataset.id);return}
var mc=t.closest('.mgrid .mc[data-k]');if(mc){open(visibleIds(),mc.dataset.id);return}
if(t.closest('#mlb')){var go=t.closest('.mgo');if(go){var j=list.indexOf(go.dataset.id);if(j<0){list.push(go.dataset.id);j=list.length-1}show(j);return}
if(t.id==='mlbn'||t.closest('.mnext')){show(idx+1);return}if(t.id==='mlbp'){show(idx-1);return}
if(t.closest('.mstay')){clearInterval(timer);$('mlbe').classList.remove('on');return}
if(t.id==='mlbsh'){var id=list[idx],u=location.href.split('#')[0]+'#v='+id;window.open('https://wa.me/?text='+encodeURIComponent(D[id].t+' | TechNova\n'+u),'_blank','noopener');return}
if(t.classList.contains('x')||t.id==='mlb')close()}});
document.addEventListener('keydown',function(ev){var L=$('mlb'),on=L&&L.classList.contains('on');if(ev.key==='Escape')close();
if(on&&list.length>1&&(ev.key==='ArrowDown'||ev.key==='ArrowLeft')){ev.preventDefault();show(idx+1)}
if(on&&list.length>1&&(ev.key==='ArrowUp'||ev.key==='ArrowRight')){ev.preventDefault();show(idx-1)}
if(!on&&(ev.key==='Enter'||ev.key===' ')&&ev.target.classList&&(ev.target.classList.contains('mc')||ev.target.classList.contains('fv'))&&!ev.target.href){ev.preventDefault();ev.target.click()}});
var ty=null;document.addEventListener('touchstart',function(ev){if(ev.target.closest&&ev.target.closest('#mlb')&&list.length>1)ty=ev.touches[0].clientY},{passive:true});
document.addEventListener('touchend',function(ev){if(ty===null)return;var d=ev.changedTouches[0].clientY-ty;ty=null;if(Math.abs(d)>60)show(idx+(d<0?1:-1))},{passive:true});
if(window.matchMedia&&matchMedia('(hover:hover)').matches){document.addEventListener('mouseover',function(ev){var m=ev.target.closest&&ev.target.closest('.mgrid .mc[data-k=video]');if(!m||m.querySelector('video'))return;var v=document.createElement('video');v.src=D[m.dataset.id].src;v.muted=true;v.loop=true;v.autoplay=true;v.playsInline=true;var ph=m.querySelector('.ph');ph.insertBefore(v,ph.children[1]);m.addEventListener('mouseleave',function o(){v.remove();m.removeEventListener('mouseleave',o)})})}
function feat(){var fv=document.querySelector('.mfeat .fv video');if(!fv||!('IntersectionObserver' in window))return;
fv.addEventListener('playing',function(){fv.parentNode.classList.add('playing')});new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){if(!fv.getAttribute('src'))fv.src=fv.dataset.src;var p=fv.play();if(p&&p.catch)p.catch(function(){})}else fv.pause()})},{threshold:.35}).observe(fv)}
var tries=0;(function w(){if($('media')){feat();marks();apply();var m=location.hash.match(/^#v=([\w-]+)/);if(m&&D[m[1]]){var l=visibleIds();if(l.indexOf(m[1])<0)l.unshift(m[1]);open(l,m[1])}}else if(tries++<40)setTimeout(w,250)})();
})();
''').replace('__D__',_j.dumps(_DATA,ensure_ascii=False)).replace('__S__',_j.dumps(_SER))
