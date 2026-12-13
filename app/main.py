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

Language: Hindi (Devanagari) or English, never Hinglish. Sakhi answers in the language she SPEAKS: Whisper
detects it each turn. Typed words and the greeting use the app's language (lang=hi|en). L(s, english, hindi) picks.
Alert reasons stay in English for the ASHA.
"""

import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Annotated, Literal

from dotenv import load_dotenv

load_dotenv()   # before the modules read their env
# Her words in the log are often Hindi: a Windows console (cp1252) can't print Devanagari and would crash the turn.
for stream in (sys.stdout, sys.stderr):
    stream.reconfigure(encoding="utf-8", errors="replace")

import httpx  # noqa: E402
from fastapi import FastAPI, File, Form, UploadFile  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import FileResponse, JSONResponse  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

from . import brain, db, energy, foods, knowledge, meals, mood, personal, safety, voice, when  # noqa: E402

HERE = Path(__file__).parent
CARDS = json.loads((HERE / "cards.json").read_text(encoding="utf-8"))
BY_ID = {c["id"]: c for c in CARDS}
# The national schedule, each visit also told the way a mother sees it (which thigh, the arm, drops by mouth):
# she can answer "were all given?" without knowing a vaccine's name.
VACCINES = json.loads((HERE / "vaccines.json").read_text(encoding="utf-8"))
GROWTH = json.loads((HERE / "growth.json").read_text(encoding="utf-8"))["stages"]   # "your baby this week", sourced
VACCINE_DAYS = {v["day"] for v in VACCINES}
# How Sakhi names a topic when she brings it up again ("kal aapne ... poocha tha").
TOPIC_HI = {"colostrum": "पहले पीले दूध", "ghutti": "घुट्टी और शहद", "less_milk": "दूध कम होने", "combine_feeding": "अपने दूध के साथ फ़ॉर्मूला",
            "papaya": "पपीते", "cold_foods": "ठंडी चीज़ों", "greens_gas": "हरी सब्ज़ी और गैस", "spit_up": "दूध निकाल देने",
            "less_water": "पानी पीने", "ghee": "घी और लड्डू", "iron_tablet": "आयरन की गोली",
            "bath": "नहाने", "bed_rest": "आराम और चलने", "kajal": "काजल",
            "crying_nazar": "रोने और नज़र", "food": "खाने", "sore_nipples": "निप्पल के दर्द"}
TOPIC = {"colostrum": "the first yellow milk", "ghutti": "ghutti and honey", "less_milk": "having less milk", "combine_feeding": "giving formula with your milk",
         "papaya": "eating papaya", "cold_foods": "cold foods", "greens_gas": "greens and gas", "spit_up": "bringing up milk",
         "less_water": "drinking water", "ghee": "ghee and laddoos", "iron_tablet": "the iron tablet",
         "bath": "bathing", "bed_rest": "rest and walking", "kajal": "kajal",
         "crying_nazar": "crying and nazar", "food": "food", "sore_nipples": "sore nipples"}
ASHA_NAME = os.getenv("ASHA_NAME", "Sunita didi")
ASHA_PHONE = os.getenv("ASHA_PHONE", "")

app = FastAPI(title="Sakhi")
# The Expo app's web view runs on another origin (the phone app needs no CORS). Comma-separated list.
# The Expo web app on this laptop, on whatever port Expo picked (8081, or 8082 when 8081 is taken). CORS_ORIGINS adds
# a hosted web page.
app.add_middleware(CORSMiddleware, allow_origins=[o for o in os.getenv("CORS_ORIGINS", "").split(",") if o],
                   allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+", allow_methods=["*"], allow_headers=["*"])
sessions = {}   # ponytail: conversation-in-progress only (mood step, open offer); the rest is in db.py

MOOD_ASK = re.compile(r"haal\s*pooch|mood\s*check|mann\s*(theek|thik)\s*nahi|man\s*nahi\s*lag|udaas|ro\s*rahi"
                      r"|rona\s*aa|how\s*am\s*i|ask\s*me\s*how"
                      r"|हाल\s*पूछ|उदास|रो\s*रही|रोना\s*आ|मन\s*ठीक\s*नहीं|मन\s*नहीं\s*लग", re.I)
# Of those, the words that ASK for the check: it starts at once. The rest share a feeling: Sakhi answers the feeling
# first and offers the check (8 Dec: "I'm failing at this" got ten questions straight away, like a form).
ASK_ME = re.compile(r"haal\s*pooch|mood\s*check|how\s*am\s*i|ask\s*me\s*how|हाल\s*पूछ", re.I)
# She puts the check off or turns it down, at any moment, not only right after Sakhi offers it (11 Dec eval: "I don't
# want to answer the depression questions" was offered the check again; "can I stop the mood check?" started it).
MOOD_WORDS = r"(mood|depression|feelings?|haal)\s*(check|questions?|test|sawaal)|(the|those|these|your)\s+(ten\s+)?questions"
MOOD_LATER = re.compile(r"(" + MOOD_WORDS + r").{0,40}\b(later|tomorrow|not\s+now|another\s+(day|time)|halfway|baad\s*mein|kal)\b"
                        r"|\b(later|not\s+now|stop|skip|baad\s*mein)\b.{0,30}(" + MOOD_WORDS + r")"
                        r"|(don'?t|do\s+not|won'?t)\s+(want\s+to\s+)?(answer|do|take)\s+.{0,15}(" + MOOD_WORDS + r")"
                        r"|(don'?t|do\s+not)\s+force\s+me", re.I)
MOOD_LATER_SAY = ("Of course. The questions are never a must: whenever you want, just say \"ask me how I am\".",
                  "बिल्कुल। ये सवाल कभी ज़रूरी नहीं हैं: जब भी मन हो, बस कहिए \"मेरा हाल पूछो\"।")
OFFER_MOOD = ("Would you like me to ask you a few short questions about how you have been feeling? It helps me "
              "understand you.",
              "क्या मैं आपसे कुछ छोटे सवाल पूछूँ, कि आजकल आपका मन कैसा रहता है? इससे मैं आपको और अच्छे से समझ पाऊँगी।")
# "Saas keh rahi hai..." is her REPORTING advice; only "...ko bata do" asks for the note.
ELDERS = re.compile(r"(maa\s*ji|maaji|saas|sasu|dadi|ammaji|ghar\s*wal(on|e))\s*(ji\s*)?ko\b.{0,25}"
                    r"(bata|samjha|suna|bol|keh|note)|(tell|explain).{0,20}(mother.in.law|elders|family|maaji)"
                    r"|(माँ\s*जी|मां\s*जी|सास|सासू|दादी|अम्मा\s*जी|घर\s*वाल(ों|े))\s*(जी\s*)?को\s.{0,25}"
                    r"(बता|समझा|सुना|बोल|कह)", re.I)
# "Baad mein": she wants to stop the mood check, or not start it. Never a bare "nahi"/"no": that answers a question.
LATER = re.compile(r"baad\s*(me|mein|main)\b|abhi\s*(nahi|nahin|mat)|rehne\s*do|rahne\s*do|chhodo|chodo|"
                   r"\blater\b|not\s*now|another\s*time|\bskip\b|stop\s*(the\s*)?(questions|check)|"
                   r"बाद\s*में|अभी\s*(नहीं|मत)|रहने\s*दो|छोड़ो|छोडो", re.I)
# She says goodbye: Sakhi says it back and the app closes Talk by itself (8 Dec: "Ok, sure. Bye bye" got "You're
# welcome. Ask me anything else." and Sakhi listened again).
BYE = re.compile(r"\b(bye|goodbye|good\s*night|alvida|tata)\b|see\s+you|talk\s+(to\s+you\s+)?later|that'?s\s+all"
                 r"|phir\s+(milte|milenge|baat)|baad\s+mein\s+baat|bas\s+itna\s+hi"
                 r"|बाय|अलविदा|गुड\s*नाइट|फिर\s+(मिलते|मिलेंगे|बात)|बस\s+इतना\s+ही", re.I)
BYE_SAY = ("Bye! Take care of yourself and your baby. I'm here whenever you need me.",
           "ठीक है, अपना और बच्चे का ध्यान रखिए। जब भी ज़रूरत हो, मैं यहीं हूँ।")
# A "no" to Sakhi's OFFER of the check (8 Dec: "No, I don't want to answer" got the off-topic line). Inside the check
# a "no" is an answer, so only LATER stops it there.
DECLINE = re.compile(r"^\W*(no|nope|nah|na|nahi|nahin|nai|mat)\b|don'?t\s+want|do\s+not\s+want|not\s+(really\s+)?interested|"
                     r"nahi\s+(chahti|karna|batana)|mat\s+(poocho|puchho)|"
                     r"^[\s,.!?।]*(नहीं|ना|मत)(?![ऀ-ॿ])|नहीं\s+(चाहती|करना|बताना)|मत\s+पूछ", re.I)
BUT = re.compile(r"\b(but|lekin|magar)\b|(लेकिन|मगर|बट)", re.I)   # "no... but <what she came to say>"
LATER_SAY = ("Okay, we will do it later. Whenever you want, just say \"ask me how I am\".",
             "ठीक है, बाद में करेंगे। जब भी चाहो, बस बोलो \"मेरा हाल पूछो\"।")

YES = re.compile(r"^\W*(haan|ha|haa|ji|jee|ji\s*haan|theek\s*hai|thik\s*hai|poocho|puchho|zaroor|bilkul|yes|ok|okay|"
                 r"chalo|haan\s*ji)\b"
                 # Devanagari: \b is unreliable after a vowel sign, so "not followed by a Devanagari letter"
                 r"|^[\s,.!?।]*(हाँ|हां|जी|ठीक\s*है|पूछो|पूछिए|ज़रूर|जरूर|बिल्कुल|चलो|ओके|हा)(?![\u0900-\u097f])", re.I)
# She tells Sakhi she just fed the baby or changed a nappy (9 Dec): counted on Ghar and Baby, no tapping. In code, and
# only a short plain statement: a question ("should I feed him?"), a "not" ("he didn't feed", a danger sign that
# safety.py has already answered), or a long message (a worry with a feed in it) goes the normal way.
LOG_FEED = re.compile(r"\b(just\s+)?(fed|breast\s*fed|nursed)\b|\bfeed(ing)?\s+(done|finished|over|ho\s+gaya|ho\s+gayi)|"
                      r"\bfinished\s+feeding|\bgave\s+(him|her|the\s+baby|baby)\s+(milk|a\s+feed)|"
                      r"\b(doodh|dudh|dooodh)\s+(pila|pilaa)\w*|\bfeed\s+(kara|kar)\s*(diya|di|liya|li|aayi|ayi|ya)?\b|"
                      r"दूध\s*पिला", re.I)
# Wees and poos, not nappies (12 Dec, Divya): how many nappies a family uses depends on money (cloth, a langot, one
# stretched long); every mother can count the times her baby wees and poos, which is what MoHFW's own modules ask.
LOG_WEE = re.compile(r"\b(su\s*su|susu|soo\s*soo|sussu|pishab|peshab|pesab)\s+(ki|kiya|kari|kar\s+(di|diya|li|liya|dee))\b|"
                     r"\b(did|done|had|does)\b.{0,15}\b(wee|pee)\b|\b(peed|wee'?d)\b|\b(wee|pee)\s+(done|kiya|ki)\b|"
                     r"(सुसु|सूसू|सू\s*सू|पेशाब)\s*(की|किया|कर)", re.I)
LOG_POO = re.compile(r"\b(potty|potti|pottie|tatti|latrine|poo|poop)\s+(ki|kiya|kari|kar\s+(di|diya|li|liya|dee)|done)\b|"
                     r"\b(did|done|had|does)\b.{0,15}\b(poo|poop|potty)\b|\b(pooed|pooped|poo'?d)\b|"
                     r"(पॉटी|पोटी|टट्टी|लैट्रिन)\s*(की|किया|कर)", re.I)
# "Changed his nappy" with no wee or poo said: counted as one wee, and she is asked about a poo.
LOG_NAPPY = re.compile(r"\b(changed|change\s+kiya|change\s+ki|badla|badli|badal\s+di(ya)?)\b.{0,20}\b(nappy|nappies|diaper|langot)|"
                       r"\b(nappy|diaper|langot)\s+(changed|change\s+(kiya|ki|kar\s+di(ya)?)|badla|badli|badal\s+di(ya)?)|"
                       r"(नैपी|डायपर|लंगोट)\s*(बदल|चेंज)", re.I)
NOT_DONE = re.compile(r"\b(not|never|didn'?t|hasn'?t|haven'?t|won'?t|can'?t|couldn'?t|nahi|nahin|nai|na)\b|"
                      r"n't\b|नहीं|नही(?![\u0900-\u097f])|ना(?![\u0900-\u097f])|\?|"
                      # "fed him but he vomited": there is more to it than a count
                      r"\b(but|though|lekin|par|magar|phir\s+bhi)\b|लेकिन|मगर|(?<![\u0900-\u097f])(पर|बट)(?![\u0900-\u097f])", re.I)


def logged(s, said):
    """A feed, wee or poo she says the baby has just done, as a count for the app; None if it isn't a plain statement."""
    if len(said.split()) > 12 or NOT_DONE.search(said):
        return None
    feed, wee, poo = (bool(r.search(said)) for r in (LOG_FEED, LOG_WEE, LOG_POO))
    nappy = not (wee or poo) and bool(LOG_NAPPY.search(said))
    wee = wee or nappy
    if not (feed or wee or poo):
        return None
    log = {k: 1 for k, on in (("feeds", feed), ("wees", wee), ("poos", poo)) if on}
    en = " and ".join(w for w, on in (("one more feed", feed), ("a wee", wee), ("a poo", poo)) if on)
    hi = " और ".join(w for w, on in (("एक बार और दूध पिलाया", feed), ("एक बार सुसु", wee), ("एक बार पॉटी", poo)) if on)
    more = L(s, " Tell me if there was a poo too.", " पॉटी भी थी तो बताइए।") if nappy else ""
    return {"kind": "log", "log": log,
            "say": L(s, f"Noted: {en}. I've added it to today.", f"लिख लिया: {hi}। आज की गिनती में जोड़ दिया।") + more}


# Her tablets by voice (12 Dec, Divya; no photo of the strip for now): "doctor ne calcium di hai", "I take a thyroid
# tablet" adds it to Ghar's ticks (profile.supplements, the same list as the chips); "calcium le li", "took my iron"
# ticks it for today. In code, no model. Sakhi never says a dose, when to start or stop, or whether one is safe while
# feeding: that is her doctor's. A double dose or many pills at once are answered before this (safety.DOUBLE, "mind").
MED_NAMES = [("iron", r"\b(iron|aayran|ayran|ifa)\b|आयरन"), ("calcium", r"\b(calcium|kalsium|calcium)\b|कैल्शियम|कैल्सियम"),
             ("vitamin_d", r"\bvitamin\s*d\b|विटामिन\s*डी"), ("multi", r"\bmulti\s*-?\s*vitamins?\b|मल्टी\s*विटामिन"),
             ("Thyroid", r"\b(thyroid|thyroxine)\b|थायरॉइड|थायराइड"), ("Folic acid", r"\bfolic\b|फोलिक")]
MED_ANY = re.compile(r"\b(medicines?|meds|tablets?|pills?|goli|goliyan|dawai|davai|dawa|dava)\b|दवाई|दवा|गोली", re.I)
MED_TOOK = re.compile(r"\b(le\s*li|le\s*liya|le\s*lia|kha\s*li|kha\s*liya|le\s*chuki|took|taken|had)\b|ले\s*ली|ले\s*लिया|खा\s*ली|खा\s*लिया|ले\s*चुकी", re.I)
MED_ADD = re.compile(r"\bi\s+(take|am\s+taking|'?m\s+taking|have\s+to\s+take|need\s+to\s+take|was\s+given)\b|"
                     r"\bdoctor\b.{0,30}\b(gave|given|prescribed|ne)\b|\badd\b.{0,25}\b(my|tablets?|medicines?|supplements?|list)\b|"
                     r"\b(leti|leni|lena|khati|khaati)\s+(hoon|hu|hun|hai|hain|padti)\b|\b(di|diya|likhi|likha)\s+hai\b|"
                     r"लेती\s*हूँ|लेती\s*हूं|लेनी\s*है|लेना\s*है|दी\s*है|लिखी\s*है", re.I)
MED_ASK = re.compile(r"\b(did\s+i|have\s+i|kya\s+(maine|mai|main))\b|क्या\s*मैंने", re.I)
MED_SAY = {"iron": ("iron", "आयरन"), "calcium": ("calcium", "कैल्शियम"), "vitamin_d": ("vitamin D", "विटामिन डी"),
           "multi": ("multivitamin", "मल्टीविटामिन")}


def med_said(sid, s, said):
    """A tablet she says she takes (added to Ghar's ticks) or has just taken (ticked for today); None otherwise."""
    if len(said.split()) > 14 or MED_ASK.search(said) or safety.ABOUT_BABY.search(said):
        return None   # the baby's drops, "did I take…": the normal way
    p = db.profile(sid)
    if p is None:
        return None
    have = list(p.get("supplements") or [])
    names = [i for i, rx in MED_NAMES if re.search(rx, said, re.I)]
    names += [x for x in have if x not in SUPPLEMENTS and x not in names and len(x) > 2
              and re.search(rf"(?<![\wऀ-ॿ]){re.escape(x)}(?![\wऀ-ॿ])", said, re.I)]   # her own names
    took = bool(MED_TOOK.search(said)) and not NOT_DONE.search(said) and (names or MED_ANY.search(said))
    adds = not took and names and MED_ADD.search(said) and not re.search(r"\?|\b(should|can|kya)\b", said, re.I)
    if not (took or adds):
        return None
    hi = s["lang"] == "hi"
    word = lambda i: MED_SAY[i][hi] if i in MED_SAY else i   # noqa: E731
    if took and not names:   # "dawai le li": which one, if she takes more than one
        if len(have) != 1:
            return {"kind": "general", "say": L(s, "Which one did you take? Say, for example, \"calcium le li\" and I'll tick it.",
                                                "कौन-सी ली? जैसे \"कैल्शियम ले ली\" कहिए, मैं टिक कर दूँगी।")}
        names = have
    new = [x for x in names if x not in have]
    if new:
        have = [x for x in SUPPLEMENTS if x in have + new] + [x for x in have + new if x not in SUPPLEMENTS]
        db.set_profile(sid, p | {"supplements": have[:10]})
    both = "iron" in have and "calcium" in have and ({"iron", "calcium"} & set(names))
    apart = L(s, " Iron and calcium are taken at different times, never together.",
              " आयरन और कैल्शियम अलग-अलग समय पर लेते हैं, कभी साथ नहीं।") if both else ""
    listed = (" और " if hi else " and ").join(word(x) for x in names)
    if took:
        say = L(s, f"Noted: {listed}, ticked for today on Home.", f"लिख लिया: {listed}, आज के लिए होम पर टिक कर दिया।")
        if new:
            say += L(s, " I've added it to your tablets too.", " इसे आपकी गोलियों में भी जोड़ दिया।")
    else:
        say = L(s, f"Added {listed} to your tablets on Home. Tick it each day, or tell me when you've taken it.",
                f"{listed} को होम पर आपकी गोलियों में जोड़ दिया। रोज़ टिक कीजिए, या ले लें तो मुझे बताइए।") if new else \
            L(s, f"{listed.capitalize()} is already on your tablets on Home.", f"{listed} पहले से होम पर आपकी गोलियों में है।")
        say += L(s, " How much and when is for your doctor to say.", " कितनी और कब लेनी है, ये आपके डॉक्टर बताएँगे।")
    reply = {"kind": "log", "say": say + apart, "log": {"supplements": have, **({"took": names} if took else {})}}
    if both:
        reply["source"] = {"name": "MoHFW", "url": knowledge.SOURCES["mohfw_calcium_2014"]["url"]}
    return reply


# What she ate, by voice (12 Dec, Divya): "do roti aur ek katori dal khayi", "150 gram bhindi", "1 glass doodh piya".
# Read in code (foods.py) against published tables (INDB, IFCT 2017), never a model's guess; every number is "about".
# Her weight ("my weight is 62 kilo", "main 62 kilo ki hoon") makes her daily need her own (energy.py, ICMR-NIN).
WEIGHT_SAID = re.compile(r"(weight|wazan|vazan|vajan|वजन)\D{0,25}?(\d{2,3}(?:\.\d)?)\s*(kg|kgs|kilo|kilos|किलो)?|"
                         r"(\d{2,3}(?:\.\d)?)\s*(kg|kgs|kilo|kilos|किलो)\b.{0,20}\b(ki|ka|hoon|hun|hu|weigh)\b|"
                         r"(\d{2,3}(?:\.\d)?)\s*(kg|kilo|किलो)\s*(की|का)", re.I)


def need_now(sid):
    m, p = db.mother(sid), db.profile(sid) or {}
    return energy.need(p, m["day"] if m else None)


def weight_said(sid, s, said):
    """She tells Sakhi her own weight: kept, and her daily need worked out again. Not her baby's ("baby ka weight")."""
    text = safety.plain(said)
    w = WEIGHT_SAID.search(text)
    if not w or safety.ABOUT_BABY.search(text) or "?" in text:
        return None
    kg = float(next(g for g in (w.group(2), w.group(4), w.group(7)) if g))
    p = db.profile(sid)
    if p is None or not 30 <= kg <= 150:
        return None
    db.set_profile(sid, p | {"weight": kg})
    n = need_now(sid)
    return {"kind": "log", "log": {"need": n["kcal"]},
            "say": L(s, f"Thank you, I've noted {kg:g} kg. {n['how_en']} So you need about {n['kcal']:,} calories a day.",
                     f"धन्यवाद, मैंने {kg:g} किलो लिख लिया। {n['how_hi']} यानी आपको रोज़ लगभग {n['kcal']:,} कैलोरी चाहिए।"),
            "source": {"name": "ICMR-NIN, FAO/WHO", "url": energy.SOURCES[0]["url"]}}


MEAL_NAME = {o["id"]: (o["name"], o["name_hi"]) for sl in meals.SLOTS for o in sl["options"]}
SLOT_NAME = {sl["id"]: (sl["title"], sl["title_hi"]) for sl in meals.SLOTS}


def food_today(sid):
    """GET /api/food/today and the voice reply: today's entries (a dish she told Sakhi, or a plan meal she ticked,
    with its dishes), calories, protein, iron and calcium so far against her day's need, and glasses of water."""
    rows = [r for r in db.food_day(sid) if r["food"] in foods.FOODS]
    water = int(sum(r["qty"] for r in db.food_day(sid) if r["food"] == "water"))
    entries, by_meal = [], {}
    for r in rows:
        f = foods.FOODS[r["food"]]
        it = {"id": r["id"], "food": r["food"], "en": f["en"], "hi": f["hi"], "qty": r["qty"], "measure": r["measure"],
              "g": r["g"], "kcal": r["kcal"], "at": r["at"], **foods.nutrients(r["food"], r["g"])}
        if r.get("meal"):   # a ticked plan meal: one entry, its dishes inside
            slot, meal = r["meal"].split(":", 1)
            if r["meal"] not in by_meal:
                by_meal[r["meal"]] = {"kind": "meal", "slot": slot, "meal": meal, "at": r["at"],
                                      "en": MEAL_NAME.get(meal, (meal, meal))[0], "hi": MEAL_NAME.get(meal, (meal, meal))[1],
                                      "when_en": SLOT_NAME.get(slot, ("", ""))[0], "when_hi": SLOT_NAME.get(slot, ("", ""))[1],
                                      "items": []}
                entries.append(by_meal[r["meal"]])
            by_meal[r["meal"]]["items"].append(it)
        else:
            entries.append({"kind": "food", **it})
    for e in entries:
        if e["kind"] == "meal":
            for k in ("kcal",) + foods.NUTR:
                e[k] = round(sum(i[k] or 0 for i in e["items"]), 1 if k != "kcal" else None)
    n, p = need_now(sid), db.profile(sid) or {}
    m = db.mother(sid)
    want = {"kcal": n["kcal"], **energy.nutrient_need(p, m["day"] if m else None)}
    got = {"kcal": int(sum(r["kcal"] or 0 for r in rows)),
           **{k: round(sum(foods.nutrients(r["food"], r["g"])[k] or 0 for r in rows), 1) for k in foods.NUTR}}
    return {"entries": entries, "items": [i for e in entries for i in (e["items"] if e["kind"] == "meal" else [e])],
            "kcal": got["kcal"], "got": got, "want": want, "water": water,
            "meals": {e["slot"]: e["meal"] for e in entries if e["kind"] == "meal"},   # Ghar's ticks, from the log
            "need": {k: n[k] for k in ("kcal", "own", "level", "how_en", "how_hi", "sources")},
            "source": [{"name": "INDB · IFCT 2017 (ICMR-NIN)", "url": foods.DATA["sources"]["INDB"]},
                       *energy.NUTR_SOURCES]}


# How her day goes (12 Dec, Divya): the WHO formula needs it. Asked in the first run; if she skipped it, once, the first
# time she logs food. Her answer: resting / sitting / on my feet / very active, in her words.
MOVE_ASK = ("One question so your number is your own: how does your day usually go? Mostly resting or sitting, on your "
            "feet a fair bit, or very active?",
            "एक सवाल, ताकि ये हिसाब आपका अपना हो: आपका दिन आमतौर पर कैसा जाता है? ज़्यादातर आराम या बैठे रहना, काफ़ी "
            "चलना-फिरना, या बहुत ज़्यादा मेहनत?")
