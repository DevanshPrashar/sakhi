"""Sakhi: one turn = her voice in, one safe spoken answer out.

Order of every turn, and why:
1. safety.check() in code. A danger sign means help, never advice.
2. An open mood check takes the answer (mood.py scores in code).
3. The model only ROUTES: which myth card, or mood / elders / other. It can
   raise a danger flag the regexes missed, never lower one.
4. Card answers are pre-written and sourced; the model writes words only for
   "other" (two general sentences) and the note to the elders.
"""

import base64
import json
import os
import re
import time
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()   # before the modules read their env

import httpx  # noqa: E402
from fastapi import FastAPI, File, Form, UploadFile  # noqa: E402
from fastapi.responses import FileResponse  # noqa: E402

from . import brain, mood, safety, voice  # noqa: E402

HERE = Path(__file__).parent
CARDS = json.loads((HERE / "cards.json").read_text(encoding="utf-8"))
BY_ID = {c["id"]: c for c in CARDS}
ASHA_NAME = os.getenv("ASHA_NAME", "Sunita didi")
ASHA_PHONE = os.getenv("ASHA_PHONE", "")
MOTHER = os.getenv("MOTHER_NAME", "Priya (Sitapur, day 9 after delivery)")

app = FastAPI(title="Sakhi")
sessions = {}   # ponytail: in memory, one process; a database when there is more than a demo
alerts = []     # ponytail: shown on the ASHA tab; SMS/WhatsApp to her phone is the real channel

MOOD_ASK = re.compile(r"haal\s*pooch|mood\s*check|mann\s*(theek|thik)\s*nahi|man\s*nahi\s*lag|udaas|ro\s*rahi"
                      r"|rona\s*aa|how\s*am\s*i|ask\s*me\s*how", re.I)
# "Saas keh rahi hai..." is her REPORTING advice; only "...ko bata do" asks for the note.
ELDERS = re.compile(r"(maa\s*ji|maaji|saas|sasu|dadi|ammaji|ghar\s*wal(on|e))\s*(ji\s*)?ko\b.{0,25}"
                    r"(bata|samjha|suna|bol|keh|note)|(tell|explain).{0,20}(mother.in.law|elders|family|maaji)", re.I)
GREETING = ("Namaste, main Sakhi hoon. Mujhse khaane, doodh pilane ya ghar ki kisi bhi salah ke baare mein "
            "poochho, ya bolo, mera haal poocho.")

ROUTER = """You route what a new mother (in the 40 days after birth, rural North India) said to her helper Sakhi.
She speaks Hindi, Hinglish or English. Myth cards (id: topic):
{cards}

Return JSON {{"danger": true|false, "intent": "card"|"mood"|"elders"|"greeting"|"other", "card": "<id>"|null}}
- danger: true if she describes a warning sign in herself or the baby: heavy bleeding, fever, foul discharge,
  severe headache or blurred vision, fits, fainting, breathlessness, chest pain, a painful swollen leg, severe
  belly pain, thoughts of harming herself or the baby; baby not feeding, breathing badly, blue, very yellow,
  very sleepy or limp, fits, fever.
- card: her question or her family's advice is about a card's topic (also when she asks if it is right).
  Questions about what to eat, diet, iron or "khoon badhana" -> card "food".
- mood: she says she feels sad, low, cries, cannot sleep from worry, or asks Sakhi to ask how she is.
- elders: she asks Sakhi to tell or explain something to her mother-in-law, Maaji or the family.
- greeting: only a hello.
- other: anything else."""

GENERAL = """You are Sakhi, a gentle friend to a new mother in rural North India, in the 40 days after birth.
Reply in romanised Hinglish (Latin script only), exactly two short spoken sentences, warm and simple, no lists,
no markdown. Give only general, widely accepted health information. Never give medicine names or doses and
never diagnose; if it may need a doctor, say to ask her ASHA didi. If the question is not about her or her
baby's health, gently say you help with maa aur bacche ki sehat. JSON: {"say": "..."}"""

ELDER_NOTE = """Write a short voice note from Sakhi to a new mother's elders. Romanised Hinglish (Latin script),
at most three sentences, very respectful (use "aap"), start with "Maaji, pranaam." Thank them for caring for
the mother and the baby. Explain the fact below simply, as what doctors and the government health programme
advise today. Never say they are wrong or that the old way is bad. JSON: {"say": "..."}
Fact: """

THANKS = ["Achha.", "Samajh gayi.", "Theek hai.", "Hmm, shukriya."]


def card_reply(card):
    return {"kind": "card", "say": card["say"], "source": {"name": card["source"], "url": card["url"]}}


def raise_alert(s, kind, said, reason, by):
    alerts.insert(0, {"at": time.strftime("%d %b %H:%M"), "mother": MOTHER, "kind": kind,
                      "said": said, "reason": reason, "by": by})
    s["mood"] = None


