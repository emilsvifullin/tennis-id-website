#!/usr/bin/env python3
"""Экраны приложения для сайта из скриншотов App Store и иконки приложения.

Запуск: python3 scripts/app-screens.py "<папка Tennis ID App>"
  берёт design/app-store/*.png (1320×2868) и AppIcon.png из репозитория приложения (только чтение) и пишет:
  - assets/img/0N-*.webp, 0N-*-440.webp — целые экраны для макетов телефона (ширина 660 и 440 для телефонов):
                                 расписание, абонемент, чат;
  - assets/ui/*-960|480.webp|avif — вырезки карточек: фон-фото вокруг карточки становится прозрачным
                                 по её собственному контуру (карточки нейтрально-серые или глиняные, фото тёплое);
  - favicon.png, assets/img/icon.png, assets/img/apple-touch-icon.png — из новой иконки.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

APP = Path(sys.argv[1])
SHOTS = APP / "design" / "app-store"
ICON = APP / "ios" / "TennisID" / "Resources" / "Assets.xcassets" / "AppIcon.appiconset" / "AppIcon.png"
SITE = Path(__file__).resolve().parent.parent
IMG, UI = SITE / "assets" / "img", SITE / "assets" / "ui"

# 1. Целые экраны
for f in [SHOTS / f"{n}.png" for n in ("02-schedule", "03-membership", "04-chat")]:
    im = Image.open(f).convert("RGB")
    for w, suffix in ((660, ""), (440, "-440")):
        im.resize((w, round(im.height * w / im.width)), Image.LANCZOS).save(IMG / (f.stem + suffix + ".webp"), "WEBP", quality=84, method=6)
    print("экран", f.stem)

# 2. Вырезки карточек. Карточки лежат на фото: сверху фото тёплое (R−B ≈ 25), а серые карточки нейтральные
#    (R−B ≈ 3) — по этой разнице берём точную форму верхнего левого угла карточки, зеркалим её на остальные
#    углы и вырезаем карточку по точному прямоугольнику (снизу фото тёмное, там цвет не помогает).
BG, GRAY = 25.0, 3.0
R = 96  # размер области угла


def corner_template(rgb, x0, y0, n=R, clay=False):
    ch = rgb[y0:y0 + n, x0:x0 + n, 0] - rgb[y0:y0 + n, x0:x0 + n, 2]
    # серая карточка: нейтральная на тёплом фоне; глиняная: сильно тёплая на тёплом фоне
    t = np.clip((ch - BG) / (190 - BG), 0, 1) if clay else np.clip((BG - ch) / (BG - GRAY), 0, 1)
    # всё, что правее/ниже диагонали угла, — точно карточка (там может быть текст)
    yy, xx = np.mgrid[0:n, 0:n]
    t[(xx + yy) > n] = 1
    return t


def rounded(rgb, rect, t):
    """rect=(x0,y0,x1,y1) включительно; t — форма верхнего левого угла (n×n)."""
    x0, y0, x1, y1 = rect
    w, h = x1 - x0 + 1, y1 - y0 + 1
    R = t.shape[0]
    a = np.ones((h, w), np.float32)
    a[:R, :R] = np.minimum(a[:R, :R], t)
    a[:R, -R:] = np.minimum(a[:R, -R:], t[:, ::-1])
    a[-R:, :R] = np.minimum(a[-R:, :R], t[::-1, :])
    a[-R:, -R:] = np.minimum(a[-R:, -R:], t[::-1, ::-1])
    return a


def card_image(src, rects, tmpl=None):
    """Несколько карточек одной вырезкой (например, полоса дней): прозрачно всё, кроме карточек."""
    rgb = np.asarray(Image.open(SHOTS / (src + ".png")).convert("RGB")).astype(np.float32)
    X0 = min(r[0] for r, _ in rects); Y0 = min(r[1] for r, _ in rects)
    X1 = max(r[2] for r, _ in rects); Y1 = max(r[3] for r, _ in rects)
    out = np.zeros((Y1 - Y0 + 1, X1 - X0 + 1, 4), np.float32)
    for rect, fill in rects:
        x0, y0, x1, y1 = rect
        t = corner_template(rgb, x0, y0) if tmpl is None else corner_template(rgb, *tmpl)
        al = rounded(rgb, rect, t)
        part = rgb[y0:y1 + 1, x0:x1 + 1].copy()
        edge = (al > 0) & (al < 0.98)
        part[edge] = fill  # сглаженный край — цветом карточки, без каймы фона
        out[y0 - Y0:y1 - Y0 + 1, x0 - X0:x1 - X0 + 1, :3] = part
        out[y0 - Y0:y1 - Y0 + 1, x0 - X0:x1 - X0 + 1, 3] = al * 255
    return Image.fromarray(out.clip(0, 255).astype(np.uint8), "RGBA")


CARD = (34, 34, 34)
CLAY = (244, 117, 50)
chips = [((48 + 246 * k, 392, 48 + 246 * k + 221, 703), CLAY if k == 0 else CARD) for k in range(5)]
CROPS = [
    # полоса дней: форму угла берём у оранжевого чипа — его контур на фото виден чётче всего
    ("days", "02-schedule", chips, (48, 392, 70, True)),
    ("today", "02-schedule", [((48, 764, 1271, 1718), CARD)], None),        # панель «Сегодня» с временем
    ("membership", "03-membership", [((48, 392, 1271, 1062), CARD)], None),  # плашка абонемента
]
for name, src, rects, tmpl in CROPS:
    card = card_image(src, rects, tmpl)
    for w in (960, 480):
        r = card.resize((w, round(card.height * w / card.width)), Image.LANCZOS)
        r.save(UI / f"{name}-{w}.webp", "WEBP", quality=88, method=6)
        r.save(UI / f"{name}-{w}.avif", "AVIF", quality=72)
        print("вырезка", name, r.size)

# 3. Иконки
icon = Image.open(ICON).convert("RGB")
icon.resize((256, 256), Image.LANCZOS).save(IMG / "icon.png", optimize=True)
icon.resize((180, 180), Image.LANCZOS).save(IMG / "apple-touch-icon.png", optimize=True)
# Значок вкладки — со скруглением, как иконка на телефоне
fav = icon.resize((256, 256), Image.LANCZOS).convert("RGBA")
mask = Image.new("L", (256 * 4, 256 * 4), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, 256 * 4 - 1, 256 * 4 - 1), radius=int(256 * 4 * 0.225), fill=255)
fav.putalpha(mask.resize((256, 256), Image.LANCZOS))
fav.resize((64, 64), Image.LANCZOS).save(SITE / "favicon.png", optimize=True)
print("иконки готовы")
