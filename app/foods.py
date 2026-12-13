"""What she ate, read in code: "do roti aur ek katori dal khayi", "I had 150 g bhindi", "मैंने दो रोटी खाई".

Each dish is in foods.json (INDB / IFCT 2017 / USDA, every value checked by scripts/build_foods.py). An amount is
grams or ml, a measure (katori, glass, cup, spoon, plate) or a count of something countable (a roti, an idli).
Calories are worked out here, never by a model. Every number is "about": a katori is ICMR-NIN's 150 ml and cooked
food is taken as about 1 g per ml.
"""

import json
import re
from pathlib import Path

from .safety import plain

DATA = json.loads((Path(__file__).parent / "foods.json").read_text(encoding="utf-8"))
FOODS, MEASURES = {f["id"]: f for f in DATA["foods"]}, DATA["measures"]
MEAL_LOGS = json.loads((Path(__file__).parent / "meal_logs.json").read_text(encoding="utf-8"))["meals"]
NUTR = ("protein_g", "iron_mg", "calcium_mg")

D = r"ऀ-ॿ"
B, E = rf"(?<![\w{D}])", rf"(?![\w{D}])"   # word edges that work for Devanagari too (its vowel signs aren't \w)


def words(alts):
    return re.compile(B + "(" + "|".join(sorted(alts, key=len, reverse=True)) + ")" + E, re.I)


# Every way she names a dish, longest first, so "aloo paratha" wins over "paratha" and "aloo".
ALIAS = {plain(w).lower(): f["id"] for f in DATA["foods"] for w in f["words"]}
DISH = words(re.escape(w).replace(r"\ ", r"\s+") for w in ALIAS)

WATER = words([r"paa?ni", "water", "पानी"])
SABZI = words(["sabzi", "sabji", "subzi", "sabjee", "vegetables?", "veggies", "सब्जी", "सब्जियां"])

NUM = {"half": .5, "aadha": .5, "aadhi": .5, "adha": .5, "adhi": .5, "आधा": .5, "आधी": .5,
       "a": 1, "an": 1, "one": 1, "ek": 1, "एक": 1, "two": 2, "do": 2, "दो": 2, "three": 3, "teen": 3, "तीन": 3,
       "four": 4, "char": 4, "chaar": 4, "चार": 4, "five": 5, "paanch": 5, "panch": 5, "पांच": 5,
       "six": 6, "chhe": 6, "chhah": 6, "छह": 6, "seven": 7, "saat": 7, "सात": 7, "eight": 8, "aath": 8, "आठ": 8,
       "nine": 9, "nau": 9, "नौ": 9, "ten": 10, "das": 10, "दस": 10, "dedh": 1.5, "dhed": 1.5, "डेढ": 1.5,
       "dhai": 2.5, "dhaai": 2.5, "ढाई": 2.5, "sava": 1.25, "सवा": 1.25}
NUMBER = re.compile(B + r"(\d+(?:\.\d+)?|½|" + "|".join(sorted(map(re.escape, (plain(k) for k in NUM)), key=len,
                                                                   reverse=True)) + ")" + E, re.I)
GRAMS = re.compile(r"(\d+(?:\.\d+)?)\s*(g|gm|gms|grams?|gram|ग्राम|ml|milli\w*|एमएल)" + E, re.I)
MEASURE = [   # (pattern, measure); a size word first
    (words(["badi katori", "bada katora", "big bowl", "large bowl", "बड़ी कटोरी", "बडी कटोरी"]), "big_katori"),
    (words(["choti katori", "chhoti katori", "small bowl", "छोटी कटोरी"]), "small_katori"),
    (words(["katori", "katoris", "katora", "bowls?", "कटोरी", "कटोरा"]), "katori"),
    (words(["plates?", "thali", "प्लेट", "थाली"]), "plate"),
    (words(["glass", "glasses", "gilas", "गिलास", "ग्लास"]), "glass"),
    (words(["cups?", "kap", "कप"]), "cup"),
    (words(["tablespoons?", "tbsp", "bada chammach", "बड़ा चम्मच", "बडा चम्मच"]), "tbsp"),
    (words(["teaspoons?", "tsp", "spoons?", "chammach", "chamach", "चम्मच"]), "tsp"),
    (words(["thoda", "thodi", "thora", "a little", "थोड़ा", "थोडा", "थोड़ी", "थोडी"]), "small_katori"),
]
SPLIT = re.compile(B + r"(and|aur|or|plus|with|saath|sath|ke\s+saath|ke\s+sath|और|के\s+साथ|साथ)" + E + r"|[,+&।]", re.I)

