"""Cartesia: Sakhi's spoken reply as MP3, made once and kept on disk, so a line she has said once (a card, a mood
question) is never generated again. Without a key the reply still shows as text.

A new reply's voice starts the moment the reply exists (prepare), while the text goes back to the phone; the phone's
request waits for that one file (wait) and gets it whole, with its length and byte ranges. An iPhone's player asks
for a 2-byte range first and plays nothing until it knows the length: a stream made it wait for the whole clip, and
its two requests made Cartesia voice the line twice (9 Dec)."""

import hashlib
import os
import re
import threading
from pathlib import Path

import httpx

ENDPOINT = "https://api.cartesia.ai/tts/bytes"
API_VERSION = os.getenv("CARTESIA_VERSION", "2025-04-16")
MODEL = os.getenv("TTS_MODEL", "sonic-3")
VOICE = os.getenv("TTS_VOICE", "")
CACHE = Path(os.getenv("SAKHI_DB", Path(__file__).parent.parent / "data" / "sakhi.db")).parent / "tts"
DEVANAGARI = re.compile("[\u0900-\u097f]")
_text = {}  # id -> text not yet on disk; ponytail: grows with unique lines, fine for one process
_jobs = {}  # id -> set when Cartesia has finished (or failed) making it
_lock = threading.Lock()


def ready():
    return bool(os.getenv("CARTESIA_API_KEY", "").strip() and VOICE)


def prepare(text, now=True):
    """Id for the audio of this text, or None without a key. `now`: start making it at once (a new reply); a past
    line (history) is made only if it is played."""
    if not ready() or not text:
        return None
    h = hashlib.sha1(f"{MODEL}|{VOICE}|{text}".encode()).hexdigest()[:20]
    if not cached(h):
        _text[h] = text
        if now:
            start(h)
    return h


def cached(h):
    p = CACHE / f"{h}.mp3"
    return p if p.exists() else None


def start(h):
    """Make this line's voice in the background, once, however many requests ask for it."""
    with _lock:
        if h in _jobs or h not in _text or cached(h):
            return
        _jobs[h] = threading.Event()
    threading.Thread(target=_make, args=(h, _text[h]), daemon=True).start()


def wait(h, timeout=30):
    """The finished file, waiting while Cartesia makes it; None if it failed or the line is unknown."""
    start(h)
    if job := _jobs.get(h):
        job.wait(timeout)
    return cached(h)


def _make(h, text):
    # Sakhi speaks Hindi (Devanagari) or English, never Hinglish: the script says which language to voice it in.
    body = {"model_id": MODEL, "transcript": text, "voice": {"mode": "id", "id": VOICE},
            "language": "hi" if DEVANAGARI.search(text) else "en",
            "output_format": {"container": "mp3", "sample_rate": 24000, "bit_rate": 64000}}
    headers = {"X-API-Key": os.getenv("CARTESIA_API_KEY", "").strip(), "Cartesia-Version": API_VERSION}
    try:
        r = httpx.post(ENDPOINT, timeout=30, headers=headers, json=body)
        if r.status_code != 200:
            print(f"[voice] cartesia {r.status_code}: {r.text[:200]}", flush=True)
            return
        CACHE.mkdir(parents=True, exist_ok=True)
        tmp = CACHE / f"{h}.part"
        tmp.write_bytes(r.content)
        tmp.replace(CACHE / f"{h}.mp3")
        _text.pop(h, None)
    except httpx.HTTPError as e:
        print(f"[voice] cartesia failed: {e!r}", flush=True)
    finally:
        _jobs.pop(h).set()
