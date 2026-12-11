"""For her: the tips in personal.json that fit her first-run answers and her day, with her baby's name and birth
weight filled in. Chosen in code; the words are the file's, never a model's. Ghar shows them as "For you"; Sakhi's
greeting asks one tip's check-in question a day."""

import json
from pathlib import Path

TIPS = json.loads((Path(__file__).parent / "personal.json").read_text(encoding="utf-8"))["tips"]


def fits(rule, p, b):
    """Her own answers match the tip's "if"."""
    problems = set(p.get("problems") or [])
    kg = (b or {}).get("birth_kg")
    return all({
        "problem": lambda v: v in problems,
        "problem_any": lambda v: bool(problems & set(v)),
        "birth": lambda v: p.get("birth") == v,
        "feeding": lambda v: p.get("feeding") == v,
        "feeding_any": lambda v: p.get("feeding") in v,   # null in the list: she hasn't said
        "first_baby": lambda v: bool(p.get("first_baby")) == v,
        "birth_kg": lambda v: bool(kg) == v,
        "small_baby": lambda v: (bool(kg) and kg < 2.5) == v,   # WHO: under 2.5 kg at birth
    }[k](v) for k, v in rule.items())


def names(b):
    """The baby's name in each form the tips use, or "your baby" / "बच्चा" when she gave none."""
    n, girl = (b or {}).get("name"), (b or {}).get("sex") == "girl"
    kg = (b or {}).get("birth_kg")
    return {"en": {"baby": n or "your baby", "Baby": n or "Your baby", "babys": f"{n}'s" if n else "your baby's",
                   "Babys": f"{n}'s" if n else "Your baby's", "kg": f"{kg:g}" if kg else ""},
            "hi": {"baby": n or "बच्चा", "baby_ko": f"{n} को" if n else "बच्चे को",
                   "baby_ka": f"{n} का" if n else "बच्चे का", "raha": "रही" if girl else "रहा",
                   "kg": f"{kg:g}" if kg else ""}}


def for_her(p, b, day):
    """Her tips for today, most important first: [{id, title, title_hi, say, say_hi, ask?, ask_hi?, source, url}]."""
    if not p or day is None:
        return []
    fill = names(b)
    out = []
    for t in TIPS:
        lo, hi = t["days"]
        if lo <= day <= hi and fits(t["if"], p, b):
            tip = {"id": t["id"], "source": t["source"], "url": t["url"]}
            for key in ("title", "say", "ask"):
                if key in t:
                    tip[key] = t[key].format(**fill["en"])
                    tip[key + "_hi"] = t[key + "_hi"].format(**fill["hi"])
            out.append(tip)
    return out


def check_in(p, b, day):
    """Today's one question about her own condition (a different one each day), or None."""
    asks = [t for t in for_her(p, b, day) if "ask" in t]
    return asks[day % len(asks)] if asks else None


if __name__ == "__main__":
    for t in TIPS:
        assert t["url"].startswith("https://") and t["quote"] and t["source"], t["id"]
        assert ("ask" in t) == ("ask_hi" in t), t["id"]
    p = {"birth": "operation", "problems": ["bp"], "first_baby": True, "feeding": "breast_only"}
    tips = for_her(p, {"name": "Aarav", "sex": "boy", "birth_kg": 2.2}, 5)
    ids = [t["id"] for t in tips]
    assert ids[:3] == ["bp_watch", "csection_wound", "small_baby"], ids
    assert "Aarav" in tips[2]["title"] and "आरव" not in tips[2]["title_hi"] and "Aarav को" in tips[2]["title_hi"]
    assert "2.2 kg" in next(t for t in tips if t["id"] == "weight")["say"]
    assert for_her({"birth": "normal", "first_baby": False}, None, 50) == []
    assert check_in(p, None, 5)["ask"]
    print(f"personal ok, {len(TIPS)} tips")
