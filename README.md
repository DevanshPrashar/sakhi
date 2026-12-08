# Sakhi: a voice friend for new mothers

After giving birth, a new mother in a Hindi-speaking joint family gets her diet and baby care decided by custom, and her low mood called weakness or *nazar*. Sakhi lets her **ask out loud, in Hindi or English**, and answers in the same language in two gentle spoken sentences backed by WHO, ICMR-NIN and MoHFW guidance. It catches danger signs before anything else, and runs a spoken mood check that alerts her ASHA worker.

The 40 days are a custom, not a recovery date. Stitches, bleeding, breastfeeding troubles and postpartum depression go on well past them, and depression often starts later, so Sakhi has no end date: she stays as long as the mother keeps talking to her.

Built for *India Runs on Voice* (Scaler x Wispr Flow), theme **Healthcare access**.

**Live:** https://sakhi-acxi.onrender.com (free plan: the first visit after a quiet spell takes about a minute to wake; `?lang=hi` opens it in Hindi). **Deck:** [deck/Sakhi-pitch-deck.pdf](deck/Sakhi-pitch-deck.pdf).

## Run it

```bash
cp .env.example .env      # optional: add keys (see below)
docker compose up --build
```

Open http://localhost:8000 and tap **Baat karo** once. From then on it is hands-free: Sakhi speaks, listens, notices when you stop (1.5 s of quiet; 2.5 s after a mood question), answers aloud, and listens again, until you tap **Band karo**. Her hands are full with a newborn; she should never have to tap per question. The browser asks for the microphone; that works on `localhost` or `https`. "Naya demo" starts again as a new mother.

**हिंदी or English, never Hinglish.** A switch on the Maa screen (and at login in the app) picks the screens' language, and the phone remembers it; `?lang=en` in the link opens in English, Hindi is the default. Sakhi's *voice* follows what the mother speaks: Whisper detects Hindi or English on every turn and she answers in that language. Every fixed line (the 14 cards, the ten mood questions, danger help, the greetings) exists in Devanagari Hindi and in English, and the model writes its two general sentences in the same language; the elders' note is always Hindi. Danger patterns (which still read romanised Hindi), the mood arithmetic and the alerts are the same code in both; the ASHA tab and alert reasons stay as they are.

The app starts and shows its main screen **without any keys**; it then says which key is missing. With keys:

| Variable | What it powers | Get it |
|---|---|---|
| `GROQ_API_KEY` | Speech to text (Whisper large v3) and the routing model (`qwen/qwen3.8-27b`) | https://console.groq.com/keys |
| `CARTESIA_API_KEY`, `TTS_VOICE` | Sakhi's spoken reply (Sonic 3, Hindi voice id) | https://play.cartesia.ai |

Without Docker: `pip install -r requirements.txt` then `uvicorn app.main:app --port 8000`.

**Deploy free on Render.** `render.yaml` is a blueprint: on render.com choose *New > Blueprint*, pick this repo, and paste `GROQ_API_KEY`, `CARTESIA_API_KEY` and `TTS_VOICE` when asked. It builds the Dockerfile on a free web service in Singapore with an https link, so phones allow the microphone. The free plan sleeps after about 15 minutes idle (the next visit takes about a minute to wake) and has no disk: saved mothers, alerts and cached voice lines reset on each sleep or deploy, and the four demo mothers come back by themselves. Open the link a minute before a demo.

## She is remembered, for as long as she needs

The first time, Sakhi asks by voice: *"Aapka naam kya hai, aur delivery ko kitne din hue?"* From then on every visit opens with who she is today and a follow-up, from what is saved in SQLite (`app/db.py`):

- *"Namaste Priya, aaj aapka 9va din hai."* After six weeks: *"delivery ko 7 hafte ho gaye"*, then *"3 mahine"*, then years.
- After a danger alert in the last 48 hours: *"Pichhli baar aapne bataya tha: ... Ab kaisa hai?"* (after a self-harm alert her words are never read back; Sakhi asks gently and names Tele-MANAS).
- Every 3 days from day 3 to six weeks, then weekly to 3 months, then every 2 weeks: *"Kya main aapka haal poochhun?"*, and "haan" starts the mood check.
- Otherwise the last topic: *"Pichhli baar aapne papite ke baare mein poocha tha."*