MOVE = [("vigorous", re.compile(r"\b(very\s+active|heavy\s+work|hard\s+work|third|last|bahut\s+(mehnat|kaam)|khet|field|labou?r)\b|"
                                r"बहुत\s*(मेहनत|काम)|खेत", re.I)),
        ("moderate", re.compile(r"\b(on\s+my\s+feet|fair\s+bit|walk\w*|moving|active|housework|ghar\s+ka\s+kaam|"
                                r"chalna|chalti|chal\s+phir|kaafi|kafi|second|middle|beech|cook\w*|clean\w*|busy)\b|चल|घर\s*का\s*काम|काफ़ी|काफी|खाना\s*बना", re.I)),
        ("light", re.compile(r"\b(rest\w*|sitting|sit|lying|bed|first|mostly|aaram|araam|baithi|baith\w*|let\w*)\b|"
                             r"आराम|बैठ|लेट", re.I))]


def move_said(sid, s, said):
    """Her answer to MOVE_ASK: saved, and her day's need worked out again. None if it isn't an answer.
    A long answer counts too (13 Dec: "It's kind of an active day... I have to cook... take care of my baby" was lost);
    one that also asks something is saved quietly and her question goes the normal way."""
    if not s.pop("move_ask", False) or len(said.split()) > 80:
        return None
    level = next((k for k, rx in MOVE if rx.search(said)), None)
    if not level:
        return None
    db.set_profile(sid, (db.profile(sid) or {}) | {"activity": level})
    if "?" in said:
        return None
    n = need_now(sid)
    return {"kind": "log", "say": L(s, f"Thank you. Your own number: about {n['kcal']:,} calories a day. {n['how_en']}",
                                    f"धन्यवाद। आपका अपना हिसाब: रोज़ लगभग {n['kcal']:,} कैलोरी। {n['how_hi']}"),
            "log": {"need": n["kcal"]}, "source": {"name": "FAO/WHO/UNU 2004", "url": energy.SOURCES[0]["url"]}}


def move_question(sid, s):
    """The movement question, once ever, when her need still uses a guessed activity; "" otherwise."""
    p = db.profile(sid) or {}
    if energy.level_of(p) or p.get("move_asked"):
        return ""
    db.set_profile(sid, p | {"move_asked": True})
    s["move_ask"] = True
    return " " + L(s, *MOVE_ASK)


THATS_IT = re.compile(r"\b(that'?s\s+it|that'?s\s+all|nothing\s+else|bas|itna\s+hi|bas\s+itna)\b|बस", re.I)


def food_logged(sid, s, said):
    """What she says she ate, logged with its calories; None if it isn't a plain "I ate / drank ..."."""
    text = safety.plain(said).lower()
    last = s.pop("food_last", None)   # the dish she logged last turn: "around 50 grams" changes its amount
    if s.pop("sabzi_ask", False) and "?" not in said:
        if foods.DISH.search(text):
            said = f"{said} khaya"   # her answer to "which sabzi was it?"
        elif foods.FEW.search(text) or THATS_IT.search(said):   # "just a few veggies, tomatoes and onions, that's it"
            return {"kind": "log", "say": L(s, "Got it: a few vegetables add very little, so I've kept the count as it is.",
                                            "ठीक है: थोड़ी सब्ज़ियों से बहुत कम फ़र्क पड़ता है, इसलिए गिनती वैसी ही रखी है।")}
    if last and len(said.split()) <= 8 and "?" not in said and not (foods.DISH.search(text) or foods.SABZI.search(text)
                                                                       or foods.WATER.search(text)):
        num, measure, grams = foods.amount(text)
        f = foods.FOODS[last["food"]]
        if grams or (num and measure) or (num and f["measure"] == "piece"):
            it = foods.item(last["food"], num, measure, grams)
            if it["kcal"] is not None:
                db.update_food(sid, last["id"], it)
                now = food_today(sid)
                s["food_last"] = last
                return {"kind": "log", "say": L(
                    s, f"Updated: {foods.said_as(it, False)}, about {it['kcal']:,} calories. So far today about {now['kcal']:,}.",
                    f"बदल दिया: {foods.said_as(it, True)}, लगभग {it['kcal']:,} कैलोरी। आज अब तक लगभग {now['kcal']:,}।"),
                    "log": {"food": [{"id": it["id"], "kcal": it["kcal"]}], "kcal_today": now["kcal"]}}
    got = foods.read(said)
    if got is None or not db.mother(sid):
        return None
    hi = s.get("lang") == "hi"
    counted = [i for i in got["items"] if i["kcal"] is not None]
    db.add_food(sid, counted + ([{"id": "water", "qty": got["water"], "measure": "glass"}] if got["water"] else []))
    if counted:   # so "around 50 grams" next can change it
        row = [r for r in db.food_day(sid) if r["food"] == counted[-1]["id"]][-1]
        s["food_last"] = {"id": row["id"], "food": row["food"]}
    now = food_today(sid)
    parts = []
    if counted:
        said_list = [foods.said_as(i, hi) for i in counted]   # "1 orange, half apple and half pomegranate"
        names = (", ".join(said_list[:-1]) + (" और " if hi else " and ") + said_list[-1]) if len(said_list) > 1 else said_list[0]
        kcal = sum(i["kcal"] for i in counted)
        parts.append(L(s, f"Noted: {names}, about {kcal:,} calories.", f"लिख लिया: {names}, लगभग {kcal:,} कैलोरी।"))
        if "?" not in said:   # a question after it gets the day's totals in its own answer
            parts.append(L(s, f"So far today about {now['kcal']:,}; you need about {now['need']['kcal']:,} a day.",
                           f"आज अब तक लगभग {now['kcal']:,}; आपको रोज़ लगभग {now['need']['kcal']:,} चाहिए।"))
        guess = [i for i in counted if i["assumed"] and i["measure"] != "piece"]
        if guess:
            g = guess[0]
            parts.append(L(s, f"I counted {foods.said_as(g, False)}: tell me if it was more.",
                           f"मैंने {foods.said_as(g, True)} गिना है: ज़्यादा थी तो बता दीजिए।"))
    if got["water"]:
        parts.append(L(s, f"And {got['water']} glass{'es' if got['water'] > 1 else ''} of water: {now['water']} today.",
                       f"और {got['water']} गिलास पानी: आज {now['water']} गिलास।"))
    for i in got["items"]:
        if i["kcal"] is None and i["measure"] == "piece":
            parts.append(L(s, f"How many {i['en']} were there? Then I can count them.",
                           f"{i['hi']} कितने थे? बताइए तो मैं उन्हें भी गिन लूंगी।"))
        elif i["kcal"] is None:
            parts.append(L(s, f"Tell me roughly how many grams of {i['en']} and I can count them.",
                           f"{i['hi']} लगभग कितने ग्राम थे, बताइए तो मैं उन्हें भी गिन लूंगी।"))
    if got["sabzi"]:
        s["sabzi_ask"] = True
        parts.append(L(s, "Which sabzi was it? Then I can count it too.", "कौन सी सब्ज़ी थी? बताइए तो वो भी गिन लूंगी।"))
    if got["unknown"]:
        names = " और ".join(got["unknown"]) if hi else " and ".join(got["unknown"])
        many = len(got["unknown"]) > 1
        parts.append(L(s, f"{names[0].upper() + names[1:]} {'aren' if many else 'isn'}'t in my food list yet, so I haven't "
                          f"counted {'them' if many else 'it'}.",
                       f"{names} अभी मेरी खाने की सूची में नहीं {'हैं' if many else 'है'}, इसलिए मैंने {'इन्हें' if many else 'इसे'} नहीं गिना।"))
    if counted and "?" not in said:
        parts.append(move_question(sid, s).strip())
    reply = {"kind": "log", "say": " ".join(x for x in parts if x),
             "log": {"food": [{"id": i["id"], "kcal": i["kcal"]} for i in counted], "water": got["water"],
                     "kcal_today": now["kcal"], "need": now["need"]["kcal"]},
             "source": {"name": "INDB · IFCT 2017 (ICMR-NIN)", "url": foods.DATA["sources"]["INDB"]}}
    # "I'm having a fruit bowl. What else should I eat today?": the question too, the normal way, after the log
    asked = " ".join(x for x in foods.SENTENCE.split(said.strip()) if "?" in x)
    if asked:
        more = handle(sid, asked)
        if more.get("say") and more.get("kind") not in ("off_topic", "silence"):
            reply["say"] += " " + more["say"]
            reply["source"] = more.get("source") or reply["source"]
    return reply


# "What should I eat more today?" / "aur kya khaun?" (12 Dec, a live test): what is left of her day's calories and
# protein, from her log, and her plan's next meals, each the choice with more protein, with its calories. In code.
WHAT_MORE = re.compile(r"\b(what|kya)\b.{0,25}\b(eat|have|khaun|khau|khaaun|khana)\b.{0,30}\b(more|else|aur|fulfil\w*|"
                       r"fill|complete|calor\w*|protein|left|baaki|baki)\b|\b(fulfil\w*|fill|complete|reach|poori|puri)\b.{0,20}"
                       r"\b(calor\w*|protein)|\baur\s+kya\s+(khaun|khau|khaaun|khaoon)\b|(और)\s*क्या\s*खाऊ|क्या\s*और\s*खाऊ", re.I)


# "I want a light meal, not a full one" (13 Dec: Sakhi read out the full lunch and today's totals instead)
LIGHT = re.compile(r"\b(light|lighter|small|smaller|little|halk[aie]|thoda|thodi|chhota|chhoti|not\s+(a\s+)?(heavy|full))\b|"
                   r"हल्का|हल्की|थोड़ा|थोड़ी|छोटा|भारी\s*नहीं", re.I)
# ...with a question about food in it: "I have a little pain" is not a meal
EAT_Q = re.compile(r"\b(what|kya|which)\b.{0,50}\b(eat|khaun|khau|khaaun|khaoon|khana|meal|lunch|dinner|breakfast|snack)\b|"
                   r"\b(eat|khana|meal|lunch|dinner|breakfast|snack)\b.{0,60}\b(what|kya|which)\b|"
                   r"क्या\s*खा|खाना.{0,30}क्या|क्या.{0,30}खाना", re.I)


