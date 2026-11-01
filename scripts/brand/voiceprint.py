"""Measure the loudness envelope of the spoken word "aloud".

Synthesises the word with Deepgram TTS (linear16 WAV), then computes an RMS
envelope over the voiced part. The envelope is cached in voiceprint.json so the
logo can be regenerated without network access. Stdlib only.

    python3 scripts/brand/voiceprint.py            # needs DEEPGRAM_API_KEY (.env is read)
"""
import io, json, math, os, struct, urllib.request, wave
from pathlib import Path

HERE = Path(__file__).parent
VOICES = ["aura-2-thalia-en", "aura-2-apollo-en", "aura-2-helena-en", "aura-2-orion-en"]
TEXT = "Aloud."


def api_key() -> str:
    key = os.environ.get("DEEPGRAM_API_KEY", "")
    env = HERE.parent.parent / ".env"
    if not key and env.exists():
        for line in env.read_text().splitlines():
            if line.startswith("DEEPGRAM_API_KEY="):
                key = line.split("=", 1)[1].strip()
    if not key:
        raise SystemExit("DEEPGRAM_API_KEY not set")
    return key


def speak(voice: str, key: str) -> tuple[list[float], int]:
    url = f"https://api.deepgram.com/v1/speak?model={voice}&encoding=linear16&sample_rate=16000&container=wav"
    req = urllib.request.Request(url, data=json.dumps({"text": TEXT}).encode(), headers={"Authorization": f"Token {key}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = r.read()
    with wave.open(io.BytesIO(data)) as w:
        rate, n = w.getframerate(), w.getnframes()
        raw = w.readframes(n)
    samples = struct.unpack(f"<{len(raw)//2}h", raw)
    return [s / 32768 for s in samples], rate


def envelope(samples: list[float], rate: int, frame_ms: int = 10) -> list[float]:
    hop = rate * frame_ms // 1000
    env = [math.sqrt(sum(x * x for x in samples[i : i + hop]) / hop) for i in range(0, len(samples) - hop, hop)]
    peak = max(env)
    voiced = [i for i, v in enumerate(env) if v > peak * 0.06]
    return env[voiced[0] : voiced[-1] + 1]


if __name__ == "__main__":
    key = api_key()
    out = {}
    for v in VOICES:
        s, rate = speak(v, key)
        e = envelope(s, rate)
        out[v] = [round(x, 5) for x in e]
        print(f"{v}: {len(e) * 10} ms voiced")
    (HERE / "voiceprint.json").write_text(json.dumps(out))
    print("saved voiceprint.json")