Every turn, mood score and alert is kept. (Since 7 Dec the app has no ASHA side: help goes to her own trusted person and national helplines. The old web page below still has an ASHA tab.) The **ASHA** tab is her dashboard: counts of mothers, open alerts and mood checks; an alert queue with a "Visit kar liya" button; how long since each mother's delivery and her mood-score trend; and the myths her village asks about most. Four sample mothers marked "(demo)" fill it for a demo, one of them fine for weeks and low at month 3; `DEMO_SEED=0` turns them off. `SAKHI_TODAY=2026-12-05` moves the clock.

## What one turn does

1. **She speaks.** Whisper transcribes her words and detects her language, Hindi or English; Sakhi answers in it.
2. **Danger signs, in code, first.** `app/safety.py` checks for heavy bleeding, fever, infected stitches, fits, breathlessness, severe headache, baby not feeding, very sleepy, blue, jaundiced, feverish or breathing badly, and thoughts of harming herself or the baby, in Hinglish, Devanagari and English. Each part of her sentence is read as hers or the baby's, so "I have fever, bleeding, and the baby won't feed" gets one reply for the two of them, and "my 3-week-old has a temperature" the baby's alone. A match means no advice: she gets 108 / 102 / Tele-MANAS 14416 / 112 buttons, a Maps link to the nearest government hospital, and a ready WhatsApp/SMS message to her trusted person (she sends it herself). The alert is recorded. The model can add a danger flag the patterns missed; it can never remove one.
3. **Myth cards, not model opinions.** The model only *routes* her words to one of 14 cards in `app/cards.json` (colostrum, ghutti and honey, papaya, cold foods, greens and gas, water, ghee, iron tablets, bathing, bed rest, kajal, less milk, crying and nazar, what to eat). Each card's spoken answer is pre-written and carries its source link.
4. **Mood check by conversation.** "Mera haal poocho" starts the ten Edinburgh Postnatal Depression Scale (EPDS) questions, asked one at a time in plain Hindi or English. The model maps each spoken answer to 0-3; **adding up, the cut-off (13 or more) and the alert are in code** (`app/mood.py`). Any "yes" to the self-harm question alerts at once.
5. **"Ye Maaji ko bata do."** Sakhi records a respectful voice note for the elders about the last answer, never saying they were wrong, to save or forward on WhatsApp.
6. **Her trusted person.** Chosen in the first run (husband, family, friend, doctor, or an ASHA if one visits). A danger sign, a high mood score or SOS gets a message ready for them, in her own words (`safety.TELL`), never her words about self-harm.

Another question about her own health after birth or her baby's (no card for it) gets two general sentences marked "please confirm with your doctor".

**Nothing outside her and her baby's health is answered.** Cricket, news, money, homework, her husband's BP: the router marks it `off_topic` and Sakhi says one fixed line, in code: *"Main sirf aapki aur aapke bacche ki sehat ke baare mein baat karti hoon..."*. No model writes an answer to it. The model that writes the two general sentences must also confirm `in_scope: true`; if it says no, or is unsure, she gives the same line.

**Asking about Sakhi is not off-topic.** "Who are you", "aap kaun ho", "kya kar sakti ho", "are you a doctor" get a warm fixed intro in code (`ABOUT`), never the "main sirf" line. Until she has said her name and days, every answer ends by asking for them again, so the question is never lost.

## The Expo app (`sakhi-app/`)

