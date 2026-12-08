# Sakhi: how we build it (read this first)

For everyone on Team Qurie (Devansh, Divya) and every AI coding session in this repo. If a rule here and your habit disagree, this file wins. Change it in a commit both of us can see.

## What lives where

| Path | What |
|---|---|
| `app/` | The Sakhi server (FastAPI). One turn: safety → who she is → mood → route → card / elders / general → voice. |
| `app/cards.json`, `app/safety.py`, `app/mood.py`, `app/meals.json` + `meals.py`, `app/vaccines.json`, `app/growth.json`, `app/nutrition.json` + `knowledge.py` | **All health text and all safety logic.** The model only routes; it never writes health advice for a card, a danger sign, the mood check or the food plan. |
| `sakhi-app/` | The Expo app (Android, iPhone via Expo Go, web). For every mother in India; no ASHA side (7 Dec). |
| `sakhi-app/src/app/` | Screens (Expo Router: every file is a route). The tabs (Ghar, Baby, Safar, Sawaal) live in `(tabs)/`. **Declare each tab with `<Tabs.Screen name=… />` in `(tabs)/_layout.tsx`**, or Expo Router 58 renders a blank screen. Full-screen pages like `talk.tsx` sit outside `(tabs)/`. |
| `sakhi-app/src/ui.tsx` | Shared: `PressScale` (every button), `Icon`, `buzz` (haptics), motion constants, the language switch. |
| `sakhi-app/src/theme.ts` | Colour and font tokens. Never hard-code a hex in a screen. |
| `sakhi-app/src/api.ts` | The only place that talks to the server. |
| `plan/01-PRD.md` … `plan/06-IMPLEMENTATION.md` | Product, tech, flow, design, schema and build-order docs. Read the relevant one before building. |
| Design canvas | https://claude.ai/artifact/E4AcLk5Ug8mcEEEao2cxgH (page **v2 · Full**). It sets the look. |

## Run it

```bash
# 1. The Sakhi server (keys in .env: GROQ_API_KEY, CARTESIA_API_KEY, TTS_VOICE)
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8020

# 2. The app
cd sakhi-app
npm install
npx expo start --lan --port 8081
```

- **Web:** http://localhost:8081. On a laptop it shows inside a phone frame; on a phone browser it fills the screen.
- **Phone:** Expo Go → `exp://<laptop-LAN-IP>:8081`, same Wi-Fi. The app finds the server at the same IP on port 8020 (set `EXPO_PUBLIC_API_URL` to override). If the phone can't reach it, allow Python through Windows Firewall on private networks.
- After installing a package that touches Babel (Reanimated) or changing the entry: restart with `npx expo start --clear`.

## Skills: install these so we all build the same way

Claude Code skills, installed globally once per machine:

```bash
npx skills add pbakaus/impeccable -g --agent claude-code              # design quality
npx skills add emilkowalski/skills -g --agent claude-code             # motion + interaction polish
npx skills add nextlevelbuilder/ui-ux-pro-max-skill -g --agent claude-code   # palettes, UX checks
npx skills add greensock/gsap-skills -g --agent claude-code           # web only (deck, landing page)
```

