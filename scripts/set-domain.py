#!/usr/bin/env python3
"""Меняет адрес сайта во всех файлах (canonical, Open Graph, schema.org, sitemap, robots) и пишет CNAME.

Запуск: python3 scripts/set-domain.py tennis-id.ru
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OLD = "https://emilsvifullin.github.io/tennis-id-website/"
domain = sys.argv[1].strip().removeprefix("https://").removeprefix("http://").strip("/")
NEW = f"https://{domain}/"
files = [p for p in ROOT.rglob("*") if p.suffix in {".html", ".xml", ".txt", ".py"} and ".git" not in p.parts and p.name != "set-domain.py"]
for p in files:
    s = p.read_text(encoding="utf-8")
    t = s.replace(OLD, NEW).replace(OLD.rstrip("/"), NEW.rstrip("/"))
    if t != s:
        p.write_text(t, encoding="utf-8")
        print("обновлён", p.relative_to(ROOT))
(ROOT / "CNAME").write_text(domain + "\n", encoding="utf-8")
print("CNAME:", domain)