def danger(s, kind, said, by):
    raise_alert(s, kind, said, {"mother": "Danger sign (mother)", "baby": "Danger sign (baby)",
                                "mind": "Thoughts of self-harm"}[kind], by)
    help_ = safety.HELP[kind]
    return {"kind": "danger", "say": help_["say"], "call": help_["call"]}


def mood_step(s, said):
    i = s["mood"]
    question, anchors = mood.QUESTIONS[i]
    score = brain.ask_json(mood.SCORER, f"Question: {question}\nAnchors: {anchors}\nHer answer: {said}").get("score")
    if score not in (0, 1, 2, 3):
        return {"kind": "mood", "say": "Maaf karna, main theek se samajh nahi paayi. " + question}
    if i == mood.SELF_HARM and score > 0:
        return danger(s, "mind", said, "mood check, question 10")
    s["scores"].append(score)
    s["mood"] = i + 1
    if s["mood"] < len(mood.QUESTIONS):
        return {"kind": "mood", "say": f"{THANKS[i % len(THANKS)]} {mood.QUESTIONS[i + 1][0]}",
                "progress": f"{i + 2} / {len(mood.QUESTIONS)}"}
    total = sum(s["scores"])
    say, reason = mood.result(total)
    if reason:
        raise_alert(s, "mood", said, reason, "mood check")
    s["mood"] = None
    return {"kind": "mood", "say": say, "score": total}


def handle(sid, said):
    s = sessions.setdefault(sid, {"mood": None, "scores": [], "last": None})
    kind = safety.check(said)
    if kind:
        return danger(s, kind, said, "code")
    if s["mood"] is not None:
        return mood_step(s, said)
    if MOOD_ASK.search(said):
        intent = {"intent": "mood"}
    elif ELDERS.search(said):
        intent = {"intent": "elders"}
    else:
        cards = "\n".join(f"{c['id']}: {c['myth']}" for c in CARDS)
        intent = brain.ask_json(ROUTER.format(cards=cards), said)
        if intent.get("danger"):
            return danger(s, "mother", said, "model")
    what = intent.get("intent")
    if what == "card" and intent.get("card") in BY_ID:
        s["last"] = BY_ID[intent["card"]]
        return card_reply(s["last"])
    if what == "mood":
        s.update(mood=0, scores=[])
        return {"kind": "mood", "say": mood.START + mood.QUESTIONS[0][0], "progress": f"1 / {len(mood.QUESTIONS)}"}
    if what == "elders":
        if not s["last"]:
            return {"kind": "general", "say": "Pehle mujhse koi sawaal poochho, phir main Maaji ke liye voice note "
                                              "bana dungi."}
        note = brain.ask_json(ELDER_NOTE, s["last"]["say"]).get("say", "")
        return {"kind": "elders", "say": note, "source": {"name": s["last"]["source"], "url": s["last"]["url"]}}
    if what == "greeting":
        return {"kind": "general", "say": GREETING}
    return {"kind": "general", "say": brain.ask_json(GENERAL, said).get("say", ""),
            "source": {"name": "General guidance, please confirm with your ASHA didi", "url": ""}}


def respond(sid, said):
    try:
        reply = handle(sid, said)
    except brain.NoKey as e:
        return {"heard": said, "error": f"{e}: add it to .env and restart."}
    except httpx.HTTPError as e:
        return {"heard": said, "error": f"Model call failed ({type(e).__name__}). Try again."}
    audio = voice.speak(reply["say"])
    reply.update(heard=said, audio=base64.b64encode(audio).decode() if audio else None)
    return reply


@app.post("/api/turn")
def turn(audio: UploadFile = File(...), sid: str = Form("demo")):
    try:
        said = brain.transcribe(audio.file.read(), audio.filename or "speech.webm")
    except brain.NoKey as e:
        return {"error": f"{e}: add it to .env and restart."}
    except httpx.HTTPError as e:
        return {"error": f"Speech-to-text failed ({type(e).__name__}). Try again."}
    if not said:
        return {"heard": "", "kind": "general", "say": "Kuch sunai nahi diya, phir se boliye.", "audio": None}
    print(f"[turn] {sid}: {said}", flush=True)
    return respond(sid, said)


@app.post("/api/say")
def say(text: str = Form(...), sid: str = Form("demo")):
    """Typed fallback for a phone with no mic permission, and for tests."""
    return respond(sid, text.strip())


@app.get("/api/alerts")
def get_alerts():
    return {"asha": ASHA_NAME, "alerts": alerts}


@app.get("/api/status")
def status():
    return {"groq": bool(os.getenv("GROQ_API_KEY", "").strip()),
            "cartesia": bool(os.getenv("CARTESIA_API_KEY", "").strip() and voice.VOICE),
            "asha": ASHA_NAME, "asha_phone": ASHA_PHONE}


@app.get("/")
def index():
    return FileResponse(HERE / "static" / "index.html")
