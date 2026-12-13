"""Whisper for speech in, chat models for choosing and wording: Groq first, OpenRouter as its backup.

OpenAI-compatible HTTP, so no SDK. Every call raises NoKey when no key is set,
and main.py turns that into "key not set" on screen.
"""

import json
import os
import re
import time

import httpx

GROQ = "https://api.groq.com/openai/v1"
# Two companies serve the same open models (11 Dec, before the finale: Groq's 200,000 tokens a model a day ran out
# after a day of evals). Groq first: the fastest, and what every eval ran on. OpenRouter next, with the same model
# ids, which itself moves a busy model to another host. One company's limit or outage never stops Sakhi.
# LLM_PROVIDERS sets the order ("openrouter,groq" makes OpenRouter first); a provider without a key is skipped.
PROVIDERS = {"groq": (GROQ, "GROQ_API_KEY"), "openrouter": ("https://openrouter.ai/api/v1", "OPENROUTER_API_KEY")}
OR_NAME = {"whisper-large-v3": "openai/whisper-large-v3", "whisper-large-v3-turbo": "openai/whisper-large-v3-turbo"}
# On OpenRouter: only hosts that honour JSON mode and the reasoning setting, and none that keep or train on her words.
OR_ROUTE = {"provider": {"require_parameters": True, "data_collection": "deny"}}
STT_MODEL = os.getenv("STT_MODEL", "whisper-large-v3")
# No language is forced: Whisper detects Hindi or English per turn and Sakhi answers in it. safety.py reads both
# scripts (and romanised Hindi, which Whisper may still write for mixed speech).
# 30 Nov 2026, five routing sentences: qwen3.8-27b 5/5 in 0.86 s mean,
# gpt-oss-120b 4/5 in 1.51 s ("Maaji bolti hain ghutti do" -> elders).
LLM_MODEL = os.getenv("LLM_MODEL", "qwen/qwen3.8-27b")
# Words Whisper has never seen, spelt the way we spell them: Hindi ones in Devanagari (the prompt only steers
# spelling; the language is detected from the audio).
HINT = ("Sakhi, ASHA didi, feeds, weeing and pooing, nappy, roti, dal, सखी, सास, माँजी, खीस, पहला दूध, पपीता, "
        "घुट्टी, ख़ून, बुख़ार, आशा दीदी, घबराहट।")   # words she says often, so a noisy room mishears them less
DEVANAGARI = re.compile("[\u0900-\u097f]")
URDU = re.compile("[\u0600-\u06ff]")


class NoKey(Exception):
    pass


def _headers(provider="groq"):
    key = os.getenv(PROVIDERS[provider][1], "").strip()
    if not key:
        raise NoKey(f"{PROVIDERS[provider][1]} not set")
    return {"Authorization": f"Bearer {key}"}


def providers():
    """The providers to ask, in order, that have a key."""
    order = [p.strip() for p in os.getenv("LLM_PROVIDERS", "groq,openrouter").split(",")]
    have = [p for p in dict.fromkeys(order) if p in PROVIDERS and os.getenv(PROVIDERS[p][1], "").strip()]
    if not have:
        raise NoKey("GROQ_API_KEY not set")
    return have


def _post(path, provider="groq", tries=3, **kw):
    """POST to a provider. On its rate limit (429) or a passing server error (5xx), wait a moment and try again,
    twice at most and never more than 8 s a wait: she is waiting for Sakhi, so after that the error goes up."""
    for attempt in range(tries):
        r = httpx.post(PROVIDERS[provider][0] + path, headers=_headers(provider), timeout=60, **kw)
        if r.status_code != 429 and r.status_code < 500 or attempt == tries - 1 or _daily(r):
            break
        try:
            wait = float(r.headers.get("retry-after") or 2)
        except ValueError:
            wait = 2
        print(f"[{provider}] {r.status_code}, trying again in {min(wait, 8):.0f}s", flush=True)
        time.sleep(min(wait, 8))
    r.raise_for_status()
    return r


def transcribe(audio, filename="speech.webm"):
    """(her words, "hi" or "en"): the language detected from her speech. Hindi that Whisper writes in Urdu script
    is asked again as Hindi, so the danger patterns (Devanagari and Latin) can read it."""
    def ask(language=None):
        chain = providers()
        for i, p in enumerate(chain):
            data = {"model": OR_NAME.get(STT_MODEL, STT_MODEL) if p == "openrouter" else STT_MODEL, "prompt": HINT,
                    "response_format": "verbose_json", "temperature": "0"}
            if language:
                data["language"] = language
            last = i == len(chain) - 1
            try:
                return _post("/audio/transcriptions", p, tries=3 if last else 1,
                             files={"file": (filename, audio)}, data=data).json()
            except httpx.HTTPStatusError as e:
                if not _retryable(e) or last:
                    raise
                print(f"[{p}] whisper: {e.response.status_code}, asking {chain[i + 1]}", flush=True)

    got = ask()
    heard = (got.get("language") or "").lower()
    # a host that gives no language back: Urdu script still means Hindi heard
    if heard in ("urdu", "ur") or (not heard and URDU.search(got.get("text") or "")):
        got, heard = ask("hi"), "hindi"
    text = heard_words(got)
    return text, "hi" if heard in ("hindi", "hi") or DEVANAGARI.search(text) else "en"


