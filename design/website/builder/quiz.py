QZ_CSS=r'''
.qz{position:fixed;inset:0;z-index:125;background:rgba(3,12,22,.72);backdrop-filter:blur(6px);display:none;align-items:center;justify-content:center;padding:16px;font-family:'IBM Plex Sans Arabic',sans-serif;direction:rtl}
.qz.on{display:flex;animation:mmi .2s ease-out}
.qzc{position:relative;width:min(560px,100%);max-height:calc(100dvh - 32px);overflow:auto;background:#0B2238;color:#EAF6FB;border:1px solid rgba(255,255,255,.12);border-radius:24px;padding:22px 22px 20px;box-shadow:0 30px 80px rgba(0,0,0,.5)}
.qzt{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.qzt b{font-size:15px;color:#9DB6C6;font-weight:600}
.qzt .qzx{margin-inline-start:auto;width:40px;height:40px;border-radius:12px;border:1px solid rgba(255,255,255,.18);background:transparent;color:#fff;font-size:22px;cursor:pointer}
.qzbar{height:6px;border-radius:9px;background:rgba(255,255,255,.1);overflow:hidden;margin-bottom:18px}.qzbar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#38D5EC,#7BE7F5);border-radius:9px;transition:width .35s}
.qzq{display:flex;gap:12px;align-items:flex-end;margin-bottom:14px}.qzq img{width:64px;height:64px;object-fit:contain;flex:none}
.qzq h3{margin:0;font-size:clamp(20px,5vw,25px);line-height:1.4}
.qzo{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.qzo button{min-height:58px;border-radius:16px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.04);color:#EAF6FB;font:inherit;font-weight:600;font-size:16px;cursor:pointer;padding:10px 12px;text-align:center;transition:background .15s,border-color .15s,transform .1s;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}
.qzo button small{font-weight:400;font-size:13px;color:#9DB6C6}
.qzo button:hover{border-color:#38D5EC;background:rgba(56,213,236,.08)}.qzo button:active{transform:scale(.98)}
.qzo button.sel{border-color:#38D5EC;background:rgba(56,213,236,.16)}
.qzf{display:flex;justify-content:space-between;align-items:center;margin-top:16px;min-height:40px}
.qzf .qzback{background:none;border:0;color:#9DB6C6;font:inherit;font-size:15px;cursor:pointer;padding:8px 4px}
.qzr{text-align:center}.qzr img{width:96px;height:96px;object-fit:contain;margin:0 auto 4px;display:block}
.qzr .k{display:inline-block;font-size:13px;padding:5px 12px;border-radius:999px;background:rgba(56,213,236,.14);color:#38D5EC;font-weight:700}
.qzr h3{font-size:30px;margin:10px 0 4px;font-family:'Space Grotesk','IBM Plex Sans Arabic',sans-serif}
.qzr .ag{color:#9DB6C6;margin:0 0 14px}
.qzr ul{list-style:none;padding:0;margin:0 0 16px;display:grid;gap:8px;text-align:start}
.qzr li{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:11px 14px;line-height:1.6;font-size:15px}
.qzr li b{color:#38D5EC;margin-inline-end:6px}
.qzr .acts{display:grid;gap:10px}
.qzr .acts a,.qzr .acts button{display:flex;align-items:center;justify-content:center;min-height:52px;border-radius:14px;font:inherit;font-weight:700;font-size:17px;text-decoration:none;cursor:pointer}
.qzr .acts .p{background:#38D5EC;color:#062033;border:0}.qzr .acts .s{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.25)}
.qzr .note{font-size:13px;color:#9DB6C6;margin:12px 0 0}
@media (max-width:520px){.qz{align-items:flex-end;padding:0}.qzc{border-radius:24px 24px 0 0;max-height:92dvh;padding-bottom:calc(20px + env(safe-area-inset-bottom))}.qzo{grid-template-columns:1fr}.qzo button{min-height:54px;flex-direction:row;justify-content:space-between;text-align:start;padding-inline:16px}}
'''
QZ_HTML='<div class="qz" id="qz" role="dialog" aria-modal="true" aria-label="اختبار المسار"><div class="qzc" id="qzc"></div></div>\n'
QZ_JS=r'''
(function(){
var P=[{s:'explorers',n:'Explorers',a:'4–6 سنين',t:'تفكير منطقي وروبوتات بسيطة باللعب والقصة',p:'روبوت صغير بيمشي على مسار'},
{s:'builders',n:'Builders',a:'7–9 سنين',t:'برمجة بالبلوكات وبناء روبوتات بتتحرك',p:'لعبة بيبرمجها بنفسه وروبوت بيتحرك'},
{s:'engineer',n:'Engineer',a:'10–12 سنة',t:'إلكترونيات وحساسات وأول كود حقيقي',p:'جهاز Arduino بحساسات'},
{s:'innovators-foundation',n:'Innovators Foundation',a:'13–15 سنة',t:'Python ومشاريع بتحل مشكلة حقيقية',p:'برنامج Python بيحل مشكلة'},
{s:'nova-innovators',n:'Nova Innovators',a:'16–18 سنة',t:'ذكاء اصطناعي وتطبيقات ومنتج كامل',p:'تطبيق أو مشروع AI كامل'},
{s:'nova-launch',n:'Nova Launch',a:'جامعة',t:'مسار مهني ومشروع تخرج حقيقي',p:'مشروع يدخل بيه سوق الشغل'}];
var Q=[{k:'age',q:'ابنك عنده كام سنة؟',img:'thinking',o:[['4–6','سنين'],['7–9','سنين'],['10–12','سنة'],['13–15','سنة'],['16–18','سنة'],['جامعة','']]},
{k:'like',q:'بيحب إيه أكتر؟',img:'pointing',o:[['🤖 الروبوتات','يركّب ويشغّل'],['🎮 الألعاب والتطبيقات','يحب يعمل حاجة يلعبها'],['🧠 الذكاء الاصطناعي','فضولي ويسأل كتير'],['🤷 لسه مش عارف','نكتشف سوا']]},
{k:'exp',q:'جرّب برمجة أو روبوتات قبل كده؟',img:'explaining',o:[['لأ، أول مرة',''],['شوية','كورس أو فيديوهات'],['أيوه، كتير','عمل مشاريع']]},
{k:'where',q:'تحب الحصص تبقى فين؟',img:'screwdriver',o:[['🏫 في الفرع','الغردقة'],['📍 مكان قريب مننا','عند شريك'],['💻 أونلاين','من البيت'],['أي حاجة تناسب','']]}];
var LIKE=['هيركّز على الروبوتات والتركيب في كل مشروع','هيبني ألعاب وتطبيقات صغيرة في مشاريعه','هيشوف أدوات الذكاء الاصطناعي ويستخدمها في مشروعه','المدرّب هيلاحظ هو بيحب إيه ويوجّهه'];
var EXP=['يبدأ من المستوى الأول، من غير أي خبرة','يبدأ من الأول أو التاني: نحدد بجلسة قصيرة','نعمل اختبار تحديد مستوى عشان نبدأ من المكان الصح'];
var WH=['في الفرع الرئيسي','في أقرب مكان شريك ليك','أونلاين من البيت','نرشّحلك أقرب مجموعة وأنسب ميعاد'];
var qz=document.getElementById('qz'),c=document.getElementById('qzc'),st=0,A={},last=null;
function head(){return '<div class="qzt"><b>'+(st<Q.length?'سؤال '+(st+1)+' من '+Q.length:'النتيجة')+'</b><button class="qzx" type="button" aria-label="اقفل">×</button></div><div class="qzbar"><i style="width:'+(100*Math.min(st,Q.length)/Q.length)+'%"></i></div>';}
function draw(){
 if(st<Q.length){var q=Q[st];c.innerHTML=head()+'<div class="qzq"><img src="assets/nova-'+q.img+'.webp" alt=""><h3>'+q.q+'</h3></div><div class="qzo">'+q.o.map(function(o,i){return '<button type="button" data-i="'+i+'" class="'+(A[q.k]===i?'sel':'')+'"><span>'+o[0]+'</span>'+(o[1]?'<small>'+o[1]+'</small>':'')+'</button>';}).join('')+'</div><div class="qzf">'+(st?'<button class="qzback" type="button">→ رجوع</button>':'<span></span>')+'<span></span></div>';var b=c.querySelector('.qzo button');if(b)b.focus({preventScroll:true});return;}
 var p=P[A.age];
 c.innerHTML=head()+'<div class="qzr"><img src="assets/nova-celebrating.webp" alt=""><span class="k">البرنامج المناسب لابنك</span><h3>'+p.n+'</h3><p class="ag">'+p.a+' · '+p.t+'</p><ul><li><b>المشروع:</b>في آخر المستوى هيعمل '+p.p+'.</li><li><b>التركيز:</b>'+LIKE[A.like]+'.</li><li><b>هيبدأ منين:</b>'+EXP[A.exp]+'.</li><li><b>فين:</b>'+WH[A.where]+'.</li></ul><div class="acts"><a href="#" class="p reqb" data-g="'+p.n+' · '+p.a+'">اطلب مكان في '+p.n+'</a><a href="program-'+p.s+'.html" class="s">شوف تفاصيل '+p.n+'</a><button type="button" class="s qzshare">ابعت النتيجة على واتساب</button><button type="button" class="s qzagain" style="border:0;min-height:40px;font-weight:500;font-size:15px;color:#9DB6C6">أعيد من الأول</button></div><p class="note">ده ترشيح مبدئي. المدرّب بيأكّد المستوى في أول حصة.</p></div>';
}
function open(){last=document.activeElement;st=0;A={};draw();qz.classList.add('on');document.documentElement.style.overflow='hidden';}
function close(){qz.classList.remove('on');document.documentElement.style.overflow='';if(last&&last.focus)last.focus({preventScroll:true});}
window.tnQuiz=open;
document.addEventListener('click',function(e){var t=e.target;
 if(t.closest('.qzb')){e.preventDefault();e.stopPropagation();open();return;}
 if(!qz.classList.contains('on'))return;
 if(t===qz||t.closest('.qzx')){close();return;}
 var o=t.closest('.qzo button');if(o){A[Q[st].k]=+o.getAttribute('data-i');o.classList.add('sel');setTimeout(function(){st++;draw();},180);return;}
 if(t.closest('.qzback')){st=Math.max(0,st-1);draw();return;}
 if(t.closest('.qzagain')){st=0;A={};draw();return;}
 if(t.closest('.qzshare')){var ts=document.getElementById('tst');if(ts){ts.textContent='رقم واتساب هيتضاف';ts.classList.add('on');setTimeout(function(){ts.classList.remove('on');},2200);}return;}
 if(t.closest('.reqb')){close();}
},true);
document.addEventListener('keydown',function(e){if(!qz.classList.contains('on'))return;if(e.key==='Escape')close();if(e.key==='Backspace'&&st>0&&st<=Q.length&&document.activeElement.tagName!=='INPUT'){st--;draw();}});
})();
'''
def quiz(html,page):
    import re
    t0=html.find('<template id="tpl">'); t1=html.find('</template>',t0)
    head,tpl,tail=html[:t0],html[t0:t1],html[t1:]
    head=head.replace('</style>\n</head>',QZ_CSS+'</style>\n</head>',1); assert '.qzc' in head
    head=head+QZ_HTML
    n0=tpl.count('qzb')
    tpl=tpl.replace('<a href="#" class="btn b-out">اعمل اختبار المسار</a>','<a href="#" class="btn b-out qzb">اعمل اختبار المسار (دقيقة)</a>')
    tpl=re.sub(r'<a href="([^"]*)"([^>]*?)class="([^"]*)"([^>]*)>(\s*اكتشف مسار ابنك)',lambda m:'<a href="%s"%sclass="%s qzb"%s>%s'%(m.group(1),m.group(2),m.group(3),m.group(4),m.group(5)),tpl)
    assert page not in ('index','education') or tpl.count('qzb')>n0,page
    head=head.replace('<nav><a href="index.html">الرئيسية</a>','<nav><a href="#" class="qzb">اكتشف مسار ابنك <small>دقيقة واحدة</small></a><a href="index.html">الرئيسية</a>',1)
    # Nova helper panel: add quiz question if a panel list exists
    i=tail.rfind('</script>'); tail=tail[:i]+QZ_JS+tail[i:]
    return head+tpl+tail
