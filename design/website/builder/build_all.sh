#!/bin/bash
# full site build (order matters): home → division/program/extra pages → owner 10/12 decisions → journey page
set -e
cd "$(dirname "$0")"
python -I -X utf8 build_page.py | tail -1
python -I -X utf8 build_div.py | tail -1
python -I -X utf8 journey.py | tail -1
python -I -X utf8 reg.py
python -I -X utf8 media_page.py
python -I -X utf8 brand_colors.py
python -I -X utf8 footer2.py
python -I -X utf8 polish.py
python -I -X utf8 make_en.py
python -I -X utf8 ages.py
python -I -X utf8 outcomes.py
python -I -X utf8 perf_seo.py
