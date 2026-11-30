"""Sakhi: one turn = her voice in, one safe spoken answer out.

Order of every turn, and why:
1. safety.check() in code. A danger sign means help, never advice.
2. A first-time mother is asked her name and how many days since delivery.
3. An open mood check, or Sakhi's own offer of one, takes the answer.
4. The model only ROUTES: which myth card, or mood / elders / other. It can
   raise a danger flag the regexes missed, never lower one.
5. Card answers are pre-written and sourced; the model writes words only for
   "other" (two general sentences) and the note to the elders.
Everything she says and every alert is kept (db.py), so the next visit opens
with her day since delivery and a follow-up, and a mood check every 3 days.
"""

import json
import os
import re
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()   # before the modules read their env

import httpx  # noqa: E402
from fastapi import FastAPI, File, Form, UploadFile  # noqa: E402
from fastapi.responses import FileResponse, StreamingResponse  # noqa: E402

from . import brain, db, mood, safety, voice  # noqa: E402

HERE = Path(__file__).parent
CARDS = json.loads((HERE / "cards.json").read_text(encoding="utf-8"))
BY_ID = {c["id"]: c for c in CARDS}
# How Sakhi names a topic when she brings it up again ("kal aapne ... poocha tha").
TOPIC = {"colostrum": "pehle peele doodh", "ghutti": "ghutti aur shahad", "less_milk": "doodh kam hone",
         "papaya": "papite", "cold_foods": "thandi cheezon", "greens_gas": "hari sabzi aur gas",
         "less_water": "paani peene", "ghee": "ghee aur laddu", "iron_tablet": "iron ki goli",
         "bath": "nahane", "bed_rest": "aaram aur chalne", "kajal": "kajal",
         "crying_nazar": "rone aur nazar", "food": "khaane"}
ASHA_NAME = os.getenv("ASHA_NAME", "Sunita didi")
ASHA_PHONE = os.getenv("ASHA_PHONE", "")
MOOD_EVERY_DAYS = 3

app = FastAPI(title="Sakhi")
sessions = {}   # ponytail: conversation-in-progress only (mood step, open offer); the rest is in db.py

MOOD_ASK = re.compile(r"haal\s*pooch|mood\s*check|mann\s*(theek|thik)\s*nahi|man\s*nahi\s*lag|udaas|ro\s*rahi"
                      r"|rona\s*aa|how\s*am\s*i|ask\s*me\s*how", re.I)
# "Saas keh rahi hai..." is her REPORTING advice; only "...ko bata do" asks for the note.
ELDERS = re.compile(r"(maa\s*ji|maaji|saas|sasu|dadi|ammaji|ghar\s*wal(on|e))\s*(ji\s*)?ko\b.{0,25}"
                    r"(bata|samjha|suna|bol|keh|note)|(tell|explain).{0,20}(mother.in.law|elders|family|maaji)", re.I)
YES = re.compile(r"^\W*(haan|ha|haa|ji|jee|ji\s*haan|theek\s*hai|thik\s*hai|poocho|puchho|zaroor|bilkul|yes|ok|okay|"
                 r"chalo|haan\s*ji)\b", re.I)
ASK_ABOUT_HER = "Namaste, main Sakhi hoon, aapki saheli. Aapka naam kya hai, aur delivery ko kitne din hue?"

ROUTER = """You route what a new mother (in the 40 days after birth, rural North India) said to her helper Sakhi.
She speaks Hindi, Hinglish or English. Myth cards (id: topic):
{cards}

Return JSON {{"danger": true|false, "intent": "card"|"mood"|"elders"|"greeting"|"other", "card": "<id>"|null}}
- danger: true if she describes a warning sign in herself or the baby: heavy bleeding, fever, foul discharge,
  severe headache or blurred vision, fits, fainting, breathlessness, chest pain, a painful swollen leg, severe
  belly pain, infected stitches, thoughts of harming herself or the baby; baby not feeding, breathing badly,
  blue, very yellow, very sleepy or limp, fits, fever.
- card: her question or her family's advice is about a card's topic (also when she asks if it is right).
  Questions about what to eat, diet, iron or "khoon badhana" -> card "food".
- mood: she says she feels sad, low, cries, cannot sleep from worry, or asks Sakhi to ask how she is.
- elders: she asks Sakhi to tell or explain something to her mother-in-law, Maaji or the family.
- greeting: only a hello.
- other: anything else."""

