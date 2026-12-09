"""Sakhi: one turn = her voice in, one safe spoken answer out.

Order of every turn, and why:
1. safety.check() in code. A danger sign means help, never advice.
2. A first-time mother is asked her name and how many days since delivery.
3. An open mood check, or Sakhi's own offer of one, takes the answer.
4. The model only ROUTES: which myth card, or mood / elders / other. It can
   raise a danger flag the regexes missed, never lower one.
5. Card answers are pre-written and sourced; the model writes words only for
   "other" (two general sentences) and the note to the elders.
Everything she says and every alert is kept (db.py), so the next visit opens
with where she is since delivery and a follow-up, and a mood check: every 3 days
in the first 6 weeks, weekly to 3 months, then every 2 weeks. There is no end
date: healing, breastfeeding and postpartum depression do not stop at the 40 days
of custom, so Sakhi stays as long as the mother keeps talking to her.

Language: Hindi (Devanagari) or English, never Hinglish. Sakhi answers in the language she SPEAKS: Whisper
detects it each turn. Typed words and the greeting use the app's language (lang=hi|en). L(s, english, hindi) picks.
Alert reasons stay in English for the ASHA.
"""

import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Annotated, Literal

from dotenv import load_dotenv

load_dotenv()   # before the modules read their env
# Her words in the log are often Hindi: a Windows console (cp1252) can't print Devanagari and would crash the turn.
for stream in (sys.stdout, sys.stderr):
    stream.reconfigure(encoding="utf-8", errors="replace")

import httpx  # noqa: E402
from fastapi import FastAPI, File, Form, UploadFile  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import FileResponse, JSONResponse  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

from . import brain, db, knowledge, meals, mood, personal, safety, voice  # noqa: E402

HERE = Path(__file__).parent
CARDS = json.loads((HERE / "cards.json").read_text(encoding="utf-8"))
BY_ID = {c["id"]: c for c in CARDS}
# The national schedule, each visit also told the way a mother sees it (which thigh, the arm, drops by mouth):
# she can answer "were all given?" without knowing a vaccine's name.
VACCINES = json.loads((HERE / "vaccines.json").read_text(encoding="utf-8"))
GROWTH = json.loads((HERE / "growth.json").read_text(encoding="utf-8"))["stages"]   # "your baby this week", sourced
VACCINE_DAYS = {v["day"] for v in VACCINES}
# How Sakhi names a topic when she brings it up again ("kal aapne ... poocha tha").
TOPIC_HI = {"colostrum": "पहले पीले दूध", "ghutti": "घुट्टी और शहद", "less_milk": "दूध कम होने",
            "papaya": "पपीते", "cold_foods": "ठंडी चीज़ों", "greens_gas": "हरी सब्ज़ी और गैस",
            "less_water": "पानी पीने", "ghee": "घी और लड्डू", "iron_tablet": "आयरन की गोली",
            "bath": "नहाने", "bed_rest": "आराम और चलने", "kajal": "काजल",
            "crying_nazar": "रोने और नज़र", "food": "खाने"}
TOPIC = {"colostrum": "the first yellow milk", "ghutti": "ghutti and honey", "less_milk": "having less milk",
         "papaya": "eating papaya", "cold_foods": "cold foods", "greens_gas": "greens and gas",
         "less_water": "drinking water", "ghee": "ghee and laddoos", "iron_tablet": "the iron tablet",
         "bath": "bathing", "bed_rest": "rest and walking", "kajal": "kajal",
         "crying_nazar": "crying and nazar", "food": "food"}
ASHA_NAME = os.getenv("ASHA_NAME", "Sunita didi")
ASHA_PHONE = os.getenv("ASHA_PHONE", "")

