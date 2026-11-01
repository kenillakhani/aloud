"""Side-by-side sheet: the full brand set with the cobalt dot vs. pure black & white.

    python3 scripts/brand/compare.py   → scripts/brand/out/compare.html
"""
from pathlib import Path
from mark import mark_file

INK, PAPER, COBALT = "#000000", "#ffffff", "#2F5BFF"
SMALL = dict(inner=False, dot_r=1.55, stroke_scale=1.3)
ROOT = Path(__file__).resolve().parents[2]
fonts = ROOT / "web/public/fonts"


def sheet(dot_on_white: str, dot_on_black: str) -> str:
    """The same layout as preview.html, with the dot colour per background."""
    icon = lambda size, **kw: mark_file(size, PAPER, dot_on_black, bg=INK, pad_ratio=0.16 if kw else 0.2, radius_ratio=0.225, **kw)
    lockup = lambda ink, bg, dot, size: (
        f"<div class=lock style='gap:{size*0.32}px;background:{bg};padding:{size*0.7}px {size}px'>"
        f"{mark_file(int(size*1.08), ink, dot, pad_ratio=0)}"
        f"<span style='font:600 {size}px Quicksand;letter-spacing:-0.4px;color:{ink};line-height:1'>aloud</span></div>"
    )
    return f"""
<div class=row>
  <span class=t>{mark_file(220, INK, dot_on_white, pad_ratio=0.04)}</span>
  <span class=k>{mark_file(220, PAPER, dot_on_black, pad_ratio=0.04)}</span>
  <span>{icon(220)}</span>
  <span class="t small">{icon(64, **SMALL)}{icon(32, **SMALL)}{icon(16, **SMALL)}</span>
</div>
<div class=row>{lockup(INK, PAPER, dot_on_white, 72)}{lockup(PAPER, INK, dot_on_black, 72)}</div>
<div class=row>{lockup(INK, '#f2f2f4', dot_on_white, 28)}{lockup(PAPER, INK, dot_on_black, 28)}</div>"""


html = f"""<html><head><style>
@font-face{{font-family:Quicksand;src:url('file://{fonts}/quicksand-latin.woff2');font-weight:300 700}}
body{{margin:0;background:#f2f2f4;font:600 20px Quicksand;letter-spacing:-0.4px;padding:28px;display:flex;gap:56px}}
section{{display:grid;gap:20px;align-content:start}} h2{{margin:0 0 4px;font-size:24px}}
.row{{display:flex;gap:20px;align-items:center}} .t{{background:#fff;border-radius:20px;display:inline-flex}} .k{{background:#000;border-radius:20px;display:inline-flex}}
.small{{padding:20px;gap:14px;align-items:center}} .lock{{display:flex;align-items:center;border-radius:30px}}
</style></head><body>
<section><h2>Cobalt dot</h2>{sheet(COBALT, COBALT)}</section>
<section><h2>Black &amp; white</h2>{sheet(INK, PAPER)}</section>
</body></html>"""
out = Path(__file__).parent / "out"
out.mkdir(exist_ok=True)
(out / "compare.html").write_text(html)
print(out / "compare.html")