The finale build: the same Sakhi as an Android app (Expo), which also runs in a browser.
- **Ghar (home):** her day ring, the baby's next vaccine visit, the food plan, today's tasks.
- **Sakhi se baat karo:** tap the mic, speak, tap again. It shows what it heard, answers with a sourced card and speaks the answer.

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8020     # the server, from the repo root
cd sakhi-app && npm install && npx expo start --lan --port 8081
```

- **Web:** http://localhost:8081. On a laptop it shows inside a phone frame.
- **Phone:** Expo Go → `exp://<laptop-LAN-IP>:8081`, same Wi-Fi.

## Working on Sakhi together

So both of us, and every AI coding session, build the same way, **read [CLAUDE.md](CLAUDE.md) first**. Claude Code loads it automatically in this repo. It holds:
- **The skills we use:**
  - [Impeccable](https://github.com/pbakaus/impeccable) for design quality;
  - [Emil Kowalski's skills](https://github.com/emilkowalski/skills) (`animate-expo`) for every animation, press and haptic in the app;
  - [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) for palettes and UX checks;
  - [GSAP](https://github.com/greensock/gsap-skills) for the web and the deck only.

  Install them with `npx skills add <repo> -g --agent claude-code`.
- **The rules:**
  - design: colour tokens, Roboto + Noto Sans Devanagari, the icon set, 48 dp touch targets, every label in Hindi and English (no Hinglish);
  - motion: one curve, fixed durations, CSS animations, no motion on tabs, reduced motion respected;
  - how Sakhi answers;
  - checks to run before a commit;
  - team rules: keys stay in `.env`, quote cost before paid runs.

Product, flow, design and build-order docs are in `plan/`.

## Tests

```bash
python test_sakhi.py     # no network, no keys: danger patterns, routing words, mood arithmetic and alerts
python app/safety.py     # the danger-sign cases alone
```

Measured on 30 Nov 2026: five routing sentences, `qwen/qwen3.8-27b` 5/5 at 0.86 s mean, `openai/gpt-oss-120b` 4/5 at 1.51 s. A full spoken turn (speech in, route, voice out) took 4.4-6.9 s when the reply waited for the whole MP3. Now the text comes back first and the phone streams the voice from `/api/voice/<id>.mp3` while Cartesia makes it, and every line is kept in `data/tts/`, so a card or mood question is generated once, ever. Through the public link: a new line starts playing about 1 s after the text, a line said before in 0.15 s. Stages: 0.8 s of silence to end her turn, Whisper 1.2 s, routing 0.7 s.

## Limits, stated plainly

- A prototype, not a medical device. Cards were written from public guidance and still need review by a clinician.
- The mood questions are the EPDS's ten items in our own plain Hindi and English, **not the validated wording**; a field version must use the validated EPDS. The English and Hindi card text are our translations of the same advice and need the same clinical review.
- Danger patterns lean toward a false alarm. A symptom she says she doesn't have ("no fever", "bukhaar nahi hai", "no bleeding, just spotting") is set aside; a "nahi" that is the danger itself ("khoon ruk nahi raha") never is. Two symptoms after one "no" ("no fever and bleeding") still alert for the second.
- One process and one SQLite file. Messages to her trusted person go from her own phone (WhatsApp or SMS links): nothing is sent by the server.
- Hands-free listening uses a simple loudness threshold learnt from the room in the first 0.4 s; she cannot interrupt Sakhi mid-answer yet.
- For mothers without a smartphone: a missed-call version is the next build, not this one.

## Layout

```
app/main.py      one turn: safety -> who she is -> mood -> route -> card / elders / general -> voice; the opener
app/db.py        mothers, turns, mood scores, alerts (SQLite)
app/safety.py    danger signs (code)          app/mood.py     EPDS questions and scoring (code)
app/cards.json   14 sourced myth cards        app/brain.py    Groq: Whisper + routing model
app/voice.py     Cartesia, streamed + cached      app/static/     the one page (Maa / ASHA didi)
sakhi-app/       the Expo app: src/app/ (screens), src/ui.tsx (shared UI + motion), src/theme.ts, src/api.ts
plan/            PRD, TRD, app flow, UI/UX, schema, implementation plan
CLAUDE.md        how we build: skills, design + motion rules, team rules
```
