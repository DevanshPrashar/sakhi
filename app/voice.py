"""Cartesia: Sakhi's spoken reply as MP3, streamed to the phone as it is made
and kept on disk, so a line she has said once (a card, a mood question) is
never generated again. Without a key the reply still shows as text."""

import hashlib
import os
import re
from pathlib import Path

import httpx

ENDPOINT = "https://api.cartesia.ai/tts/bytes"
API_VERSION = os.getenv("CARTESIA_VERSION", "2025-04-16")
MODEL = os.getenv("TTS_MODEL", "sonic-3")
VOICE = os.getenv("TTS_VOICE", "")
CACHE = Path(os.getenv("SAKHI_DB", Path(__file__).parent.parent / "data" / "sakhi.db")).parent / "tts"
DEVANAGARI = re.compile("[\u0900-\u097f]")
_text = {}  # id -> text not yet on disk; ponytail: grows with unique lines, fine for one process


def ready():
    return bool(os.getenv("CARTESIA_API_KEY", "").strip() and VOICE)


def prepare(text):
    """Id for the audio of this text, or None without a key."""
    if not ready() or not text:
        return None
    h = hashlib.sha1(f"{MODEL}|{VOICE}|{text}".encode()).hexdigest()[:20]
    if not (CACHE / f"{h}.mp3").exists():
        _text[h] = text
    return h


def cached(h):
    p = CACHE / f"{h}.mp3"
    return p if p.exists() else None


def stream(h):
    """Yield MP3 bytes as Cartesia makes them; save the file once complete."""
    text = _text.get(h)
    if text is None:
        return
    # Romanised Hinglish: Cartesia reads that as "hi" with en-IN normalisation
    # (their guide); sent as "en" the Hindi words are mangled. Devanagari (Hindi
    # mode) is plain "hi".
    body = {"model_id": MODEL, "transcript": text, "voice": {"mode": "id", "id": VOICE}, "language": "hi",
            "output_format": {"container": "mp3", "sample_rate": 24000, "bit_rate": 64000}}
    if not DEVANAGARI.search(text):
        body["normalization"] = "en-IN"
    headers = {"X-API-Key": os.getenv("CARTESIA_API_KEY", "").strip(), "Cartesia-Version": API_VERSION}
    data = bytearray()
    with httpx.stream("POST", ENDPOINT, timeout=30, headers=headers, json=body) as r:
        if r.status_code != 200:
            print(f"[voice] cartesia {r.status_code}: {r.read()[:200]}", flush=True)
            return
        for chunk in r.iter_bytes():
            data += chunk
            yield chunk
    CACHE.mkdir(parents=True, exist_ok=True)
    tmp = CACHE / f"{h}.part"
    tmp.write_bytes(data)
    tmp.replace(CACHE / f"{h}.mp3")
    _text.pop(h, None)
