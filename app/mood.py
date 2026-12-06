"""The mood check: the ten EPDS questions, asked as conversation.

The model only reads one spoken answer and says how distressed it is, 0-3.
Adding up, the cut-offs, and who gets told are all here in code.
Edinburgh Postnatal Depression Scale: Cox, Holden & Sagovsky, Br J Psychiatry 1987.
The Hinglish and Hindi wording below is ours and NOT a validated translation; a
field version must use a validated Hindi EPDS.
"""

# (spoken question, what 0 and 3 mean for the scorer)
QUESTIONS = [
    ("Pichhle ek hafte mein, kya aap pehle jaise chhoti chhoti baaton pe has paa rahi ho?",
     "0 = laughs as much as ever, 3 = not at all"),
    ("Kya kisi cheez ka intezaar karke khushi hoti hai, jaise pehle hoti thi?",
     "0 = as much as ever, 3 = hardly at all"),
    ("Jab kuch galat hota hai, kya aap bina wajah khud ko dosh deti ho?",
     "0 = never, 3 = yes, most of the time"),
    ("Kya aap bina kisi khaas wajah ke pareshan ya chintit rehti ho?",
     "0 = not at all, 3 = yes, very often"),
    ("Kya aapko bina wajah dar ya ghabrahat hoti hai?",
     "0 = not at all, 3 = yes, quite a lot"),
    ("Kya aapko lagta hai ki sab kuch sambhalna mushkil ho raha hai?",
     "0 = coping as well as ever, 3 = most of the time not coping at all"),
    ("Kya aap itni dukhi rehti ho ki neend nahi aati, baby so jaaye tab bhi?",
     "0 = not at all, 3 = yes, most of the time"),
    ("Kya aap udaas ya bahut dukhi mehsoos karti ho?",
     "0 = not at all, 3 = yes, most of the time"),
    ("Kya aap itni dukhi hoti ho ki rona aa jaata hai?",
     "0 = never, 3 = yes, most of the time"),
    ("Aur ek aakhri sawaal, sach sach batana. Kya kabhi aapke mann mein khud ko nuksaan pahunchane ka khayal aaya hai?",
     "0 = never, 1 = hardly ever, 2 = sometimes, 3 = yes, quite often"),
]

# The same ten in Devanagari, for Hindi mode; the scorer still gets the anchors above.
QUESTIONS_HI = [
    "पिछले एक हफ़्ते में, क्या आप पहले जैसे छोटी छोटी बातों पे हँस पा रही हो?",
    "क्या किसी चीज़ का इंतज़ार करके ख़ुशी होती है, जैसे पहले होती थी?",
    "जब कुछ ग़लत होता है, क्या आप बिना वजह ख़ुद को दोष देती हो?",
    "क्या आप बिना किसी ख़ास वजह के परेशान या चिंतित रहती हो?",
    "क्या आपको बिना वजह डर या घबराहट होती है?",
    "क्या आपको लगता है कि सब कुछ सँभालना मुश्किल हो रहा है?",
    "क्या आप इतनी दुखी रहती हो कि नींद नहीं आती, बच्चा सो जाए तब भी?",
    "क्या आप उदास या बहुत दुखी महसूस करती हो?",
    "क्या आप इतनी दुखी होती हो कि रोना आ जाता है?",
    "और एक आख़िरी सवाल, सच सच बताना। क्या कभी आपके मन में ख़ुद को नुक़सान पहुँचाने का ख़याल आया है?",
]

LIKELY = 13     # EPDS >= 13: likely depression, the ASHA is told
POSSIBLE = 10   # 10-12: possible, check again in a week
SELF_HARM = 9   # index of question 10: any answer above 0 is an alert at once

START = ("Main aapse das chhote sawaal poochhungi, bas pichhle ek hafte ke baare mein. "
         "Koi sahi ya galat jawaab nahi hai, jo mann mein ho wahi bolo. ")
START_HI = ("मैं आपसे दस छोटे सवाल पूछूँगी, बस पिछले एक हफ़्ते के बारे में। "
            "कोई सही या ग़लत जवाब नहीं है, जो मन में हो वही बोलो। ")

SCORER = """You score ONE answer from a new mother to ONE question of the Edinburgh Postnatal Depression Scale.
She speaks Hindi, Hinglish or English. Map her answer to the scale: 0 = no distress, 3 = most distress.
Use the anchors given. If the answer is unclear or off-topic, return "score": null.
Return JSON: {"score": 0|1|2|3|null}"""


def result(total, hi=False, tell_asha=True):
    """(what Sakhi says, alert reason or None) at the end of the ten. The reason is for the ASHA, in English.
    tell_asha=False (no ASHA visits her, or she chose not to share her mood): Sakhi doesn't say she is telling one."""
    if total >= LIKELY:
        if not tell_asha:
            return ("आपने बहुत हिम्मत से सब बताया। जो आप महसूस कर रही हो, वो कमज़ोरी या नज़र नहीं है, ये इलाज से "
                    "ठीक होने वाली चीज़ है। आप कभी भी टेली-मानस 14416 पे मुफ़्त बात कर सकती हो, या पास के सरकारी "
                    "अस्पताल में दिखा सकती हो।" if hi else "Aapne bahut himmat se sab bataya. Jo aap mehsoos kar rahi ho, woh kamzori ya nazar "
                    "nahi hai, ye ilaaj se theek hone wali cheez hai. Aap kabhi bhi Tele-MANAS 14416 pe muft baat kar "
                    "sakti ho, ya paas ke sarkari aspataal mein dikha sakti ho.",
                    f"Mood check score {total} of 30 (13 or more: likely postpartum depression). Please visit.")
        return ("आपने बहुत हिम्मत से सब बताया। जो आप महसूस कर रही हो, वो कमज़ोरी या नज़र नहीं है, ये इलाज से "
                "ठीक होने वाली चीज़ है। मैं आपकी आशा दीदी को बता रही हूँ ताकि वो आपसे मिलने आएँ, और आप कभी भी "
                "टेली-मानस 14416 पे बात कर सकती हो।" if hi else "Aapne bahut himmat se sab bataya. Jo aap mehsoos kar rahi ho, woh kamzori ya nazar nahi hai, "
                "ye ilaaj se theek hone wali cheez hai. Main aapki ASHA didi ko bata rahi hoon taaki woh aapse "
                "milne aayein, aur aap kabhi bhi Tele-MANAS 14416 pe baat kar sakti ho.",
                f"Mood check score {total} of 30 (13 or more: likely postpartum depression). Please visit.")
    if total >= POSSIBLE:
        return ("शुक्रिया, आपने सच बताया। थोड़ा मन भारी लग रहा है, इसलिए मैं एक हफ़्ते बाद फिर पूछूँगी। "
                "तब तक किसी अपने से बात करती रहना।" if hi else "Shukriya, aapne sach bataya. Thoda mann bhaari lag raha hai, isliye main ek hafte baad phir "
                "poochhungi. Tab tak kisi apne se baat karti rehna.", None)
    return ("शुक्रिया। आपका मन अभी ठीक लग रहा है। कभी भी भारी लगे, तो मुझसे बात करना।" if hi else
            "Shukriya. Aapka mann abhi theek lag raha hai. Kabhi bhi bhaari lage, toh mujhse baat karna.", None)


if __name__ == "__main__":
    assert len(QUESTIONS) == len(QUESTIONS_HI) == 10
    assert result(13)[1] and result(30)[1]
    assert result(12)[1] is None and result(0)[1] is None
    print("mood ok")
