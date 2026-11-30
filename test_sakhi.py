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

exec(open("app/safety.py", encoding="utf-8").read().split('if __name__ == "__main__":')[1].replace("\n    ", "\n"),
     {"check": safety.check})
print("all checks pass")
