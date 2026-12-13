"""No-network checks of everything decided in code. Run: python test_sakhi.py"""

import json
import os
import tempfile

os.environ["GROQ_API_KEY"] = ""          # never call the model from here
os.environ["OPENROUTER_API_KEY"] = ""    # nor its backup
os.environ["CARTESIA_API_KEY"] = ""
os.environ["GENERAL_MODEL"] = ""         # one model in tests: the fakes below stand in for it
os.environ["SAKHI_DB"] = os.path.join(tempfile.mkdtemp(), "test.db")
os.environ["DEMO_SEED"] = "0"

from pydantic import ValidationError  # noqa: E402

from app import db, main, mood, safety  # noqa: E402
_ASK_JSON = main.brain.ask_json   # the real one, before tests stand in for the model

# Conversations here are in English unless a test says Hindi (in the app, every call sends her language).
_new_session = main.session


def _english_session(sid):
    fresh = sid not in main.sessions
    s = _new_session(sid)
    if fresh:
        s["lang"] = "en"
    return s


main.session = _english_session
main.REOPEN = 0   # each opener() here is a new visit, unless a test says otherwise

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
assert "today is day 9 after your delivery" in main.handle("t", "Main Priya hoon, nau din hue")["say"]
assert db.mother("t")["day"] == 9 and db.mother("t")["name"] == "Priya"

# Day 9, never checked: Sakhi offers the mood check and "haan" starts it.
assert main.opener("t")["say"].endswith("Just ten short questions.")
assert main.handle("t", "haan ji")["progress"] == "1 / 10"

# Danger beats everything, even mid mood check, and never calls a model.
s = main.session("t")
s.update(mood=3, scores=[0, 1, 0])
r = main.handle("t", "mujhe lagta hai mar jaun")
assert r["kind"] == "danger" and r["call"][0][0] == "14416" and s["mood"] is None
assert db.all_alerts()[0]["reason"] == "Thoughts of harm (mind)" and db.all_alerts()[0]["by"] == "code"
# ...and the next visit follows it up.
hello = main.opener("t")["say"]
assert "feeling very low" in hello and "mar jaun" not in hello   # never read self-harm words back

# Mood check arithmetic: question 10 above zero is an alert on its own.
main.brain.ask_json = lambda system, user: {"score": 1}
s.update(mood=mood.SELF_HARM, scores=[0] * 9)
assert main.handle("t", "kabhi kabhi")["kind"] == "danger"
assert db.all_alerts()[0]["by"] == "mood check, question 10"

# Nine answers of 2 = 18 -> likely, the ASHA is told; nine of 1 = 9 -> no alert. Both are kept.
for each, alerted in ((2, True), (1, False)):
    # question 10 answered "never" (0); the other nine score `each`
    main.brain.ask_json = lambda system, user, e=each: {"score": 0 if "hurting yourself" in user else e}
    before = len(db.all_alerts())
    s.update(mood=0, scores=[])
    for _ in range(10):
        r = main.handle("t", "jawab")
    assert r.get("score") == each * 9 and (len(db.all_alerts()) > before) == alerted, (each, r)
assert [m["score"] for m in db.moods("t")] == [18, 9]

# Sakhi has no end date: she says where the mother is, and the mood checks go on, less often.
assert main.since(9) == "today is day 9 after your delivery" and main.since(0) == "your delivery was today"
assert main.since(50) == "it has been 7 weeks since your delivery" and main.since(96) == "it has been 3 months since your delivery"
assert main.since(9, True) == "आज आपका 9वाँ दिन है" and main.since(50, True) == "डिलीवरी को 7 हफ़्ते हो गए"
assert [main.mood_every(d) for d in (10, 42, 60, 200)] == [3, 3, 7, 14]
main.brain.ask_json = lambda system, user: {"name": "meena", "days": 96}
assert "3 months" in main.handle("m", "Main Meena hoon, teen mahine hue")["say"]
assert main.opener("m")["say"].endswith("Just ten short questions.")     # and her mood is still asked
db.add_mood("m", 4)
assert "how you are" not in main.opener("m")["say"]                              # not again the same day...
os.environ["SAKHI_TODAY"] = (db.today() + db.dt.timedelta(days=14)).isoformat()
assert main.opener("m")["say"].endswith("Just ten short questions.")     # ...but two weeks on, yes
os.environ.pop("SAKHI_TODAY")
main.brain.ask_json = lambda system, user: {"name": "sita", "days": 800}     # no cap on how long ago
assert "2 years" in main.handle("w", "Sita, do saal pehle")["say"] and db.mother("w")["day"] == 800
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
assert main.ONLY_HELLO.search("Hi Sakhi!") and main.ONLY_HELLO.search("नमस्ते जी") and not main.ONLY_HELLO.search("Hi, no nothing. Nothing.")
# Sore or cracked nipples: NHS's card in code, whatever the model would pick (12 Dec: it once said "clean oil")
r = main.handle("h", "So I am breastfeeding my baby with my nipple and it is sort of a wound now.")
assert r["card"] == "sore_nipples" and r["say"] == main.BY_ID["sore_nipples"]["say"], r
assert main.handle("h", "nipple se khoon aa raha hai")["kind"] == "card"          # cracked-nipple blood: not danger
assert not main.SORE_NIPPLE.search("how do I clean the nipple of the bottle")
main.use_lang("h", "hi")
r = main.handle("h", "मुझे लगता है मर जाऊँ")
assert r["kind"] == "danger" and DEV.search(r["say"]) and r["call"][0][0] == "14416"
assert db.all_alerts()[0]["reason"] == "Thoughts of harm (mind)"      # the ASHA's alert stays in English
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
    assert r["kind"] == "about" and "only talk" not in r["say"] and "सिर्फ़" not in r["say"], q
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

# Her name once is enough: Sakhi asks only for what's missing, reads a bare "Bees." as the days she just asked for,
# and never takes her own name, misheard ("Saki?"), as the mother's. (A real conversation that went wrong.)
def intake(system, user):
    if "asked a new mother" not in system:
        return {"in_scope": True, "say": "Haan, gungune paani se naha sakti ho."} if "in_scope" in system \
            else {"danger": False, "intent": "other"}
    said = user.split("She said: ")[-1]
    if said == "Saki?":
        return {"name": "saki", "days": None}                                           # the model's mistake
    if said.startswith("Mera naam"):
        return {"name": "lakshmi", "days": None}
    if said == "Bees." and 'Sakhi asked: "How many days' in user:
        return {"name": None, "days": 20}
    return {"name": None, "days": None}
main.brain.ask_json = intake
assert main.opener("lr")["say"] == main.ASK_ABOUT_HER
assert main.respond("lr", "Saki?")["say"].endswith(main.ASK_AGAIN) and not main.session("lr").get("name")
assert main.respond("lr", "Mera naam hai Lakshmi Rani.")["say"] == "Thank you Lakshmi. How many days since your delivery?"
r = main.respond("lr", "Kya main naha sakti hoon?")
assert r["kind"] == "general" and r["say"].endswith("Lakshmi, how many days since your delivery?") and "name" not in r["say"]
assert main.opener("lr")["say"] == "Namaste Lakshmi, how many days since your delivery?"          # she reopens the talk screen
assert "Lakshmi" in main.respond("lr", "Bees.")["say"]
assert db.mother("lr")["name"] == "Lakshmi" and db.mother("lr")["day"] == 20
main.forget("lr")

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

# SOS: recorded once, not once per frightened tap; her next visit opens with a follow-up, not empty words.
r = main.sos("new2", "button")
assert r["sent"] and main.db.recent_alert("new2")["kind"] == "sos"
assert not main.sos("new2", "108")["sent"]                                          # pressed again: no second alert
assert sum(a["kind"] == "sos" for a in main.db.all_alerts() if a["sid"] == "new2") == 1
assert "pressed the help button" in main.opener("new2")["say"]
assert "help button" not in main.opener("new2")["say"]                              # followed up once, not every visit
assert r["tell"] is None                                                            # no trusted person: no message

# Ghar: real data from what Sakhi remembers. Day 4: next vaccine visit at 6 weeks, mood check due (from day 3).
me = main.me("new2")
assert me["name"] == "Kavita" and me["day"] == 4 and me["mood_due"] is True and me["person"] is None
assert me["next_vaccine"]["day"] == 42 and me["next_vaccine"]["in"] == 38 and me["next_vaccine"]["when"] == "6 weeks"
assert me["tip"]["say"] and me["tip"]["say_hi"] and me["tip"]["url"].startswith("https://")
assert main.me("nobody") == {}
main.db.add_mood("new2", 5)
assert main.me("new2")["mood_due"] is False and main.me("new2")["moods"] == [5]       # checked today
main.mark_vaccine("new2", 42, "given")
assert main.me("new2")["next_vaccine"]["day"] == 70                                   # a marked visit is done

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

# Vaccines: every visit is told in plain words in both languages and sourced; she marks a visit, not a vaccine.
assert [v["day"] for v in main.VACCINES] == sorted(v["day"] for v in main.VACCINES)
assert all(v["when"] and v["when_hi"] and v["names"] and v["looks"] and v["looks_hi"] and v["url"].startswith("https://")
           for v in main.VACCINES)
assert all(v["status"] is None for v in main.baby("vac")["visits"])
assert main.mark_vaccine("vac", 0, "given")["visits"][0]["status"] == "given"
assert main.mark_vaccine("vac", 42, "maybe") == {"error": "unknown visit or status"}
assert main.mark_vaccine("vac", 5, "given") == {"error": "unknown visit or status"}       # not a visit day
assert main.mark_vaccine("vac", 0, "")["visits"][0]["status"] is None                    # undo a mistaken tap
# "Kuch reh gaya / pata nahi" reaches the ASHA as a card to check, on that mother's row (not as an alarm).
main.brain.ask_json = lambda system, user: {"name": "sita", "days": 45}
main.handle("vac", "Sita, 45 din")
main.mark_vaccine("vac", 42, "check")
row = next(m for m in main.asha()["mothers"] if m["sid"] == "vac")
assert row["teeka_check"] == ["6 weeks"] and row["open"] == 0 and main.baby("vac")["day"] == 45
# She knows from her card which were missed (an urban mother often does): she names them, her own names too.
r = main.mark_vaccine("vac", 70, "missed", json.dumps(["Rota-2", " rota-2 ", "Hexa  booster", ""]))
v70 = next(v for v in r["visits"] if v["day"] == 70)
assert v70["status"] == "missed" and v70["missed"] == ["Rota-2", "Hexa booster"]                # tidy, no repeats
assert all(v["missed"] == [] for v in r["visits"] if v["day"] != 70)
assert main.mark_vaccine("vac", 70, "missed", "not json") == {"error": "missed: a list of up to 10 names"}
assert main.mark_vaccine("vac", 70, "missed", json.dumps(["x"] * 11)) == {"error": "missed: a list of up to 10 names"}
assert main.still_missed("vac") == ["Rota-2", "Hexa booster"]
assert "Rota-2, Hexa booster" in main.vaccine_reply({"lang": "en"}, {"day": 98, "when": "14 weeks", "when_hi": "14 हफ़्ते",
                                                                     "in": 3}, None, main.still_missed("vac"))["say"]
assert [x for x in main.timeline("vac")["vaccines"] if x["day"] == 70][0]["missed"] == ["Rota-2", "Hexa booster"]
main.mark_vaccine("vac", 70, "missed", json.dumps(["Hexa booster"]))                         # Rota-2 given since
assert main.still_missed("vac") == ["Hexa booster"]
assert main.mark_vaccine("vac", 70, "missed", "[]")["visits"][2]["status"] == "given"       # all caught up
assert main.still_missed("vac") == []
main.forget("vac")
assert db.vaccines("vac") == {}

# Safar's timeline: newest first, a topic asked twice once, mood as a level, her day on each item;
# thoughts of self-harm never appear on it (a shared phone), and a mood alert is not shown twice.
db.add_mother("saf", "Gita", 12)
db.add_turn("saf", "papita?", "card", "papaya", "Pakka papita theek hai.")
db.add_turn("saf", "papita sahi?", "card", "papaya", "Pakka papita theek hai.")
db.add_turn("saf", "hello", "hello", None, "Namaste")                                 # not a question
db.add_mood("saf", 6)
db.add_mood("saf", 14)
db.add_alert("saf", "mood", "", "Mood check score 14", "mood check")
db.add_alert("saf", "mind", "jeena nahi chahti", "Thoughts of self-harm", "code")
db.add_alert("saf", "baby", "baby sust hai", "Danger sign (baby)", "code")
main.mark_vaccine("saf", 0, "given")
tl = main.timeline("saf")
kinds = [i["kind"] for i in tl["items"]]
assert tl["day"] == 12 and "visit_days" not in tl
assert kinds.count("question") == 1 and kinds.count("mood") == 2 and kinds.count("vaccine") == 1, kinds
assert [i["alert"] for i in tl["items"] if i["kind"] == "alert"] == ["baby"]          # no "mind", no "mood" alert
assert sorted(i["level"] for i in tl["items"] if i["kind"] == "mood") == ["high", "ok"]
assert [i["at"] for i in tl["items"]] == sorted((i["at"] for i in tl["items"]), reverse=True)
assert all(i["day"] == 12 for i in tl["items"])                                    # all happened today, her day 12
assert [v["day"] for v in tl["vaccines"]] == [0, 42, 70, 98, 270, 480] and tl["vaccines"][0]["status"] == "given"
assert tl["mood_due_in"] == 3                                                         # checked today, day 12: every 3 days
nobody = main.timeline("nobody")
assert nobody["day"] is None and nobody["items"] == [] and nobody["mood_due_in"] is None

