#!/usr/bin/env python3
"""Проставляет ?v=<хеш содержимого> у site.css, site.js и config.js во всех страницах,
чтобы после обновления браузеры не показывали старые стили и скрипты из кеша.
Запуск после любых правок: python3 scripts/bump-assets.py"""
import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ["assets/site.css", "assets/site.js", "assets/config.js"]
ver = {a: hashlib.md5((ROOT / a).read_bytes()).hexdigest()[:8] for a in ASSETS}
pages = [ROOT / "index.html", ROOT / "404.html"] + sorted(ROOT.glob("*/index.html"))
for page in pages:
    s = page.read_text()
    for a in ASSETS:
        s = re.sub(r'(["/])' + re.escape(a) + r'(\?v=[0-9a-f]+)?"', lambda m: f'{m.group(1)}{a}?v={ver[a]}"', s)
    page.write_text(s)
    print(page.relative_to(ROOT), "ok")
