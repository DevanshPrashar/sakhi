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
with where she is since delivery and a follow-up, and a mood check: every 3 days
in the first 6 weeks, weekly to 3 months, then every 2 weeks. There is no end
date: healing, breastfeeding and postpartum depression do not stop at the 40 days
of custom, so Sakhi stays as long as the mother keeps talking to her.

Language: Hinglish in Latin script by default; Hindi mode (lang=hi from the page)
hears Devanagari and says every line in Devanagari. L(s, hinglish, hindi) picks.
Alert reasons stay in English for the ASHA.
"""

import json
import os
import re
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()   # before the modules read their env

import httpx  # noqa: E402
from fastapi import FastAPI, File, Form, UploadFile  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import FileResponse, StreamingResponse  # noqa: E402

from . import brain, db, mood, safety, voice  # noqa: E402

HERE = Path(__file__).parent
CARDS = json.loads((HERE / "cards.json").read_text(encoding="utf-8"))
BY_ID = {c["id"]: c for c in CARDS}
# How Sakhi names a topic when she brings it up again ("kal aapne ... poocha tha").
TOPIC_HI = {"colostrum": "पहले पीले दूध", "ghutti": "घुट्टी और शहद", "less_milk": "दूध कम होने",
            "papaya": "पपीते", "cold_foods": "ठंडी चीज़ों", "greens_gas": "हरी सब्ज़ी और गैस",
            "less_water": "पानी पीने", "ghee": "घी और लड्डू", "iron_tablet": "आयरन की गोली",
            "bath": "नहाने", "bed_rest": "आराम और चलने", "kajal": "काजल",
            "crying_nazar": "रोने और नज़र", "food": "खाने"}
TOPIC = {"colostrum": "pehle peele doodh", "ghutti": "ghutti aur shahad", "less_milk": "doodh kam hone",
         "papaya": "papite", "cold_foods": "thandi cheezon", "greens_gas": "hari sabzi aur gas",
         "less_water": "paani peene", "ghee": "ghee aur laddu", "iron_tablet": "iron ki goli",
         "bath": "nahane", "bed_rest": "aaram aur chalne", "kajal": "kajal",
         "crying_nazar": "rone aur nazar", "food": "khaane"}
ASHA_NAME = os.getenv("ASHA_NAME", "Sunita didi")
ASHA_PHONE = os.getenv("ASHA_PHONE", "")

app = FastAPI(title="Sakhi")
# The Expo app's web view runs on another origin (the phone app needs no CORS). Comma-separated list.
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:8081").split(","),
                   allow_methods=["*"], allow_headers=["*"])
sessions = {}   # ponytail: conversation-in-progress only (mood step, open offer); the rest is in db.py

MOOD_ASK = re.compile(r"haal\s*pooch|mood\s*check|mann\s*(theek|thik)\s*nahi|man\s*nahi\s*lag|udaas|ro\s*rahi"
                      r"|rona\s*aa|how\s*am\s*i|ask\s*me\s*how"
                      r"|हाल\s*पूछ|उदास|रो\s*रही|रोना\s*आ|मन\s*ठीक\s*नहीं|मन\s*नहीं\s*लग", re.I)
# "Saas keh rahi hai..." is her REPORTING advice; only "...ko bata do" asks for the note.
ELDERS = re.compile(r"(maa\s*ji|maaji|saas|sasu|dadi|ammaji|ghar\s*wal(on|e))\s*(ji\s*)?ko\b.{0,25}"
                    r"(bata|samjha|suna|bol|keh|note)|(tell|explain).{0,20}(mother.in.law|elders|family|maaji)"
                    r"|(माँ\s*जी|मां\s*जी|सास|सासू|दादी|अम्मा\s*जी|घर\s*वाल(ों|े))\s*(जी\s*)?को\s.{0,25}"
                    r"(बता|समझा|सुना|बोल|कह)", re.I)
YES = re.compile(r"^\W*(haan|ha|haa|ji|jee|ji\s*haan|theek\s*hai|thik\s*hai|poocho|puchho|zaroor|bilkul|yes|ok|okay|"
                 r"chalo|haan\s*ji)\b"
                 # Devanagari: \b is unreliable after a vowel sign, so "not followed by a Devanagari letter"
                 r"|^[\s,.!?।]*(हाँ|हां|जी|ठीक\s*है|पूछो|पूछिए|ज़रूर|जरूर|बिल्कुल|चलो|ओके|हा)(?![\u0900-\u097f])", re.I)
ASK_ABOUT_HER = "Namaste, main Sakhi hoon, aapki saheli. Aapka naam kya hai, aur delivery ko kitne din hue?"
ASK_ABOUT_HER_HI = "नमस्ते, मैं सखी हूँ, आपकी सहेली। आपका नाम क्या है, और डिलीवरी को कितने दिन हुए?"

ROUTER = """You route what a new mother (after giving birth, rural North India) said to her helper Sakhi.
She speaks Hindi, Hinglish or English. Myth cards (id: topic):
{cards}

