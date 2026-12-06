"""No-network checks of everything decided in code. Run: python test_sakhi.py"""

import json
import os
import tempfile

os.environ["GROQ_API_KEY"] = ""          # never call the model from here
os.environ["CARTESIA_API_KEY"] = ""
os.environ["SAKHI_DB"] = os.path.join(tempfile.mkdtemp(), "test.db")
os.environ["DEMO_SEED"] = "0"

from app import db, main, mood, safety  # noqa: E402

# Routing words that must not be mistaken for each other.
assert not main.ELDERS.search("Saas keh rahi hai pehla doodh mat pilao, sahi hai?")
assert main.ELDERS.search("Ye maaji ko bata do")
assert main.ELDERS.search("saas ko samjha do please")
assert main.ELDERS.search("Please tell this to my mother-in-law")
assert main.MOOD_ASK.search("Sakhi, mera haal poocho")
assert main.MOOD_ASK.search("aajkal bahut ro rahi hoon")
assert not main.MOOD_ASK.search("Kya khaun?")
assert main.YES.search("Haan ji, poocho") and not main.YES.search("nahi abhi nahi")

# Every card is complete, the ids are unique, and each has a spoken topic name.
cards = json.load(open("app/cards.json", encoding="utf-8"))
assert len({c["id"] for c in cards}) == len(cards)
assert all(c["say"] and c["source"] and c["url"].startswith("https://") and c["id"] in main.TOPIC for c in cards)

# A new mother is asked who she is; her answer is saved with her day since delivery.
assert main.opener("t")["say"] == main.ASK_ABOUT_HER
main.brain.ask_json = lambda system, user: {"name": "priya", "days": 9}
assert "9va din" in main.handle("t", "Main Priya hoon, nau din hue")["say"]
assert db.mother("t")["day"] == 9 and db.mother("t")["name"] == "Priya"

# Day 9, never checked: Sakhi offers the mood check and "haan" starts it.
assert main.opener("t")["say"].endswith("Bas das chhote sawaal hain.")
assert main.handle("t", "haan ji")["progress"] == "1 / 10"

# Danger beats everything, even mid mood check, and never calls a model.
s = main.session("t")
s.update(mood=3, scores=[0, 1, 0])
r = main.handle("t", "mujhe lagta hai mar jaun")
assert r["kind"] == "danger" and r["call"][0][0] == "14416" and s["mood"] is None
assert db.all_alerts()[0]["reason"] == "Thoughts of self-harm" and db.all_alerts()[0]["by"] == "code"
# ...and the next visit follows it up.
hello = main.opener("t")["say"]
assert "mann bahut bhaari tha" in hello and "mar jaun" not in hello   # never read self-harm words back

# Mood check arithmetic: question 10 above zero is an alert on its own.
main.brain.ask_json = lambda system, user: {"score": 1}
s.update(mood=mood.SELF_HARM, scores=[0] * 9)
assert main.handle("t", "kabhi kabhi")["kind"] == "danger"
assert db.all_alerts()[0]["by"] == "mood check, question 10"

# Nine answers of 2 = 18 -> likely, the ASHA is told; nine of 1 = 9 -> no alert. Both are kept.
for each, alerted in ((2, True), (1, False)):
    # question 10 answered "never" (0); the other nine score `each`
    main.brain.ask_json = lambda system, user, e=each: {"score": 0 if "nuksaan" in user else e}
    before = len(db.all_alerts())
    s.update(mood=0, scores=[])
    for _ in range(10):
        r = main.handle("t", "jawab")
    assert r.get("score") == each * 9 and (len(db.all_alerts()) > before) == alerted, (each, r)
assert [m["score"] for m in db.moods("t")] == [18, 9]

# Sakhi has no end date: she says where the mother is, and the mood checks go on, less often.
assert main.since(9) == "aaj aapka 9va din hai"
assert main.since(50) == "delivery ko 7 hafte ho gaye" and main.since(96) == "delivery ko 3 mahine ho gaye"
assert [main.mood_every(d) for d in (10, 42, 60, 200)] == [3, 3, 7, 14]
main.brain.ask_json = lambda system, user: {"name": "meena", "days": 96}
assert "3 mahine" in main.handle("m", "Main Meena hoon, teen mahine hue")["say"]
assert main.opener("m")["say"].endswith("Bas das chhote sawaal hain.")     # and her mood is still asked
db.add_mood("m", 4)
assert "haal" not in main.opener("m")["say"]                              # not again the same day...
os.environ["SAKHI_TODAY"] = (db.today() + db.dt.timedelta(days=14)).isoformat()
assert main.opener("m")["say"].endswith("Bas das chhote sawaal hain.")     # ...but two weeks on, yes
os.environ.pop("SAKHI_TODAY")
main.brain.ask_json = lambda system, user: {"name": "sita", "days": 800}     # no cap on how long ago
assert "2 saal" in main.handle("w", "Sita, do saal pehle")["say"] and db.mother("w")["day"] == 800
assert main.mood_every(800) == 14

