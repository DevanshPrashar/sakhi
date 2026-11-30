"""Groq: Whisper for speech in, one chat model for choosing and wording.

OpenAI-compatible HTTP, so no SDK. Every call raises NoKey when the key is
missing, and main.py turns that into "key not set" on screen.
"""

import json
import os

import httpx

GROQ = "https://api.groq.com/openai/v1"
STT_MODEL = os.getenv("STT_MODEL", "whisper-large-v3")
# language=en keeps Hinglish in Latin script (measured on Qurie, Sep 2026);
# Hindi mode on the page asks for "hi" (Devanagari) per turn. safety.py reads both.
STT_LANGUAGE = os.getenv("STT_LANGUAGE", "en")
# 30 Nov 2026, five routing sentences: qwen3.8-27b 5/5 in 0.86 s mean,
# gpt-oss-120b 4/5 in 1.51 s ("Maaji bolti hain ghutti do" -> elders).
LLM_MODEL = os.getenv("LLM_MODEL", "qwen/qwen3.8-27b")
# Words Whisper has never seen, spelt the way we spell them.
HINT = "Sakhi, saas, maaji, khees, pehla doodh, papita, ghutti, khoon, bukhaar, ASHA didi, ghabrahat."
HINT_HI = "सखी, सास, माँजी, खीस, पहला दूध, पपीता, घुट्टी, ख़ून, बुख़ार, आशा दीदी, घबराहट।"


class NoKey(Exception):
    pass


def _headers():
    key = os.getenv("GROQ_API_KEY", "").strip()
    if not key:
        raise NoKey("GROQ_API_KEY not set")
    return {"Authorization": f"Bearer {key}"}


def transcribe(audio, filename="speech.webm", hindi=False):
    r = httpx.post(f"{GROQ}/audio/transcriptions", headers=_headers(), timeout=60,
                   files={"file": (filename, audio)},
                   data={"model": STT_MODEL, "language": "hi" if hindi else STT_LANGUAGE,
                         "prompt": HINT_HI if hindi else HINT,
                         "response_format": "json", "temperature": "0"})
    r.raise_for_status()
    return (r.json().get("text") or "").strip()


def ask_json(system, user):
    """One JSON object back, temperature 0."""
    r = httpx.post(f"{GROQ}/chat/completions", headers=_headers(), timeout=60, json={
        "model": LLM_MODEL, "temperature": 0, "response_format": {"type": "json_object"},
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
    })
    r.raise_for_status()
    return json.loads(r.json()["choices"][0]["message"]["content"])