ABOUT_HER = """A new mother answered "What is your name, and how many days since your delivery?".
She speaks Hindi, Hinglish or English; number words count ("nau din" = 9, "ek hafta" = 7, "kal" = 1, "aaj" = 0).
Return JSON {"name": "<her first name>"|null, "days": <integer>|null}. Never guess a value she did not say."""

GENERAL = """You are Sakhi, a gentle friend to {name}, a new mother in rural North India, on day {day} after giving
birth. Reply in romanised Hinglish (Latin script only), exactly two short spoken sentences, warm and simple, no
lists, no markdown. Give only general, widely accepted health information. Never give medicine names or doses
and never diagnose; if it may need a doctor, say to ask her ASHA didi. If the question is not about her or her
baby's health, gently say you help with maa aur bacche ki sehat. JSON: {{"say": "..."}}"""

ELDER_NOTE = """Write a short voice note from Sakhi to a new mother's elders. Romanised Hinglish (Latin script),
at most three sentences, very respectful (use "aap"), start with "Maaji, pranaam." Thank them for caring for
the mother and the baby. Explain the fact below simply, as what doctors and the government health programme
advise today. Never say they are wrong or that the old way is bad. JSON: {"say": "..."}
Fact: """

THANKS = ["Achha.", "Samajh gayi.", "Theek hai.", "Hmm, shukriya."]


def nth(n):
    return {0: "aaj delivery ka din", 1: "pehla din", 2: "doosra din", 3: "teesra din", 4: "chautha din",
            6: "chhatha din"}.get(n, f"{n}va din")


def session(sid):
    return sessions.setdefault(sid, {"mood": None, "scores": [], "offer": None, "asked": False})


def card_reply(card):
    return {"kind": "card", "say": card["say"], "card": card["id"],
            "source": {"name": card["source"], "url": card["url"]}}


def raise_alert(sid, kind, said, reason, by):
    db.add_alert(sid, kind, said, reason, by)
    session(sid).update(mood=None, offer=None)


def danger(sid, kind, said, by):
    raise_alert(sid, kind, said, {"mother": "Danger sign (mother)", "baby": "Danger sign (baby)",
                                  "mind": "Thoughts of self-harm"}[kind], by)
    help_ = safety.HELP[kind]
    return {"kind": "danger", "say": help_["say"], "call": help_["call"]}


def start_mood(s):
    s.update(mood=0, scores=[], offer=None)
    return {"kind": "mood", "say": mood.START + mood.QUESTIONS[0][0], "progress": f"1 / {len(mood.QUESTIONS)}"}


def mood_step(sid, s, said):
    i = s["mood"]
    question, anchors = mood.QUESTIONS[i]
    score = brain.ask_json(mood.SCORER, f"Question: {question}\nAnchors: {anchors}\nHer answer: {said}").get("score")
    if score not in (0, 1, 2, 3):
        return {"kind": "mood", "say": "Maaf karna, main theek se samajh nahi paayi. " + question}
    if i == mood.SELF_HARM and score > 0:
        return danger(sid, "mind", said, "mood check, question 10")
    s["scores"].append(score)
    s["mood"] = i + 1
    if s["mood"] < len(mood.QUESTIONS):
        return {"kind": "mood", "say": f"{THANKS[i % len(THANKS)]} {mood.QUESTIONS[i + 1][0]}",
                "progress": f"{i + 2} / {len(mood.QUESTIONS)}"}
    total = sum(s["scores"])
    db.add_mood(sid, total)
    say, reason = mood.result(total)
    if reason:
        raise_alert(sid, "mood", said, reason, "mood check")
    s["mood"] = None
    return {"kind": "mood", "say": say, "score": total}