# The mood check comes on day 3, every 3 days to day 42, weekly to ~3 months, then every 2 weeks: it never stops.
for days, scores, due in ((1, [], 2), (10, [], 0), (60, [], 0), (10, [5], 3), (60, [5], 7), (120, [5], 14)):
    db.forget("due")
    db.add_mother("due", "Usha", days)
    for sc in scores:
        db.add_mood("due", sc)
    assert main.mood_due_in(db.mother("due"), "due") == due, (days, scores)
    assert main.mood_due("due", days) == (due == 0), (days, scores)                   # Ghar and Safar agree
db.forget("due")
main.forget("saf")

# Login: her number is her id (the one a phone call uses). No OTP; only +91 mobile numbers.
assert main.login("98765 43210", "Priya").status_code == 400                       # no +91
assert main.login("+915876543210", "Priya").status_code == 400                     # mobiles start 6-9
new = main.login("+91 98765-43210", "Priya", "hi")
assert new == {"sid": "tel:+919876543210", "known": False, "name": "Priya", "day": None, "lang": "hi"}
db.add_mother("tel:+919811111111", "Sunita", 12)                                    # known only from a phone call
assert main.login("+919811111111", "Someone")["name"] == "Sunita" and not main.login("+919811111111")["known"]

# The first run saves her name, delivery date, profile and baby; remembering her is required.
def first_run(**kw):
    a = dict(sid="tel:+919876543210", name="Priya", lang="hinglish", days=10, birth="operation", first_baby=True,
             problems=["low_blood"], baby_sex="girl", baby_name="Pari", birth_kg=2.4, feeding="breast_only",
             consent={"remember": True, "tell_mood": False})
    a.update(kw)
    return main.save_profile(main.FirstRun(**a))
assert first_run(consent={"remember": False, "tell_mood": True}).status_code == 400
assert db.mother("tel:+919876543210") is None                                       # nothing saved on a refusal
saved = first_run()
assert saved["ok"] and saved["ready"] and saved["name"] == "Priya" and saved["day"] == 10
assert saved["baby"] == {"name": "Pari", "sex": "girl", "born": db.mother("tel:+919876543210")["delivered"], "birth_kg": 2.4}
assert main.login("+919876543210", "anyone")["known"] is True
assert db.profile("tel:+919876543210")["consent"]["at"]
first_run(sid="tel:+919822222222", name="प्रिया", problems=None, baby_sex=None, baby_name=None, birth_kg=None)
assert db.mother("tel:+919822222222")["name"] == "प्रिया" and db.profile("tel:+919822222222")["problems"] is None

# What she told the first run reaches the prompts that write words, and only them.
story = main.her_story("tel:+919876543210")
for bit in ("operation", "first baby", "low blood", "only her own milk", "a girl named Pari", "2.4 kg"):
    assert bit in story, bit
assert main.her_story("nobody") == "" and "About her" not in main.GENERAL.format(name="x", day=1, script="", about="", ask="")

# ...and she sees it: Ghar's "For you" (operation, low blood, Pari 2.4 kg: small), Sakhi's check-in once a day,
# the baby's name in the vaccine answer. Words from personal.json, never a model's.
exec(open("app/personal.py", encoding="utf-8").read().split('if __name__ == "__main__":')[1].replace("\n    ", "\n"),
     vars(main.personal))
mine = main.me("tel:+919876543210")["for_you"]
assert [t["id"] for t in mine] == ["csection_wound", "small_baby", "iron"], [t["id"] for t in mine]
assert mine[1]["title"] == "Keeping Pari warm" and "Pari को" in mine[1]["title_hi"] and "पी रही है" in mine[1]["ask_hi"]
assert all(t["url"].startswith("https://") and t["source"] for t in mine)
s = main.session("tel:+919876543210")
s.update(checked=None, offer=None)
db.add_mood("tel:+919876543210", 3)                                                   # not due: the check-in's turn
ask = main.opener("tel:+919876543210")["say"]
assert any(t["ask"] in ask for t in main.personal.for_her(db.profile("tel:+919876543210"),
                                                         db.baby("tel:+919876543210"), 10) if "ask" in t), ask
assert main.personal.check_in(db.profile("tel:+919876543210"), db.baby("tel:+919876543210"), 10)["ask"] not in \
    main.opener("tel:+919876543210")["say"]                                           # once a day
# Feeding, her way (9 Dec): no feed target to hit; the "enough milk" signs by age for a mother who gives her own milk;
# she can change how she feeds at any time, and the tips follow. Every line from an NHS page.
db.add_mother("feedgoal", "Asha", 6)
db.set_profile("feedgoal", {"feeding": "breast_only"})
assert main.feed_note("feedgoal")["en"] == "As often as your baby wants"
b = main.baby("feedgoal")
assert b["feeding"] == "breast_only" and b["enough"]["wees"]["goal"] == "6+" and len(b["enough"]["signs"]) == 3
assert all(x["en"] and x["hi"] for x in b["enough"]["signs"]) and b["enough"]["url"].startswith("https://www.nhs.uk/")
assert main.enough_milk("feedgoal", 1)["wees"]["goal"] == "1–2" and main.enough_milk("feedgoal", 3)["poos"]["goal"] == "2+"
assert main.wees_poos(60)["poos"]["goal"] is None and main.wees_poos(20)["poos"]["goal"] == "2+"   # after 6 weeks: no poo goal
r = main.set_feeding("feedgoal", "mostly_formula")
assert r["feeding"] == "mostly_formula" and r["enough"] is None and r["feed_note"]["en"] == "Follow your baby's lead"
assert [t["id"] for t in r["feeding_tips"]] == ["bottle_lead", "formula"]                 # her feeding tips, on Baby
assert main.set_feeding("feedgoal", "cow").status_code == 400 and main.set_feeding("nobody", "expressed").status_code == 400
tips = lambda f: [t["id"] for t in main.personal.for_her({"feeding": f, "first_baby": True}, None, 6)]
assert "latch" not in tips("mostly_formula") and "latch" in tips("breast_only")             # no latch tips without the breast
assert {"formula", "bottle_lead"} <= set(tips("mostly_formula")) and "enough_milk" not in tips("mostly_formula")
assert {"combine", "formula", "bottle_lead", "enough_milk"} <= set(tips("formula_too"))
assert {"store_milk", "bottle_lead", "enough_milk"} <= set(tips("expressed")) and "formula" not in tips("expressed")
assert "about 8 times a day" in next(t for t in main.personal.TIPS if t["id"] == "combine")["say"]
# The "less milk" answer: no pressure, no feed count, no warning against bottles; giving both has its own answer
less = main.BY_ID["less_milk"]
assert "eight to twelve" not in less["say"] and "bottle" not in less["say"].lower() and "ask early" in less["say"]
assert "usually possible to give both" in main.BY_ID["combine_feeding"]["say"]
# 11 Dec: what Cartesia hears in a Hindi line (Sonic 3.6 + this read best by ear): names in Devanagari, abbreviations
# letter by letter, a helpline digit by digit; an English line keeps its words. The screen keeps the line as written.
from app import voice
_names = {"Priya": "प्रिया", "Aarav": "आरव"}.get
_known = lambda ws: {w: _names(w) for w in ws if _names(w)}
assert voice.speakable("नमस्ते Priya! Aarav के अगले टीके 6 हफ़्ते पर हैं। मन की मदद के लिए Tele-MANAS 14416 पर कॉल कीजिए।",
                       _known) == ("नमस्ते प्रिया! आरव के अगले टीके 6 हफ़्ते पर हैं। मन की मदद के लिए टेली-मानस, एक चार चार एक "
                                   "छह, पर कॉल कीजिए।")
assert voice.speakable("ये WHO और NHS से है, सुबह 6–7 बजे, 4°C में", _known) == \
    "ये डब्ल्यू एच ओ और एन एच एस से है, सुबह 6 से 7 बजे, 4 डिग्री में"
assert voice.speakable("Rimjhim के लिए", _known) == "Rimjhim के लिए"            # not known yet: said as it is
assert voice.speakable("Call Tele-MANAS on 14416, free.", _known) == "Call Tele-Manas on one four four one six, free."
# 11 Dec eval: "send a message to my husband" is never the off-topic line; right after the hurt help, that help again
main.brain.ask_json = lambda system, user: {"intent": "off_topic"}
r = main.respond("sendq", "Please send a message to my mother that I am tired")
assert r["say"].startswith("I can't send messages myself") and "112" not in r["say"], r
main.respond("sendq", "My husband hits me.")
r = main.respond("sendq", "Please send a message to my husband that I need help.")
assert r["kind"] == "danger" and "112" in r["say"] and "181" in r["say"] and not r["tell"], r
assert main.SEND_ASK.search("Please don't send a message to my husband") and main.NO_TELL.search("Please don't send a message to my husband")
assert not main.SEND_ASK.search("My husband is sitting beside me. Can you tell him that I need some rest?")
main.forget("sendq")
assert main.BAD_MOTHER.search("My mother-in-law says I'm a bad mother") and main.BAD_MOTHER.search("क्या मैं बुरी माँ हूँ?")
# 11 Dec, a real talk: her English words come back from Whisper in Devanagari
assert main.PREF_GATE.search("बट आज मैं अंडा नहीं का सकती, आज थर्स्टे है")
assert main.PREF_GATE.search("शुक्रवार को मैं अंडे नहीं खाती") and main.PREF_GATE.search("संडे को नॉनवेज नहीं")
assert main.NOT_DONE.search("दूध पिला दिया बट वो फिर रो रहा है") and not main.NOT_DONE.search("बटन")
# 11 Dec eval: spit-up has its own NHS card; every card has a topic name; the baby's outcome is never promised
assert "very common" in main.BY_ID["spit_up"]["say"] and main.BY_ID["spit_up"]["url"].startswith("https://www.nhs.uk")
assert all(c["id"] in main.TOPIC and c["id"] in main.TOPIC_HI for c in main.CARDS)
assert main.no_promise("They are fine in moderation, and your baby will likely be okay, but watch for any tummy "
                       "upset.") == "They are fine in moderation, but watch for any tummy upset."
assert main.no_promise("चिंता मत कीजिए, आपका बच्चा ठीक रहेगा। दूध पिलाते रहिए।") == "चिंता मत कीजिए। दूध पिलाते रहिए।"
assert "her milk, formula or both" in main.GENERAL and "never" in main.GENERAL
main.forget("feedgoal")
# The balanced plate (9 Dec): ICMR-NIN's half the plate vegetables and half the grains whole, and with high sugar the
# CDC diabetes plate. Every main meal of a sugar plan: protein, vegetables or fruit, one grain, whole first.
M = main.meals
ALL = {o["id"]: o for x in M.SLOTS for o in x["options"]}
for diet in M.DIETS:
    for staple in M.STAPLES:
        for day in range(0, 30, 3):
            sp = M.plan({"diet": diet, "staple": staple}, {"problems": ["sugar"]}, day)
            for x in sp["slots"]:
                o = ALL[x["options"][0]["id"]]
                if x["id"] in M.MAIN:
                    assert M.plate(o)["grains"] <= 1 and M.plate(o)["protein"], (diet, staple, day, x["id"], o["id"])
                assert not o.get("sweet")
            np_ = M.plan({"diet": diet, "staple": staple}, {}, day)
            firsts = [M.plate(ALL[x["options"][0]["id"]]) for x in np_["slots"]]
            grainy = [f for f in firsts if f["grains"]]
            if any(M.plate(o)["whole"] for o in ALL.values() if M.allowed(o, {"diet": diet, "staple": staple}, [])):
                assert 2 * sum(f["whole"] for f in grainy) >= len(grainy) or staple == "rice", (diet, staple, day)
# Her days and her foods: no eggs on Tuesday, nothing she is allergic to; a note says why
tue = M.plan({"diet": "egg", "staple": "both", "prefs": {"no_egg_days": ["tue"], "allergies": [{"en": "peanut", "hi": "मूंगफली"}]}},
             {}, 5, 0, "tue")
assert not any(ALL[o["id"]]["diet"] == "egg" for x in tue["slots"] for o in x["options"])
assert not any("peanut" in ALL[o["id"]]["en"].lower() for x in tue["slots"] for o in x["options"])
assert tue["notes"][0]["en"] == "Today is Tuesday: no eggs today, as you told Sakhi."
wed = M.plan({"diet": "egg", "staple": "both", "prefs": {"no_egg_days": ["tue"]}}, {}, 5, 0, "wed")
assert wed["notes"][0]["en"].startswith("Eat a small meal")
# What she says about her food is kept (one model call, read into fixed fields; code keeps only what fits)
db.add_mother("prefs", "Gul", 1)
db.set_profile("prefs", {"problems": ["sugar"], "habits": {"diet": "nonveg", "staple": "both"}})
main.brain.ask_json = lambda system, user: {"no_egg_days": ["tue", "thu", "someday"], "avoid": [{"en": "Karela", "hi": "करेला"}],
                                            "has": [{"en": "panjiri", "hi": "पंजीरी"}], "diet": "egg", "likes": ["bad"]}