Return JSON {{"danger": true|false,
"intent": "card"|"mood"|"elders"|"greeting"|"thanks"|"about"|"other"|"off_topic", "card": "<id>"|null}}
If an earlier part of the conversation is given, use it only to understand what she means now ("aur kitna?",
"uske baare mein", "aur kya?"); route what she says NOW.
- danger: true if what she says NOW describes a warning sign in herself or the baby: heavy bleeding, fever, foul discharge,
  severe headache or blurred vision, fits, fainting, breathlessness, chest pain, a painful swollen leg, severe
  belly pain, infected stitches, thoughts of harming herself or the baby; baby not feeding, breathing badly,
  blue, very yellow, very sleepy or limp, fits, fever.
- card: her question or her family's advice is about a card's topic (also when she asks if it is right).
  Questions about what to eat, diet, iron or "khoon badhana" -> card "food".
- mood: she says she feels sad, low, cries, cannot sleep from worry, or asks Sakhi to ask how she is.
- elders: she asks Sakhi to tell or explain something to her mother-in-law, Maaji or the family.
- greeting: only a hello.
- thanks: only thanks, ok, or goodbye.
- about: she asks about Sakhi herself: who or what Sakhi is, Sakhi's name, what Sakhi can do, whether Sakhi is a
  doctor or a real person, or how to use Sakhi. This is never off_topic.
- other: a question about Sakhi's subject that no card covers: her own body, healing, food, rest, periods, family
  planning or mood after childbirth; breastfeeding; her baby's health, feeding, sleep, growth, vaccines or care.
