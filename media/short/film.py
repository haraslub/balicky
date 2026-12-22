"""Original Balíčky short. Run from this directory. Coordinates are in a 720 × 1280 frame."""

import subprocess
import sys
from contextlib import contextmanager
from functools import lru_cache
from math import cos, pi, sin
from pathlib import Path

import cairo
import imageio_ffmpeg as ff

HERE = Path(__file__).resolve().parent
PASS = cairo.ImageSurface.create_from_png(str(HERE / "../../docs/pickup-pass/browser.png"))
INK = "342337"
CREAM = "fff6df"
WHITE = "fffdf1"
PINK = "ff94a0"
RED = "f4504c"
TEAL = "138680"
MINT = "abe4cb"
GREEN = "10332c"
LIME = "eef5be"
GOLD = "ffbf35"
SKIN = "ffb082"
HAIR = "852f35"
BLUE = "4372cd"
BOOK = "URW Bookman"
SANS = "Quicksand"
FPS = 30
LENGTH = 28
cz = False


def tr(en, cs):
    return cs if cz else en


def clamp(x):
    return max(0, min(1, x))


def ease(x):
    u = clamp(x)
    return u * u * (3 - 2 * u)


def pop(t, span=0.42):
    u = clamp(t / span) - 1
    return max(0.0001, 1 + 2.45 * u**3 + 1.45 * u * u)


@lru_cache(None)
def rgb(h):
    return tuple(i / 255 for i in bytes.fromhex(h))


def color(h, a=1):
    c.set_source_rgba(*rgb(h), a)


@contextmanager
def at(x=0, y=0, s=1, r=0, sy=None):
    c.save()
    c.translate(x, y)
    c.rotate(r)
    c.scale(s, s if sy is None else sy)
    yield
    c.restore()


def paint(fill, edge=None, w=4):
    if fill:
        color(fill)
        c.fill_preserve()
    if edge:
        color(edge)
        c.set_line_width(w)
        c.stroke()
    else:
        c.new_path()


def rect(x, y, w, h, f, r=0, e=None, b=4):
    r = min(r, h / 2, w / 2)
    if r > 0:
        c.new_sub_path()
        for i, (a, d) in enumerate(
            [(x + w - r, y + r), (x + w - r, y + h - r), (x + r, y + h - r), (x + r, y + r)]
        ):
            c.arc(a, d, r, (i - 1) * pi / 2, i * pi / 2)
        c.close_path()
    else:
        c.rectangle(x, y, w, h)
    paint(f, e, b)


def oval(x, y, rx, ry, f, e=None, b=4):
    c.new_path()
    with at(x, y, rx, 0, max(0.01, ry)):
        c.arc(0, 0, 1, 0, pi * 2)
    paint(f, e, b)


def dot(x, y, r, f, e=None, b=4):
    oval(x, y, r, r, f, e, b)


def path(f, e, w, *pts):
    c.move_to(*pts[0])
    for p in pts[1:]:
        if len(p) == 6:
            c.curve_to(*p)
        else:
            c.line_to(*p)
    if f:
        c.close_path()
    paint(f, e, w)


def line(h, w, *pts):
    path(None, h, w, *pts)


def label(t, x, y, size, h=INK, font=SANS, limit=670, italic=False):
    c.select_font_face(
        font, cairo.FONT_SLANT_ITALIC if italic else cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD
    )
    c.set_font_size(size)
    a, b, w, d, *_ = c.text_extents(t)
    with at(x, y, min(1, limit / max(1, w))):
        color(h)
        c.move_to(-a - w / 2, -b - d / 2)
        c.show_text(t)
        c.new_path()


def star(x, y, r, h=GOLD, angle=0):
    with at(x, y, r, angle):
        path(
            h,
            None,
            0,
            (0, -1),
            (0.12, -0.27, 0.23, -0.14, 0.77, 0),
            (0.23, 0.12, 0.12, 0.27, 0, 1),
            (-0.12, 0.27, -0.23, 0.12, -0.77, 0),
            (-0.23, -0.14, -0.12, -0.27, 0, -1),
        )


def heart(x, y, s, h=RED, r=0):
    with at(x, y, s / 50, r):
        path(h, None, 0, (0, -21), (-29, -66, -93, -9, 0, 48), (93, -9, 29, -66, 0, -21))


def tick(x, y, s, h):
    line(h, s * 0.27, (x - s * 0.7, y), (x - s * 0.2, y + s * 0.5), (x + s * 0.76, y - s * 0.65))


def logo(x, y, s):
    with at(x, y, s / 64):
        rect(-32, -32, 64, 64, "0e302a", 18)
        line(
            "eff5cb",
            3,
            (-16, -9),
            (0, -18),
            (16, -9),
            (16, 10),
            (0, 19),
            (-16, 10),
            (-16, -9),
            (0, 0),
            (16, -9),
        )
        line("eff5cb", 3, (0, 0), (0, 19))
        line("eff5cb", 3, (-8, -14), (8, -5))