def about_her(sid, s, said):
    """First visit: her name and days since delivery, asked once, by voice."""
    got = brain.ask_json(ABOUT_HER, said)
    name, days = (got.get("name") or "").strip().title(), got.get("days")
    if not name and days is None:
        s["asked"] = False      # she asked something else first: answer that, ask about her later
        return None
    s.setdefault("name", None)
    s["name"] = name or s["name"]
    if isinstance(days, int) and 0 <= days <= 365:
        s["days"] = days
    if not s["name"]:
        return {"kind": "hello", "say": "Aapka naam kya hai?"}
    if s.get("days") is None:
        return {"kind": "hello", "say": f"Shukriya {s['name']}. Delivery ko kitne din hue?"}
    db.add_mother(sid, s["name"], s["days"])
    return {"kind": "hello", "say": f"Shukriya {s['name']}, aaj aapka {nth(s['days'])} hai. Mujhse kuch bhi poochho, "
                                    "jaise khaane, doodh pilane ya ghar ki kisi salah ke baare mein."}


def opener(sid):
    """What Sakhi says when she opens the app: who she is today, and a follow-up."""
    s = session(sid)
    m = db.mother(sid)
    if not m:
        s["asked"] = True
        return {"kind": "hello", "say": ASK_ABOUT_HER}
    day = f"Namaste {m['name']}, aaj aapka {nth(m['day'])} hai."
    if m["day"] > 42:
        day = f"Namaste {m['name']}, aapke chaalis din poore ho gaye, bahut badhai."
    alert = db.recent_alert(sid)
    if alert and alert["kind"] in ("mind", "mood"):   # never read her words about self-harm back to her
        return {"kind": "hello", "say": f"{day} Pichhli baar aapka mann bahut bhaari tha. Ab kaisa lag raha hai? "
                                        "Tele-MANAS 14416 hamesha khula hai, aur ASHA didi ko maine bata diya tha."}
    if alert:
        return {"kind": "hello", "say": f"{day} Pichhli baar aapne bataya tha: {alert['said']}. Ab kaisa hai? "
                                        "Agar abhi bhi wahi ho raha hai, toh ASHA didi ya 108 ko zaroor bulao."}
    past = db.moods(sid)
    last_mood_day = None
    if past:
        last_mood_day = (db.today() - db.dt.date.fromisoformat(past[-1]["at"][:10])).days
    if m["day"] >= 3 and (last_mood_day is None or last_mood_day >= MOOD_EVERY_DAYS):
        s["offer"] = "mood"
        return {"kind": "hello", "say": f"{day} Kuch din ho gaye, kya main aapka haal poochhun? Bas das chhote "
                                        "sawaal hain."}
    last = db.last_card_turn(sid)
    if last and last["card"] in TOPIC:
        return {"kind": "hello", "say": f"{day} Pichhli baar aapne {TOPIC[last['card']]} ke baare mein poocha "
                                        "tha. Aaj kya jaanna hai?"}
    return {"kind": "hello", "say": f"{day} Aaj kya jaanna hai?"}


def handle(sid, said):
    s = session(sid)
    kind = safety.check(said)
    if kind:
        return danger(sid, kind, said, "code")
    m = db.mother(sid)
    if not m and (s["asked"] or not s.get("tried")):   # typed or chip first, before any hello: try once
        s["tried"] = True
        reply = about_her(sid, s, said)
        if reply:
            return reply
    if s["mood"] is not None:
        return mood_step(sid, s, said)
    if s["offer"] == "mood":
        s["offer"] = None
        if YES.search(said):
            return start_mood(s)
    if MOOD_ASK.search(said):
        intent = {"intent": "mood"}
    elif ELDERS.search(said):
        intent = {"intent": "elders"}
    else:
        cards = "\n".join(f"{c['id']}: {c['myth']}" for c in CARDS)
        intent = brain.ask_json(ROUTER.format(cards=cards), said)
        if intent.get("danger"):
            return danger(sid, "mother", said, "model")
    what = intent.get("intent")
    if what == "card" and intent.get("card") in BY_ID:
        return card_reply(BY_ID[intent["card"]])
    if what == "mood":
        return start_mood(s)
    if what == "elders":
        last = db.last_card_turn(sid)
        if not last or last["card"] not in BY_ID:
            return {"kind": "general", "say": "Pehle mujhse koi sawaal poochho, phir main Maaji ke liye voice note "
                                              "bana dungi."}
        card = BY_ID[last["card"]]
        note = brain.ask_json(ELDER_NOTE, card["say"]).get("say", "")
        return {"kind": "elders", "say": note, "source": {"name": card["source"], "url": card["url"]}}
    if what == "greeting":
        return opener(sid)
    name, day = (m["name"], m["day"]) if m else ("the mother", "a few days")
    return {"kind": "general", "say": brain.ask_json(GENERAL.format(name=name, day=day), said).get("say", ""),
            "source": {"name": "General guidance, please confirm with your ASHA didi", "url": ""}}


