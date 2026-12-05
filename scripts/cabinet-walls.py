#!/usr/bin/env python3
"""Фото фона вкладок кабинета (cabinet-src/public/img/wall-*.webp) из исходников приложения.

  python3 scripts/cabinet-walls.py "../Tennis ID App"

Два кадра нашлись в сети крупнее, чем в приложении (оригиналы с Pinterest, подогнанные по цвету под приложение):
cabinet-src/walls-src/<имя>.jpg. В приложении от них взят увеличенный фрагмент (HIRES — его место в оригинале), поэтому
телефону достаётся тот же кадр, а широкий экран — полоса во всю ширину оригинала: больше настоящих пикселей, без
растягивания фрагмента. Внизу кадра расписания водяной знак автора — полосы его не задевают.

Для каждой вкладки два файла:
  wall-<имя>.webp       — телефон: исходник целиком, 1100 px по ширине, без пережатия в кашу;
  wall-<имя>-wide.webp  — широкий экран: полоса кадра 2:1 вокруг главного в нём (игрок, мяч, вывеска клуба — FOCUS), увеличенная до 2400 px.
                          Исходники всего 1100 px и сжаты в JPEG: сначала снимаются квадраты сжатия (медиана), потом
                          кадр растёт в два шага, чуть смягчается и возвращает резкость краям; мелкое зерно прячет
                          ступеньки градиента и выглядит как плёнка, а не как размытые пиксели.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

NAMES = {'schedule': 'WallSchedule', 'membership': 'WallMembership', 'chats': 'WallChats', 'profile': 'WallProfile', 'club': 'WallClub', 'calm': 'WallCalm'}

app = Path(sys.argv[1] if len(sys.argv) > 1 else '../Tennis ID App')
site = Path(__file__).resolve().parent.parent
out = site / 'cabinet-src' / 'public' / 'img'
hires_dir = site / 'cabinet-src' / 'walls-src'
# Где в найденном оригинале лежит кадр приложения: x, y, ширина, высота в пикселях оригинала.
HIRES = {'schedule': (183, 0, 719, 1198), 'membership': (489, 234, 1170, 1950)}
rng = np.random.default_rng(7)
# Где по высоте кадра (доля от верха) главное: середина широкой полосы встаёт туда. Верх кадра часто — тень или
# сетка, и на компьютере от фото оставалась тёмная полоса.
FOCUS = {'schedule': 0.5, 'membership': 0.34, 'chats': 0.42, 'profile': 0.4, 'club': 0.3, 'calm': 0.35}

def grained(im: Image.Image, sigma: float) -> Image.Image:
    arr = np.asarray(im).astype(np.float32)
    arr = np.clip(arr + rng.normal(0, sigma, arr.shape[:2])[..., None], 0, 255).astype(np.uint8)
    return Image.fromarray(arr)


def strip(im: Image.Image, name: str) -> Image.Image:
    """Полоса 2:1 во всю ширину кадра вокруг главного в нём."""
    w = im.width
    h = w // 2
    top = min(max(0, round(im.height * FOCUS[name] - h / 2)), im.height - h)
    return im.crop((0, top, w, top + h))


for name, asset in NAMES.items():
    src = app / 'ios' / 'TennisID' / 'Resources' / 'Assets.xcassets' / f'{asset}.imageset' / f'{asset}.jpg'
    hires = hires_dir / f'{name}.jpg'
    if name in HIRES and hires.exists():
        im = Image.open(hires).convert('RGB')
        x, y, bw, bh = HIRES[name]
        frame = im.crop((x, y, x + bw, y + bh))
        frame.resize((1100, round(bh * 1100 / bw)), Image.LANCZOS).save(out / f'wall-{name}.webp', 'WEBP', quality=90, method=6)
        h = im.width // 2
        top = min(max(0, round(y + bh * FOCUS[name] - h / 2)), im.height - h)
        wide = im.crop((0, top, im.width, top + h)).resize((2400, 1200), Image.LANCZOS)
        if im.width < 1600:
            wide = wide.filter(ImageFilter.GaussianBlur(0.9))
        grained(wide, 3.0).save(out / f'wall-{name}-wide.webp', 'WEBP', quality=86, method=6)
    else:
        im = Image.open(src).convert('RGB')
        phone = im.resize((1100, round(im.height * 1100 / im.width)), Image.LANCZOS) if im.width != 1100 else im
        phone.save(out / f'wall-{name}.webp', 'WEBP', quality=90, method=6)
        crop = strip(im, name)
        clean = Image.blend(crop, crop.filter(ImageFilter.MedianFilter(3)), 0.6)
        wide = clean.resize((1700, 850), Image.BICUBIC).filter(ImageFilter.GaussianBlur(0.8)).resize((2400, 1200), Image.LANCZOS)
        wide = wide.filter(ImageFilter.GaussianBlur(1.6)).filter(ImageFilter.UnsharpMask(radius=6, percent=40, threshold=2))
        grained(wide, 4.2).save(out / f'wall-{name}-wide.webp', 'WEBP', quality=86, method=6)
    print(name, (out / f'wall-{name}.webp').stat().st_size // 1024, 'КБ,', (out / f'wall-{name}-wide.webp').stat().st_size // 1024, 'КБ')
