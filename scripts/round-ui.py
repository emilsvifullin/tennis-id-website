#!/usr/bin/env python3
"""Делает фон вокруг карточек в вырезках интерфейса (assets/ui/*.webp) прозрачным:
чёрный фон приложения, примыкающий к краям картинки, становится прозрачным с мягким краем,
так что на сайте видна ровно форма карточки из приложения со своим скруглением.
Запуск: python3 scripts/round-ui.py  (повторный запуск безопасен)"""
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

UI = Path(__file__).resolve().parent.parent / "assets" / "ui"
for f in sorted(UI.glob("*.webp")):
    im = Image.open(f).convert("RGBA")
    a = np.asarray(im).astype(np.float32)
    rgb, alpha0 = a[..., :3], a[..., 3]
    h, w = alpha0.shape
    L = rgb.mean(2)
    # цвет карточки — медиана полосы чуть внутри верхнего края
    card = np.median(rgb[12:24, w // 4: 3 * w // 4].reshape(-1, 3), axis=0)
    card_l = max(card.mean(), 1.0)
    bg = (L < card_l * 0.92) & (alpha0 > 0)
    # заливка от краёв картинки только по фону
    seen = np.zeros((h, w), bool)
    q = deque([(y, x) for y in range(h) for x in (0, w - 1)] + [(y, x) for x in range(w) for y in (0, h - 1)])
    while q:
        y, x = q.popleft()
        if y < 0 or x < 0 or y >= h or x >= w or seen[y, x] or not bg[y, x]:
            continue
        seen[y, x] = True
        q.extend(((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)))
    out = a.copy()
    soft = np.clip(L / card_l, 0, 1)
    out[..., 3] = np.where(seen, np.minimum(alpha0, soft * 255), alpha0)
    for c in range(3):  # край — цветом карточки, без тёмной каймы
        out[..., c] = np.where(seen, card[c], rgb[..., c])
    res = Image.fromarray(out.clip(0, 255).astype(np.uint8), "RGBA")
    res.save(f, "WEBP", quality=88, method=6)
    res.save(f.with_suffix(".avif"), "AVIF", quality=70)
    print(f.name, (w, h), "card", card.astype(int), "прозрачно", int(seen.sum()), "px")
