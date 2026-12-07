# 03 · App Flow: every screen, every path
Sakhi, finale build. Local only, never commit.

> **7 Dec 2026 change:**
> - The phone-call flow and the ASHA app screens below are **dropped**.
> - The first run's place (pincode) and ASHA questions are replaced by one question: **"Who should Sakhi tell if you need help?"** (relation, name, number; may skip).
> - A danger card, a high mood score and SOS show **"Tell <name>"** (WhatsApp, SMS) and **"Nearest government hospital"** (Maps).
> - Ghar shows the **next vaccine visit**, not an ASHA visit. Safar has no ASHA visits.
Screens follow the v2 design (canvas page **v2 · Full**: https://claude.ai/artifact/E4AcLk5Ug8mcEEEao2cxgH). **Behaviour on each screen may change later.** When it does, update this file first.
Tier tags (T1 / T2 / T3) match doc 01. Untagged = needed for the 8 Dec bar or already exists.

## Surfaces
| # | Surface | Who |
|---|---|---|
| 1 | **Phone call** (no screen) | The mother, a judge |
| 2 | **Mother app** (rebuilt, v2) | A mother with a smartphone, a judge |
| 3 | **ASHA app** (Android, Expo, v2) | The ASHA |
| 4 | Today's web ASHA tab | Judges, until the ASHA app is ready |

## 1 · The phone call
```
POST /api/call ──► Twilio dials her ──► she answers ──► WS /phone/stream "start"
   │
   ├─ known number? opener(sid)  "Namaste Priya, aaj aapka 10va din hai…"
   │                              (+ follow-up on the last alert / mood offer / last topic)
   └─ new number?   "Namaste, main Sakhi hoon, aapki saheli. Aapka naam kya hai,
                     aur delivery ko kitne din hue?"
   ▼
LISTEN ── she talks; turn ends after 1.5 s of quiet (2.5 s after a mood question)
   ▼
"Hmm, achha…" (cached filler, instant) ──► Whisper ──► respond(sid, said)
   ▼
SPEAK (streamed μ-law) ──► mark received ──► LISTEN …
```
**How a call ends:**
- She says thanks or bye → goodbye line naming her ASHA didi → hang up.
- 8 s of silence → "Hello, aap sun rahi ho?" After two more silent prompts → goodbye → hang up.
- `TimeLimit` (`CALL_MAX_SECONDS`) reached → Twilio hangs up.
- She hangs up → `stop` event → clean up.

**Rules on the call:**
- Half duplex at first; barge-in later (T2).
- Danger → spoken help line, an alert row, and the ASHA app rings.
- Self-harm words are never read back.
- Language: Sakhi answers in the language she speaks, Hindi or English (detected each turn). Default Hindi.
- Her number is her id: `sid = tel:+91XXXXXXXXXX`.

## 2 · Mother app (v2)
**Navigation:** a bottom bar with **Ghar · Baby · Safar · Sawaal**. Two things are always reachable:
- **SOS** (top right on Ghar) → Madad;
- **"Sakhi se baat karo"** → Baat.

**Login and first run (T1, Expo):**
```
Login (naam, +91 number, हिंदी | English)  ── "Aage chalo"
   ├─ known number → Ghar (no OTP, no questions again)
   └─ new number  → 7 questions, one per screen (tap or speak; Sakhi reads each aloud; * can skip)
                     1 Delivery kab hui?   2 Normal / Operation   3 Pehla baccha?
                     4 Koi dikkat? (BP, khoon ki kami, sugar, neeche taanke / episiotomy, bahut khoon baha, thyroid, kuch aur: apne shabdon mein)*   5 Baby: ladka/ladki, naam*
                     6 Janm ka vazan*   7 Doodh: sirf maa ka / upar ka bhi
                  → Ijaazat (consent: remember + danger→ASHA required; mood→ASHA her choice)
                  → Sab taiyaar (what Sakhi knows, "Badlo" on each) → Ghar
```
- Each question shows "Kyun poochh rahi hoon" (why we ask) in one line.
- Back works on every step, and answers are kept.
- Answers can be changed later from Sab taiyaar.
- **No end date, and no 42-day frame:** postpartum is traditionally 6–8 weeks, but recovery runs for months, so no screen counts toward 42 or treats it as an ending. Ghar's ring shows her age (days, then weeks, then months, the server's `since()` steps) and fills through the current month of the baby's life, fresh each month. Safar's calendar is always that month as 30 days ("Pehla mahina, din 1–30", "Doosra mahina, din 31–60", …), with ASHA visit days outlined and vaccine days dotted. The ASHA visit days 3–42 stay: they are the government schedule, shown as dates inside her months. Baby's vaccines run to 16–24 months.
- **ASHA side:** the "ASHA didi ho?" link on Login → server URL + PIN + name → Aaj.

