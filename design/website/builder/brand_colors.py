# Owner 10/12: the site uses the company colours only (logo: navy #003050, petrol #107090, cyan #40C0D0).
# Last build step: map every purple that crept in to the brand palette, on every page.
import re,glob
MAP=[(r'rgba\(\s*139\s*,\s*151\s*,\s*255','rgba(56,213,236'),(r'#8B97FF','#38D5EC'),(r'%238B97FF','%2338D5EC'),
     (r'#E0E3FF','#DDF6FA'),(r'#C9CEFF','#A8EEF7'),(r'#0B1240','#062033'),(r'#5B6AD0','#1F7E9F'),
     (r'#0A0F33','#061A2E'),(r'#0D1545','#0A3352'),(r'rgba\(\s*11\s*,\s*18\s*,\s*64','rgba(6,32,51')]
for f in glob.glob('site/*.html'):
    h=open(f,encoding='utf-8').read(); o=h
    for a,b in MAP: h=re.sub(a,b,h,flags=re.I)
    if h!=o: open(f,'w',encoding='utf-8').write(h)
print('brand colours ok')
# Owner 10/12: old «hotel systems» wording left from the first design (Hotel Systems → Smart Experiences).
TXT=[('<a href="solutions.html">حلول الفنادق والأماكن</a>','<a href="solutions.html#experiences">التجارب التفاعلية</a>'),
     ("{ a: 'أنظمة الفنادق', b: 'تشغيل وخدمة نزلاء' }","{ a: 'أنظمة وتطبيقات', b: 'تشغيل وخدمة نزلاء' }"),
     ("{ name: 'حلول الفنادق', text:","{ name: 'نظام نوادي الأطفال', text:"),
     ('<p class="en" style="color:#38D5EC;font-weight:700;margin:0 0 12px">Education</p>','<p style="color:#38D5EC;font-weight:700;margin:0 0 12px">التعليم</p>'),
     ('جرّب حصة مجاناً','سجّل ابنك')]  # owner 10/12: no free trial session
for f in glob.glob('site/*.html'):
    h=open(f,encoding='utf-8').read(); o=h
    for a,b in TXT: h=h.replace(a,b)
    if h!=o: open(f,'w',encoding='utf-8').write(h)
print('old wording ok')
