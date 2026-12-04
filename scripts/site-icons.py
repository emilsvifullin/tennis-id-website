#!/usr/bin/env python3
"""Значки сайта из знака Tennis ID (мяч на тёмном фоне).

Запуск: python3 scripts/site-icons.py "<папка Tennis ID App>"
  берёт исходник знака из репозитория Tennis ID (только чтение) и пишет favicon.png, assets/img/icon.png
  и assets/img/apple-touch-icon.png — значок кабинета на экране «Домой».
Экраны и карточки кабинета для сайта снимаются с самого кабинета: node scripts/cabinet-screens.mjs.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw

APP = Path(sys.argv[1])
ICON = APP / "ios" / "TennisID" / "Resources" / "Assets.xcassets" / "AppIcon.appiconset" / "AppIcon.png"
SITE = Path(__file__).resolve().parent.parent
IMG = SITE / "assets" / "img"

icon = Image.open(ICON).convert("RGB")
icon.resize((256, 256), Image.LANCZOS).save(IMG / "icon.png", optimize=True)
icon.resize((180, 180), Image.LANCZOS).save(IMG / "apple-touch-icon.png", optimize=True)
# Значок вкладки — со скруглёнными углами
fav = icon.resize((256, 256), Image.LANCZOS).convert("RGBA")
mask = Image.new("L", (256 * 4, 256 * 4), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, 256 * 4 - 1, 256 * 4 - 1), radius=int(256 * 4 * 0.225), fill=255)
fav.putalpha(mask.resize((256, 256), Image.LANCZOS))
fav.resize((64, 64), Image.LANCZOS).save(SITE / "favicon.png", optimize=True)
print("иконки готовы")