| Screen | On it | Goes to |
|---|---|---|
| **Ghar** | Name, language switch, SOS; age ring + next ASHA visit + haal-check due (T1); **Sakhi se baat karo** + 📞 call-me; **Aaj ka khaana**: 7 small meals as sticky notes (every 2–3 hours, against weakness and sugar dips while feeding), made by the server from her food habits (asked once: veg / egg / non-veg, roti / rice; "Change") and her first-run answers (low blood: iron first; sugar: no sweet foods; BP, operation, breastfeeding: a note each), "Ate it" ticks and the day's nutrient bars; then Aaj ke kaam. (The day's tip was removed.) | Baat, Call me, Madad, Mood check |
| **Sakhi se baat** | Live talk. **Now:** mic, answer cards with source, Maaji note. **T2:** live captions with the spoken line highlighted, "galat suna? Theek karo", save, suggested next questions, "Rok kar bolo" (barge-in), large text | Answer card, Danger, Mood check |
| **Call me** | `+91` number → **Call karo**; the "+1 number se call aayegi" warning. T3: "Kab?" (Abhi / Shaam 6 / Har 3 din) | Back to Ghar; the phone rings |
| **Answer card** | "Ghar mein kehte hain" vs "Sakhi kehti hai", source, **Maaji ko sunao**, Phir se suno, Aur poochho | Baat |
| **Danger** | Red header, what she said, **108**, **ASHA didi**, "Sunita didi ko bata diya", "Main theek hoon" | Calls; back |
| **Mood check** | Question n / 10, progress, four tap answers **or** speak, "Baad mein" | Result line → Ghar; self-harm → Danger |
| **Baby** (T2) | Baby profile, feed and nappy counters, vaccine timeline ("Sakhi ek din pehle call karegi" = T3), one-tap baby danger signs. **Vaccines:** she marks a *visit*, never a vaccine name: when its date comes, the visit is told the way she saw it ("dono jaanghon mein ek-ek teeka…") with **Haan, sab lag gaye** / **Kuch reh gaya / pata nahi**; the second puts "Teeka card dekhein: 6 hafte" on her row for the ASHA, who reads the card. **Badlo** undoes a mark | Danger |
| **Safar** (T1) | Month-of-life calendar (today, days gone, ASHA visit days, vaccine days; see "No end date" above), "Aage" (next ASHA visit, next vaccine visit or one to mark, next mood check), "Ab tak" timeline, "Sakhi har din saath hai". **Built:** "Ab tak" starts with the next ASHA visit, then her questions (a topic once), mood checks as a level ("mann theek / thoda bhaari / ASHA didi ko bataya"), danger and SOS alerts with "ASHA didi ne dekh liya" once the ASHA marks the visit, and vaccine marks. Thoughts of self-harm never appear on it: her phone is often the family's. Past visit days are not shown as "ASHA didi aayi": nothing records a visit yet (T2 `visits`) | Baat (empty state) |
| **Mere sawaal** (T1) | Search (type or speak), topic filters, saved answers: play, source, "Maaji ko" | Answer card |
| **Madad + parivaar** | SOS button, helplines 108 / ASHA / 14416 / 112 (T1); family contacts with switches "khatre mein batao" and "Sakhi call kare" (T2/T3) | Danger, phone dialler |

## 3 · ASHA app (v2)
**Navigation:** a bottom bar with **Aaj · Maayein · Gaon**, plus ⚙ Setup (Expo Router tabs).

