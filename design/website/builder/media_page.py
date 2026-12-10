# Full media page + album pages (owner 10/12), built on the education page shell; content from media2.py.
import re
G={'__name__':'media_page'}
exec(open('journey.py',encoding='utf-8').read(),G)
PG_CSS=re.search(r"PG_CSS=r'''(.*?)'''",open('programs.py',encoding='utf-8').read(),re.S).group(1)
src=open('site/education.html',encoding='utf-8').read()
t0=src.find('<template id="tpl">'); t1=src.find('</template>',t0); tpl=src[t0:t1]
a=tpl.find('</header>')+9; b=tpl.find('<footer')
def build(fn,title,sec):
    head=src[:t0].replace('</style>','/*MEDIA*/'+PG_CSS+G['MD_CSS']+'</style>',1)
    tl=src[t1:]; k=tl.rfind('</script>'); tl=tl[:k]+G['MD_JS']+tl[k:]
    b2=tl.rfind('</body>'); tl=tl[:b2]+G['MD_LB']+tl[b2:]
    bt=re.sub(r' aria-current="page"[^>]*?(?=>)','',tpl[:a]+sec+tpl[b:],1)
    h=re.sub(r'<title>[^<]*</title>',f'<title>{title} | TechNova (تجربة)</title>',head+bt+tl,1)
    open('site/'+fn,'w',encoding='utf-8').write(h); print(fn,len(h))
build('media.html','الميديا',G['full_sec']())
for al in G['ALBUMS']: build(f'album-{al["id"]}.html',al['name'],G['album_sec'](al['id']))
