# Sakhi: how we build it (read this first)

For everyone on Team Qurie (Devansh, Divya) and every AI coding session in this repo. If a rule here and your habit disagree, this file wins. Change it in a commit both of us can see.

## What lives where

| Path | What |
|---|---|
| `app/` | The Sakhi server (FastAPI). One turn: safety → who she is → mood → route → card / elders / general → voice. |
| `app/cards.json`, `app/safety.py`, `app/mood.py`, `app/meals.json` + `meals.py`, `app/vaccines.json` | **All health text and all safety logic.** The model only routes; it never writes health advice for a card, a danger sign, the mood check or the food plan. |
| `sakhi-app/` | The Expo app (Android + web). Mother side now; the ASHA side joins it. |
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
- **Health text comes only from the server** (`cards.json`, `safety.HELP`, `mood.py`, `meals.json`, `vaccines.json`). A screen never writes health advice of its own.
- **Sticky notes** (`noteYellow` / `notePeach` / `noteMint` / `noteLilac`) are for the food plan's meals only, never for alerts or actions.

## Motion rules (animate-expo, as we apply them)

- **Reanimated 4 CSS transitions and animations**, declared with `css.create` from `react-native-reanimated`. React Native's `StyleSheet.create` doesn't type the `transition*` / `animation*` properties.
- **No layout-animation `entering=` on lists or messages.** On the web they overlapped messages. Use a CSS `animationName` entrance instead.
- **One curve:** `cubicBezier(0.23, 1, 0.32, 1)` (`CSS_EASE_OUT` / `EASE_OUT` in `ui.tsx`). Never ease-in.
- **Durations:**

  | Element | Duration |
  |---|---|
  | Press | 120 ms, scale 0.97 |
  | Small state change (tick, toggle) | 150–200 ms |
  | Entrance | 220–260 ms, rise 10–12 px + fade, stagger 40 ms |
  | Day ring fill | 520 ms, once |

- **Don't animate:** tabs, the language switch, anything tapped many times a day.
- **Loops are only for state:** listening, thinking, speaking. Nothing loops for decoration.
- **Reduced motion:** respected everywhere (`ReduceMotion.System`, `useReducedMotion`).
- **Haptics:** `buzz()`: one per real event (a tick, a step, a danger card), never the only feedback, nothing on the web.

## How Sakhi answers (server rules)

- **Language: Hindi or English, never Hinglish.** Sakhi answers in the language she *spoke*: Whisper detects it each turn (`brain.transcribe`), whatever the app's switch says. Typed words and the greeting use the app's language. Every fixed line on the server is a pair, `L(s, english, hindi)`; cards and help lines have `say` (English) and `say_hi`. The voice note for her elders is always Hindi. Mothers may still *speak* Hinglish: the danger patterns and the router read it.

- **Danger signs first**, in code, always. A model can add a danger flag, never remove one.
- **"Who are you / aap kaun ho / are you a doctor"** → the fixed `ABOUT` intro. Never the "main sirf sehat…" line.
- **The "main sirf aapki aur aapke bacche ki sehat…" line is only for truly off-topic questions** (cricket, politics, recipes, other people's health).
- **Until she has said her name and days**, every answer ends with the fixed re-ask line.

## Before you commit

```bash
python test_sakhi.py                                  # no network, no keys
cd sakhi-app && npx tsc --noEmit && npx expo lint
```

Add packages with `npx expo install <pkg>` (SDK-matched versions), never plain `npm install <pkg>`.

## Team rules

- **Keys live only in `.env`.** Never printed, logged, pasted in chat or committed.
- **Paid calls:** quote the cost before running more than ~20 paid calls (Groq, Cartesia, Twilio).
- **Commits:** no Co-Authored-By trailer. Commit or push only when the person asks.
- **Honest pushback** over agreement: if a plan is weak, say so, with the reason.
- **Deadline:** finale on 13 Dec 2026. The 8 Dec checkpoint and the tiers are in `plan/01-PRD.md` and `plan/06-IMPLEMENTATION.md`.
