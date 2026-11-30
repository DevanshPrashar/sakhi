"""No-network checks of everything decided in code. Run: python test_sakhi.py"""

import json
import os

os.environ["GROQ_API_KEY"] = ""          # never call the model from here
os.environ["CARTESIA_API_KEY"] = ""

from app import main, mood, safety  # noqa: E402

# Routing words that must not be mistaken for each other.
assert not main.ELDERS.search("Saas keh rahi hai pehla doodh mat pilao, sahi hai?")
assert main.ELDERS.search("Ye maaji ko bata do")
assert main.ELDERS.search("saas ko samjha do please")
assert main.ELDERS.search("Please tell this to my mother-in-law")
assert main.MOOD_ASK.search("Sakhi, mera haal poocho")
assert main.MOOD_ASK.search("aajkal bahut ro rahi hoon")
assert not main.MOOD_ASK.search("Kya khaun?")

# Every card is complete and the ids are unique.
cards = json.load(open("app/cards.json", encoding="utf-8"))
assert len({c["id"] for c in cards}) == len(cards)
assert all(c["say"] and c["source"] and c["url"].startswith("https://") for c in cards)

# Danger beats everything, even mid mood check, and never calls a model.
s = main.sessions.setdefault("t", {"mood": 3, "scores": [0, 1, 0], "last": None})
r = main.handle("t", "mujhe lagta hai mar jaun")
assert r["kind"] == "danger" and r["call"][0][0] == "14416" and s["mood"] is None
assert main.alerts[0]["reason"] == "Thoughts of self-harm" and main.alerts[0]["by"] == "code"

# Mood check arithmetic: question 10 above zero is an alert on its own.
main.brain.ask_json = lambda system, user: {"score": 1}
s.update(mood=mood.SELF_HARM, scores=[0] * 9)
r = main.handle("t", "kabhi kabhi")
assert r["kind"] == "danger" and main.alerts[0]["by"] == "mood check, question 10"

# Nine answers of 2 = 18 -> likely, the ASHA is told; nine of 1 = 9 -> no alert.
for each, alerted in ((2, True), (1, False)):
    # question 10 answered "never" (0); the other nine score `each`
    main.brain.ask_json = lambda system, user, e=each: {"score": 0 if "nuksaan" in user else e}
    before = len(main.alerts)
    s.update(mood=0, scores=[])
    for _ in range(10):
        r = main.handle("t", "jawab")
    assert r.get("score") == each * 9 and (len(main.alerts) > before) == alerted, (each, r)

exec(open("app/safety.py", encoding="utf-8").read().split('if __name__ == "__main__":')[1].replace("\n    ", "\n"),
     {"check": safety.check})
print("all checks pass")
