#!/usr/bin/env python3
"""Готовит фото для сайта: кадрирование, кино-цветокоррекция, размытие движения, WebP + AVIF.

Запуск: python3 scripts/process-photos.py <папка с исходниками со старого сайта>
Исходники — файлы, скачанные с shkola-tennisa-mp.ru/images/… (имя = путь с «_» вместо «/»).
Результат — assets/photos/*.avif|webp.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / "assets" / "photos"
OUT.mkdir(parents=True, exist_ok=True)


def load(name):
    im = Image.open(SRC / name)
    if im.mode in ("P", "LA", "RGBA"):
        bg = Image.new("RGB", im.size, (8, 8, 10))
        im = im.convert("RGBA")
        bg.paste(im, mask=im.split()[3])
        im = bg
    return im.convert("RGB")


def crop_ratio(im, ratio, cx=0.5, cy=0.5):
    """Вырезает кадр с отношением сторон ratio (ш/в) вокруг точки (cx, cy) в долях."""
    w, h = im.size
    if w / h > ratio:
        nw, nh = round(h * ratio), h
    else:
        nw, nh = w, round(w / ratio)
    x = min(max(round(cx * w - nw / 2), 0), w - nw)
    y = min(max(round(cy * h - nh / 2), 0), h - nh)
    return im.crop((x, y, x + nw, y + nh))


def grade(im, dark=0.82, sat=0.82, contrast=1.12, vignette=0.45, grain=5.0, tint=1.0):
    """Кино-цветокоррекция: тени в холодный синий, света в тёплый, виньетка и зерно."""
    im = ImageEnhance.Color(im).enhance(sat)
    im = ImageEnhance.Contrast(im).enhance(contrast)
    im = ImageEnhance.Brightness(im).enhance(dark)
    a = np.asarray(im).astype(np.float32) / 255.0
    lum = (0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2])[..., None]
    shadow = np.array([0.04, 0.09, 0.2], dtype=np.float32)
    light = np.array([1.0, 0.93, 0.8], dtype=np.float32)
    ws = np.clip(1.0 - lum * 2.2, 0, 1) * 0.35 * tint
    wl = np.clip((lum - 0.55) * 2.0, 0, 1) * 0.18 * tint
    a = a * (1 - ws) + shadow * ws
    a = a * (1 - wl) + (a * light) * wl
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.sqrt(((xx - w / 2) / (w / 2)) ** 2 + ((yy - h / 2) / (h / 2)) ** 2) / 1.414
    a *= (1 - vignette * np.clip(d, 0, 1) ** 1.8)[..., None]
    rng = np.random.default_rng(7)
    a += rng.normal(0, grain / 255.0, a.shape[:2])[..., None]
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))


def motion_blur(im, length=48, keep=(0.38, 0.62), feather=0.16):
    """Горизонтальное размытие движения по краям кадра; полоса keep (доли ширины) остаётся резкой."""
    a = np.asarray(im).astype(np.float32)
    acc = np.zeros_like(a)
    for s in range(length):
        acc += np.roll(a, s - length // 2, axis=1)
    blurred = acc / length
    w = a.shape[1]
    x = np.linspace(0, 1, w, dtype=np.float32)
    m = np.clip(np.maximum((keep[0] - x) / feather, (x - keep[1]) / feather), 0, 1) ** 1.2
    out = a * (1 - m[None, :, None]) + blurred * m[None, :, None]
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def save(im, name, widths, q_webp=72, q_avif=50):
    for w in widths:
        r = im if im.width == w else im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        r.save(OUT / f"{name}-{w}.webp", "WEBP", quality=q_webp, method=6)
        r.save(OUT / f"{name}-{w}.avif", "AVIF", quality=q_avif)
    print(name, im.size, widths)


# Герой: ночной стадион из фотогалереи школы — кино-обработка и размытие скорости
hero = load("Fotogallereya_2021_sh-t-9.jpg")
hero_d = motion_blur(grade(hero, dark=0.78, vignette=0.55), length=56, keep=(0.36, 0.62))
save(hero_d.resize((1600, round(1600 * hero_d.height / hero_d.width)), Image.LANCZOS), "hero", [960, 1600])
hero_m = crop_ratio(hero, 0.62, cx=0.52, cy=0.5)
hero_m = motion_blur(grade(hero_m, dark=0.78, vignette=0.5), length=36, keep=(0.22, 0.8), feather=0.2)
save(hero_m.resize((744, round(744 / 0.62)), Image.LANCZOS), "hero-m", [500, 744])

# Программы — портретные карточки 4:5
progs = {
    "kids": ("NEW_FOTO_2023_2023_2.jpg", 0.5, 0.55),
    "adults": ("NEW_FOTO_2023_2023_1.jpg", 0.66, 0.5),
    "individual": ("NEW_FOTO_2023_mp-tennis-07.jpg", 0.48, 0.5),
    "split": ("Fotogallereya_2021_sh-t-4.jpg", 0.5, 0.45),
}
for key, (f, cx, cy) in progs.items():
    im = crop_ratio(load(f), 0.8, cx, cy)
    save(grade(im, dark=0.9, sat=0.9, vignette=0.35, tint=0.8), f"prog-{key}", [400, 640])

# Фон блока записи — живой момент со сборов, сильно затемнён
bg = crop_ratio(load("Sloi_Foto-2025-2.jpg"), 1.5, 0.5, 0.45)
save(motion_blur(grade(bg, dark=0.7, sat=0.75, vignette=0.6), length=24, keep=(0.0, 0.0), feather=0.0001), "trial-bg", [960])

# Тренеры — единая обработка портретов 3:4
coaches = {
    "makukhina": ("Trenera_Makuhina_Elena.png", 0.5, 0.45),
    "kozyrskaya": ("Trenera_Devushka.png", 0.5, 0.45),
    "tsomartov": ("Trenera_camatov.png", 0.5, 0.45),
    "dulin": ("Trenera_photo_2026-03-26_06-41-48.jpg", 0.5, 0.42),
}
for key, (f, cx, cy) in coaches.items():
    im = crop_ratio(load(f), 0.75, cx, cy)
    im = im.resize((480, 640), Image.LANCZOS)
    save(grade(im, dark=0.92, sat=0.85, vignette=0.4, grain=4, tint=0.7), f"coach-{key}", [480])