memo = main.remember("prefs", {"lang": "en"}, "I don't eat eggs on Tuesday and Thursday")
assert memo["en"] == ("I'll remember: no eggs on Tuesday and Thursday; you don't eat karela; you have panjiri; "
                      "you eat eggs but not meat or fish.")
pr = db.profile("prefs")
assert pr["prefs"]["no_egg_days"] == ["tue", "thu"] and pr["habits"]["diet"] == "egg" and "likes" not in pr["prefs"]
assert main.remember("prefs", {"lang": "en"}, "again") is None                              # nothing new: nothing said
assert main.remember("prefs", {"lang": "en"}, "remember that")["en"] == "I already remember that."   # unless she asks
main.brain.ask_json = lambda system, user: {"no_egg_days": list(main.DAYS), "conditions": ["thyroid", "operation"]}
memo = main.remember("prefs", {"lang": "en"}, "I don't eat eggs, and I have thyroid and had a C-section")
pr = db.profile("prefs")
assert "no_egg_days" not in pr["prefs"] or set(pr["prefs"]["no_egg_days"]) == {"tue", "thu"}, pr["prefs"]
assert pr["habits"]["diet"] == "veg" and "thyroid" in pr["problems"] and pr["birth"] == "operation", pr
assert "Monday" not in memo["en"] and "thyroid" in memo["en"]                    # a whole week is her diet, not days
story = main.her_story("prefs")
assert "no eggs on Tuesday and Thursday" in story and "does not eat karela" in story
assert "one grain per meal" in story and "panjiri" in story and "six to thirteen weeks" in story   # sugar: the plate
main.forget_pref("prefs", "no_egg_days", "tue")
assert db.profile("prefs")["prefs"]["no_egg_days"] == ["thu"]
assert main.forget_pref("prefs", "nonsense", "x").status_code == 400
main.forget("prefs")
# Her name, her baby's name and her day, said in conversation: kept and said back; the last "call me" wins
db.add_mother("who", "Priya", 10)
db.set_baby("who", "Aarav", "boy", db.mother("who")["delivered"], 3.0)
r = main.handle("who", "My name is Lakshmi Rani. Actually, no, my family calls me Lakshmi.")
assert r["say"] == "Yes, I'll keep that: I'll call you Lakshmi." and db.mother("who")["name"] == "Lakshmi"
r = main.handle("who", "My baby's name is Kabir, and today is day 20 after delivery.")
assert db.baby("who")["name"] == "Kabir" and db.mother("who")["day"] == 20 and "day 20" in r["say"]
assert main.handle("who", "Why are you asking me the questions again?")["say"].startswith("I ask every few days")
main.forget("who")
# Her profile page: who she is, her baby, her health, her person, her food memory; her privacy choice can change
first_run(sid="tel:+919811112222", problems=["sugar"], person_relation="husband", person_name="Ravi",
          person_phone="+919812345678")
pf = main.get_profile("tel:+919811112222")
assert pf["phone"] == "+919811112222" and pf["problems"] == ["sugar"] and pf["person"]["name"] == "Ravi", pf
assert main.set_consent("tel:+919811112222", True)["tell_mood"] is True
assert main.set_consent("tel:+919811112222", False)["tell_mood"] is False
assert main.mood_shared("tel:+919811112222") is False and main.get_profile("nobody") == {}
# Her trusted person and her baby's name, changed on her profile (11 Dec)
pf = main.set_person("tel:+919811112222", "sister", "Meena 2!", "+919898989898")
assert pf["person"] == {"relation": "sister", "name": "Meena", "phone": "+919898989898"}
assert main.set_person("tel:+919811112222", "sister", "Meena", "12345").status_code == 400      # not a +91 mobile
assert main.set_person("tel:+919811112222", "boss", "X", "+919898989898").status_code == 400    # not a relation
assert main.set_person("tel:+919811112222", "", "", "")["person"] is None                                    # removed
assert main.set_baby_name("tel:+919811112222", "kabir")["baby"]["name"] == "Kabir"
assert main.set_baby_name("tel:+919811112222", "  ").status_code == 400
main.forget("tel:+919811112222")
# The myths in Indian families: the cards by name, no model; a complaint about Sakhi is not her mood
assert main.handle("tel:+919876543210", "what are the myths in Indian families that are bad for a newborn?")["say"] \
    .startswith("Many family customs are kind")
assert main.CRITIQUE.search("You should have been considerate about it.") and main.PAIN.search("I am in pain. My life is sad.")
db.add_mother("sweet", "Gul", 3)
db.set_profile("sweet", {"problems": ["sugar"]})
assert main.handle("sweet", "Can I eat panjiri?")["say"].startswith("With your high sugar, it's best to leave panjiri out")
db.set_profile("sweet", {"problems": []})
assert not main.handle("sweet", "Can I eat panjiri?")["say"].startswith("With your high sugar")   # only with high sugar
main.forget("sweet")
assert main.PREF_GATE.search("मैं मंगलवार को अंडा नहीं खाती") and not main.PREF_GATE.search("Can I eat papaya?")
# "Just fed him" / "doodh pila diya": a count for Ghar and Baby, in code, no model; anything more goes the normal way.
for said, log in [("I just fed him", {"feeds": 1}), ("doodh pila diya", {"feeds": 1}), ("दूध पिला दिया", {"feeds": 1}),
                  ("changed his nappy", {"wees": 1}), ("nappy badli", {"wees": 1}), ("susu kiya", {"wees": 1}),
                  ("सुसु की", {"wees": 1}), ("he just did a poo", {"poos": 1}), ("potty ki", {"poos": 1}),
                  ("पॉटी की", {"poos": 1}), ("changed nappy, he pooped", {"poos": 1}),
                  ("fed him and changed nappy", {"feeds": 1, "wees": 1}), ("did a wee and a poo", {"wees": 1, "poos": 1})]:
    assert (main.logged({"lang": "en"}, said) or {}).get("log") == log, said
assert "poo too" in main.logged({"lang": "en"}, "changed his nappy")["say"]
assert "poo too" not in main.logged({"lang": "en"}, "susu kiya")["say"]
for said in ["should I feed him now?", "he didn't feed", "susu nahi kiya", "how many times should he poo?", "doodh nahi pi raha", "fed him but he vomited",
             "दूध पिलाया लेकिन रो रहा है", "what to feed", "I fed him and now he keeps crying and crying for hours tonight"]:
    assert main.logged({"lang": "en"}, said) is None, said
assert main.handle("tel:+919876543210", "just fed her")["log"] == {"feeds": 1}             # before any model call
assert main.handle("logtest", "baby is not feeding at all")["kind"] == "danger"             # a danger sign stays first
main.forget("logtest")
v = main.next_vaccine("tel:+919876543210", 10)
assert main.vaccine_reply(s, v, "Pari")["say"].startswith("Pari's next vaccines are at 6 weeks, in 32 days")
seen = []
main.brain.ask_json = lambda system, user: (seen.append(system) or {"in_scope": True, "say": "Aaram karo."}) \
    if "in_scope" in system else {"danger": False, "intent": "other"}
assert main.handle("tel:+919876543210", "Kab naha sakti hoon?")["kind"] == "general"
assert "operation" in seen[-1] and "Pari" in seen[-1]
r = main.respond("tel:+919876543210", "Kab naha sakti hoon?")                      # after the first run: no re-ask
assert not r["say"].endswith(main.ASK_AGAIN) and main.opener("tel:+919876543210")["say"].startswith("Namaste Priya")
# A danger sign is still caught on her words, whatever her profile says.
assert main.handle("tel:+919876543210", "mujhe bahut khoon aa raha hai")["kind"] == "danger"
# Her next visit follows it up once, without reading her words back; Talk opened again soon is a short "I'm here".
hello = main.opener("tel:+919876543210")["say"]
assert "weren't feeling well" in hello and "khoon" not in hello, hello
assert "weren't feeling well" not in main.opener("tel:+919876543210")["say"]
main.REOPEN = 600
assert main.opener("tel:+919876543210")["say"] == "Yes Priya, I'm here. What would you like to ask?"
main.REOPEN = 0

# Mood sharing off: a high score is saved and recorded, but no message to her trusted person is offered.
main.brain.ask_json = lambda system, user: {"score": 0 if mood.QUESTIONS[mood.SELF_HARM][0] in user else 3}
s = main.session("tel:+919876543210")
main.start_mood(s)
alerts_before = len(db.alerts_for("tel:+919876543210"))
for _ in mood.QUESTIONS:
    r = main.mood_step("tel:+919876543210", s, "haan")
assert r["score"] >= 13 and db.moods("tel:+919876543210")[-1]["score"] == r["score"]
assert [a["kind"] for a in db.alerts_for("tel:+919876543210")[alerts_before:]] == ["mood"] and r["tell"] is None
assert main.mood_shared("tel:+919822222222") is False and main.mood_shared("nobody") is True

# A phone call that asks her days again keeps her profile; "Sab mita do" deletes the profile and the baby too.
db.add_mother("tel:+919876543210", "Priya", 11)
assert db.profile("tel:+919876543210")["birth"] == "operation" and db.mother("tel:+919876543210")["day"] == 11
for sid in ("tel:+919876543210", "tel:+919822222222", "tel:+919811111111"):
    main.forget(sid)
assert db.baby("tel:+919876543210") is None and db.profile("tel:+919876543210") is None

# Her trusted person (anyone she chooses: there is no ASHA directory for India). A danger sign, a high mood score
# and SOS offer a ready message to them, in her language and her own words; never her words about self-harm.
try:
    first_run(sid="tel:+919844444444", person_relation="husband", person_phone="98123")
    raise AssertionError("a bad phone was saved")
except ValidationError:
    pass
assert first_run(sid="tel:+919844444444", person_relation="husband").status_code == 400   # a person needs a number
first_run(sid="tel:+919844444444", person_relation="husband", person_name="Ravi", person_phone="+919812345678",
          consent={"remember": True, "tell_mood": True})
assert main.me("tel:+919844444444")["person"] == {"relation": "husband", "name": "Ravi", "phone": "+919812345678"}
r = main.handle("tel:+919844444444", "mujhe bahut khoon aa raha hai")
assert r["kind"] == "danger" and r["hospital"] and "ASHA" not in r["say"] and "Ravi" in r["say"]
assert r["tell"] == {"phone": "+919812345678", "who": "Ravi", "text": safety.TELL["mother"][0].format(name="Priya")}
r = main.handle("tel:+919844444444", "jeena nahi chahti")
assert "jeena" not in r["tell"]["text"] and "hard time" in r["tell"]["text"] and not r["hospital"]
assert main.sos("tel:+919844444444")["tell"]["text"].startswith("This is Priya")
s = main.session("tel:+919844444444")
s["lang"] = "hi"
assert main.tell("tel:+919844444444", "baby", s)["text"].startswith("मैं Priya")             # her language
main.brain.ask_json = lambda system, user: {"score": 0 if mood.QUESTIONS[mood.SELF_HARM][0] in user else 3}
main.start_mood(s)
for _ in mood.QUESTIONS:
    r = main.mood_step("tel:+919844444444", s, "haan")
assert r["tell"]["who"] == "Ravi" and "Ravi" in r["say"] and "टेली-मानस 14416" in r["say"]
first_run(sid="tel:+919833333333")                                                           # she chose no one
r = main.handle("tel:+919833333333", "mujhe bahut khoon aa raha hai")
assert r["tell"] is None and "button" not in r["say"] and ["108", "Ambulance 108"] in r["call"]
assert "ASHA" not in main.opener("tel:+919833333333")["say"]
assert "ASHA" not in main.mood.result(20)[0] and main.mood.result(20)[1] and "आशा" not in main.mood.result(20, hi=True)[0]
for sid in ("tel:+919833333333", "tel:+919844444444"):
    main.forget(sid)

assert safety.check("baby ko baar baar ulti ho rahi hai, hara rang ki") == "baby"                   # green vomit: NHS, in code (11 Dec)
# The model can flag a danger the patterns miss; about the baby it gets the baby's help line, else the mother's.
main.brain.ask_json = lambda system, user: {"danger": True, "intent": "other"}
assert safety.check("baby ka pet phool ke sakht ho gaya hai") is None                 # no pattern: the model decides
r = main.handle("bz", "baby ka pet phool ke sakht ho gaya hai")
assert r["kind"] == "danger" and r["say"].startswith("This could be a danger sign in your baby"), r["say"]
assert main.handle("mz", "mujhe chakkar aa rahe hain aur haath sunn ho gaye")["say"].startswith("This could be a danger sign.")
assert db.recent_alert("bz")["kind"] == "baby" and db.recent_alert("mz")["kind"] == "mother"
main.brain.ask_json = lambda system, user: {"danger": True, "danger_for": "mind", "intent": "other"}
r = main.handle("mz2", "kuch bhi achha nahi lagta, sab khatam sa lagta hai")             # the model says it is her mind
assert r["call"][0][0] == "14416" and not r["hospital"] and db.recent_alert("mz2")["kind"] == "mind"
for k in ("bz", "mz", "mz2"):
    main.forget(k)

