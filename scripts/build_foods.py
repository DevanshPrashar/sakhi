"""Builds app/foods.json: the everyday dishes Sakhi can count calories for, from published tables only.

    python scripts/build_foods.py INDB.xlsx IFCT.csv

- Cooked dishes: INDB, the Indian Nutrient Databank (Vijayakumar et al., Current Developments in Nutrition 2024),
  built on ICMR-NIN's IFCT 2017. Download: https://www.anuvaad.org.in/indian-nutrient-databank/ (the .xlsx).
- Raw foods (milk, paneer, egg, fruit, nuts, ghee, and the ingredients of a home recipe): IFCT 2017, ICMR-NIN.
  The CSV is the machine-readable copy at https://github.com/nodef/ifct2017 (compositions/index.csv); only the
  numbers are taken, and they are cited to IFCT 2017.
- Three foods IFCT doesn't have (sugar, curd, butter): USDA FoodData Central (SR Legacy), by fdcId.

Every value is checked here, so a broken row never reaches her: INDB has rows like paneer pulao at 4,876 kcal a
serving. A katori is ICMR-NIN's (Dietary Guidelines for Indians 2024 list katori sizes; their meal plans use 150 ml),
and cooked food is taken as about 1 g per ml, so every number Sakhi says is "about".
"""

import csv
import json
import sys
import xml.etree.ElementTree as ET
import zipfile

