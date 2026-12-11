# Owner 11/12: the ages and Builders' content on the site follow the curriculum (D:/TechNova-Curriculum/03-standards/program-architecture.md §1):
#   Explorers 5–7 (age 4 on request) · Builders 8–10 (Arduino with blocks — not Scratch games) · Engineer 11–14 ·
#   Innovators Foundation 15+ beginners · Nova Innovators 15 until university · Nova Launch university and graduates.
# Runs after make_en on the folder given (default «site»); safe to run twice. Age PICKERS keep an option for a 4-year-old (4–7).
import glob,re,sys
SITE=sys.argv[1] if len(sys.argv)>1 else 'site'
MARK='<!--AG11-->'
FIRST=[  # exact pieces first: pickers and the path quiz (six answers = six programmes, in order)
 ('<option>4–6 سنين</option><option>7–9 سنين</option><option>10–12 سنة</option><option>13–15 سنة</option><option>16–18 سنة</option>',
  '<option>4–7 سنين</option><option>8–10 سنين</option><option>11–14 سنة</option><option>15–18 سنة</option>'),
 ("['4–6','سنين'],['7–9','سنين'],['10–12','سنة'],['13–15','سنة'],['16–18','سنة']",
  "['4–7','سنين'],['8–10','سنين'],['11–14','سنة'],['15–18','سنة · أول مرة'],['15–18','سنة · عنده خبرة']"),
 ('<option>4–6 years</option><option>7–9 years</option><option>10–12 years</option><option>13–15 years</option><option>16–18 years</option>',
  '<option>4–7 years</option><option>8–10 years</option><option>11–14 years</option><option>15–18 years</option>'),
 ("['4–6','years'],['7–9','years'],['10–12','years'],['13–15','years'],['16–18','years']",
  "['4–7','years'],['8–10','years'],['11–14','years'],['15–18','years · first time'],['15–18','years · has experience']"),
 ("['4–6',' years'],['7–9',' years'],['10–12',' years'],['13–15',' years'],['16–18',' years']",
  "['4–7',' years'],['8–10',' years'],['11–14',' years'],['15–18',' years · first time'],['15–18',' years · has experience']"),
 ('<option>Explorers (4–6)</option>','<option>Explorers (5–7)</option>'),
 # Builders = Arduino with blocks
 ('<em>Scratch</em><em>روبوتات</em>','<em>Arduino</em><em>روبوتات</em>'),
 ('<b>برمجة بالبلوكات</b><span>Scratch وألعاب بيعملها بنفسه</span>','<b>برمجة بالبلوكات</b><span>Arduino: لمبات وحساسات وموتورات بأوامره</span>'),
 ('<b>برمجة بالبلوكات</b><small>Scratch وألعاب بيعملها بنفسه</small>','<b>برمجة بالبلوكات</b><small>Arduino: لمبات وحساسات وموتورات بأوامره</small>'),
 ("p:'لعبة بيبرمجها بنفسه وروبوت بيتحرك'","p:'روبوت بيبنيه ويبرمجه بنفسه'"),
 ('لعبة بيبرمجها بنفسه وروبوت بيتحرك بأوامره','روبوت بيبنيه بإيده ويبرمجه بنفسه'),
 ('لو ابنك بيحب الألعاب ونفسه يعمل لعبته.','لو ابنك بيحب يفكّ ويركّب ونفسه يعمل روبوته.'),
 ('<em>Scratch</em><em>Robotics</em>','<em>Arduino</em><em>Robotics</em>'),
 ('<b>Block coding</b><span>Scratch and games they make','<b>Block coding</b><span>Arduino: lights, sensors and motors they control'),
 ("p:'A game they code and a robot that moves'","p:'A robot they build and code themselves'"),
]
LABELS=[('4–6 سنين','5–7 سنين'),('7–9 سنين','8–10 سنين'),('10–12 سنة','11–14 سنة'),('13–15 سنة','15+ سنة · مبتدئ'),('16–18 سنة','15–18 سنة'),
        ('4–6 years','5–7 years'),('7–9 years','8–10 years'),('10–12 years','11–14 years'),('13–15 years','15+ · beginners'),('16–18 years','15–18 years')]
n=0;left=[]
for p in sorted(glob.glob(SITE+'/*.html')):
    name=p.replace('\\','/').split('/')[-1]
    if name=='home-v2.html': continue
    h=open(p,encoding='utf-8').read()
    if MARK in h: continue
    for a,b in FIRST: h=h.replace(a,b)
    # labels: protect the pickers just written (4–7 … are new strings, so the old labels below never match them)
    for a,b in LABELS: h=h.replace(a,b)
    if name=='program-builders.html': h=h.replace('<img src="assets/v3-scratch.jpg" alt="" loading="lazy"><div><b style="font-size:20px','<img src="assets/v3-girls-car.jpg" alt="" loading="lazy"><div><b style="font-size:20px')
    if name=='program-explorers.html' and 'وسن 4 حسب الطلب' not in h: h=h.replace('<dt>السن</dt><dd>5–7 سنين</dd>','<dt>السن</dt><dd>5–7 سنين<small style="display:block;opacity:.7">وسن 4 حسب الطلب</small></dd>',1)
    for old in re.findall(r'(?<!\d)(?:4–6|7–9|10–12|13–15|16–18)(?!\d)',h): left.append((name,old))
    h=h.replace('</head>',MARK+'</head>',1)
    open(p,'w',encoding='utf-8',newline='\n').write(h); n+=1
print('ages:',n,'pages; old ranges left:',len(left),sorted(set(left))[:12])