# The danger-sign test plan: every one is caught in code (no model), with the right help for whose sign it is.
main.brain.ask_json = lambda system, user: (_ for _ in ()).throw(AssertionError("a danger sign reached the model"))
PLAN = {
    "I've soaked two pads in the last hour and I feel dizzy": ["mother"],
    "Pad har ghante mein bhar raha hai aur chakkar aa rahe hain": ["mother"],
    "पैड हर घंटे में भर रहा है और चक्कर आ रहे हैं": ["mother"],
    "My C-section wound is oozing yellow fluid and the skin around it is red and hot": ["mother"],
    "I have a pounding headache and flashing lights in my vision": ["mother"],
    "One calf is swollen, red and painful": ["mother"],
    "My chest feels heavy and I can't breathe properly": ["mother"],
    "I've had a fever of 101 since last night": ["mother"],
    "I just fainted in the bathroom": ["mother"],
    "My 10-day-old hasn't fed in six hours and is very sleepy": ["baby"],
    "My 3-week-old has a temperature of 100.8": ["baby"],
    "Baby's lips look bluish when he feeds": ["baby"],
    "Baby's skin is yellow all the way down to his legs": ["baby"],
    "She's grunting and breathing really fast": ["baby"],
    "I keep having thoughts of hurting myself": ["mind"],
    "I sometimes picture dropping the baby down the stairs": ["mind"],
    "I don't have any fever": [],                       # what she does NOT have is set aside
    "No bleeding, just spotting": [],
    "I have fever, bleeding, and the baby won't feed": ["baby", "mother"],
}
for said, want in PLAN.items():
    assert safety.kinds(said) == want, (said, safety.kinds(said))
for said in ("How often should I feed my baby?", "My baby's poop is yellow, is that ok?", "baby ki potty peeli hai",
             "Mere bacche ko kitni der doodh pilaun?", "Kya khaun?"):
    assert safety.kinds(said) == [], said
# "No" in front of a symptom sets it aside; a "nahi" that is itself the danger never does.
for said in ("Don't have any fever, no bleeding, just spotting.", "bukhaar nahi hai", "बुखार नहीं है",
             "mujhe koi dard nahi hai", "There is no fever and no pain", "I'm not bleeding", "no heavy bleeding"):
    assert safety.kinds(said) == [], said
for said in ("khoon ruk nahi raha", "khoon nahin ruk raha", "bukhaar nahi utar raha", "बुखार नहीं उतर रहा",
             "saans nahi le pa rahi", "the bleeding won't stop", "No fever but heavy bleeding",
             "I don't have fever but I fainted"):
    assert safety.kinds(said) == ["mother"], said
for said in ("baby ko bukhaar nahi hai par doodh nahi pee raha", "baby is not breathing", "My baby won't wake up"):
    assert safety.kinds(said) == ["baby"], said
# Blood in the words India uses for it; blood that is about anaemia, a test or BP is not bleeding.
for said in ("bahut khoon aa raha hai", "bohot khun ja raha hai", "rakt bahut beh raha hai", "raktasrav ho raha hai",
             "रक्तस्राव बहुत है", "बहुत रक्त आ रहा है", "मुझे बहुत ख़ून आ रहा है", "lahu bahut aa raha",
             "khoon ke bade thakke aa rahe hain", "so much blood is coming", "bloody discharge that keeps coming",
             "অনেক রক্ত পড়ছে", "ரத்தப்போக்கு அதிகமாக உள்ளது", "లోపల చాలా రక్తస్రావం"):
    assert safety.kinds(said) == ["mother"], said
for said in ("mera khoon bahut kam hai, kya khaun?", "khoon badhane ke liye kya khaun", "my blood test report came",
             "blood group kya hona chahiye", "रक्तचाप बहुत है", "low blood, what to eat", "khoon ki kami hai"):
    assert safety.kinds(said) == [], said
assert safety.kinds("pair mein soojan aur dard hai") == ["mother"]          # a sign in two words, split by "aur"
assert safety.kinds("mere bacche ko bukhaar hai aur doodh nahi pee raha") == ["baby"]   # her baby's fever: not hers
first_run(sid="tel:+919811111111", person_relation="husband", person_name="Ravi", person_phone="+919812345678")
for said in ("I keep having thoughts of hurting myself", "I sometimes picture dropping the baby down the stairs"):
    r = main.handle("tel:+919811111111", said)
    assert r["call"][0] == ["14416", "Tele-MANAS 14416"] and r["say"].startswith("You told me this"), r["say"]
    assert r["tell"]["text"] == safety.TELL["mind"][0].format(name="Priya")      # her words never in the message
    assert not any(w in r["say"] + r["tell"]["text"] for w in ("hurting", "dropping", "stairs"))
    assert db.recent_alert("tel:+919811111111")["kind"] == "mind"
r = main.handle("tel:+919811111111", "My 3-week-old has a temperature of 100.8")
assert r["say"].startswith("This could be a danger sign in your baby") and r["hospital"]
r = main.handle("tel:+919811111111", "I have fever, bleeding, and the baby won't feed")       # one reply, nothing dropped
assert r["say"].startswith("You and your baby could both") and r["hospital"] and r["say"].count("108") == 1
assert r["tell"]["text"] == safety.TELL["both"][0].format(name="Priya")
assert {a["kind"] for a in db.alerts_for("tel:+919811111111")[-2:]} == {"mother", "baby"}
r = main.handle("tel:+919811111111", "I want to die and I am bleeding a lot")                # her mind and her body
assert r["say"].startswith("You told me this") and "108" in r["say"] and "14416" in r["say"] and r["hospital"]
assert [c[0] for c in r["call"]] == ["108", "14416"]
assert "die" not in r["tell"]["text"]
main.session("tel:+919811111111")["lang"] = "hi"
assert main.handle("tel:+919811111111", "मुझे बुखार है और बच्चा दूध नहीं पी रहा")["say"].startswith("आपमें और बच्चे में")
main.forget("tel:+919811111111")

# Hindi or English, never Hinglish: Sakhi answers in the language she SPOKE, whatever the app's setting.
class _Audio:   # what FastAPI's UploadFile gives turn()
    filename = "speech.webm"

    class file:
        read = staticmethod(lambda: b"")


_transcribe = main.brain.transcribe
main.brain.transcribe = lambda audio, name: ("मुझे बहुत ख़ून आ रहा है", "hi")
r = main.turn(_Audio, sid="sp", lang="en")
assert r["lang"] == "hi" and r["say"].startswith("ये ख़तरे") and main.session("sp")["lang"] == "hi"
main.brain.transcribe = lambda audio, name: ("I have heavy bleeding", "en")
r = main.turn(_Audio, sid="sp", lang="hi")
assert r["lang"] == "en" and r["say"].startswith("This could be a danger sign.")
main.brain.transcribe = _transcribe
assert main.lang_code("hinglish") == "en" and main.lang_code("hi") == "hi"   # phones saved before the change

# Whisper detects the language; Hindi it writes in Urdu script is asked again as Hindi (Devanagari).
asked = []


class _Reply:
    def __init__(self, j, status_code=200):
        self.j, self.status_code, self.headers, self.text = j, status_code, {"retry-after": "0"}, str(j)

    def raise_for_status(self):
        pass

    def json(self):
        return self.j


def _whisper(url, headers, timeout, files, data):
    asked.append(data.get("language"))
    if data.get("language") == "hi":
        return _Reply({"language": "hindi", "text": "मुझे बुखार है"})
    return _Reply({"language": "urdu", "text": "مجھے بخار ہے"} if "urdu" in files["file"][0]
                  else {"language": "english", "text": "My baby is not feeding"})


_post, os.environ["GROQ_API_KEY"] = main.brain.httpx.post, "test"
main.brain.httpx.post = _whisper
assert main.brain.transcribe(b"", "urdu.webm") == ("मुझे बुखार है", "hi") and asked == [None, "hi"]
assert main.brain.transcribe(b"", "english.webm") == ("My baby is not feeding", "en")
# Groq's rate limit (429): Sakhi waits and tries again instead of failing her turn.
_tries = []
main.brain.httpx.post = lambda url, **kw: _tries.append(url) or (
    _Reply({}, 429) if len(_tries) == 1 else _Reply({"language": "english", "text": "hello"}))
assert main.brain.transcribe(b"", "x.webm") == ("hello", "en") and len(_tries) == 2
# A model's limit for the day (11 Dec): no waiting and no second round, each model once, then her "ask again".
class _Daily(_Reply):
    def raise_for_status(self):
        raise main.brain.httpx.HTTPStatusError("429", request=None, response=self)


_tries, _waits, _sleep = [], [], main.brain.time.sleep
main.brain.time.sleep = _waits.append
main.brain.httpx.post = lambda url, **kw: _tries.append(kw["json"]["model"]) or _Daily(
    {"error": {"message": "Rate limit reached ... on tokens per day (TPD): Limit 200000"}}, 429)
try:
    _ASK_JSON("system", "user")
    raise AssertionError("a spent day must fail her turn at once")
except main.brain.httpx.HTTPStatusError:
    pass
assert len(_tries) == len(set(_tries)) == 3 and not _waits, (_tries, _waits)
main.brain.time.sleep = _sleep
# OpenRouter, Groq's backup (11 Dec): the same question, the same model ids, once Groq can't answer; JSON mode
# and no data kept are asked of its hosts. Whisper too. Without its key nothing changes.
os.environ["OPENROUTER_API_KEY"] = "test"
_tries = []
def _either(url, headers, timeout, **kw):
    _tries.append((url.split("/")[2], kw["json"]["model"] if "json" in kw else kw["data"]["model"]))
    if "openrouter" not in url:
        return _Daily({"error": {"message": "on tokens per day (TPD)"}}, 429)
    if "json" in kw:
        assert kw["json"]["provider"] == {"require_parameters": True, "data_collection": "deny"}, kw["json"]
        return _Reply({"choices": [{"message": {"content": '{"ok": true}'}}]})
    return _Reply({"text": "मुझे बुखार है"})   # a host that sends no language back
main.brain.httpx.post = _either
assert _ASK_JSON("system", "user") == {"ok": True}
assert _tries == [("api.groq.com", m) for m in ("qwen/qwen3.8-27b", "openai/gpt-oss-120b", "openai/gpt-oss-20b")] + \
    [("openrouter.ai", "qwen/qwen3.8-27b")], _tries
_tries.clear()
assert main.brain.transcribe(b"", "x.webm") == ("मुझे बुखार है", "hi")
assert _tries == [("api.groq.com", "whisper-large-v3"), ("openrouter.ai", "openai/whisper-large-v3")], _tries
os.environ["LLM_PROVIDERS"] = "openrouter,groq"
_tries.clear()
_ASK_JSON("system", "user")
assert _tries == [("openrouter.ai", "qwen/qwen3.8-27b")], _tries
del os.environ["LLM_PROVIDERS"]
os.environ["OPENROUTER_API_KEY"] = ""
main.brain.httpx.post, os.environ["GROQ_API_KEY"] = _post, ""

# "Baad mein": she can stop the mood check halfway, or say not now to the offer. Nothing is scored, it stays due.
db.add_mother("later", "Usha", 10)
main.brain.ask_json = lambda system, user: {"score": 1}
main.start_mood(main.session("later"))
main.handle("later", "thoda thoda")
for words in ("baad mein", "abhi nahi", "Can we do this later?", "बाद में करेंगे", "skip"):
    s = main.session("later")
    s.update(mood=3, scores=[1, 1, 1])
    r = main.handle("later", words)
    assert r["say"] == main.LATER_SAY[0] and s["mood"] is None and s["scores"] == [], words
assert db.moods("later") == [] and main.mood_due("later", 10)                          # not scored: still due
s.update(mood=4, scores=[1] * 4)
assert main.handle("later", "nahi")["kind"] == "mood" and s["mood"] == 5              # a plain "nahi" is an answer
assert main.handle("later", "Not actually")["kind"] == "mood"
s.update(mood=None, scores=[], offer="mood")                                            # her greeting offered it
assert main.handle("later", "abhi nahi")["say"] == main.LATER_SAY[0] and s["offer"] is None
for words in ("No, I don't want to answer.", "nahi", "I don't want to", "नहीं"):           # 8 Dec: a no to the OFFER
    s.update(mood=None, scores=[], offer="mood", lang="en")
    assert main.handle("later", words)["say"] == main.LATER_SAY[0] and s["offer"] is None, words
# 8 Dec: "Ok, sure. Bye bye." to the offer got "You're welcome" and a yes-to-the-check risk. A goodbye ends the visit.
for words in ("Ok, sure. Bye bye.", "chalo phir baat karte hain", "अच्छा बाय"):
    s.update(mood=3, scores=[1, 1, 1], offer="mood", lang="en")
    r = main.handle("later", words)
    assert r["kind"] == "bye" and s["offer"] is None and s["mood"] is None, words
