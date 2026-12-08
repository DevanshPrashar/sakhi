# Sakhi: what the app does and how it is built

Sakhi is a voice friend for new mothers in India. She speaks Hindi or English, answers questions about her own and her baby's health with sourced answers, catches danger signs, checks her mood, plans her food and tracks her baby's vaccines. There is no end date: Sakhi stays as long as the mother keeps using her.

Built by Team Qurie (Devansh, Divya) for *India Runs on Voice* (Scaler × Wispr Flow). Finale: 13 Dec 2026.

State of `main` on 7 Dec 2026 (commit `47ab30a`).

---

## 1. The big picture

There are two parts, and one server behind both:

| Part | Folder | Who uses it | Where it runs |
|---|---|---|---|
| **Sakhi server** | `app/` | Both front ends | FastAPI on port 8020 (local) or Render (live) |
| **Mother's app** (the finale build) | `sakhi-app/` | The mother | Expo: Android, iPhone (Expo Go) and web, port 8081 |
| Old single web page | `app/static/index.html` | Earlier demo: mother screen + ASHA dashboard | Served by the server at `/` |

```mermaid
flowchart LR
    M[Mother: phone app or browser] -->|voice / taps| A[Expo app<br/>sakhi-app/]
    A -->|HTTP, api.ts only| S[Sakhi server<br/>FastAPI app/]
    S --> G1[Groq Whisper<br/>speech to text]
    S --> G2[Groq qwen3.8-27b<br/>routing only]
    S --> C[Cartesia Sonic 3<br/>Sakhi's voice]
    S --> D[(SQLite<br/>data/sakhi.db)]
    S --> J[Fixed, sourced health text<br/>cards, safety, mood, meals,<br/>vaccines, growth]
```

**The core rule:** all health text and all safety logic live in code and JSON files on the server. The AI model only *routes* what she said to the right fixed answer. It never writes advice for a card, a danger sign, the mood check or the food plan. The only model-written health text is a two-sentence "general" answer, marked "please confirm with your doctor".

---

## 2. What the mother can do

### Login → first run → the app

1. **Login** (`Login.tsx`): her name, +91 mobile number, and Hindi or English. No OTP: her number is her id (`tel:+91…`), the same id a phone call would use. A number Sakhi already knows goes straight to Ghar.
2. **First run** (`FirstRun.tsx`): one question per screen (★ = she can skip):
   1. When was the delivery? (days / weeks / months)
   2. Normal or operation (C-section)?
   3. Is this her first baby?
   4. ★ Any problems: high BP, low blood (anaemia), sugar, stitches below (episiotomy/tear), heavy bleeding, thyroid, or "something else" in her own words
   5. ★ Baby: girl or boy, and name
   6. ★ Birth weight
   7. Feeding: only breast milk, or formula too
   8. ★ Her **trusted person**: husband, mother, mother-in-law, sister, friend, doctor, ASHA or someone else, with a phone number

   Then **consent** (remembering her is required; telling her trusted person after a low mood check is her choice) and a **summary** with "Change" on every answer.
3. **The app**: three tabs plus the Sakhi orb (Sawaal dropped 8 Dec).

### The tabs