def box(x, y, s, r=0):
    with at(x, y, s, r):
        path("e99151", INK, 4, (-115, -55), (50, -55), (113, -76), (113, 51), (50, 78), (-115, 78))
        rect(-113, -53, 162, 129, "ffbd70")
        path("ffda95", INK, 4, (-115, -55), (50, -55), (113, -76), (-46, -76))
        line(INK, 4, (50, -55), (50, 78))
        path(
            "fff0bd",
            None,
            0,
            (-49, -54),
            (14, -75),
            (43, -75),
            (-19, -54),
            (-19, -8),
            (-34, -15),
            (-49, -8),
        )
        rect(-96, 12, 79, 47, WHITE, 4)
        for i in range(12):
            rect(-87 + 5 * i, 22, 2 + i % 3, 20, INK)
        rect(-87, 47, 49, 4, INK)
        heart(16, 26, 18, RED, -0.16)
        line("bf6a46", 4, (75, 31), (97, 22))


def coat(yellow):
    # A yellow raincoat and a striped jumper reappear later in the film.
    f = GOLD if yellow else "ff7569"
    if yellow:
        oval(0, -37, 37, 32, "ff9c25", INK, 4)
        oval(0, -36, 25, 20, CREAM)
    path(
        f,
        INK,
        4,
        (-41, 59),
        (-35, -3),
        (-53, 30),
        (-76, 17),
        (-50, -32),
        (-19, -47),
        (0, -21),
        (19, -47),
        (50, -32),
        (76, 17),
        (53, 30),
        (35, -3),
        (41, 59),
    )
    if yellow:
        line(INK, 3, (0, -21), (0, 57))
        for i in (-1, 1):
            line("d97025", 5, (i * 15, 23), (i * 30, 14))
            line(INK, 3, (i * 19, -47), (i * 23, -17), (0, -21))
        for y in (-7, 9, 25, 41):
            dot(7, y, 2.4, INK)
    else:
        for i in range(3):
            rect(-34 - i * 1.6, -14 + i * 24, 68 + i * 3.2, 10, CREAM)
        line(INK, 6, (-19, -46), (-11, -24, 11, -24, 19, -46))


def phone(x, y, r, t):
    with at(x, y, 1, r):
        rect(-44, -83, 88, 166, INK, 17)
        rect(-40, -80, 80, 155, "ad9cec", 15, INK, 3)
        rect(-34, -73, 34, 32, "7466a7", 9)
        for i, j in [(0, 0), (14, 0), (0, 13)]:
            dot(-24 + i, -64 + j, 5, INK)
        heart(1, 6, 18, CREAM, -0.14)
        for i in range(3):
            rect(22, -12 + 17 * i, 33, 18, SKIN, 10, INK, 3)


def arm(p, q, r, h, w=55):
    for col, d in [(INK, w + 8), (h, w)]:
        line(col, d, p, (*q, *q, *r))
    dot(*r, w * 0.49, SKIN, INK, 3)