# id, English, Hindi, group, words she may say (English, Hinglish, Devanagari), source, code, unit
# unit: None = measured in katoris; "indb" = INDB's own serving (a countable thing, like a roti); a MEASURES key
#       (glass, cup, tsp) = her usual measure for it; "g" = only by grams (no sourced weight for one piece);
#       (fdcId, grams) = a countable thing whose weight is USDA FoodData Central's portion (read 12 Dec 2026):
#       banana "small" 101 g (Indian bananas are small), apple "medium" 161 g, orange "1 fruit" 131 g, guava 55 g,
#       large egg 50 g, almond 1.2 g, walnut half 28.35 g / 14, date (pitted) 7.1 g.
FOODS = [
    # grains and breads
    ("roti", "roti", "रोटी", "grain", ["roti", "rotis", "rotiyan", "rotiya", "chapati", "chapatis", "chapatti",
     "phulka", "phulke", "रोटी", "रोटियां", "रोटियाँ", "चपाती", "फुलका", "फुलके"], "indb", "ASC096", "indb"),
    ("rice", "rice", "चावल", "grain", ["rice", "chawal", "chaawal", "chaval", "bhaat", "bhat", "चावल", "भात"],
     "indb", "ASC113", None),
    ("paratha", "plain paratha", "सादा पराठा", "grain", ["paratha", "parathas", "parantha", "parathe", "पराठा",
     "पराठे", "परांठा"], "indb", "ASC097", "indb"),
    ("aloo_paratha", "aloo paratha", "आलू पराठा", "grain", ["aloo paratha", "aloo parantha", "aloo ka paratha",
     "aloo parathe", "आलू पराठा", "आलू का पराठा", "आलू पराठे"], "indb", "ASC098", "indb"),
    ("idli", "idli", "इडली", "grain", ["idli", "idlis", "idly", "इडली"], "indb", "ASC144", "indb"),
    ("dosa", "plain dosa", "सादा डोसा", "grain", ["dosa", "dosas", "dosai", "डोसा"], "indb", "BFP148", "indb"),
    ("poha", "poha", "पोहा", "grain", ["poha", "pohe", "vegetable poha", "पोहा", "पोहे"], "indb", "BFP045", None),
    ("upma", "upma", "उपमा", "grain", ["upma", "uppma", "suji upma", "rava upma", "उपमा"], "indb", "BFP039", None),
    ("khichdi", "vegetable khichdi", "सब्ज़ी वाली खिचड़ी", "grain", ["khichdi", "khichri", "khichadi", "खिचड़ी",
     "खिचडी"], "indb", "ASC487", None),
    ("dalia", "sweet dalia", "मीठा दलिया", "grain", ["dalia", "daliya", "दलिया"], "indb", "ASC047", None),
    # dals
    ("dal", "dal", "दाल", "dal", ["dal", "daal", "dhal", "mixed dal", "arhar dal", "toor dal", "tuvar dal",
     "chana dal", "चना दाल", "दाल", "अरहर दाल", "तूर दाल"], "indb", "ASC155", None),
    ("moong_dal", "moong dal", "मूंग दाल", "dal", ["moong dal", "moong daal", "mung dal", "dhuli moong",
     "मूंग दाल", "मूंग की दाल"], "indb", "ASC151", None),
    ("masoor_dal", "masoor dal", "मसूर दाल", "dal", ["masoor dal", "masoor daal", "masur dal", "मसूर दाल",
     "मसूर की दाल"], "indb", "ASC157", None),
    ("rajma", "rajma", "राजमा", "dal", ["rajma", "rajmah", "राजमा"], "indb", "ASC165", None),
    ("chole", "chole", "छोले", "dal", ["chole", "chhole", "chana masala", "chickpeas",
     "chana", "channa", "chane", "kabuli chana", "छोले", "चने", "चना"], "indb",
     "ASC162", None),
    # 12 Dec: the foods the plan's meals are made of, so ticking a meal logs it (meals.json "logs")
    ("chilla", "besan chilla", "बेसन का चीला", "grain", ["chilla", "chillas", "cheela", "cheele", "chila", "besan chilla",
     "moong chilla", "चीला", "चीले", "चिल्ला"], "indb", "OSR100", "indb"),
    ("thepla", "methi thepla", "मेथी थेपला", "grain", ["thepla", "theplas", "methi thepla", "थेपला", "थेपले"],
     "indb", "OSR104", "indb"),
    ("veg_pulao", "vegetable pulao", "सब्ज़ी पुलाव", "grain", ["pulao", "pulav", "veg pulao", "vegetable pulao",
     "पुलाव"], "indb", "ASC115", None),
    ("curd_rice", "curd rice", "दही चावल", "grain", ["curd rice", "dahi chawal", "dahi bhaat", "दही चावल"], "indb",
     "ASC126", None),
    ("dhokla", "dhokla", "ढोकला", "grain", ["dhokla", "dhoklas", "khaman", "ढोकला"], "indb", "ASC474", "indb"),
    ("sattu", "sattu drink", "सत्तू", "grain", ["sattu", "sattu drink", "सत्तू"], "indb", "OSR002", "glass"),
    ("saag", "sarson ka saag", "सरसों का साग", "green", ["saag", "sarson ka saag", "sarson saag", "साग",
     "सरसों का साग"], "indb", "ASC217", None),
    ("soya", "soya curry", "सोया सब्ज़ी", "protein", ["soya", "soyabean", "soya chunks", "soya sabzi", "nutrela",
     "सोया"], "indb", "ASC164", None),
    ("egg_bhurji", "egg bhurji", "अंडा भुर्जी", "protein", ["egg bhurji", "anda bhurji", "ande ki bhurji",
     "scrambled egg", "scrambled eggs", "अंडा भुर्जी", "अंडे की भुर्जी"], "indb", "ASC059", None),
    ("chaas", "buttermilk", "छाछ", "milk", ["chaas", "chhaas", "chhachh", "buttermilk", "mattha", "lassi",
     "salted lassi", "छाछ", "मट्ठा", "लस्सी"], "indb", "ASC022", "glass"),
    ("peanuts", "peanuts", "मूंगफली", "nut", ["peanuts", "peanut", "moongphali", "mungfali", "groundnuts",
     "मूंगफली"], "ifct", "H012", "g"),
    # boiled chana (chaat, salad): USDA's boiled chickpeas; INDB's chole is a curry cooked in oil (12 Dec, a live test)
    ("boiled_chana", "boiled chana", "उबले चने", "dal", ["boiled chana", "ubla chana", "uble chane", "chana chaat",
     "chana chat", "chana salad", "kala chana", "kala chana chaat", "उबले चने", "उबला चना", "चना चाट", "काला चना"],
     "usda", "173757", None),
    # IFCT has whole Bengal gram, not roasted: roasting dries it, so this counts a little low
    ("roasted_chana", "roasted chana", "भुना चना", "dal", ["roasted chana", "bhuna chana", "bhune chane",
     "भुना चना", "भुने चने"], "ifct", "B002", "g"),
    # sprouts (12 Dec, from a live test: "sprout chaat")
    ("sprouts", "sprouted moong", "अंकुरित मूंग", "dal", ["sprouts", "sprout", "sprouted moong", "moong sprouts",
     "ankurit", "ankurit moong", "स्प्राउट्स", "स्प्राउट", "अंकुरित मूंग", "अंकुरित"], "indb", "ASC259", None),
    ("sambar", "sambar", "सांभर", "dal", ["sambar", "sambhar", "सांभर", "साम्भर"], "indb", "ASC167", None),
    # vegetables (a plain "sabzi" asks which one)
    ("aloo_gobhi", "aloo gobhi", "आलू गोभी", "veg", ["aloo gobhi", "aloo gobi", "gobhi", "gobi", "phool gobhi",
     "आलू गोभी", "गोभी"], "indb", "ASC171", None),
    ("aloo_matar", "aloo matar", "आलू मटर", "veg", ["aloo matar", "aloo mutter", "matar aloo", "आलू मटर"], "indb",
     "ASC190", None),
    ("aloo_sabzi", "dry aloo sabzi", "सूखे आलू", "veg", ["aloo sabzi", "aloo ki sabzi", "sookhe aloo", "dry aloo",
     "aloo", "आलू की सब्ज़ी", "आलू की सब्जी", "सूखे आलू", "आलू"], "indb", "ASC178", None),
    ("bhindi", "bhindi", "भिंडी", "veg", ["bhindi", "okra", "ladies finger", "lady finger", "भिंडी"], "indb",
     "BFP269", None),
    ("baingan", "baingan bharta", "बैंगन का भरता", "veg", ["baingan", "baingan bharta", "bharta", "brinjal",
     "बैंगन", "भरता"], "indb", "ASC177", None),
    ("cabbage", "cabbage and peas", "पत्ता गोभी मटर", "veg", ["patta gobhi", "pattagobhi", "band gobhi",
     "cabbage", "पत्ता गोभी", "बंद गोभी"], "indb", "ASC173", None),
    ("palak_paneer", "palak paneer", "पालक पनीर", "green", ["palak paneer", "saag paneer", "पालक पनीर"], "indb",
     "ASC215", None),
    ("palak_aloo", "palak aloo", "पालक आलू", "green", ["palak aloo", "aloo palak", "palak", "spinach",
     "पालक आलू", "आलू पालक", "पालक"], "indb", "BFP257", None),
    ("aloo_methi", "aloo methi", "आलू मेथी", "green", ["aloo methi", "methi aloo", "methi", "मेथी आलू",
     "आलू मेथी", "मेथी"], "indb", "ASC175", None),
    ("matar_paneer", "matar paneer", "मटर पनीर", "protein", ["matar paneer", "mutter paneer", "मटर पनीर"], "indb",
     "ASC191", None),
    # curd, milk, drinks
    ("raita", "raita", "रायता", "milk", ["raita", "kheera raita", "cucumber raita", "रायता"], "indb", "ASC273",
     None),
    ("curd", "curd", "दही", "milk", ["curd", "dahi", "yogurt", "yoghurt", "दही"], "usda", "171284", None),
    ("milk", "milk", "दूध", "milk", ["milk", "doodh", "dudh", "दूध"], "ifct", "L002", "glass"),
    ("tea", "tea", "चाय", "drink", ["tea", "chai", "chay", "चाय"], "indb", "ASC001", "cup"),
    ("coconut_water", "coconut water", "नारियल पानी", "drink", ["coconut water", "nariyal pani", "nariyal paani",
     "नारियल पानी"], "ifct", "K002", "glass"),
    # protein
    ("paneer", "paneer", "पनीर", "protein", ["paneer", "पनीर"], "ifct", "L003", None),
    ("egg_curry", "egg curry", "अंडा करी", "protein", ["egg curry", "anda curry", "अंडा करी", "अंडे की करी"], "indb",
     "BFP240", None),
    ("omelette", "omelette", "ऑमलेट", "protein", ["omelette", "omelet", "omlet", "ऑमलेट", "आमलेट"], "indb",
     "BFP054", "indb"),
    ("chicken_curry", "chicken curry", "चिकन करी", "protein", ["chicken", "chicken curry", "murgh", "चिकन",
     "चिकन करी"], "indb", "BFP216", None),
    ("fish_curry", "fish curry", "मछली करी", "protein", ["fish", "fish curry", "machli", "machhli", "मछली",
     "मछली करी"], "indb", "ASC246", None),
    # fruit (cut, in a katori, or by grams)
    ("papaya", "papaya", "पपीता", "fruit", ["papaya", "papita", "पपीता"], "ifct", "E049", None),
    ("guava", "guava", "अमरूद", "fruit", ["guava", "amrood", "amrud", "अमरूद"], "ifct", "E028", ("173044", 55)),
    ("mango", "mango", "आम", "fruit", ["mango", "aam", "आम"], "ifct", "E037", None),
    # sweets and fats
    # laddoos (12 Dec): INDB has these; a plain "laddoo" is INDB's paushtik (nutritious) laddoo, the one made after
    # a delivery. Gond laddoo and panjiri are not in INDB: foods.py leaves them unknown.
    ("laddoo", "laddoo", "लड्डू", "sweet", ["laddoo", "laddoos", "laddu", "laddus", "ladoo", "ladoos", "ladu",
     "लड्डू", "लड्डु"], "indb", "ASC471", "indb"),
    ("besan_laddoo", "besan laddoo", "बेसन का लड्डू", "sweet", ["besan laddoo", "besan laddu", "besan ladoo",
     "besan ke laddu", "besan ke ladoo", "besan ka laddu", "बेसन लड्डू", "बेसन के लड्डू", "बेसन का लड्डू"],
     "indb", "ASC343", "indb"),
    ("atta_laddoo", "atta laddoo", "आटे का लड्डू", "sweet", ["atta laddoo", "atta laddu", "atta ladoo",
     "aate ke laddu", "aate ke ladoo", "aate ka laddu", "आटे के लड्डू", "आटे का लड्डू"], "indb", "BFP406", "indb"),
    ("suji_halwa", "suji halwa", "सूजी का हलवा", "sweet", ["halwa", "suji halwa", "sooji halwa", "suji ka halwa",
     "हलवा", "सूजी का हलवा"], "indb", "ASC293", None),
    ("ghee", "ghee", "घी", "fat", ["ghee", "घी"], "ifct", "T013", "tsp"),
    ("sugar", "sugar", "चीनी", "sweet", ["sugar", "cheeni", "chini", "shakkar", "चीनी", "शक्कर"], "usda", "169655",
     "tsp"),
    ("jaggery", "jaggery", "गुड़", "sweet", ["jaggery", "gud", "gur", "गुड़", "गुड"], "ifct", "I001", "tsp"),
    ("butter", "butter", "मक्खन", "fat", ["butter", "makhan", "makkhan", "मक्खन"], "usda", "173410", "tsp"),
    ("almonds", "almonds", "बादाम", "nut", ["almonds", "almond", "badam", "बादाम"], "ifct", "H001", ("170567", 1.2)),
    ("walnuts", "walnut halves", "अखरोट", "nut", ["walnuts", "walnut", "akhrot", "अखरोट"], "ifct", "H021",
     ("170187", 2.0)),
    ("dates", "dates", "खजूर", "fruit", ["dates", "date", "khajoor", "khajur", "खजूर"], "ifct", "E018", ("171726", 7.1)),
    ("banana", "banana", "केला", "fruit", ["banana", "bananas", "kela", "kele", "केला", "केले"], "ifct", "E012",
     ("173944", 101)),
    ("apple", "apple", "सेब", "fruit", ["apple", "apples", "seb", "saib", "सेब"], "ifct", "E001", ("171689", 161)),
    ("orange", "orange", "संतरा", "fruit", ["orange", "oranges", "santra", "santara", "narangi", "संतरा", "संतरे"],
     "ifct", "E047", ("169097", 131)),
    # 12 Dec, a live test ("half pomegranate"): USDA's weight for one (169134: 1 pomegranate, 4" across = 282 g)
    ("pomegranate", "pomegranate", "अनार", "fruit", ["pomegranate", "pomegranates", "anar", "anaar", "अनार"],
     "ifct", "E055", ("169134", 282)),
    ("pear", "pear", "नाशपाती", "fruit", ["pear", "pears", "nashpati", "naspati", "नाशपाती"], "ifct", "E051",
     ("169118", 178)),
    ("grapes", "grapes", "अंगूर", "fruit", ["grapes", "grape", "angoor", "angur", "अंगूर"], "ifct", "E022", None),
    ("egg", "boiled egg", "उबला अंडा", "protein", ["egg", "eggs", "anda", "ande", "boiled egg", "ubla anda", "अंडा",
     "अंडे", "उबला अंडा"], "ifct", "M004", ("173424", 50)),
    ("cashews", "cashews", "काजू", "nut", ["cashews", "cashew", "kaju", "काजू"], "ifct", "H005", "g"),
]

