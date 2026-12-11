"""The nutrition context layer: verified facts (nutrition.json) chosen for her and her question, and what to ask her
first when her profile doesn't say yet.

Every fact was read from its primary source (WHO, ICMR-NIN, MoHFW, NHS, CDC, ABM) and carries the exact quote and
page. The model never sees a number from here: facts are plain words, and the numbers are for code (the food plan).
Chosen in code, by her words and her profile; the model only phrases them.
"""

import json
import re
from pathlib import Path

DATA = json.loads((Path(__file__).parent / "nutrition.json").read_text(encoding="utf-8"))
SOURCES, FACTS, ASK = DATA["sources"], DATA["facts"], {a["id"]: a for a in DATA["ask"]}

# Her words -> topics (English, romanised Hindi, Devanagari). A topic picks the facts tagged with it.
TOPIC_WORDS = {
    "meals": r"\b(eat|eating|food|meals?|diet|khana|khaana|khaun|khau|khaye|nashta|breakfast|lunch|dinner|snacks?)\b"
             r"|खाना|खाऊँ|खाऊं|खाएँ|नाश्ता",
    "energy": r"\b(weak|weakness|kamzor\w*|energy|tired|thak\w*|dizzy|chakkar)\b|कमज़ोर|कमजोर|थकान|थक",
    "protein": r"\b(protein|dal|daal|paneer|eggs?|anda|ande|rajma|chole|chhole|chana|moong|masoor|urad|sattu|soya"
               r"|tofu)\b|प्रोटीन|दाल|पनीर|अंडा|अंडे|राजमा|छोले|चना|मूंग|सत्तू",
    "supplements": r"\b(supplements?|powders?|tablets?|goli|vitamins?|biotin|collagen|multivitamin)\b|गोली|विटामिन|सप्लीमेंट",
    "iron": r"\b(iron|anaemi\w*|anemi\w*|h(a)?emoglobin|hb)\b|khoon\s*(ki\s*kami|kam|badh)|आयरन|हीमोग्लोबिन|ख़ून की कमी|खून की कमी|ख़ून बढ़|खून बढ़|ख़ून बढ|खून बढ",
    "calcium": r"\b(calcium|bones?|haddi|haddiyan)\b|कैल्शियम|हड्डी",
    "tea": r"\b(tea|chai|chay)\b|चाय",
    "coffee": r"\b(coffee|caffeine|espresso|latte|cold\s*coffee)\b|कॉफ़ी|कॉफी",
    "caffeine": r"\b(caffeine|energy\s*drinks?|cola|coke)\b",
    "alcohol": r"\b(alcohol|wine|beer|whisky|whiskey|vodka|rum|daru|daaru|sharab|cocktails?)\b|शराब|दारू",
    "tobacco": r"\b(smok\w*|cigarettes?|tobacco|gutkha|tambaku|vape|vaping)\b|तंबाकू|सिगरेट",
    "fish": r"\b(fish|machli|machhli|seafood|prawns?|tuna|salmon)\b|मछली",
    "vegetarian": r"\b(vegetarian|veg|shakahari|jain)\b|शाकाहारी",
    "vegan": r"\b(vegan|plant[\s-]*based|no\s*dairy)\b",
    "b12": r"\b(b12|b-12)\b",
    "water": r"\b(water|paani|pani|fluids?|hydrat\w*|thirsty)\b|पानी|प्यास",
    "constipation": r"\b(constipat\w*|kabz|kabj|potty|stool|motion)\b|कब्ज|पेट साफ़|पेट साफ",
    "milk_supply": r"\b(supply|let\s*down)\b|(milk|doodh)\b.{0,15}\b(less|low|kam|increase|badh\w*|more|enough|dry)"
                   r"|\b(increase|boost|raise|more|badh\w*|kam)\b.{0,12}\b(breast\s*)?(milk|doodh)\b"
                   r"|दूध.{0,10}(कम|बढ़|बढ)|(बढ़|बढ|ज़्यादा|ज्यादा).{0,10}दूध",
    "galactagogues": r"\b(methi|fenugreek|shatavari|lactare|galact\w*|ajwain|jeera|saunf|fennel)\b"
                     r"|मेथी|शतावरी|अजवाइन|अजवायन|जीरा|सौंफ",
    "methi": r"\b(methi|fenugreek)\b|मेथी",
    "laddoo": r"\b(lad+(oo|u)s?|panjiri|pinni|gond|gondh|halwa|harira|achhwani|sonth|saunth)\b"
              r"|लड्डू|लड्डु|पंजीरी|पिन्नी|गोंद|हलवा|हरीरा|सोंठ",
    "ordering_in": r"\b(order(ing)?\s*in|swiggy|zomato|take\s*away|takeaway|restaurant|outside\s*food|bahar\s*ka"
                   r"|street\s*food|pani\s*puri|golgappa|chaat)\b|बाहर का|बाहर से",
    # Indian foods (ICMR-NIN 2024, MoHFW AMB 2025)
    "millets": r"\b(millets?|ragi|nachni|jowar|jwar|bajra|bajri|nutri\s*cereals?|shree\s*anna|kodo|kutki|foxtail"
               r"|whole\s*grains?|brown\s*rice|multigrain|rice|chawal|roti|chapati|phulka|wheat|gehu|gehun|maida)\b"
               r"|रागी|ज्वार|बाजरा|मिलेट|मोटा अनाज|मोटे अनाज|चावल|रोटी|गेहूं|गेहूँ|मैदा",
    "greens": r"\b(greens|green\s*leaf\w*|leafy|leaves|palak|spinach|saag|sag|sarson|chaulai|bathua|moringa|drumstick"
              r"|sahjan|sabzi|sabji|subzi|vegetables?|veggies)\b"
              r"|हरी सब्ज़ी|हरी सब्जी|पत्तेदार|पालक|साग|सरसों|बथुआ|चौलाई|सहजन|मोरिंगा|सब्ज़ी|सब्जी",
    "nonveg": r"\b(non[\s-]*veg\w*|chicken|mutton|meat|liver|kaleji|gosht|keema|eggs?|anda|ande|fish|machli|machhli)\b"
              r"|चिकन|मटन|मांस|गोश्त|कलेजी|अंडा|अंडे|मछली",
    "seeds": r"\b(seeds?|flax\w*|alsi|chia|til|sesame|halim|haleem|aliv|garden\s*cress|niger|walnuts?|akhrot)\b"
             r"|अलसी|तिल|हलीम|बीज|अखरोट",
    "dry_fruit": r"\b(dry\s*fruits?|dryfruits?|dates|khajoor|khajur|kishmish|raisins?|munakka|anjeer|anjir|figs?"
                 r"|chhuhara|mewa|meva)\b|सूखे मेवे|मेवा|मेवे|खजूर|किशमिश|मुनक्का|अंजीर|छुहारा|ड्राई फ्रूट",
    "ferment": r"\b(ferment\w*|idli|dosa|dhokla|appam|sprouts?|sprouted|ankurit)\b|इडली|डोसा|ढोकला|अंकुरित",
    "jaggery": r"\b(jaggery|gur|honey|shahad|shehad)\b|गुड़|शहद",
    "ghee_oil": r"\b(ghee|ghi|butter|makhan|makkhan|oils?(?!\s*(massage|malish|maalish))|vanaspati|dalda|tadka|deep\s*fr\w*)\b"
                r"|घी|मक्खन|तेल|वनस्पति|डालडा",
    "salt": r"\b(salt|salty|namak|sodium|pickles?|achaar|achar|papad|namkeen|bhujia)\b|नमक|अचार|पापड़|पापड|नमकीन",
    "vitamin_d": r"\b(vitamin\s*d|vit\s*d|sunlight|sun\s*(bath|exposure|light)|dhoop|dhup)\b|धूप|विटामिन डी",
    "drinks": r"\b(drinks|juices?|soft\s*drinks?|cold\s*drinks?|soda|coconut\s*water|nariyal\s*pa+ni|buttermilk|chaas"
              r"|chhaas|chhach|lassi|nimbu\s*pa+ni|lemon\s*water|sharbat|kya\s*pi(y|e)u|what\s*(should|can|to)\s*(i\s*)?drink)\b"
              r"|छाछ|लस्सी|नारियल पानी|जूस|शरबत|नींबू पानी|कोल्ड ड्रिंक|क्या पियूं|क्या पियूँ|क्या पीऊँ",
    "health_drinks": r"\b(health\s*drinks?|horlicks|bournvita|complan|protinex|nutrition\s*powders?|malt\s*drinks?"
                     r"|mother'?s?\s*(milk\s*)?powders?)\b|हॉर्लिक्स|प्रोटीनेक्स|हेल्थ ड्रिंक",
    "leftovers": r"\b(left\s*overs?|baasi|basi|stale|yesterday'?s\s*food|kal\s*ka\s*khana|reheat\w*|fridge"
                 r"|refrigerat\w*)\b|बासी|कल का खाना|फ्रिज",
    "food_safety": r"\b(food\s*poisoning|hygiene|raw\s*(eggs?|meat|milk)|unpasteuri[sz]ed|wash\w*\s*(the\s*)?"
                   r"(vegetables|fruits?|hands))\b|फ़ूड पॉइज़निंग",
    "cooking": r"\b(cooking|how\s*(to|should\s*i)\s*cook|pressure\s*cook\w*|steam(ed|ing)?|baking\s*soda|pakana"
               r"|pakaun|pakau|kaise\s*banaun?)\b|पकाना|पकाऊँ|पकाऊं|कैसे बनाऊँ|कैसे बनाऊं",
    "weight": r"\b(weight|vazan|wazan|(belly|tummy|pet\s*ki)\s*fat|flat\s*(belly|tummy|stomach)|slim\w*|dieting|crash\s*diet"
              r"|keto|intermittent\s*fasting|motapa"
              r"|moti\s*ho|pet\s*kam)\b|वज़न|वजन|मोटापा|मोटी हो|पेट कम",
    "dairy": r"\b(curd|dahi|yog(h)?urt|buttermilk|chaas|chhaas|lassi|paneer|raita|cheese)\b|दही|छाछ|लस्सी|पनीर|रायता",
    "fruit": r"\b(?<!dry )(fruits?|phal|guava|amrood|amla|aamla|oranges?|santra|papaya|papita|mangoes|mango|banana|kela"
             r"|apples?|seb|chikoo|pomegranate|anaar|anar)\b|फल|अमरूद|आंवला|आँवला|संतरा|पपीता|केला|सेब|अनार",
    "processed": r"\b(junk|processed|chips|maggi|noodles|fried|pizza|burger|sweets?|mithai|sugar|cheeni)\b|मिठाई|चीनी",
    "activity": r"\b(exercise|work\s*out|workout|walk\w*|gym|yoga|weight|vazan|wazan|lose\s*weight)\b|कसरत|वज़न|वजन|योग",
    "nuts": r"\b(peanuts?|nuts?|badam|almonds?|moongphali)\b|मूंगफली|बादाम",
    "allergy": r"\b(allerg\w*)\b|एलर्जी",
    # High sugar, in pregnancy or now (9 Dec): the diabetes plate and the test after birth
    "sugar_diet": r"\b(diabet\w*|gestational|gdm|blood\s*sugar|sugar\s*(level|test|patient|problem|high|badh\w*|hai|thi|ho)"
                  r"|carbs?|carbohydrates?|glyc(a)?emic|madhumeh)\b|डायबिटीज़|डायबिटीज|मधुमेह|शुगर|ब्लड शुगर",
    "sugar_test": r"\b(sugar|diabet\w*)\b.{0,25}\b(test\w*|check\w*|jaanch|janch|kab)\b"
                  r"|\b(test|check)\w*\b.{0,20}\b(sugar|diabet\w*)\b|(शुगर|डायबिटीज).{0,15}(जाँच|जांच|टेस्ट)",
    "beliefs": r"\b(taboo|avoid|not\s*allowed|parhez|parhej|thanda|thandi|garam\s*taseer|taseer|cold\s*(food|things)"
               r"|hot\s*and\s*cold|special\s*diet)\b|परहेज़|परहेज|तासीर|ठंडी चीज़|ठंडी चीज",
    "medicines": r"\b(medicines?|dawai|dawa|crocin|ibuprofen|paracetamol|painkillers?)\b|दवा|दवाई",
    "illness": r"\b(sick|unwell|ill|cold(?!\s*(food|things|drinks?|water|coffee))|cough|flu|bimar|beemar|infection)\b"
               r"|बीमार|सर्दी|खाँसी|खांसी",
}
TOPICS = {k: re.compile(v, re.IGNORECASE) for k, v in TOPIC_WORDS.items()}


