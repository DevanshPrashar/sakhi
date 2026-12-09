# Sakhi: how we build it (read this first)

For everyone on Team Qurie (Devansh, Divya) and every AI coding session in this repo. If a rule here and your habit disagree, this file wins. Change it in a commit both of us can see.

## What lives where

| Path | What |
|---|---|
| `app/` | The Sakhi server (FastAPI). One turn: safety → who she is → mood → route → card / elders / general → voice. |
| `app/cards.json`, `app/safety.py`, `app/mood.py`, `app/meals.json` + `meals.py`, `app/vaccines.json`, `app/growth.json`, `app/nutrition.json` + `knowledge.py` | **All health text and all safety logic.** The model only routes; it never writes health advice for a card, a danger sign, the mood check or the food plan. |
| `sakhi-app/` | The Expo app (Android, iPhone via Expo Go, web). For every mother in India; no ASHA side (7 Dec). |
| `sakhi-app/src/app/` | Screens (Expo Router: every file is a route). The tabs (Ghar, Baby, Safar, Nutrition `food.tsx`; Sawaal was dropped 8 Dec) live in `(tabs)/`. **Declare each tab with `<Tabs.Screen name=… />` in `(tabs)/_layout.tsx`**, or Expo Router 58 renders a blank screen. Full-screen pages like `talk.tsx`, `madad.tsx` and `meal.tsx` sit outside `(tabs)/`. |
| `sakhi-app/src/ui.tsx` | Shared: `PressScale` (every button), `Icon`, `buzz` (haptics), motion constants, the language switch. |
| `sakhi-app/src/theme.ts` | Colour and font tokens. Never hard-code a hex in a screen. |
| `sakhi-app/src/api.ts` | The only place that talks to the server. |
| `plan/01-PRD.md` … `plan/06-IMPLEMENTATION.md` | Product, tech, flow, design, schema and build-order docs. Read the relevant one before building. |
| Design canvas | https://claude.ai/artifact/E4AcLk5Ug8mcEEEao2cxgH (page **v2 · Full**): the layout ideas. The look is now **Direction D** (8 Dec, see Design rules), which wins where they differ. |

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

