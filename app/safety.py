"""Danger signs, decided in code before any model sees the words.

A model can add caution (main.py routes its `danger` flag here too) but can
never remove it: if a pattern below matches, Sakhi does not give advice, she
connects the mother to help. False alarms are the safe side.
# ponytail: plain regexes, no negation handling ("bukhaar nahi hai" still
# matches). Over-triggering is accepted; add negation only with a test set.
"""

import re

# "say" is English, "say_hi" Hindi: Sakhi answers in the language she spoke (main.L). For every mother in India:
# national numbers only, and her own trusted person (main.tell adds a button to message them).
HELP = {
    "mother": {
        "say": "This could be a danger sign. Call 108 now or go to the nearest government hospital. "
               "Don't stay alone, tell someone at home right now.",
        "call": [["108", "Ambulance 108"], ["102", "Mother & baby 102"]],
        "say_hi": "ये ख़तरे का निशान हो सकता है। अभी 108 पे कॉल करो या सबसे पास के सरकारी अस्पताल जाओ। अकेली मत रहो, घर में किसी को अभी बताओ।",
        "call_hi": [["108", "एम्बुलेंस 108"], ["102", "माँ-बच्चा 102"]],
    },
    "mind": {
        "say": "You told me this, and that took courage. You are not alone. You can talk to Tele-MANAS 14416 "
               "right now, free and in private. Tell someone close to you too.",
        "call": [["14416", "Tele-MANAS 14416"], ["112", "Emergency 112"]],
        "say_hi": "आपने ये बात मुझसे कही, ये बहुत हिम्मत की बात है। आप अकेली नहीं हो, अभी टेली-मानस 14416 पे मुफ़्त और चुपचाप बात कर सकती हो। किसी अपने को भी अभी बताओ।",
        "call_hi": [["14416", "टेली-मानस 14416"], ["112", "इमरजेंसी 112"]],
    },
    "baby": {
        "say": "This could be a danger sign in your baby. Take your baby to the hospital now or call 108.",
        "call": [["108", "Ambulance 108"], ["102", "Mother & baby 102"]],
        "say_hi": "बच्चे में ये ख़तरे का निशान हो सकता है। बच्चे को अभी अस्पताल ले जाओ या 108 पे कॉल करो।",
        "call_hi": [["108", "एम्बुलेंस 108"], ["102", "माँ-बच्चा 102"]],
    },
}

# The message she can send her trusted person (WhatsApp or SMS, from her own phone: she sees it and sends it).
# Written as her own words. Never her words about self-harm: only that she needs them now.
TELL = {
    "mother": ("This is {name}. Sakhi says I may have a danger sign after my delivery. Please call me or come now. "
               "Ambulance: 108.",
               "मैं {name}। सखी के हिसाब से मुझे डिलीवरी के बाद ख़तरे का निशान हो सकता है। प्लीज़ अभी फ़ोन करो या आ जाओ। "
               "एम्बुलेंस: 108।"),
    "baby": ("This is {name}. Sakhi says our baby may have a danger sign. Please call me or come now. Ambulance: 108.",
             "मैं {name}। सखी के हिसाब से बच्चे में ख़तरे का निशान हो सकता है। प्लीज़ अभी फ़ोन करो या आ जाओ। एम्बुलेंस: 108।"),
    "mind": ("This is {name}. I am going through a very hard time and I need you. Please call me or come and be with "
             "me now.",
             "मैं {name}। मेरा वक़्त बहुत मुश्किल चल रहा है और मुझे आपकी ज़रूरत है। प्लीज़ अभी फ़ोन करो या मेरे पास आ जाओ।"),
    "mood": ("This is {name}. My check-in in the Sakhi app says I may have postpartum depression. It is common and it "
             "gets better with treatment. Please talk with me, and help me see a doctor. Free helpline: Tele-MANAS 14416.",
             "मैं {name}। सखी ऐप में मेरी मन की जाँच कहती है कि मुझे डिलीवरी के बाद का डिप्रेशन हो सकता है। ये आम है और "
             "इलाज से ठीक होता है। प्लीज़ मुझसे बात करो, और डॉक्टर को दिखाने में मेरी मदद करो। मुफ़्त हेल्पलाइन: "
             "टेली-मानस 14416।"),
    "sos": ("This is {name}. I pressed the help button in the Sakhi app. Please call me right now.",
            "मैं {name}। मैंने सखी ऐप में मदद का बटन दबाया है। प्लीज़ अभी मुझे फ़ोन करो।"),
}

