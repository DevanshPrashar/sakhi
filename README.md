# Sakhi: a voice friend for new mothers

For the 40 days after birth, a new mother in a Hindi-speaking joint family gets her diet and baby care decided by custom, and her low mood called weakness or *nazar*. Sakhi lets her **ask out loud, in Hinglish**, and answers in two gentle spoken sentences backed by WHO, ICMR-NIN and MoHFW guidance. It catches danger signs before anything else, and runs a spoken mood check that alerts her ASHA worker.

Built for *India Runs on Voice* (Scaler x Wispr Flow), theme **Healthcare access**.

## Run it

```bash
cp .env.example .env      # optional: add keys (see below)
docker compose up --build
```

Open http://localhost:8000 and tap **Baat karo** once. From then on it is hands-free: Sakhi speaks, listens, notices when you stop (0.8 s of quiet), answers aloud, and listens again, until you tap **Band karo**. Her hands are full with a newborn; she should never have to tap per question. The browser asks for the microphone; that works on `localhost` or `https`. "Naya demo" starts again as a new mother.

The app starts and shows its main screen **without any keys**; it then says which key is missing. With keys:

| Variable | What it powers | Get it |
|---|---|---|
| `GROQ_API_KEY` | Speech to text (Whisper large v3) and the routing model (`qwen/qwen3.8-27b`) | https://console.groq.com/keys |
| `CARTESIA_API_KEY`, `TTS_VOICE` | Sakhi's spoken reply (Sonic 3, Hindi voice id) | https://play.cartesia.ai |

Without Docker: `pip install -r requirements.txt` then `uvicorn app.main:app --port 8000`.

## She is remembered, for all 40 days

The first time, Sakhi asks by voice: *"Aapka naam kya hai, aur delivery ko kitne din hue?"* From then on every visit opens with who she is today and a follow-up, from what is saved in SQLite (`app/db.py`):

- *"Namaste Priya, aaj aapka 9va din hai."*
- After a danger alert in the last 48 hours: *"Pichhli baar aapne bataya tha: ... Ab kaisa hai?"* (after a self-harm alert her words are never read back; Sakhi asks gently and names Tele-MANAS).
- Every 3 days from day 3: *"Kya main aapka haal poochhun?"*, and "haan" starts the mood check.
- Otherwise the last topic: *"Pichhli baar aapne papite ke baare mein poocha tha."*

Every turn, mood score and alert is kept. The **ASHA** tab is her dashboard: counts of mothers, open alerts and mood checks; an alert queue with a "Visit kar liya" button; each mother's day of 40 and mood-score trend; and the myths her village asks about most. Three sample mothers marked "(demo)" fill it for a demo; `DEMO_SEED=0` turns them off. `SAKHI_TODAY=2026-12-05` moves the clock.

## What one turn does

1. **She speaks.** Whisper transcribes Hinglish in Latin script.
2. **Danger signs, in code, first.** `app/safety.py` checks for heavy bleeding, fever, infected stitches, fits, breathlessness, severe headache, baby not feeding or breathing badly, and thoughts of self-harm, in Hinglish, Devanagari and English. A match means no advice: she gets 108 / Tele-MANAS 14416 / ASHA buttons and the ASHA tab gets an alert. The model can add a danger flag the patterns missed; it can never remove one.
3. **Myth cards, not model opinions.** The model only *routes* her words to one of 14 cards in `app/cards.json` (colostrum, ghutti and honey, papaya, cold foods, greens and gas, water, ghee, iron tablets, bathing, bed rest, kajal, less milk, crying and nazar, what to eat). Each card's spoken answer is pre-written and carries its source link.
4. **Mood check by conversation.** "Mera haal poocho" starts the ten Edinburgh Postnatal Depression Scale (EPDS) questions, asked one at a time in Hinglish. The model maps each spoken answer to 0-3; **adding up, the cut-off (13 or more) and the alert are in code** (`app/mood.py`). Any "yes" to the self-harm question alerts at once.
5. **"Ye Maaji ko bata do."** Sakhi records a respectful voice note for the elders about the last answer, never saying they were wrong, to save or forward on WhatsApp.
6. **ASHA tab.** Every alert, with what she said and who flagged it (code, model, or mood check).

Anything else gets two general sentences marked "please confirm with your ASHA didi".

## Tests

```bash
python test_sakhi.py     # no network, no keys: danger patterns, routing words, mood arithmetic and alerts
python app/safety.py     # the danger-sign cases alone
```

Measured on 30 Nov 2026: five routing sentences, `qwen/qwen3.8-27b` 5/5 at 0.86 s mean, `openai/gpt-oss-120b` 4/5 at 1.51 s. A full spoken turn (speech in, route, voice out) took 4.4-6.9 s when the reply waited for the whole MP3. Now the text comes back first and the phone streams the voice from `/api/voice/<id>.mp3` while Cartesia makes it, and every line is kept in `data/tts/`, so a card or mood question is generated once, ever. Through the public link: a new line starts playing about 1 s after the text, a line said before in 0.15 s. Stages: 0.8 s of silence to end her turn, Whisper 1.2 s, routing 0.7 s.

## Limits, stated plainly

- A prototype, not a medical device. Cards were written from public guidance and still need review by a clinician.
- The Hinglish EPDS wording is ours, **not a validated translation**; a field version must use a validated Hindi EPDS.
- Danger patterns over-trigger on purpose (no negation handling: "bukhaar nahi hai" still alerts).
- One process and one SQLite file; alerts appear on the ASHA tab here. In the field they go to the ASHA's phone by SMS or WhatsApp.
- Hands-free listening uses a simple loudness threshold learnt from the room in the first 0.4 s; she cannot interrupt Sakhi mid-answer yet.
- A plain phone-call (IVR) version for basic phones is the next build, not this one.

## Layout

```
app/main.py      one turn: safety -> who she is -> mood -> route -> card / elders / general -> voice; the opener
app/db.py        mothers, turns, mood scores, alerts (SQLite)
app/safety.py    danger signs (code)          app/mood.py     EPDS questions and scoring (code)
app/cards.json   14 sourced myth cards        app/brain.py    Groq: Whisper + routing model
app/voice.py     Cartesia, streamed + cached      app/static/     the one page (Maa / ASHA didi)
```
