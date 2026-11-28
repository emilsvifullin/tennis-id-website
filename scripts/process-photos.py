#!/usr/bin/env python3
"""Фото для сайта: тёплая «грунтовая» цветокоррекция, размытие скорости, AVIF + WebP.

Запуск: python3 scripts/process-photos.py <папка с исходниками со старого сайта> [папка с референсами: hero.png, clay.webp, trial.webp]
Исходники — файлы с shkola-tennisa-mp.ru/images/… (имя = путь с «_» вместо «/»).
Результат — assets/photos/*.avif|webp. Палитра: #161316 → #453027 → #FF6D29 → белый.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / "assets" / "photos"
OUT.mkdir(parents=True, exist_ok=True)

STOPS = [(0.0, (14, 11, 12)), (0.22, (40, 26, 22)), (0.42, (92, 46, 26)), (0.6, (196, 82, 30)),
         (0.76, (255, 109, 41)), (0.9, (255, 196, 160)), (1.0, (255, 244, 236))]
MONO = [(0.0, (16, 13, 14)), (0.35, (52, 40, 36)), (0.7, (170, 150, 138)), (1.0, (246, 238, 230))]


def load(name):
    im = Image.open(SRC / name)
    if im.mode in ("P", "LA", "RGBA"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, (16, 13, 14))
        bg.paste(im, mask=im.split()[3])
        return bg
    return im.convert("RGB")


def crop_ratio(im, ratio, cx=0.5, cy=0.5):
    w, h = im.size
    nw, nh = (round(h * ratio), h) if w / h > ratio else (w, round(w / ratio))
    x = min(max(round(cx * w - nw / 2), 0), w - nw)
    y = min(max(round(cy * h - nh / 2), 0), h - nh)
    return im.crop((x, y, x + nw, y + nh))


def gradient_map(im, stops, keep=0.0, contrast=1.1, gamma=1.0):
    a = np.asarray(im).astype(np.float32) / 255.0
    lum = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    lum = np.clip((lum - 0.5) * contrast + 0.5, 0, 1) ** gamma
    xs = np.array([s[0] for s in stops], dtype=np.float32)
    out = np.stack([np.interp(lum, xs, np.array([s[1][c] for s in stops], dtype=np.float32) / 255.0) for c in range(3)], -1)
    out = out * (1 - keep) + a * keep
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8))


def grain(im, amount=6.0, seed=3):
    a = np.asarray(im).astype(np.float32)
    a += np.random.default_rng(seed).normal(0, amount, a.shape[:2])[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def streak(im, length=90, angle=0.0):
    """Размытие движения: сумма сдвигов вдоль направления angle (градусы)."""
    a = np.asarray(im).astype(np.float32)
    acc = np.zeros_like(a)
    dx, dy = np.cos(np.radians(angle)), np.sin(np.radians(angle))
    for i in range(length):
        t = i - length // 2
        acc += np.roll(np.roll(a, int(round(t * dx)), axis=1), int(round(t * dy)), axis=0)
    return Image.fromarray(np.clip(acc / length, 0, 255).astype(np.uint8))


def sharp_mask(size, spots, feather=0.12):
    """Маска резкости: эллипсы (cx, cy, rx, ry) в долях — 1 внутри, плавно к 0."""
    w, h = size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    m = np.zeros((h, w), np.float32)
    for cx, cy, rx, ry in spots:
        d = np.sqrt(((xx / w - cx) / rx) ** 2 + ((yy / h - cy) / ry) ** 2)
        m = np.maximum(m, np.clip((1 + feather - d) / feather, 0, 1))
    return m


def blend(sharp, blurred, mask):
    a, b = np.asarray(sharp).astype(np.float32), np.asarray(blurred).astype(np.float32)
    out = a * mask[..., None] + b * (1 - mask[..., None])
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def save(im, name, widths, q_webp=74, q_avif=52):
    for w in widths:
        r = im if im.width == w else im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        r.save(OUT / f"{name}-{w}.webp", "WEBP", quality=q_webp, method=6)
        r.save(OUT / f"{name}-{w}.avif", "AVIF", quality=q_avif)
    print(name, im.size, widths)


def speed_photo(name, spots, length, angle=0.0, keep=0.12, contrast=1.15, gamma=1.0, soften=0.0):
    im = load(name)
    graded = gradient_map(im, STOPS, keep=keep, contrast=contrast, gamma=gamma)
    if soften:
        graded = graded.filter(ImageFilter.GaussianBlur(soften))
    moved = streak(graded, length=length, angle=angle)
    return grain(blend(graded, moved, sharp_mask(graded.size, spots)))


# Главный экран и блок записи — снимки из референсов владельца (папка со вторым аргументом)
REFS = Path(sys.argv[2]) if len(sys.argv) > 2 else None
if REFS:
    hero = Image.open(REFS / "hero.png").convert("RGB")      # оранжевое размытие, мяч
    for w in (480, 735):
        r = hero if hero.width == w else hero.resize((w, round(hero.height * w / hero.width)), Image.LANCZOS)
        r.save(OUT / f"hero-{w}.webp", "WEBP", quality=80, method=6); r.save(OUT / f"hero-{w}.avif", "AVIF", quality=58)
    clay = Image.open(REFS / "clay.webp").convert("RGB")      # бег по грунту
    for w in (560, 1025):
        r = clay if clay.width == w else clay.resize((w, round(clay.height * w / clay.width)), Image.LANCZOS)
        r.save(OUT / f"clay-{w}.webp", "WEBP", quality=80, method=6); r.save(OUT / f"clay-{w}.avif", "AVIF", quality=58)
    trial = Image.open(REFS / "trial.webp").convert("RGB")    # игрок на грунте сверху, блок записи
    trial = trial.crop((0, 0, trial.width, round(trial.height * 0.88)))  # без водяного знака внизу
    for w in (560, 1080):
        r = trial if trial.width == w else trial.resize((w, round(trial.height * w / trial.width)), Image.LANCZOS)
        r.save(OUT / f"trial-{w}.webp", "WEBP", quality=78, method=6); r.save(OUT / f"trial-{w}.avif", "AVIF", quality=56)

# Программы: реальные фото школы в тёплой гамме, лёгкое движение по краям
progs = {
    "kids": ("NEW_FOTO_2023_2023_2.jpg", 0.5, 0.55, [(0.5, 0.5, 0.35, 0.55)]),
    "adults": ("NEW_FOTO_2023_2023_1.jpg", 0.62, 0.5, [(0.6, 0.45, 0.3, 0.5)]),
    "individual": ("NEW_FOTO_2023_mp-tennis-07.jpg", 0.48, 0.5, [(0.48, 0.45, 0.32, 0.55)]),
    "split": ("Fotogallereya_2021_sh-t-4.jpg", 0.5, 0.45, [(0.5, 0.45, 0.35, 0.55)]),
}
for key, (f, cx, cy, spots) in progs.items():
    im = crop_ratio(load(f), 0.8, cx, cy)
    g = grain(gradient_map(im, STOPS, keep=0.55, contrast=1.05), 3)
    save(g, f"prog-{key}", [480, 800] if im.width >= 800 else [480, im.width])

# Тренеры: тёплый монохром, единый для разных по качеству снимков
coaches = {
    "makukhina": ("Trenera_Makuhina_Elena.png", 0.5, 0.42),
    "kozyrskaya": ("Trenera_Devushka.png", 0.5, 0.42),
    "tsomartov": ("Trenera_camatov.png", 0.5, 0.42),
    "dulin": ("Trenera_photo_2026-03-26_06-41-48.jpg", 0.5, 0.4),
}
for key, (f, cx, cy) in coaches.items():
    im = crop_ratio(load(f), 0.8, cx, cy).resize((480, 600), Image.LANCZOS)
    save(grain(gradient_map(im, MONO, keep=0.0, contrast=1.15), 5), f"coach-{key}", [480])

# Жизнь школы: команда с кубками
team = crop_ratio(load("Sloi_Foto-2025-2.jpg"), 1.25, 0.5, 0.5)
save(grain(gradient_map(team, STOPS, keep=0.4, contrast=1.05), 4), "team", [600])