def topics_in(text):
    return {t for t, rx in TOPICS.items() if rx.search(text or "")}


def view(profile, mother=None):
    """What the facts can use from her profile; None where she hasn't said."""
    p = profile or {}
    habits = p.get("habits") or {}
    return {"feeding": p.get("feeding"), "diet": habits.get("diet"), "problems": p.get("problems") or [],
            "birth": p.get("birth"), "who_cooks": habits.get("cooks"),
            "baby_age_days": mother.get("day") if mother else None}


def applies(fact, v):
    """A fact is for her unless her profile says otherwise (an unknown value still matches)."""
    for key, allowed in (fact.get("applies") or {}).items():
        if v.get(key) is not None and v[key] not in allowed:
            return False
    return True


def first(fact, v):
    """How strongly this fact is for her in particular (first_for)."""
    n = 0
    for key, wanted in (fact.get("first_for") or {}).items():
        have = v.get(key)
        n += bool(set(have) & set(wanted)) if isinstance(have, list) else have in wanted
    return n


SUGAR_TOO = {"meals", "millets", "greens", "protein", "laddoo", "jaggery", "processed", "fruit", "drinks", "dry_fruit",
             "energy", "ghee_oil", "weight"}


def facts_for(v, text, limit=4):
    """The verified facts for her question: by topic, those that apply to her, hers first."""
    found = topics_in(text)
    # A mother with high sugar (her first-run answer): any food question is also a sugar question for her
    if "sugar" in (v.get("problems") or []) and found & SUGAR_TOO:
        found.add("sugar_diet")
    if found - {"meals"}:
        found.discard("meals")      # "can I eat X?": X is the question, not eating in general
    if not found:
        return []
    if found & {"nonveg", "fish", "dairy"}:
        v = {**v, "diet": None}     # she asks about a food outside her usual diet: answer about it, it is her choice
    # Most topics in common first; then the fact that leads for her topic (lead_for); then hers (first_for); then the
    # more specific fact (fewer topics of its own); then file order.
    picked = [(len(found & set(f["topics"])), bool(found & set(f.get("lead_for", []))), first(f, v),
               len(found & set(f["topics"])) / len(f["topics"]), -i, f)
              for i, f in enumerate(FACTS) if found & set(f["topics"]) and applies(f, v)]
    return [f for *_, f in sorted(picked, key=lambda x: x[:5], reverse=True)[:limit]]


def to_ask(v, facts):
    """What to ask her first: the profile answers these facts need that she hasn't given yet, in ASK order."""
    need = {a for f in facts for a in f.get("ask", [])}
    known = {"feeding": v.get("feeding"), "diet": v.get("diet"), "baby_age": v.get("baby_age_days"),
             "who_cooks": v.get("who_cooks")}
    return [ASK[a] for a in ASK if a in need and known.get(a) is None]


def orgs(facts):
    """The bodies behind these facts, first source first: "ICMR-NIN, MoHFW"."""
    seen = []
    for f in facts:
        for s in f["sources"]:
            o = SOURCES[s["id"]]["org"]
            if o not in seen:
                seen.append(o)
    return seen


def context(facts):
    """The facts as lines for a prompt, each with its source bodies."""
    return "\n".join(f"- {f['fact']} ({', '.join(orgs([f]))})" for f in facts)