def head(kind, t, mood=1, gaze=0, look=0):
    # Origin is midway between the eyes.
    mom = kind == "mum"
    man = kind == "dev"
    girl = kind == "girl"
    hair = HAIR if mom else ("492638" if man else ("ad4a30" if girl else "653338"))
    skin = "f99f70" if man else SKIN
    if mom:
        oval(-19, -39, 136, 135, hair, INK, 5)
        with at(-62, -152, 1, 0.08 * sin(4 * t)):
            oval(0, -22, 74, 63, hair, INK, 5)
            line("ba4b41", 7, (-51, -26), (-43, -58, -4, -74, 24, -56))
            line(INK, 5, (-30, -45), (-15, -60, 14, -56, 19, -34))
            path(
                RED,
                INK,
                4,
                (-60, 9),
                (-26, -13, 22, -17, 63, 0),
                (56, 22),
                (-1, 15, -26, 21, -45, 35),
            )
            for x in range(-39, 51, 21):
                dot(x, 7 - 0.09 * x, 4, WHITE)
        path(
            hair,
            INK,
            4,
            (-125, -68),
            (-132, 31, -185, 60, -124, 107),
            (-82, 143, 20, 115, 41, 95),
            (7, -58),
        )
    if girl:
        for k in (-1, 1):
            with at(k * 100, -73, 1, k * (0.22 + 0.15 * sin(t * 7))):
                oval(16 * k, -10, 52, 54, hair, INK, 5)
                line(INK, 18, (-9 * k, -30), (-15 * k, 9))
                line("ff817e", 11, (-9 * k, -30), (-15 * k, 9))
    oval(0, -40, 122, 116, hair, INK, 5)
    for k in (-1, 1):
        dot(k * 106, 13, 25, skin, INK, 4)
        line("c66051", 4, (115 * k, 6), (108 * k, -1, 100 * k, 9, 108 * k, 17))
        if mom:
            dot(k * 112, 36, 10, GOLD, INK, 3)
    path(
        skin,
        INK,
        5,
        (-104, -49),
        (-84, -125, 69, -140, 102, -49),
        (104, 7),
        (132, 111, 12, 132, -48, 102),
        (-89, 87, -113, 61, -104, -49),
    )
    if mom:
        path(
            hair,
            None,
            0,
            (-114, -74),
            (-74, -169, 85, -158, 111, -95),
            (106, -10),
            (73, -20, 52, -55, 46, -84),
            (17, -41, -67, -41, -108, -22),
        )
        line(INK, 5, (-109, -22), (-56, -48, 13, -45, 46, -84), (50, -50, 77, -19, 107, -10))
        line("bf5344", 7, (-94, -67), (-76, -93, -42, -110, -13, -108))
        line(INK, 4, (-103, -37), (-44, -51, -20, -65, -6, -82))
        line(INK, 4, (72, -106), (104, -98, 129, -69, 122, -35))
    elif man:
        path(
            hair,
            INK,
            5,
            (-111, -6),
            (-137, -38, -138, -81, -110, -96),
            (-144, -145, -76, -177, -41, -156),
            (4, -202, 46, -153, 79, -171),
            (80, -171, 104, -177, 111, -185),
            (130, -146, 117, -118, 109, -108),
            (151, -91, 127, -33, 105, -9),
            (89, -16),
            (85, -77),
            (56, -45, -16, -55, -64, -68),
            (-84, -55),
            (-93, -10),
        )
        line("834556", 7, (-82, -126), (-49, -158, 33, -106, 80, -140))
    else:
        path(
            hair,
            INK,
            5,
            (-108, -5),
            (-150, -68, -106, -133, -53, -145),
            (-42, -165, 20, -170, 48, -146),
            (116, -144, 136, -65, 107, -8),
            (84, -21),
            (74, -65),
            (44, -49),
            (42, -73),
            (2, -39, -44, -46, -70, -51),
            (-82, -20),
        )
        if not girl:
            line(INK, 6, (-15, -140), (-45, -190, -74, -181, -65, -161))
            line(INK, 6, (-10, -144), (-12, -173, 13, -193, 28, -170))
        else:
            with at(-79, -76, 1, -0.53):
                rect(-26, -7, 51, 15, GOLD, 8, INK, 3)
    blink = clamp(abs(((t + (0.25 if man else 0.78 if girl else 0)) % 3.08) - 1.48) * 12)
    for k in (-1, 1):
        x = k * 48 + 8 * gaze
        oval(k * 72, 37, 24, 13, "fb7b69")
        for d in (-1, 0, 1):
            dot(k * 70 + 9 * d, 34 + d % 2 * 4, 2.4, "c95546")
        brow = -24 - (1 - mood) * 3
        line(
            INK,
            6,
            (x - 17, brow + 9 * k * min(0, mood)),
            (x - 8, brow - 6, x + 8, brow - 6, x + 17, brow - 9 * k * min(0, mood)),
        )
        if mood > 1.12 or blink < 0.14:
            line(INK, 6, (x - 14, 6), (x - 10, -9, x + 9, -9, x + 14, 6))
        else:
            oval(x + gaze * 6, 5 + look * 6, 9, 17 * blink, INK)
            if blink > 0.65:
                dot(x + gaze * 6 + 3, look * 6, 2.8, WHITE)
            if mom or girl:
                line(
                    INK,
                    4,
                    (x + 6 * gaze + 5 * k, look * 6 - 4),
                    (x + 6 * gaze + 13 * k, look * 6 - 10),
                )
        if man:
            dot(x, 3, 36, None, INK, 6)
            line(INK, 6, (x + 36 * k, 0), (k * 105, -11))
    if man:
        line(INK, 6, (-11, 1), (0, -4), (11, 1))
    n = gaze * 13
    line("bf5742", 4, (n + 2, 11), (n - 7, 25), (n + 4, 27))
    with at(n * 0.6, 62):
        if mood > 0.6:
            path(INK, INK, 4, (-28, -7), (-8, 0, 8, 0, 28, -7), (19, 29, -18, 29, -28, -7))
            path("ff7780", None, 0, (-16, 11), (-6, 4, 9, 5, 16, 11), (7, 21, -6, 21, -16, 11))
        else:
            line(INK, 6, (-20, -8 * mood), (-10, 11 * mood, 12, 11 * mood, 20, -8 * mood))
    if mood < -0.6:
        with at(-119, -45, 1, 0.17):
            path("a6e4ff", INK, 3, (0, -30), (-8, -12, -24, 13, 0, 15), (21, 14, 9, -14, 0, -30))
            dot(-5, 5, 3, WHITE)


def mom(t, mood, mode="phone", gaze=0):
    breath = sin(t * 3) * 4
    rect(-145, 130, 290, 406 if mode != "watch" else 303, RED, 100, INK, 5)
    rect(-142, 244, 284, 261 if mode != "watch" else 170, "ff685a")
    for j in range(5 if mode != "watch" else 3):
        for i in range(-2, 3):
            with at(i * 56 + (j % 2) * 18 - 9, 228 + j * 64, 0.78, 0.2):
                for a in range(5):
                    dot(12 * sin(a * pi * 0.4), 12 * cos(a * pi * 0.4), 7, "ffb397")
                dot(0, 0, 6, "ffe191")
    path(CREAM, INK, 4, (-47, 126), (-110, 160, -73, 225, 0, 172), (75, 229, 107, 153, 47, 126))
    rect(-38, 49, 76, 121, SKIN, 36, INK, 4)
    if mode == "phone":
        tw = sin(5 * t)
        px = 70 + 9 * tw + gaze * 20
        py = 226 + breath * 2 + 9 * cos(t * 4)
        arm((118, 200), (199, 377), (px + 24, py + 34), RED, 67)
        arm((-114, 195), (-177, 373), (px - 83, py + 47), RED, 68)
        phone(px, py, 0.14 + tw * 0.08, t)
        with at(px - 72, py + 36, 1, -0.38 + tw * 0.16):
            rect(-18, -16, 82, 28, SKIN, 13, INK, 4)
            dot(-10, 6, 25, SKIN)
            line(INK, 4, (3, 6), (19, 12))
    elif mode == "watch":
        arm((-104, 200), (-178, 365), (-36, 290), RED, 67)
        arm((112, 198), (132, 338), (63, 105 + breath), RED, 65)
    else:
        for k in (-1, 1):
            arm((k * 112, 200), (k * 183, 280), (k * 229, 199 + sin(t * 5) * 10), RED, 70)
    with at(0, breath + min(0, mood) * -10, 1, 0.05 * sin(3 * t) + 0.07 * gaze):
        head("mum", t, mood, gaze, 1 if mode == "phone" else 0.2)