# Words before the news, not part of it: "I just want to tell you that", "let me tell you", "I wanted to say" (13 Dec)
LEAD_IN = re.compile(r"\b(i\s+)?(just\s+)?(want(ed)?\s+to\s+(tell|say|share|let\s+you\s+know)|let\s+me\s+tell)(\s+you)?(\s+that)?\b",
                     re.I)

# She says she ate or drank it, plainly: past tense, not a question or a plan.
EAT = re.compile(B + r"(ate|eaten|had|have\s+had|drank|drunk|finished|having|eating|drinking|kha\s*rahi|kha\s*raha|"
                 r"pi\s*rahi|pee\s*rahi|खा\s*रही|पी\s*रही|kha\s*(liya|li|lia|li\s*hai|liya\s*hai)|"
                 r"khaa?y[ai]e?|khaa?ye|khaa?i|khai|pi\s*(liya|li|lia)|piya|piyaa?|pee\s*(liya|li)|"
                 r"खाया|खाई|खाए|खाये|खा\s*(लिया|ली|लिए)|पिया|पी\s*(लिया|ली))" + E, re.I)
# "had" and "finished" count only with a dish we know ("I had fever" is not food); these say eating on their own.
ATE = re.compile(B + r"(ate|eaten|drank|kha\s*(liya|li|lia)|khaa?y[ai]e?|khaa?ye|piya|खाया|खाई|खाए|खाये|खा\s*(लिया|ली)|"
                 r"पिया)" + E, re.I)
NOT_EATEN = re.compile(B + r"(should|can\s+i|could\s+i|shall|will|want|kya|kyun|kab|chahiye|khaun|khau|khaaun|"
                       r"kha\s*sakti|kha\s*sakte|not|didn'?t|never|nahi|nahin|nai|na|mat|kitni|kitna|how\s+many|"
                       r"क्या|चाहिए|खाऊं|खाऊँ|खा\s*सकती|नहीं|नही|मत|कितनी|कितना)" + E + r"|\?", re.I)


def amount(seg):
    """(number or None, measure or None, grams said or None) in one piece of her words."""
    g = GRAMS.search(seg)
    if g:
        return None, None, float(g.group(1))
    n = NUMBER.search(seg)
    num = None
    if n:
        t = n.group(1).lower()
        num = .5 if t == "½" else float(t) if t[0].isdigit() else NUM.get(t) or NUM[next(k for k in NUM if plain(k) == t)]
    measure = next((m for pattern, m in MEASURE if pattern.search(seg)), None)
    return num, measure, None


def item(fid, num, measure, grams):
    """One logged dish: {id, en, hi, qty, measure, g, kcal, assumed}. kcal None when only grams can count it."""
    f = FOODS[fid]
    assumed = num is None and grams is None   # "dal khayi": one of her usual measure, and Sakhi says so
    qty = 1.0 if num is None else num
    if grams is not None:
        g, measure, qty = grams, "g", grams
    elif measure:
        g = qty * MEASURES[measure]
    elif f["measure"] == "g" or (assumed and f["group"] == "nut"):   # "badam khaye": how many? (one would mislead)
        return {"id": fid, "en": f["en"], "hi": f["hi"], "qty": qty, "measure": f["measure"], "g": None,
                "kcal": None, "assumed": assumed, **{k: None for k in NUTR}}
    elif f["measure"] == "piece":
        g, measure = qty * f["unit"]["g"], "piece"
    else:
        measure = f["measure"]
        g = qty * MEASURES[measure]
    return {"id": fid, "en": f["en"], "hi": f["hi"], "qty": qty, "measure": measure, "g": round(g),
            "kcal": round(g * f["kcal100"] / 100), "assumed": assumed, **nutrients(fid, g)}