- off_topic: anything outside that subject: other people's health, general knowledge, news, politics, money,
  jobs, studies, recipes, cricket, films, jokes, tech, or asking Sakhi to write or do something else."""

ABOUT_HER = """A new mother answered "What is your name, and how many days since your delivery?".
She speaks Hindi, Hinglish or English; number words count ("nau din" = 9, "ek hafta" = 7, "kal" = 1, "aaj" = 0,
"teen hafte" = 21, "do mahine" = 60, "dedh mahina" = 45, "chhe mahine" = 180; in Devanagari too: "नौ दिन" = 9,
"दो महीने" = 60).
Return JSON {"name": "<her first name>"|null, "days": <integer>|null}. Never guess a value she did not say."""

GENERAL = """You are Sakhi, a gentle friend to {name}, a new mother in rural North India, on day {day} after giving
birth. Reply in {script}, exactly two short spoken sentences, warm and simple, no
lists, no markdown. Give only general, widely accepted health information. Never give medicine names or doses
and never diagnose; if it may need a doctor, say to ask her ASHA didi.
Answer ONLY about her own health after childbirth or her baby's health and care. If the question is about anything
else, do not answer it: return {{"in_scope": false, "say": null}}.
If an earlier part of the conversation is given, use it to understand a follow-up, and answer only what she asks now.
Otherwise JSON: {{"in_scope": true, "say": "..."}}"""

# Said, in code, to anything outside her and her baby's health. No model writes an answer to those.
OFF_TOPIC = ("Main sirf aapki aur aapke bacche ki sehat ke baare mein baat karti hoon, jaise khaana, doodh pilana, "
             "aaram ya mann ki baat. Inme se kuch bhi poochhna ho toh zaroor poochho.")
OFF_TOPIC_HI = ("मैं सिर्फ़ आपकी और आपके बच्चे की सेहत के बारे में बात करती हूँ, जैसे खाना, दूध पिलाना, आराम या "
                "मन की बात। इनमें से कुछ भी पूछना हो तो ज़रूर पूछो।")

# Who Sakhi is, said in code when she asks. Asking about Sakhi is not off-topic: no "only health" line here.
ABOUT_RE = re.compile(r"\b(who|what)\s+(are|r)\s+(you|u)\b|\byour\s+name\b|what\s+can\s+you\s+do|are\s+you\s+(a\s+)?"
                      r"(doctor|real|human|person|robot|bot|ai)\b|\b(aap|tum)\s*(hai\s*)?kaun\b|\bkaun\s*ho\b"
                      r"|(aap|tum)\s*kya\s*kar\s*sakti|(aap|tum)\s*doctor\s*ho"
                      r"|(आप|तुम)\s*कौन|कौन\s*हो|(आप|तुम)\s*क्या\s*कर\s*सकती|(आप|तुम)\s*डॉक्टर\s*हो", re.I)
ABOUT = ("Main Sakhi hoon, aapki saheli. Aap mujhse apni aur apne bacche ki sehat, khaane, doodh pilane, ghar ki "
         "salah ya mann ki kisi bhi baat ke baare mein poochh sakti ho. Main doctor nahi hoon, par zaroorat ho toh "
         "ASHA didi aur 108 tak pahunchaungi.")
ABOUT_HI = ("मैं सखी हूँ, आपकी सहेली। आप मुझसे अपनी और अपने बच्चे की सेहत, खाने, दूध पिलाने, घर की सलाह या मन "
            "की किसी भी बात के बारे में पूछ सकती हो। मैं डॉक्टर नहीं हूँ, पर ज़रूरत हो तो आशा दीदी और 108 तक "
            "पहुँचाऊँगी।")
# Until she has said her name and days, every answer ends by asking again, so the question is never lost.
ASK_AGAIN = "Ab bataiye, aapka naam kya hai, aur delivery ko kitne din hue?"
ASK_AGAIN_HI = "अब बताइए, आपका नाम क्या है, और डिलीवरी को कितने दिन हुए?"

ELDER_NOTE = """Write a short voice note from Sakhi to a new mother's elders. Write in {script},
at most three sentences, very respectful (use "aap"), start with "{greet}" Thank them for caring for
the mother and the baby. Explain the fact below simply, as what doctors and the government health programme
advise today. Never say they are wrong or that the old way is bad. JSON: {{"say": "..."}}
Fact: """
SCRIPT = {"hinglish": "romanised Hinglish (Latin script only)",
          "hi": "simple everyday spoken Hindi in Devanagari script only (no Latin letters)"}

THANKS = ["Achha.", "Samajh gayi.", "Theek hai.", "Hmm, shukriya."]
THANKS_HI = ["अच्छा।", "समझ गई।", "ठीक है।", "हम्म, शुक्रिया।"]


def nth(n, hi=False):
    if hi:
        return {0: "आज डिलीवरी का दिन", 1: "पहला दिन", 2: "दूसरा दिन", 3: "तीसरा दिन", 4: "चौथा दिन",
                6: "छठा दिन"}.get(n, f"{n}वाँ दिन")
    return {0: "aaj delivery ka din", 1: "pehla din", 2: "doosra din", 3: "teesra din", 4: "chautha din",
            6: "chhatha din"}.get(n, f"{n}va din")


def since(day, hi=False):
    """Where she is, spoken: her day for the first six weeks, then weeks, then months, then years."""
    if day <= 42:
        return f"आज आपका {nth(day, hi)} है" if hi else f"aaj aapka {nth(day)} hai"
    n, unit, unit_hi = ((day // 7, "hafte", "हफ़्ते") if day < 91 else (day // 30, "mahine", "महीने") if day < 730
                        else (day // 365, "saal", "साल"))
    return f"डिलीवरी को {n} {unit_hi} हो गए" if hi else f"delivery ko {n} {unit} ho gaye"


def L(s, hinglish, hindi):
    """The line in the language she chose on the page."""
    return hindi if s.get("lang") == "hi" else hinglish


def mood_every(day):
    """Days between mood checks. They never stop: postpartum depression can start months after birth."""
    return 3 if day <= 42 else 7 if day < 91 else 14


def mood_due(sid, day):
    """A mood check is offered from day 3, then every mood_every(day) days. The greeting and Ghar both ask this."""
    past = db.moods(sid)
    if day < 3:
        return False
    if not past:
        return True
    return (db.today() - db.dt.date.fromisoformat(past[-1]["at"][:10])).days >= mood_every(day)


# ASHA home visits after a delivery (the home-based newborn care schedule), by day since delivery.
VISIT_DAYS = (3, 7, 14, 21, 28, 42)


def session(sid):
    return sessions.setdefault(sid, {"mood": None, "scores": [], "offer": None, "asked": False, "lang": "hinglish"})


def card_reply(s, card):
    return {"kind": "card", "say": L(s, card["say"], card["say_hi"]), "card": card["id"],
            "source": {"name": card["source"], "url": card["url"]}}


def raise_alert(sid, kind, said, reason, by):
    db.add_alert(sid, kind, said, reason, by)
    session(sid).update(mood=None, offer=None)


def danger(sid, kind, said, by):
    raise_alert(sid, kind, said, {"mother": "Danger sign (mother)", "baby": "Danger sign (baby)",
                                  "mind": "Thoughts of self-harm"}[kind], by)
    help_, s = safety.HELP[kind], session(sid)
    return {"kind": "danger", "say": L(s, help_["say"], help_["say_hi"]), "call": L(s, help_["call"], help_["call_hi"])}


def question(s, i):
    return L(s, mood.QUESTIONS[i][0], mood.QUESTIONS_HI[i])


def start_mood(s):
    s.update(mood=0, scores=[], offer=None)
    return {"kind": "mood", "say": L(s, mood.START, mood.START_HI) + question(s, 0),
            "progress": f"1 / {len(mood.QUESTIONS)}"}


def mood_step(sid, s, said):
    i = s["mood"]
    asked, anchors = mood.QUESTIONS[i]
    score = brain.ask_json(mood.SCORER, f"Question: {asked}\nAnchors: {anchors}\nHer answer: {said}").get("score")
    if score not in (0, 1, 2, 3):
        return {"kind": "mood", "say": L(s, "Maaf karna, main theek se samajh nahi paayi. ",
                                         "माफ़ करना, मैं ठीक से समझ नहीं पाई। ") + question(s, i)}
    if i == mood.SELF_HARM and score > 0:
        return danger(sid, "mind", said, "mood check, question 10")
    s["scores"].append(score)
    s["mood"] = i + 1
    if s["mood"] < len(mood.QUESTIONS):
        return {"kind": "mood", "say": f"{L(s, THANKS, THANKS_HI)[i % len(THANKS)]} {question(s, i + 1)}",
                "progress": f"{i + 2} / {len(mood.QUESTIONS)}"}
    total = sum(s["scores"])
    db.add_mood(sid, total)
    say, reason = mood.result(total, s["lang"] == "hi")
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
    if isinstance(days, int) and days >= 0:
        s["days"] = days
    if not s["name"]:
        return {"kind": "hello", "say": L(s, "Aapka naam kya hai?", "आपका नाम क्या है?")}
    if s.get("days") is None:
        return {"kind": "hello", "say": L(s, f"Shukriya {s['name']}. Delivery ko kitne din hue?",
                                          f"शुक्रिया {s['name']}। डिलीवरी को कितने दिन हुए?")}
    db.add_mother(sid, s["name"], s["days"])
    return {"kind": "hello", "say": L(
        s, f"Shukriya {s['name']}, {since(s['days'])}. Mujhse kuch bhi poochho, jaise khaane, doodh pilane ya ghar "
           "ki kisi salah ke baare mein.",
        f"शुक्रिया {s['name']}, {since(s['days'], True)}। मुझसे कुछ भी पूछो, जैसे खाने, दूध पिलाने या घर की किसी "
        "सलाह के बारे में।")}


def opener(sid):
    """What Sakhi says when she opens the app: who she is today, and a follow-up."""
    s = session(sid)
    m = db.mother(sid)
    if not m:
        s["asked"] = True
        return {"kind": "hello", "say": L(s, ASK_ABOUT_HER, ASK_ABOUT_HER_HI)}
    day = L(s, f"Namaste {m['name']}, {since(m['day'])}.", f"नमस्ते {m['name']}, {since(m['day'], True)}।")
    alert = db.recent_alert(sid)
    if alert and alert["kind"] in ("mind", "mood"):   # never read her words about self-harm back to her
        return {"kind": "hello", "say": day + L(
            s, " Pichhli baar aapka mann bahut bhaari tha. Ab kaisa lag raha hai? Tele-MANAS 14416 hamesha khula "
               "hai, aur ASHA didi ko maine bata diya tha.",
            " पिछली बार आपका मन बहुत भारी था। अब कैसा लग रहा है? टेली-मानस 14416 हमेशा खुला है, और आशा दीदी को "
            "मैंने बता दिया था।")}
    if alert and alert["kind"] == "sos":   # she pressed SOS: there are no words of hers to read back
        return {"kind": "hello", "say": day + L(
            s, " Pichhli baar aapne madad ka button dabaya tha. Ab kaisa hai? Agar abhi bhi theek nahi lag raha, toh "
               "ASHA didi ya 108 ko zaroor bulao.",
            " पिछली बार आपने मदद का बटन दबाया था। अब कैसा है? अगर अभी भी ठीक नहीं लग रहा, तो आशा दीदी या 108 को "
            "ज़रूर बुलाओ।")}
    if alert:
        return {"kind": "hello", "say": day + L(
            s, f" Pichhli baar aapne bataya tha: {alert['said']}. Ab kaisa hai? Agar abhi bhi wahi ho raha hai, toh "
               "ASHA didi ya 108 ko zaroor bulao.",
            f" पिछली बार आपने बताया था: {alert['said']}। अब कैसा है? अगर अभी भी वही हो रहा है, तो आशा दीदी या 108 "
            "को ज़रूर बुलाओ।")}
    if mood_due(sid, m["day"]):
        s["offer"] = "mood"
        return {"kind": "hello", "say": day + L(s, " Kuch din ho gaye, kya main aapka haal poochhun? Bas das "
                                                   "chhote sawaal hain.",
                                                " कुछ दिन हो गए, क्या मैं आपका हाल पूछूँ? बस दस छोटे सवाल हैं।")}
    last = db.last_card_turn(sid)
    if last and last["card"] in TOPIC:
        return {"kind": "hello", "say": day + L(
            s, f" Pichhli baar aapne {TOPIC[last['card']]} ke baare mein poocha tha. Aaj kya jaanna hai?",
            f" पिछली बार आपने {TOPIC_HI[last['card']]} के बारे में पूछा था। आज क्या जानना है?")}
    return {"kind": "hello", "say": day + L(s, " Aaj kya jaanna hai?", " आज क्या जानना है?")}


def handle(sid, said):
    s = session(sid)
    kind = safety.check(said)
    if kind:
        return danger(sid, kind, said, "code")
    if ABOUT_RE.search(said):
        return about(s)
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
        intent = brain.ask_json(ROUTER.format(cards=cards), with_context(sid, said))
        if intent.get("danger"):
            return danger(sid, "mother", said, "model")
    what = intent.get("intent")
    # A follow-up on the card she was just given ("aur kitna?") gets an answer, not the same card again.
    if what == "card" and intent.get("card") == just_answered_card(sid):
        what = "other"
    if what == "card" and intent.get("card") in BY_ID:
        return card_reply(s, BY_ID[intent["card"]])
    if what == "mood":
        return start_mood(s)
    if what == "elders":
        last = db.last_card_turn(sid)
        if not last or last["card"] not in BY_ID:
            return {"kind": "general", "say": L(s, "Pehle mujhse koi sawaal poochho, phir main Maaji ke liye voice "
                                                   "note bana dungi.",
                                                "पहले मुझसे कोई सवाल पूछो, फिर मैं माँजी के लिए वॉइस नोट बना दूँगी।")}
        card = BY_ID[last["card"]]
        prompt = ELDER_NOTE.format(script=SCRIPT[s["lang"]], greet=L(s, "Maaji, pranaam.", "माँजी, प्रणाम।"))
        note = brain.ask_json(prompt, card["say"]).get("say", "")
        return {"kind": "elders", "say": note, "source": {"name": card["source"], "url": card["url"]}}
    if what == "greeting":
        return opener(sid)
    if what == "about":
        return about(s)
    if what == "thanks":
        return {"kind": "general", "say": L(s, "Koi baat nahi. Aur kuch poochhna ho toh boliye.",
                                             "कोई बात नहीं। और कुछ पूछना हो तो बोलिए।")}
    if what != "other":      # off_topic, or anything the router did not name: never answered
        return off_topic(s)
    name, day = (m["name"], m["day"]) if m else ("the mother", "a few days")
    prompt = GENERAL.format(name=name, day=day, script=SCRIPT[s["lang"]])
    got = brain.ask_json(prompt, with_context(sid, said))
    if got.get("in_scope") is not True or not got.get("say"):   # the second check: when unsure, she declines
        return off_topic(s)
    return {"kind": "general", "say": got["say"],
            "source": {"name": L(s, "General guidance, please confirm with your ASHA didi",
                                 "सामान्य जानकारी, अपनी आशा दीदी से ज़रूर पूछें"), "url": ""}}


def just_answered_card(sid):
    """The card of Sakhi's last reply in this conversation, if her last reply was a card."""
    last, latest = db.last_card_turn(sid), db.recent_turns(sid, n=1)
    return last["card"] if last and latest and latest[0]["reply"] == last["reply"] else None