def child(kind, t, mood=1, gaze=0, coat_on=False, jump=0, face=True):
    girl = kind == "girl"
    h = GOLD if coat_on else ("b499ee" if girl else MINT)
    if coat_on:
        oval(0, 41, 151, 154, "f69b2e", INK, 5)
    for k in (-1, 1):
        reach = 175 - 255 * jump + 14 * sin(t * 4 + k)
        arm((k * 84, 155), (k * 135, 225 - 145 * jump), (k * 164, reach), h, 55)
        if jump > 0.6:
            for i in (-1, 0, 1):
                line(INK, 17, (k * 164, reach), (k * 164 + i * 19, reach - 34 + abs(i) * 9))
                line(SKIN, 10, (k * 164, reach), (k * 164 + i * 19, reach - 34 + abs(i) * 9))
            dot(k * 164, reach, 24, SKIN)
    rect(-106, 101, 212, 292, h, 71, INK, 5)
    if coat_on:
        line(INK, 4, (0, 110), (0, 392))
        for i in range(4):
            dot(14, 167 + i * 51, 6, INK)
        for k in (-1, 1):
            line("d57430", 8, (33 * k, 246), (75 * k, 223))
            path("ffda6f", INK, 4, (0, 122), (68 * k, 92), (85 * k, 161))
    elif girl:
        for j in range(4):
            for i in range(-1, 2):
                heart(60 * i, 167 + 59 * j, 15, CREAM, 0.08)
    else:
        for k in (-1, 1):
            rect(63 * k - 15, 110, 30, 126, BLUE, 10, INK, 4)
        rect(-97, 193, 194, 201, BLUE, 18, INK, 4)
        rect(-41, 239, 82, 65, "79a8ed", 16, INK, 4)
        for k in (-1, 1):
            dot(k * 63, 211, 8, GOLD, INK, 3)
    if face:
        kid_face(kind, t, mood, gaze)


def kid_face(kind, t, mood, gaze):
    with at(0, 5 * sin(5 * t), 1, 0.095 * sin(t * 4) + 0.07 * gaze):
        head(kind, t, mood, gaze, -0.5)


def family(t, mood, ending=False):
    hug = ease((t - 1.42) / 0.88) if ending else 0
    inward = 44 * hug

    with at(359, 595 + sin(t * 3) * 6 + hug * 35, 1.15):
        mom(t, mood, "hug" if ending else "phone", 0.3 * sin(3 * t) if ending else 0.48)
    for k in (-1, 1):
        j = (
            (1 - hug) * (0.25 + 0.75 * sin(5 * t + k) ** 2) + hug * 0.19
            if ending
            else 0.1 + 0.1 * sin(t * 4)
        )
        pos = (
            360 + (226 - inward) * k,
            895 + (0 if ending else 25 * k) - j * 46 - 65 * hug,
            0.72 if k < 0 else 0.64,
            -k * 0.1,
        )
        args = (
            "girl" if k < 0 else "boy",
            t + k * 0.4,
            1.3 if ending and (j > 0.65 or hug > 0.5) else 1,
            -k * 0.6,
        )
        with at(*pos):
            child(*args, ending and k < 0, j, False)
        if ending and hug > 0.01:
            with at(360 + k * (316 - 116 * hug), 918 + 16 * hug + 5 * sin(5 * t), k, 0.12 * k, 1):
                line(INK, 72, (64, -119), (153, -58, 101, 15, 0, 0))
                line(RED, 64, (64, -119), (153, -58, 101, 15, 0, 0))
                rect(-57, -26, 79, 51, SKIN, 25, INK, 4)
                for j in (-1, 1):
                    line(INK, 3, (-54, j * 8), (-34, j * 8))

        with at(*pos):
            kid_face(*args)


def house(t):
    rect(-200, -200, 1120, 1680, "ffdfbb")
    for i in range(-2, 12):
        rect(i * 73, -75, 4, 1320, "ffd4b1")
    # Sunlit arched window.
    rect(65, 121, 590, 908, "e5a078", 287)
    rect(55, 105, 590, 908, CREAM, 287, INK, 5)
    rect(81, 134, 538, 866, "b8e4ed", 269, INK, 4)
    dot(476, 348, 82, "fff3b7")
    for x, y in [(205, 402), (472, 501), (356, 315)]:
        with at(x + sin(t * 0.6) * 28, y):
            rect(-83, 0, 166, 35, WHITE, 19)
            dot(0, -11, 39, WHITE)
            dot(-38, 1, 25, WHITE)
    for i in range(6):
        x = 83 + 89 * i
        y = 603 + 32 * cos(i * 4)
        rect(x, y, 89, 262, ["f1a08a", "f9c278", "fae2b3"][i % 3])
        path("b7695f", None, 0, (x, y), (x + 45, y - 64), (x + 89, y))
        for a in range(2):
            rect(x + 13 + 39 * a, y + 18, 20, 37, "99697a", 6)
    rect(336, 135, 28, 767, CREAM, 6, INK, 3)
    rect(82, 487, 536, 24, CREAM, 2, INK, 3)
    for k in (-1, 1):
        with at(360 + 349 * k, 758, k, 0, 1):
            for i in range(6):
                with at(-27, 20, 1, -0.18 * i + 0.1 * sin(t * 2 + i)):
                    oval(0, -100, 32, 118, ["6eae79", "33866b", "abd389"][i % 3], INK, 3)
                    line("226054", 3, (0, 0), (0, -184))
            rect(-118, 0, 179, 156, "e88056", 22, INK, 4)


