"""Her day of food: seven small meals, made in code from a fixed, sourced list (meals.json), never by a model.

Small meals every 2-3 hours, each pairing grains with protein, keep a feeding mother's energy steady (no sudden
weakness or sugar dip). Personal by rules: what she eats (veg / egg / non-veg, roti / rice), and her first-run
answers (low blood -> iron first; sugar -> no sweet foods; BP, operation, breastfeeding -> a note each), and what
she has in her kitchen (habits["have"], told to Sakhi in Talk): only meals she can make from it, where there are any.
Each meal offers CHOICES options ("this, or that"). They rotate by her day, so the plan changes daily but is the
same all day; "Change" (shift + 1) moves every meal on to its next choices.
"""

import json
import zlib
from pathlib import Path

DATA = json.loads((Path(__file__).parent / "meals.json").read_text(encoding="utf-8"))
SLOTS = DATA["slots"]
NOTES = DATA["notes"]
DIETS = ("veg", "egg", "nonveg")       # each includes the ones before it: egg eats veg too
STAPLES = ("roti", "rice", "both")
CHOICES = 2
# What she has at home (8 Dec): Sakhi asks in Talk and keeps it in habits["have"]; the plan is then made from it.
KITCHEN = DATA["kitchen"]
# Her own items (typed in the planner, habits["extra"]: [{name, group, as}]): "as" is the kitchen id the model filed
# it under; when it could not say, the section's own food stands in where there is one.
GROUP_FOOD = {"veg": "vegetables", "fruit": "fruit", "dals": "dal"}
IMPLIES = {"moong": {"dal"}, "greens": {"vegetables"}, "potato": {"vegetables"}, "banana": {"fruit"}, "apple": {"fruit"}}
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


def pantry():
    """The kitchen list for the planner's form, by group: [{id, en, hi, items: [{id, en, hi, diet?}]}]."""
    return [g | {"items": [{"id": k, "en": v["en"], "hi": v["hi"]} | ({"diet": v["diet"]} if "diet" in v else {})
                           for k, v in KITCHEN.items() if v["group"] == g["id"]]} for g in DATA["kitchen_groups"]]


def stocked(have, extra=None):
    """Her kitchen as a set of meals.json "kitchen" ids, with what each one also is (moong is a dal, palak a
    vegetable, a banana a fruit), her own items counted as what they were filed under. Unknown ids are dropped:
    only the list's own words reach a plan."""
    got = {k for k in list(have or []) + [e.get("as") for e in extra or []] if k in KITCHEN}
    for k, also in IMPLIES.items():
        if k in got:
            got |= also
    return got


def can_make(option, have):
    """Every group of the meal's needs is in her kitchen ("dal|chana": either)."""
    return all(set(g.split("|")) & have for g in option.get("needs", []))


def from_kitchen(options, have):
    """The meals she can make from her kitchen; if none, the ones she is closest to; if nothing fits at all, all."""
    if not have:
        return options
    ok = [o for o in options if can_make(o, have)]
    if ok:
        return ok
    near = lambda o: sum(bool(set(g.split("|")) & have) for g in o.get("needs", []))   # noqa: E731
    best = max(map(near, options))
    return [o for o in options if near(o) == best] if best else options


def allowed(option, habits, problems):
    if DIETS.index(option["diet"]) > DIETS.index(habits["diet"]):
        return False
    if option["staple"] != "any" and habits["staple"] not in (option["staple"], "both"):
        return False
    return not ("sugar" in problems and option.get("sweet"))


# A meal's own page (8 Dec): which slot it is in, what it gives (one sourced line per mark), what of her kitchen it
# uses, and her own recovery note. TIP_FOR: which of her notes speaks to which mark first.
GIVES = DATA["gives"]
TIP_FOR = {"operation": "protein", "low_blood": "iron", "bleeding": "iron", "tear": "vitamins"}   # sugar, bp: on the plan


def uses(option, habits):
    """The things in her kitchen this meal is made from, as she named them (her own items by their own names)."""
    have, out = habits.get("have") or [], []
    for g in option.get("needs", []):
        alts = set(g.split("|"))
        out += [{"en": KITCHEN[k]["en"], "hi": KITCHEN[k]["hi"]} for k in have
                if k in KITCHEN and (k in alts or IMPLIES.get(k, set()) & alts)]
        out += [{"en": e["name"], "hi": e["name"]} for e in habits.get("extra") or []
                if e.get("as") in alts or IMPLIES.get(e.get("as"), set()) & alts]
    seen = set()
    return [x for x in out if not (x["en"] in seen or seen.add(x["en"]))]


TIPS = DATA["tips"]