def with_context(sid, said):
    """Her words now, after the last few exchanges of this conversation, so a follow-up ("aur kitna?") is understood.
    Only the router and the general answer see it. The danger check in code reads her words alone."""
    rows = db.recent_turns(sid)
    if not rows:
        return said
    earlier = "\n".join(f"Mother: {r['said']}\nSakhi: {r['reply']}" for r in rows)
    return f"Earlier in this conversation:\n{earlier}\n\nNow she says: {said}"


def off_topic(s):
    return {"kind": "off_topic", "say": L(s, OFF_TOPIC, OFF_TOPIC_HI)}


def about(s):
    return {"kind": "about", "say": L(s, ABOUT, ABOUT_HI)}


def respond(sid, said):
    try:
        reply = handle(sid, said)
    except brain.NoKey as e:
        return {"heard": said, "error": f"{e}: add it to .env and restart."}
    except httpx.HTTPError as e:
        return {"heard": said, "error": f"Model call failed ({type(e).__name__}). Try again."}
    if reply["kind"] in ("about", "general", "off_topic", "card", "elders") and not db.mother(sid):
        s = session(sid)
        s["asked"] = True   # her next words are read as her name and days again
        reply["say"] += " " + L(s, ASK_AGAIN, ASK_AGAIN_HI)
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


