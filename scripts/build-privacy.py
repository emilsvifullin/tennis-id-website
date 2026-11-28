#!/usr/bin/env python3
"""Вставляет политику конфиденциальности из Markdown в privacy/index.html.

Запуск: python3 scripts/build-privacy.py путь/к/PrivacyPolicy.md ["название клуба" "ИНН"]

Без второго аргумента {{OPERATOR}} заменяется заметной пометкой «[название клуба и ИНН]».
Раздел из privacy/site-requests.md добавляется перед «Изменениями».
Понимает то, что есть в PrivacyPolicy.md: заголовки #/##, абзацы, списки «- », **жирный**.
"""
import html
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "privacy" / "index.html"
START, END = "<!-- policy:start -->", "<!-- policy:end -->"
EMAIL = "tennisid@yandex.ru"


def inline(text: str, operator: str) -> str:
    text = html.escape(text, quote=False)
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    text = text.replace(EMAIL, f'<a href="mailto:{EMAIL}">{EMAIL}</a>')
    text = text.replace("{{OPERATOR}}", operator)
    text = text.replace("{{OPERATOR_NAME}}", NAME or '<mark class="todo">[название клуба]</mark>')
    return text.replace("{{OPERATOR_INN}}", INN or '<mark class="todo">[ИНН]</mark>')


def convert(md: str, operator: str) -> str:
    out, para, items = [], [], []

    def flush():
        if para:
            text = " ".join(para)
            cls = ' class="edition"' if text.startswith("Редакция") else ""
            out.append(f"<p{cls}>{inline(text, operator)}</p>")
            para.clear()
        if items:
            out.append("<ul>" + "".join(f"<li>{inline(i, operator)}</li>" for i in items) + "</ul>")
            items.clear()

    for line in md.splitlines():
        s = line.strip()
        if not s:
            flush()
        elif s.startswith("# "):
            flush()  # заголовок документа уже есть в шапке страницы
        elif s.startswith("## "):
            flush()
            out.append(f"<h2>{inline(s[3:], operator)}</h2>")
        elif s.startswith("- "):
            if para:
                flush()
            items.append(s[2:])
        else:
            para.append(s)
    flush()
    return "\n".join("      " + x for x in out)


NAME = INN = None


def main():
    global NAME, INN
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    md = Path(sys.argv[1]).read_text(encoding="utf-8")
    # Раздел о заявках с сайта — перед «Изменениями»
    extra = ROOT / "privacy" / "site-requests.md"
    if extra.exists():
        add = extra.read_text(encoding="utf-8").strip() + "\n\n"
        md = md.replace("## Изменения", add + "## Изменения") if "## Изменения" in md else md + "\n\n" + add
    if len(sys.argv) > 3:
        NAME, INN = html.escape(sys.argv[2], quote=False), html.escape(sys.argv[3], quote=False)
    if len(sys.argv) > 2:
        operator = html.escape(sys.argv[2], quote=False)
    else:
        operator = '<mark class="todo">[название клуба и ИНН]</mark>'
    body = convert(md, operator)
    page = PAGE.read_text(encoding="utf-8")
    a, b = page.index(START) + len(START), page.index(END)
    PAGE.write_text(page[:a] + "\n" + body + "\n" + page[b:], encoding="utf-8")
    print(f"privacy/index.html обновлён ({len(body)} символов)")


if __name__ == "__main__":
    main()