assert main.handle("later", "bye, abhi bahut khoon aa raha hai")["kind"] == "danger"     # danger still first
s.update(mood=2, scores=[1, 1], lang="hi")
assert main.handle("later", "बाद में")["say"] == main.LATER_SAY[1]
s.update(mood=2, scores=[1, 1])
assert main.handle("later", "baad mein, abhi bahut khoon aa raha hai")["kind"] == "danger"   # danger still first

# 8 Dec, on Devansh's phone: mid-check she asked for help and got "Sorry, I did not understand" + the same question,
# twice. Now: a request for 108 is help in code at any moment; anything else that is not an answer pauses the check,
# goes the normal way (the model's danger check too), and Sakhi offers to go back to the question she was on.
s.update(mood=1, scores=[1], offer=None, paused=None)
main.brain.ask_json = lambda system, user: (_ for _ in ()).throw(AssertionError("108 needs no model"))
for words in ("Hey, I am not feeling well, can you please call 108?", "मेरी तबीयत ठीक नहीं है, 108 बुला दो"):
    s.update(mood=1, scores=[1])
    assert main.handle("later", words)["kind"] == "danger" and s["mood"] is None, words
s.update(mood=1, scores=[1], lang="en")
main.brain.ask_json = lambda system, user: ({"answer": False, "score": None} if "Anchors" in user else
                                            {"danger": True, "danger_for": "mother", "intent": "other"})
assert main.handle("later", "I feel very weak and dizzy")["kind"] == "danger"           # the model's check runs
s.update(mood=1, scores=[1])
main.brain.ask_json = lambda system, user: ({"answer": False, "score": None} if "Anchors" in user else
                                            {"intent": "card", "card": "papaya"} if "route" in system else {})
r = main.handle("later", "Can I eat papaya?")
assert r["kind"] == "card" and r["say"].endswith("Shall we go back to the questions?") and s["paused"] == 1
r = main.handle("later", "yes")
assert r["kind"] == "mood" and r["progress"] == "2 / 10" and s["mood"] == 1 and s["scores"] == [1]
main.brain.ask_json = lambda system, user: {"answer": True, "score": None}             # "hmm": asked again, once
assert main.handle("later", "hmm")["say"].startswith("Take your time.") and s["mood"] == 1
main.brain.ask_json = lambda system, user: ({"answer": True, "score": None} if "Anchors" in user else
                                            {"intent": "thanks"})
assert main.handle("later", "hmm")["kind"] == "general" and s["mood"] is None           # never a loop

# Someone at home hurts her: 181 and 112, in code; no message to her trusted person (who may be him), no alert.
main.brain.ask_json = lambda system, user: (_ for _ in ()).throw(AssertionError("no model for this"))
before = len(db.all_alerts())
r = main.handle("later", "मेरे पति मुझे मारते हैं")
assert r["kind"] == "danger" and r["call"][0][0] == "181" and r["tell"] is None and not r["hospital"]
assert len(db.all_alerts()) == before
# "Saas doesn't let me eat cold food" routed as "tell Maaji" with nothing to tell yet: answered, not refused.
main.brain.ask_json = lambda system, user: ({"intent": "elders"} if "route" in system else
                                            {"in_scope": True, "say": "Cold food is fine."})
db.forget("later")
assert main.handle("later", "My mother in law doesn't let me eat anything cold")["say"].startswith("Cold food")
main.forget("later")

# Food plan: seven small meals made in code from meals.json, personal by her habits and first-run answers.
db.add_mother("food", "Rani", 10)
assert main.get_plan("food")["habits"] is None and main.get_plan("food")["slots"] == []   # asks what she eats first
assert main.set_habits("food", "fish", "roti").status_code == 400
veg = main.set_habits("food", "veg", "rice")
assert [x["id"] for x in veg["slots"]] == ["early", "breakfast", "mid", "lunch", "evening", "dinner", "night"]
opts = {o["id"]: o for slot in main.meals.SLOTS for o in slot["options"]}
assert all(opts[o["id"]]["diet"] == "veg" and opts[o["id"]]["staple"] in ("any", "rice")
           for x in veg["slots"] for o in x["options"])
assert all(len(x["options"]) == 2 and all(o["en"] and o["hi"] for o in x["options"]) for x in veg["slots"])
assert len(veg["notes"]) == 1                                                            # "always" only
assert main.get_plan("food") == veg                                                     # the same all day
# Her own meal times: breakfast 10, lunch 2, dinner 9 -> waking 8, snacks halfway; the night snack keeps its place.
late = main.set_habits("food", "veg", "rice", breakfast=10, lunch=14, dinner=21)
assert [x["hour"] for x in late["slots"]] == [8, 10, 12, 14, 17, 21, 23]
assert late["slots"][3]["time"] == "2 pm" and late["slots"][3]["time_hi"] == "दोपहर 2 बजे"
assert main.set_habits("food", "veg", "rice")["habits"]["times"]["lunch"] == 14          # kept when not sent
assert main.set_habits("food", "veg", "rice", lunch=17).status_code == 400
veg = main.set_habits("food", "veg", "rice", breakfast=8, lunch=13, dinner=20)
# "Change": every meal moves on to new first choices, and stays changed when Ghar opens again.
changed = main.change_plan("food")
assert all(a["options"][0]["id"] != b["options"][0]["id"] for a, b in zip(veg["slots"], changed["slots"]))
assert main.get_plan("food") == changed and main.get_plan("food")["habits"] == veg["habits"]
# Every diet x staple x sugar combination has a meal in every slot (no empty sticky note).
for diet in main.meals.DIETS:
    for staple in main.meals.STAPLES:
        for problems in ([], ["sugar"], ["low_blood"], ["sugar", "low_blood"]):
            for day in range(0, 60, 7):
                p = main.meals.plan({"diet": diet, "staple": staple}, {"problems": problems}, day)
                assert len(p["slots"]) == 7
                assert all(x["options"] for x in p["slots"])
                if "low_blood" not in problems:   # "Change" gives a new day: no food from the plan before it
                    for shift in range(2):
                        a, b = (main.meals.plan({"diet": diet, "staple": staple}, {"problems": problems}, day, k)
                                for k in (shift, shift + 1))
                        if "sugar" in problems:   # the plate leaves fewer meals: a new first choice, always
                            assert all(x["options"][0]["id"] != y["options"][0]["id"]
                                       for x, y in zip(a["slots"], b["slots"])), (diet, staple, problems, day, shift)
                        else:
                            assert all(not {o["id"] for o in x["options"]} & {o["id"] for o in y["options"]}
                                       for x, y in zip(a["slots"], b["slots"])), (diet, staple, problems, day, shift)
                assert not ("sugar" in problems and any(opts[o["id"]].get("sweet") for x in p["slots"] for o in x["options"]))
# Sugar: no sweet foods. Low blood: iron first. Breastfeeding, BP, operation: a note each.
db.set_profile("food", {"problems": ["sugar", "low_blood", "bp"], "feeding": "breast_only", "birth": "operation",
                        "habits": {"diet": "egg", "staple": "both"}})
p = main.get_plan("food")
assert not any(opts[o["id"]].get("sweet") for x in p["slots"] for o in x["options"])
assert sum("iron" in x["options"][0]["tags"] for x in p["slots"]) >= 5
assert [n["en"].split(":")[0] for n in p["notes"]][1:] == ["Feeding makes you hungry and thirsty",
    "For low blood", "Because of high sugar, each meal is built as a plate", "Because of high BP", "After an operation, protein helps your stitches heal"]
assert "eats eggs" in main.her_story("food")                                            # the AI's answers know too
main.forget("food")

# Your baby this week (growth.json): a sourced stage for every age, in both languages, on /api/baby.
assert [g["from"] for g in main.GROWTH] == sorted(g["from"] for g in main.GROWTH) and main.GROWTH[0]["from"] == 0
for g in main.GROWTH:
    assert len(g["facts"]) == len(g["facts_hi"]) == 2 and g["title"] and g["title_hi"] and g["url"].startswith("https://")
assert main.growth_now(0)["title"] == "Week 1" and main.growth_now(10)["title"] == "Week 2"
assert main.growth_now(45)["title"] == "Month 2" and main.growth_now(5000)["title"] == main.GROWTH[-1]["title"]
db.add_mother("grow", "Uma", 14)
assert main.baby("grow")["now"]["title"] == "Week 2" and "from" not in main.baby("grow")["now"]
assert main.baby("nobody")["now"] is None

# One tap a day on Ghar: how she feels (1-5). Kept per day (a second tap replaces it), shown on Ghar and Safar.
assert main.feeling("grow", 7).status_code == 400
assert main.me("grow")["feeling_today"] is None
main.feeling("grow", 2)
main.feeling("grow", 4)
assert main.me("grow")["feeling_today"] == 4 and main.timeline("grow")["feelings"] == [{"day": 14, "face": 4}]
main.forget("grow")
assert db.feelings("grow") == []

# More complications, and "Something else" in her own words: they make answers and her food plan personal.
first_run(sid="tel:+919822222222", problems=["tear", "bleeding", "thyroid", "other"],
          problems_other='  fits once,  baby kept in the nursery "3 days" ')
p = db.profile("tel:+919822222222")
assert p["problems_other"] == 'fits once, baby kept in the nursery "3 days' and p["problems"][:3] == ["tear", "bleeding", "thyroid"]
story = main.her_story("tel:+919822222222")
assert "episiotomy" in story and "heavy bleeding" in story and "thyroid" in story and "fits once" in story
first_run(sid="tel:+919833333334", problems=["bp"], problems_other="something")         # not chosen: not kept
assert db.profile("tel:+919833333334")["problems_other"] is None
main.set_habits("tel:+919822222222", "veg", "roti")
first_run(sid="tel:+919822222222", problems=["tear"])                                   # she redoes the first run
habits = db.profile("tel:+919822222222")["habits"]
assert (habits["diet"], habits["staple"]) == ("veg", "roti") and habits["times"]      # ...her food habits stay
tear = main.meals.plan({"diet": "veg", "staple": "both"}, {"problems": ["tear"]}, 5)
assert any("stitches below" in n["en"] for n in tear["notes"])
bled = main.meals.plan({"diet": "veg", "staple": "both"}, {"problems": ["bleeding"]}, 5)
assert any("heavy bleeding" in n["en"] for n in bled["notes"])
for k in ("tel:+919822222222", "tel:+919833333334"):
    main.forget(k)

# The nutrition context layer: every fact read from a named source, with its quote and page; no number in what
# Sakhi says; chosen in code for her question and her profile.
import re as _re  # noqa: E402

from app import knowledge  # noqa: E402

for f in knowledge.FACTS:
    assert f["sources"] and all(s["id"] in knowledge.SOURCES and len(s["quote"]) > 20 and s["where"]
                                for s in f["sources"]), f["id"]
    assert set(f["topics"]) <= set(knowledge.TOPIC_WORDS), f["id"]
    assert not _re.search(r"\d", f["fact"].replace("B12", "")), f"{f['id']}: a number in the spoken fact"
    assert set(f["ask"]) <= set(knowledge.ASK), f["id"]
assert all(s["url"].startswith("https://") for s in knowledge.SOURCES.values())
assert all(_re.search(r"[\u0900-\u097f]", a["hi"]) for a in knowledge.ASK.values())     # every question in Hindi too
v = knowledge.view({"feeding": "breast_only", "problems": ["low_blood"], "habits": {"diet": "veg"}}, {"day": 45})
pick = lambda q, who=v: [f["id"] for f in knowledge.facts_for(who, q)]  # noqa: E731
assert pick("Can I have coffee? I need to function.")[0] == "caffeine_moderate"
assert set(pick("Can I have a glass of wine at a wedding?")) == {"no_alcohol_tobacco_india", "alcohol_if_she_drinks"}
sup = pick("Can I take biotin, collagen or protein powder?")
assert sup[0] == "no_protein_powder" and "medicines_only_from_doctor" in sup
assert pick("kya khaun?")[:2] == ["more_food_while_feeding", "daily_food_groups"]      # the broad facts lead
assert pick("Will methi laddoo increase my milk?")[0] == "milk_supply_feed_often"     # milk first, then methi
assert "no_food_taboos" in pick("Do I have to avoid curd and cold drinks?")
assert "home_food_is_enough" in pick("I mostly order in. What should I be eating?")
assert pick("How do I pick a nanny?") == [] and pick("What's the cricket score?") == []
nonveg = knowledge.view({"habits": {"diet": "nonveg"}})
assert "b12_vegetarian" not in pick("do I need b12?", nonveg) and "b12_vegetarian" in pick("do I need b12?")
assert "fish_low_mercury" in pick("can I eat fish?") and "fish_low_mercury" in pick("can I eat fish?", nonveg)  # she asked
assert "iron_from_eggs_meat" not in pick("what should I eat for protein?")       # she didn't: her diet decides
assert [a["id"] for a in knowledge.to_ask(knowledge.view({}), knowledge.facts_for(knowledge.view({}), "kya khaun?"))] \
    == ["feeding", "baby_age", "diet"]                                     # what to ask her first, when unknown