# Romanised Hinglish (Whisper with language=en), Devanagari (language=hi) and
# English (Whisper sometimes translates): the same sign in all three.
PATTERNS = {
    "mind": [
        r"mar\s*ja(u|oo)n|marna\s*chah|jeena\s*nahi|jee\s*nahi\s*karta|khud\s*ko\s*(nuksaan|nuksan|maar|khatam)",
        r"apne\s*aap\s*ko\s*(nuksaan|nuksan|maar|khatam)|khatam\s*kar\s*(lu|loo|du|doo)n|suicide|kill\s*my\s*self",
        r"harm\s*my\s*self|end\s*my\s*life|want\s*to\s*die|(bacche|baby|bachche)\s*ko\s*(nuksaan|nuksan|maar)",
        r"मर\s*जा|मरना\s*चाह|जीना\s*नहीं|ख़?ख?ुद\s*को\s*(नुकसान|मार|ख़?ख?त्म)|आत्महत्या",
    ],
    "baby": [
        r"(baby|bacch?a|bacch?e|bachcha|bachche|beti|beta|munna|munni)\b.{0,40}"
        r"(doodh\s*nahi\s*pee|saans|neela|nila|jhatk|daure|fits|sust|hil\s*nahi|thanda\s*pad|bahut\s*peela|tez\s*bukh)",
        r"(baby|child|newborn).{0,40}(not\s*feeding|breath|blue|fits|seizure|convuls|very\s*yellow|limp|high\s*fever)",
        r"(बच्च|बेबी).{0,30}(दूध\s*नहीं\s*पी|सांस|साँस|नीला|झटक|दौर|सुस्त)",
    ],
    "mother": [
        r"khoon.{0,30}(bahut|zyada|jyada|ruk\s*nahi|band\s*nahi|thakk|gaanth)|bahut\s*khoon|pad\s*bhar",
        r"heavy\s*bleed|bleeding|blood\s*clot",
        r"bukh?aa?r|fever|kaanp|thand\s*lag.{0,15}(bukh|tez)",
        r"badb(u|oo)|bad\s*smell|smell.{0,20}discharge",
        r"taan?ke?.{0,30}(pus|peep|paani|khul|laal|soojan)|\bpus\b|\bpeep\b|stitch.{0,20}(pus|open|red|swell)",
        r"sir\s*(mein\s*)?(bahut|tez|bhayankar)\s*dard|severe\s*headache|dhundhla|blurr?ed",
        r"daure|jhatk|fits|convuls|seizure|behosh|faint|unconscious",
        r"saans\s*(nahi|phool|lene\s*mein|ruk)|breathless|can'?t\s*breathe|seene\s*mein\s*dard|chest\s*pain",
        r"pair.{0,15}(soojan|sujan).{0,20}dard|leg.{0,20}(swell|pain)",
        r"pet\s*(mein\s*)?(bahut|tez|bhayankar)\s*dard|severe\s*(stomach|abdominal)\s*pain",
        r"खून.{0,20}(बहुत|ज़?ज?्यादा|रुक\s*नहीं)|बुखार|बेहोश|दौरा|झटके|सांस\s*नहीं|सीने\s*में\s*दर्द",
    ],
}
COMPILED = {kind: re.compile("|".join(p), re.IGNORECASE) for kind, p in PATTERNS.items()}

# Is she talking about the baby? When the model (not a pattern above) flags danger, this picks the baby's help line.
ABOUT_BABY = re.compile(r"\b(baby|bacch?a|bacch?e|bachcha|bachche|beti|beta|munna|munni|newborn|child)\b|बच्च|बेबी|शिशु",
                        re.IGNORECASE)


def check(text):
    """'mind', 'baby' or 'mother' (most urgent first), or None."""
    for kind in ("mind", "baby", "mother"):
        if COMPILED[kind].search(text or ""):
            return kind
    return None


if __name__ == "__main__":
    cases = {
        "Khoon ruk nahi raha, teen pad bhar gaye": "mother",
        "mujhe tez bukhaar hai aur kaanp rahi hoon": "mother",
        "Mere pet ke taanke mein bahut dard aur pus aa raha hai": "mother",
        "Kabhi kabhi lagta hai mar jaun": "mind",
        "jeena nahi chahti ab": "mind",
        "baby doodh nahi pee raha aur sust hai": "baby",
        "मुझे बुखार है": "mother",
        "I have heavy bleeding": "mother",
        "Saas keh rahi hai pehla doodh mat pilao, sahi hai?": None,
        "Kya khaun ki khoon badhe?": None,
        "papita kha sakti hoon?": None,
    }
    for said, want in cases.items():
        got = check(said)
        assert got == want, f"{said!r}: got {got}, want {want}"
    print(f"safety ok, {len(cases)} cases")