def table():
    rect(-80, 1010, 900, 450, "ffcb89", 0, INK, 6)
    for i in range(3):
        line("ec9a63", 3, (-100, 1073 + 80 * i), (860, 1073 + 80 * i))
    for i in range(20):
        x = i * 149 % 785
        y = 1042 + 52 * (i % 5)
        line("f5b072", 5, (x, y), (x + 53, y))


def listing(x, y, t, left):
    if t < 0:
        return
    with at(x, y + 6 * sin(3 * t), pop(t), (-0.10 if left else 0.1) + 0.035 * sin(2 * t)):
        rect(-100, -100, 206, 222, INK, 25)
        rect(-104, -109, 206, 222, WHITE, 25, INK, 4)
        rect(-91, -96, 180, 143, "d6f1e2" if left else "ffe2d8", 17)
        with at(0, -23, 0.94, -0.09 if left else 0.1):
            coat(left)
        label(
            tr("Bought!", "Koupeno!") if left else tr("Sold!", "Prodáno!"),
            0,
            78,
            32,
            "006e6c",
            limit=179,
        )
        dot(85, -88, 26, TEAL, INK, 4)
        tick(85, -88, 19, WHITE)


def opening(t):
    z = 1 + 0.045 * ease(t / 5)
    with at(360, 640, z), at(-360, -640):
        house(t)
        family(t, 1)
        table()
        oval(384, 1173, 307, 42, "e99661")
        box(188, 1116, 1.19, -0.06)
        box(498, 1107, 1.38, 0.05)
        with at(339, 1053, 0.85, 0.14):
            oval(0, 0, 45, 36, "f29731", INK, 5)
            oval(0, -14, 44, 31, GOLD, INK, 4)
            oval(0, -14, 25, 16, CREAM, INK, 4)
        with at(360, 96):
            rect(-206, -65, 412, 130, CREAM, 65, INK, 4)
        label("Vinted", 360, 96, 91, "006f70", BOOK, italic=True)
        listing(137, 300, t - 0.42, True)
        listing(581, 321, t - 1.95, False)
        for x, y, u in [
            (249, 405, 0.67),
            (478, 422, 2.1),
            (540, 562, 3.0),
            (160, 516, 3.5),
            (477, 530, 4),
        ]:
            d = t - u
            if 0 < d < 1.6:
                heart(
                    x + 16 * sin(4 * d),
                    y - 84 * d,
                    34 * pop(d) * ease((1.6 - d) * 3),
                    RED,
                    0.18 * sin(6 * d),
                )
        for x, y in [(104, 100), (616, 102), (90, 485), (608, 476)]:
            star(x, y, 19 + 7 * sin(6 * t + x), "f59422", t * 0.35)


def lockers(t, stress=0):
    rect(-220, -200, 1160, 1820, "afd9f2")
    color("aba0d7", stress)
    c.paint()
    for i in range(-1, 6):
        x = i * 156
        y = 310 + sin(i + 2) * 90
        rect(x, y, 156, 1110, "a1a1d1")
        path("8789be", None, 0, (x, y), (x + 78, y - 88), (x + 156, y))
        for j in range(3):
            rect(x + 19 + 45 * j, y + 16, 27, 64, "d2c2d7", 7)
    rect(-68, 416, 872, 1030, "125a59", 21, INK, 6)
    rect(-89, 387, 910, 60, "46897c", 20, INK, 6)
    for i in range(-1, 4):
        for j in range(5):
            x = i * 220 - 49
            y = 466 + j * 184
            rect(x, y, 204, 169, "90d6bb" if (i + j) % 3 else "63bca8", 12, INK, 4)
            rect(x + 156, y + 65, 22, 44, GREEN, 7)
            rect(x + 15, y + 17, 42, 16, CREAM, 5)
    if stress > 0:
        color("753d84", 0.32 * stress)
        c.paint()


CARRIERS = [
    ("DPD", "d81c48", WHITE),
    ("PPL", "2157bb", WHITE),
    ("Zásilkovna", "ed493d", WHITE),
    ("GLS", "ffce29", "1a2268"),
]


def alert(i, x, y, d, r):
    if d < 0:
        return
    n, h, f = CARRIERS[i]
    with at(
        x + 7 * sin(50 * d) * max(0, 1 - d * 2),
        y + 7 * sin(4 * d),
        pop(d, 0.29),
        r + 0.052 * cos(4 * d),
    ):
        rect(-119, -50, 252, 116, INK, 30)
        rect(-125, -58, 252, 116, WHITE, 30, INK, 5)
        rect(-111, -44, 87, 87, h, 21)
        with at(-68, -1, 0.88):
            if i == 2:
                line(
                    f,
                    6,
                    (-26, -13),
                    (0, -26),
                    (26, -13),
                    (26, 16),
                    (0, 28),
                    (-26, 16),
                    (-26, -13),
                    (0, 0),
                    (26, -13),
                )
                line(f, 6, (0, 0), (0, 28))
            else:
                label(n, 0, 1, 34, f, limit=85, italic=i == 1)
        label(n, 50, -15, 27, INK, limit=131)
        for j in range(5):
            dot(11 + j * 19, 18, 5, "968397")
        dot(110, -46, 27, RED, WHITE, 4)
        label("!", 110, -46, 34, WHITE)