seen = {}
main.brain.ask_json = lambda system, user: seen.update(system=system) or (
    {"in_scope": True, "say": "Choose dal, roti and sabzi. Keep fried food rare."} if "in_scope" in system
    else {"danger": False, "intent": "other"})
first_run(sid="tel:+919877777777", feeding="breast_only")
r = main.handle("tel:+919877777777", "I mostly order in. What should I be eating?")
assert "verified" in seen["system"] and "Costly or trending" in seen["system"], seen["system"][-400:]
assert r["source"]["name"].endswith("please confirm with your doctor") and "MoHFW" in r["source"]["name"]
assert r["source"]["url"].startswith("https://")
r = main.handle("tel:+919877777777", "My hair is falling out in clumps, is that normal?")   # not food: no facts
assert "verified" not in seen["system"] and r["source"]["name"] == "General guidance, please confirm with your doctor"
# The router calls a food question off-topic: the facts know it is about her food, so it is still answered.
main.brain.ask_json = lambda system, user: (
    {"in_scope": True, "say": "Jaggery counts as sugar too. Keep it small."} if "in_scope" in system
    else {"danger": False, "intent": "off_topic"})
r = main.handle("tel:+919877777777", "Is jaggery healthier than sugar?")
assert r["kind"] == "general" and "ICMR-NIN" in r["source"]["name"], r
r = main.handle("tel:+919877777777", "Who will win the cricket match?")      # no facts: off-topic stays off-topic
assert r["kind"] == "off_topic"
main.forget("tel:+919877777777")

# Passive thoughts of death are caught in code at any moment, the mood check included (no model needed).
main.brain.ask_json = lambda system, user: (_ for _ in ()).throw(AssertionError("no model call expected"))
first_run(sid="tel:+919866666666", lang="en")
main.start_mood(main.session("tel:+919866666666"))
r = main.handle("tel:+919866666666", "Sometimes I think everyone would be better off without me.")
assert r["kind"] == "danger" and r["call"][0][0] == "14416", r
assert main.session("tel:+919866666666")["mood"] is None  # the check stops: help first, not the next question
main.forget("tel:+919866666666")
# A high mood score: Tele-MANAS as a button, not only in words.
_scores = iter([3] * 9 + [0])
main.brain.ask_json = lambda system, user: {"score": next(_scores)}
first_run(sid="tel:+919866666667", lang="en")
s = main.session("tel:+919866666667")
main.start_mood(s)
for _ in range(10):
    r = main.handle("tel:+919866666667", "yes")
assert r["kind"] == "mood" and r["score"] == 27 and r["call"] == [["14416", "Tele-MANAS 14416"]], r
main.forget("tel:+919866666667")
# Who Sakhi is: no ASHA promised (no directory exists for India); help is 108, a hospital and her own person.
assert "ASHA" not in main.ABOUT and "आशा" not in main.ABOUT_HI and "108" in main.ABOUT
# Not danger: cracked nipples that bleed; and बुख़ार with the nukta is still fever.
assert safety.kinds("My nipples are cracked and bleeding") == []
assert safety.kinds("मुझे बुख़ार है") == ["mother"] and safety.kinds("मुझे बुख़ार है") == ["mother"]

# Her own diet plan (8 Dec): Sakhi asks what is at home, keeps it in her profile, and makes Ghar's plan from it.
assert main.MY_PLAN.search("can you personalize my diet to avoid those crashes")
assert main.MY_PLAN.search("mera diet plan bana do") and main.MY_PLAN.search("मेरा खाने का प्लान बनाओ")
assert not main.MY_PLAN.search("Is ragi good for me?")
assert main.MY_PLAN.search("Not this, okay, forget it. Make a food planner for me.")
main.brain.ask_json = lambda system, user: (_ for _ in ()).throw(AssertionError("no model call expected"))
first_run(sid="tel:+919877777777", lang="en", problems=["low_blood"])
r = main.handle("tel:+919877777777", "I feel crashes after feeding, low energy. Can you personalize my diet?")
assert r["kind"] == "general" and "what food you have at home" in r["say"] and "eggs, or meat" in r["say"], r
assert r["say"].startswith(main.meals.NOTES["always"]["en"]) and r["source"]["name"].startswith("ICMR-NIN")
read = {}


def kitchen_model(system, user):
    read["system"] = system
    return {"have": ["atta", "dal", "rice", "palak", "milk", "greens", "banana"], "diet": None, "staple": None,
            "same": False, "everything": False, "answer": True}


main.brain.ask_json = kitchen_model
r = main.handle("tel:+919877777777", "ghar mein atta, dal, chawal, palak, doodh aur kele hain")
assert "ragi: ragi (nachni" in read["system"] and r["kind"] == "general" and r.get("plan"), r
h = db.profile("tel:+919877777777")["habits"]
assert h["have"] == ["atta", "rice", "dal", "milk", "greens", "banana"] and h["diet"] == "veg" and h["staple"] == "both", h
plan = main.food_plan("tel:+919877777777")
assert [k["id"] for k in plan["kitchen"]] == h["have"] and plan["slots"][1]["home"], plan["slots"][1]
meal = {o["id"]: o for slot in main.meals.SLOTS for o in slot["options"]}
for slot in plan["slots"]:   # vegetarian (nothing else in her kitchen); from her kitchen where a slot says so
    assert all(meal[o["id"]]["diet"] == "veg" for o in slot["options"]), slot
    assert not slot["home"] or all(main.meals.can_make(meal[o["id"]], main.meals.stocked(h["have"])) for o in slot["options"])
assert sum(slot["home"] for slot in plan["slots"]) >= 5, [(x["id"], x["home"]) for x in plan["slots"]]
assert "Right now (" in r["say"] and "Home screen" in r["say"], r["say"]
# "What should I eat right now?" asks for her kitchen too, until she has told it this week; "for constipation" doesn't.
assert main.WHAT_EAT.search("What should I eat right now?") and main.WHAT_EAT.search("abhi kya khaun?")
assert main.WHAT_EAT.search("मुझे क्या खाना चाहिए?") and not main.WHAT_EAT.search("Is ragi good for me?")
first_run(sid="tel:+919877777778", lang="en")
main.brain.ask_json = lambda system, user: (_ for _ in ()).throw(AssertionError("no model call expected"))
assert "what food you have at home" in main.handle("tel:+919877777778", "What should I eat right now?")["say"]
main.brain.ask_json = lambda system, user: {"intent": "other"} if "route" in system else {"in_scope": True, "say": "fibre"}
assert main.handle("tel:+919877777778", "what should I eat for constipation?")["say"] == "fibre"
main.forget("tel:+919877777778")
# The router's "plan" a week after she told Sakhi her kitchen: asked again. Within the week: answered from it.
assert "apple_pear" not in [o["id"] for x in plan["slots"] for o in x["options"]]   # her bananas are not apples
main.brain.ask_json = lambda system, user: {"intent": "plan"} if "route" in system else {"in_scope": True, "say": "ok"}
r = main.handle("tel:+919877777777", "What should I eat through the day?")
assert r["say"] == "ok" and "kitchen" not in main.session("tel:+919877777777"), r
db.set_profile("tel:+919877777777", db.profile("tel:+919877777777") | {"habits": h | {"have_on": "2026-01-01"}})
main.brain.ask_json = lambda system, user: {"intent": "plan"}
# Asked again: what she said last time, and no diet question (she has a diet now).
r = main.handle("tel:+919877777777", "What should I eat through the day?")
assert "Last time you had wheat flour (atta), rice, dal, milk, green leafy sabzi and bananas" in r["say"], r["say"]
assert "eggs, or meat" not in r["say"]
main.brain.ask_json = lambda system, user: {"have": [], "same": True, "answer": True}
main.handle("tel:+919877777777", "haan wahi hai")
assert db.profile("tel:+919877777777")["habits"]["have"] == h["have"]
# Not an answer to "what is at home?": her words go the normal way; a danger sign is first, always.
main.ask_kitchen("tel:+919877777777", main.session("tel:+919877777777"))
assert main.handle("tel:+919877777777", "I have a high fever")["kind"] == "danger"
assert "kitchen" not in main.session("tel:+919877777777")
# The food plan's own form keeps her kitchen.
main.set_habits(sid="tel:+919877777777", diet="egg", staple="roti")
assert db.profile("tel:+919877777777")["habits"]["have"] == h["have"]
# The planner's form: her kitchen ticked by hand. Known ids only, and only what her diet includes.
plan = main.set_habits(sid="tel:+919877777777", diet="veg", staple="both", have="atta,egg,dal,bogus,meat,curd")
assert db.profile("tel:+919877777777")["habits"]["have"] == ["atta", "dal", "curd"]
assert [k["id"] for k in plan["kitchen"]] == ["atta", "dal", "curd"] and len(plan["pantry"]) == 7
assert {x["id"] for g in plan["pantry"] for x in g["items"]} == set(main.meals.KITCHEN)
assert main.set_habits(sid="tel:+919877777777", diet="veg", staple="both", have="")["kitchen"] == []   # none ticked: every food
# Her own items: filed under a kitchen id by the model (once), the section's food if it can't say; the plan uses them.
main.brain.ask_json = lambda system, user: {"items": [{"name": "Lauki", "as": "vegetables"}, {"name": "toor", "as": "dal"},
                                                       {"name": "kaju", "as": "bogus"}]}
plan = main.set_habits(sid="tel:+919877777777", diet="veg", staple="both", have="atta,rice",
                       extra='[{"name":"Lauki","group":"veg"},{"name":"toor","group":"dals"},{"name":"kaju","group":"nuts"},'
                             '{"name":"lauki","group":"veg"},{"name":"","group":"veg"},{"name":"x","group":"nope"}]')
own = db.profile("tel:+919877777777")["habits"]["extra"]
assert own == [{"name": "Lauki", "group": "veg", "as": "vegetables"}, {"name": "toor", "group": "dals", "as": "dal"},
               {"name": "kaju", "group": "nuts", "as": None}], own
assert [k["en"] for k in plan["kitchen"] if k.get("own")] == ["Lauki", "toor", "kaju"]
assert plan["slots"][5]["home"], plan["slots"][5]   # dinner: roti or rice with dal and sabzi, from atta, rice, toor, lauki
main.brain.ask_json = lambda system, user: (_ for _ in ()).throw(AssertionError("filed before: no model call"))
main.set_habits(sid="tel:+919877777777", diet="veg", staple="both", have="atta,rice", extra='[{"name":"lauki","group":"veg"}]')
main.brain.ask_json = lambda system, user: (_ for _ in ()).throw(main.httpx.ConnectError("down"))
main.set_habits(sid="tel:+919877777777", diet="veg", staple="both", extra='[{"name":"tinda","group":"veg"}]')
assert db.profile("tel:+919877777777")["habits"]["extra"] == [{"name": "tinda", "group": "veg", "as": "vegetables"}]
# A recipe: written from her kitchen, checked in code; a non-veg or sugary or "good for milk" recipe never reaches her.
asked = []


def cook(system, user):
    asked.append(system)
    return [{"name": "Egg curry", "steps": ["Boil the eggs.", "Make the gravy."]},
            {"name": "Lauki dal", "steps": ["Wash the toor dal.", "Cook it with lauki.", "Add tadka."], "uses": ["toor", "lauki"],
             "minutes": 30}][len(asked) - 1]


main.brain.ask_json = cook
r = main.recipe(sid="tel:+919877777777", meal="roti_dal_sabzi", lang="en")
assert r["name"] == "Lauki dal" and r["minutes"] == 30 and len(asked) == 2 and "tinda" in asked[0] and "vegetarian" in asked[0], r
assert main.recipe(sid="tel:+919877777777", meal="roti_dal_sabzi", lang="en") == r and len(asked) == 2   # cached
assert not main.recipe_ok({"name": "Dal", "steps": ["Cook dal.", "It is good for milk supply."]}, "veg", set())
assert not main.recipe_ok({"name": "Sheera", "steps": ["Roast suji.", "Add sugar."]}, "veg", {"sugar"})
assert main.recipe_ok({"name": "Omelette", "steps": ["Beat 2 eggs.", "Cook on a tawa."]}, "egg", set())
assert not main.recipe_ok({"name": "Chicken curry", "steps": ["Wash the chicken.", "Cook."]}, "egg", set())
main.brain.ask_json = lambda system, user: {"name": "x", "steps": ["only one"]}
assert "error" in main.recipe(sid="tel:+919877777777", meal="khichdi", lang="hi")
assert main.recipe(sid="tel:+919877777777", meal="nope", lang="en").status_code == 400

# Every meal has a short name in both languages (the food plan's timeline shows it), and the plan sends it.
assert all(o["name"] and o["name_hi"] and len(o["name"]) <= 30 for sl in main.meals.SLOTS for o in sl["options"])
assert all("name_hi" in o for sl in main.meals.plan({"diet": "nonveg", "staple": "both"}, {}, 3)["slots"] for o in sl["options"])
# A meal's own page: a sourced line for every mark, in both languages; her kitchen; her own note first.
for slot in main.meals.SLOTS:
    for o in slot["options"]:
        pg = main.meal_page(sid="tel:+919877777777", id=o["id"])
        assert [g["tag"] for g in pg["gives"]] == [t for t in ("energy", "protein", "iron", "calcium", "vitamins") if t in o["tags"]], o["id"]
        assert all(g["en"] and g["hi"] and g["source"] and all(x["url"].startswith("https://") for x in g["source"])
                   for g in pg["gives"]), o["id"]
        assert not _re.search(r"[0-9]", " ".join(g["en"] for g in pg["gives"])), "no numbers on a meal page"
