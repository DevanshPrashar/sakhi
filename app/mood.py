"""The mood check: the ten EPDS questions, asked as conversation.

The model only reads one spoken answer and says how distressed it is, 0-3.
Adding up, the cut-offs, and who gets told are all here in code.
Edinburgh Postnatal Depression Scale: Cox, Holden & Sagovsky, Br J Psychiatry 1987.
The English and Hindi wording is ours, in plain everyday words, and NOT the validated EPDS wording; a field
version must use the validated English and Hindi EPDS.
"""

# (spoken question, what 0 and 3 mean for the scorer). The English is the EPDS's ten items said in plain, everyday
# words ("getting on top of you" -> "too much to handle"): each asks the same thing, but it is not the validated wording.
QUESTIONS = [
    ("In the past week, could you laugh and enjoy small things, like before?",
     "0 = laughs as much as ever, 3 = not at all"),
    ("Have you felt happy looking forward to things, like before?",
     "0 = as much as ever, 3 = hardly at all"),
    ("When something went wrong, have you blamed yourself even when it was not your fault?",
     "0 = never, 3 = yes, most of the time"),
    ("Have you felt worried or tense without a clear reason?",
     "0 = not at all, 3 = yes, very often"),
    ("Have you felt scared or nervous without a clear reason?",
     "0 = not at all, 3 = yes, quite a lot"),
    ("Have you felt that everything is too much to handle?",
     "0 = coping as well as ever, 3 = most of the time not coping at all"),
    ("Have you been so unhappy that you could not sleep, even when your baby was asleep?",
     "0 = not at all, 3 = yes, most of the time"),
    ("Have you felt sad or very unhappy?",
     "0 = not at all, 3 = yes, most of the time"),
    ("Have you been so unhappy that you cried?",
     "0 = never, 3 = yes, most of the time"),
    ("One last question, please answer honestly. Have you had thoughts of hurting yourself?",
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

LIKELY = 13     # EPDS >= 13: likely depression: Tele-MANAS, and her trusted person if she chose one
POSSIBLE = 10   # 10-12: possible, check again in a week
SELF_HARM = 9   # index of question 10: any answer above 0 is an alert at once

START = ("I will ask you ten short questions, just about the past week. "
         "There is no right or wrong answer; say whatever is on your mind. ")
START_HI = ("मैं आपसे दस छोटे सवाल पूछूँगी, बस पिछले एक हफ़्ते के बारे में। "
            "कोई सही या ग़लत जवाब नहीं है, जो मन में हो वही बोलो। ")

SCORER = """You score ONE answer from a new mother to ONE question of the Edinburgh Postnatal Depression Scale.
She speaks Hindi, Hinglish or English. Map her answer to the scale: 0 = no distress, 3 = most distress.
Use the anchors given. If the answer is unclear, return "score": null.
"answer" is false when her words do not answer the question at all: she asks something, asks for help, or talks
about something else (her body, the baby, food, the family). Then "score" is null.
Return JSON: {"answer": true|false, "score": 0|1|2|3|null}"""


def result(total, hi=False, who=None):
    """(what Sakhi says, alert reason or None) at the end of the ten. The reason is for the record, in English.
    who: her trusted person's name, when she agreed they may be told; the app then shows a button to message them."""
    if total >= LIKELY:
        reason = f"Mood check score {total} of 30 (13 or more: likely postpartum depression)."
        start_hi = ("आपने बहुत हिम्मत से सब बताया। जो आप महसूस कर रही हो, वो कमज़ोरी या नज़र नहीं है, ये इलाज से "
                    "ठीक होने वाली चीज़ है। ")
        start = ("Thank you for telling me all this; that took courage. What you are feeling is not weakness or "
                 "nazar; it gets better with treatment. ")
        if who:
            return (start_hi + f"आप इसमें अकेली नहीं हो: नीचे के बटन से {who} को बताओ, और आप कभी भी टेली-मानस 14416 पे "
                    "मुफ़्त बात कर सकती हो।" if hi else start + f"You don't have to carry this alone: tell {who} with the "
                    "button below, and you can talk to Tele-MANAS 14416 for free anytime.", reason)
        return (start_hi + "आप कभी भी टेली-मानस 14416 पे मुफ़्त बात कर सकती हो, या किसी डॉक्टर को दिखा सकती हो। किसी "
                "अपने को भी बताओ।" if hi else start + "You can talk to Tele-MANAS 14416 for free anytime, or see a "
                "doctor. Tell someone close to you too.", reason)
    if total >= POSSIBLE:
        return ("शुक्रिया, आपने सच बताया। थोड़ा मन भारी लग रहा है, इसलिए मैं एक हफ़्ते बाद फिर पूछूँगी। "
                "तब तक किसी अपने से बात करती रहना।" if hi else "Thank you for telling me honestly. You seem a little low, so I will "
                "ask again in a week. Until then, keep talking to someone close to you.", None)
    return ("शुक्रिया। आपका मन अभी ठीक लग रहा है। कभी भी भारी लगे, तो मुझसे बात करना।" if hi else
            "Thank you. You seem to be feeling okay right now. Whenever you feel low, talk to me.", None)


if __name__ == "__main__":
    assert len(QUESTIONS) == len(QUESTIONS_HI) == 10
    assert result(13)[1] and result(30)[1]
    assert result(12)[1] is None and result(0)[1] is None
    print("mood ok")
