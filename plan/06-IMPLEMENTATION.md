# 06 · Implementation Plan: build order
Sakhi, finale build. Local only, never commit.

> **7 Dec 2026 change: phases 2–6 below (phone audio, `phone.py`, the live call, call triggers, the ASHA app) are dropped.**
> - **Done 7 Dec:**
>   - the trusted person in the first run;
>   - "Tell <name>" (WhatsApp/SMS) on a danger sign, a high mood score and SOS;
>   - national helplines and a Maps hospital link;
>   - the next vaccine visit on Ghar;
>   - the UP facility list removed.
> - **8 Dec checkpoint, new bars.** A: voice works end to end on a real phone. B: danger, mood or SOS opens a ready message to her person, plus the right helpline.
> - **9–12 Dec:** choose v2 Tier 1 or the menopause pilot (one); then polish, rehearsals and the deck (a slide on rural mothers: the missed-call feature, later).
**Nothing here starts until Devansh says "go".** Each phase has a *done when*. `python test_sakhi.py` (no network) must pass after every phase.

## Phase 0: Devansh (5–6 Dec morning)
- [ ] Twilio: trial or paid ($20, auto-recharge **off**), one US number, Voice → Geo permissions → **India on**.
- [ ] Put `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` and `CALL_PIN` in `.env` yourself (never paste keys in chat).
- [ ] An Expo account (free) for EAS builds.
- [ ] Share these docs with Divya privately (they are not in git).
- [ ] **Decide:** does Divya build the ASHA app (Phase 6) in parallel from doc 05? Recommended: she knows Expo, and it halves the critical path.

*Done when:* `.env` has the Twilio keys and a PIN.

## Phase 1: setup (6 Dec morning)
1. Fast-forward merge `origin/no-end-date-hindi-mode` into `main` (approved 5 Dec).
2. Add `websockets` to `requirements.txt`; install in the venv.
3. Add the new variable names to `.env.example` (placeholders only).
4. Start the server (port 8020) + a `cloudflared` quick tunnel; set `PUBLIC_URL`.

*Done when:* tests pass on the merged code, and `https://{PUBLIC_URL}/api/status` answers from a phone.

## Phase 2: measure phone-quality audio (6 Dec)
1. ~30 test phrases: every danger phrase in `safety.py`'s self-test + 10 myth questions, in Hinglish and Devanagari.
2. Voice each with Cartesia → convert to 8 kHz μ-law (Cartesia raw `pcm_mulaw`) → WAV → `brain.transcribe` → `safety.check` / the router.
3. **Quote the cost before running** (~60 paid calls).

*Done when:* a caught/missed table is written to `plan/phone-audio-results.md`, and **every danger phrase is caught**. If not, fix `safety.py` patterns or the Whisper `HINT` first. The safety claim depends on it.

## Phase 3: `app/phone.py` core, offline (6–7 Dec)
1. μ-law → PCM16 table (256 entries).
2. Frame energy + turn detector (floor 400 ms; speech after 200 ms above `max(floor × 2.5, min)`; end after 800 ms quiet). These are the same numbers as `listenOnce` in `index.html`.
3. Utterance → WAV bytes (`wave`).
4. `voice.py`: an output-format parameter (mp3 for web, raw μ-law 8 kHz for phone); the format goes into the cache hash and the file extension.
5. Frame cutter: μ-law bytes → 160-byte frames → base64 `media` messages.

*Done when:* `test_sakhi.py` checks:
- the μ-law decode table (silence → 0, sign symmetry);
- synthetic silence → speech → 800 ms silence gives exactly one utterance;
- noise alone gives none.

## Phase 4: live call (7 Dec)
1. `POST /api/call`: checks (Twilio on, PIN, number, busy, cap) → Twilio REST with inline TwiML + a one-time token + `TimeLimit`.
2. `WS /phone/stream`:
   - `start` → token check → `opener(sid)` spoken;
   - `media` → turn detector → filler → `brain.transcribe` → `respond(sid, said)` → stream the reply;
   - `mark` → back to listening;
   - `stop` → clean up.
3. Thanks/bye → goodbye line → close. Silence prompts (8 s, ×3) → goodbye → close.
4. Blocking calls in `asyncio.to_thread`.
5. Per-turn log: `tel:…1234 | heard 1.1s | filler 0.2s | first audio 1.9s` (no full numbers).
6. Include the router in `app/main.py`.

*Done when:*
- a **fake call** passes in `test_sakhi.py`: `TestClient.websocket_connect("/phone/stream")` with a stubbed brain sends recorded frames, and we see the filler frames, then reply frames, a `turns` row, and an `alerts` row for a danger phrase;
- `/api/call` rejects a bad PIN, a bad number, a busy number and the cap;
- **a real call to Devansh's phone runs greeting → myth → danger → alert row** (bar A).

## Phase 5: call triggers (7–8 Dec)
1. `/api/asha`: masked `phone` + `callable` for `tel:` sids. `/api/status`: `phone` flag.
2. "Call me" for the mother: for 8 Dec, the quickest place is a pill on today's `index.html` (the judges' page until the Expo web export works). The v2 **Call me** screen comes with the Expo mother app in Phase 8. Number, PIN remembered (doc 05 open question), error lines from doc 03.
3. Today's web ASHA tab: a "Call karo" pill on callable mothers (sends `sid`), until the ASHA app replaces it.

