"""The mood check: the ten EPDS questions, asked as conversation.

The model only reads one spoken answer and says how distressed it is, 0-3.
Adding up, the cut-offs, and who gets told are all here in code.
Edinburgh Postnatal Depression Scale: Cox, Holden & Sagovsky, Br J Psychiatry 1987.
The Hinglish wording below is ours and NOT a validated translation; a field
version must use a validated Hindi EPDS.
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

LIKELY = 13     # EPDS >= 13: likely depression, the ASHA is told
POSSIBLE = 10   # 10-12: possible, check again in a week
SELF_HARM = 9   # index of question 10: any answer above 0 is an alert at once

START = ("Main aapse das chhote sawaal poochhungi, bas pichhle ek hafte ke baare mein. "
         "Koi sahi ya galat jawaab nahi hai, jo mann mein ho wahi bolo. ")

SCORER = """You score ONE answer from a new mother to ONE question of the Edinburgh Postnatal Depression Scale.
She speaks Hindi, Hinglish or English. Map her answer to the scale: 0 = no distress, 3 = most distress.
Use the anchors given. If the answer is unclear or off-topic, return "score": null.
Return JSON: {"score": 0|1|2|3|null}"""


def result(total):
    """(what Sakhi says, alert reason or None) at the end of the ten."""
    if total >= LIKELY:
        return ("Aapne bahut himmat se sab bataya. Jo aap mehsoos kar rahi ho, woh kamzori ya nazar nahi hai, "
                "ye ilaaj se theek hone wali cheez hai. Main aapki ASHA didi ko bata rahi hoon taaki woh aapse "
                "milne aayein, aur aap kabhi bhi Tele-MANAS 14416 pe baat kar sakti ho.",
                f"Mood check score {total} of 30 (13 or more: likely postpartum depression). Please visit.")
    if total >= POSSIBLE:
        return ("Shukriya, aapne sach bataya. Thoda mann bhaari lag raha hai, isliye main ek hafte baad phir "
                "poochhungi. Tab tak kisi apne se baat karti rehna.", None)
    return ("Shukriya. Aapka mann abhi theek lag raha hai. Kabhi bhi bhaari lage, toh mujhse baat karna.", None)


if __name__ == "__main__":
    assert len(QUESTIONS) == 10
    assert result(13)[1] and result(30)[1]
    assert result(12)[1] is None and result(0)[1] is None
    print("mood ok")