# Hindi mode: she hears and reads Devanagari, the quick word checks understand it, and code still decides.
DEV = main.voice.DEVANAGARI
assert all(DEV.search(c["say_hi"]) and not DEV.search(c["say"]) for c in cards)
assert len(main.mood.QUESTIONS_HI) == len(main.mood.QUESTIONS) and all(DEV.search(q) for q in main.mood.QUESTIONS_HI)
assert all(DEV.search(h["say_hi"]) for h in safety.HELP.values())
assert main.YES.search("हाँ जी, पूछो") and main.YES.search("ठीक है") and not main.YES.search("नहीं, अभी नहीं")
assert not main.YES.search("हाथ में दर्द है")                     # "हा" only as a whole word
assert main.MOOD_ASK.search("सखी, मेरा हाल पूछो") and main.ELDERS.search("ये माँजी को बता दो")
assert not main.ELDERS.search("सास कह रही है पहला दूध मत पिलाओ, सही है?")
main.use_lang("h", "hi")
assert main.opener("h")["say"] == main.ASK_ABOUT_HER_HI
main.brain.ask_json = lambda system, user: {"name": "प्रिया", "days": 9}
assert main.handle("h", "मैं प्रिया हूँ, नौ दिन हुए")["say"].startswith("शुक्रिया प्रिया, आज आपका 9वाँ दिन है")
assert main.since(100, True) == "डिलीवरी को 3 महीने हो गए"
hello = main.opener("h")["say"]
assert hello.endswith("बस दस छोटे सवाल हैं।") and DEV.search(hello)
r = main.handle("h", "हाँ जी")
assert r["progress"] == "1 / 10" and r["say"].startswith(main.mood.START_HI)
main.session("h")["mood"] = None
main.brain.ask_json = lambda system, user: {"danger": False, "intent": "card", "card": "papaya"}
assert main.handle("h", "पपीता खा सकती हूँ?")["say"] == main.BY_ID["papaya"]["say_hi"]
main.use_lang("h", "hinglish")                                       # switching back takes effect at once
assert main.handle("h", "Papita kha sakti hoon?")["say"] == main.BY_ID["papaya"]["say"]
main.use_lang("h", "hi")
r = main.handle("h", "मुझे लगता है मर जाऊँ")
assert r["kind"] == "danger" and DEV.search(r["say"]) and r["call"][0][0] == "14416"
assert db.all_alerts()[0]["reason"] == "Thoughts of self-harm"      # the ASHA's alert stays in English
assert main.mood.result(15, True)[1] == main.mood.result(15)[1] and DEV.search(main.mood.result(15, True)[0])

# Outside her and her baby's health, Sakhi declines with a fixed line; no model writes the answer.
main.use_lang("h", "hinglish")
calls = []
def model(system, user):
    calls.append(system)
    return {"danger": False, "intent": "off_topic", "card": None}
main.brain.ask_json = model
r = main.handle("h", "India ka match kaun jeeta?")
assert r == {"kind": "off_topic", "say": main.OFF_TOPIC} and len(calls) == 1     # only the router ran
main.use_lang("h", "hi")
assert main.handle("h", "प्रधानमंत्री कौन है?")["say"] == main.OFF_TOPIC_HI
main.brain.ask_json = lambda system, user: {"danger": False, "intent": "something_new"}
assert main.handle("h", "kuch bhi")["kind"] == "off_topic"                          # an unknown intent is not answered
# The router says "other" but the answering model finds it out of scope, or is unsure: still declined.
for general in ({"in_scope": False, "say": None}, {"say": "Kuch bhi"}, {"in_scope": True, "say": ""}):
    main.brain.ask_json = lambda system, user, g=general: g if "in_scope" in system else {"intent": "other"}
    assert main.handle("h", "Mere pati ko BP hai, kya karein?")["kind"] == "off_topic", general
main.brain.ask_json = lambda system, user: ({"in_scope": True, "say": "Haan, bacche ka teeka samay pe lagwao."}
                                            if "in_scope" in system else {"intent": "other"})
assert main.handle("h", "Bacche ka teeka kab lagega?")["kind"] == "general"          # in scope is still answered
main.brain.ask_json = lambda system, user: {"intent": "thanks"}
assert main.handle("h", "शुक्रिया")["kind"] == "general"                              # a thank-you is not refused

# Asking about Sakhi gets her fixed intro, never the "only health" line, and no model call.
def no_model(system, user):
    raise AssertionError("asking about Sakhi must not call the model")
main.brain.ask_json = no_model
for q in ("Who are you?", "aap kaun ho", "Tum kya kar sakti ho?", "Are you a doctor?", "आप कौन हो?"):
    r = main.handle("h", q)
    assert r["kind"] == "about" and "sirf" not in r["say"] and "सिर्फ़" not in r["say"], q
for q in ("Mere doctor ne kaha aaram karo", "Kaun sa khaana achha hai?", "who gave you this?"):
    assert not main.ABOUT_RE.search(q), q