# Whisper invents words from noise (13 Dec: "Thank you for watching!", and a Hindi sentence said twice over, which Sakhi
# answered). Its own rule for silence: a piece likely silent (no_speech_prob > 0.6) and unsure (avg_logprob < -1).
STOCK = re.compile(r"^\W*(thank\s*you\s*(so\s*much\s*)?for\s*watching|thanks\s*for\s*watching|please\s*subscribe|"
                   r"like\s*and\s*subscribe|subtitles?\s*by.*|सब्सक्राइब.*)\W*$", re.I)


def heard_words(got):
    """Her words from Whisper's verbose_json, without the pieces Whisper itself thinks were silence, or a stock phrase."""
    segs = got.get("segments")
    if segs:
        text = " ".join(x.get("text", "").strip() for x in segs
                        if not (x.get("no_speech_prob", 0) > 0.6 and x.get("avg_logprob", 0) < -1)).strip()
    else:
        text = (got.get("text") or "").strip()
    return "" if STOCK.match(text) or not re.search(r"\w", text) else text   # "." alone: nothing said


# Groq limits each model separately (8 Dec, our tier: 8,000 tokens a minute, 1,000 calls a day, per model). On a
# 429 the same question goes to the other model at once, so she is never left waiting on a limit.
FALLBACK = os.getenv("LLM_FALLBACK", "openai/gpt-oss-120b")
LAST_RESORT = os.getenv("LLM_LAST_RESORT", "openai/gpt-oss-20b")   # a third limit of its own, when both are spent


def _daily(r):
    """A model's limit for the day (11 Dec: 200,000 tokens a model, spent by a day of evals): Groq says "try again
    in 5 minutes", so a wait of seconds never helps. That model is skipped at once, with no second round."""
    return r.status_code == 429 and "per day" in r.text


def _retryable(e):
    """A rate limit, a passing server error, or a model that wrote prose instead of the JSON asked for (11 Dec eval:
    "copper-T vs copper tea" came back as markdown, a 400 json_validate_failed): the next model may do better."""
    r = e.response
    return r.status_code == 429 or r.status_code >= 500 or (r.status_code == 400 and "json_validate_failed" in r.text)


def _round(chain, body, final):
    """Ask each (provider, model) of the chain in turn, the next at once if one can't answer; the last of a final
    round retries."""
    for i, (p, m) in enumerate(chain):
        last = i == len(chain) - 1
        try:
            return _post("/chat/completions", p, tries=3 if last and final else 1, json=body(p, m))
        except httpx.HTTPStatusError as e:
            if not _retryable(e) or last:
                raise
            why = " (its limit for today)" if _daily(e.response) else ""
            print(f"[{p}] {m}: {e.response.status_code}{why}, asking {chain[i + 1][0]} {chain[i + 1][1]}", flush=True)


def ask_json(system, user, model=None):
    """One JSON object back, temperature 0."""
    model = model or LLM_MODEL
    models = [m for m in dict.fromkeys([model, FALLBACK, LLM_MODEL, LAST_RESORT]) if m]
    chain = [(p, m) for p in providers() for m in models]   # every Groq model, then the same ones on OpenRouter
    body = lambda p, m: {   # noqa: E731
        "model": m, "temperature": 0, "response_format": {"type": "json_object"},
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        # 8 Dec: at "low", gpt-oss heard "कॉपर टी" as copper tea and named three drugs; "medium" got both right.
        **({"reasoning_effort": "medium"} if m.startswith("openai/gpt-oss") else {}),
        **(OR_ROUTE if p == "openrouter" else {}),
    }
    # every model busy at once (11 Dec eval: 5 of 134 answers were "please ask again"): one more round after a pause
    rounds = [chain, chain]
    for n, round_ in enumerate(rounds):
        try:
            r = _round(round_, body, final=n == len(rounds) - 1)
            break
        except httpx.HTTPStatusError as e:
            if not _retryable(e) or n == len(rounds) - 1 or _daily(e.response):
                raise
            try:   # Groq says when a minute's limit frees up; wait that long (at most 15 s), then one more round
                wait = min(float(e.response.headers.get("retry-after") or 6), 15)
            except ValueError:
                wait = 6
            print(f"[llm] every model busy, one more round in {wait:.0f}s", flush=True)
            time.sleep(wait)
    return json.loads(r.json()["choices"][0]["message"]["content"])
