# Owner 10/12 «كله» (6): English home page = index.html translated by lists (en_html.py / en_js.py, same order as
# en_src.json). Last build step. Texts that change in Arabic later and are not in the lists stay Arabic → reported here.
import re,json
exec(open('en_html.py',encoding='utf-8').read()); exec(open('en_js.py',encoding='utf-8').read())
src=json.load(open('en_src.json',encoding='utf-8'))
MH={a:e for a,e in zip(src['html'],EN_HTML)}
MJ={a:e for a,e in zip(src['js'],EN_JS) if e is not None}
for a,e in MH.items(): MJ.setdefault(a,e)   # same text used inside scripts
AR=re.compile(r'[؀-ۿ]')
h=open('site/index.html',encoding='utf-8').read()
h=h.replace('<a href="#" class="hidephone en" style="padding:10px 12px;font-weight:700">EN</a>','<a href="index-en.html" class="hidephone en" style="padding:10px 12px;font-weight:700" hreflang="en" lang="en">EN</a>')
open('site/index.html','w',encoding='utf-8').write(h)
e=h.replace('<html lang="ar" dir="rtl">','<html lang="en" dir="ltr">',1)
e=e.replace('<a href="index-en.html" class="hidephone en" style="padding:10px 12px;font-weight:700" hreflang="en" lang="en">EN</a>','<a href="index.html" class="hidephone" style="padding:10px 12px;font-weight:700" hreflang="ar" lang="ar">عربي</a>')
e=e.replace('direction:rtl','direction:ltr').replace('dir="rtl"','dir="ltr"').replace('ar_EG','en_US')
parts=re.split(r'(<script\b.*?</script>|<style\b.*?</style>)',e,flags=re.S)
def jsfix(s):
    for a in sorted(MJ,key=len,reverse=True):
        en=MJ[a]
        for q in ("'",'"','`'):
            t=q+a+q
            if t in s: s=s.replace(t,q+en.replace('\\','\\\\').replace(q,'\\'+q)+q)
    return s
def htmlfix(s):
    def txt(m):
        raw=m.group(1);k=raw.strip()
        if k in MH: return '>'+raw.replace(k,MH[k])+'<'
        return m.group(0)
    s=re.sub(r'>([^<>]+)<',txt,s)
    def att(m):
        v=m.group(2)
        return m.group(1)+'="'+(MH.get(v.strip(),v)).replace('"','&quot;')+'"' if v.strip() in MH else m.group(0)
    s=re.sub(r'\b(alt|aria-label|placeholder|title|data-wa|data-g|content)="([^"]*)"',att,s)
    return s
out=''.join(jsfix(p) if p.startswith('<script') else (p if p.startswith('<style') else htmlfix(p)) for p in parts)
out=out.replace('←','→').replace('→ Back','← Back').replace('«','“').replace('»','”')
out=out.replace('href="index.html#','href="index-en.html#')
out=out.replace('<title>TechNova — Home</title>','<title>TechNova — Home (English draft)</title>')
open('site/index-en.html','w',encoding='utf-8').write(out)
body=out[out.find('<body'):]
left=[t.strip() for t in re.findall(r'>([^<>]*[؀-ۿ][^<>]*)<',re.sub(r'<script\b.*?</script>','',body,flags=re.S)) if t.strip()!='عربي']
print('english page ok, arabic left in page text:',len(left),left[:8])
