"""Groq: Whisper for speech in, one chat model for choosing and wording.

OpenAI-compatible HTTP, so no SDK. Every call raises NoKey when the key is
missing, and main.py turns that into "key not set" on screen.
"""

import json
import os
import re
import time

import httpx

GROQ = "https://api.groq.com/openai/v1"
STT_MODEL = os.getenv("STT_MODEL", "whisper-large-v3")
# No language is forced: Whisper detects Hindi or English per turn and Sakhi answers in it. safety.py reads both
# scripts (and romanised Hindi, which Whisper may still write for mixed speech).
# 30 Nov 2026, five routing sentences: qwen3.8-27b 5/5 in 0.86 s mean,
# gpt-oss-120b 4/5 in 1.51 s ("Maaji bolti hain ghutti do" -> elders).
LLM_MODEL = os.getenv("LLM_MODEL", "qwen/qwen3.8-27b")
# Words Whisper has never seen, spelt the way we spell them: Hindi ones in Devanagari (the prompt only steers
# spelling; the language is detected from the audio).
HINT = "Sakhi, ASHA didi, सखी, सास, माँजी, खीस, पहला दूध, पपीता, घुट्टी, ख़ून, बुख़ार, आशा दीदी, घबराहट।"
DEVANAGARI = re.compile("[\u0900-\u097f]")


class NoKey(Exception):
    pass


def _headers():
    key = os.getenv("GROQ_API_KEY", "").strip()
    if not key:
        raise NoKey("GROQ_API_KEY not set")
    return {"Authorization": f"Bearer {key}"}


def _post(url, **kw):
    """POST to Groq. On its rate limit (429) or a passing server error (5xx), wait a moment and try again, twice at
    most and never more than 8 s a wait: she is waiting for Sakhi, so after that the error goes up as before."""
    for attempt in range(3):
        r = httpx.post(url, headers=_headers(), timeout=60, **kw)
        if r.status_code != 429 and r.status_code < 500 or attempt == 2:
            break
        try:
            wait = float(r.headers.get("retry-after") or 2)
        except ValueError:
            wait = 2
        print(f"[groq] {r.status_code}, trying again in {min(wait, 8):.0f}s", flush=True)
        time.sleep(min(wait, 8))
    r.raise_for_status()
    return r


def transcribe(audio, filename="speech.webm"):
    """(her words, "hi" or "en"): the language detected from her speech. Hindi that Whisper writes in Urdu script
    is asked again as Hindi, so the danger patterns (Devanagari and Latin) can read it."""
    def ask(language=None):
        data = {"model": STT_MODEL, "prompt": HINT, "response_format": "verbose_json", "temperature": "0"}
        if language:
            data["language"] = language
        return _post(f"{GROQ}/audio/transcriptions", files={"file": (filename, audio)}, data=data).json()

    got = ask()
    heard = (got.get("language") or "").lower()
    if heard in ("urdu", "ur"):
        got, heard = ask("hi"), "hindi"
    text = (got.get("text") or "").strip()
    return text, "hi" if heard in ("hindi", "hi") or DEVANAGARI.search(text) else "en"


def ask_json(system, user):
    """One JSON object back, temperature 0."""
    r = _post(f"{GROQ}/chat/completions", json={
        "model": LLM_MODEL, "temperature": 0, "response_format": {"type": "json_object"},
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
    })
    return json.loads(r.json()["choices"][0]["message"]["content"])