def nutrients(fid, g):
    """Protein (g), iron and calcium (mg) in g grams of a dish, from its table's values per 100 g."""
    per = FOODS[fid]["per100"]
    return {k: round(g * per[k] / 100, 1) for k in NUTR} if g else {k: None for k in NUTR}


def meal_items(meal_id):
    """A plan meal as logged dishes (meal_logs.json); [] for one we can't count, None for an unknown meal."""
    parts = MEAL_LOGS.get(meal_id)
    if parts is None:
        return None
    return [item(fid, None, None, qty) if measure == "g" else item(fid, qty, measure, None)
            for fid, qty, *rest in parts for measure in [rest[0] if rest else None]]


# Laddoos and sweets INDB doesn't have: never counted as a plain laddoo (gond laddoo is far richer).
ODD = words(["gond", "panjiri", "pinni", "dink", "dry fruit", "dryfruit", "methi laddu", "methi laddoo", "गोंद",
             "पंजीरी", "पिन्नी", "ड्राई फ्रूट", "मेथी के लड्डू"])
FATS = {"ghee", "butter", "oil"}
# Foods we have no sourced numbers for yet, but plainly food: "I had a large pizza" is named as not counted, never
# chatted past (13 Dec: "Sounds tasty, hope you enjoyed it!" and nothing logged). "I had fever" stays not food.
FOODISH = words(["burger", "sandwich", "noodles", "maggi", "momos", "pasta", "chips", "samosa", "kachori",
                 "pakora", "pakode", "cake", "pastry", "biscuit", "biscuits", "cookies", "chocolate", "ice cream",
                 "biryani", "pav bhaji", "vada pav", "chole bhature", "frankie", "roll", "fries", "cold drink",
                 "soft drink", "juice", "chutney", "pickle", "achar", "बर्गर", "समोसा",
                 "बिरयानी", "केक", "चॉकलेट", "मैगी", "चटनी", "अचार"])
# "a few veggies in it", "a pinch of coriander": too little to count, and not worth a question
FEW = words(["few", "a few", "little", "a little", "bit", "a bit", "pinch", "handful", "some", "thoda", "thodi", "thode",
             "थोड़ा", "थोड़ी", "थोड़े", "थोडा", "थोडी", "थोडे"])
WITH = re.compile(r"with|saath|sath|ke\s+saath|ke\s+sath|के\s+साथ|साथ", re.I)
# Words around a dish's name that aren't the dish ("so I just had one laddu" → "laddu")
FILLER = set("""i im i'm me my we so just also too then and but like some little more about around approx approximately
of the a an it its it's that this today now already bhi maine mai main mujhe humne ne toh to aaj abhi wala wali wale ka ki
ke se mein bas thoda thodi had have has eaten ate drank khaya khayi khaye khaa khai piya liya li lia kha pi""".split())
NOT_FOOD = re.compile(B + r"(pain|fever|discomfort|dard|bukhar|time|rest|sleep|nap|baby|bath|walk|medicine|tablets?|"
                      r"headache|tired|weakness|gas|acidity|trouble|problem|"
                      r"pills?|goli|dawai|shower|feed|feeds|bleeding|stitches)" + E, re.I)


# Words that make a piece a remark, not a dish: "and it was tasty", "with my mother", "a squeeze of lemon"
REMARK = re.compile(B + r"(was|is|are|were|be|been|feel\w*|felt|tast\w*|good|nice|very|then|after|before|later|now|"
                    r"because|when|while|mother|husband|family|everyone|myself|tha|thi|hai|hain|accha|achha|"
                    r"squeeze|pinch|dash|sprinkle\w*|garnish\w*|drops?|splash)" + E, re.I)   # a garnish is not a dish