- **Look: Direction D** (8 Dec, rose-terracotta revision): warm rose-terracotta and sage on a rose-alabaster canvas, no florals, light mode only. Tokens are in `src/theme.ts`; the v2 names were kept so every screen moved at once. `rose` is `#BF545A`, used for main actions, the chosen tab, the mic and today on the calendar. The spec's `#C95D63` gives white text only 4.0:1, so it is kept for glows and gradients. Rose *text* is `roseD` `#AD484E`. Red `#D13438` is **only** for danger and SOS. `teal` / `sage` are for calls, "done", sources and vaccines. Turmeric `gold` is for fills only, never text. Background `bg` is `#FCF8F7`, ink `#261E1E` (never pure black). Nutrient colours are in one place, `ring` in `theme.ts`: energy rose, protein sage, iron clay, calcium gold, vitamins mint.
- **Type:** Plus Jakarta Sans for English, Noto Sans Devanagari for हिंदी (`f` in `theme.ts`; on the web each face lists both, on a phone the system fills in Devanagari). Screen title 24 bold, card title 18 semibold, body 14–15, captions 12–13. Lora semibold (`f.mark`) is for the "Sakhi" wordmark only (the opening).
- **Icons:** the `Icon` set in `src/ui.tsx` (24 grid, 2 px stroke). No emoji, no icon library.
- **Touch:** every target ≥ 48 dp (a 36 px button carries `PressScale`'s 6 px hitSlop). Every pressable is a `PressScale`.
- **Cards:** `cardBox` in `theme.ts`: white, radius 18, a 1 px warm hairline, **no shadow**. Only what floats (the mic, sheets) takes the one shadow, `lift`. No card inside a card: a block inside a card is a `sand` tint. 16 px side padding, 12 px between cards, 8 px grid. No eyebrow or kicker labels above headings. No strike-through on Hindi text (it collides with the line along the top of the letters).
- **Words:** Hindi (Devanagari) **or** English, never Hinglish. Every label exists in both (`T.en` / `T.hi` in each screen). Short, warm, "aap" in Hindi. Buttons say their action ("Call", "कॉल करो", "Mark as visited").
- **Health text comes only from the server** (`cards.json`, `safety.HELP`, `mood.py`, `meals.json` (meals, notes, and `gives`: one sourced line per nutrient), `vaccines.json`, `growth.json`, `nutrition.json`: "your baby this week", NHS / CDC / WHO, a source on every stage). A screen never writes health advice of its own.
- **No sticky notes** (Direction D): the food plan's meals sit in plain cards. The `note*` tokens remain as quiet tints, never for alerts or actions.
- **The header on every tab** (`Hero` in `ui.tsx`): plain cream, no banner and no gradient. The title, one line under it, then `HeaderActions` (a language pill and a compact red SOS that opens Madad). No screen has a gradient header any more (9 Dec: Login and the first run went cream too); soft round glows (`Glow` in `ui.tsx`) sit only behind the opening's wordmark, the welcome picture and Talk's orb.
- **Tab bar** (9 Dec, Devansh: the MakeMyTrip / iOS 26 layout, back from the docked bar): **Home · Nutrition · Baby · Journey** on glass, then **Sakhi in her own circle** on the right. Phones: the platform's own bar (`NativeTabs`): iOS 26 Liquid Glass, with Sakhi as the native search-role circle (`(tabs)/sakhi.tsx` only redirects; a tap opens Talk); Android Material 3 with the Sakhi orb floating above it. Web: our floating glass bar (tap, or press and slide) with the orb beside it. The bar hides as she scrolls down (`useTabScroll()`) and comes back on the way up. Tab screens end their scroll content at `useTabSpace()`. Glass is for controls only, never under text.
- **Home (Ghar)**, top to bottom (the mockup):
  1. The header: a row with the avatar (her initial on blush), the हिं | EN pill (`LangPill`) and SOS; under it, on the full width so a name is never cut (9 Dec), "Namaste Priya" (24 bold, up to two lines) and "Day 6 with Aarav · Month 1". Names show with a capital first letter (`capital` in `ui.tsx`). On scroll, a slim top bar fades in.
  2. The Talk to Sakhi button.
  3. The month strip: "Month 1 · 6 of 30 days completed" and a 6 px bar.
  4. "Today's care": feeds (count, a "8–12 recommended · 2h ago" pill, the + button) and the iron tablet. All three of today's things done (feeds, iron, check-in) gives petals.
  5. The milestone row: vaccines → Baby, check-in → Talk.
  6. The mood faces (`FaceIcon`, one tap a day, `POST /api/feeling`; a log, never a score: the 10-question check stays the screening). Once answered: a 1.7 s thank-you, then the card fades away until tomorrow. A low face (1–2) with the check-in still due leaves "Feeling low? Do the check-in" instead.
  7. **For you**, last.

  Everything that looks tappable goes somewhere real.
- **Nutrition tab** (`Nutrition.tsx` + `Planner.tsx`, the mockup's food plan): "Today's food plan" with Change; a card of nutrient rings (the share of today's meals with each that she has eaten, as a %); the **7-meal timeline**. All meals eaten (9 Dec): a sage "Well done! You ate all 7 meals today" card with the nutrients covered and, for a breastfeeding mother, what she needs a day from ICMR-NIN (`feeding_need` in `main.py`, the fact's `numbers`). Never a count of calories or grams eaten: our meals have no sourced amounts. Each meal time is a dot on a rail: a sage tick when eaten, a rose ring for now, grey ahead. Each shows its time, title and the dish's short `name` (`meals.json`, both languages). The meal of this hour opens as a blush card with its portion, nutrient pills and a tick. Any meal opens **its own page** (`Meal.tsx`, `GET /api/meal`). What she ate and which choice she swapped to are shared (`useEaten` in `ui.tsx`, `usePicked` / `usePlanData` in `food.ts`). The kitchen picker is a three-column grid of tiles that turn sage with a tick. The meal page shows:
  - "What this meal gives": a bar per nutrient the meal carries, showing how many of today's meals with it she has eaten ("1 of 6 today"), and a line said simply from a verified `nutrition.json` fact (`meals.json` `gives`), with those facts' sources. No kcal or gram numbers: we have no sourced per-meal amounts. Add amounts only from IFCT (ICMR-NIN) with portion sizes.
  - "Sakhi's tip for you" (9 Dec): varied, so breakfast, lunch and dinner don't all say the same thing. A tip written for that meal (`meals.json` `tips`, `meals`), else one of its meal time's tips (`slots`) or her own note where it speaks to the meal (an operation on a protein meal, low blood on an iron meal; `TIP_FOR`), picked by the meal's id (`meals.tip_for`). Each tip is said simply from a verified `nutrition.json` fact, whose source joins the page's "From" line; never one that the meal's "gives" already says.
  - "Made from your kitchen".
  - The recipe, written only when she taps it.
  - "Swap meal" (the other choice for this meal time) and "Mark as eaten", in a row fixed to the bottom.
  - A photo when one is listed in `src/art.ts` (the list of pictures we still need: `assets/ASSETS.md`).
- **Celebrate only real achievements** (`<Celebrate play={n}>`, petals): all three of today's things done, a vaccine visit marked given, all of today's meals eaten (`ateMeal` in `food.ts`, from the plan's tick or a meal page's "Mark as eaten"). Never on a plain tap or a page load; nothing with reduced motion.
- **Baby:** the header is the baby (drawn baby, name, "Week 1 · Day 6", language and SOS), then the counters, "This week's milestones" (two facts from `growth.json` with the source), vaccines, danger signs. **Safar:** a month calendar (today rose, past days blush, a sage dot on vaccine days), her faces as a smooth two-week curve with a soft fill, "Coming up" with sage time badges, then "So far". **No Sawaal tab** (8 Dec, Divya): her past answers are no longer a screen (`/api/history` stays on the server). **Talk** (9 Dec, the listening design) opens on the **voice view** (this reverses 8 Dec's "opens on the conversation"): header × · "Sakhi is listening…" · SOS; the orb (translucent rose blobs in a thin ring, on a soft wash, moving with the voice); the caption (Sakhi's line word by word; while she thinks, the mother's own words, big); after an answer a row of chips rises (Replay answer, Today's food plan, Show conversation, the question chips; never under a danger answer); then the controls: a mini wave and who has the turn · the 64 px button · mute and the conversation. The conversation view is unchanged.
- **Login** (9 Dec, the welcome design): an opening once per app start (two glows grow and drift, the Lora "Sakhi" with a heart over the i rises in, "Always with you", 1.8 s, skipped with reduced motion), then the welcome (language pill, the picture `WELCOME_ART` in `art.ts` or the lotus in a blush halo until it arrives, "Namaste! Welcome to Sakhi", Get started). Get started slides up a sheet with the same name and +91 number as before: no OTP, no password. **First run:** a cream header, back · "Step 3 of 8" · a segmented bar (each segment turns rose, 200 ms), the question centred in ink under its icon.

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
  | Cards dealt in (a meal's choices) | `<Rise from="right">`: slides 56 px with a small turn; key it by its content so a change deals it in again |
  | Progress bars, nutrient bars | width, 450 ms |
  | Nutrient rings | fill clockwise, 600 ms |
  | Tab bar | Phones: the platform's native bar (`NativeTabs`). Web: the floating glass bar: the pill glides to the chosen tab, the icon pops 1.18x (360 ms), sliding follows the finger 1:1; it slides away on scroll down |

- **The app should feel alive, not static** (Devansh, 7 Dec): use `Rise` for every block on a screen, not a one-off CSS entrance.
- **Don't animate:** the tab *screens* themselves (no slide between tabs), the language switch, and the press itself beyond 120 ms.
- **Loops are only for state:** listening, thinking, speaking. Nothing loops for decoration.
- **Reduced motion:** respected everywhere (`ReduceMotion.System`, `useReducedMotion`).
- **Haptics:** `buzz()`: one per real event (a tick, a step, a danger card), never the only feedback, nothing on the web.

## How Sakhi answers (server rules)

- **Language: Hindi or English, never Hinglish.** Sakhi answers in the language she *spoke*: Whisper detects it each turn (`brain.transcribe`), whatever the app's switch says. Typed words and the greeting use the app's language. Every fixed line on the server is a pair, `L(s, english, hindi)`; cards and help lines have `say` (English) and `say_hi`. The voice note for her elders is always Hindi. Mothers may still *speak* Hinglish: the danger patterns and the router read it.

- **Food answers stand on verified facts** (8 Dec): `app/nutrition.json` holds facts read from WHO, ICMR-NIN, MoHFW, NHS, CDC and ABM, each with its exact quote, page and link. `knowledge.py` picks the ones for her question and profile, in code, and the general answer says them simply; the source line names the bodies. Spoken facts carry no numbers (`numbers` is for the food plan only). Add a fact only from a source you have opened, with its quote; list what is missing under `gaps`. A question with facts for it is never off-topic. If she asks about a food outside her diet (eggs when vegetarian), she gets the facts about it: what she eats is her choice. **Test set:** `nutrition_eval.json` (English, Hinglish, Hindi; every fact reached). Add a case with every new fact. `test_sakhi.py` runs it offline; `python test_nutrition.py --live N` sends N questions through the real model (paid, about 2 Groq calls each).
- **Her own diet plan, from her kitchen** (8 Dec): "personalise my diet", "diet plan banao", "मेरा खाने का प्लान" (`MY_PLAN`, or the router's `plan`) → the food plan's own note on steady energy, then Sakhi asks what food she has at home (and whether she eats eggs or meat, if not known). Her answer is read by the model into `meals.json` **kitchen** ids only (`KITCHEN_READ`); code saves them as `habits.have` and makes Ghar's plan from meals she can make (`needs` on each meal; `"a|b"` is either). She can also tick her kitchen by hand in the planner's form ("What's in your kitchen?", grouped chips from `meals.json` `kitchen_groups`; eggs, meat and fish only for a diet that eats them; `POST /api/habits` `have`). Ghar shows "Made from your kitchen" + "Change kitchen", or an "Add what's in your kitchen" button. Plain "what should I eat (now)?" asks too while her kitchen is unknown or older than 7 days. Each kitchen section has "+ Add" for her own items (`habits.extra`); one model call files each under a kitchen id (`KITCHEN_SORT`, the section's food if it can't), so the plan can use it. **Recipes** (`POST /api/recipe`, the book button on each meal): the model writes the cooking steps for a meal of her plan from her kitchen; it never chooses the meal and never says what food does for health. Code checks every recipe (`recipe_ok`: her diet, nothing sweet with high sugar, no health claims, brands or medicines) and caches it; a failed check twice gives an honest "not now". Her own request always asks (showing what she said last time); the router's `plan` asks again only after 7 days. Add a meal only with its `needs`.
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