def tip_for(option, slot_id, problems, profile):
    """Sakhi's tip for one meal ({en, hi, fact}): a tip written for this meal if there is one; otherwise one of its
    meal time's tips or her own note where it speaks to this meal, chosen by the meal's id, so breakfast, lunch and
    dinner (and the two choices of each) don't all say the same thing. Never a tip the meal's `gives` already says."""
    said = {GIVES[t]["fact"] for t in option["tags"] if t in GIVES}
    own = [t for t in TIPS if option["id"] in t["meals"] and t["fact"] not in said]
    if own:
        return own[0]
    keys = [p for p in ("operation", "low_blood", "bleeding", "tear") if p in problems or
            (p == "operation" and profile.get("birth") == "operation")]
    pool = [NOTES[k] for k in keys if TIP_FOR[k] in option["tags"]]
    pool += [t for t in TIPS if slot_id in t["slots"] and t["fact"] not in said]
    return pool[zlib.crc32(option["id"].encode()) % len(pool)] if pool else NOTES["always"]


def page(meal_id, habits, profile, sources):
    """{id, en, hi, slot: {id, title, title_hi, time, time_hi}, tags, gives: [{tag, en, hi, source}], uses, tip, other}
    for one meal of the plan, or None. `sources(fact_id)` gives [{name, url}] for a nutrition.json fact."""
    for slot in SLOTS:
        option = next((o for o in slot["options"] if o["id"] == meal_id), None)
        if option:
            break
    else:
        return None
    profile = profile or {}
    problems = profile.get("problems") or []
    at = hours(habits.get("times"))
    clock = {"time": label(at[slot["id"]])[0], "time_hi": label(at[slot["id"]])[1]} if slot["id"] in at else \
        {"time": slot["time"], "time_hi": slot["time_hi"]}
    tip = tip_for(option, slot["id"], problems, profile)
    return {"id": option["id"], "name": option["name"], "name_hi": option["name_hi"], "en": option["en"], "hi": option["hi"], "tags": option["tags"],
            "slot": {"id": slot["id"], "title": slot["title"], "title_hi": slot["title_hi"]} | clock,
            "gives": [{"tag": t, "en": GIVES[t]["en"], "hi": GIVES[t]["hi"], "source": sources(GIVES[t]["fact"])}
                      for t in ("energy", "protein", "iron", "calcium", "vitamins") if t in option["tags"]],
            "uses": uses(option, habits),
            "tip": {"en": tip["en"], "hi": tip["hi"], "source": sources(tip["fact"]) if "fact" in tip else []}}


def plan(habits, profile, day, shift=0):
    """{slots: [{id, hour, time, time_hi, title, title_hi, options: [{id, en, hi, tags}]}], notes: [{en, hi}]}."""
    profile = profile or {}
    problems = profile.get("problems") or []
    slots = []
    at = hours(habits.get("times"))
    have = stocked(habits.get("have"), habits.get("extra"))
    for i, slot in enumerate(SLOTS):
        options = [o for o in slot["options"] if allowed(o, habits, problems)]
        options = from_kitchen(options, have)
        if {"low_blood", "bleeding"} & set(problems):   # iron first: low blood, or blood lost at delivery
            options = [o for o in options if "iron" in o["tags"]] or options
        n = len(options)
        start = (day + i + shift * (CHOICES if n > CHOICES else 1)) % n   # a change shows new choices where there are any
        picked = [options[(start + j) % n] for j in range(min(CHOICES, n))]
        clock = {"hour": at[slot["id"]], "time": label(at[slot["id"]])[0], "time_hi": label(at[slot["id"]])[1]}             if slot["id"] in at else {}
        slots.append({k: slot[k] for k in ("id", "hour", "time", "time_hi", "title", "title_hi")} | clock |
                     {"options": [{k: o[k] for k in ("id", "name", "name_hi", "en", "hi", "tags")} for o in picked],
                      "home": bool(have) and all(can_make(o, have) for o in picked)})
    keys = ["always"]
    if profile.get("feeding") == "breast_only":
        keys.append("breast_only")
    keys += [p for p in ("low_blood", "bleeding", "sugar", "bp", "tear") if p in problems]
    if profile.get("birth") == "operation":
        keys.append("operation")
    kitchen = [{"id": k, "en": KITCHEN[k]["en"], "hi": KITCHEN[k]["hi"]} for k in KITCHEN if k in (habits.get("have") or [])]
    kitchen += [{"id": "own:" + e["name"], "en": e["name"], "hi": e["name"], "own": True} for e in habits.get("extra") or []]
    return {"slots": slots, "notes": [NOTES[k] for k in keys], "kitchen": kitchen}
