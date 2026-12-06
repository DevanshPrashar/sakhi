"""Groq: Whisper for speech in, one chat model for choosing and wording.

OpenAI-compatible HTTP, so no SDK. Every call raises NoKey when the key is
missing, and main.py turns that into "key not set" on screen.
"""

import json
import os
import re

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


def transcribe(audio, filename="speech.webm"):
    """(her words, "hi" or "en"): the language detected from her speech. Hindi that Whisper writes in Urdu script
    is asked again as Hindi, so the danger patterns (Devanagari and Latin) can read it."""
    def ask(language=None):
        data = {"model": STT_MODEL, "prompt": HINT, "response_format": "verbose_json", "temperature": "0"}
        if language:
            data["language"] = language
        r = httpx.post(f"{GROQ}/audio/transcriptions", headers=_headers(), timeout=60,
                       files={"file": (filename, audio)}, data=data)
        r.raise_for_status()
        return r.json()

    got = ask()
    heard = (got.get("language") or "").lower()
    if heard in ("urdu", "ur"):
        got, heard = ask("hi"), "hindi"
    text = (got.get("text") or "").strip()
    return text, "hi" if heard in ("hindi", "hi") or DEVANAGARI.search(text) else "en"


def ask_json(system, user):
    """One JSON object back, temperature 0."""
    r = httpx.post(f"{GROQ}/chat/completions", headers=_headers(), timeout=60, json={
        "model": LLM_MODEL, "temperature": 0, "response_format": {"type": "json_object"},
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
    })
    r.raise_for_status()
    return json.loads(r.json()["choices"][0]["message"]["content"])