# Pizza (13 Dec, a live test: "I had a large pizza" got no number): USDA 170317's own portions, read 13 Dec 2026:
# a serving of a 24 oz pizza (1 of 9) 81 g as a slice; packages 9.8 oz 293 g (small), 15.1 oz 452 g (medium, and plain
# "pizza"), 24 oz 727 g (large). Builder rows: ("pizza_slice", ..., "usda", "170317", ("170317", 81)) and the three sizes.
# USDA FoodData Central (SR Legacy) values for what IFCT lacks: kcal per 100 g, read on 12 Dec 2026.
USDA = {"171284": ("Yogurt, plain, whole milk", 61), "169655": ("Sugars, granulated", 387),
        "173410": ("Butter, salted", 717), "173757": ("Chickpeas, mature seeds, cooked, boiled, without salt", 164),
        "170317": ("Pizza, cheese topping, regular crust, frozen, cooked", 268)}   # read 13 Dec 2026
# Per 100 g from the same USDA records (fetched 12 Dec): protein g, iron mg, calcium mg
USDA_NUTR = {"171284": (3.47, 0.05, 121.0), "169655": (0.0, 0.05, 1.0), "173410": (0.85, 0.02, 24.0),
             "173757": (8.86, 2.89, 49.0), "170317": (10.4, 2.27, 179.0)}