def use_lang(sid, lang):
    """The page sends its language with every call; switching takes effect on the next line."""
    session(sid)["lang"] = "hi" if lang == "hi" else "hinglish"


@app.post("/api/hello")
def hello(sid: str = Form("demo"), lang: str = Form("hinglish")):
    """Sakhi speaks first when the conversation opens."""
    use_lang(sid, lang)
    return spoken(opener(sid))


@app.post("/api/turn")
def turn(audio: UploadFile = File(...), sid: str = Form("demo"), lang: str = Form("hinglish")):
    use_lang(sid, lang)
    try:
        said = brain.transcribe(audio.file.read(), audio.filename or "speech.webm", lang == "hi")
    except brain.NoKey as e:
        return {"error": f"{e}: add it to .env and restart."}
    except httpx.HTTPError as e:
        return {"error": f"Speech-to-text failed ({type(e).__name__}). Try again."}
    if not said:
        return {"heard": "", "kind": "silence", "say": "", "audio": None}
    print(f"[turn] {sid}: {said}", flush=True)
    return respond(sid, said)


@app.post("/api/say")
def say(text: str = Form(...), sid: str = Form("demo"), lang: str = Form("hinglish")):
    """Typed fallback for a phone with no mic permission, and for tests."""
    use_lang(sid, lang)
    return respond(sid, text.strip())


