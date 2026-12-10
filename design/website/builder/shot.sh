# usage: shot.sh <sectionId> <width> <height> <out> [js]
python -I -X utf8 - "$1" "$5" <<'PY'
import sys
sid,extra=sys.argv[1],sys.argv[2]
h=open('site/'+__import__('os').environ.get('FILE','index.html'),encoding='utf-8').read().replace('loading="lazy"','')
js='<script>setTimeout(function(){document.querySelectorAll("section").forEach(function(s){if(s.id!=="'+sid+'")s.style.display="none"});document.querySelectorAll("header,.marq,#cmp2,.wa,.nvb,#nvt,#intro,footer,.mbar").forEach(function(e){e.style.display="none"});'+extra+';scrollTo(0,0)},1500)</script>'
j=h.rfind('</body>'); open('site/zz-shot.html','w',encoding='utf-8').write(h[:j]+js+h[j:])
PY
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --disable-gpu --hide-scrollbars --force-prefers-reduced-motion --window-size=$2,$3 --virtual-time-budget=10000 --screenshot="C:/Users/Trojan 4x/AppData/Local/Temp/claude/s/107700428229/scratchpad/$4" "http://127.0.0.1:${PORT:-5230}/zz-shot.html" 2>/dev/null
rm -f site/zz-shot.html