def crisis(t):
    anxiety = ease((t - 0.35) / 2.3)
    shake = 2.4 * anxiety * sin(t * 31) * sin(t * 3) ** 6
    z = 1 + 0.205 * ease((t - 2.4) / 3)
    with at(360 + shake, 720, z), at(-360, -720):
        lockers(t, anxiety)
        with at(356, 727, 1.22, -0.04 * anxiety):
            mom(t, 0.44 - 1.42 * anxiety, "phone", 0.68 * cos(6 * t))
        for k in (-1, 1):
            with at(360 + 246 * k, 1050 + sin(7 * t + k) * 18, 0.68, k * 0.1):
                child(
                    "girl" if k < 0 else "boy",
                    t + k,
                    0.11,
                    -k * 0.68,
                    False,
                    0.25 + 0.18 * sin(5 * t),
                )
    for i, (x, y, r) in enumerate(
        [(172, 293, -0.12), (550, 316, 0.08), (162, 462, 0.08), (552, 484, -0.1)]
    ):
        alert(i, x, y, t - 0.26 - i * 0.65, r)
    if t > 2.42:
        for i, k in enumerate([-1, 1]):
            with at(
                360 + k * 248, 622 + i * 100, pop(t - 2.45 - i * 0.29), 0.18 * k + 0.08 * sin(7 * t)
            ):
                label("?", 0, 0, 90, WHITE, BOOK)
        for i in range(3):
            with at(578 + 21 * i, 608 - 20 * cos(i * 2), pop(t - 3.22 - 0.08 * i), 0.6 + 0.2 * i):
                path(GOLD, INK, 3, (-9, -47), (9, -47), (0, 0))
    with at(360, 125, pop(t + 0.19)):
        label(tr("Four apps.", "Čtyři aplikace."), 0, -52, 41, INK)
        label(tr("Where’s the code?", "Kde je ten kód?"), 0, 19, 66, INK, BOOK, 636)
    if t > 3.32:
        with at(360, 1195, pop(t - 3.32), -0.03):
            rect(-245, -48, 496, 108, INK, 31)
            rect(-249, -55, 496, 108, RED, 31, INK, 4)
            label(tr("Pickup by 6 pm!", "Vyzvednout do 18:00!"), 0, -4, 40, WHITE, limit=458)


def envelope(x, y, s, r=0, h=CREAM):
    with at(x, y, s, r):
        rect(-57, -37, 114, 74, h, 11, INK, 5)
        line(INK, 4, (-54, -31), (0, 9), (54, -31))
        for k in (-1, 1):
            line(INK, 4, (k * 54, 31), (k * 16, -2))
        heart(0, 7, 13, RED)


def dev(t):
    rect(-151, 120, 302, 309, BLUE, 81, INK, 5)
    oval(0, 139, 145, 67, "719ee9", INK, 5)
    path(BLUE, INK, 4, (-116, 107), (0, 199), (112, 104), (0, 246))
    for k in (-1, 1):
        line(CREAM, 7, (32 * k, 211), (40 * k, 287))
        z = sin(22 * t + k * 2) * 12
        arm((k * 121, 219), (207 * k, 316 + z), (106 * k, 345 + z), BLUE, 77)
    with at(0, 6 * sin(5 * t), 1, -0.12 + 0.05 * sin(5 * t)):
        head(
            "dev",
            t,
            1 if t < 1.6 or t > 4.15 else 0.36,
            -0.76 if t < 1.6 else -0.24,
            0 if t < 1.6 else 1,
        )


def laptop(t):
    path(
        "ada9d2",
        INK,
        6,
        (-200, 94),
        (-230, -112),
        (-227, -135, -224, -139, -202, -139),
        (200, -139),
        (222, -139, 231, -134, 228, -109),
        (199, 94),
    )
    rect(-234, 80, 467, 27, "e3d8f6", 11, INK, 5)
    with at(0, -29):
        if t < 3.32:
            label("</>", 0, 0, 77, WHITE, limit=145)
        else:
            logo(0, 0, 97 * pop(t - 3.32))
    with at(127, 19, 0.78, -0.2):
        star(0, 0, 38, GOLD)
    heart(-151, -79, 26, RED, -0.3)