SOS_QUIET_MINUTES = 10


@app.post("/api/sos")
def sos(sid: str = Form(...), via: str = Form("button")):
    """SOS in the app: an alert for the ASHA at once (her app rings). Pressing again within 10 minutes adds no
    second alert, so a frightened mother tapping five times sends one. `via` says what she pressed (button, 108, 112)."""
    last = db.recent_alert(sid, hours=SOS_QUIET_MINUTES / 60)
    sent = not (last and last["kind"] == "sos")
    if sent:
        raise_alert(sid, "sos", "", f"SOS pressed in the app ({via}). Call her now.", "app")
    return {"ok": True, "sent": sent, "asha": ASHA_NAME, "asha_phone": ASHA_PHONE}


@app.post("/api/forget")
def forget(sid: str = Form(...)):
    """Demo reset: start again as a new mother."""
    db.forget(sid)
    sessions.pop(sid, None)
    return {"ok": True}


db.seed_demo()


@app.get("/api/history")
def history(sid: str):
    """Mere sawaal: what she asked and Sakhi's answer, newest first. A card asked twice shows once (the latest)."""
    m = db.mother(sid)
    delivered = db.dt.date.fromisoformat(m["delivered"]) if m else None
    items, seen = [], set()
    for t in db.answers(sid):
        if t["card"]:
            if t["card"] in seen:
                continue
            seen.add(t["card"])
        card = BY_ID.get(t["card"]) if t["card"] else None
        h = voice.prepare(t["reply"])   # replay: a line said before is on disk, so it costs nothing
        items.append({
            "id": t["id"], "at": t["at"], "said": t["said"], "say": t["reply"], "kind": t["kind"], "card": t["card"],
            "day": (db.dt.date.fromisoformat(t["at"][:10]) - delivered).days if delivered else None,
            "source": {"name": card["source"], "url": card["url"]} if card else None,
            "audio": f"/api/voice/{h}.mp3" if h else None,
        })
    return {"items": items}


@app.get("/api/me")
def me(sid: str):
    """Ghar: who she is today, her next ASHA visit, whether a mood check is due, and a tip of the day.
    {} until she has told Sakhi her name and days."""
    m = db.mother(sid)
    if not m:
        return {}
    day = m["day"]
    tip = CARDS[day % len(CARDS)]   # a different sourced card each day, never a model's words
    return {
        "name": m["name"], "day": day, "moods": [r["score"] for r in db.moods(sid)],
        "next_visit": next((d for d in VISIT_DAYS if d >= day), None),
        "mood_due": mood_due(sid, day),
        "tip": {"id": tip["id"], "say": tip["say"], "say_hi": tip["say_hi"], "source": tip["source"], "url": tip["url"]},
    }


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