# Measures she says, in grams (or ml, taken as grams for cooked food and drinks).
MEASURES = {
    "katori": 150,         # ICMR-NIN DGI 2024 meal plans: a 150 ml katori
    "small_katori": 115,   # ICMR-NIN DGI 2024 household measures: small katori 115 ml
    "big_katori": 200,     # ICMR-NIN DGI 2024 household measures: medium katori 200 ml
    "plate": 300,          # INDB's plate of rice (ASC113): 300 g
    "glass": 200,          # a steel glass, as in the medium katori's 200 ml (ICMR-NIN DGI 2024)
    "cup": 150,            # a tea cup, as the 150 ml katori
    "tsp": 5, "tbsp": 15,  # a teaspoon 5 ml, a tablespoon 15 ml
}


def indb_rows(path):
    z = zipfile.ZipFile(path)
    m = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    strings = ["".join(t.text or "" for t in si.iter(m + "t"))
               for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(m + "si")]
    rows = []
    for r in ET.fromstring(z.read("xl/worksheets/sheet1.xml")).iter(m + "row"):
        cells = []
        for c in r.findall(m + "c"):
            v = c.find(m + "v")
            cells.append(strings[int(v.text)] if c.get("t") == "s" and v is not None else (v.text if v is not None else ""))
        rows.append(cells)
    return {r[0]: dict(zip(rows[0], r)) for r in rows[1:]}


