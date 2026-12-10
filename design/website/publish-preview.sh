#!/bin/bash
# Copies a fresh build (builder/site) into public/site-preview and marks every page «not for search engines».
# Usage: bash design/website/publish-preview.sh <path to the built site folder>
set -e
SRC="${1:?built site folder}"; DST="$(cd "$(dirname "$0")/../.." && pwd)/public/site-preview"
rm -rf "$DST"; mkdir -p "$DST"; cp -r "$SRC"/. "$DST"/
find "$DST" -name 'zz-*' -delete
python -I -X utf8 - "$DST" <<'PY'
import sys,glob
for p in glob.glob(sys.argv[1]+'/*.html'):
    h=open(p,encoding='utf-8').read()
    if 'name="robots"' not in h:
        h=h.replace('<head>','<head><meta name="robots" content="noindex,nofollow">',1)
        open(p,'w',encoding='utf-8').write(h)
print('preview ready')
PY