def build(t):
    house(t)
    color("ffdfbb", 0.59)
    c.paint()
    table()
    with at(165, 629, 1.03, 0.04):
        mom(t, -0.85 + 1.85 * ease((t - 0.95) / 2.35), "watch", 1)
    with at(523 + 461 * (1 - ease(t / 0.72)), 586, 1.1):
        dev(t)
    with at(464 + 670 * (1 - ease((t - 0.2) / 0.69)), 973, 0.98):
        laptop(t)
    box(95, 1096, 0.91, -0.08)
    if t < 2.62:
        with at(367, 221, pop(t - 0.7) * max(0.001, 1 - ease((t - 2.37) / 0.29)), 0.025):
            path(WHITE, INK, 5, (56, 82), (149, 146), (143, 78))
            rect(-287, -104, 574, 206, WHITE, 53, INK, 5)
            path(WHITE, None, 0, (63, 91), (145, 140), (140, 91))
            label(tr("I’ll build you", "Udělám ti"), 0, -44, 55, INK, BOOK, 529)
            label(tr("an app!", "aplikaci!"), 0, 36, 66, TEAL, BOOK, 509)
    else:
        with at(360, 210, pop(t - 2.61)):
            rect(-284, -124, 568, 248, GREEN, 34, INK, 5)
            for i, h in enumerate([RED, GOLD, MINT]):
                dot(-224 + i * 25, -88, 7, h)
            for i, (txt, h) in enumerate(
                [
                    ("mail > " + tr("pickup codes", "kódy"), MINT),
                    ("    > " + tr("places", "místa"), GOLD),
                    ("    > " + tr("deadlines", "termíny"), PINK),
                ]
            ):
                count = round(clamp((t - 2.67 - i * 0.39) / 0.44) * len(txt))
                label(txt[:count], -9, -44 + i * 57, 36, h, limit=461)
            if t > 4.13:
                with at(234, 84, pop(t - 4.13)):
                    dot(0, 0, 58, "23a772", WHITE, 6)
                    tick(0, 0, 39, WHITE)
        for i, k in enumerate([-1, 1]):
            v = t - 2.73 - i * 0.37
            if v > 0:
                envelope(
                    360 + k * (270 - 100 * ease(v)), 379 + sin(v * 4) * 15, 0.66 * pop(v), k * 0.2
                )


def product(t):
    rect(0, 0, 720, 1280, GREEN)
    z = ease((t - 3.06) / 1.18)
    for i in range(3):
        dot(360, 705, 580 - 112 * i + 15 * sin(3 * t + i), ["16433b", "1a5246", "22614e"][i])
    with at(360, 124 - 28 * z, pop(t + 0.23)):
        label("Balíčky", 0, 0, 93, LIME, BOOK)
        label(
            tr("All your pickup codes in one place.", "Všechny kódy na jednom místě."),
            0,
            99,
            36,
            WHITE,
            limit=645,
        )
    for j in range(8):
        x = [80, 635, 65, 652, 54, 625, 82, 646][j]
        y = 321 + j * 117
        star(x, y, 21 + 9 * sin(4 * t + j), GOLD if j % 2 else LIME, t * 0.44 + j)
    # Full synthetic demo pass, then push in on the code.
    s = 0.99 + z * 0.48
    with at(
        360, 732 + 970 * (1 - ease(t / 0.74)) + 152 * z, s, 0.055 * sin(t * 3) * max(0, 1 - t / 2)
    ):
        rect(-219, -439, 448, 896, INK, 71)
        rect(-214, -444, 428, 888, "849991", 65, INK, 5)
        rect(-209, -439, 418, 878, "172327", 62, INK, 5)
        c.save()
        # Round the phone screen.
        for i, (a, b) in enumerate([(147, -374), (147, 374), (-147, 374), (-147, -374)]):
            c.arc(a, b, 48, (i - 1) * pi / 2, i * pi / 2)
        c.close_path()
        c.clip()
        c.set_source_surface(PASS, -195, -422)
        c.paint()
        c.restore()
        if t > 2.42:
            rect(-167, -57, 334, 89, None, 18, "f79d24", 5 * pop(t - 2.42))
    for j in range(4):
        k = 1 if j % 2 else -1
        u = (t - 0.18 - j * 0.4) / 1.03
        if 0 < u < 1:
            envelope(
                360 + k * (448 - 293 * ease(u)),
                345 + j * 169 + 165 * u - 83 * sin(u * pi),
                0.82 * max(0.001, 1 - ease((u - 0.61) / 0.39)),
                k * (0.51 - u),
                [WHITE, GOLD, PINK, MINT][j],
            )
    if t > 3.32:
        with at(360, 1144, pop(t - 3.32)):
            rect(-269, -46, 538, 92, GOLD, 46, INK, 4)
            label(tr("From delivery emails", "Z e-mailů od dopravců"), 0, -3, 34, INK, limit=401)


def pickup(t):
    rect(0, 0, 720, 1280, "9fdfd2")
    for j in range(-1, 5):
        rect(-12, j * 366, 756, 354, "438f80", 18, INK, 6)
        for k in (-1, 1):
            rect(360 + k * 296 - 101, j * 366 + 14, 202, 327, "7cc5ac", 15, INK, 5)
    rect(66, 81, 588, 285, GREEN, 43, INK, 7)
    rect(92, 105, 536, 235, LIME, 29)
    label(tr("Pickup code", "Kód pro vyzvednutí"), 360, 165, 36, GREEN)
    for i, q in enumerate("482619"):
        d = t - 0.12 - i * 0.161
        x = 162 + i * 79
        if d < 0:
            rect(x - 22, 279, 44, 6, "84ae94")
        else:
            with at(x, 258, pop(d, 0.22)):
                label(q, 0, 0, 86, GREEN, "DejaVu Sans")
    rect(65, 403, 590, 511, "293542", 18, INK, 8)
    path("515261", None, 0, (67, 905), (144, 795), (585, 795), (652, 906))
    v = ease((t - 1.22) / 0.54)
    with at(360, 705, 1.57 + 0.56 * ease((t - 1.72) / 1)):
        box(0, 0, 1)
    # Left-hinged door with foreshortening.
    a = v * 1.95
    x = 69 + 582 * cos(a)
    d = 77 * sin(a)
    path(
        "99dcbf" if a < pi / 2 else "4e9a87",
        INK,
        7,
        (69, 407),
        (x, 407 - d),
        (x, 910 + d),
        (69, 910),
    )
    if a < 1.53:
        with at(69, 658, cos(a), 0, 1 + 0.28 * v):
            rect(485, -40, 41, 97, GREEN, 12)
            rect(493, -26, 25, 30, RED if t < 1.14 else "89ff73", 8)
            rect(39, -207, 94, 49, CREAM, 7)
            label("12", 87, -182, 37, GREEN)
            for i in range(4):
                rect(40 + i * 22, 133, 10, 57, "498571", 5)
    if t > 1.3:
        for i in range(8):
            b = 2 * pi * i / 8
            star(
                360 + cos(b) * 278,
                692 + sin(b) * 221,
                pop(t - 1.3 - i * 0.06) * (28 + 6 * sin(8 * t + i)),
                GOLD,
                t * 0.7,
            )
    with at(360, 1051, pop(t - 1.1)):
        dot(0, 0, 79, GREEN, WHITE, 6)
        tick(0, 0, 55, LIME)