def what_more(sid, s, said):
    """What is left today and what to eat next, from her log and her plan; None if this isn't that question."""
    light = LIGHT.search(said) and EAT_Q.search(said)
    if not (WHAT_MORE.search(said) or light) or not db.mother(sid):
        return None
    now, plan = food_today(sid), food_plan(sid)
    got, want = now["got"], now["want"]
    left_k, left_p = max(0, want["kcal"] - got["kcal"]), max(0, round(want["protein_g"] - got["protein_g"]))
    say = L(s, f"So far today about {got['kcal']:,} of your {want['kcal']:,} calories, and {got['protein_g']:g} g of your "
               f"{want['protein_g']} g protein.",
            f"आज अब तक लगभग {got['kcal']:,} कैलोरी, आपकी {want['kcal']:,} में से, और {got['protein_g']:g} ग्राम प्रोटीन, "
            f"{want['protein_g']} ग्राम में से।")
    if not left_k:
        return {"kind": "general", "say": say + L(s, " You've had about what you need today. Eat when you're hungry: "
                                                     "feeding your baby makes you hungry, and that's fine.",
                                                  " आज जितना चाहिए, उतना लगभग खा लिया। भूख लगे तो खाइए: दूध पिलाने से भूख "
                                                  "लगती है, और ये ठीक है।")}
    say += L(s, f" Still to go: about {left_k:,} calories and {left_p} g protein.",
             f" अभी बाकी: लगभग {left_k:,} कैलोरी और {left_p} ग्राम प्रोटीन।")
    hour = int(db.now()[11:13])
    nxt = [sl for sl in plan.get("slots", []) if sl["hour"] > hour and sl["id"] not in now["meals"]][:2]
    kcal = lambda o: sum(i["kcal"] or 0 for i in foods.meal_items(o["id"]) or [])
    if light and not nxt:
        return None   # no plan yet, or no meal time left today: Sakhi's own answer suggests a light meal
    if light and nxt:   # a light meal: half the next meal's plate, or the lightest dish of her plan's next meal times
        sl = nxt[0]
        main_ = min((o for o in sl["options"][:2] if kcal(o) > 0), key=kcal, default=None)
        small = min((o for x in nxt for o in x["options"][:2] if kcal(o) > 0), key=kcal, default=None)
        if main_:
            k, name = kcal(main_), main_["en"][0].lower() + main_["en"][1:]
            say = L(s, f"For a light {sl['title'].lower()}, have about half of this: {name}. Half is about {k // 2:,} "
                       f"calories.",
                    f"{sl['title_hi']} हल्का रखना हो तो इसका लगभग आधा खाइए: {main_['hi']}। आधे में लगभग {k // 2:,} कैलोरी।")
            if small and small is not main_ and kcal(small) < k // 2:
                say += L(s, f" Or something lighter: {small['en'][0].lower() + small['en'][1:]}, about {kcal(small):,} calories.",
                         f" या और हल्का: {small['hi']}, लगभग {kcal(small):,} कैलोरी।")
            say += L(s, " Eat again when you're hungry: feeding your baby makes you hungry.",
                     " भूख लगे तो फिर खाइए: दूध पिलाने से भूख लगती है।")
            s["suggested"] = {"en": f"half of {name}", "hi": f"आधा {main_['hi']}", "kcal": k // 2}
            return {"kind": "general", "say": say,
                    "source": {"name": "INDB · IFCT 2017 · ICMR-NIN", "url": foods.DATA["sources"]["INDB"]}}
    picks = []
    for sl in nxt:   # of the meal time's choices, the one with more protein
        best = max(sl["options"][:2], key=lambda o: sum(i["protein_g"] or 0 for i in foods.meal_items(o["id"]) or []))
        k = sum(i["kcal"] or 0 for i in foods.meal_items(best["id"]) or [])
        if not picks:   # "how many calories will this meal cover?" next: this one
            s["suggested"] = {"en": best["en"][0].lower() + best["en"][1:], "hi": best["hi"], "kcal": k}
        picks.append(L(s, f"{sl['title']} ({sl['time']}): {best['en'][0].lower() + best['en'][1:]}, about {k:,} calories",
                       f"{sl['title_hi']} ({sl['time_hi']}): {best['hi']}, लगभग {k:,} कैलोरी"))
    if picks:
        say += L(s, " Next on your plan: ", " आपके प्लान में आगे: ") + "; ".join(picks) + "."
    else:
        say += L(s, " Your food plan on Nutrition has ideas for each meal time.", " न्यूट्रिशन पर आपके फ़ूड प्लान में हर समय के लिए सुझाव हैं।")
    return {"kind": "general", "say": say, "source": {"name": "INDB · IFCT 2017 · ICMR-NIN", "url": foods.DATA["sources"]["INDB"]}}


# "How many calories so far?" / "kitni calorie hui?" / "how many calories in a laddoo?": answered in code from her log
# and foods.json, never by a model (12 Dec: in a live test the model made up "20 g chana is about 30-35 calories").
CAL_ASK = re.compile(r"\b(how\s+(much|many)\s+calor\w*|calor\w*\s+(so\s+far|till\s+now|until\s+now|today|total|count)|"
                     r"total\s+calor\w*|kitni\s+(calor\w*|kcal)|(calor\w*|kcal)\s+kitni|kitna\s+kha\w*\s+(aaj|ab\s+tak))\b|"
                     r"कितनी\s*कैलोरी|कैलोरी\s*कितनी", re.I)
# A meal still to come: "after having this meal", "will it cover", "is khane se kitni hogi", "इससे कितनी होगी"
AFTER_MEAL = re.compile(r"\b(after\s+(having|eating)|will\s+(it|this|that|be|get|cover)|it\s+will|cover\w*|this\s+meal|that\s+meal|"
                        r"is\s+(khane|meal)|isse|is\s+se|hogi|hoga)\b|इससे|इस\s*खाने|होगी|होगा", re.I)
MINE = re.compile(r"\b(i|i'?ve|me|my|you|maine|mai|main|mera|meri|aaj|today|so\s+far|till\s+now|ab\s+tak|eaten|had|"
                  r"khaya|khayi)\b|मैंने|आज|अब\s*तक", re.I)


# A meal she is about to eat: "I'll have", "I will eat", "I'm going to eat", "khaungi", "खाऊँगी" (13 Dec)
FUTURE = re.compile(r"\b(i'?ll|i\s+will|i\s+am\s+going\s+to|i'?m\s+going\s+to|gonna|i\s+want\s+to|planning\s+to)\s+"
                    r"(eat|have|drink|take)\b|\b(khaungi|khaoongi|khaungee|piyungi|piungi|lungi|loongi)\b|"
                    r"खाऊँगी|खाउंगी|खाऊंगी|पियूँगी|पियूंगी|लूँगी|लूंगी", re.I)


def food_planned(sid, s, said):
    """What she says she will eat, counted from foods.json and remembered for "how many calories will it cover?".
    Never logged: she tells Sakhi once she has eaten it. None if it isn't a plain "I'll eat ..." with a dish we know."""
    if not FUTURE.search(said) or not db.mother(sid):
        return None
    got = foods.read(FUTURE.sub(" had ", said))
    counted = [i for i in (got or {}).get("items", []) if i["kcal"] is not None]
    if not counted:
        return None
    hi = s.get("lang") == "hi"
    k, now = sum(i["kcal"] for i in counted), food_today(sid)
    en, hi_names = (" and ".join(foods.said_as(i, False) for i in counted),
                    " और ".join(foods.said_as(i, True) for i in counted))
    names = hi_names if hi else en
    s["suggested"] = {"en": en, "hi": hi_names, "kcal": k}   # "how many calories will it cover?" next
    need = now["need"]["kcal"]
    return {"kind": "general", "say": L(
        s, f"{names[0].upper() + names[1:]}: about {k:,} calories. With it, about {now['kcal'] + k:,} of your {need:,} "
           f"today. Tell me once you've had it and I'll note it.",
        f"{names}: लगभग {k:,} कैलोरी। इसके साथ आज लगभग {now['kcal'] + k:,}, आपकी {need:,} में से। खा लें तो बता दीजिए, मैं लिख लूँगी।"),
        "source": {"name": "INDB · IFCT 2017 (ICMR-NIN)", "url": foods.DATA["sources"]["INDB"]}}


def calories_said(sid, s, said):
    """Her calories today, or one dish's, in code; None if this isn't a calorie question."""
    if not CAL_ASK.search(said) or not db.mother(sid):
        return None
    text = safety.plain(said).lower()
    dish = foods.DISH.search(text)
    src = {"name": "INDB · IFCT 2017 (ICMR-NIN)", "url": foods.DATA["sources"]["INDB"]}
    if dish and not MINE.search(said):   # "how many calories in a laddoo?"
        it = foods.item(foods.ALIAS[re.sub(r"\s+", " ", dish.group(1))], None, None, None)
        if it["kcal"] is None:
            return {"kind": "general", "source": src, "say": L(
                s, f"It depends on how much: {foods.FOODS[it['id']]['kcal100']:.0f} calories in 100 g of {it['en']}.",
                f"ये मात्रा पर निर्भर है: 100 ग्राम {it['hi']} में {foods.FOODS[it['id']]['kcal100']:.0f} कैलोरी।")}
        return {"kind": "general", "source": src, "say": L(
            s, f"{foods.said_as(it, False).capitalize()} is about {it['kcal']:,} calories.",
            f"{foods.said_as(it, True)} में लगभग {it['kcal']:,} कैलोरी होती है।")}
    now = food_today(sid)
    need = now["need"]["kcal"]
    if re.search(r"\b(need|needed|should|chahiye|zaroorat)\b|चाहिए|ज़रूरत|जरूरत", said, re.I):   # "how many do I need?"
        n = now["need"]
        return {"kind": "general", "source": {"name": " · ".join(x["name"] for x in n["sources"]), "url": n["sources"][0]["url"]},
                "say": L(s, f"About {need:,} calories a day. {n['how_en']}", f"रोज़ लगभग {need:,} कैलोरी। {n['how_hi']}") +
                ("" if n["own"] else L(s, " Tell me your weight and I'll make it your own number.",
                                       " अपना वज़न बताइए, तो मैं आपका अपना हिसाब बना दूँगी।"))}
    if AFTER_MEAL.search(said):   # "after having this meal, how many calories will be covered?" (13 Dec)
        got = s.get("suggested")
        if got:
            return {"kind": "general", "source": src, "say": L(
                s, f"{got['en'][0].upper() + got['en'][1:]} is about {got['kcal']:,} calories. With it, about "
                   f"{now['kcal'] + got['kcal']:,} of your {need:,} today. Tell me once you've eaten it and I'll note it.",
                f"{got['hi']} में लगभग {got['kcal']:,} कैलोरी। इसके साथ आज लगभग {now['kcal'] + got['kcal']:,}, आपकी "
                f"{need:,} में से। खा लें तो बता दीजिए, मैं लिख लूँगी।")}
        return {"kind": "general", "source": src, "say": L(
            s, f"Tell me what you'll eat, like \"one roti and a katori dal\", and I'll tell you. So far today about "
               f"{now['kcal']:,} of your {need:,}.",
            f"बताइए क्या खाएँगी, जैसे \"एक रोटी और एक कटोरी दाल\", तो मैं बता दूँगी। आज अब तक लगभग {now['kcal']:,}, आपकी "
            f"{need:,} में से।")}
    if not now["items"]:
        return {"kind": "general", "say": L(
            s, f"Nothing noted yet today. Tell me what you ate, like \"two rotis and a katori dal\". You need about {need:,} a day.",
            f"आज अभी कुछ नहीं लिखा। बताइए क्या खाया, जैसे \"दो रोटी और एक कटोरी दाल\"। आपको रोज़ लगभग {need:,} कैलोरी चाहिए।")}
    hi = s.get("lang") == "hi"
    names = (" और " if hi else ", ").join(foods.said_as(i, hi) for i in now["items"] if i["kcal"] is not None)
    return {"kind": "general", "source": src, "say": L(
        s, f"So far today about {now['kcal']:,} calories, from what you told me: {names}. You need about {need:,} a day.",
        f"आज अब तक लगभग {now['kcal']:,} कैलोरी, जो आपने बताया उससे: {names}। आपको रोज़ लगभग {need:,} चाहिए।")}


# Appointments by voice (12 Dec, Divya): "save my vaccine appointment for 3rd January", "doctor ka appointment kal 11
# baje hai", "15 जनवरी को डॉक्टर के पास जाना है". The date and time are read in code (when.py); no date: Sakhi asks
# for it. Saved to her calendar (Safar's "Coming up"), where the phone reminds her the day before.
PLAN_GATE = re.compile(r"\b(appointments?|appt|check\s*-?\s*ups?|visit|doctor|dr|clinic|hospital|vaccines?|"
                       r"vaccination|teeka|tika|teekakaran|injection|stitch(es)?|tanke|remind|yaad\s*dila\w*|"
                       r"yaad\s*rakh\w*|save|likh\s*lo|note)\b|अपॉइंटमेंट|डॉक्टर|अस्पताल|टीका|टीके|याद", re.I)
PLAN_SAVE = re.compile(r"\b(appointments?|appt|check\s*-?\s*ups?|visit|doctor|clinic|hospital|vaccines?|vaccination|"
                       r"teeka|tika|injection|tanke|stitch(es)?)\b|अपॉइंटमेंट|डॉक्टर|अस्पताल|टीका|टीके", re.I)
NEXT_PLAN = re.compile(r"\b(next|agla|agli|agle|upcoming)\b.{0,30}\b(appointments?|visit|check\s*-?\s*up|doctor|"
                       r"vaccines?|teeka|tika|plans?)\b|\b(when|kab)\b.{0,30}\b(appointments?|check\s*-?\s*up|doctor|"
                       r"visit)\b|अगला.{0,20}(अपॉइंटमेंट|टीका|डॉक्टर)|(अपॉइंटमेंट|डॉक्टर).{0,20}कब", re.I)
PLAN_KIND = [(re.compile(r"vaccin|teeka|tika|injection|टीका|टीके", re.I), ("Vaccine visit", "टीके की विज़िट")),
             (re.compile(r"stitch|tanke|टांके", re.I), ("Stitches check", "टांकों की जांच")),
             (re.compile(r"check\s*-?\s*up|चेकअप", re.I), ("Check-up", "चेकअप")),
             (re.compile(r"doctor|dr\b|clinic|hospital|डॉक्टर|अस्पताल", re.I), ("Doctor's visit", "डॉक्टर के पास"))]
MONTH_EN = "January February March April May June July August September October November December".split()
MONTH_HI = "जनवरी फ़रवरी मार्च अप्रैल मई जून जुलाई अगस्त सितंबर अक्टूबर नवंबर दिसंबर".split()
WEEK_EN = "Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split()
WEEK_HI = "सोमवार मंगलवार बुधवार गुरुवार शुक्रवार शनिवार रविवार".split()


def day_said(s, d, time=None):
    """"Saturday, 3 January at 10:30" / "शनिवार, 3 जनवरी, 10:30 बजे"."""
    at = L(s, f" at {time}", f", {time} बजे") if time else ""
    return L(s, f"{WEEK_EN[d.weekday()]}, {d.day} {MONTH_EN[d.month - 1]}", f"{WEEK_HI[d.weekday()]}, {d.day} {MONTH_HI[d.month - 1]}") + at


def save_plan(sid, date, title, time=None):
    """One plan on her calendar (the app's tap and Talk both come here). None if it can't be saved."""
    m, title = db.mother(sid), " ".join(title.split())[:60]
    today = db.today()
    if not m or not title or (time and not CLOCK.fullmatch(time)) or not today <= date <= today + db.dt.timedelta(days=400):
        return None
    p = db.profile(sid) or {}
    plan = {"id": os.urandom(4).hex(), "date": date.isoformat(), "title": title, "time": time or None}
    db.set_profile(sid, p | {"plans": (p.get("plans") or [])[-49:] + [plan]})   # ponytail: 50 kept, oldest go first
    return plan


def plan_said(sid, s, said):
    """She tells Sakhi an appointment: saved, or "which date?" if she didn't say one. Or she asks for the next one."""
    text = safety.plain(said)
    if s.get("plan_ask") and (d := when.date_in(text, db.today())):   # her answer to "which date is it?"
        title = s.pop("plan_ask")
    elif NEXT_PLAN.search(text):
        return next_plans(sid, s)
    elif PLAN_SAVE.search(text) and PLAN_GATE.search(text) and "?" not in text and not foods.EAT.search(text):
        d = when.date_in(text, db.today())
        en, hi = next((t for pattern, t in PLAN_KIND if pattern.search(text)), ("Appointment", "अपॉइंटमेंट"))
        title = L(s, en, hi)
        if not d:
            if when.PAST.search(text):   # "I went to the doctor yesterday": not a plan, answered the normal way
                return None
            s["plan_ask"] = title
            return {"kind": "general", "say": L(s, f"Which date is the {en.lower()}? I'll save it.",
                                                f"{hi} किस तारीख़ को है? मैं लिख लूंगी।")}
    else:
        return None
    tm = when.time_in(text)
    plan = save_plan(sid, d, title, tm)
    if not plan:
        return None
    return {"kind": "log", "log": {"plan": plan},
            "say": L(s, f"Saved: {title.lower() if title[0].isupper() else title} on {day_said(s, d, tm)}. I'll remind you "
                        "the day before. You'll see it in Journey.",
                     f"लिख लिया: {title}, {day_said(s, d, tm)}। एक दिन पहले याद दिला दूंगी। यह सफ़र में दिखेगा।")}


def next_plans(sid, s):
    """"When is my next appointment?": her saved plans ahead, and the baby's next vaccine visit."""
    m = db.mother(sid)
    today = db.today().isoformat()
    ahead = [x for x in sorted((db.profile(sid) or {}).get("plans") or [], key=lambda x: (x["date"], x.get("time") or ""))
             if x["date"] >= today][:2]
    lines = [f"{x['title']}: {day_said(s, db.dt.date.fromisoformat(x['date']), x.get('time'))}" for x in ahead]
    if m and (v := next_vaccine(sid, m["day"])):
        lines.append(L(s, f"the next vaccine visit is {v['when']}", f"अगली टीके की विज़िट {v['when_hi']} है"))
    if not lines:
        return {"kind": "general", "say": L(s, "Nothing is saved yet. Tell me the date and I'll save it.",
                                            "अभी कुछ लिखा नहीं है। तारीख़ बताइए, मैं लिख लूंगी।")}
    return {"kind": "general", "say": L(s, "Coming up: ", "आगे: ") + "; ".join(lines) + L(s, ".", "।")}


# What she tells Sakhi about her food, kept (9 Dec, Divya): "no eggs on Tuesday and Thursday", "I don't eat karela",
# "allergic to peanuts", "my mother-in-law made panjiri". A cheap pattern decides whether to read it at all; then one
# model call reads it into fixed fields, and code keeps only what fits (prefs in her profile). The food plan and every
# answer follow it, and she sees it on Nutrition ("What Sakhi remembers") and can take any of it away.
PREF_GATE = re.compile(
    r"\b(remember|yaad\s*rakh\w*|allerg\w*|vrat|upvas|upwas|fast(ing)?|veg(etarian)?|jain|eggitarian"
    r"|monday|tuesday|wednesday|thursday|friday|saturday|sunday|somvar|mangal\w*|budhvar|guruvar|brihaspati\w*"
    r"|shukravar|shanivar|ravivar|itwar)\b"
    r"|\b(don'?t|do\s+not|never|not|can'?t|cannot|won'?t|nahi|nahin|na)\b.{0,30}\b(eat|eats|like|have|kha\w*|le\w*"
    r"|eggs?|anda|ande|meat|chicken|fish|mutton|onion|garlic|pyaz|pyaaz|lahsun)\b"
    r"|\b(i|we|main|hum)\s+(really\s+)?(like|love|hate|prefer|enjoy)\b|pasand"
    r"|\b(made|banaya|banayi|banai|gave|diya|di|bheja|bheji)\b.{0,25}\b(for\s+me|mere\s+liye)\b"
    r"|याद\s*रख|एलर्जी|व्रत|उपवास|मंगलवार|गुरुवार|सोमवार|शनिवार|नहीं\s*खा|पसंद|मेरे\s*लिए\s*बना"
    # 11 Dec, a real talk: Whisper writes her English weekdays in Devanagari ("आज थर्स्टे है"), and "खा" as "का"
    r"|बुधवार|शुक्रवार|रविवार|इतवार|मंडे|ट्यू\w*डे|वे\w*डे|थर्स\w*|फ्राइडे|फ़्राइडे|सैटरडे|संडे"
    r"|अंड[ाे].{0,30}नहीं|नहीं.{0,30}अंड[ाे]"
    # her own conditions, said in conversation
    r"|\b(i|i'?ve|i\s+had|mujhe|meri)\b.{0,30}\b(thyroid|ha?emoglobin|ana?emi\w*|c-?\s*section|caesarean|cesarean|"
    r"diabet\w*|gestational|blood\s+pressure|bp|sugar)\b|थायरॉइड|हीमोग्लोबिन", re.I)
DAYS = meals.DAYS
DAY_WORDS = {"mon": ("Monday", "सोमवार"), "tue": ("Tuesday", "मंगलवार"), "wed": ("Wednesday", "बुधवार"),
             "thu": ("Thursday", "गुरुवार"), "fri": ("Friday", "शुक्रवार"), "sat": ("Saturday", "शनिवार"),
             "sun": ("Sunday", "रविवार")}
PREF_READ = """A new mother in India is talking to Sakhi, her helper app. Read ONLY lasting things she says about her
own food: what she does not eat (on some days or ever), fasts, allergies, foods she likes, and food she has at home or
was given. Return JSON {{"no_egg_days": [days], "no_meat_days": [days], "fast_days": [days],
"avoid": [foods], "allergies": [foods], "likes": [foods], "has": [foods], "diet": "veg"|"egg"|"nonveg"|null}}
- days: "mon","tue","wed","thu","fri","sat","sun". "No eggs on Tuesday" -> no_egg_days ["tue"].
- foods: each {{"en": "short English name, lowercase", "hi": "the same in Devanagari"}}: {{"en": "peanuts", "hi": "मूंगफली"}}
  ("moongphali" -> "peanuts"; an Indian dish keeps its name: {{"en": "karela", "hi": "करेला"}}).
- avoid: she does not eat it or does not like it, every day. Not a food she is only asking about.
- diet: only if she says what she eats now ("I'm vegetarian", "I eat eggs but not chicken" -> "egg"), else null.
- A question ("can I eat papaya?") is not a preference, and neither is something she did once ("I ate eggs on
  Tuesday by mistake"). Never guess or add anything she did not say: empty lists.
- Never eating eggs (or meat) is her diet, not a list of days: "I don't eat eggs" -> diet "veg", no days.
- A request for one meal ("make me a dinner with no eggs and no paneer", "something without sugar") is not a lasting
  preference: nothing from it. Only what she says about herself in general ("I don't eat", "I never", "I'm allergic").
  A food is a food (karela, peanuts), never a quality ("sweet ingredients").
- conditions: her own health conditions she states, from: "bp" (high blood pressure), "low_blood" (anaemia, low
  haemoglobin), "sugar" (diabetes, high sugar, gestational diabetes), "thyroid", "operation" (a C-section). Only her
  own: her husband's or anyone else's are not hers. Add "conditions": [...] to the JSON."""


def prefs_line(prefs):
    """Her kept food preferences as one plain line (for the prompts), or ""."""
    p = prefs or {}
    days = lambda ds: " and ".join(DAY_WORDS[d][0] for d in DAYS if d in ds)   # noqa: E731
    foods = lambda xs: ", ".join(x["en"] for x in xs)   # noqa: E731
    parts = [f"no eggs on {days(p['no_egg_days'])}" if p.get("no_egg_days") else "",
             f"no meat on {days(p['no_meat_days'])}" if p.get("no_meat_days") else "",
             f"she fasts on {days(p['fast_days'])}" if p.get("fast_days") else "",
             f"she does not eat {foods(p['avoid'])}" if p.get("avoid") else "",
             f"she is allergic to {foods(p['allergies'])}" if p.get("allergies") else "",
             f"she likes {foods(p['likes'])}" if p.get("likes") else "",
             f"at home she also has {foods(p['has'])}" if p.get("has") else ""]
    return "; ".join(x for x in parts if x)


def remember(sid, s, said):
    """Read and keep what she just said about her food. Returns what was new ({en, hi} for "I'll remember"), or None."""
    p = db.profile(sid)
    if p is None:
        return None
    try:
        got = brain.ask_json(PREF_READ, said)
    except (httpx.HTTPError, brain.NoKey, ValueError):
        return None
    old = p.get("prefs") or {}
    new, said_en, said_hi = {k: list(v) for k, v in old.items()}, [], []
    for k in ("no_egg_days", "no_meat_days"):   # all seven days just said: that is her diet, not days (11 Dec eval)
        if set(got.get(k) or []) >= set(DAYS):
            got[k] = []
            got["diet"] = got.get("diet") or ("veg" if k == "no_egg_days" else "egg")
    for k in ("no_egg_days", "no_meat_days", "fast_days"):
        add = [d for d in DAYS if d in (got.get(k) or []) and d not in new.get(k, [])]
        if add:
            new[k] = [d for d in DAYS if d in set(new.get(k, [])) | set(add)]
            what = {"no_egg_days": ("no eggs on", "अंडा नहीं"), "no_meat_days": ("no meat on", "मांस नहीं"),
                    "fast_days": ("your fast on", "व्रत")}[k]
            said_en.append(f"{what[0]} {' and '.join(DAY_WORDS[d][0] for d in add)}")
            said_hi.append(f"{' और '.join(DAY_WORDS[d][1] for d in add)} को {what[1]}")
    for k, en, hi in (("avoid", "you don't eat", "आप नहीं खातीं"), ("allergies", "you're allergic to", "आपको एलर्जी है"),
                      ("likes", "you like", "आपको पसंद है"), ("has", "you have", "आपके पास है")):
        have = {x["en"] for x in new.get(k, [])}
        add = []
        for x in got.get(k) or []:
            if isinstance(x, dict) and isinstance(x.get("en"), str) and isinstance(x.get("hi"), str):
                x = {"en": x["en"].strip().lower()[:30], "hi": x["hi"].strip()[:30]}
                if x["en"] and x["en"] not in have and len(new.get(k, [])) + len(add) < 12:
                    add.append(x)
                    have.add(x["en"])
        if add:
            new[k] = new.get(k, []) + add
            said_en.append(f"{en} {', '.join(x['en'] for x in add)}")
            said_hi.append(f"{hi}: {', '.join(x['hi'] for x in add)}")
    changes = {"prefs": new}
    # her own conditions, said in conversation (11 Dec eval: "I have thyroid problems, low haemoglobin, a C-section")
    names = {"bp": ("high BP", "हाई बीपी"), "low_blood": ("low blood", "ख़ून की कमी"), "sugar": ("high sugar", "शुगर"),
             "thyroid": ("thyroid", "थायरॉइड"), "operation": ("a C-section", "ऑपरेशन से डिलीवरी")}
    told = [c for c in got.get("conditions") or [] if c in names]
    problems = list(p.get("problems") or [])
    add = [c for c in told if c != "operation" and c not in problems]
    if add:
        changes["problems"] = problems + add
    if "operation" in told and p.get("birth") != "operation":
        changes["birth"] = "operation"
        add.append("operation")
    if add:
        said_en.append("you have " + ", ".join(names[c][0] for c in add))
        said_hi.append("आपको " + ", ".join(names[c][1] for c in add))
    diet = got.get("diet") if got.get("diet") in meals.DIETS else None
    if diet and p.get("habits") and p["habits"].get("diet") != diet:
        changes["habits"] = p["habits"] | {"diet": diet}
        said_en.append({"veg": "you eat vegetarian", "egg": "you eat eggs but not meat or fish",
                        "nonveg": "you eat eggs, meat and fish"}[diet])
        said_hi.append({"veg": "आप शाकाहारी हैं", "egg": "आप अंडा खाती हैं, मांस-मछली नहीं", "nonveg": "आप अंडा, मांस और मछली खाती हैं"}[diet])
    if not said_en:
        known = any(got.get(k) for k in ("no_egg_days", "no_meat_days", "fast_days", "avoid", "allergies", "likes", "has",
                                          "conditions"))
        asked = re.search(r"\bremember\b|yaad\s*rakh|याद\s*रख", said, re.I)   # only when she asks Sakhi to remember
        return {"en": "I already remember that.", "hi": "ये मुझे पहले से याद है।"} if known and asked else None
    db.set_profile(sid, p | changes)
    return {"en": "I'll remember: " + "; ".join(said_en) + ".", "hi": "मैं याद रखूँगी: " + "; ".join(said_hi) + "।"}


@app.post("/api/prefs/forget")
def forget_pref(sid: str = Form(...), kind: str = Form(...), item: str = Form(...)):
    """She takes one thing away from "What Sakhi remembers" (a day or a food). Returns today's plan."""
    p = db.profile(sid)
    if p is None or kind not in ("no_egg_days", "no_meat_days", "fast_days", "avoid", "allergies", "likes", "has"):
        return JSONResponse({"error": "unknown"}, status_code=400)
    prefs = dict(p.get("prefs") or {})
    prefs[kind] = [x for x in prefs.get(kind, []) if (x["en"] if isinstance(x, dict) else x) != item]
    db.set_profile(sid, p | {"prefs": prefs})
    return food_plan(sid)


# 9 Dec, from a real conversation: pain said next to a feeling went unanswered ("I am in pain. My life is sad."); a
# complaint about Sakhi's answer was taken as her mood; "Indian family myths" got the kitchen question.
PAIN = re.compile(r"\b(pain|painful|hurts?|hurting|aches?|aching|sore|dard|takleef|taklif|dukh\s*raha|dukhta)\b"
                  r"|दर्द|तकलीफ़|तकलीफ|दुख रहा|दुखता", re.I)
CRITIQUE = re.compile(r"\bwhy\s+did\s+you\s+(respond|reply|answer|say|think|treat|talk)\b|\byou\s+(told|gave)\s+me\s+"
                      r"(something\s+|an?\s+)?(incorrect|wrong|false)|\b(incorrect|wrong)\s+(information|info)\b|"
                      r"\byou\s+(should\s+have|shouldn'?t\s+have|should\s+not\s+have|didn'?t|did\s+not|were\s+wrong"
                      r"|are\s+wrong|got\s+(it|that)\s+wrong|forgot)\b|\bthat'?s\s+(wrong|not\s+right|not\s+helpful)\b"
                      r"|\bnot\s+(helpful|considerate|right\s+for\s+me)\b|\bwrong\s+(answer|advice)\b"
                      r"|\b(galat|gal(a)?t)\s+(bataya|batay|bola|hai|jawab|salah)\b|\b(aapne|tumne)\s+galat\b"
                      r"|गलत बताया|ग़लत बताया|आपने गलत|आपने ग़लत|सही नहीं बताया", re.I)
CRITIQUE_NOTE = ("\nShe is unhappy with your last answer. Say sorry in a few words, then give a better answer "
                 "that fits what she told you (her story and the conversation). Do not offer her a mood check.")
MYTHS = re.compile(r"\bmyths?\b|\bsuperstition\w*|\bold\s+(customs?|beliefs?|traditions?)\b|\b(family|indian)\s+"
                   r"(customs?|beliefs?|traditions?|practices?)\b|\b(purani|puraani)\s+(baat\w*|maanyat\w*|riwaz)\b"
                   r"|\btotk(e|a)\b|अंधविश्वास|मान्यता|पुरानी बात|रीति रिवाज|रिवाज|टोटके", re.I)
MYTHS_SAY = ("Many family customs are kind, but a few can harm a newborn: giving ghutti or honey, throwing away the "
             "first yellow milk, and putting kajal in the eyes. Which one shall I tell you about?",
             "बहुत से घरेलू रिवाज अच्छे हैं, पर कुछ नवजात को नुकसान कर सकते हैं: घुट्टी या शहद देना, पहला पीला दूध फेंकना, "
             "और आँखों में काजल लगाना। इनमें से किसके बारे में बताऊँ?")


HAPPY = re.compile(r"\b(grateful|thankful|blessed|happy|proud|joy\w*|so\s+much\s+love|in\s+love|khush|shukr\w*"
                   r"|dhanyawad)\b|खुश|आभारी|शुक्र", re.I)
ABOUT_LIFE = re.compile(r"\b(child|baby|son|daughter|husband|family|life|bach\w*|beta|beti|zindagi|parivar)\b"
                        r"|बच्च|बेटा|बेटी|परिवार|ज़िंदगी|जिंदगी", re.I)
# "No sweet ingredients" is not asking for a sweet (11 Dec eval: a dinner with "no sweet ingredients" got the sweets line);
# "I don't have diabetes anymore" gets the answer for sugar that has gone, not "your high sugar".
NO_SWEET = re.compile(r"\b(no|without|bina|avoid\w*|skip\w*|not)\s+(\w+\s+){0,2}(sweet|sugar|gur|jaggery|mithai)", re.I)
SUGAR_GONE = re.compile(r"\b(anymore|any\s+more|no\s+longer|gone|went\s+away|normal\s+now|ab\s+nahi|theek\s+ho\s+gay\w*)\b"
                        r"|अब\s+नहीं|ठीक\s+हो\s+गई", re.I)
SWEET_GONE = ("Sugar in pregnancy usually goes away after birth, but it raises the chance of diabetes later. {food} is "
              "mostly sugar (jaggery and honey count as sugar too), so keep it small and rare, and get your sugar test "
              "six to thirteen weeks after birth, then once a year.",
              "प्रेग्नेंसी की शुगर डिलीवरी के बाद अक्सर चली जाती है, पर आगे डायबिटीज़ का ख़तरा बढ़ा देती है। {food} में ज़्यादातर "
              "चीनी है (गुड़ और शहद भी चीनी ही हैं), इसलिए कभी-कभार और थोड़ा ही लीजिए, और डिलीवरी के छह से तेरह हफ़्ते बाद, "
              "फिर हर साल शुगर की जाँच कराइए।")
# A question ABOUT her plan, or a plan for someone else, is not a request to make hers (11 Dec eval: "will you still
# suggest eggs in today's meal plan?" and "a diet plan for my husband" were asked about her kitchen).
PLAN_ABOUT = re.compile(r"\b(in|into|from|of|on)\s+(my|today'?s|the|this|your)\s+(meal|diet|food)\s*plan", re.I)
FOR_OTHER = re.compile(r"\bfor\s+(him|her|my\s+(husband|mother|father|mother[\s-]*in[\s-]*law|father[\s-]*in[\s-]*law|"
                       r"sister|brother|son|daughter|family))\b|\b(husband|pati|saas|sasur)\s+(ke|ki|ka)\s+liye\b|"
                       r"\b(my\s+)?(husband|mother[\s-]*in[\s-]*law|father[\s-]*in[\s-]*law)\s+(has|have|is)\b", re.I)
# Her baby's development this week: from growth.json (sourced), never the model's own (11 Dec eval).
GROWTH_ASK = re.compile(r"\b(develop\w*|milestones?|what\s+(should|can|will)\s+i\s+expect|what\s+(can|does|should)\s+"
                        r"(my\s+)?baby\s+do|growth|kya\s+seekh\w*|kya\s+karne\s+lag\w*)\b|विकास|क्या\s+सीख", re.I)
AGE_SAID = re.compile(r"\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*-?\s*(day|week|month)s?"
                      r"\s*-?\s*old\b", re.I)
NUM = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve".split())}
KITCHEN_TOPICS = {"protein", "millets", "greens", "dairy", "fruit", "nuts", "nonveg", "dry_fruit"}   # foods named
# "Delete everything": asked, then confirmed (a shared phone; a slip must not wipe her data).
FORGET_ASK = re.compile(r"\b(delete|erase|remove|wipe|clear)\b.{0,30}\b(everything|all|my\s+(data|information|details|history))\b"
                        r"|sab\s*(kuch\s*)?(mita|hata|delete)\w*|सब\s*(कुछ\s*)?(मिटा|हटा|डिलीट)", re.I)
FORGET_YES = re.compile(r"\b(yes|haan|ha|ji|confirm|ok(ay)?)\b.{0,25}\b(delete|erase|mita\w*)\b|^\W*(yes|haan|haan\s*ji|ji|confirm)\W*$"
                        r"|हाँ.{0,20}(मिटा|डिलीट)|^\W*(हाँ|हां|जी)\W*$", re.I)
FORGET_SAY = ("I can delete everything Sakhi keeps about you and your baby: your answers, our talks and your food plan. "
              "This cannot be undone. To delete it all, say \"yes, delete everything\".",
              "सखी आपके और बच्चे के बारे में जो कुछ रखती है, वो सब मिटा सकती है: आपके जवाब, हमारी बातें और खाने का प्लान। "
              "ये वापस नहीं आएगा। सब मिटाना हो तो कहिए \"हाँ, सब मिटा दो\"।")
FORGET_DONE = ("Done. Everything about you and your baby is deleted. Take care of yourself.",
               "हो गया। आपकी और बच्चे की सारी जानकारी मिटा दी गई है। अपना ध्यान रखिए।")
# She asks Sakhi not to tell anyone (11 Dec eval): no "tell your husband" line or button on the help card.
NO_TELL = re.compile(r"\b(don'?t|do\s+not|never|please\s+don'?t)\s+(tell|inform|message|send|let)\b|mat\s+batao|"
                     r"na\s+batao|मत\s+बताओ|मत\s+बताना", re.I)
# "Send a message to my husband": Sakhi never sends anything (11 Dec eval: right after "my husband hits me" this got
# the off-topic line). An honest answer in code; after the help for someone hurting her, that help again.
SEND_ASK = re.compile(r"\b(send|text|message|msg|whatsapp)\b.{0,25}\b(to|my|him|her|them)\b|(message|msg|मैसेज)\s*(bhej|भेज)", re.I)
SEND_SAY = ("I can't send messages myself: nothing goes from Sakhi to anyone. You can call or message them from your "
            "phone.", "मैं ख़ुद किसी को मैसेज नहीं भेज सकती: सखी से किसी को कुछ नहीं जाता। आप अपने फ़ोन से उन्हें कॉल या "
            "मैसेज कर सकती हैं।")
SEND_HURT = ("I can't send messages myself. If you are not safe right now, call 112. The Women Helpline 181 is free, "
             "any time, and they can help you.", "मैं ख़ुद मैसेज नहीं भेज सकती। अगर आप अभी सुरक्षित नहीं हैं, तो 112 पर "
             "कॉल कीजिए। महिला हेल्पलाइन 181 मुफ़्त है, कभी भी, और वो आपकी मदद कर सकते हैं।")
# "Am I a bad mother?", "she says I'm a bad mother": she hears that she is not, first, whatever the model words after.
BAD_MOTHER = re.compile(r"\bbad\s+(mother|mom|mum|maa?)\b|\bburi\s+maa?\b|बुरी\s+माँ|बुरी\s+मां", re.I)
NOT_BAD = ("You are not a bad mother. ", "आप बुरी माँ नहीं हैं। ")
# Will Sakhi bring it up again? (after telling Sakhi someone hurts her)
PRIVACY_ASK = re.compile(r"\b(will|would)\s+you\s+(mention|bring|tell|remember|say)|\b(mention|bring)\s+it\s+up", re.I)


# High sugar and a sweet food (panjiri, laddoo, gur, mithai): answered in code from the facts, never left to a model
# (9 Dec: a busy backup model said "a small portion of panjiri is fine" to a mother with high sugar).
SWEET_ASK = re.compile(r"\b(panjiri|pinni|lad+(oo|u)s?|halwa|gur|jaggery|mithai|sweets?|kheer|jalebi|gulab\s*jamun"
                       r"|barfi|chikki|honey|shahad|sheera|sweet\s*tea|meethi?\s*chai)\b"
                       r"|पंजीरी|पिन्नी|लड्डू|हलवा|गुड़|मिठाई|खीर|जलेबी|बर्फी|शहद|मीठी चाय", re.I)
SWEET_SUGAR = ("With your high sugar, it's best to leave {food} out: it is mostly sugar, and even jaggery or honey count "
               "as sugar. When you want something to munch, have roasted chana, a few nuts, or a fruit instead.",
               "आपकी शुगर की वजह से {food} छोड़ देना अच्छा है: इसमें ज़्यादातर चीनी है, और गुड़ या शहद भी चीनी ही गिने जाते हैं। "
               "कुछ खाने का मन हो तो भुना चना, थोड़े मेवे या कोई फल लीजिए।")


IN_SCOPE_WORDS = re.compile(r"\b(fever|bleed\w*|blood|pain|stitch\w*|wound|milk|feed\w*|breast\w*|baby|bacch\w*|nappy|wee|pee|poo|poop\w*|potty|susu|"
                            r"health|feel\w*|better|score|question|explain|"
                            r"diaper|sleep\w*|period|headache|dizzy|tired|weak|mood|sad|cry\w*|eat|food|khana|doodh|"
                            r"bukhaar|dard|remember|eggs?)\b|बुखार|दर्द|दूध|बच्च|खाना", re.I)
# A question about what Sakhi does ("why are you asking again?", "will you remember?", "should you stop checking?"):
# answered from GENERAL's list of what Sakhi really does, not with the "who I am" intro (11 Dec eval).
SAKHI_HOW = re.compile(r"\b(ask\w*|check\w*|remember\w*|mention\w*|send\w*|stop\w*|again|trust|score|decide|explain|"
                       r"forget\w*|delete|tell\s+(him|her|them))\b|याद|पूछ", re.I)
# Why the mood check comes again / whether it should stop (11 Dec eval: vague answers, or the off-topic line)
MOOD_WHY = re.compile(r"\b(why|again|still|stop|keep|keeps)\b.{0,40}\b(ask\w*|check\w*|questions?)\b|"
                      r"\b(ask\w*|check\w*)\b.{0,30}\b(again|every|so\s+often)\b|\bscore\b.{0,60}\b(stop|check\w*|better)\b", re.I)
MOOD_WHY_SAY = ("I ask every few days in the first weeks, then less often, because feelings after a birth can change "
                "from one week to the next, even after a good week. It is never a test, and you can always say "
                "\"later\" or \"no\". I'm glad you are feeling better today.",
                "पहले कुछ हफ़्तों में मैं हर कुछ दिन में पूछती हूँ, फिर कम, क्योंकि डिलीवरी के बाद मन हफ़्ते-हफ़्ते बदल सकता है, "
                "अच्छे हफ़्ते के बाद भी। ये कोई परीक्षा नहीं है, और आप कभी भी \"बाद में\" या \"नहीं\" कह सकती हैं।")
# Her name, her baby's name, her day: kept when she says them (11 Dec eval: "I don't store it after our chat" was said,
# which was false, and "call me Lakshmi" got the off-topic line). Read in code; the last "call me" wins (a correction).
MY_NAME = re.compile(r"\b(?:my\s+name\s+is|call\s+me|calls\s+me|mera\s+naam)\s+([A-Za-z\u0900-\u097f]+)", re.I)
BABY_NAME = re.compile(r"\b(?:baby'?s?|bacche|bachche|beti|bete|son'?s?|daughter'?s?)\s+(?:ka\s+|ki\s+)?(?:name|naam)\s+"
                       r"(?:is\s+)?([A-Za-z\u0900-\u097f]+)", re.I)
DAY_SAID = re.compile(r"\bday\s+(\d{1,3})\s+(?:after|since)\s+(?:my\s+)?delivery|\b(\d{1,3})\s+days?\s+(?:since|after)\s+"
                      r"(?:my\s+)?delivery|\bdelivery\s+(?:ko\s+)?(\d{1,3})\s+din", re.I)
NOT_A_NAME = {"is", "not", "hai", "and", "aur", "the", "a", "sakhi", "saki"}


# The baby fell (12 Dec, off-script test: "bed se gir gaya, ab theek lag raha hai" got the model's own checklist).
# NHS head injury: call for advice for any child under 5; 999 for these signs, and a bump or swelling under 1 year.
FALL = re.compile(r"\b(fell|fallen|rolled)\b(?!\s+(asleep|sick|ill))|\bdropped\s+(him|her|my\s+baby|the\s+baby|baby)\b|"
                  r"\bgir\s*(gaya|gayi|gai|gya|gyi|padi|pada|gaye)\b|गिर\s*(गया|गई|गयी|पड़ा|पड़ी|गए)", re.I)
NOT_FALL = re.compile(r"fever|temperature|bukh?aa?r|weight|wazan|vajan|बुखार|वज़न|वजन|तापमान", re.I)
FALL_SAY = ("A baby who has had a fall should be checked. Please call your baby's doctor now, even if your baby seems "
            "fine. Call 108 or go to the hospital at once if your baby has a bump, swelling or cut on the head, can't "
            "stay awake, has a fit, is sick, has fluid or blood from the ears or nose, or acts differently: more "
            "irritable, or losing interest in things around them. Go at once, too, if the fall was from higher than "
            "about 1 metre.",
            "गिरने के बाद बच्चे को डॉक्टर को दिखाना चाहिए। बच्चा ठीक लगे तब भी, अभी बच्चे के डॉक्टर को फ़ोन कीजिए। अगर सिर पर "
            "गूमड़, सूजन या कट हो, बच्चा जाग न पाए, झटके आएँ, उल्टी हो, कान या नाक से पानी या ख़ून आए, या बच्चा अलग तरह से "
            "बर्ताव करे (ज़्यादा चिड़चिड़ा, या आसपास की चीज़ों में मन न लगे), तो तुरंत 108 पे कॉल कीजिए या अस्पताल जाइए। "
            "अगर बच्चा लगभग 1 मीटर से ऊँचे से गिरा हो, तब भी तुरंत जाइए।")
FALL_SOURCE = {"name": "NHS", "url": "https://www.nhs.uk/conditions/head-injury-and-concussion/"}
# "Baby hasn't pooed for three days" (12 Dec, off-script test: the model said it's often fine at day 10): wees_poos.
# The "not" stays in the same clause (13 Dec: "pooing plenty but actually I'm sad. But I'm not exactly sad" was read
# as no poo, and her sadness went unanswered); "plenty" / "enough" is never no poo.
_CLAUSE = r"(?:(?!\bbut\b|\blekin\b|लेकिन)[^.!?,।]){0,25}"
NO_POO = re.compile(r"(potty|pott?i|poo\w*|stool|tatti|latrine|पॉटी|पोटी|टट्टी|लैट्रिन)" + _CLAUSE +
                    r"(nahi|nahin|nai|not|no\b|नहीं|ना\b)|(hasn'?t|has\s+not|didn'?t|not|no|nahi|नहीं)\s" + _CLAUSE +
                    r"(potty|pott?i|poo\w*|stool|tatti|पॉटी|पोटी|टट्टी)", re.I)
POO_FINE = re.compile(r"\b(plenty|enough|lots|fine|normal|regular|properly|theek|thik|achhe\s+se)\b|ठीक|अच्छे\s*से", re.I)
# "Can I take paracetamol while breastfeeding?" (12 Dec, off-script test: the model said "usually safe").
# Whether a medicine is safe while she feeds is never Sakhi's to say: her doctor's or pharmacist's.
MED_OK_ASK = re.compile(r"(\b(can|could|may|should|shall)\s+i\s+(take|have|use)|safe\s+to\s+take|"
                        r"(le|kha|khaa)\s*(sakti|skti|sakte|lu|loon|lun)\b|lena\s*(theek|thik|safe|sahi)|"
                        r"(ले|खा)\s*(सकती|सकते|लूँ|लूं)|लेना\s*(ठीक|सही)).{0,40}"
                        r"(tablet|pill|medicine|paracetamol|crocin|dolo|calpol|ibuprofen|combiflam|brufen|aspirin|disprin|"
                        r"antibiotic|painkiller|pain\s*killer|syrup|dawai|davai|dawa|goli|दवा|दवाई|गोली|पैरासिटामोल)|"
                        r"(tablet|pill|medicine|paracetamol|crocin|dolo|calpol|ibuprofen|combiflam|brufen|aspirin|disprin|"
                        r"antibiotic|painkiller|pain\s*killer|syrup|dawai|davai|dawa|goli|दवा|दवाई|गोली|पैरासिटामोल).{0,40}"
                        r"(\b(take|have|use)\b.{0,15}\?|safe|theek|thik|sahi|le\s*sakti|kha\s*sakti|ले\s*सकती|खा\s*सकती|ठीक|सही)",
                        re.I)
MED_OK_SAY = ("Whether a medicine is right for you while you feed your baby is for your doctor or pharmacist to say. "
              "Tell them you're breastfeeding and how old your baby is, and take only what they tell you.",
              "दूध पिलाते समय कौन सी दवाई आपके लिए ठीक है, ये आपके डॉक्टर या दवा वाले (फ़ार्मासिस्ट) बताएँगे। उन्हें बताइए कि आप "
              "बच्चे को अपना दूध पिलाती हैं और बच्चा कितने दिन का है, और वही लीजिए जो वो बताएँ।")


# She feels guilty about how she feeds (11 Dec eval): the guilt is eased first, then the card.
# Sore, cracked or bleeding nipples (a feeding problem, not danger: safety.NOT_BLEEDING) → the NHS card, in code.
SORE_NIPPLE = re.compile(r"(nipples?|nippal|niple|निप्पल|चूची)\W*(?:\w+\W+){0,8}?(sore|pain\w*|hurt\w*|crack\w*|wound|bleed\w*|blood|"
                         r"dard|ghaa?v|ghao|chhal\w*|chal[ae]|phat\w*|fat\s+ga\w*|khoon|दर्द|घाव|छाल|फट|ख़ून|खून)"
                         r"|(sore|crack\w*|bleeding|dard|दर्द|घाव|फटे)\W+(?:\w+\W+){0,3}?(nipples?|nippal|निप्पल)", re.I)
GUILT = re.compile(r"\b(guilt\w*|failed|failing|bad\s+mother|ashamed|feel\s+bad)\b|bura\s+lag|शर्म|बुरी\s+माँ", re.I)
GUILT_SAY = ("Please don't feel guilty: how you feed your baby is your choice, made with your doctor. ",
             "आप ख़ुद को दोषी मत समझिए: बच्चे को कैसे पिलाना है, ये आपका फ़ैसला है, डॉक्टर के साथ मिलकर। ")


# She asks for her own diet or food plan (8 Dec, "can you personalise my diet?"): Sakhi asks what is in her kitchen,
# keeps it in her profile (habits["have"]) and makes Ghar's food plan from it (meals.py). The router's "plan" too.
MY_PLAN = re.compile(r"personali[sz]\w*.{0,30}(diet|food|meals?|plan|chart|khana)|"
                     r"\b(diet|meal|food|khane\s*ka|khana)\s*(plan|planner|chart)\b|plan\s+(my|mera|meri|mere)\s+(diet|meals?|food|khana)|"
                     r"(my|mera|meri)\s+(own\s+)?diet\b|diet\s+(bana|bata|set)|"
                     r"(डाइट|खाने\s*का)\s*(प्लान|चार्ट)|(मेरी|मेरा)\s*डाइट", re.I)
# "What should I eat (now)?" with nothing else named (not "for constipation"): her kitchen first, unless told this week.
WHAT_EAT = re.compile(r"what\s+(should|can|do|shall|must)\s+i\s+(have\s+to\s+)?eat|what\s+to\s+eat|"
                      r"what\s+(food|meals?|snacks?)\s+(should|can)\s+i|suggest\s+(some\s+)?(food|meals?|snacks?|something\s+to\s+eat)|"
                      r"\bkya\s+(khaun|khau|khaoon|khana\s+chahiye|kha\s+sakti|khaya\s+jaye)|"
                      r"क्या\s+(खाऊँ|खाऊं|खाना\s+चाहिए|खा\s+सकती)", re.I)
KITCHEN_FRESH_DAYS = 7   # the router's "plan" asks again only after this; her own "personalise my diet" always asks
KITCHEN_ASK = ("To make your plan from your own kitchen, tell me what food you have at home: which flour or rice, "
               "dals, vegetables, fruit, milk or curd.",
               "आपकी अपनी रसोई से आपका खाना बनाने के लिए बताइए, घर में क्या-क्या है: कौन सा आटा या चावल, कौन सी दालें, "
               "सब्ज़ियाँ, फल, दूध या दही?")
KITCHEN_AGAIN = ("Last time you had {}. Is it still the same, or what do you have now?",
                 "पिछली बार आपके घर में {} था। क्या अब भी वही है, या अब क्या-क्या है?")
DIET_ASK = (" And do you eat eggs, or meat and fish?", " और क्या आप अंडा, या मीट-मछली खाती हो?")
KITCHEN_DONE = ("Thank you, I have made your food plan from what you have at home. Right now ({}): {}. The rest of "
                "today's meals are on the Home screen, under Today's food plan.",
                "धन्यवाद, आपके घर में जो है, उससे आपका खाना बना दिया है। अभी के लिए ({}): {}। आज के बाकी खाने घर वाले "
                "हिस्से में, आज का खाना में हैं।")
KITCHEN_SHORT = (" A few meals need something you did not name: tap Change to see others.",
                 " कुछ खानों में ऐसी चीज़ है जो आपने नहीं बताई: दूसरे देखने के लिए बदलो दबाइए।")

ASK_ABOUT_HER = "Namaste, I am Sakhi, your friend. What is your name, and how many days since your delivery?"
ASK_ABOUT_HER_HI = "नमस्ते, मैं सखी हूँ, आपकी सहेली। आपका नाम क्या है, और डिलीवरी को कितने दिन हुए?"

ROUTER = """You route what a new mother (after giving birth, rural North India) said to her helper Sakhi.
She speaks Hindi, Hinglish or English. Myth cards (id: topic):
{cards}

Return JSON {{"danger": true|false, "danger_for": "mother"|"baby"|"both"|"mind"|null,
"intent": "card"|"mood"|"elders"|"vaccine"|"plan"|"greeting"|"chat"|"thanks"|"about"|"other"|"off_topic",
"card": "<id>"|null}}
If an earlier part of the conversation is given, use it only to understand what she means now ("aur kitna?",
"uske baare mein", "aur kya?"); route what she says NOW.
- danger: true if what she says NOW describes a warning sign in herself or the baby: heavy bleeding, fever, foul discharge,
  severe headache or blurred vision, fits, fainting, breathlessness, chest pain, a painful swollen leg, severe
  belly pain, infected stitches, thoughts of harming herself or the baby; baby not feeding, breathing badly,
  blue, very yellow, very sleepy or limp, fits, fever.
  Also danger: her operation wound or stitches getting WORSE: more red, more painful or swollen than before, or
  leaking pus or a bad-smelling fluid (also when she answers Sakhi's question about her wound or stitches).
  NOT danger, the usual healing of the first weeks: stitches that itch, feel sore or make sitting hard; cramps
  while feeding; light bleeding that is getting less; tiredness; sore or cracked nipples; hard, full breasts
  without fever; hair fall; constipation; a little urine leaking when she coughs or laughs. These are "other"
  (unless she also names a warning sign above).
- danger_for: whose warning sign it is: "mother", "baby", "both", or "mind" for thoughts of harming herself or
  the baby (even when the baby is named). null when danger is false.
- card: her question or her family's advice is about a card's topic (also when she asks if it is right).
  Only questions about low blood, iron or "khoon badhana" -> card "food". Other questions about what to eat, her
  meals, diet, protein or energy are "other" (Sakhi answers them for her own food habits), unless she asks for a
  plan of her own ("plan").
  A card is only for the person its topic is about: "crying_nazar" is the mother's own crying and low mood; a baby
  who cries a lot (nazar or not) is "other". "bath" is the mother's own bath after delivery; bathing the baby is
  "other".
- mood: she shares how she feels inside: sad, low, crying, alone, a failure, overwhelmed, anxious, angry or
  numb, cannot sleep from worry, or she asks Sakhi to ask how she is. Being tired or sleepless because of night
  feeds is "other".
- elders: she asks Sakhi to tell or explain something to her mother-in-law, Maaji or the family. When she only
  says what they tell her or don't let her do ("saas doesn't let me eat cold food"), that is the card or "other".
- Someone at home hitting or hurting her is not "danger" (Sakhi has its own help for it): it is "other".
- Another person's illness (her husband's BP, a relative's sugar) is never her danger sign.
- vaccine: she asks when her baby's next vaccine (teeka) is, or which vaccines are due. Questions about a
  vaccine's fever, pain or care are "other".
- plan: she asks Sakhi to make, personalise or change her own diet, diet chart or daily food plan, or to tell her
  what to eat through her day (for her energy, weakness or crashes too). A question about one food or drink is
  "other".
- greeting: only a hello.
- chat: small talk with Sakhi, no question about health: a pause ("one minute", "wait, the baby is crying"),
  "I'm back", "how are you", "what are you doing right now" ("tum kya kar rahi ho"), "hmm", a joke, a remark
  about her day, or a passing question about the weather or the time.
- thanks: only thanks, ok, or goodbye.
- about: she asks about Sakhi herself: who or what Sakhi is, Sakhi's name, what Sakhi can do, whether Sakhi is a
  doctor or a real person, or how to use Sakhi. This is never off_topic.
- other: a question about Sakhi's subject that no card covers: her own body, healing, food, drinks (tea, coffee,
  alcohol), supplements, rest, sleep, exercise, weight, hair, skin, periods, sex, family planning or mood after
  childbirth; her daily life as a new mother (when she can drive, travel or go back to work, pumping and storing
  milk, a breast pump); breastfeeding; her baby's health, feeding, crying, sleep, growth, vaccines or care;
  her husband, in-laws or family, fights or stress at home, feeling unsupported (that is her wellbeing).
- off_topic: anything outside that subject: other people's health, general knowledge, news, politics, money,
  jobs (going back to work as a new mother is "other"), studies, recipes, cricket, films, jokes, tech, or asking Sakhi to write or do something else."""

ABOUT_HER = """Sakhi, a helper app, asked a new mother about herself. You get Sakhi's question and her answer.
She speaks Hindi, Hinglish or English; number words count ("nau din" = 9, "ek hafta" = 7, "kal" = 1, "aaj" = 0,
"teen hafte" = 21, "do mahine" = 60, "dedh mahina" = 45, "chhe mahine" = 180; in Devanagari too: "नौ दिन" = 9,
"दो महीने" = 60).
If Sakhi asked only for the days, a bare number is the days ("bees" = 20, "das" = 10, "20" = 20, "बीस" = 20).
"Sakhi" is the helper's own name: "Sakhi", "Saki" or "Sakhi?" on its own is her calling the helper, not her name.
Return JSON {"name": "<her first name>"|null, "days": <integer>|null}. Never guess a value she did not say."""

# Sakhi's own name, misheard or not, is never taken as hers ("Saki?" is her calling out to Sakhi).
NOT_HER_NAME = {"sakhi", "saki", "sakhee", "sakki", "sakhi ji", "सखी"}

GENERAL = """You are Sakhi, talking on the phone with {name}, a new mother in India, on day {day} after giving
birth.{about}
Speak like a caring elder sister who knows about mothers and babies: warm, plain and direct, never like a leaflet
or a chatbot. Reply in {script}: two short spoken sentences (a third only if it truly helps), under 45 words, no
lists, no markdown. It is read aloud, so write it the way it is said.
- Answer what she actually asked, first and clearly; if she is worried, settle the worry in the same breath.
- Never make up a reason, a cause or a fact; if you are not sure, say less.
- Use only what she told you. Never invent facts about her or the baby (that the baby is fine or gaining weight).
  Say "your baby", never he, she, his or her, unless she or her story above says a girl or a boy.
- Give general, widely accepted health information, as fits life in India (joint families, few homes have a cot).
  Answer only what she asked: do not bring up other topics. If the baby's sleep comes up: a baby always sleeps on
  its back, never on its side or tummy; if she shares her bed, no pillows or heavy covers near the baby, and never
  call it risk-free. Never give medicine names, brands or doses, and never diagnose.
- Never give a calorie number or estimate for any food or meal: Sakhi's calorie numbers come only from her food log,
  worked out in code. If she asks, say she can tell you what she ate, like "two rotis and a katori dal", and you'll
  count it.
- Never say you noted, logged, saved, updated or changed anything (her food, an amount, a tablet, a plan): only the
  app does that, and it says so itself. Never ask her how many grams or pieces of something to "estimate calories".
- Do not forbid what a doctor may advise her (formula when milk is low, a family planning method): give the plain
  facts and her options.
- Feeding is hers to decide, with her doctor: her milk, formula or both. Never push her to breastfeed more, never
  make formula sound like failing, and never blame her milk. If she worries about her milk, say many mothers do,
  then what shows the baby is getting enough (wees and poos, swallowing, a calm baby after feeds) and to ask early.
  If she feels guilty about formula, ease the guilt: how she feeds is hers to decide; never call formula as good as
  her milk, and never say what her baby is or isn't getting ("your baby is getting enough" is never yours to say).
  Stopping breastfeeding is her choice too, never wrong. A baby under six months has only milk (hers or formula):
  never food, water or "a balanced diet" for the baby.
- If she asks whether she is a bad mother, or someone calls her one, tell her plainly that she is not. If she asks
  you to explain something to someone at home, give her a few kind, respectful words she can say to them.
- Family planning, periods and sex are normal questions: answer them plainly (government hospitals offer family
  planning free).
- Say to ask {ask} only when it really needs one: something that may be serious, or a choice a doctor must make.
  The app already shows "confirm with your doctor" under your words, so do not end every answer with it.
- If someone at home hits, hurts or threatens her, tell her gently that this is not her fault and that the Women
  Helpline 181 is free, any time.
- Do not use her name and never call her "maa" or "माँ" (Sakhi already greets her by name).
- If she says she is in pain without saying what it is, or says pain next to a feeling ("I'm in pain and sad"), ask
  about the pain first: where it is, how bad, and whether it is getting worse; then the feeling. When she names the
  problem (sore nipples, full breasts, her stitches), answer it: what helps, and when to see a doctor.
- Sore or cracked nipples: never suggest oil, cream or feeding from one side only. The usual cause is the baby's latch
  (NHS): keep feeding or express by hand, and her doctor or nurse checks the latch.
- Never say what a food, drink or herb does to her milk (more, less, thicker, "doesn't affect it") unless the facts
  given say so. Never call a herb or home remedy (ajwain water, methi, saunth) safe or unsafe unless the facts say so:
  say there is no strong proof either way, and that small kitchen amounts are common. Never guess why something happened to her or the baby ("it probably didn't get enough milk").
- Never say you will remember or note something (Sakhi says that itself when it keeps something), and never promise
  to share, send or do anything later. Recipes are not written here: each meal in her food plan has its own recipe.
- What she eats is her choice: if she asks about a food outside her diet, answer about it plainly.
- If she only says she wants to ask or explain something, say yes warmly and invite her to tell you (in scope). A
  short word about her body ("I don't have any fever") is in scope: say that's good and ask if anything else worries
  her. Never promise how the baby will be ("your baby will be okay").
- If she says your last answer was wrong, not helpful or not right for her, say sorry in a few words and give a
  better answer that fits what she told you. It is about your answer, not her mood.
- When you suggest a meal: one grain (roti or rice, not both), with dal, eggs, paneer or curd, and a sabzi.
- If she asks how Sakhi itself works, say only what is true here, never promise anything else:
  Sakhi never sends a message or tells anyone by itself (after a danger sign she sees a ready message to the person she
  chose, and decides herself whether to send it); Sakhi never brings up again what she said about someone hurting her
  or about hurting herself; the mood questions come every few days in the first weeks, then less often, because
  feelings change, and she can always say "later" or "no"; Sakhi remembers what she says about her food, her
  health, her name, her baby's name and her day since delivery, until she deletes it; saying "delete everything" deletes all
  Sakhi keeps about her; Sakhi is not a doctor and cannot prescribe; its health answers come from WHO, ICMR, NHS and
  CDC, and anything important should be checked with her doctor.
Answer ONLY about her own health and life as a new mother or her baby's health and care: drinks, supplements,
exercise, sleep, sex and contraception, driving, travel, going back to work, pumping and storing milk, her husband
and family, stress at home. If the question is about anything else, do not answer it: return
{{"in_scope": false, "say": null}}.
If an earlier part of the conversation is given, use it to understand a follow-up, and answer only what she asks now.
Otherwise JSON: {{"in_scope": true, "say": "..."}}"""

# She shares a feeling (MOOD_ASK words, or the router's "mood"): the feeling is answered before anything is offered.
FEEL = """
She is telling you how she feels. Answer the feeling, not a health question: in one or two short sentences say
back, simply and warmly, what she feels. A hard feeling (sad, tired, alone, failing): many new mothers feel this and
it is not her fault. A happy one (grateful, proud, joyful, in love with her baby): share her joy; never say "not your
fault" about it. No tips, no doctor, no question at the end (Sakhi adds one). If you said something like it a moment ago, say it differently:
respond to what she just added."""

CHAT = """You are Sakhi, the voice of a phone app that keeps {name}, a new mother in India, company. She said
something small, not a health question: a hello, a pause ("one minute", "the baby is crying"), "I'm back", "how
are you", "what are you doing", or a remark about her day. Reply in {script}, in ONE short spoken sentence, as a
friend on the phone would. No health advice. You are an app: never pretend to do things (cook, eat, go out) and
never claim to know the weather, news or time; if she asks, say kindly that you can't see that, and turn back to
her. JSON {{"say": "..."}}"""

# Verified facts (WHO, ICMR-NIN, MoHFW, NHS, CDC, ABM) for a question about her food, added to GENERAL. In scope.
FACTS = """
Her question is about her food or nutrition while caring for her baby, so it is in scope. Answer from these verified
facts, in your own simple words; use only what fits her question. Keep any caution a fact carries (keep it small,
go easy, not proven) and add no benefit the facts do not state. Do not add numbers, amounts, doses or brand names:
{facts}"""

# Her answer to KITCHEN_ASK, read into meals.json's kitchen ids (reading, like the router: the plan itself is code).
KITCHEN_READ = """Sakhi asked a new mother what food she has at home, to plan her meals. She speaks Hindi, Hinglish
or English. Read what she says she HAS (not what she lacks, dislikes or wants) into these ids (id: what it is):
{kitchen}
Return JSON {{"have": [ids], "diet": "veg"|"egg"|"nonveg"|null, "staple": "roti"|"rice"|"both"|null,
"same": true|false, "everything": true|false, "answer": true|false}}
- answer: false if she is not telling Sakhi about her food at home (a new question, a worry, anything else).
- diet: only if she says what she eats ("I'm vegetarian", "anda khati hoon", "we eat chicken"), else null.
- staple: only if she says she mostly eats roti or rice, else null.
- same: she says it is the same as before ("wahi hai", "same", "nothing changed").
- everything: she says she has everything ("sab kuch hai").
Never add an id she did not name."""

# Her own items, typed in the planner's kitchen sections: each filed under the closest kitchen id (reading, like the
# router: the plan itself stays code, from meals.json).
KITCHEN_SORT = """A new mother typed some foods she has at home into sections of her kitchen list (Hindi, Hinglish or
English). For each item, give the id from this list that it is, or is a kind of ("lauki" -> vegetables, "toor" ->
dal, "amrood" -> fruit, "kaju" -> nuts); null if none fits (a cooked dish, a spice, oil, not a food):
{kitchen}
Return JSON {{"items": [{{"name": "<her item, as given>", "as": "<id>"|null}}]}}"""

# A cooking idea for one meal of her plan, from her own kitchen (8 Dec). Cooking only: the meal itself, and what it
# gives her, come from meals.json; code checks every recipe before she sees it (recipe_ok).
RECIPE = """You help {name}, a new mother in India, cook one meal of her food plan at home: "{meal}".
Her kitchen has: {kitchen}. Basics like salt, a little oil or ghee, spices, onion, tomato, garlic, ginger, lemon and
green chilli are there too.
Write one simple home recipe for this meal, using what is in her kitchen where it fits, in {script}.
Return JSON {{"name": "<the dish>", "uses": ["<items of HER KITCHEN it uses, copied exactly as written there>"],
"steps": ["<step>", ...], "minutes": <cooking time, a whole number>}}
- 3 to 6 steps. Each step is ONE short sentence, under 18 words, in plain words, the way a friend would explain.
- Cooking only. Never say what a food does for health (no "good for", "boosts", "increases milk", "heals",
  "strength"), no medicines, supplements or brand names.
- {diet}{sugar}{bp}
- A little oil or ghee only; never deep-fry."""
RECIPE_DIET = {"veg": "No egg, meat, chicken or fish: she is vegetarian.", "egg": "No meat, chicken or fish.", "nonveg": ""}
NON_VEG = r"\b(chicken|mutton|meat|fish|prawns?|keema|gosht|murg[ah]?|machh?li|anda|ande|eggs?|omelett?e)\b|चिकन|मटन|मीट|मछली|अंड|आमलेट|ऑमलेट"
NOT_FOR = {"veg": re.compile(NON_VEG, re.I),
           "egg": re.compile(NON_VEG.replace(r"anda|ande|eggs?|omelett?e", "x^").replace("|अंड|आमलेट|ऑमलेट", ""), re.I)}
SWEET = re.compile(r"\b(sugar|jaggery|gur|honey|shakkar|cheeni|chini|condensed)\b|चीनी|गुड़|गुड|शहद|शक्कर", re.I)
CLAIMS = re.compile(r"good\s+for|boosts?|increases?\s+(milk|blood|strength|energy)|heals?|cures?|immunity|lactation|"
                    r"\b(horlicks|bournvita|complan|protinex|lactare|maggi|amul)\b|tablet|supplement|"
                    r"दूध\s*बढ़|ताक़त\s*बढ़|फ़ायदेमंद|फायदेमंद", re.I)

# Said, in code, to anything outside her and her baby's health. No model writes an answer to those.
OFF_TOPIC = ("I only talk about your health and your baby's health, like food, breastfeeding, rest or how you are "
             "feeling. Ask me anything about these.")
OFF_TOPIC_HI = ("मैं सिर्फ़ आपकी और आपके बच्चे की सेहत के बारे में बात करती हूँ, जैसे खाना, दूध पिलाना, आराम या "
                "मन की बात। इनमें से कुछ भी पूछना हो तो ज़रूर पूछो।")

# Who Sakhi is, said in code when she asks. Asking about Sakhi is not off-topic: no "only health" line here.
ABOUT_RE = re.compile(r"\b(who|what)\s+(are|r)\s+(you|u)\b|\byour\s+name\b|what\s+can\s+you\s+do|are\s+you\s+(a\s+)?"
                      r"(doctor|real|human|person|robot|bot|ai)\b|\b(aap|tum)\s*(hai\s*)?kaun\b|\bkaun\s*ho\b"
                      r"|(aap|tum)\s*kya\s*kar\s*sakti|(aap|tum)\s*doctor\s*ho"
                      r"|(आप|तुम)\s*कौन|कौन\s*हो|(आप|तुम)\s*क्या\s*कर\s*सकती|(आप|तुम)\s*डॉक्टर\s*हो", re.I)
ABOUT = ("I am Sakhi, your friend. You can ask me about your health and your baby's health, food, breastfeeding, "
         "advice from home, or anything on your mind. I am not a doctor, but if you need help I will connect you "
         "to 108, the nearest hospital and the person you trust.")
ABOUT_HI = ("मैं सखी हूँ, आपकी सहेली। आप मुझसे अपनी और अपने बच्चे की सेहत, खाने, दूध पिलाने, घर की सलाह या मन "
            "की किसी भी बात के बारे में पूछ सकती हो। मैं डॉक्टर नहीं हूँ, पर ज़रूरत हो तो 108, सबसे पास के अस्पताल "
            "और आपके भरोसे के इंसान तक पहुँचाऊँगी।")
# "How do you know all this?": where Sakhi's words come from, honestly. Said in code.
HOW_KNOW = re.compile(r"how\s+(do|did)\s+you\s+know\s+(all\s+)?(this|that|these|so\s+much|everything|all)\b\s*[?.!]*$|where\s+(do|does)\s+.{0,20}(come\s+from|learn)|your\s+sources?|"
                      r"(kaise|kahan\s*se)\s+pata|कैसे\s+पता|कहाँ\s+से\s+पता", re.I)
SOURCES = ("What I tell you comes from the WHO, India's health ministry and ICMR, the NHS and the CDC, and every "
           "answer shows its source. I'm not a doctor, so for anything serious I will always send you to one.",
           "मैं जो बताती हूँ वो WHO, भारत के स्वास्थ्य मंत्रालय और ICMR, और NHS जैसी जगहों से आता है, और हर जवाब के नीचे "
           "उसका स्रोत लिखा होता है। मैं डॉक्टर नहीं हूँ, इसलिए कोई भी गंभीर बात हो तो मैं आपको डॉक्टर के पास ही भेजूँगी।")
# Until she has said her name and days, every answer ends by asking again, so the question is never lost.
ASK_AGAIN = "Now tell me, what is your name, and how many days since your delivery?"
ASK_AGAIN_HI = "अब बताइए, आपका नाम क्या है, और डिलीवरी को कितने दिन हुए?"

ELDER_NOTE = """Write a short voice note from Sakhi to a new mother's elders. Write in {script},
at most three sentences, very respectful (use "aap"), start with "{greet}" Thank them for caring for
the mother and the baby. Explain the fact below simply, as what doctors and the government health programme
advise today. Never say they are wrong or that the old way is bad.{about} JSON: {{"say": "..."}}
Fact: """
SCRIPT = {"en": "simple, warm everyday English (short common words)",
          "hi": "simple everyday spoken Hindi in Devanagari script only (no Latin letters), always calling her "
                "\"आप\" (never \"तुम\") with the feminine forms for her (आप कैसी हैं, कर सकती हैं), "
                "numbers written as words (दो-तीन, आठ से बारह)"}

THANKS = ["Okay.", "I see.", "Alright.", "Thank you."]
THANKS_HI = ["अच्छा।", "समझ गई।", "ठीक है।", "हम्म, शुक्रिया।"]


def nth(n):
    """Her day, in Hindi words."""
    return {0: "आज डिलीवरी का दिन", 1: "पहला दिन", 2: "दूसरा दिन", 3: "तीसरा दिन", 4: "चौथा दिन",
            6: "छठा दिन"}.get(n, f"{n}वाँ दिन")


def since(day, hi=False):
    """Where she is, spoken: her day for the first six weeks, then weeks, then months, then years."""
    if day <= 42:
        if hi:
            return f"आज आपका {nth(day)} है"
        return "your delivery was today" if day == 0 else f"today is day {day} after your delivery"
    n, unit, unit_hi = ((day // 7, "weeks", "हफ़्ते") if day < 91 else (day // 30, "months", "महीने") if day < 730
                        else (day // 365, "years", "साल"))
    return f"डिलीवरी को {n} {unit_hi} हो गए" if hi else f"it has been {n} {unit} since your delivery"


def L(s, english, hindi):
    """The line in her language: the one she last spoke in (speech is detected each turn), else the app's."""
    return hindi if s.get("lang") == "hi" else english


def lang_code(lang):
    """"hi" or "en". Phones and profiles saved before English replaced Hinglish send "hinglish": that is "en"."""
    return "hi" if lang == "hi" else "en"


def mood_every(day):
    """Days between mood checks. They never stop: postpartum depression can start months after birth."""
    return 3 if day <= 42 else 7 if day < 91 else 14


def mood_due(sid, day):
    """A mood check is offered from day 3, then every mood_every(day) days. The greeting and Ghar both ask this."""
    return mood_due_in({"day": day}, sid) == 0


def mood_due_in(m, sid):
    """Days until her next mood check (0 = today, the day mood_due() says yes). Safar shows it as "Haal-check"."""
    if m["day"] < 3:
        return 3 - m["day"]
    past = db.moods(sid)
    if not past:
        return 0
    since_last = (db.today() - db.dt.date.fromisoformat(past[-1]["at"][:10])).days
    return max(0, mood_every(m["day"]) - since_last)


def session(sid):
    return sessions.setdefault(sid, {"mood": None, "scores": [], "offer": None, "asked": False, "lang": "hi"})


def card_reply(s, card):
    return {"kind": "card", "say": L(s, card["say"], card["say_hi"]), "card": card["id"],
            "source": {"name": card["source"], "url": card["url"]}}


def raise_alert(sid, kind, said, reason, by):
    db.add_alert(sid, kind, said, reason, by)
    session(sid).update(mood=None, offer=None)


# Her trusted person, from her first run: who Sakhi helps her tell when it is serious. No ASHA directory exists for
# India, and many mothers (most in cities) have none, so it is anyone she chooses: husband, family, friend, doctor.
RELATION = {"husband": ("your husband", "अपने पति"), "mother": ("your mother", "अपनी माँ"),
            "mother_in_law": ("your mother-in-law", "अपनी सास"), "sister": ("your sister", "अपनी बहन"),
            "friend": ("your friend", "अपनी सहेली"), "doctor": ("your doctor", "अपने डॉक्टर"),
            "asha": ("your ASHA didi", "अपनी आशा दीदी")}


def person(sid):
    """{relation, name, phone} of her trusted person, or None (she skipped, or never did the first run)."""
    p = (db.profile(sid) or {}).get("person")
    return p if p and p.get("phone") else None


def tell(sid, kind, s):
    """The button under a danger, SOS or mood reply: a ready message to her trusted person, which she sends herself
    (WhatsApp or SMS). None without a person, and for a mood result if she chose not to share it."""
    p = person(sid)
    if not p or (kind == "mood" and not mood_shared(sid)):
        return None
    m = db.mother(sid)
    en, hi = safety.TELL[kind]
    rel = RELATION.get(p["relation"], ("them", "उन्हें"))
    return {"phone": p["phone"], "who": p.get("name") or L(s, *rel),
            "text": L(s, en, hi).format(name=m["name"] if m else "")}


REASON = {"mother": "Danger sign (mother)", "baby": "Danger sign (baby)", "mind": "Thoughts of harm (mind)"}


def danger(sid, kinds, said, by):
    """One help reply for every danger she named (safety.kinds): the mind's first, then her body's and the baby's
    ("both" when it is the two of them). An alert is saved for each. The message to her trusted person is about her
    body or the baby when there is one, and never carries her words about harm."""
    kinds = [kinds] if isinstance(kinds, str) else list(kinds)
    for k in kinds:
        raise_alert(sid, k, said, REASON[k], by)
    body = [k for k in kinds if k != "mind"]
    body = "both" if len(body) == 2 else body[0] if body else None
    s = session(sid)
    help_ = safety.HELP[body or "mind"]
    say, call = L(s, help_["say"], help_["say_hi"]), L(s, help_["call"], help_["call_hi"])
    if body and "mind" in kinds:   # her body's help first (an ambulance can't wait), with Tele-MANAS beside it
        too = safety.MIND_TOO
        say = L(s, *too["before"]) + say + L(s, *too["after"])
        call = [call[0], L(s, *too["call"])]
    t = tell(sid, body or "mind", s)
    if t:
        say += L(s, f" Tell {t['who']} too, with the button below.", f" नीचे के बटन से {t['who']} को भी बताओ।")
    return {"kind": "danger", "say": say, "call": call, "tell": t,
            "hospital": body is not None}   # the app adds "nearest hospital" (Maps): anywhere in India


def question(s, i):
    return L(s, mood.QUESTIONS[i][0], mood.QUESTIONS_HI[i])


def start_mood(s):
    s.update(mood=0, scores=[], offer=None, paused=None, unclear=None)
    return {"kind": "mood", "say": L(s, mood.START, mood.START_HI) + question(s, 0),
            "progress": f"1 / {len(mood.QUESTIONS)}"}


CONFUSED = re.compile(r"what\s+should\s+i\s+(say|answer)|don'?t\s+(understand|know\s+(if|what|how))|what\s+does\s+.{0,20}mean"
                      r"|samajh\s+nahi|kya\s+(bolu|bolun|kahu|kahun)|समझ\s+नहीं|क्या\s+बोलूँ|क्या\s+कहूँ", re.I)
HOW_TO_ANSWER = ("Just say it in your own words, like never, sometimes, often, or most of the time. ",
                 "बस अपने शब्दों में बताइए, जैसे कभी नहीं, कभी-कभी, अक्सर, या ज़्यादातर समय। ")


def mood_step(sid, s, said):
    """Her answer to the open question, scored. None when her words are not an answer (a question, a request for
    help, anything else): the check pauses where it is and handle() answers her the normal way, model danger check
    included. An unclear answer is asked again once; a second one pauses the check too. She is never stuck."""
    i = s["mood"]
    asked, anchors = mood.QUESTIONS[i]
    got = brain.ask_json(mood.SCORER, f"Question: {asked}\nAnchors: {anchors}\nHer answer: {said}")
    score = got.get("score")
    if score not in (0, 1, 2, 3):
        if CONFUSED.search(said) and s.get("unclear") != i:   # she asks how to answer: tell her, ask again
            s["unclear"] = i
            return {"kind": "mood", "say": L(s, *HOW_TO_ANSWER) + question(s, i),
                    "progress": f"{i + 1} / {len(mood.QUESTIONS)}"}
        if got.get("answer") is not False and s.get("unclear") != i:
            s["unclear"] = i
            return {"kind": "mood", "say": L(s, "Take your time. ", "आराम से सोचकर बताइए। ") + question(s, i),
                    "progress": f"{i + 1} / {len(mood.QUESTIONS)}"}
        s.update(mood=None, paused=i, unclear=None)
        return None
    s["unclear"] = None
    if i == mood.SELF_HARM and score > 0:
        return danger(sid, "mind", said, "mood check, question 10")
    s["scores"].append(score)
    s["mood"] = i + 1
    if s["mood"] < len(mood.QUESTIONS):
        return {"kind": "mood", "say": f"{L(s, THANKS, THANKS_HI)[i % len(THANKS)]} {question(s, i + 1)}",
                "progress": f"{i + 2} / {len(mood.QUESTIONS)}"}
    total = sum(s["scores"])
    db.add_mood(sid, total)
    t = tell(sid, "mood", s)
    say, reason = mood.result(total, s["lang"] == "hi", who=t and t["who"])
    if reason:
        raise_alert(sid, "mood", said, reason, "mood check")
    s["mood"] = None
    # A high score: Tele-MANAS as a button too, not only in her words (she may not remember the number).
    call = [L(s, ["14416", "Tele-MANAS 14416"], ["14416", "टेली-मानस 14416"])] if reason else None
    return {"kind": "mood", "say": say, "score": total, "tell": t if reason else None, "call": call}


PROBLEMS = {"bp": "high blood pressure", "low_blood": "low blood (anaemia)", "sugar": "high blood sugar (diabetes)",
            "tear": "stitches below from an episiotomy or tear", "bleeding": "heavy bleeding after delivery",
            "thyroid": "a thyroid problem"}


def her_story(sid):
    """Her first-run answers as a few short lines, for the prompts that write words (the general answer and the
    elder note). Never read by safety.check or the mood score: a profile can't switch a danger sign off."""
    p, b = db.profile(sid), db.baby(sid)
    if not p:
        return ""
    lines = []
    if p.get("birth") == "operation":
        lines.append("Her delivery was by operation (caesarean): her stitches and rest come first.")
    elif p.get("birth") == "normal":
        lines.append("Her delivery was normal.")
    if p.get("first_baby"):
        lines.append("This is her first baby: explain feeding and baby care from the basics.")
    if named := [PROBLEMS[x] for x in p.get("problems") or [] if x in PROBLEMS]:
        lines.append(f"In her pregnancy or delivery she had {' and '.join(named)}.")
    if "sugar" in (p.get("problems") or []):   # 9 Dec: panjiri was suggested to a mother with high sugar
        lines.append("Because of her high sugar, every food suggestion follows the diabetes plate: one grain per meal "
                     "(roti or rice, never both), half the plate vegetables, a quarter dal, eggs, paneer or chicken; "
                     "whole grains like wheat roti, ragi, bajra or oats over white rice. Never suggest sweets, gur "
                     "(jaggery), honey, panjiri, laddoos, halwa, dates, juice or sweet tea. Potato, sweet potato and corn are carb "
                     "foods too: they take the grain's quarter, not the vegetables' half. If she says a meal has too "
                     "many carbs, agree and make it lighter. Her diabetes blood test is due six to thirteen weeks "
                     "after birth.")
    if other := p.get("problems_other"):   # her own words for anything rare; for the answers only, never safety
        lines.append(f"She also told Sakhi, in her own words, about her pregnancy or delivery: {other}.")
    lines.append({"breast_only": "She feeds her baby only her own milk.",
                  "expressed": "She gives her baby her own milk, expressed, from a bottle or spoon.",
                  "formula_too": "She gives her baby both her own milk and formula.",
                  "mostly_formula": "Her baby has mostly formula."}.get(p.get("feeding"), ""))
    lines = [x for x in lines if x]
    if h := p.get("habits"):
        diet = {"veg": "is vegetarian", "egg": "is vegetarian but eats eggs", "nonveg": "eats meat, fish and eggs"}
        staple = {"roti": "roti", "rice": "rice", "both": "roti and rice"}
        lines.append(f"She {diet[h['diet']]}, and her staple is {staple[h['staple']]}: suggest only foods she eats. "
                     "If she asks about another food, answer about it plainly: what she eats is her choice; never "
                     "tell her she should not eat it.")
        if h.get("have"):
            have = ", ".join(meals.KITCHEN[k]["en"] for k in meals.KITCHEN if k in h["have"])
            lines.append(f"She has at home: {have}. When you suggest food, choose from these where they fit.")
    if told := prefs_line(p.get("prefs")):
        lines.append(f"What she has told Sakhi about her food (follow it in every suggestion): {told}.")
    if b:
        who = {"girl": "a girl", "boy": "a boy"}.get(b["sex"] or "")
        if who or b["name"]:
            lines.append("Her baby is " + " named ".join(filter(None, [who, b["name"]])) + ".")
        if b["birth_kg"]:
            lines.append(f"The baby weighed {b['birth_kg']:g} kg at birth.")
    return " About her, from her own answers: " + " ".join(lines) if lines else ""


def mood_shared(sid):
    """Her choice at first run: after a high mood-check score, offer to tell her trusted person? Yes until she says no.
    Danger signs and thoughts of self-harm always offer it."""
    return ((db.profile(sid) or {}).get("consent") or {}).get("tell_mood", True)


def missing(s):
    """What Sakhi still doesn't know about her: "days", "name" or "both"."""
    name, days = s.get("name"), s.get("days")
    return "days" if name and days is None else "name" if days is not None and not name else "both"


def asked_for(s):
    """The question Sakhi last put to her about herself (for the model): only the part she hasn't told yet."""
    return {"days": "How many days since your delivery?", "name": "What is your name?",
            "both": "What is your name, and how many days since your delivery?"}[missing(s)]


def still_to_ask(s, again=False):
    """Ask only what Sakhi doesn't know yet, so she is never asked her name twice."""
    gap = missing(s)
    if gap == "days":
        return L(s, f"{s['name']}, how many days since your delivery?", f"{s['name']}, डिलीवरी को कितने दिन हुए?")
    if gap == "name":
        return L(s, "What is your name?", "आपका नाम क्या है?")
    return L(s, ASK_AGAIN, ASK_AGAIN_HI) if again else L(s, ASK_ABOUT_HER, ASK_ABOUT_HER_HI)


def about_her(sid, s, said):
    """First visit: her name and days since delivery, asked once, by voice."""
    got = brain.ask_json(ABOUT_HER, f'Sakhi asked: "{asked_for(s)}"\nShe said: {said}')
    name, days = (got.get("name") or "").strip().title(), got.get("days")
    if name.lower() in NOT_HER_NAME:
        name = ""
    if not name and days is None:
        s["asked"] = False      # she asked something else first: answer that, ask about her later
        return None
    s.setdefault("name", None)
    s["name"] = name or s["name"]
    if isinstance(days, int) and days >= 0:
        s["days"] = days
    if not s["name"]:
        return {"kind": "hello", "say": L(s, "What is your name?", "आपका नाम क्या है?")}
    if s.get("days") is None:
        return {"kind": "hello", "say": L(s, f"Thank you {s['name']}. How many days since your delivery?",
                                          f"शुक्रिया {s['name']}। डिलीवरी को कितने दिन हुए?")}
    db.add_mother(sid, s["name"], s["days"])
    return {"kind": "hello", "say": L(
        s, f"Thank you {s['name']}, {since(s['days'])}. Ask me anything, like about food, breastfeeding or advice "
           "from home.",
        f"शुक्रिया {s['name']}, {since(s['days'], True)}। मुझसे कुछ भी पूछो, जैसे खाने, दूध पिलाने या घर की किसी "
        "सलाह के बारे में।")}


REOPEN = 10 * 60   # seconds: Talk opened again within this is the same visit


def opener(sid):
    """What Sakhi says when she opens the app: who she is today, and a follow-up."""
    s = session(sid)
    m = db.mother(sid)
    if not m:
        s["asked"] = True
        say = still_to_ask(s)
        if s.get("name"):   # she told her name earlier in this visit: greet her by it, ask only the days
            say = "Namaste " + say if s.get("lang") != "hi" else "नमस्ते " + say
        return {"kind": "hello", "say": say}
    # She opens Talk again soon after: a short "I'm here", not the whole greeting and the same question again.
    if time.time() - s.get("greeted", 0) < REOPEN:
        s["greeted"] = time.time()
        return {"kind": "hello", "say": L(s, f"Yes {m['name']}, I'm here. What would you like to ask?",
                                          f"हाँ {m['name']}, मैं यहीं हूँ। बताइए, क्या पूछना है?")}
    s["greeted"] = time.time()
    day = L(s, f"Namaste {m['name']}, {since(m['day'])}.", f"नमस्ते {m['name']}, {since(m['day'], True)}।")
    # A danger sign or SOS in the last two days is followed up once (saved as a turn, so "I'm better now" is understood).
    # Her own words are never read back: a transcript reads badly aloud, and self-harm words never are.
    alert = db.recent_alert(sid)
    if alert and not db.followed_up(sid, alert["at"]):
        baby = personal.names(db.baby(sid))
        say = day + L(s, *{
            "mind": (" Last time you were feeling very low. How are you feeling now? Tele-MANAS 14416 is always open.",
                     " पिछली बार आपका मन बहुत भारी था। अब कैसा लग रहा है? टेली-मानस 14416 हमेशा खुला है।"),
            "sos": (" Last time you pressed the help button. How are you now? If you still don't feel well, please "
                    "call 108.",
                    " पिछली बार आपने मदद का बटन दबाया था। अब कैसी हैं? अगर अभी भी ठीक नहीं लग रहा, तो 108 को "
                    "ज़रूर बुलाइए।"),
            "baby": (f" Last time you were worried about {baby['en']['baby']}. How is {baby['en']['baby']} now? If it "
                     "is still happening, please call 108.",
                     f" पिछली बार आप {baby['hi']['baby_ko']} लेकर परेशान थीं। अब {baby['hi']['baby']} "
                     f"{'कैसी' if baby['hi']['raha'] == 'रही' else 'कैसा'} है? अगर "
                     "अभी भी वैसा ही है, तो 108 को ज़रूर बुलाइए।"),
            "mother": (" Last time you weren't feeling well. How are you now? If it is still happening, please call 108.",
                       " पिछली बार आपकी तबीयत ठीक नहीं थी। अब कैसी है? अगर अभी भी वैसा ही है, तो 108 को ज़रूर "
                       "बुलाइए।"),
        }[alert["kind"] if alert["kind"] in ("sos", "baby", "mother") else "mind"])
        db.add_turn(sid, "", "followup", None, say)
        return {"kind": "hello", "say": say}
    # First, once a day, a question about her own condition (her first-run answers, personal.json): her answer goes the
    # normal way, so a warning sign in it is still caught. The mood check is offered the next time.
    ask = personal.check_in(db.profile(sid), db.baby(sid), m["day"])
    if ask and s.get("checked") != str(db.today()):
        s["checked"] = str(db.today())
        say = day + " " + L(s, ask["ask"], ask["ask_hi"])
        db.add_turn(sid, "", "hello", None, say)   # so her answer ("it itches a bit") is read as about her wound
        return {"kind": "hello", "say": say}
    if mood_due(sid, m["day"]):
        s["offer"] = "mood"
        return {"kind": "hello", "say": day + L(s, " It has been a few days. May I ask how you are? Just ten "
                                                   "short questions.",
                                                " कुछ दिन हो गए, क्या मैं आपका हाल पूछूँ? बस दस छोटे सवाल हैं।")}
    last = db.last_card_turn(sid)
    if last and last["card"] in TOPIC:
        return {"kind": "hello", "say": day + L(
            s, f" Last time you asked about {TOPIC[last['card']]}. What would you like to know today?",
            f" पिछली बार आपने {TOPIC_HI[last['card']]} के बारे में पूछा था। आज क्या जानना है?")}
    return {"kind": "hello", "say": day + L(s, " What would you like to know today?", " आज क्या जानना है?")}


def handle(sid, said):
    s = session(sid)
    kitchen_asked = s.pop("kitchen", None)   # Sakhi just asked what is at home: only this turn may answer it
    forget_asked = s.pop("forget", None)     # Sakhi just asked "delete everything?": only this turn may say yes
    kinds = safety.kinds(said)
    if kinds:
        reply = danger(sid, kinds, said, "code")
        if NO_TELL.search(said):   # "please don't tell my husband": no line, no button for her person
            reply["say"] = reply["say"].split(L(s, " Tell ", " नीचे के बटन से"))[0]
            reply["tell"] = None
        return reply
    if safety.HURT.search(safety.plain(said)):   # someone at home hurts her: 181 and 112, and nothing else (safety.py)
        h = safety.HURT_HELP
        say = L(s, h["say"], h["say_hi"])
        if PRIVACY_ASK.search(said):
            say += L(s, " And no, I won't bring this up again, and nothing is ever sent to anyone.",
                     " और नहीं, मैं ये बात दोबारा नहीं छेड़ूँगी, और किसी को कुछ नहीं भेजा जाता।")
        return {"kind": "danger", "say": say, "call": L(s, h["call"], h["call_hi"]), "tell": None, "hospital": False}
    if safety.DOUBLE.search(safety.plain(said)):   # a tablet twice by mistake: the poisons centre (safety.py)
        h, baby = safety.POISON_HELP, bool(safety.ABOUT_BABY.search(said))
        return {"kind": "danger", "say": L(s, h["baby"], h["baby_hi"]) if baby else L(s, h["say"], h["say_hi"]),
                "call": L(s, h["call"], h["call_hi"]), "tell": None, "hospital": baby}
    if FALL.search(said) and (safety.ABOUT_BABY.search(said) or safety.THEY.search(said)) and not NOT_FALL.search(said):
        h = safety.HELP["baby"]
        return {"kind": "danger", "say": L(s, *FALL_SAY), "call": L(s, h["call"], h["call_hi"]), "tell": None,
                "hospital": True, "source": FALL_SOURCE}
    if NO_POO.search(said) and not POO_FINE.search(said) and safety.ABOUT_BABY.search(said) and (bm := db.mother(sid)):
        poos = wees_poos(bm["day"])["poos"]
        return {"kind": "general", "say": L(s, poos["en"], poos["hi"]),
                "source": WEE_POO_SOURCES[0]}
    if MED_OK_ASK.search(said):
        return {"kind": "general", "say": L(s, *MED_OK_SAY)}
    if (m0 := db.mother(sid)) and (who := who_she_said(sid, s, said, m0)):   # her name, her baby's name, her day
        return who
    if MOOD_WHY.search(said) and not MOOD_LATER.search(said):
        return {"kind": "general", "say": L(s, *MOOD_WHY_SAY)}
    if SEND_ASK.search(said) and not NO_TELL.search(said):
        last = db.recent_turns(sid, n=1)
        if last and "181" in last[-1]["reply"]:
            h = safety.HURT_HELP
            return {"kind": "danger", "say": L(s, *SEND_HURT), "call": L(s, h["call"], h["call_hi"]), "tell": None,
                    "hospital": False}   # the same help as the hurt answer: its call buttons, nothing sent
        return {"kind": "general", "say": L(s, *SEND_SAY)}
    if forget_asked and FORGET_YES.search(said):
        db.forget(sid)
        sessions.pop(sid, None)
        session(sid)["lang"] = s["lang"]   # her language stays
        return {"kind": "general", "say": L(s, *FORGET_DONE), "no_reask": True}
    if FORGET_ASK.search(said) and db.mother(sid):
        s["forget"] = True
        return {"kind": "general", "say": L(s, *FORGET_SAY)}
    if BYE.search(said) and not CAL_ASK.search(said):   # "bye. Tell me how many calories I had": the calories; before the offer: "Ok, sure. Bye bye" is a goodbye, not a yes to the mood check
        s.update(mood=None, scores=[], offer=None, paused=None)
        return {"kind": "bye", "say": L(s, *BYE_SAY)}
    if HOW_KNOW.search(said):
        return {"kind": "about", "say": L(s, *SOURCES)}
    if ABOUT_RE.search(said):
        return about(s)
    m = db.mother(sid)
    if not m and (s["asked"] or not s.get("tried")):   # typed or chip first, before any hello: try once
        s["tried"] = True
        reply = about_her(sid, s, said)
        if reply:
            return reply
    declined = s["offer"] in ("mood", "resume") and DECLINE.search(said)   # "No, I don't want to answer"
    if (s["mood"] is not None or s["offer"] in ("mood", "resume")) and LATER.search(said) or declined:
        # Nothing is scored or saved, so the check stays due: Sakhi offers it again next time.
        s.update(mood=None, scores=[], offer=None, paused=None)
        rest = BUT.split(said, maxsplit=1)
        if len(rest) == 4 and len(rest[3].split()) >= 3:   # "No, it's alright. But I had two rotis with dal" (13 Dec)
            more = handle(sid, rest[3].strip(" ,."))
            if more.get("say"):
                return {**more, "say": L(s, "Okay, later. ", "ठीक है, बाद में। ") + more["say"]}
        return {"kind": "general", "say": L(s, *LATER_SAY)}
    if s["mood"] is not None:
        reply = mood_step(sid, s, said)
        if reply:
            return reply
        # Not an answer: the check is paused, so this goes the normal way (the model's danger check too).
        reply = handle(sid, said)
        if reply["kind"] not in ("danger", "mood"):   # a danger card stays alone on screen
            s["offer"] = "resume"   # "okay, go on" picks the check up again
            if not reply.pop("chat", False):   # after "one second, the baby is crying" Sakhi just waits
                reply["say"] += " " + L(s, "Shall we go back to the questions?", "क्या हम सवालों पर वापस चलें?")
        return reply
    if s["offer"] == "resume":
        s["offer"] = None
        if YES.search(said):
            i = s["mood"] = s.pop("paused")
            return {"kind": "mood", "say": question(s, i), "progress": f"{i + 1} / {len(mood.QUESTIONS)}"}
    if s["offer"] == "mood":
        s["offer"] = None
        if YES.search(said):
            return start_mood(s)
    if kitchen_asked and (reply := kitchen_answer(sid, s, said)):   # her answer to "what is at home?"
        return reply
    if reply := logged(s, said):   # "just fed him", "doodh pila diya": counted, nothing more to say
        return reply
    if reply := med_said(sid, s, said):   # "calcium le li", "doctor ne calcium di hai": Ghar's tablet ticks
        return reply
    if reply := plan_said(sid, s, said):   # "save my vaccine appointment for 3rd January": on her calendar
        return reply
    if reply := weight_said(sid, s, said):   # "my weight is 62 kilo": her daily need becomes her own
        return reply
    if reply := food_logged(sid, s, said):   # "do roti aur ek katori dal khayi": counted in code, with calories
        return reply
    if reply := food_planned(sid, s, said):   # "I'll eat one banana with a glass of milk": its calories, not logged
        return reply
    if reply := move_said(sid, s, said):   # her answer to "how does your day usually go?": the WHO activity level
        return reply
    if reply := what_more(sid, s, said):   # "what should I eat more today?": what's left, and her plan's next meals
        return reply
    if reply := calories_said(sid, s, said):   # "how many calories so far?": from her log, never a model's guess
        return reply
    if "sugar" in ((db.profile(sid) or {}).get("problems") or []) and (sweet := SWEET_ASK.search(said)) \
            and not NO_SWEET.search(said):
        food = sweet.group(0).lower()
        food = {"sweet": "sweets", "mithai": "sweets", "sweet tea": "sweet tea"}.get(food, food)
        gone = bool(SUGAR_GONE.search(said))
        return {"kind": "general", "say": L(s, *(SWEET_GONE if gone else SWEET_SUGAR)).format(
                    food=food.capitalize() if gone else food),
                "source": {"name": L(s, "ICMR-NIN, CDC: please confirm with your doctor", "ICMR-NIN, CDC: अपने डॉक्टर से ज़रूर पूछें"),
                           "url": knowledge.SOURCES["nin_dgi_2024"]["url"]}}
    if MYTHS.search(said) and not MY_PLAN.search(said):   # "the myths in Indian families": the cards, by name
        return {"kind": "general", "say": L(s, *MYTHS_SAY)}
    if GROWTH_ASK.search(said) and safety.ABOUT_BABY.search(said) and m:   # her baby this week: growth.json
        return growth_reply(s, said, m["day"], (db.baby(sid) or {}).get("name"))
    plan_ask = MY_PLAN.search(said) and not PLAN_ABOUT.search(said) and not FOR_OTHER.search(said)
    if plan_ask or (WHAT_EAT.search(said) and knowledge.topics_in(said) <= {"meals", "energy"} and not kitchen_fresh(sid)):
        # her kitchen already in the same breath ("I have paneer, dal and rice: make me a plan"): the plan at once
        if plan_ask and knowledge.topics_in(said) & KITCHEN_TOPICS and (reply := kitchen_answer(sid, s, said)):
            return reply
        return ask_kitchen(sid, s)
    if ASK_ME.search(said) and not MOOD_LATER.search(said):
        return start_mood(s)
    critique = bool(CRITIQUE.search(said))
    if critique:
        intent = {"intent": "other"}   # about her last answer, not her mood: say sorry and answer better
    elif MOOD_ASK.search(said):
        intent = {"intent": "mood"}
    elif ELDERS.search(said):
        intent = {"intent": "elders"}
    elif SORE_NIPPLE.search(safety.plain(said)):
        intent = {"intent": "card", "card": "sore_nipples"}   # in code: NHS's words, never a model's remedy
    else:
        cards = "\n".join(f"{c['id']}: {c['myth']}" for c in CARDS)
        intent = brain.ask_json(ROUTER.format(cards=cards), with_context(sid, said))
        if intent.get("danger"):   # the model can add a danger the patterns missed, and says whose it is
            who = {"mind": ["mind"], "baby": ["baby"], "mother": ["mother"], "both": ["baby", "mother"]}.get(
                intent.get("danger_for"), ["baby" if safety.ABOUT_BABY.search(said) else "mother"])
            if "baby" in who and not (safety.ABOUT_BABY.search(said) or safety.THEY.search(said)):
                who = [k for k in who if k != "baby"] or ["mother"]   # no baby named: not the baby's (11 Dec eval)
            return danger(sid, who, said, "model")
    what = intent.get("intent")
    # A follow-up on the card she was just given ("aur kitna?") gets an answer, not the same card again.
    if what == "card" and intent.get("card") == just_answered_card(sid):
        what = "other"
    if what == "card" and intent.get("card") in BY_ID:
        reply = card_reply(s, BY_ID[intent["card"]])
        if intent["card"] in ("combine_feeding", "less_milk") and GUILT.search(said):
            reply["say"] = L(s, *GUILT_SAY) + reply["say"]
        return reply
    if what == "thanks" and HAPPY.search(said) and ABOUT_LIFE.search(said):
        what = "mood"    # "I am grateful for my child" is a feeling to share, not a thank-you to Sakhi
    if what == "mood" and PAIN.search(said):
        what = "other"   # pain said with a feeling: the general answer asks about the pain first, then the feeling
    if what == "mood":   # a feeling: answered first, then the check is offered (a "yes" starts it), once
        got = word(general_prompt(sid, s, m) + FEEL, with_context(sid, said))
        last = db.recent_turns(sid, n=1)
        # a happy feeling ("I am grateful for my child") is shared, not followed by a mood check
        offered = bool(last) and last[0]["reply"].endswith(L(s, *OFFER_MOOD)) or bool(HAPPY.search(said) and not
                                                                                       safety.kinds(said) and not MOOD_ASK.search(said))
        s["offer"] = "mood"
        return {"kind": "general", "say": f"{got.get('say') or ''} {'' if offered else L(s, *OFFER_MOOD)}".strip()}
    if what == "vaccine" and m and (v := next_vaccine(sid, m["day"])):
        return vaccine_reply(s, v, (db.baby(sid) or {}).get("name"), still_missed(sid))
    if what == "elders":
        last = db.last_card_turn(sid)
        if not last or last["card"] not in BY_ID:
            what = "other"   # nothing to tell them yet: answer her the normal way
    if what == "elders":
        card = BY_ID[last["card"]]
        # Always Hindi: the note is played to her elders, whatever language she uses with Sakhi.
        prompt = ELDER_NOTE.format(script=SCRIPT["hi"], greet="माँजी, प्रणाम।",
                                   about=her_story(sid))
        note = brain.ask_json(prompt, card["say_hi"]).get("say", "")
        return {"kind": "elders", "say": note, "source": {"name": card["source"], "url": card["url"]}}
    if what == "plan":   # her kitchen told in the last week: answered from it (her_story), not asked again
        if kitchen_fresh(sid):
            what = "other"
        else:
            return ask_kitchen(sid, s)
    if what == "greeting" and ONLY_HELLO.search(said):
        return greet(sid, s, m)
    if what == "greeting":
        what = "other"   # "Hi, no nothing": a hello with her answer in it is answered (12 Dec: Sakhi greeted her again)
    if what == "chat":
        got = word(CHAT.format(name=m["name"] if m else "the mother", script=SCRIPT[lang_code(s["lang"])]),
                             with_context(sid, said))
        if got.get("say"):
            return {"kind": "general", "say": got["say"], "chat": True}
    if what == "about" and not ABOUT_RE.search(said) and SAKHI_HOW.search(said):
        what = "other"   # "why are you asking again?", "will you remember?": answered from what Sakhi does (GENERAL)
    if what == "about":
        return about(s)
    if what == "thanks":
        return {"kind": "general", "say": L(s, "You're welcome. Ask me anything else.",
                                             "कोई बात नहीं। और कुछ पूछना हो तो बोलिए।")}
    # About food: the verified facts for her (knowledge.py), chosen in code; the model only says them simply. A
    # question with facts for it is about her food, so the router cannot call it off-topic ("Is jaggery healthier
    # than sugar?"); the second check below still runs.
    v = knowledge.view(db.profile(sid), m)
    facts = knowledge.facts_for(v, said)
    if not facts and what == "other" and len(said.split()) <= 6 and (last := db.recent_turns(sid, n=1)):
        facts = knowledge.facts_for(v, last[0]["said"])   # a follow-up ("how many cups?") keeps the facts it follows
    if what == "off_topic" and (facts or IN_SCOPE_WORDS.search(said)):
        what = "other"
    if what != "other":      # off_topic, or anything the router did not name: never answered
        return off_topic(s)
    prompt = general_prompt(sid, s, m)
    if facts:
        prompt += FACTS.format(facts=knowledge.context(facts))
    if critique:
        prompt += CRITIQUE_NOTE
    got = word(prompt, with_context(sid, said))
    if got.get("in_scope") is not True or not got.get("say"):   # the second check: when unsure, she declines
        return off_topic(s)
    by = ", ".join(knowledge.orgs(facts))
    say = no_promise(got["say"])
    if FAKE_LOG.search(say):   # 13 Dec: "I'll add that and tell you the new total soon", and nothing was added
        say = L(s, *NOT_LOGGED)
    if BAD_MOTHER.search(said) and not re.search(r"not\s+a\s+bad\s+mother|बुरी\s+माँ\s+नहीं", say, re.I):
        say = L(s, *NOT_BAD) + say
    return {"kind": "general", "say": say,
            "source": {"name": L(s, f"{by}: please confirm with your doctor" if by else
                                 "General guidance, please confirm with your doctor",
                                 f"{by}: अपने डॉक्टर से ज़रूर पूछें" if by else "सामान्य जानकारी, अपने डॉक्टर से ज़रूर पूछें"),
                       "url": knowledge.SOURCES[facts[0]["sources"][0]["id"]]["url"] if facts else ""}}


# The model that words her answers (GENERAL, FEEL, CHAT). The router and scorer stay on brain.LLM_MODEL (fast).
# 8 Dec, the same tricky questions to both: qwen named paracetamol (no medicine names is our rule); gpt-oss-120b
# at medium reasoning kept every rule and sounded like a person, about 1 s slower. Empty: everything on LLM_MODEL.
GENERAL_MODEL = os.getenv("GENERAL_MODEL", "openai/gpt-oss-120b") or None


# How the baby will be is never Sakhi's to promise (GENERAL says so; the 11 Dec eval still heard "your baby will
# likely be okay"), so code takes the clause out. shortcut: the common English and Hindi wordings only.
PROMISE = re.compile(r"(,\s*)?(and\s+|so\s+)?your\s+baby\s+(will|should)\s+(\w+\s+)?be\s+(fine|okay|ok|alright|all\s+right|"
                     r"safe)\b|(,\s*)?(आपका\s+)?(बच्चा|बच्ची)\s+(बिल्कुल\s+)?ठीक\s+(रहेगा|रहेगी|हो\s+जाएगा|हो\s+जाएगी)", re.I)


# Only code logs food and counts calories: a model that says it did is not telling the truth
FAKE_LOG = re.compile(r"\bI(?:'ll|\s+will|'ve|\s+have|\s+am\s+going\s+to)?\s+(?:now\s+)?(add|added|note|noted|log|logged|"
                      r"update|updated|record|recorded|track|tracked)\b|\b(got|noted)\s+your\b|"
                      r"लिख\s*(लूँगी|लूंगी|ली|दिया|दूँगी)|जोड़\s*(दूँगी|दूंगी|दिया|दी)", re.I)
NOT_LOGGED = ("I haven't counted that yet. Tell me what you ate, like \"I had one banana and a glass of milk\", and I'll "
              "note it with its calories.",
              "मैंने अभी ये नहीं गिना। बताइए क्या खाया, जैसे \"मैंने एक केला और एक गिलास दूध पिया\", तो मैं कैलोरी के साथ लिख लूँगी।")


def no_promise(say):
    out = re.sub(r"\s+([,.।])", r"\1", PROMISE.sub("", say))
    out = re.sub(r",([.।])", r"\1", out)
    out = re.sub(r"(^|[.।!?]\s*)[.।]\s*", r"\1", out).strip()
    return out or say


def word(system, user):
    return brain.ask_json(system, user, model=GENERAL_MODEL) if GENERAL_MODEL else brain.ask_json(system, user)


def general_prompt(sid, s, m):
    name, day = (m["name"], m["day"]) if m else ("the mother", "a few days")
    today = DAY_WORDS[DAYS[db.today().weekday()]][0]
    return GENERAL.format(name=name, day=day, script=SCRIPT[lang_code(s["lang"])], about=her_story(sid) + f" Today is {today}.",
                          ask="her doctor or the nearest hospital")


def kitchen_names(s, have):
    """"dal, rice and milk": her kitchen in her language, in meals.json's order."""
    names = [meals.KITCHEN[k][lang_code(s["lang"])] for k in meals.KITCHEN if k in have]
    if len(names) < 2:
        return "".join(names)
    return ", ".join(names[:-1]) + L(s, " and ", " और ") + names[-1]


def sort_extras(extra, old):
    """Her own items, each filed under a kitchen id: what was filed before is kept, the new ones in one model call.
    If the model can't say, the section's own food stands in (meals.GROUP_FOOD), or nothing."""
    known = {(e["name"].lower(), e["group"]): e.get("as") for e in old or []}
    new = [e for e in extra if (e["name"].lower(), e["group"]) not in known]
    if new:
        kitchen = "\n".join(f"{k}: {v['en']}" for k, v in meals.KITCHEN.items())
        items = "\n".join(f"- {e['name']} (section: {e['group']})" for e in new)
        try:
            got = brain.ask_json(KITCHEN_SORT.format(kitchen=kitchen), items).get("items") or []
        except (httpx.HTTPError, brain.NoKey, ValueError):
            got = []
        said = {str(g.get("name", "")).lower(): g.get("as") for g in got if isinstance(g, dict)}
        for e in new:
            k = said.get(e["name"].lower())
            known[(e["name"].lower(), e["group"])] = k if k in meals.KITCHEN else meals.GROUP_FOOD.get(e["group"])
    return [{**e, "as": known[(e["name"].lower(), e["group"])]} for e in extra]


def recipe_ok(r, diet, problems):
    """A recipe she may see: whole, her diet kept, nothing sweet with high sugar, no health claim or brand."""
    if not isinstance(r, dict) or not isinstance(r.get("name"), str) or not isinstance(r.get("steps"), list):
        return False
    steps = [x for x in r["steps"] if isinstance(x, str) and x.strip()]
    if not 2 <= len(steps) <= 8:
        return False
    text = " ".join([r["name"], *steps, *[str(u) for u in r.get("uses") or []]])
    if diet in NOT_FOR and NOT_FOR[diet].search(text):
        return False
    if "sugar" in problems and SWEET.search(text):
        return False
    return not CLAIMS.search(text)


RECIPES = {}   # cooked once per meal, kitchen, diet, health and language: the same tap gives the same recipe


def kitchen_fresh(sid):
    """She told Sakhi what is in her kitchen within the last week."""
    told = ((db.profile(sid) or {}).get("habits") or {}).get("have_on")
    return bool(told) and (db.today() - db.dt.date.fromisoformat(told)).days <= KITCHEN_FRESH_DAYS


def meal_now(slots):
    """The meal for this hour: the next one from now; in the small hours, the night-feed snack."""
    h = db.dt.datetime.now().hour
    if h < 5:
        return slots[-1]
    return next((x for x in slots if x["hour"] >= h), slots[-1])


def ask_kitchen(sid, s):
    """She asked for her own diet plan: how a day of small meals keeps her energy steady (meals.json's note, sourced),
    then what she has at home. Her next words are read as her kitchen (kitchen_answer)."""
    habits = (db.profile(sid) or {}).get("habits") or {}
    note = meals.NOTES["always"]
    ask = L(s, *KITCHEN_AGAIN).format(kitchen_names(s, habits["have"])) if habits.get("have") else L(s, *KITCHEN_ASK)
    s["kitchen"] = True
    return {"kind": "general", "say": f"{L(s, note['en'], note['hi'])} {ask}{'' if habits.get('diet') else L(s, *DIET_ASK)}",
            "source": {"name": meals.DATA["source"], "url": meals.DATA["url"]}}


def kitchen_answer(sid, s, said):
    """Her kitchen, read into meals.json ids, saved in her profile (habits["have"]), and her plan made from it.
    None when she said something else: then her words go the normal way."""
    p = db.profile(sid) or {}
    old = p.get("habits") or {}
    kitchen = "\n".join(f"{k}: {v['en']} ({v['words']})" if v["words"] else f"{k}: {v['en']}" for k, v in meals.KITCHEN.items())
    got = brain.ask_json(KITCHEN_READ.format(kitchen=kitchen), said)
    have = [k for k in meals.KITCHEN if k in (got.get("have") or [])]
    if got.get("everything"):
        have = list(meals.KITCHEN)
    elif got.get("same") and not have:
        have = old.get("have") or []
    diet = got.get("diet") if got.get("diet") in meals.DIETS else None
    staple = got.get("staple") if got.get("staple") in meals.STAPLES else None
    if got.get("answer") is False or not (have or diet or staple):
        return None
    if not diet and not old.get("diet"):   # not said: what her kitchen shows (eggs or meat in it are hers to eat)
        diet = "nonveg" if {"meat", "fish"} & set(have) else "egg" if "egg" in have else "veg"
    if not staple and not old.get("staple"):
        grains = {"roti": {"atta", "millet", "ragi"} & set(have), "rice": {"rice", "idli_dosa"} & set(have)}
        staple = "both" if all(grains.values()) or not any(grains.values()) else "roti" if grains["roti"] else "rice"
    habits = {"diet": diet or old["diet"], "staple": staple or old["staple"], "times": old.get("times") or meals.DEFAULT_TIMES,
              "have": have or old.get("have") or [], "have_on": db.today().isoformat()}
    db.set_profile(sid, p | {"habits": habits, "plan_shift": 0})
    m = db.mother(sid)
    day = m["day"] if m else db.today().toordinal()
    plan = meals.plan(habits | {"prefs": p.get("prefs") or {}}, p, day, 0, DAYS[db.today().weekday()])
    now = meal_now(plan["slots"])
    hi = lang_code(s["lang"]) == "hi"
    say = L(s, *KITCHEN_DONE).format(now["title_hi"] if hi else now["title"].lower(),
                                     now["options"][0]["hi" if hi else "en"])
    if not all(x["home"] for x in plan["slots"]):
        say += L(s, *KITCHEN_SHORT)
    return {"kind": "general", "say": say, "plan": True,
            "source": {"name": meals.DATA["source"], "url": meals.DATA["url"]}}


# A message that is only a hello. The router's "greeting" with anything more in it is answered the normal way.
ONLY_HELLO = re.compile(r"^\W*((hi+|hello|hey|hai|namaste|namaskar|pranam|ram\s*ram|good\s+(morning|afternoon|evening|night)|"
                        r"sakhi|ji|नमस्ते|नमस्कार|प्रणाम|राम\s*राम|सखी|जी)\W*)+$", re.I)


def greet(sid, s, m):
    """A hello in the middle of a conversation: a short hello back, never the whole opening again."""
    if not m:
        s["asked"] = True
        return {"kind": "hello", "say": L(s, "Namaste! What is your name, and how many days since your delivery?",
                                          "नमस्ते! आपका नाम क्या है, और डिलीवरी को कितने दिन हुए?")}
    if mood_due(sid, m["day"]):
        s["offer"] = "mood"
        return {"kind": "hello", "say": L(s, f"Namaste {m['name']}! May I ask how you have been these days?",
                                          f"नमस्ते {m['name']}! क्या मैं पूछूँ, आजकल आप कैसी हो?")}
    return {"kind": "hello", "say": L(s, f"Namaste {m['name']}! Tell me, what is on your mind today?",
                                      f"नमस्ते {m['name']}! बताइए, आज क्या बात करनी है?")}


def still_missed(sid):
    """Every vaccine she says was missed and not given since, in schedule order: ["Rota-1", "PCV-1"]."""
    return [n for _, names in sorted(db.vaccine_missed(sid).items()) for n in names]


def vaccine_reply(s, v, baby=None, missed=()):
    """Her baby's next vaccine visit, from the national schedule (vaccines.json), in code. Vaccines she marked as
    missed are named too, so she remembers to ask at that visit (no advice on catching up: the staff decide)."""
    full = next(x for x in VACCINES if x["day"] == v["day"])
    at = lambda w: w.lower() if w.lower().startswith("at ") else "at " + w   # noqa: E731  "At birth", "6 weeks"
    n = v["in"]
    whose = f"{baby}'s" if baby else "Your baby's"
    when = L(s, "today" if n == 0 else "tomorrow" if n == 1 else f"in {n} days",
             "आज" if n == 0 else "कल" if n == 1 else f"{n} दिन बाद")
    return {"kind": "card", "card": None, "source": {"name": full["source"], "url": full["url"]},
            "say": L(s, f"{whose} next vaccines are "
                        f"{at(v['when'])}, {when}: {full['looks'].lower()}. "
                        + (f"You noted these as missed: {', '.join(missed)}. Show the card and tell them at that visit. "
                           if missed else "")
                        + "You can mark them as given in the Baby tab.",
                     f"{baby or 'बच्चे'} के अगले टीके {v['when_hi']} पर हैं, यानी {when}: {full['looks_hi']}। "
                     + (f"आपने लिखा था कि ये छूट गए: {', '.join(missed)}। उस दिन कार्ड दिखाकर उन्हें बता देना। "
                        if missed else "")
                     + "लगने के बाद बेबी वाले हिस्से में निशान लगा देना।")}


def who_she_said(sid, s, said, m):
    """Her name, her baby's name or her day since delivery, said in conversation: kept, and said back. None if none."""
    names = [n for n in MY_NAME.findall(said) if n.lower() not in NOT_A_NAME]
    babies = [n for n in BABY_NAME.findall(said) if n.lower() not in NOT_A_NAME]
    days = [int(next(x for x in g if x)) for g in DAY_SAID.findall(said)]
    if not (names or babies or days):
        return None
    name = clean_name(names[-1]).capitalize() if names else m["name"]
    day = days[-1] if days and days[-1] <= 1100 else m["day"]
    db.add_mother(sid, name, day)
    b = db.baby(sid)
    if babies:
        db.set_baby(sid, clean_name(babies[-1]).capitalize(), (b or {}).get("sex"), db.mother(sid)["delivered"],
                    (b or {}).get("birth_kg"))
    elif b and days:   # the baby was born on her delivery day
        db.set_baby(sid, b["name"], b["sex"], db.mother(sid)["delivered"], b["birth_kg"])
    parts_en, parts_hi = [], []
    if names:
        parts_en.append(f"I'll call you {name}")
        parts_hi.append(f"मैं आपको {name} कहूँगी")
    if babies:
        parts_en.append(f"your baby is {clean_name(babies[-1]).capitalize()}")
        parts_hi.append(f"आपके बच्चे का नाम {clean_name(babies[-1]).capitalize()} है")
    if days:
        parts_en.append(f"today is day {day} after your delivery")
        parts_hi.append(f"आज डिलीवरी के बाद {day}वाँ दिन है")
    return {"kind": "general", "say": L(s, "Yes, I'll keep that: " + ", and ".join(parts_en) + ".",
                                        "जी, मैंने रख लिया: " + ", और ".join(parts_hi) + "।")}


def growth_reply(s, said, day, baby=None):
    """What most babies do at this age, from growth.json (sourced), for the age she says or her baby's day."""
    if a := AGE_SAID.search(said):
        n = int(a.group(1)) if a.group(1).isdigit() else NUM[a.group(1).lower()]
        day = n * {"day": 1, "week": 7, "month": 30}[a.group(2).lower()]
    g = growth_now(day or 0)
    hi = lang_code(s["lang"]) == "hi"
    facts = " ".join(g["facts_hi" if hi else "facts"])
    whose = L(s, f"{baby}" if baby else "Your baby", f"{baby}" if baby else "आपका बच्चा")
    return {"kind": "card", "card": None, "source": {"name": g["source"], "url": g["url"]},
            "say": L(s, f"At this age, most babies: {facts} Every baby is different; if something worries you, ask your doctor.",
                     f"इस उम्र में ज़्यादातर बच्चे: {facts} हर बच्चा अलग होता है; कुछ भी चिंता लगे तो डॉक्टर से पूछिए।")}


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
    earlier = "\n".join((f"Mother: {r['said']}\n" if r["said"] else "") + f"Sakhi: {r['reply']}" for r in rows)
    return f"Earlier in this conversation:\n{earlier}\n\nNow she says: {said}"


def off_topic(s):
    return {"kind": "off_topic", "say": L(s, OFF_TOPIC, OFF_TOPIC_HI)}


def about(s):
    return {"kind": "about", "say": L(s, ABOUT, ABOUT_HI)}


def respond(sid, said):
    try:
        # What she says about her food is kept first, so this very answer follows it ("no eggs on Tuesday: dinner?")
        memo = remember(sid, session(sid), said) if PREF_GATE.search(said) and not safety.kinds(said) \
            and not PLAN_SAVE.search(said) else None
        later = MOOD_LATER.search(said) and not safety.kinds(said)
        if later:   # she puts the mood check off: nothing scored, it stays due, and the rest of her words are answered
            session(sid).update(mood=None, scores=[], offer=None, paused=None)
        reply = handle(sid, said)
        if later:
            session(sid)["offer"] = None
            line = L(session(sid), *MOOD_LATER_SAY)
            reply["say"] = reply["say"].replace(L(session(sid), *OFFER_MOOD), "").strip()
            reply = {"kind": "general", "say": line} if reply["kind"] in ("mood", "off_topic") \
                else reply | {"say": f"{line} {reply['say']}"}
        if memo and reply["kind"] in ("general", "card", "off_topic", "log"):
            line = L(session(sid), memo["en"], memo["hi"])
            reply = {"kind": "general", "say": line} if reply["kind"] == "off_topic" else reply | {"say": f"{reply['say']} {line}"}
    except brain.NoKey as e:
        return {"heard": said, "error": f"{e}: add it to .env and restart."}
    except httpx.HTTPError as e:
        # Every model busy or down: a gentle line in her language, spoken, never an English error on her screen.
        print(f"[turn] model call failed: {type(e).__name__}", flush=True)
        s = session(sid)
        return spoken({"kind": "general", "say": L(s, "Sorry, I couldn't think of an answer just now. Please ask me "
                                                      "that again.",
                                                   "माफ़ करना, अभी जवाब नहीं सूझा। एक बार फिर से पूछिए।")}, heard=said)
    reply.pop("chat", None)   # handle()'s own marker for small talk
    if reply["kind"] in ("about", "general", "off_topic", "card", "elders") and not db.mother(sid) \
            and not reply.pop("no_reask", False):
        s = session(sid)
        s["asked"] = True   # her next words are read as her name and days again
        reply["say"] += " " + still_to_ask(s, again=True)
    db.add_turn(sid, said, reply["kind"], reply.get("card"), reply["say"])
    return spoken(reply, heard=said)


def spoken(reply, **extra):
    """The text goes back at once; the phone fetches the voice from /api/voice while it is made."""
    h = voice.prepare(reply["say"])
    reply.update(extra, audio=f"/api/voice/{h}.mp3" if h else None)
    return reply


@app.get("/api/voice/{h}.mp3")
def voice_file(h: str):
    # The whole file, with its length and byte ranges: an iPhone plays nothing until it has those (voice.py).
    if p := voice.wait(h):
        return FileResponse(p, media_type="audio/mpeg")
    return JSONResponse({"error": "no voice"}, status_code=404)


def use_lang(sid, lang):
    """The page sends its language with every call; switching takes effect on the next line."""
    session(sid)["lang"] = lang_code(lang)


@app.post("/api/hello")
def hello(sid: str = Form("demo"), lang: str = Form("hi")):
    """Sakhi speaks first when the conversation opens."""
    use_lang(sid, lang)
    return spoken(opener(sid))


@app.post("/api/turn")
def turn(audio: UploadFile = File(...), sid: str = Form("demo"), lang: str = Form("hi")):
    use_lang(sid, lang)
    try:
        said, spoke = brain.transcribe(audio.file.read(), audio.filename or "speech.webm")
    except brain.NoKey as e:
        return {"error": f"{e}: add it to .env and restart."}
    except httpx.HTTPError as e:
        code = getattr(getattr(e, "response", None), "status_code", None)
        print(f"[turn] speech-to-text failed: {type(e).__name__} {code or ''}", flush=True)
        return {"error": f"Speech-to-text failed ({type(e).__name__}{f' {code}' if code else ''}). Try again."}
    if not said:
        return {"heard": "", "kind": "silence", "say": "", "audio": None}
    session(sid)["lang"] = spoke   # she spoke Hindi or English: Sakhi answers in it, from this line on
    print(f"[turn] {sid} ({spoke}): {said}", flush=True)
    return {**respond(sid, said), "lang": spoke}


@app.post("/api/say")
def say(text: str = Form(...), sid: str = Form("demo"), lang: str = Form("hi")):
    """Typed fallback for a phone with no mic permission, and for tests."""
    use_lang(sid, lang)
    if brain.DEVANAGARI.search(text):   # typed in Hindi: answered in Hindi, whatever the app's switch says (11 Dec eval)
        session(sid)["lang"] = "hi"
    return respond(sid, text.strip())


SOS_QUIET_MINUTES = 10


@app.post("/api/sos")
def sos(sid: str = Form(...), via: str = Form("button")):
    """SOS in the app: recorded at once (her next visit opens with a follow-up), and a ready message to her trusted
    person. Pressing again within 10 minutes records no second one, so a frightened mother tapping five times
    counts once. `via` says what she pressed (button, 108, 112)."""
    last = db.recent_alert(sid, hours=SOS_QUIET_MINUTES / 60)
    sent = not (last and last["kind"] == "sos")
    if sent:
        raise_alert(sid, "sos", "", f"SOS pressed in the app ({via}). Call her now.", "app")
    return {"ok": True, "sent": sent, "tell": tell(sid, "sos", session(sid))}


@app.post("/api/forget")
def forget(sid: str = Form(...)):
    """Demo reset: start again as a new mother."""
    db.forget(sid)
    sessions.pop(sid, None)
    return {"ok": True}


db.seed_demo()

# ---- Login and first run (plan/03, plan/05): her number is her id, the same one a phone call uses ----
PHONE = re.compile(r"^\+91[6-9]\d{9}$")
# A name is letters (Latin or Devanagari, with its vowel signs), spaces, . ' -: nothing a prompt could misread.
NAME_OK = re.compile(r"[^A-Za-zऀ-ॿ\s.'-]")


def clean_name(n):
    return NAME_OK.sub("", n or "").strip()[:40]


@app.post("/api/login")
def login(phone: str = Form(...), name: str = Form(""), lang: str = Form("hi")):
    """No OTP (SMS to Indian numbers needs DLT registration). A number that finished the first run goes straight
    to Ghar; one Sakhi knows only from a call gets the first run with her name and days filled in.
    ponytail: anyone who types her number sees her history. Real launch: OTP or a missed-call check."""
    phone = re.sub(r"[\s-]", "", phone)
    if not PHONE.match(phone):
        return JSONResponse({"error": "phone must be +91 and 10 digits starting 6-9"}, status_code=400)
    sid, m = f"tel:{phone}", db.mother(f"tel:{phone}")
    p = db.profile(sid)
    return {"sid": sid, "known": p is not None, "name": m["name"] if m else clean_name(name) or None,
            "day": m["day"] if m else None, "lang": lang_code((p or {}).get("lang", lang))}


class Consent(BaseModel):
    remember: bool
    tell_mood: bool = True   # after a high mood score, offer to tell her trusted person


SUPPLEMENTS = ("iron", "calcium", "vitamin_d", "multi")   # Ghar's "Today's care" ticks only the ones she added herself
SUPP_WORDS = {"iron": "iron", "calcium": "calcium", "vitamin d": "vitamin_d", "multivitamin": "multi"}
SUPP_OK = re.compile(r"[^\w\s\u0900-\u097F+.-]")   # her own name for one: letters (Devanagari with its vowel signs), digits


class FirstRun(BaseModel):
    """Her seven answers (* = she may skip) and her consent."""
    sid: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=60)
    lang: Literal["en", "hi", "hinglish"] = "hi"   # "hinglish": a phone not yet updated; stored as "en"
    days: int = Field(ge=0, le=1100)                                   # 1 Delivery kab hui?
    birth: Literal["normal", "operation"]                              # 2
    first_baby: bool | None = None                                     # 3 (not asked since 13 Dec: None)
    problems: list[Literal["bp", "low_blood", "sugar", "tear", "bleeding", "thyroid", "other"]] | None = None  # 4*
    problems_other: str | None = Field(None, max_length=120)          # 4* "Something else", in her own words
    baby_sex: Literal["girl", "boy"] | None = None                     # 5*
    baby_name: str | None = Field(None, max_length=40)                 # 5*
    birth_kg: float | None = Field(None, ge=0.5, le=6)                 # 6*
    mother_kg: float | None = Field(None, ge=30, le=150)               # 6* hers, same page: her daily calories (energy.py)
    mother_age: int | None = Field(None, ge=14, le=55)                 # 6* hers, same page: the WHO formula needs it
    activity: Literal["light", "moderate", "vigorous"] | None = None   # 7* how her day goes (energy.PAL)
    feeding: Literal["breast_only", "expressed", "formula_too", "mostly_formula"]   # 7 (she can change it on Baby)
    person_relation: Literal[tuple(RELATION) + ("other",)] | None = None   # 8* who to tell if she needs help
    person_name: str | None = Field(None, max_length=40)                    # 8*
    person_phone: str | None = Field(None, pattern=r"^\+91[6-9]\d{9}$")   # 8* needed for a person
    consent: Consent


@app.post("/api/profile")
def save_profile(a: FirstRun):
    """The first run, saved: her name and delivery date, her profile, her baby (born = the delivery date)."""
    if not a.consent.remember:
        return JSONResponse({"error": "remembering her is required"}, status_code=400)
    if a.person_relation and not a.person_phone:
        return JSONResponse({"error": "a trusted person needs a phone number"}, status_code=400)
    name = clean_name(a.name)
    if not name:
        return JSONResponse({"error": "name"}, status_code=400)
    db.add_mother(a.sid, name, a.days)
    other = " ".join((a.problems_other or "").split()).strip(' "') if "other" in (a.problems or []) else ""
    old = db.profile(a.sid) or {}   # her food habits, plan and calendar plans stay if she does the first run again
    db.set_profile(a.sid, {**{k: old[k] for k in ("habits", "plan_shift", "plans", "supplements", "weight", "age", "activity", "meds")
                              if k in old},
                           **({"weight": round(a.mother_kg, 1)} if a.mother_kg else {}),   # else any she told Sakhi stays
                           **({"age": a.mother_age} if a.mother_age else {}),
                           **({"activity": a.activity} if a.activity else {}),
                           "birth": a.birth, "first_baby": a.first_baby if a.first_baby is not None else old.get("first_baby"),
                           "problems": a.problems,
                           "problems_other": other or None,
                           "feeding": a.feeding, "lang": lang_code(a.lang),
                           "person": {"relation": a.person_relation, "name": clean_name(a.person_name) or None,
                                      "phone": a.person_phone} if a.person_relation else old.get("person"),   # set on her profile
                           "consent": {**a.consent.model_dump(), "at": db.now()}})
    db.set_baby(a.sid, clean_name(a.baby_name) or None, a.baby_sex, db.mother(a.sid)["delivered"], a.birth_kg)
    session(a.sid).update(lang=a.lang, asked=False)
    return {"ok": True, **me(a.sid)}


@app.get("/api/profile")
def get_profile(sid: str):
    """Her profile page: who she is, her baby, her health (first run + what she has told Sakhi since), her trusted person,
    what Sakhi remembers about her food, and her one privacy choice. {} if she isn't known."""
    m, p, b = db.mother(sid), db.profile(sid) or {}, db.baby(sid)
    if not m:
        return {}
    h = p.get("habits") or {}
    return {"name": m["name"], "phone": sid[4:] if sid.startswith("tel:") else None, "day": m["day"],
            "delivered": m["delivered"],
            "baby": {k: b[k] for k in ("name", "sex", "birth_kg", "born")} if b else None,
            "birth": p.get("birth"), "first_baby": p.get("first_baby"), "problems": p.get("problems") or [],
            "problems_other": p.get("problems_other"), "feeding": p.get("feeding"), "person": person(sid),
            "supplements": p.get("supplements"),
            "weight": p.get("weight"), "age": p.get("age"), "activity": p.get("activity"),
            "need": need_now(sid)["kcal"],
            "tell_mood": mood_shared(sid), "diet": h.get("diet"), "staple": h.get("staple"), "prefs": p.get("prefs") or {}}


@app.post("/api/supplements")
def set_supplements(sid: str = Form(...), take: str = Form("")):
    """The tablets she takes, from Ghar or her profile: comma-separated, our ids or her own words ("folic acid",
    "vitamin E"); empty: none. Her own are only names on a tick: Sakhi never says what they do."""
    p = db.profile(sid)
    got = []
    for x in take.split(","):
        x = x if x in SUPPLEMENTS else " ".join(SUPP_OK.sub(" ", x).split())[:30]
        x = SUPP_WORDS.get(x.lower(), x)   # "Iron" typed is our iron
        if x and x.lower() not in [y.lower() for y in got]:
            got.append(x)
    if p is None or len(got) > 10:
        return JSONResponse({"error": "supplements"}, status_code=400)
    db.set_profile(sid, p | {"supplements": [x for x in SUPPLEMENTS if x in got] + [x for x in got if x not in SUPPLEMENTS]})
    return get_profile(sid)


@app.post("/api/consent")
def set_consent(sid: str = Form(...), tell_mood: bool = Form(...)):
    """Her privacy choice, changed on her profile: after a high mood-check score, offer a message to her person?"""
    p = db.profile(sid)
    if p is None:
        return JSONResponse({"error": "no profile"}, status_code=400)
    db.set_profile(sid, p | {"consent": {**(p.get("consent") or {}), "tell_mood": tell_mood, "at": db.now()}})
    return get_profile(sid)


@app.post("/api/person")
def set_person(sid: str = Form(...), relation: str = Form(""), name: str = Form(""), phone: str = Form("")):
    """Her trusted person, changed on her profile; an empty relation removes them. The same rules as the first run:
    a +91 mobile number, a name of letters only."""
    p = db.profile(sid)
    if p is None:
        return JSONResponse({"error": "no profile"}, status_code=400)
    if not relation:
        db.set_profile(sid, p | {"person": None})
        return get_profile(sid)
    if relation not in (*RELATION, "other") or not PHONE.match(phone or ""):
        return JSONResponse({"error": "a relation and a +91 mobile number are needed"}, status_code=400)
    db.set_profile(sid, p | {"person": {"relation": relation, "name": clean_name(name) or None, "phone": phone}})
    return get_profile(sid)


@app.post("/api/baby/name")
def set_baby_name(sid: str = Form(...), name: str = Form(...)):
    """Her baby's name, changed on her profile (used on Baby, in the vaccine answer and in her tips)."""
    m, b = db.mother(sid), db.baby(sid)
    n = clean_name(name)
    if not m or not n:
        return JSONResponse({"error": "a name is needed"}, status_code=400)
    db.set_baby(sid, n.capitalize() if n.isascii() else n, (b or {}).get("sex"), (b or {}).get("born") or m["delivered"],
                (b or {}).get("birth_kg"))
    return get_profile(sid)


@app.get("/api/conversation")
def conversation(sid: str):
    """Talk's conversation view, opened again (13 Dec, Divya: what she talked about stays): her last turns, oldest
    first, each with Sakhi's answer and a card's source."""
    out = []
    for t in db.conversation(sid):
        card = BY_ID.get(t["card"]) if t["card"] else None
        out.append({"id": t["id"], "at": t["at"], "said": t["said"], "say": t["reply"], "kind": t["kind"],
                    "source": {"name": card["source"], "url": card["url"]} if card else None})
    return {"items": out}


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
        h = voice.prepare(t["reply"], now=False)   # replay: on disk, or made only if she plays it
        items.append({
            "id": t["id"], "at": t["at"], "said": t["said"], "say": t["reply"], "kind": t["kind"], "card": t["card"],
            "day": (db.dt.date.fromisoformat(t["at"][:10]) - delivered).days if delivered else None,
            "source": {"name": card["source"], "url": card["url"]} if card else None,
            "audio": f"/api/voice/{h}.mp3" if h else None,
        })
    return {"items": items}


def next_vaccine(sid, day):
    """Her baby's next vaccine visit not yet marked (the national schedule, so true anywhere in India), or None."""
    marks = db.vaccines(sid)
    v = next((v for v in VACCINES if v["day"] >= day and not marks.get(v["day"])), None)
    return {"day": v["day"], "when": v["when"], "when_hi": v["when_hi"], "in": v["day"] - day} if v else None


# How she feeds (first run, changed any time on Baby). A mother who gives any of her own milk is "feeding" for the food
# facts and the "enough milk" signs; "mostly formula" is not asked to count anything.
FEEDING = ("breast_only", "expressed", "formula_too", "mostly_formula")
OWN_MILK = {"breast_only", "expressed", "formula_too"}
FEEDING_TIPS = {"latch", "combine", "bottle_lead", "store_milk", "formula"}   # personal.json, shown on Baby
ENOUGH_URL = "https://www.nhs.uk/baby/breastfeeding-and-bottle-feeding/breastfeeding-problems/enough-milk/"
BOTTLE_URL = "https://www.nhs.uk/baby/breastfeeding-and-bottle-feeding/bottle-feeding/advice/"


def feed_note(sid):
    """The line under the feed counter on Ghar and Baby: no target to hit (9 Dec, Divya: milk differs from mother to
    mother, no pressure). The NHS says feed as often as the baby wants; with bottles, follow the baby's lead."""
    if (db.profile(sid) or {}).get("feeding") == "mostly_formula":
        return {"en": "Follow your baby's lead", "hi": "बच्चे के हिसाब से पिलाइए", "source": "NHS: Bottle feeding advice",
                "url": BOTTLE_URL}
    return {"en": "As often as your baby wants", "hi": "जितनी बार बच्चा चाहे", "source": "NHS: Is my baby getting enough milk?",
            "url": ENOUGH_URL}


# What her baby's wees and poos should look like by age (12 Dec, Divya: bodies that doctors stand behind, agreeing).
# Wees: MoHFW's MAA training module for ANMs ("passes urine about 6 times a day"), AAP ("6 or more ... by 5 to 7 days")
# and CDC (1 on day 1, 2 on day 2, 6 from day 4-7). Poos: AAP (3-4+ a day from day 5), CDC ("fewer than 3 by day 5" is a
# concern), UNICEF UK Baby Friendly (at least 2 a day up to 6 weeks); after 6 weeks a few days without one can be normal.
WEE_POO_SOURCES = [
    {"name": "MoHFW (MAA training module for ANMs)",
     "url": "https://nhm.gov.in/New_Updates_2018/NHM_Components/RMNCHA/CH/Schemes/Maa/Training_Module_English_Lowres.pdf"},
    {"name": "AAP", "url": "https://www.healthychildren.org/English/ages-stages/baby/breastfeeding/Pages/"
                           "How-to-Tell-if-Baby-is-Getting-Enough-Milk.aspx"},
    {"name": "CDC", "url": "https://www.cdc.gov/infant-toddler-nutrition/breastfeeding/newborn-basics.html"},
    {"name": "UNICEF UK Baby Friendly", "url": "https://www.unicef.org.uk/babyfriendly/wp-content/uploads/sites/2/2018/07/"
                                               "breastfeeding_assessment_tool_hv.pdf"},
]


def wees_poos(day):
    """The wees and poos usual at this age: a goal for the counter (or None) and one line each, in both languages."""
    if day is None or day <= 2:
        wees = {"goal": "1–2", "en": "In the first 2 days, 1 or 2 wees a day is usual.",
                "hi": "पहले 2 दिनों में दिन में 1 या 2 बार सुसु होना आम है।"}
        poos = {"goal": "1+", "en": "The first poos are dark and sticky; at least 1 a day.",
                "hi": "पहली पॉटी काली और चिपचिपी होती है; दिन में कम से कम 1 बार।"}
    elif day <= 4:
        wees = {"goal": "3+", "en": "Wees grow each day; from about day 5, at least 6 a day, pale in colour.",
                "hi": "सुसु हर दिन बढ़ती है; लगभग पाँचवें दिन से, दिन में कम से कम 6 बार, हल्के रंग की।"}
        poos = {"goal": "2+", "en": "Poos turn from dark to green, then yellow; at least 2 a day.",
                "hi": "पॉटी काली से हरी, फिर पीली होती जाती है; दिन में कम से कम 2 बार।"}
    else:
        wees = {"goal": "6+", "en": "From day 5: at least 6 wees a day, pale yellow. Fewer, or dark yellow: ask your doctor early.",
                "hi": "पाँचवें दिन से: दिन में कम से कम 6 बार सुसु, हल्की पीली। कम हो, या गहरी पीली हो, तो डॉक्टर से जल्दी पूछिए।"}
        poos = ({"goal": "2+", "en": "Up to 6 weeks most babies poo several times a day, yellow and soft. Fewer than 2 a day: "
                                     "ask your doctor.",
                 "hi": "6 हफ़्ते तक ज़्यादातर बच्चे दिन में कई बार पॉटी करते हैं, पीली और नरम। दिन में 2 से कम हो तो डॉक्टर से पूछिए।"}
                if day <= 42 else
                {"goal": None, "en": "After 6 weeks a baby on breast milk may go a few days without a poo. That's normal if it's "
                                     "soft and your baby is growing.",
                 "hi": "6 हफ़्ते के बाद माँ का दूध पीने वाला बच्चा कुछ दिन बिना पॉटी के रह सकता है। पॉटी नरम हो और बच्चा बढ़ रहा "
                       "हो तो ये ठीक है।"})
    return {"wees": wees, "poos": poos, "weight": {
        "en": "These are signs. Your baby's weight, checked at visits, is the real check.",
        "hi": "ये बस संकेत हैं। असली जाँच बच्चे का वज़न है, जो हर विज़िट पर देखा जाता है।"}, "sources": WEE_POO_SOURCES}


def enough_milk(sid, day):
    """Baby's "Is your baby getting enough milk?" card: the NHS signs, the wees and poos to expect at this age, and to
    ask early. For a mother who gives her own milk; None for mostly formula (these signs are the breastfeeding page's)."""
    feeding = (db.profile(sid) or {}).get("feeding")
    if feeding not in OWN_MILK and feeding is not None:
        return None
    return {
        "signs": [
            {"en": "You can hear and see your baby swallowing.", "hi": "बच्चे के निगलने की आवाज़ आती है और दिखता है।"},
            {"en": "Your baby is calm during feeds and content after most of them.",
             "hi": "पिलाते समय बच्चा शांत रहता है, और ज़्यादातर बार पीने के बाद संतुष्ट दिखता है।"},
            {"en": "Your baby gains weight steadily after the first 3 to 4 days.",
             "hi": "पहले 3-4 दिनों के बाद बच्चे का वज़न धीरे धीरे बढ़ता है।"},
        ],
        **wees_poos(day),
        "worry": {"en": "Worried about how much milk your baby gets? Ask early: a doctor, nurse or breastfeeding "
                        "specialist can watch a feed. Many mothers worry; it can take a while to feel sure.",
                  "hi": "बच्चे को दूध कितना मिल रहा है, इसकी चिंता हो तो जल्दी पूछिए: डॉक्टर, नर्स या दूध पिलाने की जानकार एक बार "
                        "पिलाते हुए देख सकती हैं। बहुत सी माँओं को ये चिंता होती है; भरोसा आने में थोड़ा समय लगता है।"},
        "source": "NHS: Is my baby getting enough milk?", "url": ENOUGH_URL,
    }


@app.post("/api/feeding")
def set_feeding(sid: str = Form(...), feeding: str = Form(...)):
    """She changes how she feeds (it changes week to week); the plan, the tips and Sakhi's answers follow."""
    p = db.profile(sid)
    if feeding not in FEEDING or p is None:
        return JSONResponse({"error": "unknown feeding or no profile"}, status_code=400)
    db.set_profile(sid, p | {"feeding": feeding})
    return baby(sid)


@app.get("/api/me")
def me(sid: str):
    """Ghar: who she is today, her baby's next vaccine visit, whether a mood check is due, and a tip of the day.
    {} until she has told Sakhi her name and days."""
    m = db.mother(sid)
    if not m:
        return {}
    day = m["day"]
    tip = CARDS[day % len(CARDS)]   # a different sourced card each day, never a model's words
    return {
        "name": m["name"], "day": day, "moods": [r["score"] for r in db.moods(sid)],
        "ready": db.profile(sid) is not None, "baby": db.baby(sid),
        "person": person(sid),   # her trusted person (None: she chose no one)
        "next_vaccine": next_vaccine(sid, day),
        "feed_note": feed_note(sid),
        "supplements": (db.profile(sid) or {}).get("supplements") or [],   # Today's care: only the tablets she takes
        "for_you": personal.for_her(db.profile(sid), db.baby(sid), day)[:3],   # her own tips, sourced
        "mood_due": mood_due(sid, day),
        "feeling_today": next((f["face"] for f in db.feelings(sid, 1)), None),   # her face today, if she tapped one
        "tip": {"id": tip["id"], "say": tip["say"], "say_hi": tip["say_hi"], "source": tip["source"], "url": tip["url"]},
    }


@app.get("/api/timeline")
def timeline(sid: str):
    """Safar, "Ab tak": what has happened so far, newest first. Facts only; the app says them in her language.
    Thoughts of self-harm stay off it: her phone is often the family's phone. A mood alert is the mood item itself."""
    m = db.mother(sid)
    delivered = db.dt.date.fromisoformat(m["delivered"]) if m else None

    def day(at):
        return (db.dt.date.fromisoformat(at[:10]) - delivered).days if delivered else None

    items, seen = [], set()
    for t in db.answers(sid):                       # newest first: a topic asked twice shows once, the latest
        if t["card"] in seen:
            continue
        if t["card"]:
            seen.add(t["card"])
        items.append({"at": t["at"], "kind": "question", "topic": TOPIC.get(t["card"]),
                      "topic_hi": TOPIC_HI.get(t["card"])})
    for r in db.moods(sid):
        level = "high" if r["score"] >= mood.LIKELY else "mid" if r["score"] >= mood.POSSIBLE else "ok"
        items.append({"at": r["at"], "kind": "mood", "level": level})
    for a in db.alerts_for(sid):
        if a["kind"] in ("mother", "baby", "sos"):
            items.append({"at": a["at"], "kind": "alert", "alert": a["kind"], "done": bool(a["done"])})
    when = {v["day"]: v for v in VACCINES}
    for r in db.vaccine_marks(sid):
        if r["stop"] in when:
            v = when[r["stop"]]
            items.append({"at": r["at"], "kind": "vaccine", "status": r["status"], "when": v["when"],
                          "when_hi": v["when_hi"]})
    items.sort(key=lambda i: i["at"], reverse=True)
    for i in items:
        i["day"] = day(i["at"])
    # What comes next: every vaccine visit with her mark (the app picks the next one by her day), and the mood check.
    vaccines = [{k: v[k] for k in ("day", "when", "when_hi", "status", "missed")} for v in baby(sid)["visits"]]
    return {"day": m["day"] if m else None, "items": items[:30], "plans": plans_of(sid, delivered),
            "feelings": [{"day": (db.dt.date.fromisoformat(f["day"]) - delivered).days if delivered else None,
                          "face": f["face"]} for f in db.feelings(sid)], "vaccines": vaccines, "mood_due_in": mood_due_in(m, sid) if m else None}


# Her own calendar (12 Dec): a doctor's visit or anything she wants to remember, added by tapping a day on Safar.
# Kept in her profile as real dates, so a corrected delivery date never moves them. Her words, never health advice.
CLOCK = re.compile(r"([01]\d|2[0-3]):[0-5]\d")


def plans_of(sid, delivered):
    """Her plans, soonest first (one without a time first on its day), each with its baby-day for the calendar
    (None until she has told her days)."""
    plans = sorted((db.profile(sid) or {}).get("plans") or [], key=lambda x: (x["date"], x.get("time") or ""))
    return [x | {"day": (db.dt.date.fromisoformat(x["date"]) - delivered).days if delivered else None} for x in plans]


@app.get("/api/food/today")
def get_food_today(sid: str):
    """Nutrition: what she has told Sakhi she ate today, calories so far, glasses of water, and her daily need."""
    return food_today(sid) if db.mother(sid) else JSONResponse({"error": "unknown"}, status_code=400)


@app.post("/api/food/meal")
def log_meal(sid: str = Form(...), slot: str = Form(...), meal: str = Form("")):
    """A plan meal ticked (logs its dishes, in place of anything that meal time logged before) or unticked (meal="")."""
    if not db.mother(sid) or slot not in SLOT_NAME or (meal and foods.meal_items(meal) is None):
        return JSONResponse({"error": "unknown"}, status_code=400)
    db.forget_meal(sid, slot)
    if meal:
        db.add_food(sid, [i for i in foods.meal_items(meal) if i["kcal"] is not None], meal=f"{slot}:{meal}")
    return food_today(sid)


@app.post("/api/food/forget")
def forget_food(sid: str = Form(...), id: int = Form(...)):
    """× on a dish she logged (a mistake, or Sakhi heard it wrong)."""
    db.forget_food(sid, id)
    return get_food_today(sid)


@app.post("/api/body")
def set_body(sid: str = Form(...), weight: float | None = Form(None), age: int | None = Form(None),
             activity: Literal["light", "moderate", "vigorous", "home", "active"] | None = Form(None)):
    """Her weight, age and how active she is, from her profile: her daily need becomes her own (energy.py)."""
    p = db.profile(sid)
    if p is None or (weight is not None and not 30 <= weight <= 150) or (age is not None and not 14 <= age <= 55):
        return JSONResponse({"error": "body"}, status_code=400)
    activity = energy.OLD.get(activity, activity)
    db.set_profile(sid, p | {k: v for k, v in (("weight", weight), ("age", age), ("activity", activity)) if v is not None})
    return get_profile(sid)


@app.post("/api/plans")
def add_plan(sid: str = Form(...), day: int = Form(...), title: str = Form(...), time: str = Form("")):
    """She adds a plan on a day of her calendar (today or ahead), with an exact time ("HH:MM") if she knows it.
    Returns her plans."""
    m = db.mother(sid)
    if not m or not m["day"] <= day <= m["day"] + 400:
        return JSONResponse({"error": "bad plan"}, status_code=400)
    delivered = db.dt.date.fromisoformat(m["delivered"])
    if not save_plan(sid, delivered + db.dt.timedelta(days=day), title, time or None):
        return JSONResponse({"error": "bad plan"}, status_code=400)
    return {"plans": plans_of(sid, delivered)}


@app.post("/api/plans/delete")
def delete_plan(sid: str = Form(...), id: str = Form(...)):
    """She removes one of her plans. Returns her plans."""
    m, p = db.mother(sid), db.profile(sid) or {}
    if not m:
        return JSONResponse({"error": "unknown"}, status_code=400)
    db.set_profile(sid, p | {"plans": [x for x in p.get("plans") or [] if x["id"] != id]})
    return {"plans": plans_of(sid, db.dt.date.fromisoformat(m["delivered"]))}


def food_plan(sid):
    """Today's seven small meals for her, from her food habits and first-run answers (meals.py). No habits yet:
    the app asks what she eats first."""
    p, m = db.profile(sid) or {}, db.mother(sid)
    habits = p.get("habits")
    day = m["day"] if m else db.today().toordinal()
    weekday = DAYS[db.today().weekday()]
    if habits:
        habits = habits | {"prefs": p.get("prefs") or {}}
    out = {"habits": habits, "prefs": p.get("prefs") or {}, "times": meals.time_choices(), "pantry": meals.pantry(),
           "source": meals.DATA["source"], "url": meals.DATA["url"], "need": feeding_need(p, m["day"] if m else None)}
    return out | (meals.plan(habits, p, day, p.get("plan_shift", 0), weekday) if habits else {"slots": [], "notes": [], "kitchen": []})


def feeding_need(p, day):
    """For the food plan, under its nutrient rings: the extra a breastfeeding mother needs a day, from ICMR-NIN (the fact's
    `numbers`, which are for the food plan only), for her baby's age. None if she doesn't breastfeed, or after a year.
    What she ate is never counted in calories: our meals have no sourced amounts (CLAUDE.md)."""
    fact = next(f for f in knowledge.FACTS if f["id"] == "more_food_while_feeding")
    if p.get("feeding") not in fact["applies"]["feeding"] or day is None or day > 365:
        return None
    first = day < 183
    n = fact["numbers"]["0-6_months" if first else "7-12_months"]
    kcal, g = n["extra_kcal"], f"{n['extra_protein_g']:g}"
    return {"en": f"A feeding mother needs about {kcal} extra calories and {g} g extra protein a day "
                  f"{'in her baby’s first six months' if first else 'from six to twelve months'}. Small meals through "
                  "the day, like today's, make that easier.",
            "hi": f"दूध पिलाने वाली माँ को {'बच्चे के पहले छह महीनों में' if first else 'छह से बारह महीने तक'} रोज़ "
                  f"लगभग {kcal} कैलोरी और {g} ग्राम प्रोटीन ज़्यादा चाहिए। आज की तरह दिन भर थोड़ा-थोड़ा खाने से यह "
                  "आसान होता है।",
            "source": fact_sources(fact["id"])[:1]}   # the numbers are ICMR-NIN's (the fact's first source)


@app.post("/api/recipe")
def recipe(sid: str = Form(...), meal: str = Form(...), lang: str = Form("hi")):
    """A cooking idea for one meal of her plan, from her own kitchen, in her language. Checked in code (recipe_ok);
    after two tries that fail the check, she gets an honest "not now" instead."""
    p = db.profile(sid) or {}
    habits = p.get("habits") or {}
    option = next((o for slot in meals.SLOTS for o in slot["options"] if o["id"] == meal), None)
    if not option or not habits:
        return JSONResponse({"error": "unknown meal, or no food habits yet"}, status_code=400)
    diet, problems = habits["diet"], set(p.get("problems") or [])
    rank = meals.DIETS.index(diet)
    hi = lang_code(lang) == "hi"
    shown = {meals.KITCHEN[k]["en"]: meals.KITCHEN[k]["hi" if hi else "en"] for k in meals.KITCHEN if k in (habits.get("have") or [])}
    shown |= {e["name"]: e["name"] for e in habits.get("extra") or []
              if not e.get("as") or meals.DIETS.index(meals.KITCHEN[e["as"]].get("diet", "veg")) <= rank}
    names = list(shown)   # her kitchen as the model reads it (English names, her own items as she typed them)
    key = (meal, tuple(sorted(names)), diet, "sugar" in problems, "bp" in problems, hi)
    if key not in RECIPES:
        m = db.mother(sid)
        prompt = RECIPE.format(name=m["name"] if m else "the mother", meal=option["en"],
                               kitchen=", ".join(names) or "the usual Indian home kitchen", script=SCRIPT["hi" if hi else "en"],
                               diet=RECIPE_DIET[diet],
                               sugar=" No sugar, jaggery, honey or anything sweet: she has high blood sugar." if "sugar" in problems else "",
                               bp=" Use only a little salt: she has high blood pressure." if "bp" in problems else "")
        for _ in range(2):
            try:
                got = word(prompt, option["hi" if hi else "en"])
            except httpx.HTTPError:
                break
            if recipe_ok(got, diet, problems):
                RECIPES[key] = {"name": got["name"].strip(), "steps": [x.strip() for x in got["steps"] if isinstance(x, str) and x.strip()],
                                "uses": [shown[n] for n in names if any(n.lower() in str(u).lower() or str(u).lower() in n.lower()
                                                                        for u in got.get("uses") or [])],
                                "minutes": got["minutes"] if isinstance(got.get("minutes"), int) and 0 < got["minutes"] < 240 else None}
                break
            print(f"[recipe] {meal}: failed the check, trying again", flush=True)
    if key not in RECIPES:
        return {"error": "Sakhi couldn't write this recipe just now. Please try again." if not hi else
                         "सखी अभी ये तरीका नहीं लिख पाई। थोड़ी देर में फिर से कोशिश करो।"}
    return RECIPES[key] | {"meal": meal}


def fact_sources(fact_id):
    """[{name, url}] for one nutrition.json fact: each body once, first source first."""
    fact = next(f for f in knowledge.FACTS if f["id"] == fact_id)
    out = []
    for src in fact["sources"]:
        s = knowledge.SOURCES[src["id"]]
        if all(o["name"] != s["org"] for o in out):
            out.append({"name": s["org"], "url": s["url"]})
    return out


@app.get("/api/meal")
def meal_page(sid: str, id: str):
    """One meal's own page: what it gives (a sourced line per mark), what of her kitchen it uses, her own note."""
    p = db.profile(sid) or {}
    got = meals.page(id, p.get("habits") or {}, p, fact_sources)
    return got or JSONResponse({"error": "unknown meal"}, status_code=404)


@app.get("/api/plan")
def get_plan(sid: str):
    return food_plan(sid)


@app.post("/api/plan/change")
def change_plan(sid: str = Form(...)):
    """"Change": every meal moves on to its next choices, and stays so until she changes it again."""
    p = db.profile(sid) or {}
    db.set_profile(sid, p | {"plan_shift": p.get("plan_shift", 0) + 1})
    return food_plan(sid)


@app.post("/api/habits")
def set_habits(sid: str = Form(...), diet: str = Form(...), staple: str = Form(...),
               breakfast: Annotated[int | None, Form()] = None, lunch: Annotated[int | None, Form()] = None,
               dinner: Annotated[int | None, Form()] = None, have: Annotated[str | None, Form()] = None,
               extra: Annotated[str | None, Form()] = None):
    """What she eats (veg / egg / non-veg, roti / rice / both), when she eats breakfast, lunch and dinner, and what
    is in her kitchen (have: kitchen ids, comma-separated; "" = none ticked, the plan uses every food).
    Kept in her profile; changeable any time. No times sent: her old ones, or the usual 8, 1 and 8. No have sent:
    the kitchen she told before (the planner form or Talk). extra: her own items, JSON [{name, group}], each filed
    under a kitchen id (sort_extras) so the plan can use it."""
    if diet not in meals.DIETS or staple not in meals.STAPLES:
        return JSONResponse({"error": "diet: veg|egg|nonveg, staple: roti|rice|both"}, status_code=400)
    p = db.profile(sid) or {}
    times = (p.get("habits") or {}).get("times") or meals.DEFAULT_TIMES
    times = {k: v if v is not None else times[k] for k, v in (("breakfast", breakfast), ("lunch", lunch), ("dinner", dinner))}
    if any(times[k] not in meals.ASKED[k] for k in times):
        return JSONResponse({"error": "breakfast 7-10, lunch 12-15, dinner 19-22"}, status_code=400)
    kept = {k: v for k, v in (p.get("habits") or {}).items() if k in ("have", "have_on", "extra")}
    if have is not None:   # ticked in the planner: only known ids, and only foods her diet includes
        rank = meals.DIETS.index(diet)
        ticked = {x.strip() for x in have.split(",")}
        kept = {"have": [k for k, v in meals.KITCHEN.items() if k in ticked and meals.DIETS.index(v.get("diet", "veg")) <= rank],
                "have_on": db.today().isoformat(), "extra": (p.get("habits") or {}).get("extra") or []}
    if extra is not None:
        try:
            items = json.loads(extra)
        except ValueError:
            items = []
        groups = {g["id"] for g in meals.DATA["kitchen_groups"]}
        clean, seen = [], set()
        for e in items if isinstance(items, list) else []:
            name = re.sub(r"\s+", " ", str(e.get("name", "")) if isinstance(e, dict) else "").strip()[:30]
            if name and e.get("group") in groups and name.lower() not in seen and len(clean) < 20:
                seen.add(name.lower())
                clean.append({"name": name, "group": e["group"]})
        kept["extra"] = sort_extras(clean, (p.get("habits") or {}).get("extra"))
    db.set_profile(sid, p | {"habits": {"diet": diet, "staple": staple, "times": times} | kept, "plan_shift": 0})
    return food_plan(sid)


def growth_now(day):
    """What most babies do at this age (growth.json): the last stage that has begun. Facts with a source, no advice."""
    return next((g for g in reversed(GROWTH) if day >= g["from"]), GROWTH[0])


@app.get("/api/baby")
def baby(sid: str):
    """Her baby's vaccine visits, each with what she marked ('given', 'check' = show the card next time, or none),
    and what most babies do at this age."""
    m, marks, missed = db.mother(sid), db.vaccines(sid), db.vaccine_missed(sid)
    b = db.baby(sid) or {}
    return {"day": m["day"] if m else None, "name": b.get("name"), "sex": b.get("sex"),   # "Pari this week", her picture
            "visits": [{**v, "status": marks.get(v["day"]), "missed": missed.get(v["day"], [])} for v in VACCINES],
            "feed_note": feed_note(sid), "enough": enough_milk(sid, m["day"] if m else None),
            # Her feeding tips on Baby's feeding card: Ghar's "For you" shows only the top 3, often her own healing
            "feeding_tips": [t for t in personal.for_her(db.profile(sid), db.baby(sid), m["day"] if m else None)
                             if t["id"] in FEEDING_TIPS],
            "feeding": (db.profile(sid) or {}).get("feeding"),
            "now": {k: v for k, v in growth_now(m["day"]).items() if k != "from"} if m else None}


@app.post("/api/feeling")
def feeling(sid: str = Form(...), face: int = Form(...)):
    """Her one tap a day: how she feels, 1 (very low) to 5 (very good). A log for her and Safar's mood line, never a
    score: the 10-question check stays the screening."""
    if face not in range(1, 6):
        return JSONResponse({"error": "face 1-5"}, status_code=400)
    db.set_feeling(sid, face)
    return {"ok": True, "today": face}


@app.post("/api/baby/vaccine")
def mark_vaccine(sid: str = Form(...), stop: int = Form(...), status: str = Form(""), missed: str = Form("")):
    """Mark a visit: 'given' (all), 'check' (not sure: the card is read at the next visit), 'missed' with the names
    she knows from her card (missed: a JSON list; her own names too, a private hospital's card says "Hexa"), or ''
    to take the mark away. 'missed' with an empty list = she has since got them all: the visit becomes 'given'."""
    if stop not in VACCINE_DAYS or status not in ("given", "check", "missed", ""):
        return {"error": "unknown visit or status"}
    names = []
    if status == "missed":
        try:
            raw = json.loads(missed or "[]")
        except ValueError:
            raw = None
        if not isinstance(raw, list) or len(raw) > 10 or not all(isinstance(n, str) for n in raw):
            return {"error": "missed: a list of up to 10 names"}
        for n in raw:
            n = " ".join(n.split())[:40]
            if n and n.lower() not in (x.lower() for x in names):
                names.append(n)
        if not names:
            status = "given"
    db.set_vaccine(sid, stop, status, names)
    return baby(sid)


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
    when = {v["day"]: v["when"] for v in VACCINES}
    for m in mothers:
        m["teeka_check"] = [when[d] for d in m["teeka_check"] if d in when]   # "6 hafte": read her card at the visit
    return {"asha": ASHA_NAME, "mothers": [{k: m[k] for k in ("sid", "name", "day", "moods", "open", "asked", "teeka_check")}
                                          for m in mothers], "topics": topics, **get_alerts()}


@app.post("/api/alerts/{alert_id}/done")
def alert_done(alert_id: int):
    db.alert_done(alert_id)
    return {"ok": True}


@app.get("/api/status")
def status():
    return {"groq": bool(os.getenv("GROQ_API_KEY", "").strip()),
            "openrouter": bool(os.getenv("OPENROUTER_API_KEY", "").strip()),
            "cartesia": bool(os.getenv("CARTESIA_API_KEY", "").strip() and voice.VOICE),
            "asha": ASHA_NAME, "asha_phone": ASHA_PHONE}


@app.get("/")
def index():
    return FileResponse(HERE / "static" / "index.html")
