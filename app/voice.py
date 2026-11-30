"""Cartesia: Sakhi's spoken reply as MP3. Returns None without a key, so the
reply still shows as text."""

import os

import httpx

ENDPOINT = "https://api.cartesia.ai/tts/bytes"
API_VERSION = os.getenv("CARTESIA_VERSION", "2025-04-16")
MODEL = os.getenv("TTS_MODEL", "sonic-3")
VOICE = os.getenv("TTS_VOICE", "")


def speak(text):
    key = os.getenv("CARTESIA_API_KEY", "").strip()
    if not key or not VOICE or not text:
        return None
    # Replies are romanised Hinglish: Cartesia reads that as "hi" with en-IN
    # normalisation (their guide); sent as "en" the Hindi words are mangled.
    r = httpx.post(ENDPOINT, timeout=30, headers={"X-API-Key": key, "Cartesia-Version": API_VERSION},
                   json={"model_id": MODEL, "transcript": text, "voice": {"mode": "id", "id": VOICE},
                         "language": "hi", "normalization": "en-IN",
                         "output_format": {"container": "mp3", "sample_rate": 24000, "bit_rate": 128000}})
    if r.status_code != 200:
        print(f"[voice] cartesia {r.status_code}: {r.text[:200]}", flush=True)
        return None
    return r.content