def respond(sid, said):
    try:
        reply = handle(sid, said)
    except brain.NoKey as e:
        return {"heard": said, "error": f"{e}: add it to .env and restart."}
    except httpx.HTTPError as e:
        return {"heard": said, "error": f"Model call failed ({type(e).__name__}). Try again."}
    db.add_turn(sid, said, reply["kind"], reply.get("card"), reply["say"])
    return spoken(reply, heard=said)


def spoken(reply, **extra):
    """The text goes back at once; the phone fetches the voice from /api/voice while it is made."""
    h = voice.prepare(reply["say"])
    reply.update(extra, audio=f"/api/voice/{h}.mp3" if h else None)
    return reply


@app.get("/api/voice/{h}.mp3")
def voice_file(h: str):
    if p := voice.cached(h):
        return FileResponse(p, media_type="audio/mpeg")
    return StreamingResponse(voice.stream(h), media_type="audio/mpeg")


@app.post("/api/hello")
def hello(sid: str = Form("demo")):
    """Sakhi speaks first when the conversation opens."""
    return spoken(opener(sid))


@app.post("/api/turn")
def turn(audio: UploadFile = File(...), sid: str = Form("demo")):
    try:
        said = brain.transcribe(audio.file.read(), audio.filename or "speech.webm")
    except brain.NoKey as e:
        return {"error": f"{e}: add it to .env and restart."}
    except httpx.HTTPError as e:
        return {"error": f"Speech-to-text failed ({type(e).__name__}). Try again."}
    if not said:
        return {"heard": "", "kind": "silence", "say": "", "audio": None}
    print(f"[turn] {sid}: {said}", flush=True)
    return respond(sid, said)


@app.post("/api/say")
def say(text: str = Form(...), sid: str = Form("demo")):
    """Typed fallback for a phone with no mic permission, and for tests."""
    return respond(sid, text.strip())


@app.post("/api/forget")
def forget(sid: str = Form(...)):
    """Demo reset: start again as a new mother."""
    db.forget(sid)
    sessions.pop(sid, None)
    return {"ok": True}


db.seed_demo()


@app.get("/api/me")
def me(sid: str):
    """The mother's journey card: name, day of 40, mood scores."""
    m = db.mother(sid)
    return {"name": m["name"], "day": m["day"], "moods": [r["score"] for r in db.moods(sid)]} if m else {}


@app.get("/api/alerts")
def get_alerts():
    rows = db.all_alerts()
    for a in rows:
        a["day"] = (db.today() - db.dt.date.fromisoformat(a["delivered"])).days if a.get("delivered") else None
        if a["kind"] == "mind":
            a["said"] = ""   # the reason says enough; her words stay off the dashboard
    return {"asha": ASHA_NAME, "alerts": rows}


@app.get("/api/asha")
def asha():
    mothers, topics = db.overview()
    for t in topics:
        t["topic"] = BY_ID[t["card"]]["myth"] if t["card"] in BY_ID else t["card"]
    return {"asha": ASHA_NAME, "mothers": [{k: m[k] for k in ("sid", "name", "day", "moods", "open", "asked")}
                                          for m in mothers], "topics": topics, **get_alerts()}


@app.post("/api/alerts/{alert_id}/done")
def alert_done(alert_id: int):
    db.alert_done(alert_id)
    return {"ok": True}


@app.get("/api/status")
def status():
    return {"groq": bool(os.getenv("GROQ_API_KEY", "").strip()),
            "cartesia": bool(os.getenv("CARTESIA_API_KEY", "").strip() and voice.VOICE),
            "asha": ASHA_NAME, "asha_phone": ASHA_PHONE}


@app.get("/")
def index():
    return FileResponse(HERE / "static" / "index.html")