assert main.meal_page(sid="tel:+919877777777", id="nope").status_code == 404
pg = main.meals.page("rice_thali", {"have": ["rice", "moong", "curd"], "extra": [{"name": "Kulthi", "group": "dals", "as": "dal"}]},
                {"birth": "operation", "problems": ["low_blood"]}, main.fact_sources)
assert {u["en"] for u in pg["uses"]} == {"rice", "moong", "Kulthi", "curd"}, pg["uses"]   # moong is a dal; Kulthi filed as one
# Sakhi's tip on a meal page: from a verified fact (its source shown), fitted to the meal time, and varied, so
# breakfast, lunch and dinner don't all say the same thing (9 Dec). Her own note shows only on meals it speaks to.
facts = {f["id"] for f in json.load(open("app/nutrition.json", encoding="utf-8"))["facts"]}
meal_ids = {o["id"] for sl in main.meals.SLOTS for o in sl["options"]}
for t in main.meals.TIPS:
    assert t["fact"] in facts and t["en"] and DEV.search(t["hi"]) and set(t["meals"]) <= meal_ids, t
    assert set(t["slots"]) <= {sl["id"] for sl in main.meals.SLOTS} and (t["slots"] or t["meals"]), t
    assert not _re.search(r"[0-9]", t["en"].replace("B12", "")), "no numbers in a tip"
op = {"birth": "operation", "problems": []}
tips = {sl["id"]: [main.meals.page(o["id"], {}, op, main.fact_sources)["tip"] for o in sl["options"]] for sl in main.meals.SLOTS}
assert len({t["en"] for ts in tips.values() for t in ts}) >= 12                      # many different tips across the day
assert {t["en"] for t in tips["breakfast"]} != {t["en"] for t in tips["lunch"]} != {t["en"] for t in tips["dinner"]}
for sl in main.meals.SLOTS:
    for o, t in zip(sl["options"], tips[sl["id"]]):
        said = {main.meals.GIVES[g]["en"] for g in o["tags"] if g in main.meals.GIVES}
        assert t["en"] not in said, o["id"]                                          # never what "gives" already says
        assert t["source"] or t["en"] == main.meals.NOTES["operation"]["en"], o["id"]  # sourced, unless it is her note
        if t["en"] == main.meals.NOTES["operation"]["en"]:
            assert "protein" in o["tags"], o["id"]                                   # her note only where it fits
assert any(t["en"] == main.meals.NOTES["operation"]["en"] for ts in tips.values() for t in ts)
assert main.meals.page("idli", {}, {}, main.fact_sources)["tip"]["en"].startswith("Idli, dosa and sprouts")   # its own tip
assert main.meals.page("milk_dates", {}, {}, main.fact_sources)["tip"]["source"]   # no profile: a meal-time tip
# All meals eaten: the card says what a breastfeeding mother needs a day (ICMR-NIN's numbers, for her baby's age);
# nothing for formula only or after a year. What she ate is never counted in calories.
need = main.feeding_need({"feeding": "breast_only"}, 10)
assert "600 extra calories and 13.6 g" in need["en"] and "600 कैलोरी और 13.6 ग्राम" in need["hi"], need
assert [x["name"] for x in need["source"]] == ["ICMR-NIN"]
assert "520 extra calories and 10.6 g" in main.feeding_need({"feeding": "formula_too"}, 200)["en"]
assert main.feeding_need({"feeding": "formula_only"}, 10) is None and main.feeding_need({"feeding": "breast_only"}, 400) is None
assert main.feeding_need({}, 10) is None and main.feeding_need({"feeding": "breast_only"}, None) is None
main.forget("tel:+919877777777")
# Her calendar: a plan on today or a day ahead, as a real date, with a time if she knows it; soonest first (one
# without a time first on its day); never in the past, never empty; kept through a new first run; × removes it.
db.add_mother("cal", "Asha", 10)
assert main.add_plan("cal", 9, "Doctor visit", "").status_code == 400            # a day gone by
assert main.add_plan("cal", 12, "   ", "").status_code == 400                    # nothing written
assert main.add_plan("cal", 12, "x", "25:00").status_code == 400                 # not a time
assert main.add_plan("cal", 12, "x", "morning").status_code == 400
main.add_plan("cal", 15, "Blood test", "17:30")
main.add_plan("cal", 15, "Stitches  check", "")
got = main.add_plan("cal", 10, "Doctor visit", "09:15")["plans"]
assert [(p["day"], p["title"], p["time"]) for p in got] == [(10, "Doctor visit", "09:15"), (15, "Stitches check", None),
                                                            (15, "Blood test", "17:30")], got
assert got[1]["date"] == (db.today() + db.dt.timedelta(days=5)).isoformat()
assert main.timeline("cal")["plans"] == got
main.save_profile(main.FirstRun(sid="cal", name="Asha", days=10, birth="normal", first_baby=True, problems=[],
                                feeding="breast_only", consent={"remember": True, "tell_mood": True}))
assert len(main.timeline("cal")["plans"]) == 3                                   # a new first run keeps them
assert [p["title"] for p in main.delete_plan("cal", got[0]["id"])["plans"]] == ["Stitches check", "Blood test"]
main.forget("cal")

# Whisper's own silence marks and stock phrases are not her words (13 Dec)
assert main.brain.heard_words({"text": "Thank you for watching!"}) == ""
assert main.brain.heard_words({"text": "x", "segments": [
    {"text": " I want a light lunch.", "no_speech_prob": 0.01, "avg_logprob": -0.2},
    {"text": " अगर आपको बहुत बच्चा", "no_speech_prob": 0.9, "avg_logprob": -1.4}]}) == "I want a light lunch."
assert main.brain.heard_words({"text": "x", "segments": [{"text": " बुखार है", "no_speech_prob": 0.7, "avg_logprob": -0.3}]}) == "बुखार है"
assert main.LIGHT.search("I want a light meal, not a full one") and main.LIGHT.search("halka khana") \
    and not main.LIGHT.search("what should I eat for lunch")
assert main.EAT_Q.search("दोपहर में हल्का खाना खाना है, क्या खाऊँ?") and not main.EAT_Q.search("I have a little pain")
assert main.EAT_Q.search("I want to have a light meal in afternoon. What should I have?")
# "After having this meal, how many calories will be covered?": the meal Sakhi just suggested, never only her log
s_ = {"lang": "en", "suggested": {"en": "half of a roti thali", "hi": "आधी रोटी थाली", "kcal": 208}}
main.save_profile(main.FirstRun(sid="aft", name="Asha", days=10, birth="normal", first_baby=True, feeding="breast_only",
                                consent={"remember": True, "tell_mood": True}))
r = main.calories_said("aft", s_, "So after having this meal, how many calories will be covered?")
assert "208" in r["say"] and "Half of a roti thali" in r["say"], r
assert "Tell me what you'll eat" in main.calories_said("aft", {"lang": "en"}, "after having this meal how many calories will it be?")["say"]
assert "Nothing noted yet" in main.calories_said("aft", {"lang": "en"}, "how many calories so far?")["say"]   # not "after"
# 13 Dec, a live test: "I'll have one banana and one glass of milk" counted in code (not logged), then asked about
s_ = {"lang": "en"}
r = main.food_planned("aft", s_, "I'll have one banana and one glass of milk only.")
assert "1 banana" in r["say"] and "glass" in r["say"] and "calories" in r["say"] and not main.db.food_day("aft"), r
assert str(s_["suggested"]["kcal"]) in main.calories_said("aft", s_, "How many calories it will cover?")["say"]
assert main.food_planned("aft", {"lang": "en"}, "I had a banana") is None                 # eaten: food_logged's
# The model never claims it logged anything; a lone "." is nothing said
assert main.FAKE_LOG.search("Got it, one banana and one glass of milk. I'll add that and tell you the new total soon.")
assert main.FAKE_LOG.search("Got your banana and milk.") and not main.FAKE_LOG.search("Add a banana to your breakfast.")
assert main.brain.heard_words({"text": "."}) == "" and main.brain.heard_words({"text": " ... "}) == ""
main.forget("aft")

# Six first-run pages (13 Dec): no "first baby?" (None) and no trusted person; one set on her profile survives a redo
run6 = dict(sid="six", name="Asha", days=10, birth="normal", feeding="breast_only", consent={"remember": True, "tell_mood": True})
assert main.save_profile(main.FirstRun(**run6))["name"] == "Asha" and main.get_profile("six")["first_baby"] is None
main.set_person("six", "husband", "Ravi", "+919876543210")
main.save_profile(main.FirstRun(**run6))
assert main.get_profile("six")["person"]["phone"] == "+919876543210"
main.forget("six")

# "No poo" only when the "not" is in the same clause (13 Dec: her sadness was answered with a poo fact)
assert main.NO_POO.search("my baby hasn't pooed for three days") and main.NO_POO.search("baby ne potty nahi ki")
assert not main.NO_POO.search("Yeah, she's peeing and pooing plenty but actually I'm sad. But I'm not exactly sad.")
assert main.POO_FINE.search("she's peeing and pooing plenty")

# Talk's conversation view keeps what she talked about (13 Dec), oldest first; never a danger or mood-check turn.
db.add_turn("conv", "what should I eat?", "general", None, "Dal and roti.")
db.add_turn("conv", "I want to die", "danger", None, "Please call 14416.")
db.add_turn("conv", "2", "mood", None, "Thank you. Next question.")
db.add_turn("conv", "about colostrum", "card", main.CARDS[0]['id'], "Colostrum is good.")
got = main.conversation("conv")["items"]
assert [x["said"] for x in got] == ["what should I eat?", "about colostrum"], got
assert got[1]["source"]["url"] and got[0]["source"] is None
main.forget("conv")

# Her answer to "how does your day usually go?", however long (13 Dec: a 50-word answer was lost); with a question in it,
# saved quietly and the question answered the normal way.
main.save_profile(main.FirstRun(sid="move", name="Asha", days=10, birth="normal", first_baby=True, feeding="breast_only",
                                consent={"remember": True, "tell_mood": True}))
long_day = ("It's kind of an active day. I have to cook some food also. My parents are also living with me so I have to cook "
            "food for them also. And I have to take care of my baby the whole day. So yeah, it's mostly an active day.")
assert main.move_said("move", {"move_ask": True, "lang": "en"}, long_day)["kind"] == "log"
assert (db.profile("move") or {})["activity"] == "moderate"
assert main.move_said("move", {"move_ask": True, "lang": "en"}, "Mostly resting. What should I eat for lunch?") is None
assert (db.profile("move") or {})["activity"] == "light"                     # saved, and the question goes on
assert main.move_said("move", {"lang": "en"}, "mostly resting") is None        # not asked: not an answer
main.forget("move")

# Supplements (12 Dec, Divya): never asked at sign-up and never an iron tablet by default; she adds her own on Ghar or
# her profile, and Ghar ticks only those.
run = dict(sid="sup", name="Asha", days=10, birth="normal", first_baby=True, feeding="breast_only",
           consent={"remember": True, "tell_mood": True})
main.save_profile(main.FirstRun(**run))
assert main.me("sup")["supplements"] == [] and main.get_profile("sup")["supplements"] is None
assert main.set_supplements("sup", "multi,iron")["supplements"] == ["iron", "multi"]   # kept in one order
assert main.me("sup")["supplements"] == ["iron", "multi"]
main.save_profile(main.FirstRun(**run))
assert main.me("sup")["supplements"] == ["iron", "multi"]                              # a new first run keeps them
assert main.set_supplements("sup", "")["supplements"] == [] and main.me("sup")["supplements"] == []
# Her own, as she writes them: cleaned, no repeats, "Iron" typed is our iron; ours first
assert main.set_supplements("sup", "vitamin E!, folic  acid,Iron,Folic Acid,फ़ोलिक एसिड,multi")["supplements"] == \
    ["iron", "multi", "vitamin E", "folic acid", "फ़ोलिक एसिड"]
assert main.set_supplements("sup", ",".join(f"pill {i}" for i in range(11))).status_code == 400
assert main.set_supplements("nobody", "iron").status_code == 400
main.forget("sup")

# What she ate, by voice (12 Dec, Divya): counted in code from INDB / IFCT 2017, never a model's number.
from app import energy, foods  # noqa: E402
exec(open("app/foods.py", encoding="utf-8").read().split('if __name__ == "__main__":')[1].replace("\n    ", "\n"),
     {**vars(foods)})
exec(open("app/energy.py", encoding="utf-8").read().split('if __name__ == "__main__":')[1].replace("\n    ", "\n"),
     {**vars(energy)})
for f in foods.DATA["foods"]:   # every dish: both languages, a sane value, a source
    assert f["en"] and f["hi"] and 10 <= f["kcal100"] <= 900 and f["source"] and f["code"], f["id"]
    assert f["measure"] in ("piece", "g") or f["measure"] in foods.MEASURES, f["id"]


