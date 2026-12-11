"""Cartesia: Sakhi's spoken reply as MP3, made once and kept on disk, so a line she has said once (a card, a mood
question) is never generated again. Without a key the reply still shows as text.

A new reply's voice starts the moment the reply exists (prepare), while the text goes back to the phone; the phone's
request waits for that one file (wait) and gets it whole, with its length and byte ranges. An iPhone's player asks
for a 2-byte range first and plays nothing until it knows the length: a stream made it wait for the whole clip, and
its two requests made Cartesia voice the line twice (9 Dec)."""

import hashlib
import json
import os
import re
import threading
from pathlib import Path

import httpx

ENDPOINT = "https://api.cartesia.ai/tts/bytes"
API_VERSION = os.getenv("CARTESIA_VERSION", "2025-04-16")
# 11 Dec, by ear (Divya): Sonic 3.6 with the line made speakable (below) said Hindi best; 3.6 alone read
# "Tele-MANAS" as an English word, Sonic 3 said "Aarav" as "Aaraf" and 14416 in groups.
MODEL = os.getenv("TTS_MODEL", "sonic-3.6")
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
    h = hashlib.sha1(f"{MODEL}|{VOICE}|{SPEAK_V}|{text}".encode()).hexdigest()[:20]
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


# What Cartesia hears, not what she reads (the screen keeps the line as written). In a Hindi line: a name or an
# English word in Latin letters is written in Devanagari (Priya -> प्रिया), an abbreviation is said letter by
# letter in Hindi (WHO -> डब्ल्यू एच ओ), a helpline digit by digit (14416 -> एक चार चार एक छह), "6–7" as "6 से 7".
# Short numbers stay digits: Sonic reads them in Hindi itself. Change a rule: bump SPEAK_V, so lines are voiced again.
SPEAK_V = 1
DIGITS = {"hi": "शून्य एक दो तीन चार पाँच छह सात आठ नौ".split(),
          "en": "zero one two three four five six seven eight nine".split()}
LETTERS = dict(zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "ए बी सी डी ई एफ जी एच आई जे के एल एम एन ओ पी क्यू आर एस टी यू वी "
                                                  "डब्ल्यू एक्स वाई ज़ेड".split()))
SAY_HI = {"Tele-MANAS": "टेली-मानस", "MoHFW": "स्वास्थ्य मंत्रालय", "ASHA": "आशा", "Sakhi": "सखी", "didi": "दीदी",
          "kcal": "कैलोरी", "kg": "किलो", "C-section": "सी-सेक्शन"}
SAY_EN = {"Tele-MANAS": "Tele-Manas"}
LATIN = re.compile(r"[A-Za-z][A-Za-z'’]*(?:-[A-Za-z]+)*")
DEVA_ONLY = re.compile(r"[\u0900-\u097f]+(?:[ -][\u0900-\u097f]+)*")
XLIT_FILE = CACHE.parent / "xlit.json"   # Latin word -> Devanagari, asked once
XLIT = """Write each word in Devanagari the way a Hindi speaker in India says it. Names as Indians write them in
Hindi (Priya -> प्रिया, Aarav -> आरव, Lakshmi -> लक्ष्मी, Farzana -> फ़रज़ाना); English words as they are said in
India (formula -> फ़ॉर्मूला, scan -> स्कैन). Return JSON {"words": {"<the word as given>": "<Devanagari>"}}."""
_xl = None


def _digits(m, lang):
    words = " ".join(DIGITS[lang][int(d)] for d in m.group())
    return f", {words}," if lang == "hi" else words


def xlit(words):
    """Devanagari for these Latin words: kept on disk, new ones asked once of the fast model (5 s at most, so her
    voice never waits long). A word it can't give stays as it is: Sonic 3.6 says Indian names well enough."""
    global _xl
    with _lock:
        if _xl is None:
            _xl = json.loads(XLIT_FILE.read_text(encoding="utf-8")) if XLIT_FILE.exists() else {}
        new = [w for w in dict.fromkeys(words) if w not in _xl]
    if new:
        from . import brain   # here, not at the top: brain reads its env after main loads .env
        try:
            r = httpx.post(f"{brain.GROQ}/chat/completions", headers=brain._headers(), timeout=5, json={
                "model": brain.LLM_MODEL, "temperature": 0, "response_format": {"type": "json_object"},
                "messages": [{"role": "system", "content": XLIT}, {"role": "user", "content": json.dumps(new)}]})
            r.raise_for_status()
            got = json.loads(r.json()["choices"][0]["message"]["content"]).get("words") or {}
        except (httpx.HTTPError, ValueError, KeyError, AttributeError) as e:
            print(f"[voice] names not written in Hindi this time: {e!r}", flush=True)
            got = {}
        with _lock:
            for w in new:
                v = got.get(w)
                if isinstance(v, str) and DEVA_ONLY.fullmatch(v.strip()):
                    _xl[w] = v.strip()
            XLIT_FILE.parent.mkdir(parents=True, exist_ok=True)
            XLIT_FILE.write_text(json.dumps(_xl, ensure_ascii=False, indent=1), encoding="utf-8")
    return {w: _xl[w] for w in words if w in _xl}


def speakable(text, names=xlit):
    """The line as Cartesia should hear it (see SAY_HI above). `names`: Latin words -> Devanagari (tests pass a dict's get)."""
    if not DEVANAGARI.search(text):
        for k, v in SAY_EN.items():
            text = text.replace(k, v)
        return re.sub(r"\d{4,}", lambda m: _digits(m, "en"), text)
    text = re.sub(r"(\d)\s*°\s*C\b", r"\1 डिग्री", text)
    text = re.sub(r"(\d)\s*[–-]\s*(\d)", r"\1 से \2", text)
    text = re.sub(r"\d{4,}", lambda m: _digits(m, "hi"), text)
    for k, v in SAY_HI.items():
        text = re.sub(rf"(?<![A-Za-z]){re.escape(k)}(?![A-Za-z])", v, text)
    # abbreviations (and "B" of B12, "A" of vitamin A): each letter, as said in Hindi
    text = re.sub(r"(?<![A-Za-z])[A-Z]{1,6}(?![a-z])", lambda m: " ".join(LETTERS[ch] for ch in m.group()), text)
    rest = LATIN.findall(text)
    if rest:
        known = names(rest)
        text = LATIN.sub(lambda m: known.get(m.group(), m.group()), text)
    text = re.sub(r"\s+,", ",", text)
    text = re.sub(r",\s*([,।.!?:;])", r"\1", text)   # the pause commas around a number, beside other punctuation
    text = re.sub(r"(^|[।.!?:;]\s*),\s*", r"\1", text)
    return re.sub(r"\s{2,}", " ", text).strip()


def _make(h, text):
    # Sakhi speaks Hindi (Devanagari) or English, never Hinglish: the script says which language to voice it in.
    body = {"model_id": MODEL, "transcript": speakable(text), "voice": {"mode": "id", "id": VOICE},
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