def finale(t):
    house(t)
    color("ffda95", 0.18)
    c.paint()
    family(t, 1.26 if t > 1.25 else 1, True)
    if t > 2:
        heart(360, 332 + 6 * sin(4 * t), 49 * pop(t - 2), RED, 0.1 * sin(4 * t))
    table()
    box(365, 1128, 1.24, 0.035)
    for j in range(10):
        u = (t - 0.35 - j * 0.28) / 1.7
        if 0 < u < 1:
            k = (-1) ** j
            heart(
                360 + k * (126 + 150 * u + 15 * sin(4 * t + j)),
                740 - 385 * u,
                max(0.001, 43 * sin(u * pi)),
                RED if j % 3 else "fb7895",
                k * 0.31,
            )
    for x, y in [(60, 336), (663, 467), (542, 603), (111, 549), (565, 1046), (175, 1120)]:
        star(x, y, 21 + 10 * sin(t * 4 + x), WHITE, t * 0.6)
    with at(360, 159, pop(t + 0.06)):
        rect(-313, -94, 626, 212, GREEN, 62, INK, 5)
        logo(-199, -3, 88)
        label("Balíčky", 44, -13, 82, LIME, BOOK, 350)
        label(tr("More time for hugs.", "Víc času na objímání."), 0, 67, 36, WHITE, limit=549)


def draw(t):
    starts = [0, 5, 10.5, 15.5, 20.5, 23.5]
    shots = [opening, crisis, build, product, pickup, finale]
    i = max(j for j, x in enumerate(starts) if x <= t)
    shots[i](t - starts[i])
    for n, start in enumerate(starts[1:]):
        u = (t - start + 0.245) / 0.49
        if 0 < u < 1:
            h = [GOLD, "ff9c8b", LIME, MINT, GOLD][n]
            with at(360, 640, 1, -0.24):
                x = -1700 + 2640 * ease(u)
                rect(x - 55, -920, 1510, 1840, INK, 72)
                rect(x - 29, -920, 1460, 1840, h, 64)
                if n == 2:
                    logo(x + 701, 0, 200)
                else:
                    star(x + 701, 0, 126, CREAM)


def render(t, w):
    global c
    s = cairo.ImageSurface(cairo.FORMAT_RGB24, w, w * 16 // 9)
    c = cairo.Context(s)
    c.scale(w / 720, w / 720)
    c.set_line_cap(cairo.LINE_CAP_ROUND)
    c.set_line_join(cairo.LINE_JOIN_ROUND)
    draw(t)
    s.flush()
    return s


def sheet():
    from PIL import Image

    out = Image.new("RGB", (4 * 288, 3 * 512))
    for i, t in enumerate([0.25, 1.55, 3.8, 6.6, 9, 12.3, 14.7, 17, 19.7, 21.5, 22.94, 25.9]):
        s = render(t, 576)
        img = Image.frombuffer("RGB", (576, 1024), s.get_data(), "raw", "BGRX", 0, 1)
        out.paste(img.resize((288, 512)), (i % 4 * 288, i // 4 * 512))
    out.save("proof-cs.png" if cz else "proof-en.png")


if __name__ == "__main__" and "proof" in sys.argv:
    cz = "cs" in sys.argv
    sheet()


def encode(lang):
    global cz
    cz = lang == "cs"
    width = 1080
    cmd = [
        ff.get_ffmpeg_exe(),
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "bgra",
        "-s",
        "1080x1920",
        "-r",
        str(FPS),
        "-i",
        "-",
        "-i",
        "score.wav",
        "-filter_threads",
        "2",
        "-vf",
        "scale=out_color_matrix=bt709,format=yuv420p",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-threads",
        "3",
        "-crf",
        "18",
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        "-metadata",
        "title=Balíčky • " + tr("More time for hugs", "Víc času na objímání"),
        "balicky-" + lang + ".mp4",
    ]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as encoder:
        for i in range(LENGTH * FPS):
            surface = render(i / FPS, width)
            encoder.stdin.write(surface.get_data())
        encoder.stdin.close()
        if encoder.wait():
            raise RuntimeError("Encoding failed")


if __name__ == "__main__" and "proof" not in sys.argv:
    for language in sys.argv[1:] or ["en", "cs"]:
        encode(language)
