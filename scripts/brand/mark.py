"""The Aloud mark, built from one unit so every stroke and gap is equal.

Concept: a thought (the dot) sends out ripples (the voice); the outer ripple
becomes a lowercase "a". Everything is concentric. With stroke = 1 unit:

    dot radius 0.75 · gap 1 · inner ring · gap 1 · outer ring
    inner arc centreline r = 2.25, opening ±40° to the right (toward the stem)
    outer arc centreline r = 4.25, from the angle that leaves exactly 1 unit
      of clear space before the stem, round the bottom/left/top into the stem
    stem bottom aligns with the outer ring's bottom edge

The mark's bounds are therefore an exact 9.5 × 9.5 square around the centre.
"""
import math

S = 1.0                       # stroke
R_DOT = 0.75
R_IN = R_DOT + S + S / 2      # 2.25
R_OUT = R_IN + S / 2 + S + S / 2  # 4.25
GAP_DEG = 40                  # inner opening half-angle
EXTENT = R_OUT + S / 2        # 4.75 → bounds are ±EXTENT on both axes


def outer_start_deg() -> float:
    # clear gap of 1 stroke between the tail cap and the stem
    return math.degrees(math.acos(1 - 2 * S / R_OUT))


def mark_svg(unit: float, cx: float, cy: float, ink: str, dot: str, stroke_scale: float = 1.0, inner: bool = True, dot_r: float = R_DOT) -> str:
    """SVG elements for the mark centred at (cx, cy); `unit` = stroke width in px.

    The small-size variant drops the inner ring and enlarges the dot so the
    "a" + dot still reads at 16px."""
    s = unit * stroke_scale
    pt = lambda r, deg: (cx + r * unit * math.cos(math.radians(deg)), cy + r * unit * math.sin(math.radians(deg)))
    a0 = outer_start_deg()
    ox0, oy0 = pt(R_OUT, a0)
    ox1, oy1 = pt(R_OUT, 0)
    stem_end_y = cy + R_OUT * unit
    ix0, iy0 = pt(R_IN, GAP_DEG)
    ix1, iy1 = pt(R_IN, 360 - GAP_DEG)
    ro, ri = R_OUT * unit, R_IN * unit
    f = lambda v: f"{v:.2f}"
    outer = f'M{f(ox0)} {f(oy0)} A{f(ro)} {f(ro)} 0 1 1 {f(ox1)} {f(oy1)} L{f(ox1)} {f(stem_end_y)}'
    inner_ring = inner
    inner = f'M{f(ix0)} {f(iy0)} A{f(ri)} {f(ri)} 0 1 1 {f(ix1)} {f(iy1)}'
    common = f'fill="none" stroke="{ink}" stroke-width="{f(s)}" stroke-linecap="round" stroke-linejoin="round"'
    return (
        f'<path d="{outer}" {common}/>'
        + (f'<path d="{inner}" {common}/>' if inner_ring else "")
        + f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(dot_r * unit)}" fill="{dot}"/>'
    )


def mark_file(size: int, ink: str, dot: str, bg: str | None = None, pad_ratio: float = 0.14, radius_ratio: float = 0.0, stroke_scale: float = 1.0, inner: bool = True, dot_r: float = R_DOT) -> str:
    unit = size * (1 - 2 * pad_ratio) / (2 * EXTENT)
    c = size / 2
    bgel = f'<rect width="{size}" height="{size}" rx="{size * radius_ratio:.2f}" fill="{bg}"/>' if bg else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" width="{size}" height="{size}">{bgel}{mark_svg(unit, c, c, ink, dot, stroke_scale, inner, dot_r)}</svg>'