| Screen | On it | Goes to |
|---|---|---|
| **Setup** (first run, ⚙) | Server URL, PIN, ASHA name → Save | Aaj |
| **Aaj** (home) | "Live" badge (polling ok); open alerts on top (red = danger, amber = mood); **Aaj ki visits** in order (T1); week counts (T1) | Alarm / Maa ki kahani / Visit |
| **Alarm overlay** | Full-screen red, name, what she said, sound + vibration; **Dekh liya**, **Sakhi se call karwao** | Maa ki kahani |
| **Maayein** | Every mother: day, mood, open alerts, 📞 if callable | Maa ki kahani |
| **Maa ki kahani** | Mood / baby / last-visit tiles; tabs Kahani · Baby · Meri notes; timeline of calls, mood checks, visits, questions (T1); **Sakhi se call karwao**, **Visit shuru** / **Visit kar liya** | Visit, call |
| **Visit checklist** (T2) | Mother checks, baby weight, baby checks (Haan / Nahi), spoken note; **Visit poori, save karo** | Aaj |
| **Gaon** | Counts: khatra / mann bhaari / theek; top myths with bars (T1); **Sabko sandesh** (T3) | — |

## Key journeys
**J1, the judge:** says their number → Call me (or ASHA app) → their phone rings → Sakhi asks name and days → "papita kha sakti hoon?" → sourced answer → bye.

**J2, the danger loop (the money shot):**
1. On the call: "mujhe bahut khoon aa raha hai."
2. `safety.check` catches it, the help line plays, and an alert row is saved.
3. Within 10 s the ASHA app alarm goes off → **Dekh liya** → Maa ki kahani.
4. **Sakhi se call karwao** → Sakhi calls back: "…pichhli baar aapne bataya tha: … Ab kaisa hai?"
5. **Visit kar liya** closes the alert.

**J3, mood check:** Ghar shows "haal-check aaj" → 10 questions (tap or speak) → a total ≥ 13 (or any self-harm answer) → an amber or red alert in the ASHA app.

**J4, returning mother:** the same number or phone → greeted by name with her day and a follow-up; Safar and Mere sawaal show her history.

**J5, home visit (T2):** Aaj → visit list → **Shuru** → checklist + weight + spoken note → **save** → Sakhi uses the note on the next call.

**J6, village message (T3):** Gaon → Sabko sandesh → record or edit → **N maaon ko bhejo** → Sakhi phones each mother.

## Empty, loading and error states
| Where | Situation | What she or the ASHA sees or hears |
|---|---|---|
| ASHA · Aaj | No alerts, no visits | "Sab theek hai. Aaj koi alert ya visit nahi." |
| ASHA, any screen | Server unreachable | Grey banner "Server se jud nahi pa rahe…", retries every 5 s; the Live badge turns grey |
| Mother · Safar / Sawaal | New mother, no history | "Sakhi se pehla sawaal poochho" + the talk button |
| Call me / Call karwao | Bad number | "10 ank ka mobile number daaliye" |
| Call me / Call karwao | Wrong or missing PIN (asked once, then remembered; see doc 05 for the open question of no PIN on the mother side) | "PIN galat hai" |
| Call me / Call karwao | Hourly cap hit | "Abhi bahut calls ho gayi, thodi der baad" |
| Call me / Call karwao | Number already on a call | "Is number pe call chal rahi hai" |
| Call me / Call karwao | Twilio not set up | "Phone abhi chalu nahi hai" (the 📞 button is hidden when `/api/status.phone` is false) |
| Call me / Call karwao | Sent to Twilio | "Phone aa raha hai…" (no answered/busy state) |
| On a call | Whisper or Groq fails | "Maaf karna, phir se boliye", and keeps listening |
| On a call | Cartesia fails | Cached goodbye clip, then hang up |
| On a call | Unknown or expired stream token | Socket closed at once |
| Mother · Baat | No mic permission | The typed box opens |

## Redirects
- First run done → Ghar.
- SOS → Madad. Any danger → Danger.
- Mood check finished → Ghar, with the result line spoken.
- ASHA: Setup saved → Aaj; alarm "Dekh liya" → that mother's Maa ki kahani; "Visit kar liya" / "Visit poori" → Aaj.
