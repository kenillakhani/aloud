# Aloud brand

**Mark:** a thought (the dot) sends out ripples (the voice); the outer ripple becomes a lowercase "a".
Everything is concentric and built on one unit: stroke, every gap and the dot-to-ring spacing are equal,
so the mark sits in an exact square. Redrawn as pure geometry from the Recraft concept
(`source/recraft-reference.png`).

**Accent:** cobalt `#2F5BFF` — calm, clear, confident; readable on white (≈5:1) and black (≈4:1).
Used as a dot only (the mark, dot links), never as a fill or text colour. Ink is black / white.

**Wordmark:** "aloud", lowercase, Quicksand 600, −0.4px tracking. Set as live text in the app.

**Voiceprint:** the loudness envelope of the spoken word "aloud" (`voiceprint.json`, measured from
Deepgram TTS). Drives the in-session listening meter.

## Files

| File | Use |
|---|---|
| `web/public/brand/aloud-mark.svg` | Black mark, cobalt dot, transparent |
| `web/public/brand/aloud-mark-white.svg` | For black backgrounds |
| `web/public/brand/aloud-mark-mono.svg` | Single colour |
| `web/public/brand/aloud-icon.svg`, `icon-512.png` | App icon (black rounded square) |
| `web/public/brand/favicon.svg`, `favicon-32.png` | Small-size variant: no inner ring, larger dot |
| `web/public/brand/apple-touch-icon.png` | iOS home screen |
| `web/src/components/markGeometry.ts` | Same geometry for the React `AloudMark` |

## Regenerate

```bash
python3 scripts/brand/build.py        # SVGs + markGeometry.ts + out/preview.html
python3 scripts/brand/voiceprint.py   # re-measure the voiceprint (needs DEEPGRAM_API_KEY)
```

PNG icons are rendered from the SVGs in a browser (any SVG-to-PNG tool works).