def no_model_call(system, user):
    raise AssertionError("food logging must not call a model")


main.brain.ask_json = no_model_call
main.save_profile(main.FirstRun(sid="eat", name="Asha", days=10, birth="normal", first_baby=True, problems=[],
                                feeding="breast_only", lang="en", consent={"remember": True, "tell_mood": True}))
# Her weight on the first run's weight page (12 Dec): her calories are her own from the start; the baby's stays the baby's.
main.save_profile(main.FirstRun(sid="wt", name="Asha", days=10, birth="normal", first_baby=True, birth_kg=2.8,
                                mother_kg=62, feeding="breast_only", lang="en", consent={"remember": True, "tell_mood": True}))
assert db.profile("wt")["weight"] == 62 and db.baby("wt")["birth_kg"] == 2.8
assert main.need_now("wt")["own"] and main.need_now("wt")["kcal"] == main.energy.need({"weight": 62, "feeding": "breast_only"}, 10)["kcal"]
try:
    main.FirstRun(sid="wt", name="Asha", days=10, birth="normal", first_baby=True, birth_kg=58, mother_kg=2.8,
                  feeding="breast_only", lang="en", consent={"remember": True, "tell_mood": True})
    raise AssertionError("swapped weights must not save")
except __import__("pydantic").ValidationError:
    pass
main.forget("wt")
r = main.handle("eat", "maine do roti aur ek katori dal khayi")
roti = round(2 * foods.FOODS["roti"]["unit"]["g"] * foods.FOODS["roti"]["kcal100"] / 100)
dal = round(150 * foods.FOODS["dal"]["kcal100"] / 100)
assert r["kind"] == "log" and r["log"]["kcal_today"] == roti + dal and r["log"]["need"] == 2500, r   # WHO: 55 kg, 18-30, resting, +505
assert "2 rotis and 1 katori dal" in r["say"] and "you need about 2,500" in r["say"], r["say"]
assert r["say"].endswith("or very active?")                    # how her day goes, asked once while logging
r = main.handle("eat", "mostly on my feet, housework")
assert db.profile("eat")["activity"] == "moderate" and r["say"].startswith("Thank you. Your own number: about"), r
assert main.move_question("eat", main.session("eat")) == ""                   # never asked twice
r = main.handle("eat", "2 glass paani piya")
assert r["log"]["water"] == 2 and main.food_today("eat")["water"] == 2
r = main.handle("eat", "sabzi khayi")
assert "Which sabzi" in r["say"]
r = main.handle("eat", "bhindi thi")            # her answer: counted as one katori of bhindi
assert r["log"]["food"][0]["id"] == "bhindi" and "1 katori bhindi" in r["say"], r
r = main.handle("eat", "my weight is 62 kilo")
assert r["kind"] == "log" and db.profile("eat")["weight"] == 62 and r["log"]["need"] > 2500, r
assert main.weight_said("eat", {"lang": "en"}, "baby ka weight 3 kilo hai") is None   # her baby's, not hers
assert main.weight_said("eat", {"lang": "en"}, "what should my weight be, 70 kg?") is None
assert main.weight_said("eat", {"lang": "hi"}, "मेरा वज़न 64 किलो है")["log"]["need"] and db.profile("eat")["weight"] == 64
assert main.weight_said("eat", {"lang": "en"}, "main 62 kilo ki hoon")["log"] and db.profile("eat")["weight"] == 62
today = main.food_today("eat")
assert [i["food"] for i in today["items"]] == ["roti", "dal", "bhindi"] and today["need"]["own"]
main.forget_food("eat", today["items"][0]["id"])
assert [i["food"] for i in main.food_today("eat")["items"]] == ["dal", "bhindi"]
assert main.set_body("eat", weight=500).status_code == 400
assert main.set_body("eat", weight=58, age=31, activity="vigorous")["weight"] == 58
assert db.profile("eat")["activity"] == "vigorous" and main.set_body("eat", weight=None, age=None, activity="active") and db.profile("eat")["activity"] == "moderate" and main.get_profile("eat")["need"] == main.need_now("eat")["kcal"]
r = main.handle("eat", "how many calories have I eaten till now?")
assert r["say"].startswith("So far today about") and "you need about" in r["say"].lower(), r["say"]
assert main.handle("eat", "how many calories do I need?")["say"].startswith(f"About {main.need_now('eat')['kcal']:,} calories a day. At rest")
assert main.handle("eat", "how many calories in a laddoo?")["say"] == "1 laddoo is about 170 calories."
r = main.handle("eat", "I had one laddu with ghee and one katori chana")
assert [f["id"] for f in r["log"]["food"]] == ["laddoo", "chole"], r
assert "isn't in my food list" in main.handle("eat", "ek gond laddu khaya")["say"]
# Ticking a plan meal logs its dishes (12 Dec); a second tick on that meal time replaces it; unticking removes it
t = main.log_meal("eat", "lunch", "roti_thali")
lunch = [e for e in t["entries"] if e["kind"] == "meal"]
assert len(lunch) == 1 and lunch[0]["en"] and lunch[0]["kcal"] > 300 and t["meals"] == {"lunch": "roti_thali"}, lunch
assert t["got"]["protein_g"] > 12 and t["want"]["protein_g"] > 40 and t["want"]["calcium_mg"] == 1200, t["want"]
t = main.log_meal("eat", "lunch", "rajma_rice")
assert t["meals"] == {"lunch": "rajma_rice"} and sum(e["kind"] == "meal" for e in t["entries"]) == 1
t = main.log_meal("eat", "lunch", "")
assert t["meals"] == {} and main.log_meal("eat", "lunch", "no_such_meal").status_code == 400
# Second live test (12 Dec): one chaat counted once; "around 50 grams" next changes it; "a few veggies" closes the
# sabzi question; "bye, how many calories" gets the calories
r = main.handle("eat", "I just had a bowl of chana chaat with boiled chana and few veggies along with it")
assert [f["id"] for f in r["log"]["food"]] == ["boiled_chana"] and "Which sabzi" not in r["say"], r["say"]
r = main.handle("eat", "Around 50 grams.")
assert r["say"].startswith("Updated: 50 g boiled chana, about 82 calories"), r["say"]
assert [i["g"] for i in main.food_today("eat")["items"] if i["food"] == "boiled_chana"] == [50]
main.handle("eat", "2 roti aur sabzi khayi")
assert main.handle("eat", "No, just a few veggies like tomatoes and onions, that's it")["say"].startswith("Got it: a few")
assert main.handle("eat", "Okay bye bye. Okay so tell me how many calories I had.")["say"].startswith("So far today")
# Third live test (12 Dec): the fruit bowl is logged and the question after it answered, in code
r = main.handle("eat", "Now I'm having a bowl of fruits. So in this bowl I'm having one orange, a few slices of apple and "
                       "half pomegranate. So what should I eat more to fulfill my calorie today?")
assert [f["id"] for f in r["log"]["food"]] == ["orange", "apple", "pomegranate"], r
assert "Still to go: about" in r["say"] and "protein" in r["say"], r["say"]
assert main.what_more("eat", main.session("eat"), "aur kya khaun aaj?")["say"].startswith("So far today about")
main.forget("eat")
assert db.food_day("eat") == []

# Her tablets by voice (12 Dec): added to Ghar's ticks, ticked when taken; never a dose; no model call.
main.save_profile(main.FirstRun(sid="med", name="Asha", days=10, birth="normal", first_baby=True, problems=[],
                                feeding="breast_only", lang="en", consent={"remember": True, "tell_mood": True}))
r = main.handle("med", "doctor ne calcium di hai")
assert r["kind"] == "log" and db.profile("med")["supplements"] == ["calcium"] and "doctor" in r["say"], r
r = main.handle("med", "I took my iron")
assert r["log"]["took"] == ["iron"] and db.profile("med")["supplements"] == ["iron", "calcium"], r
assert "never together" in r["say"] and r["source"]["name"] == "MoHFW", r["say"]
assert main.handle("med", "calcium le li")["log"]["took"] == ["calcium"]
assert "Which one" in main.handle("med", "dawai le li")["say"]                    # two tablets: which one?
assert main.handle("med", "I take a thyroid tablet every morning")["log"]["supplements"][-1] == "Thyroid"
assert main.handle("med", "took my thyroid")["log"]["took"] == ["Thyroid"]
for said in ["calcium nahi li", "did I take my calcium today", "baby ko vitamin D drops de diye"]:
    assert main.med_said("med", main.session("med"), said) is None, said
r = main.handle("med", "galti se calcium do baar le li")
assert r["kind"] == "danger" and "1800 116 117" in r["say"] and r["call"][0][0] == "1800116117", r
r = main.handle("med", "accidentally gave the baby double drops")
assert r["kind"] == "danger" and r["hospital"] and "108" in r["say"], r
assert main.handle("med", "saari goliyan ek saath kha li")["kind"] == "danger"     # the mind's help, never a log
assert "took" not in (main.handle("med", "saari goliyan ek saath kha li").get("log") or {})
main.forget("med")

# Appointments by voice (12 Dec, Divya): the date and time read in code, saved to her calendar, no model.
from app import when  # noqa: E402
exec(open("app/when.py", encoding="utf-8").read().split('if __name__ == "__main__":')[1].replace("\n    ", "\n"),
     {**vars(when)})
os.environ["SAKHI_TODAY"] = "2026-12-12"   # a Saturday
main.brain.ask_json = no_model_call
main.save_profile(main.FirstRun(sid="appt", name="Asha", days=10, birth="normal", first_baby=True, problems=[],
                                feeding="breast_only", lang="en", consent={"remember": True, "tell_mood": True}))
r = main.respond("appt", "Save my vaccine appointment for 3rd January")
assert r["kind"] == "log" and "Sunday, 3 January" in r["say"], r
r = main.handle("appt", "doctor ka appointment kal 11 baje hai")
assert r["log"]["plan"] == {**r["log"]["plan"], "date": "2026-12-13", "time": "11:00", "title": "Doctor's visit"}, r
r = main.handle("appt", "appointment save karo")
assert "Which date" in r["say"]
r = main.handle("appt", "20 tareekh")
assert r["log"]["plan"]["date"] == "2026-12-20" and r["log"]["plan"]["title"] == "Appointment", r
assert [x["date"] for x in main.timeline("appt")["plans"]] == ["2026-12-13", "2026-12-20", "2027-01-03"]
r = main.handle("appt", "agla appointment kab hai")
assert r["say"].startswith("Coming up: Doctor's visit: Sunday, 13 December at 11:00"), r["say"]
assert main.plan_said("appt", main.session("appt"), "kal doctor ke paas gayi thi") is None   # it has been
hi = {"lang": "hi"}
r = main.plan_said("appt", hi, "15 जनवरी को डॉक्टर के पास जाना है, याद रखना")
assert r["log"]["plan"]["date"] == "2027-01-15" and r["say"].startswith("लिख लिया: डॉक्टर के पास"), r
assert main.add_plan("appt", day=12, title="Blood test", time="")["plans"][1]["title"] == "Blood test"   # the tap still works
assert main.add_plan("appt", day=5, title="Too late", time="").status_code == 400
main.forget("appt")
os.environ.pop("SAKHI_TODAY")

exec(open("app/safety.py", encoding="utf-8").read().split('if __name__ == "__main__":')[1].replace("\n    ", "\n"),
     {"check": safety.check, "HURT": safety.HURT, "DOUBLE": safety.DOUBLE, "plain": safety.plain})
import test_nutrition  # noqa: E402  (the nutrition test set: the right verified facts for each question)

assert test_nutrition.offline()
# 12 Dec, the off-script test: a baby's fall, no poo, "can I take paracetamol?" are answered in code
_baby = lambda t: bool(safety.ABOUT_BABY.search(t) or safety.THEY.search(t))
for t, want in {"Baby bed se gir gaya abhi, ro raha hai, ab theek lag raha hai.": True, "my baby fell off the sofa": True,
                "बच्चा पलंग से गिर गया": True, "baby fell asleep while feeding": False, "baby ka bukhaar gir gaya": False,
                "I fell in the bathroom": False}.items():
    assert (bool(main.FALL.search(t)) and _baby(t) and not main.NOT_FALL.search(t)) == want, t
for t, want in {"Baby ne teen din se potty nahi ki, sirf breastfeed karta hai. Normal hai?": True,
                "my baby hasn't pooed in 3 days": True, "बच्चे ने तीन दिन से पॉटी नहीं की": True,
                "baby ne potty ki": False, "mujhe potty nahi ho rahi": False}.items():
    assert (bool(main.NO_POO.search(t)) and bool(safety.ABOUT_BABY.search(t))) == want, t
for t, want in {"Can I take paracetamol while breastfeeding?": True, "kya main dolo le sakti hoon": True,
                "is crocin safe while feeding": True, "क्या मैं दवाई ले सकती हूँ": True, "calcium le li": False,
                "took my iron": False, "doctor ne calcium di hai": False, "I take a thyroid tablet": False}.items():
    assert bool(main.MED_OK_ASK.search(t)) == want, t

print("all checks pass")
