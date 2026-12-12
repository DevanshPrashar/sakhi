"""What she needs to eat a day, in calories: worked out in code by the WHO method, never by a model (12 Dec, Divya).

FAO/WHO/UNU, Human Energy Requirements (2004): her basal energy from her weight and age (Schofield, Table 5.2), times
how active her day is (physical activity level, PAL, Table 5.1: sedentary or light 1.53, active or moderately active
1.76, vigorous 2.25), plus the extra for making milk (chapter 7: 505 kcal a day for the first six months, 460 after).

A floor of 1,800 kcal while breastfeeding: below it milk can drop (Academy of Nutrition and Dietetics). This is
"enough to eat", never a weight-loss target: none is given here.
"""

PAL = {"light": 1.53, "moderate": 1.76, "vigorous": 2.25}   # FAO/WHO/UNU 2004, Table 5.1 (typical value of each range)
OLD = {"home": "light", "active": "moderate"}                # the values saved before 12 Dec
REF_KG = 55                                                  # weight not told: ICMR-NIN's reference Indian woman
EXTRA = ((183, 505), (366, 460))                             # FAO/WHO/UNU 2004 ch. 7: 0-6 months, 6-12 months
FEEDS_MILK = ("breast_only", "expressed", "formula_too")
FLOOR = 1800
LEVEL = {"light": ("Mostly resting or sitting", "ज़्यादातर आराम या बैठे रहना"),
         "moderate": ("On your feet a fair bit", "काफ़ी देर चलना-फिरना"),
         "vigorous": ("Very active", "बहुत ज़्यादा मेहनत")}
SOURCES = [{"name": "FAO/WHO/UNU 2004", "url": "https://www.fao.org/4/y5686e/y5686e07.htm"},
           {"name": "FAO/WHO/UNU: lactation", "url": "https://www.fao.org/4/y5686e/y5686e0b.htm"}]


def bmr(kg, age):
    """FAO/WHO/UNU 2004, Table 5.2 (Schofield), women: kcal/day at rest from weight. Age unknown counts as 18-30."""
    if age and age < 18:
        return 13.384 * kg + 692.6
    return 8.126 * kg + 845.6 if age and age >= 30 else 14.818 * kg + 486.6


def level_of(p):
    a = OLD.get(p.get("activity"), p.get("activity"))
    return a if a in PAL else None


def need(p, day):
    """{kcal, base, rest, extra, own, level, how_en, how_hi, sources} for her profile (weight, age, activity, feeding)
    and baby-day. own: her own weight was used (else the reference 55 kg). level: None until she has said."""
    kg, age = p.get("weight"), p.get("age")
    own = bool(kg and 30 <= kg <= 150)
    kg = kg if own else REF_KG
    level = level_of(p)
    pal = PAL[level or "light"]
    rest = bmr(kg, age)
    base = rest * pal
    extra = next((x for upto, x in EXTRA if day is not None and day < upto), 0) if p.get("feeding") in FEEDS_MILK else 0
    kcal = max(base + extra, FLOOR) if extra else base
    r10 = lambda x: int(round(x / 10) * 10)   # noqa: E731
    kcal, base, rest = r10(kcal), r10(base), r10(rest)
    who_en = f"{kg:g} kg" + (f", {age} years" if age else "")
    who_hi = f"{kg:g} किलो" + (f", {age} साल" if age else "")
    lv_en, lv_hi = LEVEL[level or "light"]
    how_en = (f"At rest your body uses about {rest:,} calories a day (WHO formula, {who_en}). {lv_en}: × {pal} = "
              f"{base:,}." + (f" Plus {extra} for making milk." if extra else "") + (f" At least {FLOOR:,} while you feed."
                                                                                    if extra and kcal == FLOOR else ""))
    how_hi = (f"आराम में आपका शरीर रोज़ लगभग {rest:,} कैलोरी लेता है (WHO का तरीका, {who_hi})। {lv_hi}: × {pal} = "
              f"{base:,}।" + (f" और दूध बनाने के लिए {extra}।" if extra else "") + (f" दूध पिलाते हुए कम से कम {FLOOR:,}।"
                                                                                  if extra and kcal == FLOOR else ""))
    return {"kcal": kcal, "base": base, "rest": rest, "extra": extra, "own": own, "level": level,
            "how_en": how_en, "how_hi": how_hi, "sources": SOURCES}


# Protein, iron and calcium a day (ICMR-NIN 2020). Protein: 0.83 g per kg (RDA, Table 2a) plus 16.9 g while feeding in
# the first six months, 13.2 g after. Calcium: 1,200 mg while breastfeeding (EAR 800 + 200 for milk, +10%), else 1,000.
# shortcut: iron is the brief note's RDA for women (29 mg, Table 4); ICMR-NIN's lactation figure wasn't in a source
# we could open; replace it when the full report's iron chapter is read.
PROTEIN_PER_KG = 0.83
PROTEIN_EXTRA = ((183, 16.9), (366, 13.2))
NUTR_SOURCES = [{"name": "ICMR-NIN 2020", "url": "https://www.nin.res.in/rdabook/brief_note.pdf"}]


def nutrient_need(p, day):
    """{protein_g, iron_mg, calcium_mg} a day for her weight and feeding."""
    kg = p.get("weight") if p.get("weight") and 30 <= p["weight"] <= 150 else REF_KG
    milk = p.get("feeding") in FEEDS_MILK and day is not None and day < 366
    extra = next((x for upto, x in PROTEIN_EXTRA if day is not None and day < upto), 0) if milk else 0
    return {"protein_g": round(PROTEIN_PER_KG * kg + extra), "iron_mg": 29, "calcium_mg": 1200 if milk else 1000}


if __name__ == "__main__":
    # The WHO method by hand: 60 kg, 28 years, mostly resting, feeding in the first six months
    w = need({"weight": 60, "age": 28, "activity": "light", "feeding": "breast_only"}, 10)
    assert w["kcal"] == round(((14.818 * 60 + 486.6) * 1.53 + 505) / 10) * 10 == 2610, w
    assert need({"weight": 60, "age": 34, "activity": "moderate", "feeding": "breast_only"}, 200)["kcal"] == \
        round(((8.126 * 60 + 845.6) * 1.76 + 460) / 10) * 10
    assert need({"weight": 60, "age": 28, "activity": "active", "feeding": "breast_only"}, 10)["level"] == "moderate"  # old value
    assert need({"weight": 60, "age": 28, "feeding": "mostly_formula"}, 10)["extra"] == 0
    assert need({"weight": 40, "age": 25, "feeding": "breast_only"}, 10)["kcal"] >= FLOOR
    assert not need({}, 10)["own"] and need({}, 10)["level"] is None
    assert nutrient_need({"weight": 60, "feeding": "breast_only"}, 10) == {"protein_g": 67, "iron_mg": 29, "calcium_mg": 1200}
    assert nutrient_need({"feeding": "mostly_formula"}, 10)["calcium_mg"] == 1000
    print("energy ok", w["kcal"])