def unknown_name(seg, in_list=False):
    """The name of a dish she says she ate that isn't in our list, from one piece of her words; None if none.
    in_list: the piece follows "with" / "and" / a comma after a dish we know ("rice with coconut chutney and rava":
    13 Dec, the chutney and the rava were dropped without a word), so it is a dish too unless it reads as a remark."""
    if in_list:
        if REMARK.search(seg):
            return None
    elif not (EAT.search(seg) or GRAMS.search(seg) or any(n.group(1) not in ("a", "an") for n in NUMBER.finditer(seg))):
        return None   # "I am in a little discomfort": no eating in this piece
    if NOT_FOOD.search(seg):
        return None
    cut = max([m.end() for m in NUMBER.finditer(seg)] + [m.end() for m in GRAMS.finditer(seg)] +
              [m.end() for p, _ in MEASURE for m in p.finditer(seg)] + [0])
    rest = [w for w in re.findall(rf"[a-z{D}']+", EAT.sub(" ", seg[cut:])) if w not in FILLER]
    return " ".join(rest[-3:]) if 0 < len(rest) <= 3 else None


SENTENCE = re.compile(r"(?<=[.!?।])\s+")


def read(said):
    """read_one over each sentence she said, so "I'm having a fruit bowl. What else should I eat?" still logs the
    fruit; the question is answered on its own (main.food_logged)."""
    got = [r for r in (read_one(x) for x in SENTENCE.split(said.strip())) if r]
    if not got:
        return None
    return {"items": [i for r in got for i in r["items"]], "water": sum(r["water"] for r in got),
            "sabzi": any(r["sabzi"] for r in got), "unknown": [u for r in got for u in r["unknown"]]}


def read_one(said):
    """What she says she ate: {"items": [...], "water": glasses, "sabzi": bool (an unnamed sabzi), "unknown": [names
    of dishes not in our list]}. None if it isn't a plain statement that she ate or drank something."""
    text = LEAD_IN.sub(" ", plain(said).lower())   # "I just want to tell you that I had ...": what she had
    if not EAT.search(text) or NOT_EATEN.search(text) or len(text.split()) > 30:
        return None
    items, water, sabzi, unknown = [], 0, False, []
    sep, last = None, None   # the word before this piece ("with"), and what the piece before it was
    for seg in SPLIT.split(text):
        if not seg or SPLIT.fullmatch(seg):
            sep = seg
            continue
        num, measure, grams = amount(seg)
        odd = ODD.search(seg)
        found = [] if odd else DISH.findall(seg)
        fat_inside = found and ALIAS[re.sub(r"\s+", " ", found[0].lower())] in FATS and sep and WITH.fullmatch(sep.strip()) \
            and last in ("unknown", "sweet")
        if fat_inside:
            pass   # "a laddoo with ghee": the ghee is in the laddoo, not a spoon of its own
        elif found:
            fid = ALIAS[re.sub(r"\s+", " ", found[0].lower())]   # one dish per piece: "do roti" / "ek katori dal"
            said_num = (NUMBER.search(seg) or [None, ""])[1].lower()
            if grams is None and FEW.search(seg) and FOODS[fid]["group"] == "fruit" and said_num in ("", "a", "an"):
                num = .5   # "a few slices of apple": half of one
            # "in this bowl I'm having one orange": a counted fruit, roti or egg is pieces, whatever bowl it is in
            new = item(fid, num, None if num and FOODS[fid]["measure"] == "piece" else measure, grams)
            same = next((k for k, x in enumerate(items) if x["id"] == fid), None)
            if same is None:   # "chana chaat with boiled chana": one dish said twice is counted once
                items.append(new)
            elif items[same]["assumed"] and not new["assumed"]:
                items[same] = new
            last = FOODS[fid]["group"]
        elif WATER.search(seg):
            water += int(num or 1) if measure in (None, "glass", "cup") else 1
        elif SABZI.search(seg):
            sabzi = sabzi or not FEW.search(seg)
        elif items and not unknown and ((grams and items[-1]["measure"] != "g") or (items[-1]["assumed"] and num and measure)):
            items[-1] = item(items[-1]["id"], num, measure, grams)   # "…and it was around 50 grams": that dish (grams win)
        elif odd or (name := unknown_name(seg, in_list=bool(items) and sep is not None)):
            unknown.append(odd.group(1) + (" " + d.group(1) if (d := DISH.search(seg[odd.end():])) else "") if odd else name)
            last = "unknown"
        sep = None
    if not items and not water and not sabzi and not unknown:
        return None
    if not items and not water and not sabzi and not ATE.search(text) and \
            not any(ODD.search(u) or FOODISH.search(u) for u in unknown):
        return None   # "had" alone, with nothing we know: "I had fever" is not food
    return {"items": items, "water": water, "sabzi": sabzi, "unknown": unknown}


