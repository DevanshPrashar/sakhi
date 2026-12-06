"""Her day of food: seven small meals, made in code from a fixed, sourced list (meals.json), never by a model.

Small meals every 2-3 hours, each pairing grains with protein, keep a feeding mother's energy steady (no sudden
weakness or sugar dip). Personal by rules: what she eats (veg / egg / non-veg, roti / rice), and her first-run
answers (low blood -> iron first; sugar -> no sweet foods; BP, operation, breastfeeding -> a note each).
The meals rotate by her day, so the plan changes daily but is the same all day.
"""

import json
from pathlib import Path

DATA = json.loads((Path(__file__).parent / "meals.json").read_text(encoding="utf-8"))
SLOTS = DATA["slots"]
NOTES = DATA["notes"]
DIETS = ("veg", "egg", "nonveg")       # each includes the ones before it: egg eats veg too
STAPLES = ("roti", "rice", "both")


def allowed(option, habits, problems):
    if DIETS.index(option["diet"]) > DIETS.index(habits["diet"]):
        return False
    if option["staple"] != "any" and habits["staple"] not in (option["staple"], "both"):
        return False
    return not ("sugar" in problems and option.get("sweet"))


def plan(habits, profile, day):
    """{slots: [{id, hour, time, time_hi, title, title_hi, meal: {id, en, hi, tags}}], notes: [{en, hi}]}."""
    profile = profile or {}
    problems = profile.get("problems") or []
    slots = []
    for i, slot in enumerate(SLOTS):
        options = [o for o in slot["options"] if allowed(o, habits, problems)]
        if "low_blood" in problems:          # iron first, when she has low blood
            options = [o for o in options if "iron" in o["tags"]] or options
        meal = options[(day + i) % len(options)]
        slots.append({k: slot[k] for k in ("id", "hour", "time", "time_hi", "title", "title_hi")} |
                     {"meal": {k: meal[k] for k in ("id", "en", "hi", "tags")}})
    keys = ["always"]
    if profile.get("feeding") == "breast_only":
        keys.append("breast_only")
    keys += [p for p in ("low_blood", "sugar", "bp") if p in problems]
    if profile.get("birth") == "operation":
        keys.append("operation")
    return {"slots": slots, "notes": [NOTES[k] for k in keys]}
