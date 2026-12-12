"""A date and a time in her words, read in code: "3rd January", "3 जनवरी", "kal 11 baje", "20 tareekh",
"next Monday", "शाम 4 बजे". For saving an appointment she tells Sakhi; never a model's guess at a date.
"""

import datetime as dt
import re

from .safety import plain

D = r"ऀ-ॿ"
B, E = rf"(?<![\w{D}])", rf"(?![\w{D}])"

MONTHS = {}
for n, names in enumerate([
        "january jan janvari janwari जनवरी", "february feb farvari farwari फरवरी", "march mar maarch मार्च",
        "april apr aprail अप्रैल", "may mai मई", "june jun joon जून", "july jul julai जुलाई",
        "august aug agast अगस्त", "september sep sept sitambar सितंबर सितम्बर",
        "october oct aktubar aktoobar अक्टूबर", "november nov navambar नवंबर नवम्बर",
        "december dec disambar दिसंबर दिसम्बर"], 1):
    for name in names.split():
        MONTHS[plain(name)] = n
MONTH = "|".join(sorted(map(re.escape, MONTHS), key=len, reverse=True))
DAY_MONTH = re.compile(B + rf"(\d{{1,2}})\s*(st|nd|rd|th|तारीख)?\s*(of\s+|को\s+)?({MONTH})" + E, re.I)
MONTH_DAY = re.compile(B + rf"({MONTH})\s+(\d{{1,2}})(st|nd|rd|th)?" + E, re.I)
NUMERIC = re.compile(B + r"(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?" + E)
TAREEKH = re.compile(B + r"(\d{1,2})\s*(st|nd|rd|th|ko|tareekh|tarikh|tarik|तारीख|तारीख़)" + E, re.I)

WEEKDAYS = {}
for n, names in enumerate(["monday somvar somwar सोमवार", "tuesday mangalvar mangalwar मंगलवार",
                           "wednesday budhvar budhwar बुधवार", "thursday guruvar guruwar brihaspativar गुरुवार",
                           "friday shukravar shukrawar शुक्रवार", "saturday shanivar shaniwar शनिवार",
                           "sunday ravivar raviwar itwar इतवार रविवार"]):
    for name in names.split():
        WEEKDAYS[plain(name)] = n
WEEKDAY = re.compile(B + "(" + "|".join(sorted(map(re.escape, WEEKDAYS), key=len, reverse=True)) + ")" + E, re.I)
REL = [(re.compile(B + r"(day\s+after\s+tomorrow|parso|parson|परसों|परसो)" + E, re.I), 2),
       (re.compile(B + r"(tomorrow|kal|कल)" + E, re.I), 1),
       (re.compile(B + r"(today|aaj|आज)" + E, re.I), 0)]
# "kal tha" is yesterday: an appointment that has been is not saved
PAST = re.compile(B + r"(was|had|went|yesterday|tha|thi|the|gayi|gaye|gaya|hua|hui|था|थी|थे|गई|गए|गया|हुआ|हुई)" + E, re.I)

TIME = re.compile(B + r"(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|baje|bje|o'?clock|बजे)" + E + r"|"
                  + B + r"(\d{1,2})[:.](\d{2})" + E, re.I)
PM = re.compile(B + r"(pm|p\.m\.|evening|shaam|sham|raat|night|शाम|रात)" + E, re.I)
AM = re.compile(B + r"(am|a\.m\.|morning|subah|subha|सुबह)" + E, re.I)
NOON = re.compile(B + r"(afternoon|dopahar|dopehar|दोपहर)" + E, re.I)


def date_in(text, today):
    """The date she means, today or later (within ~13 months), or None. A past appointment is None."""
    text = plain(text).lower()
    if PAST.search(text):
        return None
    got = None
    if m := DAY_MONTH.search(text):
        day, month = int(m.group(1)), MONTHS[m.group(4)]
    elif m := MONTH_DAY.search(text):
        day, month = int(m.group(2)), MONTHS[m.group(1)]
    elif m := NUMERIC.search(text):
        day, month = int(m.group(1)), int(m.group(2))   # India writes day/month
    elif m := TAREEKH.search(text):
        day, month = int(m.group(1)), today.month
    else:
        day = month = None
    if day:
        for year in (today.year, today.year + 1):
            try:
                d = dt.date(year, month, day)
            except ValueError:
                return None
            if d < today and TAREEKH.search(text) and not DAY_MONTH.search(text):   # "20 tareekh" already gone: next month
                d = dt.date(today.year + (today.month == 12), today.month % 12 + 1, day) if day <= 28 else None
            if d and d >= today:
                got = d
                break
    elif m := WEEKDAY.search(text):
        ahead = (WEEKDAYS[m.group(1)] - today.weekday()) % 7 or 7   # "Monday" said on a Monday: next week's
        got = today + dt.timedelta(days=ahead)
    else:
        got = next((today + dt.timedelta(days=n) for pattern, n in REL if pattern.search(text)), None)
    return got if got and got <= today + dt.timedelta(days=400) else None


def time_in(text):
    """"HH:MM" or None. Without am/pm or a part of the day, 8-11 is morning and 1-7 afternoon (clinic hours).
    shortcut: guesses am/pm from clinic hours when she doesn't say; ask her if a mother is ever misread."""
    text = plain(text).lower()
    m = TIME.search(text)
    if not m:
        return None
    h, mins = (int(m.group(1)), int(m.group(2) or 0)) if m.group(1) else (int(m.group(4)), int(m.group(5)))
    if h > 23 or mins > 59:
        return None
    if h <= 12:
        if PM.search(text) or (NOON.search(text) and h < 12) or (not AM.search(text) and 1 <= h <= 7):
            h = h % 12 + 12
        elif AM.search(text) and h == 12:
            h = 0
    return f"{h:02d}:{mins:02d}"


if __name__ == "__main__":
    today = dt.date(2026, 12, 12)   # a Saturday
    assert date_in("save my vaccine appointment for 3rd January", today) == dt.date(2027, 1, 3)
    assert date_in("15 जनवरी को डॉक्टर के पास जाना है", today) == dt.date(2027, 1, 15)
    assert date_in("doctor ka appointment kal 11 baje hai", today) == dt.date(2026, 12, 13)
    assert date_in("parso checkup hai", today) == dt.date(2026, 12, 14)
    assert date_in("20 tareekh ko teeka hai", today) == dt.date(2026, 12, 20)
    assert date_in("5 tareekh ko teeka hai", today) == dt.date(2027, 1, 5)
    assert date_in("next Monday doctor", today) == dt.date(2026, 12, 14)
    assert date_in("December 24 checkup", today) == dt.date(2026, 12, 24)
    assert date_in("appointment 03/01", today) == dt.date(2027, 1, 3)
    assert date_in("kal doctor ke paas gayi thi", today) is None and date_in("I had an appointment yesterday", today) is None
    assert date_in("appointment save karo", today) is None
    assert time_in("kal 11 baje") == "11:00" and time_in("4 pm") == "16:00" and time_in("10:30") == "10:30"
    assert time_in("शाम 4 बजे") == "16:00" and time_in("सुबह 10 बजे") == "10:00" and time_in("dopahar 2 baje") == "14:00"
    assert time_in("3 baje") == "15:00" and time_in("on the 3rd") is None
    print("when ok")
