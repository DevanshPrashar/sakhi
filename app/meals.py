"""Her day of food: seven small meals, made in code from a fixed, sourced list (meals.json), never by a model.

Small meals every 2-3 hours, each pairing grains with protein, keep a feeding mother's energy steady (no sudden
weakness or sugar dip). Personal by rules: what she eats (veg / egg / non-veg, roti / rice), and her first-run
answers (low blood -> iron first; sugar -> no sweet foods; BP, operation, breastfeeding -> a note each).
Each meal offers CHOICES options ("this, or that"). They rotate by her day, so the plan changes daily but is the
same all day; "Change" (shift + 1) moves every meal on to its next choices.
"""

import json
from pathlib import Path

DATA = json.loads((Path(__file__).parent / "meals.json").read_text(encoding="utf-8"))
SLOTS = DATA["slots"]
NOTES = DATA["notes"]
DIETS = ("veg", "egg", "nonveg")       # each includes the ones before it: egg eats veg too
STAPLES = ("roti", "rice", "both")
CHOICES = 2
# Her own meal times: she picks breakfast, lunch and dinner (hours, 24 h); the small meals sit between them.
ASKED = {"breakfast": range(7, 11), "lunch": range(12, 16), "dinner": range(19, 23)}
DEFAULT_TIMES = {"breakfast": 8, "lunch": 13, "dinner": 20}


def label(h):
    """8 -> ("8 am", "सुबह 8 बजे"): one clock time, in both languages."""
    n = h % 12 or 12
    part = "सुबह" if h < 12 else "दोपहर" if h < 16 else "शाम" if h < 19 else "रात"
    return f"{n} {'am' if h < 12 else 'pm'}", f"{part} {n} बजे"


def hours(times):
    """Every meal's hour from her three: on waking 2 h before breakfast, the snacks halfway between meals.
    The night snack keeps its place: it goes with night feeds, not a clock."""
    b, l, d = (times or DEFAULT_TIMES)["breakfast"], (times or DEFAULT_TIMES)["lunch"], (times or DEFAULT_TIMES)["dinner"]
    return {"early": b - 2, "breakfast": b, "mid": (b + l) // 2, "lunch": l, "evening": (l + d) // 2, "dinner": d}


def time_choices():
    return {k: [{"h": h, "en": label(h)[0], "hi": label(h)[1]} for h in r] for k, r in ASKED.items()}


def allowed(option, habits, problems):
    if DIETS.index(option["diet"]) > DIETS.index(habits["diet"]):
        return False
    if option["staple"] != "any" and habits["staple"] not in (option["staple"], "both"):
        return False
    return not ("sugar" in problems and option.get("sweet"))


def plan(habits, profile, day, shift=0):
    """{slots: [{id, hour, time, time_hi, title, title_hi, options: [{id, en, hi, tags}]}], notes: [{en, hi}]}."""
    profile = profile or {}
    problems = profile.get("problems") or []
    slots = []
    at = hours(habits.get("times"))
    for i, slot in enumerate(SLOTS):
        options = [o for o in slot["options"] if allowed(o, habits, problems)]
        if {"low_blood", "bleeding"} & set(problems):   # iron first: low blood, or blood lost at delivery
            options = [o for o in options if "iron" in o["tags"]] or options
        n = len(options)
        start = (day + i + shift * (CHOICES if n > CHOICES else 1)) % n   # a change shows new choices where there are any
        picked = [options[(start + j) % n] for j in range(min(CHOICES, n))]
        clock = {"hour": at[slot["id"]], "time": label(at[slot["id"]])[0], "time_hi": label(at[slot["id"]])[1]}             if slot["id"] in at else {}
        slots.append({k: slot[k] for k in ("id", "hour", "time", "time_hi", "title", "title_hi")} | clock |
                     {"options": [{k: o[k] for k in ("id", "en", "hi", "tags")} for o in picked]})
    keys = ["always"]
    if profile.get("feeding") == "breast_only":
        keys.append("breast_only")
    keys += [p for p in ("low_blood", "bleeding", "sugar", "bp", "tear") if p in problems]
    if profile.get("birth") == "operation":
        keys.append("operation")
    return {"slots": slots, "notes": [NOTES[k] for k in keys]}