main.brain.ask_json = lambda system, user: {"intent": "about"}                      # the router can name it too
assert main.handle("h", "Tumhe kisne banaya?")["kind"] == "about"
assert main.safety.check("Who are you? Mujhe bahut khoon aa raha hai") == "mother"   # danger still comes first
assert main.handle("h2", "Who are you? Mujhe bahut khoon aa raha hai")["kind"] == "danger"

# Before she has said her name and days, an answer ends by asking again, and her next words are read for them.
main.respond("new", "Who are you?")  # spoken() needs no key: no Cartesia key here, so no audio
r = main.respond("new2", "Who are you?")
assert r["say"].startswith(main.ABOUT) and r["say"].endswith(main.ASK_AGAIN) and main.session("new2")["asked"]
main.brain.ask_json = lambda system, user: {"name": "kavita", "days": 4}
assert "Kavita" in main.respond("new2", "Kavita, chaar din")["say"] and main.db.mother("new2")
assert not main.respond("new2", "Who are you?")["say"].endswith(main.ASK_AGAIN)      # known: no re-ask

# Mere sawaal: her answered questions, newest first, sourced, a card asked twice shown once; no greetings or intros.
papaya = lambda system, user: {"danger": False, "intent": "card", "card": "papaya"}
general = lambda system, user: ({"in_scope": True, "say": "Haan, teeka samay pe lagwao."}
                                if "in_scope" in system else {"intent": "other"})
main.brain.ask_json = papaya
main.respond("new2", "papita kha sakti hoon?")
main.brain.ask_json = general
main.respond("new2", "Teeka kab lagega?")
main.brain.ask_json = papaya
main.respond("new2", "papita sahi hai na?")                                        # papaya again, later
items = main.history("new2")["items"]
assert [i["kind"] for i in items] == ["card", "general"], items                   # newest first, papaya once
assert items[0]["said"] == "papita sahi hai na?" and items[0]["source"]["url"].startswith("https://")
assert items[0]["day"] == 4 and items[1]["source"] is None
assert main.history("nobody")["items"] == []

# SOS: one alert for the ASHA, not one per frightened tap; her next visit opens with a follow-up, not empty words.
r = main.sos("new2", "button")
assert r["sent"] and main.db.recent_alert("new2")["kind"] == "sos"
assert not main.sos("new2", "108")["sent"]                                          # pressed again: no second alert
assert sum(a["kind"] == "sos" for a in main.db.all_alerts() if a["sid"] == "new2") == 1
assert "madad ka button" in main.opener("new2")["say"]

# Ghar: real data from what Sakhi remembers. Day 4: next ASHA visit day 7, mood check due (from day 3, none yet).
me = main.me("new2")
assert me["name"] == "Kavita" and me["day"] == 4 and me["next_visit"] == 7 and me["mood_due"] is True
assert me["tip"]["say"] and me["tip"]["say_hi"] and me["tip"]["url"].startswith("https://")
assert main.me("nobody") == {}
main.db.add_mood("new2", 5)
assert main.me("new2")["mood_due"] is False and main.me("new2")["moods"] == [5]       # checked today
main.db.add_mother("late", "Meena", 50)
assert main.me("late")["next_visit"] is None                                          # past the six weeks of visits

# Conversation memory: the router and the general answer see the last few exchanges, so "aur kitna?" is understood.
seen = []
def model(system, user):
    seen.append(user)
    if "in_scope" in system:
        return {"in_scope": True, "say": "Thoda thoda, roz ek katori tak."}
    return {"danger": False, "intent": "card", "card": "papaya"} if "papita" in user.split("Now she says:")[-1] \
        else {"danger": False, "intent": "other"}
main.brain.ask_json = model
main.db.add_mother("ctx", "Rani", 12)
main.respond("ctx", "papita kha sakti hoon?")
assert seen[-1] == "papita kha sakti hoon?"                                         # a fresh conversation: her words only
main.respond("ctx", "aur kitna?")
router_saw = seen[-2]
assert "Mother: papita kha sakti hoon?" in router_saw and router_saw.endswith("Now she says: aur kitna?")
assert "Now she says: aur kitna?" in seen[-1]                                         # the general answer sees it too
for i in range(4):
    main.respond("ctx", f"aur {i}?")
assert main.with_context("ctx", "x").count("Mother:") == 3                            # only the last three exchanges
main.brain.ask_json = lambda system, user: ({"in_scope": True, "say": "Roz ek katori pakka papita kaafi hai."}
                                            if "in_scope" in system else {"danger": False, "intent": "card", "card": "papaya"})
main.db.add_mother("fu", "Asha", 9)
assert main.respond("fu", "papita kha sakti hoon?")["kind"] == "card"
assert main.respond("fu", "aur kitna?")["kind"] == "general"                          # same card twice: answer instead
main.respond("dz", "mujhe bahut khoon aa raha hai")                                   # danger is caught in code on her
assert main.respond("dz", "aur kya karun?")["kind"] != "danger"                       # words; an old danger doesn't repeat

exec(open("app/safety.py", encoding="utf-8").read().split('if __name__ == "__main__":')[1].replace("\n    ", "\n"),
     {"check": safety.check})
print("all checks pass")
