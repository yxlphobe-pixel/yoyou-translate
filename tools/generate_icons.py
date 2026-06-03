from __future__ import annotations

import math
import os
import struct
import zlib


OUTPUT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "icons")
SIZES = [16, 32, 48, 128]


def main() -> None:
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    for size in SIZES:
      pixels = render_icon(size)
      write_png(os.path.join(OUTPUT_DIR, f"icon{size}.png"), size, size, pixels)


def render_icon(size: int) -> bytes:
    pixels = bytearray(size * size * 4)

    background = (14, 165, 233, 255)
    white = (255, 255, 255, 255)
    soft_white = (255, 255, 255, 214)
    line_blue = (14, 165, 233, 255)

    def set_pixel(x: int, y: int, color: tuple[int, int, int, int]) -> None:
        if 0 <= x < size and 0 <= y < size:
            idx = (y * size + x) * 4
            pixels[idx : idx + 4] = bytes(color)

    def blend_pixel(x: int, y: int, color: tuple[int, int, int, int], alpha: float = 1.0) -> None:
        if not (0 <= x < size and 0 <= y < size):
            return

        idx = (y * size + x) * 4
        src_r, src_g, src_b, src_a = color
        src_alpha = (src_a / 255.0) * max(0.0, min(1.0, alpha))
        dst_r, dst_g, dst_b, dst_a = pixels[idx : idx + 4]
        dst_alpha = dst_a / 255.0
        out_alpha = src_alpha + dst_alpha * (1 - src_alpha)
        if out_alpha == 0:
            return
        out_r = int((src_r * src_alpha + dst_r * dst_alpha * (1 - src_alpha)) / out_alpha)
        out_g = int((src_g * src_alpha + dst_g * dst_alpha * (1 - src_alpha)) / out_alpha)
        out_b = int((src_b * src_alpha + dst_b * dst_alpha * (1 - src_alpha)) / out_alpha)
        pixels[idx : idx + 4] = bytes((out_r, out_g, out_b, int(out_alpha * 255)))

    def fill_circle(cx: float, cy: float, radius: float, color: tuple[int, int, int, int]) -> None:
        x0 = max(0, int(cx - radius - 1))
        x1 = min(size - 1, int(cx + radius + 1))
        y0 = max(0, int(cy - radius - 1))
        y1 = min(size - 1, int(cy + radius + 1))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                if math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= radius:
                    set_pixel(x, y, color)

    def fill_ring(
        cx: float,
        cy: float,
        outer_radius: float,
        inner_radius: float,
        color: tuple[int, int, int, int],
    ) -> None:
        x0 = max(0, int(cx - outer_radius - 1))
        x1 = min(size - 1, int(cx + outer_radius + 1))
        y0 = max(0, int(cy - outer_radius - 1))
        y1 = min(size - 1, int(cy + outer_radius + 1))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                dist = math.hypot(x + 0.5 - cx, y + 0.5 - cy)
                if inner_radius <= dist <= outer_radius:
                    set_pixel(x, y, color)

    def fill_polygon(points: list[tuple[float, float]], color: tuple[int, int, int, int]) -> None:
        min_y = max(0, int(min(y for _, y in points)))
        max_y = min(size - 1, int(max(y for _, y in points) + 1))
        for y in range(min_y, max_y + 1):
            intersections = []
            for i, (x1, y1) in enumerate(points):
                x2, y2 = points[(i + 1) % len(points)]
                if y1 == y2:
                    continue
                if (y >= min(y1, y2)) and (y < max(y1, y2)):
                    x = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
                    intersections.append(x)
            intersections.sort()
            for i in range(0, len(intersections), 2):
                if i + 1 >= len(intersections):
                    break
                start = max(0, int(math.ceil(intersections[i])))
                end = min(size - 1, int(math.floor(intersections[i + 1])))
                for x in range(start, end + 1):
                    set_pixel(x, y, color)

    def draw_line(x1: float, y1: float, x2: float, y2: float, width: float, color: tuple[int, int, int, int]) -> None:
        half = width / 2
        x0 = max(0, int(min(x1, x2) - width - 1))
        x1b = min(size - 1, int(max(x1, x2) + width + 1))
        y0 = max(0, int(min(y1, y2) - width - 1))
        y1b = min(size - 1, int(max(y1, y2) + width + 1))
        dx = x2 - x1
        dy = y2 - y1
        length_sq = dx * dx + dy * dy or 1
        for y in range(y0, y1b + 1):
            for x in range(x0, x1b + 1):
                t = max(0.0, min(1.0, ((x - x1) * dx + (y - y1) * dy) / length_sq))
                proj_x = x1 + t * dx
                proj_y = y1 + t * dy
                dist = math.hypot(x - proj_x, y - proj_y)
                if dist <= half:
                    blend_pixel(x, y, color)

    fill_circle(size / 2, size / 2, size * 0.48, background)

    silhouette_parts = [
        (size * 0.50, size * 0.42, size * 0.19),
        (size * 0.30, size * 0.57, size * 0.13),
        (size * 0.70, size * 0.57, size * 0.13),
        (size * 0.23, size * 0.71, size * 0.11),
        (size * 0.77, size * 0.71, size * 0.11),
        (size * 0.39, size * 0.72, size * 0.14),
        (size * 0.61, size * 0.72, size * 0.14),
        (size * 0.50, size * 0.81, size * 0.10),
        (size * 0.50, size * 0.63, size * 0.16),
    ]
    for cx, cy, radius in silhouette_parts:
        fill_circle(cx, cy, radius, white)

    fill_polygon(
        [
            (size * 0.18, size * 0.38),
            (size * 0.29, size * 0.08),
            (size * 0.45, size * 0.40),
        ],
        white,
    )
    fill_polygon(
        [
            (size * 0.55, size * 0.40),
            (size * 0.71, size * 0.08),
            (size * 0.82, size * 0.38),
        ],
        white,
    )

    fill_polygon(
        [
            (size * 0.24, size * 0.36),
            (size * 0.30, size * 0.16),
            (size * 0.39, size * 0.36),
        ],
        soft_white,
    )
    fill_polygon(
        [
            (size * 0.61, size * 0.36),
            (size * 0.70, size * 0.16),
            (size * 0.76, size * 0.36),
        ],
        soft_white,
    )

    eye_r = max(1.2, size * 0.022)
    nose_r = max(2.0, size * 0.036)
    mouth_w = max(1.2, size * 0.022)
    fur_w = max(1.0, size * 0.018)

    fill_circle(size * 0.41, size * 0.52, eye_r, line_blue)
    fill_circle(size * 0.59, size * 0.52, eye_r, line_blue)
    fill_circle(size * 0.50, size * 0.63, nose_r, line_blue)

    draw_line(size * 0.50, size * 0.66, size * 0.45, size * 0.72, mouth_w, line_blue)
    draw_line(size * 0.50, size * 0.66, size * 0.55, size * 0.72, mouth_w, line_blue)
    draw_line(size * 0.36, size * 0.59, size * 0.28, size * 0.63, fur_w, line_blue)
    draw_line(size * 0.64, size * 0.59, size * 0.72, size * 0.63, fur_w, line_blue)
    draw_line(size * 0.44, size * 0.74, size * 0.40, size * 0.80, fur_w, line_blue)
    draw_line(size * 0.56, size * 0.74, size * 0.60, size * 0.80, fur_w, line_blue)

    return bytes(pixels)


def write_png(path: str, width: int, height: int, rgba: bytes) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack("!I", len(data))
            + tag
            + data
            + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        start = y * stride
        raw.extend(rgba[start : start + stride])

    png = bytearray()
    png.extend(b"\x89PNG\r\n\x1a\n")
    png.extend(chunk(b"IHDR", struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)))
    png.extend(chunk(b"IDAT", zlib.compress(bytes(raw), 9)))
    png.extend(chunk(b"IEND", b""))

    with open(path, "wb") as file:
        file.write(png)


if __name__ == "__main__":
    main()