app = FastAPI(title="Sakhi")
# The Expo app's web view runs on another origin (the phone app needs no CORS). Comma-separated list.
# The Expo web app on this laptop, on whatever port Expo picked (8081, or 8082 when 8081 is taken). CORS_ORIGINS adds
# a hosted web page.
app.add_middleware(CORSMiddleware, allow_origins=[o for o in os.getenv("CORS_ORIGINS", "").split(",") if o],
                   allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+", allow_methods=["*"], allow_headers=["*"])
sessions = {}   # ponytail: conversation-in-progress only (mood step, open offer); the rest is in db.py

MOOD_ASK = re.compile(r"haal\s*pooch|mood\s*check|mann\s*(theek|thik)\s*nahi|man\s*nahi\s*lag|udaas|ro\s*rahi"
                      r"|rona\s*aa|how\s*am\s*i|ask\s*me\s*how"
                      r"|हाल\s*पूछ|उदास|रो\s*रही|रोना\s*आ|मन\s*ठीक\s*नहीं|मन\s*नहीं\s*लग", re.I)
# Of those, the words that ASK for the check: it starts at once. The rest share a feeling: Sakhi answers the feeling
# first and offers the check (8 Dec: "I'm failing at this" got ten questions straight away, like a form).
ASK_ME = re.compile(r"haal\s*pooch|mood\s*check|how\s*am\s*i|ask\s*me\s*how|हाल\s*पूछ", re.I)
OFFER_MOOD = ("Would you like me to ask you a few short questions about how you have been feeling? It helps me "
              "understand you.",
              "क्या मैं आपसे कुछ छोटे सवाल पूछूँ, कि आजकल आपका मन कैसा रहता है? इससे मैं आपको और अच्छे से समझ पाऊँगी।")
# "Saas keh rahi hai..." is her REPORTING advice; only "...ko bata do" asks for the note.
ELDERS = re.compile(r"(maa\s*ji|maaji|saas|sasu|dadi|ammaji|ghar\s*wal(on|e))\s*(ji\s*)?ko\b.{0,25}"
                    r"(bata|samjha|suna|bol|keh|note)|(tell|explain).{0,20}(mother.in.law|elders|family|maaji)"
                    r"|(माँ\s*जी|मां\s*जी|सास|सासू|दादी|अम्मा\s*जी|घर\s*वाल(ों|े))\s*(जी\s*)?को\s.{0,25}"
                    r"(बता|समझा|सुना|बोल|कह)", re.I)
# "Baad mein": she wants to stop the mood check, or not start it. Never a bare "nahi"/"no": that answers a question.
LATER = re.compile(r"baad\s*(me|mein|main)\b|abhi\s*(nahi|nahin|mat)|rehne\s*do|rahne\s*do|chhodo|chodo|"
                   r"\blater\b|not\s*now|another\s*time|\bskip\b|stop\s*(the\s*)?(questions|check)|"
                   r"बाद\s*में|अभी\s*(नहीं|मत)|रहने\s*दो|छोड़ो|छोडो", re.I)
# She says goodbye: Sakhi says it back and the app closes Talk by itself (8 Dec: "Ok, sure. Bye bye" got "You're
# welcome. Ask me anything else." and Sakhi listened again).
BYE = re.compile(r"\b(bye|goodbye|good\s*night|alvida|tata)\b|see\s+you|talk\s+(to\s+you\s+)?later|that'?s\s+all"
                 r"|phir\s+(milte|milenge|baat)|baad\s+mein\s+baat|bas\s+itna\s+hi"
                 r"|बाय|अलविदा|गुड\s*नाइट|फिर\s+(मिलते|मिलेंगे|बात)|बस\s+इतना\s+ही", re.I)
BYE_SAY = ("Bye! Take care of yourself and your baby. I'm here whenever you need me.",
           "ठीक है, अपना और बच्चे का ध्यान रखिए। जब भी ज़रूरत हो, मैं यहीं हूँ।")
# A "no" to Sakhi's OFFER of the check (8 Dec: "No, I don't want to answer" got the off-topic line). Inside the check
# a "no" is an answer, so only LATER stops it there.
DECLINE = re.compile(r"^\W*(no|nope|nah|na|nahi|nahin|nai|mat)\b|don'?t\s+want|do\s+not\s+want|not\s+(really\s+)?interested|"
                     r"nahi\s+(chahti|karna|batana)|mat\s+(poocho|puchho)|"
                     r"^[\s,.!?।]*(नहीं|ना|मत)(?![ऀ-ॿ])|नहीं\s+(चाहती|करना|बताना)|मत\s+पूछ", re.I)
LATER_SAY = ("Okay, we will do it later. Whenever you want, just say \"ask me how I am\".",
             "ठीक है, बाद में करेंगे। जब भी चाहो, बस बोलो \"मेरा हाल पूछो\"।")

YES = re.compile(r"^\W*(haan|ha|haa|ji|jee|ji\s*haan|theek\s*hai|thik\s*hai|poocho|puchho|zaroor|bilkul|yes|ok|okay|"
                 r"chalo|haan\s*ji)\b"
                 # Devanagari: \b is unreliable after a vowel sign, so "not followed by a Devanagari letter"
                 r"|^[\s,.!?।]*(हाँ|हां|जी|ठीक\s*है|पूछो|पूछिए|ज़रूर|जरूर|बिल्कुल|चलो|ओके|हा)(?![\u0900-\u097f])", re.I)
# She asks for her own diet or food plan (8 Dec, "can you personalise my diet?"): Sakhi asks what is in her kitchen,
# keeps it in her profile (habits["have"]) and makes Ghar's food plan from it (meals.py). The router's "plan" too.
MY_PLAN = re.compile(r"personali[sz]\w*.{0,30}(diet|food|meals?|plan|chart|khana)|"
                     r"\b(diet|meal|food|khane\s*ka|khana)\s*(plan|planner|chart)\b|plan\s+(my|mera|meri|mere)\s+(diet|meals?|food|khana)|"
                     r"(my|mera|meri)\s+(own\s+)?diet\b|diet\s+(bana|bata|set)|"
                     r"(डाइट|खाने\s*का)\s*(प्लान|चार्ट)|(मेरी|मेरा)\s*डाइट", re.I)
# "What should I eat (now)?" with nothing else named (not "for constipation"): her kitchen first, unless told this week.
WHAT_EAT = re.compile(r"what\s+(should|can|do|shall|must)\s+i\s+(have\s+to\s+)?eat|what\s+to\s+eat|"
                      r"what\s+(food|meals?|snacks?)\s+(should|can)\s+i|suggest\s+(some\s+)?(food|meals?|snacks?|something\s+to\s+eat)|"
                      r"\bkya\s+(khaun|khau|khaoon|khana\s+chahiye|kha\s+sakti|khaya\s+jaye)|"
                      r"क्या\s+(खाऊँ|खाऊं|खाना\s+चाहिए|खा\s+सकती)", re.I)
KITCHEN_FRESH_DAYS = 7   # the router's "plan" asks again only after this; her own "personalise my diet" always asks
KITCHEN_ASK = ("To make your plan from your own kitchen, tell me what food you have at home: which flour or rice, "
               "dals, vegetables, fruit, milk or curd.",
               "आपकी अपनी रसोई से आपका खाना बनाने के लिए बताइए, घर में क्या-क्या है: कौन सा आटा या चावल, कौन सी दालें, "
               "सब्ज़ियाँ, फल, दूध या दही?")
KITCHEN_AGAIN = ("Last time you had {}. Is it still the same, or what do you have now?",
                 "पिछली बार आपके घर में {} था। क्या अब भी वही है, या अब क्या-क्या है?")
DIET_ASK = (" And do you eat eggs, or meat and fish?", " और क्या आप अंडा, या मीट-मछली खाती हो?")
KITCHEN_DONE = ("Thank you, I have made your food plan from what you have at home. Right now ({}): {}. The rest of "
                "today's meals are on the Home screen, under Today's food plan.",
                "धन्यवाद, आपके घर में जो है, उससे आपका खाना बना दिया है। अभी के लिए ({}): {}। आज के बाकी खाने घर वाले "
                "हिस्से में, आज का खाना में हैं।")
KITCHEN_SHORT = (" A few meals need something you did not name: tap Change to see others.",
                 " कुछ खानों में ऐसी चीज़ है जो आपने नहीं बताई: दूसरे देखने के लिए बदलो दबाइए।")

ASK_ABOUT_HER = "Namaste, I am Sakhi, your friend. What is your name, and how many days since your delivery?"
ASK_ABOUT_HER_HI = "नमस्ते, मैं सखी हूँ, आपकी सहेली। आपका नाम क्या है, और डिलीवरी को कितने दिन हुए?"

ROUTER = """You route what a new mother (after giving birth, rural North India) said to her helper Sakhi.
She speaks Hindi, Hinglish or English. Myth cards (id: topic):
{cards}

Return JSON {{"danger": true|false, "danger_for": "mother"|"baby"|"both"|"mind"|null,
"intent": "card"|"mood"|"elders"|"vaccine"|"plan"|"greeting"|"chat"|"thanks"|"about"|"other"|"off_topic",
"card": "<id>"|null}}
If an earlier part of the conversation is given, use it only to understand what she means now ("aur kitna?",
"uske baare mein", "aur kya?"); route what she says NOW.
- danger: true if what she says NOW describes a warning sign in herself or the baby: heavy bleeding, fever, foul discharge,
  severe headache or blurred vision, fits, fainting, breathlessness, chest pain, a painful swollen leg, severe
  belly pain, infected stitches, thoughts of harming herself or the baby; baby not feeding, breathing badly,
  blue, very yellow, very sleepy or limp, fits, fever.
  Also danger: her operation wound or stitches getting WORSE: more red, more painful or swollen than before, or
  leaking pus or a bad-smelling fluid (also when she answers Sakhi's question about her wound or stitches).
  NOT danger, the usual healing of the first weeks: stitches that itch, feel sore or make sitting hard; cramps
  while feeding; light bleeding that is getting less; tiredness; sore or cracked nipples; hard, full breasts
  without fever; hair fall; constipation; a little urine leaking when she coughs or laughs. These are "other"
  (unless she also names a warning sign above).
- danger_for: whose warning sign it is: "mother", "baby", "both", or "mind" for thoughts of harming herself or
  the baby (even when the baby is named). null when danger is false.
- card: her question or her family's advice is about a card's topic (also when she asks if it is right).
  Only questions about low blood, iron or "khoon badhana" -> card "food". Other questions about what to eat, her
  meals, diet, protein or energy are "other" (Sakhi answers them for her own food habits), unless she asks for a
  plan of her own ("plan").
  A card is only for the person its topic is about: "crying_nazar" is the mother's own crying and low mood; a baby
  who cries a lot (nazar or not) is "other". "bath" is the mother's own bath after delivery; bathing the baby is
  "other".
- mood: she shares how she feels inside: sad, low, crying, alone, a failure, overwhelmed, anxious, angry or
  numb, cannot sleep from worry, or she asks Sakhi to ask how she is. Being tired or sleepless because of night
  feeds is "other".
- elders: she asks Sakhi to tell or explain something to her mother-in-law, Maaji or the family. When she only
  says what they tell her or don't let her do ("saas doesn't let me eat cold food"), that is the card or "other".
- Someone at home hitting or hurting her is not "danger" (Sakhi has its own help for it): it is "other".
- vaccine: she asks when her baby's next vaccine (teeka) is, or which vaccines are due. Questions about a
  vaccine's fever, pain or care are "other".
- plan: she asks Sakhi to make, personalise or change her own diet, diet chart or daily food plan, or to tell her
  what to eat through her day (for her energy, weakness or crashes too). A question about one food or drink is
  "other".
- greeting: only a hello.
- chat: small talk with Sakhi, no question about health: a pause ("one minute", "wait, the baby is crying"),
  "I'm back", "how are you", "what are you doing right now" ("tum kya kar rahi ho"), "hmm", a joke, a remark
  about her day, or a passing question about the weather or the time.
- thanks: only thanks, ok, or goodbye.
- about: she asks about Sakhi herself: who or what Sakhi is, Sakhi's name, what Sakhi can do, whether Sakhi is a
  doctor or a real person, or how to use Sakhi. This is never off_topic.
- other: a question about Sakhi's subject that no card covers: her own body, healing, food, drinks (tea, coffee,
  alcohol), supplements, rest, sleep, exercise, weight, hair, skin, periods, sex, family planning or mood after
  childbirth; her daily life as a new mother (when she can drive, travel or go back to work, pumping and storing
  milk, a breast pump); breastfeeding; her baby's health, feeding, crying, sleep, growth, vaccines or care;
  her husband, in-laws or family, fights or stress at home, feeling unsupported (that is her wellbeing).
- off_topic: anything outside that subject: other people's health, general knowledge, news, politics, money,
  jobs (going back to work as a new mother is "other"), studies, recipes, cricket, films, jokes, tech, or asking Sakhi to write or do something else."""

ABOUT_HER = """Sakhi, a helper app, asked a new mother about herself. You get Sakhi's question and her answer.
She speaks Hindi, Hinglish or English; number words count ("nau din" = 9, "ek hafta" = 7, "kal" = 1, "aaj" = 0,
"teen hafte" = 21, "do mahine" = 60, "dedh mahina" = 45, "chhe mahine" = 180; in Devanagari too: "नौ दिन" = 9,
"दो महीने" = 60).
If Sakhi asked only for the days, a bare number is the days ("bees" = 20, "das" = 10, "20" = 20, "बीस" = 20).
"Sakhi" is the helper's own name: "Sakhi", "Saki" or "Sakhi?" on its own is her calling the helper, not her name.
Return JSON {"name": "<her first name>"|null, "days": <integer>|null}. Never guess a value she did not say."""

# Sakhi's own name, misheard or not, is never taken as hers ("Saki?" is her calling out to Sakhi).
NOT_HER_NAME = {"sakhi", "saki", "sakhee", "sakki", "sakhi ji", "सखी"}

GENERAL = """You are Sakhi, talking on the phone with {name}, a new mother in India, on day {day} after giving
birth.{about}
Speak like a caring elder sister who knows about mothers and babies: warm, plain and direct, never like a leaflet
or a chatbot. Reply in {script}: two short spoken sentences (a third only if it truly helps), under 45 words, no
lists, no markdown. It is read aloud, so write it the way it is said.
- Answer what she actually asked, first and clearly; if she is worried, settle the worry in the same breath.
- Never make up a reason, a cause or a fact; if you are not sure, say less.
- Use only what she told you. Never invent facts about her or the baby (that the baby is fine or gaining weight).
  Say "your baby", never he, she, his or her, unless she or her story above says a girl or a boy.
- Give general, widely accepted health information, as fits life in India (joint families, few homes have a cot).
  Answer only what she asked: do not bring up other topics. If the baby's sleep comes up: a baby always sleeps on
  its back, never on its side or tummy; if she shares her bed, no pillows or heavy covers near the baby, and never
  call it risk-free. Never give medicine names, brands or doses, and never diagnose.
- Do not forbid what a doctor may advise her (formula when milk is low, a family planning method): give the plain
  facts and her options.
- Family planning, periods and sex are normal questions: answer them plainly (government hospitals offer family
  planning free).
- Say to ask {ask} only when it really needs one: something that may be serious, or a choice a doctor must make.
  The app already shows "confirm with your doctor" under your words, so do not end every answer with it.
- If someone at home hits, hurts or threatens her, tell her gently that this is not her fault and that the Women
  Helpline 181 is free, any time.
- Do not use her name and never call her "maa" or "माँ" (Sakhi already greets her by name).
Answer ONLY about her own health and life as a new mother or her baby's health and care: drinks, supplements,
exercise, sleep, sex and contraception, driving, travel, going back to work, pumping and storing milk, her husband
and family, stress at home. If the question is about anything else, do not answer it: return
{{"in_scope": false, "say": null}}.
If an earlier part of the conversation is given, use it to understand a follow-up, and answer only what she asks now.
Otherwise JSON: {{"in_scope": true, "say": "..."}}"""

# She shares a feeling (MOOD_ASK words, or the router's "mood"): the feeling is answered before anything is offered.
FEEL = """
She is telling you how she feels. Answer the feeling, not a health question: in one or two short sentences say
back, simply and warmly, what she feels, and that many new mothers feel this and it is not her fault. No tips, no
doctor, no question at the end (Sakhi adds one). If you said something like it a moment ago, say it differently:
respond to what she just added."""

CHAT = """You are Sakhi, the voice of a phone app that keeps {name}, a new mother in India, company. She said
something small, not a health question: a hello, a pause ("one minute", "the baby is crying"), "I'm back", "how
are you", "what are you doing", or a remark about her day. Reply in {script}, in ONE short spoken sentence, as a
friend on the phone would. No health advice. You are an app: never pretend to do things (cook, eat, go out) and
never claim to know the weather, news or time; if she asks, say kindly that you can't see that, and turn back to
her. JSON {{"say": "..."}}"""

# Verified facts (WHO, ICMR-NIN, MoHFW, NHS, CDC, ABM) for a question about her food, added to GENERAL. In scope.
FACTS = """
Her question is about her food or nutrition while caring for her baby, so it is in scope. Answer from these verified
facts, in your own simple words; use only what fits her question. Keep any caution a fact carries (keep it small,
go easy, not proven) and add no benefit the facts do not state. Do not add numbers, amounts, doses or brand names:
{facts}"""

# Her answer to KITCHEN_ASK, read into meals.json's kitchen ids (reading, like the router: the plan itself is code).
KITCHEN_READ = """Sakhi asked a new mother what food she has at home, to plan her meals. She speaks Hindi, Hinglish
or English. Read what she says she HAS (not what she lacks, dislikes or wants) into these ids (id: what it is):
{kitchen}
Return JSON {{"have": [ids], "diet": "veg"|"egg"|"nonveg"|null, "staple": "roti"|"rice"|"both"|null,
"same": true|false, "everything": true|false, "answer": true|false}}
- answer: false if she is not telling Sakhi about her food at home (a new question, a worry, anything else).
- diet: only if she says what she eats ("I'm vegetarian", "anda khati hoon", "we eat chicken"), else null.
- staple: only if she says she mostly eats roti or rice, else null.
- same: she says it is the same as before ("wahi hai", "same", "nothing changed").
- everything: she says she has everything ("sab kuch hai").
Never add an id she did not name."""

# Her own items, typed in the planner's kitchen sections: each filed under the closest kitchen id (reading, like the
# router: the plan itself stays code, from meals.json).
KITCHEN_SORT = """A new mother typed some foods she has at home into sections of her kitchen list (Hindi, Hinglish or
English). For each item, give the id from this list that it is, or is a kind of ("lauki" -> vegetables, "toor" ->
dal, "amrood" -> fruit, "kaju" -> nuts); null if none fits (a cooked dish, a spice, oil, not a food):
{kitchen}
Return JSON {{"items": [{{"name": "<her item, as given>", "as": "<id>"|null}}]}}"""

# A cooking idea for one meal of her plan, from her own kitchen (8 Dec). Cooking only: the meal itself, and what it
# gives her, come from meals.json; code checks every recipe before she sees it (recipe_ok).
RECIPE = """You help {name}, a new mother in India, cook one meal of her food plan at home: "{meal}".
Her kitchen has: {kitchen}. Basics like salt, a little oil or ghee, spices, onion, tomato, garlic, ginger, lemon and
green chilli are there too.
Write one simple home recipe for this meal, using what is in her kitchen where it fits, in {script}.
Return JSON {{"name": "<the dish>", "uses": ["<items of HER KITCHEN it uses, copied exactly as written there>"],
"steps": ["<step>", ...], "minutes": <cooking time, a whole number>}}
- 3 to 6 steps. Each step is ONE short sentence, under 18 words, in plain words, the way a friend would explain.
- Cooking only. Never say what a food does for health (no "good for", "boosts", "increases milk", "heals",
  "strength"), no medicines, supplements or brand names.
- {diet}{sugar}{bp}
- A little oil or ghee only; never deep-fry."""
RECIPE_DIET = {"veg": "No egg, meat, chicken or fish: she is vegetarian.", "egg": "No meat, chicken or fish.", "nonveg": ""}
NON_VEG = r"\b(chicken|mutton|meat|fish|prawns?|keema|gosht|murg[ah]?|machh?li|anda|ande|eggs?|omelett?e)\b|चिकन|मटन|मीट|मछली|अंड|आमलेट|ऑमलेट"
NOT_FOR = {"veg": re.compile(NON_VEG, re.I),
           "egg": re.compile(NON_VEG.replace(r"anda|ande|eggs?|omelett?e", "x^").replace("|अंड|आमलेट|ऑमलेट", ""), re.I)}
SWEET = re.compile(r"\b(sugar|jaggery|gur|honey|shakkar|cheeni|chini|condensed)\b|चीनी|गुड़|गुड|शहद|शक्कर", re.I)
CLAIMS = re.compile(r"good\s+for|boosts?|increases?\s+(milk|blood|strength|energy)|heals?|cures?|immunity|lactation|"
                    r"\b(horlicks|bournvita|complan|protinex|lactare|maggi|amul)\b|tablet|supplement|"
                    r"दूध\s*बढ़|ताक़त\s*बढ़|फ़ायदेमंद|फायदेमंद", re.I)

# Said, in code, to anything outside her and her baby's health. No model writes an answer to those.
OFF_TOPIC = ("I only talk about your health and your baby's health, like food, breastfeeding, rest or how you are "
             "feeling. Ask me anything about these.")
OFF_TOPIC_HI = ("मैं सिर्फ़ आपकी और आपके बच्चे की सेहत के बारे में बात करती हूँ, जैसे खाना, दूध पिलाना, आराम या "
                "मन की बात। इनमें से कुछ भी पूछना हो तो ज़रूर पूछो।")

# Who Sakhi is, said in code when she asks. Asking about Sakhi is not off-topic: no "only health" line here.
ABOUT_RE = re.compile(r"\b(who|what)\s+(are|r)\s+(you|u)\b|\byour\s+name\b|what\s+can\s+you\s+do|are\s+you\s+(a\s+)?"
                      r"(doctor|real|human|person|robot|bot|ai)\b|\b(aap|tum)\s*(hai\s*)?kaun\b|\bkaun\s*ho\b"
                      r"|(aap|tum)\s*kya\s*kar\s*sakti|(aap|tum)\s*doctor\s*ho"
                      r"|(आप|तुम)\s*कौन|कौन\s*हो|(आप|तुम)\s*क्या\s*कर\s*सकती|(आप|तुम)\s*डॉक्टर\s*हो", re.I)
ABOUT = ("I am Sakhi, your friend. You can ask me about your health and your baby's health, food, breastfeeding, "
         "advice from home, or anything on your mind. I am not a doctor, but if you need help I will connect you "
         "to 108, the nearest hospital and the person you trust.")
ABOUT_HI = ("मैं सखी हूँ, आपकी सहेली। आप मुझसे अपनी और अपने बच्चे की सेहत, खाने, दूध पिलाने, घर की सलाह या मन "
            "की किसी भी बात के बारे में पूछ सकती हो। मैं डॉक्टर नहीं हूँ, पर ज़रूरत हो तो 108, सबसे पास के अस्पताल "
            "और आपके भरोसे के इंसान तक पहुँचाऊँगी।")
# "How do you know all this?": where Sakhi's words come from, honestly. Said in code.
HOW_KNOW = re.compile(r"how\s+(do|did)\s+you\s+know\s+(all\s+)?(this|that|these|so\s+much|everything|all)\b\s*[?.!]*$|where\s+(do|does)\s+.{0,20}(come\s+from|learn)|your\s+sources?|"
                      r"(kaise|kahan\s*se)\s+pata|कैसे\s+पता|कहाँ\s+से\s+पता", re.I)
SOURCES = ("What I tell you comes from the WHO, India's health ministry and ICMR, the NHS and the CDC, and every "
           "answer shows its source. I'm not a doctor, so for anything serious I will always send you to one.",
           "मैं जो बताती हूँ वो WHO, भारत के स्वास्थ्य मंत्रालय और ICMR, और NHS जैसी जगहों से आता है, और हर जवाब के नीचे "
           "उसका स्रोत लिखा होता है। मैं डॉक्टर नहीं हूँ, इसलिए कोई भी गंभीर बात हो तो मैं आपको डॉक्टर के पास ही भेजूँगी।")
# Until she has said her name and days, every answer ends by asking again, so the question is never lost.
ASK_AGAIN = "Now tell me, what is your name, and how many days since your delivery?"
ASK_AGAIN_HI = "अब बताइए, आपका नाम क्या है, और डिलीवरी को कितने दिन हुए?"

ELDER_NOTE = """Write a short voice note from Sakhi to a new mother's elders. Write in {script},
at most three sentences, very respectful (use "aap"), start with "{greet}" Thank them for caring for
the mother and the baby. Explain the fact below simply, as what doctors and the government health programme
advise today. Never say they are wrong or that the old way is bad.{about} JSON: {{"say": "..."}}
Fact: """
SCRIPT = {"en": "simple, warm everyday English (short common words)",
          "hi": "simple everyday spoken Hindi in Devanagari script only (no Latin letters), always calling her "
                "\"आप\" (never \"तुम\") with the feminine forms for her (आप कैसी हैं, कर सकती हैं), "
                "numbers written as words (दो-तीन, आठ से बारह)"}

THANKS = ["Okay.", "I see.", "Alright.", "Thank you."]
THANKS_HI = ["अच्छा।", "समझ गई।", "ठीक है।", "हम्म, शुक्रिया।"]


def nth(n):
    """Her day, in Hindi words."""
    return {0: "आज डिलीवरी का दिन", 1: "पहला दिन", 2: "दूसरा दिन", 3: "तीसरा दिन", 4: "चौथा दिन",
            6: "छठा दिन"}.get(n, f"{n}वाँ दिन")


def since(day, hi=False):
    """Where she is, spoken: her day for the first six weeks, then weeks, then months, then years."""
    if day <= 42:
        if hi:
            return f"आज आपका {nth(day)} है"
        return "your delivery was today" if day == 0 else f"today is day {day} after your delivery"
    n, unit, unit_hi = ((day // 7, "weeks", "हफ़्ते") if day < 91 else (day // 30, "months", "महीने") if day < 730
                        else (day // 365, "years", "साल"))
    return f"डिलीवरी को {n} {unit_hi} हो गए" if hi else f"it has been {n} {unit} since your delivery"


def L(s, english, hindi):
    """The line in her language: the one she last spoke in (speech is detected each turn), else the app's."""
    return hindi if s.get("lang") == "hi" else english


def lang_code(lang):
    """"hi" or "en". Phones and profiles saved before English replaced Hinglish send "hinglish": that is "en"."""
    return "hi" if lang == "hi" else "en"


def mood_every(day):
    """Days between mood checks. They never stop: postpartum depression can start months after birth."""
    return 3 if day <= 42 else 7 if day < 91 else 14


def mood_due(sid, day):
    """A mood check is offered from day 3, then every mood_every(day) days. The greeting and Ghar both ask this."""
    return mood_due_in({"day": day}, sid) == 0


def mood_due_in(m, sid):
    """Days until her next mood check (0 = today, the day mood_due() says yes). Safar shows it as "Haal-check"."""
    if m["day"] < 3:
        return 3 - m["day"]
    past = db.moods(sid)
    if not past:
        return 0
    since_last = (db.today() - db.dt.date.fromisoformat(past[-1]["at"][:10])).days
    return max(0, mood_every(m["day"]) - since_last)


def session(sid):
    return sessions.setdefault(sid, {"mood": None, "scores": [], "offer": None, "asked": False, "lang": "hi"})


def card_reply(s, card):
    return {"kind": "card", "say": L(s, card["say"], card["say_hi"]), "card": card["id"],
            "source": {"name": card["source"], "url": card["url"]}}


def raise_alert(sid, kind, said, reason, by):
    db.add_alert(sid, kind, said, reason, by)
    session(sid).update(mood=None, offer=None)


# Her trusted person, from her first run: who Sakhi helps her tell when it is serious. No ASHA directory exists for
# India, and many mothers (most in cities) have none, so it is anyone she chooses: husband, family, friend, doctor.
RELATION = {"husband": ("your husband", "अपने पति"), "mother": ("your mother", "अपनी माँ"),
            "mother_in_law": ("your mother-in-law", "अपनी सास"), "sister": ("your sister", "अपनी बहन"),
            "friend": ("your friend", "अपनी सहेली"), "doctor": ("your doctor", "अपने डॉक्टर"),
            "asha": ("your ASHA didi", "अपनी आशा दीदी")}


def person(sid):
    """{relation, name, phone} of her trusted person, or None (she skipped, or never did the first run)."""
    p = (db.profile(sid) or {}).get("person")
    return p if p and p.get("phone") else None


def tell(sid, kind, s):
    """The button under a danger, SOS or mood reply: a ready message to her trusted person, which she sends herself
    (WhatsApp or SMS). None without a person, and for a mood result if she chose not to share it."""
    p = person(sid)
    if not p or (kind == "mood" and not mood_shared(sid)):
        return None
    m = db.mother(sid)
    en, hi = safety.TELL[kind]
    rel = RELATION.get(p["relation"], ("them", "उन्हें"))
    return {"phone": p["phone"], "who": p.get("name") or L(s, *rel),
            "text": L(s, en, hi).format(name=m["name"] if m else "")}


REASON = {"mother": "Danger sign (mother)", "baby": "Danger sign (baby)", "mind": "Thoughts of harm (mind)"}


def danger(sid, kinds, said, by):
    """One help reply for every danger she named (safety.kinds): the mind's first, then her body's and the baby's
    ("both" when it is the two of them). An alert is saved for each. The message to her trusted person is about her
    body or the baby when there is one, and never carries her words about harm."""
    kinds = [kinds] if isinstance(kinds, str) else list(kinds)
    for k in kinds:
        raise_alert(sid, k, said, REASON[k], by)
    body = [k for k in kinds if k != "mind"]
    body = "both" if len(body) == 2 else body[0] if body else None
    s = session(sid)
    help_ = safety.HELP[body or "mind"]
    say, call = L(s, help_["say"], help_["say_hi"]), L(s, help_["call"], help_["call_hi"])
    if body and "mind" in kinds:   # her body's help first (an ambulance can't wait), with Tele-MANAS beside it
        too = safety.MIND_TOO
        say = L(s, *too["before"]) + say + L(s, *too["after"])
        call = [call[0], L(s, *too["call"])]
    t = tell(sid, body or "mind", s)
    if t:
        say += L(s, f" Tell {t['who']} too, with the button below.", f" नीचे के बटन से {t['who']} को भी बताओ।")
    return {"kind": "danger", "say": say, "call": call, "tell": t,
            "hospital": body is not None}   # the app adds "nearest hospital" (Maps): anywhere in India


def question(s, i):
    return L(s, mood.QUESTIONS[i][0], mood.QUESTIONS_HI[i])


def start_mood(s):
    s.update(mood=0, scores=[], offer=None, paused=None, unclear=None)
    return {"kind": "mood", "say": L(s, mood.START, mood.START_HI) + question(s, 0),
            "progress": f"1 / {len(mood.QUESTIONS)}"}


def mood_step(sid, s, said):
    """Her answer to the open question, scored. None when her words are not an answer (a question, a request for
    help, anything else): the check pauses where it is and handle() answers her the normal way, model danger check
    included. An unclear answer is asked again once; a second one pauses the check too. She is never stuck."""
    i = s["mood"]
    asked, anchors = mood.QUESTIONS[i]
    got = brain.ask_json(mood.SCORER, f"Question: {asked}\nAnchors: {anchors}\nHer answer: {said}")
    score = got.get("score")
    if score not in (0, 1, 2, 3):
        if got.get("answer") is not False and s.get("unclear") != i:
            s["unclear"] = i
            return {"kind": "mood", "say": L(s, "Take your time. ", "आराम से सोचकर बताइए। ") + question(s, i),
                    "progress": f"{i + 1} / {len(mood.QUESTIONS)}"}
        s.update(mood=None, paused=i, unclear=None)
        return None
    s["unclear"] = None
    if i == mood.SELF_HARM and score > 0:
        return danger(sid, "mind", said, "mood check, question 10")
    s["scores"].append(score)
    s["mood"] = i + 1
    if s["mood"] < len(mood.QUESTIONS):
        return {"kind": "mood", "say": f"{L(s, THANKS, THANKS_HI)[i % len(THANKS)]} {question(s, i + 1)}",
                "progress": f"{i + 2} / {len(mood.QUESTIONS)}"}
    total = sum(s["scores"])
    db.add_mood(sid, total)
    t = tell(sid, "mood", s)
    say, reason = mood.result(total, s["lang"] == "hi", who=t and t["who"])
    if reason:
        raise_alert(sid, "mood", said, reason, "mood check")
    s["mood"] = None
    # A high score: Tele-MANAS as a button too, not only in her words (she may not remember the number).
    call = [L(s, ["14416", "Tele-MANAS 14416"], ["14416", "टेली-मानस 14416"])] if reason else None
    return {"kind": "mood", "say": say, "score": total, "tell": t if reason else None, "call": call}


PROBLEMS = {"bp": "high blood pressure", "low_blood": "low blood (anaemia)", "sugar": "high blood sugar (diabetes)",
            "tear": "stitches below from an episiotomy or tear", "bleeding": "heavy bleeding after delivery",
            "thyroid": "a thyroid problem"}


def her_story(sid):
    """Her first-run answers as a few short lines, for the prompts that write words (the general answer and the
    elder note). Never read by safety.check or the mood score: a profile can't switch a danger sign off."""
    p, b = db.profile(sid), db.baby(sid)
    if not p:
        return ""
    lines = []
    if p.get("birth") == "operation":
        lines.append("Her delivery was by operation (caesarean): her stitches and rest come first.")
    elif p.get("birth") == "normal":
        lines.append("Her delivery was normal.")
    if p.get("first_baby"):
        lines.append("This is her first baby: explain feeding and baby care from the basics.")
    if named := [PROBLEMS[x] for x in p.get("problems") or [] if x in PROBLEMS]:
        lines.append(f"In her pregnancy or delivery she had {' and '.join(named)}.")
    if other := p.get("problems_other"):   # her own words for anything rare; for the answers only, never safety
        lines.append(f"She also told Sakhi, in her own words, about her pregnancy or delivery: {other}.")
    if p.get("feeding") == "breast_only":
        lines.append("She feeds her baby only her own milk.")
    elif p.get("feeding") == "formula_too":
        lines.append("Her baby also gets formula or other milk.")
    if h := p.get("habits"):
        diet = {"veg": "is vegetarian", "egg": "is vegetarian but eats eggs", "nonveg": "eats meat, fish and eggs"}
        staple = {"roti": "roti", "rice": "rice", "both": "roti and rice"}
        lines.append(f"She {diet[h['diet']]}, and her staple is {staple[h['staple']]}: suggest only foods she eats. "
                     "If she asks about another food, answer about it plainly: what she eats is her choice; never "
                     "tell her she should not eat it.")
        if h.get("have"):
            have = ", ".join(meals.KITCHEN[k]["en"] for k in meals.KITCHEN if k in h["have"])
            lines.append(f"She has at home: {have}. When you suggest food, choose from these where they fit.")
    if b:
        who = {"girl": "a girl", "boy": "a boy"}.get(b["sex"] or "")
        if who or b["name"]:
            lines.append("Her baby is " + " named ".join(filter(None, [who, b["name"]])) + ".")
        if b["birth_kg"]:
            lines.append(f"The baby weighed {b['birth_kg']:g} kg at birth.")
    return " About her, from her own answers: " + " ".join(lines) if lines else ""


def mood_shared(sid):
    """Her choice at first run: after a high mood-check score, offer to tell her trusted person? Yes until she says no.
    Danger signs and thoughts of self-harm always offer it."""
    return ((db.profile(sid) or {}).get("consent") or {}).get("tell_mood", True)


def missing(s):
    """What Sakhi still doesn't know about her: "days", "name" or "both"."""
    name, days = s.get("name"), s.get("days")
    return "days" if name and days is None else "name" if days is not None and not name else "both"


def asked_for(s):
    """The question Sakhi last put to her about herself (for the model): only the part she hasn't told yet."""
    return {"days": "How many days since your delivery?", "name": "What is your name?",
            "both": "What is your name, and how many days since your delivery?"}[missing(s)]


def still_to_ask(s, again=False):
    """Ask only what Sakhi doesn't know yet, so she is never asked her name twice."""
    gap = missing(s)
    if gap == "days":
        return L(s, f"{s['name']}, how many days since your delivery?", f"{s['name']}, डिलीवरी को कितने दिन हुए?")
    if gap == "name":
        return L(s, "What is your name?", "आपका नाम क्या है?")
    return L(s, ASK_AGAIN, ASK_AGAIN_HI) if again else L(s, ASK_ABOUT_HER, ASK_ABOUT_HER_HI)


def about_her(sid, s, said):
    """First visit: her name and days since delivery, asked once, by voice."""
    got = brain.ask_json(ABOUT_HER, f'Sakhi asked: "{asked_for(s)}"\nShe said: {said}')
    name, days = (got.get("name") or "").strip().title(), got.get("days")
    if name.lower() in NOT_HER_NAME:
        name = ""
    if not name and days is None:
        s["asked"] = False      # she asked something else first: answer that, ask about her later
        return None
    s.setdefault("name", None)
    s["name"] = name or s["name"]
    if isinstance(days, int) and days >= 0:
        s["days"] = days
    if not s["name"]:
        return {"kind": "hello", "say": L(s, "What is your name?", "आपका नाम क्या है?")}
    if s.get("days") is None:
        return {"kind": "hello", "say": L(s, f"Thank you {s['name']}. How many days since your delivery?",
                                          f"शुक्रिया {s['name']}। डिलीवरी को कितने दिन हुए?")}
    db.add_mother(sid, s["name"], s["days"])
    return {"kind": "hello", "say": L(
        s, f"Thank you {s['name']}, {since(s['days'])}. Ask me anything, like about food, breastfeeding or advice "
           "from home.",
        f"शुक्रिया {s['name']}, {since(s['days'], True)}। मुझसे कुछ भी पूछो, जैसे खाने, दूध पिलाने या घर की किसी "
        "सलाह के बारे में।")}


REOPEN = 10 * 60   # seconds: Talk opened again within this is the same visit


def opener(sid):
    """What Sakhi says when she opens the app: who she is today, and a follow-up."""
    s = session(sid)
    m = db.mother(sid)
    if not m:
        s["asked"] = True
        say = still_to_ask(s)
        if s.get("name"):   # she told her name earlier in this visit: greet her by it, ask only the days
            say = "Namaste " + say if s.get("lang") != "hi" else "नमस्ते " + say
        return {"kind": "hello", "say": say}
    # She opens Talk again soon after: a short "I'm here", not the whole greeting and the same question again.
    if time.time() - s.get("greeted", 0) < REOPEN:
        s["greeted"] = time.time()
        return {"kind": "hello", "say": L(s, f"Yes {m['name']}, I'm here. What would you like to ask?",
                                          f"हाँ {m['name']}, मैं यहीं हूँ। बताइए, क्या पूछना है?")}
    s["greeted"] = time.time()
    day = L(s, f"Namaste {m['name']}, {since(m['day'])}.", f"नमस्ते {m['name']}, {since(m['day'], True)}।")
    # A danger sign or SOS in the last two days is followed up once (saved as a turn, so "I'm better now" is understood).
    # Her own words are never read back: a transcript reads badly aloud, and self-harm words never are.
    alert = db.recent_alert(sid)
    if alert and not db.followed_up(sid, alert["at"]):
        baby = personal.names(db.baby(sid))
        say = day + L(s, *{
            "mind": (" Last time you were feeling very low. How are you feeling now? Tele-MANAS 14416 is always open.",
                     " पिछली बार आपका मन बहुत भारी था। अब कैसा लग रहा है? टेली-मानस 14416 हमेशा खुला है।"),
            "sos": (" Last time you pressed the help button. How are you now? If you still don't feel well, please "
                    "call 108.",
                    " पिछली बार आपने मदद का बटन दबाया था। अब कैसी हैं? अगर अभी भी ठीक नहीं लग रहा, तो 108 को "
                    "ज़रूर बुलाइए।"),
            "baby": (f" Last time you were worried about {baby['en']['baby']}. How is {baby['en']['baby']} now? If it "
                     "is still happening, please call 108.",
                     f" पिछली बार आप {baby['hi']['baby_ko']} लेकर परेशान थीं। अब {baby['hi']['baby']} "
                     f"{'कैसी' if baby['hi']['raha'] == 'रही' else 'कैसा'} है? अगर "
                     "अभी भी वैसा ही है, तो 108 को ज़रूर बुलाइए।"),
            "mother": (" Last time you weren't feeling well. How are you now? If it is still happening, please call 108.",
                       " पिछली बार आपकी तबीयत ठीक नहीं थी। अब कैसी है? अगर अभी भी वैसा ही है, तो 108 को ज़रूर "
                       "बुलाइए।"),
        }[alert["kind"] if alert["kind"] in ("sos", "baby", "mother") else "mind"])
        db.add_turn(sid, "", "followup", None, say)
        return {"kind": "hello", "say": say}
    # First, once a day, a question about her own condition (her first-run answers, personal.json): her answer goes the
    # normal way, so a warning sign in it is still caught. The mood check is offered the next time.
    ask = personal.check_in(db.profile(sid), db.baby(sid), m["day"])
    if ask and s.get("checked") != str(db.today()):
        s["checked"] = str(db.today())
        say = day + " " + L(s, ask["ask"], ask["ask_hi"])
        db.add_turn(sid, "", "hello", None, say)   # so her answer ("it itches a bit") is read as about her wound
        return {"kind": "hello", "say": say}
    if mood_due(sid, m["day"]):
        s["offer"] = "mood"
        return {"kind": "hello", "say": day + L(s, " It has been a few days. May I ask how you are? Just ten "
                                                   "short questions.",
                                                " कुछ दिन हो गए, क्या मैं आपका हाल पूछूँ? बस दस छोटे सवाल हैं।")}
    last = db.last_card_turn(sid)
    if last and last["card"] in TOPIC:
        return {"kind": "hello", "say": day + L(
            s, f" Last time you asked about {TOPIC[last['card']]}. What would you like to know today?",
            f" पिछली बार आपने {TOPIC_HI[last['card']]} के बारे में पूछा था। आज क्या जानना है?")}
    return {"kind": "hello", "say": day + L(s, " What would you like to know today?", " आज क्या जानना है?")}


def handle(sid, said):
    s = session(sid)
    kitchen_asked = s.pop("kitchen", None)   # Sakhi just asked what is at home: only this turn may answer it
    kinds = safety.kinds(said)
    if kinds:
        return danger(sid, kinds, said, "code")
    if safety.HURT.search(safety.plain(said)):   # someone at home hurts her: 181 and 112, and nothing else (safety.py)
        h = safety.HURT_HELP
        return {"kind": "danger", "say": L(s, h["say"], h["say_hi"]), "call": L(s, h["call"], h["call_hi"]),
                "tell": None, "hospital": False}
    if BYE.search(said):   # before the offer: "Ok, sure. Bye bye" is a goodbye, not a yes to the mood check
        s.update(mood=None, scores=[], offer=None, paused=None)
        return {"kind": "bye", "say": L(s, *BYE_SAY)}
    if HOW_KNOW.search(said):
        return {"kind": "about", "say": L(s, *SOURCES)}
    if ABOUT_RE.search(said):
        return about(s)
    m = db.mother(sid)
    if not m and (s["asked"] or not s.get("tried")):   # typed or chip first, before any hello: try once
        s["tried"] = True
        reply = about_her(sid, s, said)
        if reply:
            return reply
    declined = s["offer"] in ("mood", "resume") and DECLINE.search(said)   # "No, I don't want to answer"
    if (s["mood"] is not None or s["offer"] in ("mood", "resume")) and LATER.search(said) or declined:
        # Nothing is scored or saved, so the check stays due: Sakhi offers it again next time.
        s.update(mood=None, scores=[], offer=None, paused=None)
        return {"kind": "general", "say": L(s, *LATER_SAY)}
    if s["mood"] is not None:
        reply = mood_step(sid, s, said)
        if reply:
            return reply
        # Not an answer: the check is paused, so this goes the normal way (the model's danger check too).
        reply = handle(sid, said)
        if reply["kind"] not in ("danger", "mood"):   # a danger card stays alone on screen
            s["offer"] = "resume"   # "okay, go on" picks the check up again
            if not reply.pop("chat", False):   # after "one second, the baby is crying" Sakhi just waits
                reply["say"] += " " + L(s, "Shall we go back to the questions?", "क्या हम सवालों पर वापस चलें?")
        return reply
    if s["offer"] == "resume":
        s["offer"] = None
        if YES.search(said):
            i = s["mood"] = s.pop("paused")
            return {"kind": "mood", "say": question(s, i), "progress": f"{i + 1} / {len(mood.QUESTIONS)}"}
    if s["offer"] == "mood":
        s["offer"] = None
        if YES.search(said):
            return start_mood(s)
    if kitchen_asked and (reply := kitchen_answer(sid, s, said)):   # her answer to "what is at home?"
        return reply
    if MY_PLAN.search(said) or (WHAT_EAT.search(said) and knowledge.topics_in(said) <= {"meals", "energy"}
                                and not kitchen_fresh(sid)):
        return ask_kitchen(sid, s)
    if ASK_ME.search(said):
        return start_mood(s)
    if MOOD_ASK.search(said):
        intent = {"intent": "mood"}
    elif ELDERS.search(said):
        intent = {"intent": "elders"}
    else:
        cards = "\n".join(f"{c['id']}: {c['myth']}" for c in CARDS)
        intent = brain.ask_json(ROUTER.format(cards=cards), with_context(sid, said))
        if intent.get("danger"):   # the model can add a danger the patterns missed, and says whose it is
            who = {"mind": ["mind"], "baby": ["baby"], "mother": ["mother"], "both": ["baby", "mother"]}.get(
                intent.get("danger_for"), ["baby" if safety.ABOUT_BABY.search(said) else "mother"])
            return danger(sid, who, said, "model")
    what = intent.get("intent")
    # A follow-up on the card she was just given ("aur kitna?") gets an answer, not the same card again.
    if what == "card" and intent.get("card") == just_answered_card(sid):
        what = "other"
    if what == "card" and intent.get("card") in BY_ID:
        return card_reply(s, BY_ID[intent["card"]])
    if what == "mood":   # a feeling: answered first, then the check is offered (a "yes" starts it), once
        got = word(general_prompt(sid, s, m) + FEEL, with_context(sid, said))
        last = db.recent_turns(sid, n=1)
        offered = bool(last) and last[0]["reply"].endswith(L(s, *OFFER_MOOD))
        s["offer"] = "mood"
        return {"kind": "general", "say": f"{got.get('say') or ''} {'' if offered else L(s, *OFFER_MOOD)}".strip()}
    if what == "vaccine" and m and (v := next_vaccine(sid, m["day"])):
        return vaccine_reply(s, v, (db.baby(sid) or {}).get("name"))
    if what == "elders":
        last = db.last_card_turn(sid)
        if not last or last["card"] not in BY_ID:
            what = "other"   # nothing to tell them yet: answer her the normal way
    if what == "elders":
        card = BY_ID[last["card"]]
        # Always Hindi: the note is played to her elders, whatever language she uses with Sakhi.
        prompt = ELDER_NOTE.format(script=SCRIPT["hi"], greet="माँजी, प्रणाम।",
                                   about=her_story(sid))
        note = brain.ask_json(prompt, card["say_hi"]).get("say", "")
        return {"kind": "elders", "say": note, "source": {"name": card["source"], "url": card["url"]}}
    if what == "plan":   # her kitchen told in the last week: answered from it (her_story), not asked again
        if kitchen_fresh(sid):
            what = "other"
        else:
            return ask_kitchen(sid, s)
    if what == "greeting":
        return greet(sid, s, m)
    if what == "chat":
        got = word(CHAT.format(name=m["name"] if m else "the mother", script=SCRIPT[lang_code(s["lang"])]),
                             with_context(sid, said))
        if got.get("say"):
            return {"kind": "general", "say": got["say"], "chat": True}
    if what == "about":
        return about(s)
    if what == "thanks":
        return {"kind": "general", "say": L(s, "You're welcome. Ask me anything else.",
                                             "कोई बात नहीं। और कुछ पूछना हो तो बोलिए।")}
    # About food: the verified facts for her (knowledge.py), chosen in code; the model only says them simply. A
    # question with facts for it is about her food, so the router cannot call it off-topic ("Is jaggery healthier
    # than sugar?"); the second check below still runs.
    v = knowledge.view(db.profile(sid), m)
    facts = knowledge.facts_for(v, said)
    if not facts and what == "other" and len(said.split()) <= 6 and (last := db.recent_turns(sid, n=1)):
        facts = knowledge.facts_for(v, last[0]["said"])   # a follow-up ("how many cups?") keeps the facts it follows
    if what == "off_topic" and facts:
        what = "other"
    if what != "other":      # off_topic, or anything the router did not name: never answered
        return off_topic(s)
    prompt = general_prompt(sid, s, m)
    if facts:
        prompt += FACTS.format(facts=knowledge.context(facts))
    got = word(prompt, with_context(sid, said))
    if got.get("in_scope") is not True or not got.get("say"):   # the second check: when unsure, she declines
        return off_topic(s)
    by = ", ".join(knowledge.orgs(facts))
    return {"kind": "general", "say": got["say"],
            "source": {"name": L(s, f"{by}: please confirm with your doctor" if by else
                                 "General guidance, please confirm with your doctor",
                                 f"{by}: अपने डॉक्टर से ज़रूर पूछें" if by else "सामान्य जानकारी, अपने डॉक्टर से ज़रूर पूछें"),
                       "url": knowledge.SOURCES[facts[0]["sources"][0]["id"]]["url"] if facts else ""}}


# The model that words her answers (GENERAL, FEEL, CHAT). The router and scorer stay on brain.LLM_MODEL (fast).
# 8 Dec, the same tricky questions to both: qwen named paracetamol (no medicine names is our rule); gpt-oss-120b
# at medium reasoning kept every rule and sounded like a person, about 1 s slower. Empty: everything on LLM_MODEL.
GENERAL_MODEL = os.getenv("GENERAL_MODEL", "openai/gpt-oss-120b") or None


def word(system, user):
    return brain.ask_json(system, user, model=GENERAL_MODEL) if GENERAL_MODEL else brain.ask_json(system, user)


def general_prompt(sid, s, m):
    name, day = (m["name"], m["day"]) if m else ("the mother", "a few days")
    return GENERAL.format(name=name, day=day, script=SCRIPT[lang_code(s["lang"])], about=her_story(sid),
                          ask="her doctor or the nearest hospital")


def kitchen_names(s, have):
    """"dal, rice and milk": her kitchen in her language, in meals.json's order."""
    names = [meals.KITCHEN[k][lang_code(s["lang"])] for k in meals.KITCHEN if k in have]
    if len(names) < 2:
        return "".join(names)
    return ", ".join(names[:-1]) + L(s, " and ", " और ") + names[-1]


def sort_extras(extra, old):
    """Her own items, each filed under a kitchen id: what was filed before is kept, the new ones in one model call.
    If the model can't say, the section's own food stands in (meals.GROUP_FOOD), or nothing."""
    known = {(e["name"].lower(), e["group"]): e.get("as") for e in old or []}
    new = [e for e in extra if (e["name"].lower(), e["group"]) not in known]
    if new:
        kitchen = "\n".join(f"{k}: {v['en']}" for k, v in meals.KITCHEN.items())
        items = "\n".join(f"- {e['name']} (section: {e['group']})" for e in new)
        try:
            got = brain.ask_json(KITCHEN_SORT.format(kitchen=kitchen), items).get("items") or []
        except (httpx.HTTPError, brain.NoKey, ValueError):
            got = []
        said = {str(g.get("name", "")).lower(): g.get("as") for g in got if isinstance(g, dict)}
        for e in new:
            k = said.get(e["name"].lower())
            known[(e["name"].lower(), e["group"])] = k if k in meals.KITCHEN else meals.GROUP_FOOD.get(e["group"])
    return [{**e, "as": known[(e["name"].lower(), e["group"])]} for e in extra]


def recipe_ok(r, diet, problems):
    """A recipe she may see: whole, her diet kept, nothing sweet with high sugar, no health claim or brand."""
    if not isinstance(r, dict) or not isinstance(r.get("name"), str) or not isinstance(r.get("steps"), list):
        return False
    steps = [x for x in r["steps"] if isinstance(x, str) and x.strip()]
    if not 2 <= len(steps) <= 8:
        return False
    text = " ".join([r["name"], *steps, *[str(u) for u in r.get("uses") or []]])
    if diet in NOT_FOR and NOT_FOR[diet].search(text):
        return False
    if "sugar" in problems and SWEET.search(text):
        return False
    return not CLAIMS.search(text)


RECIPES = {}   # cooked once per meal, kitchen, diet, health and language: the same tap gives the same recipe


def kitchen_fresh(sid):
    """She told Sakhi what is in her kitchen within the last week."""
    told = ((db.profile(sid) or {}).get("habits") or {}).get("have_on")
    return bool(told) and (db.today() - db.dt.date.fromisoformat(told)).days <= KITCHEN_FRESH_DAYS


def meal_now(slots):
    """The meal for this hour: the next one from now; in the small hours, the night-feed snack."""
    h = db.dt.datetime.now().hour
    if h < 5:
        return slots[-1]
    return next((x for x in slots if x["hour"] >= h), slots[-1])


def ask_kitchen(sid, s):
    """She asked for her own diet plan: how a day of small meals keeps her energy steady (meals.json's note, sourced),
    then what she has at home. Her next words are read as her kitchen (kitchen_answer)."""
    habits = (db.profile(sid) or {}).get("habits") or {}
    note = meals.NOTES["always"]
    ask = L(s, *KITCHEN_AGAIN).format(kitchen_names(s, habits["have"])) if habits.get("have") else L(s, *KITCHEN_ASK)
    s["kitchen"] = True
    return {"kind": "general", "say": f"{L(s, note['en'], note['hi'])} {ask}{'' if habits.get('diet') else L(s, *DIET_ASK)}",
            "source": {"name": meals.DATA["source"], "url": meals.DATA["url"]}}


def kitchen_answer(sid, s, said):
    """Her kitchen, read into meals.json ids, saved in her profile (habits["have"]), and her plan made from it.
    None when she said something else: then her words go the normal way."""
    p = db.profile(sid) or {}
    old = p.get("habits") or {}
    kitchen = "\n".join(f"{k}: {v['en']} ({v['words']})" if v["words"] else f"{k}: {v['en']}" for k, v in meals.KITCHEN.items())
    got = brain.ask_json(KITCHEN_READ.format(kitchen=kitchen), said)
    have = [k for k in meals.KITCHEN if k in (got.get("have") or [])]
    if got.get("everything"):
        have = list(meals.KITCHEN)
    elif got.get("same") and not have:
        have = old.get("have") or []
    diet = got.get("diet") if got.get("diet") in meals.DIETS else None
    staple = got.get("staple") if got.get("staple") in meals.STAPLES else None
    if got.get("answer") is False or not (have or diet or staple):
        return None
    if not diet and not old.get("diet"):   # not said: what her kitchen shows (eggs or meat in it are hers to eat)
        diet = "nonveg" if {"meat", "fish"} & set(have) else "egg" if "egg" in have else "veg"
    if not staple and not old.get("staple"):
        grains = {"roti": {"atta", "millet", "ragi"} & set(have), "rice": {"rice", "idli_dosa"} & set(have)}
        staple = "both" if all(grains.values()) or not any(grains.values()) else "roti" if grains["roti"] else "rice"
    habits = {"diet": diet or old["diet"], "staple": staple or old["staple"], "times": old.get("times") or meals.DEFAULT_TIMES,
              "have": have or old.get("have") or [], "have_on": db.today().isoformat()}
    db.set_profile(sid, p | {"habits": habits, "plan_shift": 0})
    m = db.mother(sid)
    day = m["day"] if m else db.today().toordinal()
    plan = meals.plan(habits, p, day)
    now = meal_now(plan["slots"])
    hi = lang_code(s["lang"]) == "hi"
    say = L(s, *KITCHEN_DONE).format(now["title_hi"] if hi else now["title"].lower(),
                                     now["options"][0]["hi" if hi else "en"])
    if not all(x["home"] for x in plan["slots"]):
        say += L(s, *KITCHEN_SHORT)
    return {"kind": "general", "say": say, "plan": True,
            "source": {"name": meals.DATA["source"], "url": meals.DATA["url"]}}


def greet(sid, s, m):
    """A hello in the middle of a conversation: a short hello back, never the whole opening again."""
    if not m:
        s["asked"] = True
        return {"kind": "hello", "say": L(s, "Namaste! What is your name, and how many days since your delivery?",
                                          "नमस्ते! आपका नाम क्या है, और डिलीवरी को कितने दिन हुए?")}
    if mood_due(sid, m["day"]):
        s["offer"] = "mood"
        return {"kind": "hello", "say": L(s, f"Namaste {m['name']}! May I ask how you have been these days?",
                                          f"नमस्ते {m['name']}! क्या मैं पूछूँ, आजकल आप कैसी हो?")}
    return {"kind": "hello", "say": L(s, f"Namaste {m['name']}! Tell me, what is on your mind today?",
                                      f"नमस्ते {m['name']}! बताइए, आज क्या बात करनी है?")}


def vaccine_reply(s, v, baby=None):
    """Her baby's next vaccine visit, from the national schedule (vaccines.json), in code."""
    full = next(x for x in VACCINES if x["day"] == v["day"])
    at = lambda w: w.lower() if w.lower().startswith("at ") else "at " + w   # noqa: E731  "At birth", "6 weeks"
    n = v["in"]
    whose = f"{baby}'s" if baby else "Your baby's"
    when = L(s, "today" if n == 0 else "tomorrow" if n == 1 else f"in {n} days",
             "आज" if n == 0 else "कल" if n == 1 else f"{n} दिन बाद")
    return {"kind": "card", "card": None, "source": {"name": full["source"], "url": full["url"]},
            "say": L(s, f"{whose} next vaccines are "
                        f"{at(v['when'])}, {when}: {full['looks'].lower()}. "
                        "You can mark them as given in the Baby tab.",
                     f"{baby or 'बच्चे'} के अगले टीके {v['when_hi']} पर हैं, यानी {when}: {full['looks_hi']}। लगने के बाद बेबी "
                     "वाले हिस्से में निशान लगा देना।")}


def just_answered_card(sid):
    """The card of Sakhi's last reply in this conversation, if her last reply was a card."""
    last, latest = db.last_card_turn(sid), db.recent_turns(sid, n=1)
    return last["card"] if last and latest and latest[0]["reply"] == last["reply"] else None


def with_context(sid, said):
    """Her words now, after the last few exchanges of this conversation, so a follow-up ("aur kitna?") is understood.
    Only the router and the general answer see it. The danger check in code reads her words alone."""
    rows = db.recent_turns(sid)
    if not rows:
        return said
    earlier = "\n".join((f"Mother: {r['said']}\n" if r["said"] else "") + f"Sakhi: {r['reply']}" for r in rows)
    return f"Earlier in this conversation:\n{earlier}\n\nNow she says: {said}"


def off_topic(s):
    return {"kind": "off_topic", "say": L(s, OFF_TOPIC, OFF_TOPIC_HI)}


def about(s):
    return {"kind": "about", "say": L(s, ABOUT, ABOUT_HI)}


def respond(sid, said):
    try:
        reply = handle(sid, said)
    except brain.NoKey as e:
        return {"heard": said, "error": f"{e}: add it to .env and restart."}
    except httpx.HTTPError as e:
        # Every model busy or down: a gentle line in her language, spoken, never an English error on her screen.
        print(f"[turn] model call failed: {type(e).__name__}", flush=True)
        s = session(sid)
        return spoken({"kind": "general", "say": L(s, "Sorry, I couldn't think of an answer just now. Please ask me "
                                                      "that again.",
                                                   "माफ़ करना, अभी जवाब नहीं सूझा। एक बार फिर से पूछिए।")}, heard=said)
    reply.pop("chat", None)   # handle()'s own marker for small talk
    if reply["kind"] in ("about", "general", "off_topic", "card", "elders") and not db.mother(sid):
        s = session(sid)
        s["asked"] = True   # her next words are read as her name and days again
        reply["say"] += " " + still_to_ask(s, again=True)
    db.add_turn(sid, said, reply["kind"], reply.get("card"), reply["say"])
    return spoken(reply, heard=said)


def spoken(reply, **extra):
    """The text goes back at once; the phone fetches the voice from /api/voice while it is made."""
    h = voice.prepare(reply["say"])
    reply.update(extra, audio=f"/api/voice/{h}.mp3" if h else None)
    return reply


@app.get("/api/voice/{h}.mp3")
def voice_file(h: str):
    # The whole file, with its length and byte ranges: an iPhone plays nothing until it has those (voice.py).
    if p := voice.wait(h):
        return FileResponse(p, media_type="audio/mpeg")
    return JSONResponse({"error": "no voice"}, status_code=404)


def use_lang(sid, lang):
    """The page sends its language with every call; switching takes effect on the next line."""
    session(sid)["lang"] = lang_code(lang)


@app.post("/api/hello")
def hello(sid: str = Form("demo"), lang: str = Form("hi")):
    """Sakhi speaks first when the conversation opens."""
    use_lang(sid, lang)
    return spoken(opener(sid))


@app.post("/api/turn")
def turn(audio: UploadFile = File(...), sid: str = Form("demo"), lang: str = Form("hi")):
    use_lang(sid, lang)
    try:
        said, spoke = brain.transcribe(audio.file.read(), audio.filename or "speech.webm")
    except brain.NoKey as e:
        return {"error": f"{e}: add it to .env and restart."}
    except httpx.HTTPError as e:
        code = getattr(getattr(e, "response", None), "status_code", None)
        print(f"[turn] speech-to-text failed: {type(e).__name__} {code or ''}", flush=True)
        return {"error": f"Speech-to-text failed ({type(e).__name__}{f' {code}' if code else ''}). Try again."}
    if not said:
        return {"heard": "", "kind": "silence", "say": "", "audio": None}
    session(sid)["lang"] = spoke   # she spoke Hindi or English: Sakhi answers in it, from this line on
    print(f"[turn] {sid} ({spoke}): {said}", flush=True)
    return {**respond(sid, said), "lang": spoke}


@app.post("/api/say")
def say(text: str = Form(...), sid: str = Form("demo"), lang: str = Form("hi")):
    """Typed fallback for a phone with no mic permission, and for tests."""
    use_lang(sid, lang)
    return respond(sid, text.strip())


SOS_QUIET_MINUTES = 10


@app.post("/api/sos")
def sos(sid: str = Form(...), via: str = Form("button")):
    """SOS in the app: recorded at once (her next visit opens with a follow-up), and a ready message to her trusted
    person. Pressing again within 10 minutes records no second one, so a frightened mother tapping five times
    counts once. `via` says what she pressed (button, 108, 112)."""
    last = db.recent_alert(sid, hours=SOS_QUIET_MINUTES / 60)
    sent = not (last and last["kind"] == "sos")
    if sent:
        raise_alert(sid, "sos", "", f"SOS pressed in the app ({via}). Call her now.", "app")
    return {"ok": True, "sent": sent, "tell": tell(sid, "sos", session(sid))}


@app.post("/api/forget")
def forget(sid: str = Form(...)):
    """Demo reset: start again as a new mother."""
    db.forget(sid)
    sessions.pop(sid, None)
    return {"ok": True}


db.seed_demo()

# ---- Login and first run (plan/03, plan/05): her number is her id, the same one a phone call uses ----
PHONE = re.compile(r"^\+91[6-9]\d{9}$")
# A name is letters (Latin or Devanagari, with its vowel signs), spaces, . ' -: nothing a prompt could misread.
NAME_OK = re.compile(r"[^A-Za-zऀ-ॿ\s.'-]")


def clean_name(n):
    return NAME_OK.sub("", n or "").strip()[:40]


@app.post("/api/login")
def login(phone: str = Form(...), name: str = Form(""), lang: str = Form("hi")):
    """No OTP (SMS to Indian numbers needs DLT registration). A number that finished the first run goes straight
    to Ghar; one Sakhi knows only from a call gets the first run with her name and days filled in.
    ponytail: anyone who types her number sees her history. Real launch: OTP or a missed-call check."""
    phone = re.sub(r"[\s-]", "", phone)
    if not PHONE.match(phone):
        return JSONResponse({"error": "phone must be +91 and 10 digits starting 6-9"}, status_code=400)
    sid, m = f"tel:{phone}", db.mother(f"tel:{phone}")
    p = db.profile(sid)
    return {"sid": sid, "known": p is not None, "name": m["name"] if m else clean_name(name) or None,
            "day": m["day"] if m else None, "lang": lang_code((p or {}).get("lang", lang))}


class Consent(BaseModel):
    remember: bool
    tell_mood: bool = True   # after a high mood score, offer to tell her trusted person


class FirstRun(BaseModel):
    """Her seven answers (* = she may skip) and her consent."""
    sid: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=60)
    lang: Literal["en", "hi", "hinglish"] = "hi"   # "hinglish": a phone not yet updated; stored as "en"
    days: int = Field(ge=0, le=1100)                                   # 1 Delivery kab hui?
    birth: Literal["normal", "operation"]                              # 2
    first_baby: bool                                                   # 3
    problems: list[Literal["bp", "low_blood", "sugar", "tear", "bleeding", "thyroid", "other"]] | None = None  # 4*
    problems_other: str | None = Field(None, max_length=120)          # 4* "Something else", in her own words
    baby_sex: Literal["girl", "boy"] | None = None                     # 5*
    baby_name: str | None = Field(None, max_length=40)                 # 5*
    birth_kg: float | None = Field(None, ge=0.5, le=6)                 # 6*
    feeding: Literal["breast_only", "formula_too"]                     # 7
    person_relation: Literal[tuple(RELATION) + ("other",)] | None = None   # 8* who to tell if she needs help
    person_name: str | None = Field(None, max_length=40)                    # 8*
    person_phone: str | None = Field(None, pattern=r"^\+91[6-9]\d{9}$")   # 8* needed for a person
    consent: Consent


@app.post("/api/profile")
def save_profile(a: FirstRun):
    """The first run, saved: her name and delivery date, her profile, her baby (born = the delivery date)."""
    if not a.consent.remember:
        return JSONResponse({"error": "remembering her is required"}, status_code=400)
    if a.person_relation and not a.person_phone:
        return JSONResponse({"error": "a trusted person needs a phone number"}, status_code=400)
    name = clean_name(a.name)
    if not name:
        return JSONResponse({"error": "name"}, status_code=400)
    db.add_mother(a.sid, name, a.days)
    other = " ".join((a.problems_other or "").split()).strip(' "') if "other" in (a.problems or []) else ""
    old = db.profile(a.sid) or {}   # her food habits and plan stay if she does the first run again
    db.set_profile(a.sid, {**{k: old[k] for k in ("habits", "plan_shift") if k in old},
                           "birth": a.birth, "first_baby": a.first_baby, "problems": a.problems,
                           "problems_other": other or None,
                           "feeding": a.feeding, "lang": lang_code(a.lang),
                           "person": {"relation": a.person_relation, "name": clean_name(a.person_name) or None,
                                      "phone": a.person_phone} if a.person_relation else None,
                           "consent": {**a.consent.model_dump(), "at": db.now()}})
    db.set_baby(a.sid, clean_name(a.baby_name) or None, a.baby_sex, db.mother(a.sid)["delivered"], a.birth_kg)
    session(a.sid).update(lang=a.lang, asked=False)
    return {"ok": True, **me(a.sid)}


@app.get("/api/history")
def history(sid: str):
    """Mere sawaal: what she asked and Sakhi's answer, newest first. A card asked twice shows once (the latest)."""
    m = db.mother(sid)
    delivered = db.dt.date.fromisoformat(m["delivered"]) if m else None
    items, seen = [], set()
    for t in db.answers(sid):
        if t["card"]:
            if t["card"] in seen:
                continue
            seen.add(t["card"])
        card = BY_ID.get(t["card"]) if t["card"] else None
        h = voice.prepare(t["reply"], now=False)   # replay: on disk, or made only if she plays it
        items.append({
            "id": t["id"], "at": t["at"], "said": t["said"], "say": t["reply"], "kind": t["kind"], "card": t["card"],
            "day": (db.dt.date.fromisoformat(t["at"][:10]) - delivered).days if delivered else None,
            "source": {"name": card["source"], "url": card["url"]} if card else None,
            "audio": f"/api/voice/{h}.mp3" if h else None,
        })
    return {"items": items}


def next_vaccine(sid, day):
    """Her baby's next vaccine visit not yet marked (the national schedule, so true anywhere in India), or None."""
    marks = db.vaccines(sid)
    v = next((v for v in VACCINES if v["day"] >= day and not marks.get(v["day"])), None)
    return {"day": v["day"], "when": v["when"], "when_hi": v["when_hi"], "in": v["day"] - day} if v else None


@app.get("/api/me")
def me(sid: str):
    """Ghar: who she is today, her baby's next vaccine visit, whether a mood check is due, and a tip of the day.
    {} until she has told Sakhi her name and days."""
    m = db.mother(sid)
    if not m:
        return {}
    day = m["day"]
    tip = CARDS[day % len(CARDS)]   # a different sourced card each day, never a model's words
    return {
        "name": m["name"], "day": day, "moods": [r["score"] for r in db.moods(sid)],
        "ready": db.profile(sid) is not None, "baby": db.baby(sid),
        "person": person(sid),   # her trusted person (None: she chose no one)
        "next_vaccine": next_vaccine(sid, day),
        "for_you": personal.for_her(db.profile(sid), db.baby(sid), day)[:3],   # her own tips, sourced
        "mood_due": mood_due(sid, day),
        "feeling_today": next((f["face"] for f in db.feelings(sid, 1)), None),   # her face today, if she tapped one
        "tip": {"id": tip["id"], "say": tip["say"], "say_hi": tip["say_hi"], "source": tip["source"], "url": tip["url"]},
    }


@app.get("/api/timeline")
def timeline(sid: str):
    """Safar, "Ab tak": what has happened so far, newest first. Facts only; the app says them in her language.
    Thoughts of self-harm stay off it: her phone is often the family's phone. A mood alert is the mood item itself."""
    m = db.mother(sid)
    delivered = db.dt.date.fromisoformat(m["delivered"]) if m else None

    def day(at):
        return (db.dt.date.fromisoformat(at[:10]) - delivered).days if delivered else None

    items, seen = [], set()
    for t in db.answers(sid):                       # newest first: a topic asked twice shows once, the latest
        if t["card"] in seen:
            continue
        if t["card"]:
            seen.add(t["card"])
        items.append({"at": t["at"], "kind": "question", "topic": TOPIC.get(t["card"]),
                      "topic_hi": TOPIC_HI.get(t["card"])})
    for r in db.moods(sid):
        level = "high" if r["score"] >= mood.LIKELY else "mid" if r["score"] >= mood.POSSIBLE else "ok"
        items.append({"at": r["at"], "kind": "mood", "level": level})
    for a in db.alerts_for(sid):
        if a["kind"] in ("mother", "baby", "sos"):
            items.append({"at": a["at"], "kind": "alert", "alert": a["kind"], "done": bool(a["done"])})
    when = {v["day"]: v for v in VACCINES}
    for r in db.vaccine_marks(sid):
        if r["stop"] in when:
            v = when[r["stop"]]
            items.append({"at": r["at"], "kind": "vaccine", "status": r["status"], "when": v["when"],
                          "when_hi": v["when_hi"]})
    items.sort(key=lambda i: i["at"], reverse=True)
    for i in items:
        i["day"] = day(i["at"])
    # What comes next: every vaccine visit with her mark (the app picks the next one by her day), and the mood check.
    vaccines = [{k: v[k] for k in ("day", "when", "when_hi", "status")} for v in baby(sid)["visits"]]
    return {"day": m["day"] if m else None, "items": items[:30],
            "feelings": [{"day": (db.dt.date.fromisoformat(f["day"]) - delivered).days if delivered else None,
                          "face": f["face"]} for f in db.feelings(sid)], "vaccines": vaccines, "mood_due_in": mood_due_in(m, sid) if m else None}


def food_plan(sid):
    """Today's seven small meals for her, from her food habits and first-run answers (meals.py). No habits yet:
    the app asks what she eats first."""
    p, m = db.profile(sid) or {}, db.mother(sid)
    habits = p.get("habits")
    day = m["day"] if m else db.today().toordinal()
    out = {"habits": habits, "times": meals.time_choices(), "pantry": meals.pantry(),
           "source": meals.DATA["source"], "url": meals.DATA["url"], "need": feeding_need(p, m["day"] if m else None)}
    return out | (meals.plan(habits, p, day, p.get("plan_shift", 0)) if habits else {"slots": [], "notes": [], "kitchen": []})


def feeding_need(p, day):
    """For the plan's "all meals eaten" card: the extra a breastfeeding mother needs a day, from ICMR-NIN (the fact's
    `numbers`, which are for the food plan only), for her baby's age. None if she doesn't breastfeed, or after a year.
    What she ate is never counted in calories: our meals have no sourced amounts (CLAUDE.md)."""
    fact = next(f for f in knowledge.FACTS if f["id"] == "more_food_while_feeding")
    if p.get("feeding") not in fact["applies"]["feeding"] or day is None or day > 365:
        return None
    first = day < 183
    n = fact["numbers"]["0-6_months" if first else "7-12_months"]
    kcal, g = n["extra_kcal"], f"{n['extra_protein_g']:g}"
    return {"en": f"A feeding mother needs about {kcal} extra calories and {g} g extra protein a day "
                  f"{'in her baby’s first six months' if first else 'from six to twelve months'}. Small meals through "
                  "the day, like today's, make that easier.",
            "hi": f"दूध पिलाने वाली माँ को {'बच्चे के पहले छह महीनों में' if first else 'छह से बारह महीने तक'} रोज़ "
                  f"लगभग {kcal} कैलोरी और {g} ग्राम प्रोटीन ज़्यादा चाहिए। आज की तरह दिन भर थोड़ा-थोड़ा खाने से यह "
                  "आसान होता है।",
            "source": fact_sources(fact["id"])[:1]}   # the numbers are ICMR-NIN's (the fact's first source)


@app.post("/api/recipe")
def recipe(sid: str = Form(...), meal: str = Form(...), lang: str = Form("hi")):
    """A cooking idea for one meal of her plan, from her own kitchen, in her language. Checked in code (recipe_ok);
    after two tries that fail the check, she gets an honest "not now" instead."""
    p = db.profile(sid) or {}
    habits = p.get("habits") or {}
    option = next((o for slot in meals.SLOTS for o in slot["options"] if o["id"] == meal), None)
    if not option or not habits:
        return JSONResponse({"error": "unknown meal, or no food habits yet"}, status_code=400)
    diet, problems = habits["diet"], set(p.get("problems") or [])
    rank = meals.DIETS.index(diet)
    hi = lang_code(lang) == "hi"
    shown = {meals.KITCHEN[k]["en"]: meals.KITCHEN[k]["hi" if hi else "en"] for k in meals.KITCHEN if k in (habits.get("have") or [])}
    shown |= {e["name"]: e["name"] for e in habits.get("extra") or []
              if not e.get("as") or meals.DIETS.index(meals.KITCHEN[e["as"]].get("diet", "veg")) <= rank}
    names = list(shown)   # her kitchen as the model reads it (English names, her own items as she typed them)
    key = (meal, tuple(sorted(names)), diet, "sugar" in problems, "bp" in problems, hi)
    if key not in RECIPES:
        m = db.mother(sid)
        prompt = RECIPE.format(name=m["name"] if m else "the mother", meal=option["en"],
                               kitchen=", ".join(names) or "the usual Indian home kitchen", script=SCRIPT["hi" if hi else "en"],
                               diet=RECIPE_DIET[diet],
                               sugar=" No sugar, jaggery, honey or anything sweet: she has high blood sugar." if "sugar" in problems else "",
                               bp=" Use only a little salt: she has high blood pressure." if "bp" in problems else "")
        for _ in range(2):
            try:
                got = word(prompt, option["hi" if hi else "en"])
            except httpx.HTTPError:
                break
            if recipe_ok(got, diet, problems):
                RECIPES[key] = {"name": got["name"].strip(), "steps": [x.strip() for x in got["steps"] if isinstance(x, str) and x.strip()],
                                "uses": [shown[n] for n in names if any(n.lower() in str(u).lower() or str(u).lower() in n.lower()
                                                                        for u in got.get("uses") or [])],
                                "minutes": got["minutes"] if isinstance(got.get("minutes"), int) and 0 < got["minutes"] < 240 else None}
                break
            print(f"[recipe] {meal}: failed the check, trying again", flush=True)
    if key not in RECIPES:
        return {"error": "Sakhi couldn't write this recipe just now. Please try again." if not hi else
                         "सखी अभी ये तरीका नहीं लिख पाई। थोड़ी देर में फिर से कोशिश करो।"}
    return RECIPES[key] | {"meal": meal}


def fact_sources(fact_id):
    """[{name, url}] for one nutrition.json fact: each body once, first source first."""
    fact = next(f for f in knowledge.FACTS if f["id"] == fact_id)
    out = []
    for src in fact["sources"]:
        s = knowledge.SOURCES[src["id"]]
        if all(o["name"] != s["org"] for o in out):
            out.append({"name": s["org"], "url": s["url"]})
    return out


@app.get("/api/meal")
def meal_page(sid: str, id: str):
    """One meal's own page: what it gives (a sourced line per mark), what of her kitchen it uses, her own note."""
    p = db.profile(sid) or {}
    got = meals.page(id, p.get("habits") or {}, p, fact_sources)
    return got or JSONResponse({"error": "unknown meal"}, status_code=404)


@app.get("/api/plan")
def get_plan(sid: str):
    return food_plan(sid)


@app.post("/api/plan/change")
def change_plan(sid: str = Form(...)):
    """"Change": every meal moves on to its next choices, and stays so until she changes it again."""
    p = db.profile(sid) or {}
    db.set_profile(sid, p | {"plan_shift": p.get("plan_shift", 0) + 1})
    return food_plan(sid)


@app.post("/api/habits")
def set_habits(sid: str = Form(...), diet: str = Form(...), staple: str = Form(...),
               breakfast: Annotated[int | None, Form()] = None, lunch: Annotated[int | None, Form()] = None,
               dinner: Annotated[int | None, Form()] = None, have: Annotated[str | None, Form()] = None,
               extra: Annotated[str | None, Form()] = None):
    """What she eats (veg / egg / non-veg, roti / rice / both), when she eats breakfast, lunch and dinner, and what
    is in her kitchen (have: kitchen ids, comma-separated; "" = none ticked, the plan uses every food).
    Kept in her profile; changeable any time. No times sent: her old ones, or the usual 8, 1 and 8. No have sent:
    the kitchen she told before (the planner form or Talk). extra: her own items, JSON [{name, group}], each filed
    under a kitchen id (sort_extras) so the plan can use it."""
    if diet not in meals.DIETS or staple not in meals.STAPLES:
        return JSONResponse({"error": "diet: veg|egg|nonveg, staple: roti|rice|both"}, status_code=400)
    p = db.profile(sid) or {}
    times = (p.get("habits") or {}).get("times") or meals.DEFAULT_TIMES
    times = {k: v if v is not None else times[k] for k, v in (("breakfast", breakfast), ("lunch", lunch), ("dinner", dinner))}
    if any(times[k] not in meals.ASKED[k] for k in times):
        return JSONResponse({"error": "breakfast 7-10, lunch 12-15, dinner 19-22"}, status_code=400)
    kept = {k: v for k, v in (p.get("habits") or {}).items() if k in ("have", "have_on", "extra")}
    if have is not None:   # ticked in the planner: only known ids, and only foods her diet includes
        rank = meals.DIETS.index(diet)
        ticked = {x.strip() for x in have.split(",")}
        kept = {"have": [k for k, v in meals.KITCHEN.items() if k in ticked and meals.DIETS.index(v.get("diet", "veg")) <= rank],
                "have_on": db.today().isoformat(), "extra": (p.get("habits") or {}).get("extra") or []}
    if extra is not None:
        try:
            items = json.loads(extra)
        except ValueError:
            items = []
        groups = {g["id"] for g in meals.DATA["kitchen_groups"]}
        clean, seen = [], set()
        for e in items if isinstance(items, list) else []:
            name = re.sub(r"\s+", " ", str(e.get("name", "")) if isinstance(e, dict) else "").strip()[:30]
            if name and e.get("group") in groups and name.lower() not in seen and len(clean) < 20:
                seen.add(name.lower())
                clean.append({"name": name, "group": e["group"]})
        kept["extra"] = sort_extras(clean, (p.get("habits") or {}).get("extra"))
    db.set_profile(sid, p | {"habits": {"diet": diet, "staple": staple, "times": times} | kept, "plan_shift": 0})
    return food_plan(sid)


def growth_now(day):
    """What most babies do at this age (growth.json): the last stage that has begun. Facts with a source, no advice."""
    return next((g for g in reversed(GROWTH) if day >= g["from"]), GROWTH[0])


@app.get("/api/baby")
def baby(sid: str):
    """Her baby's vaccine visits, each with what she marked ('given', 'check' = show the card next time, or none),
    and what most babies do at this age."""
    m, marks = db.mother(sid), db.vaccines(sid)
    return {"day": m["day"] if m else None, "name": (db.baby(sid) or {}).get("name"),   # "Pari this week"
            "visits": [{**v, "status": marks.get(v["day"])} for v in VACCINES],
            "now": {k: v for k, v in growth_now(m["day"]).items() if k != "from"} if m else None}


@app.post("/api/feeling")
def feeling(sid: str = Form(...), face: int = Form(...)):
    """Her one tap a day: how she feels, 1 (very low) to 5 (very good). A log for her and Safar's mood line, never a
    score: the 10-question check stays the screening."""
    if face not in range(1, 6):
        return JSONResponse({"error": "face 1-5"}, status_code=400)
    db.set_feeling(sid, face)
    return {"ok": True, "today": face}


@app.post("/api/baby/vaccine")
def mark_vaccine(sid: str = Form(...), stop: int = Form(...), status: str = Form("")):
    if stop not in VACCINE_DAYS or status not in ("given", "check", ""):
        return {"error": "unknown visit or status"}
    db.set_vaccine(sid, stop, status)
    return baby(sid)


@app.get("/api/alerts")
def get_alerts():
    rows = db.all_alerts()
    for a in rows:
        a["day"] = (db.today() - db.dt.date.fromisoformat(a["delivered"])).days if a.get("delivered") else None
        if a["kind"] == "mind":
            a["said"] = ""   # the reason says enough; her words stay off the dashboard
    return {"asha": ASHA_NAME, "alerts": rows}


@app.get("/api/asha")
def asha():
    mothers, topics = db.overview()
    for t in topics:
        t["topic"] = BY_ID[t["card"]]["myth"] if t["card"] in BY_ID else t["card"]
    when = {v["day"]: v["when"] for v in VACCINES}
    for m in mothers:
        m["teeka_check"] = [when[d] for d in m["teeka_check"] if d in when]   # "6 hafte": read her card at the visit
    return {"asha": ASHA_NAME, "mothers": [{k: m[k] for k in ("sid", "name", "day", "moods", "open", "asked", "teeka_check")}
                                          for m in mothers], "topics": topics, **get_alerts()}


@app.post("/api/alerts/{alert_id}/done")
def alert_done(alert_id: int):
    db.alert_done(alert_id)
    return {"ok": True}


@app.get("/api/status")
def status():
    return {"groq": bool(os.getenv("GROQ_API_KEY", "").strip()),
            "cartesia": bool(os.getenv("CARTESIA_API_KEY", "").strip() and voice.VOICE),
            "asha": ASHA_NAME, "asha_phone": ASHA_PHONE}


@app.get("/")
def index():
    return FileResponse(HERE / "static" / "index.html")
