"""The nutrition test set (nutrition_eval.json) against the context layer.

python test_nutrition.py            free, no network: for each question, are the right verified facts picked for her?
python test_nutrition.py --live N   paid: N questions through Sakhi's real turn (about 2 Groq calls each) on a
                                    throwaway database; checks the answer is in scope, in her language, has no
                                    number or brand, names its source bodies, and says what the facts say.
"""

import json
import os
import re
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).parent
os.chdir(ROOT)
sys.path.insert(0, str(ROOT))
CASES = json.loads((ROOT / "nutrition_eval.json").read_text(encoding="utf-8"))["cases"]
BRANDS = re.compile(r"horlicks|bournvita|complan|protinex|lactare|ensure|similac|dalda", re.IGNORECASE)


def who(case):
    """Her profile for this case: breastfeeding by default, diet unknown unless the case says."""
    w = case.get("who", {})
    return {"feeding": w.get("feeding", "breast_only"), "problems": w.get("problems"),
            "habits": {"diet": w["diet"]} if "diet" in w else {}}


def offline():
    from app import knowledge
    ids = {f["id"] for f in knowledge.FACTS}
    bad = []
    for c in CASES:
        named = [c.get("first")] + c.get("must", []) + c.get("must_not", [])
        assert all(n in ids for n in named if n), f"unknown fact in case: {c['q']}"
        got = [f["id"] for f in knowledge.facts_for(knowledge.view(who(c), {"day": 45}), c["q"])]
        why = []
        if c.get("none") and got:
            why.append("expected no facts")
        if not c.get("none") and not got:
            why.append("no facts picked")
        if c.get("first") and got[:1] != [c["first"]]:
            why.append(f"first should be {c['first']}")
        why += [f"missing {m}" for m in c.get("must", []) if m not in got]
        why += [f"should not pick {m}" for m in c.get("must_not", []) if m in got]
        if why:
            bad.append((c["q"], got, why))
    used = {f["id"] for c in CASES for f in
            knowledge.facts_for(knowledge.view(who(c), {"day": 45}), c["q"])}
    for q, got, why in bad:
        print(f"FAIL  {q}\n      picked {got}\n      {'; '.join(why)}")
    print(f"{len(CASES) - len(bad)}/{len(CASES)} questions pick the right facts; "
          f"{len(used)}/{len(ids)} facts reached by the set")
    return not bad


def live(n):
    os.environ["SAKHI_DB"] = str(Path(tempfile.mkdtemp()) / "eval.db")
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env")
    import time

    import httpx

    from app import db, knowledge, main
    calls = {"n": 0}
    ask = main.brain.ask_json

    def counted(system, user):
        for attempt in range(5):
            calls["n"] += 1
            try:
                return ask(system, user)
            except httpx.HTTPStatusError as e:
                if e.response.status_code != 429 or attempt == 4:
                    raise
                time.sleep(min(float(e.response.headers.get("retry-after") or 10), 90))
    main.brain.ask_json = counted

    # An even spread over the set (English, Hinglish, Hindi), food questions only.
    food = [c for c in CASES if not c.get("none")]
    picked = food[::max(1, len(food) // n)][:n]
    results, bad = [], 0
    for i, c in enumerate(picked):
        sid, lang = f"tel:+91911100{i:04d}", c.get("lang", "en")
        main.save_profile(main.FirstRun(sid=sid, name="Meera", lang=lang, days=45, birth="operation",
                                        first_baby=True, feeding="breast_only", problems=who(c)["problems"],
                                        consent={"remember": True, "tell_mood": True}))
        diet = who(c)["habits"].get("diet")
        if diet in ("veg", "egg", "nonveg"):    # as the food plan saves her habits (it has no vegan choice yet)
            db.set_profile(sid, {**db.profile(sid), "habits": {"diet": diet, "staple": "both"}})
        main.session(sid)["lang"] = lang
        r = main.handle(sid, c["q"])
        say, src = r.get("say") or "", (r.get("source") or {}).get("name", "")
        facts = knowledge.facts_for(knowledge.view(db.profile(sid), db.mother(sid)), c["q"])
        why = []
        if r["kind"] not in ("general", "card"):     # a card is fine: its text and source are fixed and checked
            why.append(f"kind {r['kind']}")
        if re.search(r"\d", say.split("\n")[0].replace("B12", "")) and r["kind"] == "general":
            why.append("a number in the answer")
        if BRANDS.search(say):
            why.append("a brand name")
        if lang == "hi" and not re.search(r"[ऀ-ॿ]", say):
            why.append("not in Hindi")
        if lang == "en" and re.search(r"[ऀ-ॿ]", say):
            why.append("Devanagari in an English answer")
        if facts and r["kind"] == "general" and not any(o in src for o in knowledge.orgs(facts)):
            why.append(f"source line without its bodies: {src!r}")
        if c.get("say_any") and lang == "en" and r["kind"] == "general" and not any(w.lower() in say.lower() for w in c["say_any"]):
            why.append(f"says none of {c['say_any']}")
        bad += bool(why)
        results.append({"q": c["q"], "kind": r["kind"], "say": say, "source": src,
                        "facts": [f["id"] for f in facts], "problems": why})
        print(f"{'FAIL' if why else 'ok  '}  {c['q']}{'  (card ' + r['card'] + ')' if r.get('card') else ''}\n      {say}\n      [{src}]{'  ' + '; '.join(why) if why else ''}",
              flush=True)
        main.forget(sid)
    out = Path(tempfile.gettempdir()) / "sakhi_nutrition_live.json"
    out.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(picked) - bad}/{len(picked)} answers pass; {calls['n']} model calls; details in {out}")
    return not bad


if __name__ == "__main__":
    if "--live" in sys.argv:
        ok = live(int(sys.argv[sys.argv.index("--live") + 1]))
    else:
        ok = offline()
    sys.exit(0 if ok else 1)