*Done when:* both buttons ring a real phone, and each error case shows its Hindi or English line.

## Phase 6: ASHA app (7–8 Dec; Divya, or after Phase 4)
Built to the v2 look (doc 04) from day one, but only the 8 Dec pieces:
1. `npx create-expo-app sakhi-app` (TypeScript template); add `expo-audio`, `expo-font`, AsyncStorage. **One project for both sides** (doc 02); build the ASHA side first, because it is on the 8 Dec bar.
2. ASHA login ("ASHA didi ho?": server URL, PIN, ASHA name), saved in AsyncStorage.
3. **Aaj** (alerts part only) + **Maayein** from `GET /api/asha`, polled every 5 s; the "Live" badge and the offline banner; bottom bar Aaj · Maayein · Gaon (Gaon can be empty for now).
4. **Alarm overlay:** a new alert id → loud loop + vibration → "Dekh liya" → Maa ki kahani.
5. **Maa ki kahani** (basic): name, day, mood tile, the alert; "Visit kar liya" (`POST /api/alerts/{id}/done`), "Sakhi se call karwao" (`POST /api/call` with `sid`, `pin`).
6. Mukta font, v2 tokens and components from doc 04.

*Done when:* in **Expo Go on a real Android phone**, a danger phrase said on a real call sets off the alarm in < 10 s, and Call karo rings the mother back (bar B).

## Phase 7: 8 Dec checkpoint (evening)
- Run bars A and B (doc 01) end to end, twice. Write the result into `plan/checkpoint-8dec.md`.
- **Both pass** → Devansh picks **one** for 9–11 Dec:
  - **v2 Tier 1** (recommended): Phase 8 below; or
  - **the menopause pilot**: life stage as a setting; ~5 sourced cards; 3 danger signs; a new plan doc first.
- **Otherwise** → menopause is a vision slide, v2 is shown as designs, and 9–12 Dec go to polish, backups, networks.

## Phase 8: v2 by tier (9–11 Dec, only if picked on 8 Dec)
Screens to the v2 canvas; behaviour may be redefined first (update doc 03, then build).
0. **Day 1 of Phase 8:** try the Expo web export with mic recording. If it fails, today's `index.html` stays the judges' QR page.
1. **Mother app, T1, in `sakhi-app/`:** Login (phone + name + language, no OTP) → 7 first-run questions → consent → Sab taiyaar. Endpoints: `/api/login`, `/api/profile`; the profile is added to the `GENERAL` / `ELDER_NOTE` prompts and `opener()` (tests: the profile never reaches `safety.check`; mood-share off blocks only the ≥ 13 alert). Then Ghar (ring, next visit, mood due, tip, SOS), Baat (today's talk loop in the new look), Safar, Mere sawaal, Madad (helplines), plus Call me / Answer / Danger / Mood in the v2 look. Endpoints: `/api/me` (extended), `/api/history`, `/api/timeline`.
2. **ASHA app, T1:** Aaj ki visits + week counts, the Maa ki kahani timeline, the Gaon myths. Endpoint: `/api/asha` (extended).
3. **T2, only if T1 is done and stable:** Visit checklist (`visits`), Baby (`babies` + vaccines), counters (`logs`), live captions / barge-in.
4. **T3:** slides, not code.

*Done when:* every T1 screen shows real data from a real call, and `test_sakhi.py` covers visit-day and timeline logic.

## After 8 Dec (outline, detailed on 8 Dec)
| Date | Work |
|---|---|
| 9 Dec | First APK: `eas build -p android --profile preview`, installed on the ASHA demo phone. Phase 8 **or** the menopause pilot **or** polish. |
| 10 Dec | Real calls on Jio, Airtel, Vi, Divya's phone; tune thresholds (noisy room, speakerphone); barge-in if there's time. |
| 11 Dec | Pick finale hosting: measure a full turn from a phone (Render Singapore paid + disk vs laptop + tunnel). Push notifications in the APK if there's time. |
| 12 Dec | Warm the voice cache (speak every fixed line once); 5 full rehearsals of J1–J3; record the backup video of a real call; deck: phone call, ASHA app, cost per mother, the +1 caveat, next steps (Udyam → Indian number → inbound). Stage: headset mic or press-to-talk. |
| 13 Dec | **Finale.** Afterwards: wipe `data/sakhi.db` (judges' numbers), turn off the Twilio balance and number. |

## Done criteria
- **8 Dec:** bars A and B pass. Everything else is extra.
- **13 Dec:** the PRD success metrics. Above all: every danger phrase caught on phone audio, 5 clean rehearsals, and a backup video in hand.

## Cost watch (quote before running)
| Step | Paid calls (approx.) |
|---|---|
| Phase 2 measurement | ~60 (Cartesia + Whisper) |
| Each real test call (5 min) | ~$0.27 Twilio + ~10 Groq + a few Cartesia lines |
| Rehearsals (12 Dec) | ~25 min of calls ≈ $1.35 Twilio |