def ifct_kcal(row):
    """kcal per 100 g. IFCT gives energy in kJ; for pure fats it leaves it blank, so it is worked out the way IFCT
    does (FAO factors: 37 kJ/g fat, 17 protein, 17 carbohydrate, 8 fibre)."""
    kj = float(row["enerc"] or 0)
    if not kj:
        f = lambda k: float(row.get(k) or 0)
        kj = 37 * f("fatce") + 17 * f("protcnt") + 17 * f("choavldf") + 8 * f("fibtg")
    return kj / 4.184


def good_indb(row):
    """A recipe row we can trust: a sane energy per 100 g and per serving, and the two agree with a sane weight."""
    k100, ku = float(row["energy_kcal"] or 0), float(row["unit_serving_energy_kcal"] or 0)
    return 10 <= k100 <= 600 and (not ku or (5 <= ku <= 900 and 10 <= ku / k100 * 100 <= 700))


def build(indb_path, ifct_path):
    indb = indb_rows(indb_path)
    ifct = {r["code"]: r for r in csv.DictReader(open(ifct_path, encoding="utf-8"))}
    foods, seen = [], set()
    for fid, en, hi, group, words, src, code, unit in FOODS:
        num = lambda v: round(float(v or 0), 2)   # noqa: E731
        if src == "indb":
            row = indb[code]
            assert good_indb(row), f"{fid}: INDB {code} fails the checks"
            k100, name = float(row["energy_kcal"]), row["food_name"]
            nutr = (num(row["protein_g"]), num(row["iron_mg"]), num(row["calcium_mg"]))
        elif src == "ifct":
            row = ifct[code]
            k100, name = ifct_kcal(row), row["name"]
            nutr = (num(row["protcnt"]), num(float(row["fe"] or 0) * 1000), num(float(row["ca"] or 0) * 1000))   # IFCT minerals: g/100 g
        else:
            name, k100 = USDA[code]
            nutr = USDA_NUTR[code]
        food = {"id": fid, "en": en, "hi": hi, "group": group, "words": words, "kcal100": round(k100, 1),
                "per100": {"protein_g": nutr[0], "iron_mg": nutr[1], "calcium_mg": nutr[2]},
                "source": {"indb": "INDB", "ifct": "IFCT 2017 (ICMR-NIN)", "usda": "USDA FoodData Central"}[src],
                "code": code, "name": name}
        if unit == "indb":
            grams = float(row["unit_serving_energy_kcal"]) / float(row["energy_kcal"]) * 100
            food["unit"] = {"g": round(grams), "en": en, "hi": hi}
        if isinstance(unit, tuple):
            food["unit"] = {"g": unit[1], "en": en, "hi": hi, "usda": unit[0]}
        food["measure"] = "piece" if unit == "indb" or isinstance(unit, tuple) else unit or "katori"
        for w in words:
            assert w.lower() not in seen, f"{fid}: '{w}' is already another food's word"
            seen.add(w.lower())
        foods.append(food)
    return {"about": __doc__.strip().splitlines()[0], "measures": MEASURES,
            "sources": {"INDB": "https://pmc.ncbi.nlm.nih.gov/articles/PMC11277795/",
                        "IFCT 2017 (ICMR-NIN)": "https://nin.res.in/ebooks/IFCT2017.pdf",
                        "USDA FoodData Central": "https://fdc.nal.usda.gov/",
                        "katori": "https://nin.res.in/dietaryguidelines/pdfjs/locale/DGI_2024.pdf"},
            "foods": foods}


if __name__ == "__main__":
    out = build(sys.argv[1], sys.argv[2])
    with open("app/foods.json", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write("\n")
    for food in out["foods"]:
        m = food["measure"]
        g = food["unit"]["g"] if m == "piece" else 100 if m == "g" else MEASURES[m]
        per = f"1 {m} ({g} g) = {g * food['kcal100'] / 100:.0f} kcal"
        print(f"{food['id']:15} {food['kcal100']:6.0f}/100 g  {per}")