UNIT_WORD = {"katori": ("katori", "कटोरी"), "small_katori": ("small katori", "छोटी कटोरी"),
             "big_katori": ("big katori", "बड़ी कटोरी"), "plate": ("plate", "प्लेट"), "glass": ("glass", "गिलास"),
             "cup": ("cup", "कप"), "tsp": ("teaspoon", "चम्मच"), "tbsp": ("tablespoon", "बड़ा चम्मच")}


def said_as(it, hi):
    """"2 rotis", "1 katori dal", "150 g bhindi" / "2 रोटी", "1 कटोरी दाल"."""
    q = ("आधा" if hi else "half") if it["qty"] == .5 and it["measure"] != "g" else f"{it['qty']:g}"
    name = it["hi"] if hi else it["en"]
    if it["measure"] == "g":
        return f"{q} ग्राम {name}" if hi else f"{q} g {name}"
    if it["measure"] == "piece":
        return f"{q} {name}" if hi or it["qty"] <= 1 else f"{q} {name}s"
    unit = UNIT_WORD[it["measure"]][1 if hi else 0]
    return f"{q} {unit} {name}"


if __name__ == "__main__":
    r = read("maine do roti aur ek katori dal khayi")
    assert [(i["id"], i["qty"], i["measure"]) for i in r["items"]] == [("roti", 2, "piece"), ("dal", 1, "katori")], r
    assert r["items"][0]["kcal"] == round(2 * FOODS["roti"]["unit"]["g"] * FOODS["roti"]["kcal100"] / 100)
    r = read("I had 2 chapatis and a plate of rice")
    assert [(i["id"], i["qty"], i["measure"]) for i in r["items"]] == [("roti", 2, "piece"), ("rice", 1, "plate")], r
    r = read("मैंने दो रोटी और दाल खाई")
    assert [(i["id"], i["qty"], i["assumed"]) for i in r["items"]] == [("roti", 2, False), ("dal", 1, True)], r
    assert read("150 gram aloo gobhi khayi")["items"][0]["kcal"] == round(150 * FOODS["aloo_gobhi"]["kcal100"] / 100)
    assert read("aadhi katori dal khayi")["items"][0]["g"] == 75
    assert read("1 glass doodh piya")["items"][0]["g"] == 200
    assert read("aloo paratha khaya")["items"][0]["id"] == "aloo_paratha"
    assert read("2 glass paani piya")["water"] == 2 and not read("2 glass paani piya")["items"]
    assert read("badam khaye")["items"][0]["kcal"] is None          # nuts: only by grams
    assert read("20 gram badam khaye")["items"][0]["kcal"] == round(20 * FOODS["almonds"]["kcal100"] / 100)
    assert read("5 badam khaye")["items"][0]["g"] == 6 and read("kaju khaye")["items"][0]["kcal"] is None
    assert read("ek kela aur do ande khaye")["items"][1]["g"] == 100
    assert read("sabzi aur roti khayi")["sabzi"]
    assert [i["id"] for i in read("thepla khaya")["items"]] == ["thepla"]
    assert read("handvo khaya")["unknown"] == ["handvo"]
    # every plan meal's parts are real foods, with nutrients; a thali has real protein
    import json as _j
    for _s in _j.loads((Path(__file__).parent / "meals.json").read_text(encoding="utf-8"))["slots"]:
        for _o in _s["options"]:
            assert meal_items(_o["id"]) is not None, _o["id"]
    t = meal_items("roti_thali")
    assert 400 < sum(i["kcal"] for i in t) < 900 and sum(i["protein_g"] for i in t) > 12, t
    assert all(i["kcal"] for i in meal_items("milk_dates")) and meal_items("beet_salad") == []
    # From a live test (12 Dec): the laddoo is counted, the ghee in it isn't a spoon of its own, the chana is counted
    r = read("It's perfectly fine but like I am in a little discomfort and pain so I just had one laddu with ghee and I had one katori chana.")
    assert [(i["id"], i["qty"]) for i in r["items"]] == [("laddoo", 1), ("chole", 1)] and r["unknown"] == [], r
    assert [i["id"] for i in read("I also had sprout chart and won two wild eggs.")["items"]] == ["sprouts", "egg"]
    assert read("I have had one katori around 20 grams of chana.")["items"][0]["g"] == 20
    r = read("ek gond laddu khaya")
    assert r["items"] == [] and r["unknown"] == ["gond laddu"], r
    r = read("maine 2 roti aur ek katori kadhi pakoda khaya")
    assert [i["id"] for i in r["items"]] == ["roti"] and r["unknown"] == ["kadhi pakoda"], r
    # From a second live test (12 Dec): one chana chaat, 50 g, no question about "a few veggies"
    r = read("I just had a bowl of chana chaat with boiled chana and few veggies along with it and a squeeze of lemon "
             "and it is around 50 grams.")
    assert [(i["id"], i["g"]) for i in r["items"]] == [("boiled_chana", 50)] and not r["sabzi"], r
    assert read("2 roti aur sabzi khayi")["sabzi"]
    # 13 Dec: dishes after "with" / "and" that we have no numbers for are named, never dropped; remarks are not dishes
    r = read("In that meal I had like a bowl of rice with some coconut chutney and rava.")
    assert [i["id"] for i in r["items"]] == ["rice"] and r["unknown"] == ["coconut chutney", "rava"], r
    assert [i["id"] for i in read("I just want to tell you that I had two rotis with a katori of dal")["items"]] == ["roti", "dal"]
    assert read("I want to eat two rotis") is None   # still a meal to come, not eaten
    assert read("I had rice and dal and it was tasty")["unknown"] == []
    # 13 Dec: pizza by its size, from USDA's own portions; "a burger" is named as not counted
    r = read("Hey, I had a large pizza today.")
    assert [(i["id"], i["kcal"]) for i in r["items"]] == [("pizza_large", 1948)], r
    assert [(i["id"], i["qty"], i["kcal"]) for i in read("I had 2 slices of pizza")["items"]] == [("pizza_slice", 2, 434)]
    assert read("I had a burger")["unknown"] and read("I had fever today") is None and read("I had two rotis with my mother")["unknown"] == []
    # Third live test: present tense, a question after it, half a pomegranate, a few slices of apple
    r = read("Now I'm having a bowl of fruits. So in this bowl I'm having one orange, a few slices of apple and half "
             "pomegranate. So what should I eat more to fulfill my calorie today? You can eat the long one.")
    assert [(i["id"], i["qty"]) for i in r["items"]] == [("orange", 1), ("apple", .5), ("pomegranate", .5)], r
    assert read("I'm having a headache") is None and read("what should I eat now?") is None
    r = read("roti with ghee khayi")
    assert [i["id"] for i in r["items"]] == ["roti", "ghee"], r   # ghee on a roti is its own spoon
    assert read("I had fever yesterday") is None and read("I had a bad night") is None
    for no in ["roti nahi khayi", "should I eat roti?", "kya main roti kha sakti hoon", "kitni roti khaun",
               "roti banani hai", "I love rice"]:
        assert read(no) is None, no
    print("foods ok", len(FOODS))
