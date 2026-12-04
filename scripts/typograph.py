#!/usr/bin/env python3
"""Неразрывные пробелы в текстах страниц: после коротких слов и предлогов, перед тире, внутри чисел.
Запускать после build-pages.py / build-privacy.py: python3 scripts/typograph.py
Трогает только текст между тегами; script, style и атрибуты не меняет. Повторный запуск безопасен.
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = ["index.html", "404.html", "support/index.html", "delete-account/index.html", "privacy/index.html", "consent/index.html"]
SHORT = r"(?<![\wА-Яа-яЁё&;-])([А-Яа-яЁёA-Za-z]{1,2}|для|без|над|под|при|про|ул\.|стр\.)[ \t]+(?=[^\s<])"


NAMES = ["Tennis ID", "Match Point", "App Store", "Яндекс Картах", "University of Arkansas", "Fed Cup", "Кубке Дэвиса"]


def fix(text):
    for n in NAMES:
        text = text.replace(n, n.replace(" ", "&nbsp;"))
    for _ in range(2):
        text = re.sub(SHORT, r"\1&nbsp;", text)
    text = re.sub(r"[ \t]+—", "&nbsp;—", text)
    text = re.sub(r"(\d)[ \t]+(?=[\dА-Яа-яЁё₽%])", r"\1&nbsp;", text)
    return text


for name in FILES:
    p = ROOT / name
    src = p.read_text(encoding="utf-8")
    parts = re.split(r"(<[^>]+>)", src)
    skip = None
    out = []
    for i, part in enumerate(parts):
        if part.startswith("<"):
            m = re.match(r"<\s*(/?)\s*(script|style|textarea)\b", part, re.I)
            if m:
                skip = None if m.group(1) else m.group(2).lower()
            out.append(part)
        elif skip:
            out.append(part)
        else:
            text = fix(part)
            # предлог или союз перед ссылкой или выделением («описано в <a>политике</a>») — тоже к следующему слову
            nxt = parts[i + 1] if i + 1 < len(parts) else ""
            if re.match(r"<(a|b|i|em|strong|span|abbr|time)\b", nxt):
                text = re.sub(SHORT.replace("(?=[^\\s<])", "$"), r"\1&nbsp;", text)
            out.append(text)
    res = "".join(out)
    if res != src:
        p.write_text(res, encoding="utf-8")
    print(name, "ok")