| Tab | File | What she sees |
|---|---|---|
| **Ghar** (home) | `Home.tsx` | Rose header with her name; "How are you feeling today?" (5 faces, one tap a day); bento tiles: day ring, next vaccines, mood check-in, feeds today (8–12), iron tablet, today's three tasks; today's **food plan** (`Planner.tsx`); a sourced tip of the day; SOS button |
| **Baby** | `Baby.tsx` | "Your baby this week" (two facts with a source, from `growth.json`); feeds and wet-nappy counters; the vaccine schedule (mark "all given" or "show the card at the next visit"); "Does your baby have any of these?", the baby danger signs, one tap gets help |
| **Safar** (my journey) | `Safar.tsx` | A timeline of what has happened (questions asked, mood checks, alerts, vaccines), what's coming up (next vaccine, next check-in), and her faces as a two-week line |
| **Meal** (one meal's page) | `Meal.tsx` | Opened from a meal on Ghar's food plan: what it gives (one sourced line per nutrient), her own note, what of her kitchen it uses, the recipe, Other choice and Mark as eaten |
| **Sakhi orb** | `(tabs)/_layout.tsx` → `Talk.tsx` | Floats beside the tab bar on every tab and opens Talk |

### Full-screen pages

| Page | File | What it does |
|---|---|---|
| **Talk** | `Talk.tsx`, `Orb.tsx` | The voice conversation. Tap the orb, speak, Sakhi answers aloud. Shows what she heard, the answer with its source, "Or ask this" suggestions, "Ask me how I am" (mood check), large text and a written-chat view. A typed fallback exists when there's no mic permission. |
| **Madad** (SOS) | `Madad.tsx`, `Help.tsx` | The big help button records an SOS and gets a ready WhatsApp/SMS message for her trusted person (she sends it herself). Call buttons for 108 / 102 / 112, Tele-MANAS 14416 and 181, plus a Maps link to the nearest government hospital. |

### Reminders

The food plan schedules a phone notification 30 minutes before each meal (`expo-notifications`, in `Planner.tsx`).

---

## 3. What happens in one voice turn

```mermaid
flowchart TD
    A[She speaks] --> B[Whisper: her words + language hi/en]
    B --> C{Danger sign?<br/>safety.py regex}
    C -->|yes| D[Help: 108/102/14416, hospital map,<br/>message for trusted person, alert saved]
    C -->|no| E{Who are you?}
    E -->|yes| F[Fixed ABOUT intro]
    E -->|no| G{Name and days<br/>still unknown?}
    G -->|yes| H[Read her name and days]
    G -->|no| I{In a mood check?}
    I -->|yes| J[Score answer 0-3, next question<br/>mood.py adds up in code]
    I -->|no| K[Router model picks one]
    K --> L[One of 14 sourced myth cards]
    K --> M[Start mood check]
    K --> N[Voice note for elders, in Hindi]
    K --> O[Off-topic: fixed line, no answer]
    K --> P[Other health question:<br/>2 general sentences + 'confirm with your doctor']
    K -->|model flags danger| D
```

The details:

1. **Speech in** (`brain.transcribe`): Groq Whisper large v3 detects Hindi or English every turn, and Sakhi answers in that language. Hindi that comes back in Urdu script is asked again as Hindi.
2. **Danger signs first, in code** (`safety.py`): regex patterns in romanised Hindi, Devanagari and English, in three groups:
   - **mother:** heavy bleeding, fever, bad smell, infected stitches, severe headache or blurred vision, fits or fainting, breathlessness or chest pain, leg swelling, severe stomach pain;
   - **baby:** not feeding, breathing trouble, blue, fits, limp, very yellow, high fever;
   - **mind:** thoughts of self-harm or harming the baby.

   A match means no advice, only help. The model can *add* a danger flag; it can never remove one.
3. **Myth cards** (`cards.json`): 14 cards, each with English and Hindi text, a source and a link: colostrum, ghutti and honey, less milk, papaya, cold foods, greens and gas, less water, ghee, iron tablets, bathing, bed rest, kajal, crying and nazar, what to eat. Sources: WHO, ICMR-NIN, MoHFW (Anemia Mukt Bharat, Tele-MANAS), US FDA.
4. **Mood check** (`mood.py`): the 10 EPDS questions asked as conversation. The model scores each spoken answer 0–3; adding up and the cut-offs are in code:
   - 13 or more: likely depression. Tele-MANAS, and her trusted person if she chose to tell them.
   - 10–12: possible. Check again in a week.
   - Any "yes" to question 10 (self-harm): alert at once.

   She can say "later" to stop. Nothing is saved, and the check is offered again next time.
5. **When the check comes due:** every 3 days from day 3 to 6 weeks, weekly to 3 months, then every 2 weeks.
6. **Voice note for elders:** "Maaji ko bata do" turns the last card into a respectful Hindi voice note for her mother-in-law.
7. **Off-topic:** cricket, news, money, other people's health get one fixed line and no answer.
8. **Voice out** (`voice.py`): the text returns at once. The phone streams the MP3 from `/api/voice/<id>.mp3` while Cartesia makes it, and every line is cached in `data/tts/`, so a card is voiced only once, ever.

**When she opens Talk, Sakhi speaks first** (`opener`): *"Namaste Priya, aaj aapka 9va din hai"*, then the first of these that applies:
- a follow-up on a danger alert from the last 48 hours (never reading back words about self-harm);
- an offer of the mood check if it's due;
- a reminder of what she asked last time.

---

## 4. Server: `app/`

| File | What it holds |
|---|---|
| `main.py` | FastAPI app: every endpoint, the turn logic (`handle`), the opener, the prompts (router, general answer, elders' note), the profile (`her_story`) that personalises answers |
| `brain.py` | Groq calls: `transcribe` (Whisper) and `ask_json` (qwen3.8-27b, temperature 0, JSON out) |
| `voice.py` | Cartesia Sonic 3: streamed MP3, cached on disk by a hash of the text |
| `safety.py` | Danger patterns, the help text (`HELP`), the trusted-person messages (`TELL`) |
| `mood.py` | The 10 EPDS questions in English and Hindi, the scorer prompt, cut-offs |
| `meals.py` + `meals.json` | Food plan: 7 small meals a day from a fixed list, filtered by her diet and first-run answers |
| `db.py` | SQLite tables and queries; demo mothers (`seed_demo`) |
| `cards.json` | 14 myth cards |
| `vaccines.json` | National Immunization Schedule, 6 visits (MoHFW) |
| `growth.json` | "Your baby this week": 11 stages from week 1 to 2 years (NHS, CDC, WHO) |
| `static/index.html` | The old one-page web app (mother + ASHA dashboard) |

### API endpoints

| Method | Path | Used for |
|---|---|---|
| POST | `/api/login` | Phone + name + language → her id, whether she's known |
| POST | `/api/profile` | Save the first-run answers and consent |
| GET | `/api/me` | Ghar: name, day, baby, trusted person, next vaccine, mood due, today's face, tip of the day |
| POST | `/api/hello` | Sakhi's opening line |
| POST | `/api/turn` | One voice turn (audio in → text + audio link out) |
| POST | `/api/say` | One typed turn |
| GET | `/api/voice/{id}.mp3` | Sakhi's voice, streamed then cached |
| POST | `/api/sos` | SOS (counted once per 10 minutes) + ready message for her trusted person |
| POST | `/api/feeling` | Her face of the day (1–5) |
| GET | `/api/history` | Her questions and answers (no screen since 8 Dec) |
| GET | `/api/meal` | One meal's page: what it gives, with sources; her kitchen; her note |
| GET | `/api/timeline` | Safar: timeline, faces, vaccines, next check-in |
| GET | `/api/baby` | Vaccine visits with her marks, "your baby this week" |
| POST | `/api/baby/vaccine` | Mark a vaccine visit "given" or "check" |
| GET | `/api/plan` | Today's food plan |
| POST | `/api/plan/change` | "Change": the next choices for every meal |
| POST | `/api/habits` | Veg / egg / non-veg, roti / rice / both, her meal times |
| POST | `/api/forget` | Demo reset |
| GET | `/api/status` | Which keys are set (Render health check) |
| GET | `/api/alerts`, `/api/asha`; POST `/api/alerts/{id}/done` | ASHA dashboard, old web page only |
| GET | `/` | Old web page |

### Database (`data/sakhi.db`, SQLite, git-ignored)

| Table | Columns |
|---|---|
| `mothers` | sid (`tel:+91…`), name, delivered (date), created, profile (first-run answers, consent, food habits, plan shift as JSON) |
| `babies` | sid, name, sex, born, birth_kg |
| `turns` | every exchange: said, kind, card, reply |
| `moods` | every mood-check score |
| `feelings` | one face (1–5) per day |
| `alerts` | danger / mind / mood / SOS alerts: kind, said, reason, by (code / model / app), done |
| `vaccines` | per visit: given / check |

Stored only on the phone (AsyncStorage): who is logged in (`sakhi.login`), the language, feeds and the iron tick.

### Food plan logic (`meals.py`)

- **7 meals:** on waking, breakfast, mid-morning, lunch, evening, dinner, night feed. Each shows 2 choices that rotate daily.
- **Filters:**
  - diet: veg ⊂ egg ⊂ non-veg;
  - staple: roti / rice / both;
  - sugar → no sweet foods;
  - low blood or heavy bleeding → iron foods first.
- **Notes**, depending on her answers:
  - always: small meals every 2–3 hours;
  - only breastfeeding: water and night snack;
  - low blood, heavy bleeding, sugar, BP, stitches below and operation each get a note.
- **Meal times:** she picks breakfast (7–10), lunch (12–3) and dinner (7–10); the snacks fall in between.
- **Source:** ICMR-NIN Dietary Guidelines for Indians.

---

## 5. App: `sakhi-app/`

Expo SDK 58, Expo Router, React Native 0.88, Reanimated 4, TypeScript.

```
sakhi-app/src/
├── app/                      routes (Expo Router: every file is a screen)
│   ├── _layout.tsx           root: fonts, splash, login → first run → app guards, phone frame on wide web
│   ├── login.tsx             → Login.tsx
│   ├── first-run.tsx         → FirstRun.tsx
│   ├── talk.tsx              → Talk.tsx   (fades in)
│   ├── madad.tsx             → Madad.tsx  (SOS)
│   └── (tabs)/
│       ├── _layout.tsx       tab bar: native on phones (iOS 26 Liquid Glass / Material 3), glass bar on web; Sakhi orb
│       ├── index.tsx         Ghar → Home.tsx
│       ├── baby.tsx          → Baby.tsx
│       ├── safar.tsx         → Safar.tsx
│       └── sakhi.tsx         iOS orb tab → redirects to Talk
├── Home.tsx  Baby.tsx  Safar.tsx  Meal.tsx  Talk.tsx  Madad.tsx  Login.tsx  FirstRun.tsx
├── Planner.tsx               food plan sticky notes + meal reminders
├── Help.tsx                  trusted-person message + hospital map (used by Talk and Madad)
├── Orb.tsx                   the animated voice orb (idle / listening / thinking / speaking)
├── api.ts                    the only file that talks to the server
├── ui.tsx                    PressScale, Icon, buzz (haptics), Rise, Glass, HeroGradient, Celebrate, language switch
└── theme.ts                  colours and fonts
```

**Main packages:** expo-router, expo-audio (record and play), expo-notifications, expo-haptics, expo-glass-effect / expo-blur, expo-symbols (tab icons), react-native-reanimated, react-native-gesture-handler, react-native-svg, AsyncStorage, Roboto + Noto Sans Devanagari fonts.

**Design rules** (full list in `CLAUDE.md`):
- **Look:** light pink and white. Rose for main actions, red only for danger, amber only for mood alerts, teal for calls and sources.
- **Language:** Hindi (Devanagari) or English on every label, never Hinglish.
- **Touch:** every touch target is at least 48 dp.
- **Health text:** comes only from the server; no screen writes its own advice.
- **Motion:** one easing curve; blocks rise in (`Rise`); reduced motion is respected.

---

## 6. Help and privacy

- **Help is national and her own:**
  - numbers: 108 ambulance, 102 mother and baby, 112 emergency, Tele-MANAS 14416, 181 women's helpline;
  - a Maps link to the nearest government hospital;
  - a ready WhatsApp/SMS message to her trusted person, which she sees and sends herself. The server sends nothing.
- **No ASHA promise:** there is no ASHA directory for India, so the app never promises an ASHA (decision of 7 Dec). An ASHA can still be chosen as her trusted person.
- **Self-harm words are protected:** her words about self-harm are never read back, never put in the trusted-person message, and never shown on the dashboard or timeline (her phone is often the family's phone).
- **Consent:** consent to be remembered is required, and the time is stored. Telling her trusted person about a low mood check is her choice.

---

## 7. Run, test, deploy

```bash
# Server (keys in .env: GROQ_API_KEY, CARTESIA_API_KEY, TTS_VOICE)
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8020

# App
cd sakhi-app && npm install && npx expo start --lan --port 8081
```

- **Web:** http://localhost:8081. The new app shows in a phone frame. Port 8020 alone serves the *old* page.
- **Phone:** Expo Go → `exp://<laptop-LAN-IP>:8081`, on the same Wi-Fi.
- **Without keys:** the app still opens and says which key is missing.

**Before every commit:**

```bash
python test_sakhi.py                                  # no network, no keys
cd sakhi-app && npx tsc --noEmit && npx expo lint
```

**Live:**
- **Server:** https://sakhi-acxi.onrender.com, from the Dockerfile and `render.yaml` (free plan, Singapore). It deploys branch `no-end-date-hindi-mode`, not `main`.
- **Free-plan limits:** it sleeps after 15 minutes idle and has no disk, so the data resets.

**Settings:**
- `SAKHI_TODAY=2026-12-05` sets the date the app uses as "today".
- `DEMO_SEED=0` turns off the four demo mothers.
- `EXPO_PUBLIC_API_URL` points the app at another server.

---

## 8. Known limits

- A prototype, not a medical device. Cards and Hindi text still need review by a clinician.
- The mood questions are the EPDS items in plain words, **not the validated wording**. A field version must use the validated English and Hindi EPDS.
- Danger patterns over-trigger on purpose: there is no negation handling, so "bukhaar nahi hai" still alerts.
- No OTP: anyone who types her number sees her history.
- One server process and one SQLite file.
- She can't interrupt Sakhi mid-answer yet.
- Feeds and the iron tick live only on the phone.
- For women without a smartphone, the missed-call / callback version is the next build, not built yet.

---

## 9. Other folders

| Path | What |
|---|---|
| `plan/01-PRD.md` … `06-IMPLEMENTATION.md` | Product, technical design, app flow, UI/UX, backend schema, build order |
| `deck/` | Pitch deck (HTML + PDF) |
| `CLAUDE.md` | How the team builds: skills, design and motion rules, team rules |
| `test_sakhi.py` | All server tests (no network) |
| `warm_voice.py` | Pre-generates cached voice lines |
| `Dockerfile`, `docker-compose.yml`, `render.yaml` | Container and Render deploy |
