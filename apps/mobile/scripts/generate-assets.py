from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).resolve().parent.parent / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)

START = (0x25, 0x63, 0xEB)
END = (0x1D, 0x4E, 0xD8)
WHITE = (255, 255, 255, 255)
CAMERA = (0x93, 0xC5, 0xFD, 255)


def gradient(size: int) -> Image.Image:
    y, x = np.mgrid[0:size, 0:size]
    t = (x.astype(np.float32) + y.astype(np.float32)) / (2.0 * (size - 1))
    array = np.zeros((size, size, 3), dtype=np.uint8)
    for channel in range(3):
        array[:, :, channel] = np.round(
            START[channel] + (END[channel] - START[channel]) * t
        ).astype(np.uint8)
    return Image.fromarray(array, mode="RGB").convert("RGBA")


def squircle_mask(size: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    radius = int(size * 0.235)
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def draw_logo(draw: ImageDraw.ImageDraw, size: int, scale: float = 1.0) -> None:
    stroke = max(3, int(size * 0.045 * scale))
    phone_w = int(size * 0.42 * scale)
    phone_h = int(size * 0.60 * scale)
    left = (size - phone_w) // 2
    top = int(size * 0.18 * scale + (size * (1 - scale)) / 2)
    radius = int(size * 0.10 * scale)
    draw.rounded_rectangle(
        (left, top, left + phone_w, top + phone_h),
        radius=radius,
        outline=WHITE,
        width=stroke,
    )
    cx = size // 2
    cy = top + int(phone_h * 0.37)
    key_r = int(size * 0.08 * scale)
    draw.ellipse(
        (cx - key_r, cy - key_r, cx + key_r, cy + key_r),
        outline=WHITE,
        width=stroke,
    )
    bar_top = cy + key_r - stroke // 2
    bar_bottom = cy + key_r + int(size * 0.14 * scale)
    draw.rounded_rectangle(
        (cx - stroke // 2, bar_top, cx + stroke // 2, bar_bottom),
        radius=max(1, stroke // 2),
        fill=WHITE,
    )
    notch_w = int(size * 0.11 * scale)
    draw.rounded_rectangle(
        (cx, bar_top + int(size * 0.05 * scale), cx + notch_w, bar_top + int(size * 0.05 * scale) + stroke),
        radius=max(1, stroke // 2),
        fill=WHITE,
    )
    camera_r = max(2, int(size * 0.018 * scale))
    draw.ellipse(
        (
            left + int(phone_w * 0.18) - camera_r,
            top + int(phone_h * 0.06) - camera_r,
            left + int(phone_w * 0.18) + camera_r,
            top + int(phone_h * 0.06) + camera_r,
        ),
        fill=CAMERA,
    )


def save_icon() -> None:
    size = 1024
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    base = gradient(size)
    canvas.paste(base, (0, 0), squircle_mask(size))
    draw = ImageDraw.Draw(canvas)
    draw_logo(draw, size)
    canvas.save(ASSETS / "icon.png")
    canvas.save(ASSETS / "favicon.png")


def save_adaptive_icon() -> None:
    size = 1024
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    draw_logo(draw, size, scale=0.62)
    canvas.save(ASSETS / "adaptive-icon.png")


def font(size: int) -> ImageFont.ImageFont:
    for candidate in (
        "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/arial.ttf",
    ):
        if Path(candidate).exists():
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default()


def save_splash() -> None:
    size = 1024
    canvas = Image.new("RGBA", (size, size), (255, 255, 255, 255))
    logo_size = 360
    logo = Image.new("RGBA", (logo_size, logo_size), (0, 0, 0, 0))
    logo.paste(gradient(logo_size), (0, 0), squircle_mask(logo_size))
    draw_logo(ImageDraw.Draw(logo), logo_size)
    canvas.alpha_composite(logo, ((size - logo_size) // 2, int(size * 0.30)))
    draw = ImageDraw.Draw(canvas)
    title_font = font(58)
    tagline_font = font(26)
    title = "UjianKu"
    tagline = "Ulangan harian yang aman dan terkendali"
    title_box = draw.textbbox((0, 0), title, font=title_font)
    draw.text(
        ((size - (title_box[2] - title_box[0])) / 2, int(size * 0.62)),
        title,
        font=title_font,
        fill=(10, 10, 10, 255),
    )
    tag_box = draw.textbbox((0, 0), tagline, font=tagline_font)
    draw.text(
        ((size - (tag_box[2] - tag_box[0])) / 2, int(size * 0.70)),
        tagline,
        font=tagline_font,
        fill=(82, 82, 91, 255),
    )
    canvas.save(ASSETS / "splash.png")


if __name__ == "__main__":
    save_icon()
    save_adaptive_icon()
    save_splash()
    print(f"Assets written to {ASSETS}")