| When | Use |
|---|---|
| Any new screen or a UI change | **impeccable**. Follow its craft-floor rules (below). We skip its PRODUCT/DESIGN.md interview: `plan/` and the canvas already hold that. |
| Any motion, gesture, press or haptic in the app | **animate-expo** (Emil Kowalski). Not the web `animate` skill. |
| Checking a screen against worst-case data | **break-ui** (Emil Kowalski) |
| Reviewing motion | **review-animations** (Emil Kowalski) |
| A palette, font or UX question | **ui-ux-pro-max** |
| Animation in the pitch deck or a web page | **gsap-*** (never in the React Native app: GSAP doesn't run there) |

Safety: never run `design/scripts/*/generate.py` (the logo and icon generators in ui-ux-pro-max) inside this repo. They load `.env` files from where they run and call outside image APIs.

## Design rules (the app)

- **Look:** light pink and white, light mode only. Tokens are in `src/theme.ts`: rose `#B3245F` for main actions, red **only** for danger, amber **only** for mood alerts, teal for calls, "done" and sources.
- **Type:** Roboto for English, Noto Sans Devanagari for हिंदी (`f` in `theme.ts`; on the web each face lists both, on a phone the system fills in Devanagari).
- **Icons:** the `Icon` set in `src/ui.tsx` (24 grid, 2 px stroke). No emoji, no icon library.
- **Touch:** every target ≥ 48 dp. Every pressable is a `PressScale`.
- **Cards:** radius 12–16, one kind of depth (a shadow *or* a border, not both). No eyebrow or kicker labels above headings. No strike-through on Hindi text (it collides with the line along the top of the letters).
- **Words:** Hindi (Devanagari) **or** English, never Hinglish. Every label exists in both (`T.en` / `T.hi` in each screen). Short, warm, "aap" in Hindi. Buttons say their action ("Call", "कॉल करो", "Mark as visited").
- **Health text comes only from the server** (`cards.json`, `safety.HELP`, `mood.py`, `meals.json`, `vaccines.json`, `growth.json`, `nutrition.json`: "your baby this week", NHS / CDC / WHO, a source on every stage). A screen never writes health advice of its own.
- **Sticky notes** (`noteYellow` / `notePeach` / `noteMint` / `noteLilac`) are for the food plan's meals only, never for alerts or actions.
- **Glass (Liquid Glass) is for controls only** (7 Dec): the floating tab bar and round header buttons (`<PressScale glass>`, `Glass` in `ui.tsx`). Never under body text or on cards: it lowers contrast in sunlight. SOS stays solid red, the main action solid rose. iOS 26 gets Apple's Liquid Glass; older iPhones and the web a blur; Android a frosted look-alike. Tab screens end their scroll content at `useTabSpace()` so nothing hides under the bar.
- **Modern layout** (7 Dec): Ghar opens with a full-width rose `HeroGradient` (ui.tsx) up under the status bar, her name big and white (32 bold); the status card overlaps its bottom edge. Scrolling past it fades in a slim gradient top bar (name + SOS). The **Sakhi orb** (gradient circle, mic) floats beside the tab bar on every tab and opens Talk. Gradient text is white; nothing else sits on the gradient.
- **Ghar is a bento** (7 Dec): mood faces float over the hero (`FaceIcon`, one tap a day, `POST /api/feeling`; a log, never a score: the 10-question check stays the screening). Once answered: a 1.7 s thank-you, then the card fades away until tomorrow and Talk takes its place; a low face (1–2) with the check-in still due leaves a one-line "Feeling low? Do the check-in" instead, then tiles (`TileArt` icons): day ring → Safar, next vaccines → Baby, check-in → Talk, feeds, iron, and today's three. Every tile goes somewhere real.
- **Celebrate only real achievements** (`<Celebrate play={n}>`, petals): all three of today's things done, a vaccine visit marked given. Never on a plain tap or a page load; nothing with reduced motion.
- **Baby opens with "Your baby this week"** (rose hero, drawn baby, two facts from `growth.json` with the source). Safar shows her faces as a two-week line.

## Motion rules (animate-expo, as we apply them)

- **Reanimated 4 CSS transitions and animations**, declared with `css.create` from `react-native-reanimated`. React Native's `StyleSheet.create` doesn't type the `transition*` / `animation*` properties.
- **No layout-animation `entering=` on lists or messages.** On the web they overlapped messages. Use `Rise` (or a CSS `animationName` entrance) instead.
- **One curve:** `cubicBezier(0.23, 1, 0.32, 1)` (`CSS_EASE_OUT` / `EASE_OUT` in `ui.tsx`). Never ease-in.
- **Durations:**

  | Element | Duration |
  |---|---|
  | Press | 120 ms, scale 0.97 |
  | Small state change (toggle, colour) | 150–200 ms |
  | Tick turned on | fill 180 ms + a pop to 1.2x and back, 320 ms (`Tick` in `ui.tsx`) |
  | Arrival of a card or block | **`<Rise i={n}>`** from `ui.tsx`: rises 24 px on a soft spring (620 ms, damping 0.72), 70 ms stagger, **replays every time the screen comes into view** |
  | Sticky notes, cards dealt in | `<Rise from="right">`: slides 56 px with a small turn; key it by its content so a change deals it in again |
  | Progress bars, nutrient bars | width, 450 ms |
  | Day ring | draws in 900 ms, each time Ghar comes into view |
  | Tab bar | **Phones: the platform's native bar** (`NativeTabs`, `minimizeBehavior: 'onScrollDown'`): iOS 26 Liquid Glass with its drag lens, Android Material 3. Icons: SF Symbols + Material Symbols (`expo-symbols`), the one place our `Icon` set isn't used. **Web: our floating glass bar** (tap, or press and slide; hides on scroll via `useTabScroll()`). The Sakhi orb floats above the native bar / beside the web bar |

- **The app should feel alive, not static** (Devansh, 7 Dec): use `Rise` for every block on a screen, not a one-off CSS entrance.
- **Don't animate:** the tab *screens* themselves (no slide between tabs), the language switch, and the press itself beyond 120 ms.
- **Loops are only for state:** listening, thinking, speaking. Nothing loops for decoration.
- **Reduced motion:** respected everywhere (`ReduceMotion.System`, `useReducedMotion`).
- **Haptics:** `buzz()`: one per real event (a tick, a step, a danger card), never the only feedback, nothing on the web.

## How Sakhi answers (server rules)

- **Language: Hindi or English, never Hinglish.** Sakhi answers in the language she *spoke*: Whisper detects it each turn (`brain.transcribe`), whatever the app's switch says. Typed words and the greeting use the app's language. Every fixed line on the server is a pair, `L(s, english, hindi)`; cards and help lines have `say` (English) and `say_hi`. The voice note for her elders is always Hindi. Mothers may still *speak* Hinglish: the danger patterns and the router read it.

- **Food answers stand on verified facts** (8 Dec): `app/nutrition.json` holds facts read from WHO, ICMR-NIN, MoHFW, NHS, CDC and ABM, each with its exact quote, page and link. `knowledge.py` picks the ones for her question and profile, in code, and the general answer says them simply; the source line names the bodies. Spoken facts carry no numbers (`numbers` is for the food plan only). Add a fact only from a source you have opened, with its quote; list what is missing under `gaps`. A question with facts for it is never off-topic. If she asks about a food outside her diet (eggs when vegetarian), she gets the facts about it: what she eats is her choice. **Test set:** `nutrition_eval.json` (English, Hinglish, Hindi; every fact reached). Add a case with every new fact. `test_sakhi.py` runs it offline; `python test_nutrition.py --live N` sends N questions through the real model (paid, about 2 Groq calls each).
- **Danger signs first**, in code, always. A model can add a danger flag, never remove one. A symptom she says she does *not* have ("no fever", "bukhaar nahi hai") is set aside in code (`safety.NEGATED`); a "nahi" that is itself the danger ("khoon ruk nahi raha", "saans nahi") never is. Blood is read in every Indian word for it (`safety.BLOOD`). Passive thoughts of death ("better off without me", "jeene ka mann nahi", "मेरे बिना सब") are the mind's help, in code, at any moment, the mood check included. Bleeding from cracked nipples is not a danger sign. Devanagari is matched without the nukta (`safety.plain`: बुख़ार = बुखार). A high mood score shows Tele-MANAS 14416 as a button too.
- **Models** (8 Dec): `LLM_MODEL` (qwen, fast) routes and scores the mood check; `GENERAL_MODEL` (gpt-oss-120b, medium reasoning) words her answers, feelings and small talk. Each Groq model has its own limit (our tier: 8,000 tokens a minute): on a 429 `brain.ask_json` asks the next model at once. If every model fails she hears a gentle "please ask again" in her language, never an English error. **Test set:** `mothers.py`-style real conversations (scratchpad) before changing a prompt.
- **She is never stuck** (8 Dec): in the mood check, words that are not an answer pause it and go the normal way (danger check included), then Sakhi offers to go back to the same question. "Call 108 / ambulance bulao / एम्बुलेंस" is the help card in code, at any moment.
- **Feelings first** (8 Dec): "I feel like I'm failing", "bas rona aata hai" get the feeling answered, then the check *offered*; only "ask me how I am / haal poocho" starts it at once. Small talk ("one minute", "weather?") gets one line; Sakhi never pretends to see the weather or do things.
- **Someone at home hurts her** (`safety.HURT`): 181 and 112, gently; no message to her trusted person (it may be him), no alert, nothing read back later.
- **Her own Sakhi** (8 Dec): `app/personal.json` + `personal.py` turn her first-run answers (operation, stitches, BP, sugar, low blood, thyroid, first baby, formula, a baby under 2.5 kg, the baby's name and weight) into Ghar's **For you** cards (top 3, warning signs first) and **one check-in question a day** that opens Talk ("How is your wound today?"). The check-in is saved as a turn, so her short answer is understood; a wound getting worse is danger. Each tip is written from a page we opened, with its `quote` and `url`; add one only the same way. The baby's name is used on Baby ("Aarav this week") and in the vaccine answer.
- **Normal healing is not danger**: itchy or sore stitches, light bleeding that is easing (`safety.LIGHT`, unless she says more/heavier), a little leak when coughing.
- **"Who are you / aap kaun ho / are you a doctor"** → the fixed `ABOUT` intro. **"How do you know all this?"** → `SOURCES` (WHO, MoHFW/ICMR, NHS, CDC). Never the "main sirf sehat…" line.
- **The "main sirf aapki aur aapke bacche ki sehat…" line is only for truly off-topic questions** (cricket, politics, recipes, other people's health).
- **Until she has said her name and days**, every answer ends with the fixed re-ask line.
- **Talk after a danger answer** (7 Dec): Sakhi does not start listening again by herself; the red card with the calls, her person and the hospital stays on screen until she taps the mic. A danger line is shown whole (never dimmed word by word); other lines light word by word as Sakhi speaks (`Spoken` in Talk.tsx, timed by the audio's own position).
- **Opening Talk** (8 Dec): a danger sign or SOS from the last 2 days is followed up **once** (a `followup` turn), in Sakhi's words: her own words are never read back. Talk opened again within 10 min (`REOPEN`) gets a short "Yes Priya, I'm here", never the whole greeting again.
- **Help is national and her own** (7 Dec): no ASHA directory exists for India, so Sakhi never promises an ASHA. A danger sign, a high mood score and SOS give 108 / 102 / 112 / Tele-MANAS 14416 / 181, a Maps link to the nearest hospital (any kind, government or private: 8 Dec, urban mothers too), and a ready WhatsApp/SMS message to her **trusted person** (`safety.TELL`), which she sends herself. Never her words about self-harm in that message.

## Before you commit

```bash
python test_sakhi.py                                  # no network, no keys
cd sakhi-app && npx tsc --noEmit && npx expo lint
```

Add packages with `npx expo install <pkg>` (SDK-matched versions), never plain `npm install <pkg>`.

## Team rules

- **Keys live only in `.env`.** Never printed, logged, pasted in chat or committed.
- **Paid calls:** quote the cost before running more than ~20 paid calls (Groq, Cartesia).
- **Commits:** no Co-Authored-By trailer. Commit or push only when the person asks.
- **Honest pushback** over agreement: if a plan is weak, say so, with the reason.
- **Deadline:** finale on 13 Dec 2026. The 8 Dec checkpoint and the tiers are in `plan/01-PRD.md` and `plan/06-IMPLEMENTATION.md`.
