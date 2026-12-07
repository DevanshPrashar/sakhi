# 05 · Backend Schema: data, API, access
Sakhi, finale build. Local only, never commit. This is also **the contract the ASHA app is built against**.

> **7 Dec 2026 change:**
> - Profile: `asha` and `place` are replaced by `person: {relation, name, phone}`, and consent is `{remember, tell_mood}`.
> - Replies to a danger sign, a high mood score and `POST /api/sos` carry `tell: {phone, who, text}` (the message in her language, from `safety.TELL`). Danger replies also carry `hospital: true`.
> - `/api/me` has `person` and `next_vaccine` (no `asha`, `near` or `next_visit`). `/api/timeline` has no `visit_days`.
> - `/api/nearby` and `/api/call` are gone; Twilio is dropped.
> - Alerts are still recorded (they drive the next greeting's follow-up and Safar).

## Database: SQLite via `app/db.py` (existing)
**Until 8 Dec: no new tables, one optional column.** The v2 tables below come after the 8 Dec bar, in tier order (doc 01).

| Table | Columns | Notes |
|---|---|---|
| `mothers` | `sid TEXT PK`, `name`, `delivered` (ISO date), `created` | A caller's `sid` = **`tel:+91XXXXXXXXXX`**. The number *is* the id, so memory works across calls. Web mothers keep a random uuid. `day` is computed, not stored. |
| `turns` | `id PK`, `sid`, `at`, `said`, `kind`, `card`, `reply` | One row per turn, web or phone. *Nice to have:* `via TEXT` ('web' / 'phone'), added with the same `ALTER TABLE … except sqlite3.OperationalError` pattern `db.py` already uses for `alerts.done`. |
| `moods` | `id PK`, `sid`, `at`, `score` | EPDS totals. |
| `alerts` | `id PK`, `sid`, `at`, `kind` (`mother`/`baby`/`mind`/`mood`), `said`, `reason`, `by`, `done` | `done` = when the ASHA marked the visit. The app detects new alerts by `id`. |

**Relationships:** `turns.sid`, `moods.sid` and `alerts.sid` → `mothers.sid` (many to one, by convention; SQLite has no foreign key declared).

**Indexes:** none needed at demo scale. Add `(sid)` indexes only if a table passes ~100k rows.

### Worked out in code, no table
| Value | From |
|---|---|
| Day since delivery, day ring (T1) | `mothers.delivered` (exists) |
| ASHA visit days 3, 7, 14, 21, 28, 42 and "next visit" (T1) | `mothers.delivered` + a fixed list in code |
| ASHA "Aaj ki visits" (T1) | every mother whose day is a visit day today, minus those with a `visits` row for that day (T2; before T2: all due) |
| Vaccine due dates (T2) | `babies.born` + the national schedule as a fixed list in code (check it against the official schedule) |
| Mere sawaal (T1) | `turns` where `card IS NOT NULL` (answer = the card's text + source) |
| Timelines (T1) | `turns` + `moods` + `alerts` (+ `visits`, T2), ordered by time |
| Village myths (T1) | existing `db.overview()` topics query |

### Login + profile (T1, with the Expo mother app)
- `mothers` gains `profile TEXT` (JSON), added with the same `ALTER … except OperationalError` pattern:
  ```json
  {"birth": "normal|operation", "first_baby": true, "problems": ["bp","low_blood","sugar"],
   "feeding": "breast_only|formula_too", "lang": "en|hi",
   "consent": {"remember": true, "danger_to_asha": true, "mood_to_asha": true, "at": "2026-12-…"}}
  ```
- `babies` (below) moves up to **T1**: onboarding asks the baby's sex, name and birth weight, and `born` = the delivery date.
- **Rules in code:**
  - `profile` is read only by the prompt builders (`GENERAL`, `ELDER_NOTE`, `opener`), never by `safety` or the mood scoring;
  - `consent.mood_to_asha = false` skips only the mood ≥ 13 alert; danger and self-harm alerts always go;
  - `/api/forget` deletes the profile and the baby too.

### Later tables (T2; their shape may change when the screens' behaviour is settled)
Added with `CREATE TABLE IF NOT EXISTS`, the same as today.
| Table | Columns | For |
|---|---|---|
| `babies` (**T1**, see above) | `sid PK` (the mother's sid), `name`, `sex`, `born` (ISO date), `birth_kg` | Onboarding, Baby screen |
| `vaccines` (built) | `sid`, `stop` (the visit's day: 0, 42, 70, 98), `status` (`given` / `check`), `at`; PK (`sid`, `stop`) | Baby screen marks; `check` → "Teeka card dekhein" on the ASHA's mother row. The schedule and plain-words text are in `app/vaccines.json` |
| `logs` | `id PK`, `sid`, `at`, `kind` (`feed` / `nappy` / `ifa`), `n` | Feed and nappy counters, "Aaj ke kaam" |
| `visits` | `id PK`, `sid`, `at`, `day`, `checks` (JSON text), `baby_kg`, `note` | ASHA visit checklist; `note` feeds the next call's opener |
| `family` | `id PK`, `sid`, `name`, `relation`, `phone`, `on_danger` (0/1), `sakhi_may_call` (0/1) | Madad · parivaar (T2), danger and saas calls (T3) |

## In memory only (`app/phone.py`, one process)
| Name | Shape | Purpose |
|---|---|---|
| `calls` | `{token: {"sid", "lang", "started"}}` | One per requested call. The token is `secrets.token_urlsafe(16)`, **single-use**, and expires after 2 min if no stream starts. It is how `/phone/stream` knows the socket came from our call. |
| `live` | `set` of sids | One live call per number. |
| `recent` | list of timestamps | The `CALLS_PER_HOUR` cap. |

*Ceiling:* in-memory state means one server process. Move it to SQLite if we ever run several.

## Endpoints
### New
**`POST /api/call`**: start an outbound call. Form or JSON:
```
to   : "+91XXXXXXXXXX"   (either this…)
sid  : "tel:+91XXXXXXXXXX" (…or an existing mother's id, from the ASHA side)
pin  : "…"
lang : "en" | "hi"  (optional; default the mother's last language, else hi; an old "hinglish" is read as "en")
```
Checks, in order:
1. Twilio is configured.
2. The PIN matches (`secrets.compare_digest`).
3. The number matches `^\+91[6-9]\d{9}$`.
4. That number has no live call.
5. The hourly cap isn't reached.

Then it calls Twilio. Replies:
- `{"ok": true, "call": "queued"}`
- `{"error": "pin" | "number" | "busy" | "cap" | "off" | "twilio"}`

The page and the app map those error codes to the Hindi and English lines in doc 03.

**`WS /phone/stream`**: Twilio only.
| Direction | Event | Content |
|---|---|---|
| in | `connected` | protocol hello |
| in | `start` | `streamSid`, `customParameters.token` → look up `calls[token]`; unknown → close |
| in | `media` | base64 μ-law 8 kHz, 20 ms |
| in | `mark` | our mark name came back = that clip finished playing |
| in | `stop` | call over → clean up `live` |
| out | `media` | base64 μ-law, 160-byte frames |
| out | `mark` | sent after each reply clip |
| out | `clear` | (later, barge-in) drop queued audio |

### Changed
**`GET /api/asha`**: each mother gains two fields:
- `phone`: masked, e.g. `"+91 ••••• •1234"`, only for `tel:` sids;
- `callable`: `true` for `tel:` sids.

The raw `sid` stays (it's what "Call karo" sends). Screens show only the masked `phone`.

**`GET /api/status`**: add `"phone": true|false` (Twilio configured), so the page hides "📞" when calls are off.

### Later endpoints (shape may change)
| Tier | Method | Path | Returns / does |
|---|---|---|---|
| T1 | POST | `/api/login` | `{phone, name, lang}` → `{sid, known, profile}`; validates `^\+91[6-9]\d{9}$`; no OTP |
| T1 | POST | `/api/profile` | `{sid, answers, consent}` → saves `mothers.profile` + `babies`; also sets `delivered` from the delivery date |
| T1 | GET | `/api/me` (extend) | + `next_visit`, `visit_days`, `mood_due`, `tip` (a card id) |
| T1 | GET | `/api/history?sid=` | Saved answers: `[{at, day, said, card, say, source}]` |
| T1 | GET | `/api/timeline?sid=` | **Built (mother side):** `{day, visit_days, items: [{at, day, kind: question / mood / alert / vaccine, …}]}`, newest first, 30 at most; leaves out `mind` alerts and `mood` alerts (the mood item says it). Also `vaccines` (every visit with her mark: the app picks the next by her day) and `mood_due_in` (days to her next mood check, the same rule as the opener's offer; null until she has told Sakhi her days). The ASHA's Maa ki kahani still to come |
| T1 | GET | `/api/asha` (extend) | + `today: [{sid, name, day, why}]` visits due, + `week` counts |
| T2 | GET | `/api/baby?sid=` | **Built:** `{day, visits: [{day, when, when_hi, names, looks, looks_hi, source, url, status}]}`. Baby profile still to come |
| T2 | POST | `/api/baby/vaccine` | **Built:** `{sid, stop, status}`, status `given` / `check` / empty (undo) → the same shape as GET |
| T1 | GET | `/api/plan?sid=` | **Built:** today's food plan `{habits, slots: [{id, hour, time, time_hi, title, title_hi, meal: {id, en, hi, tags}}], notes: [{en, hi}], source, url}`; `habits: null` = ask what she eats first. Made in code (`meals.py`) from `meals.json`; rotates by her day |
| T1 | POST | `/api/habits` | **Built:** `{sid, diet: veg\|egg\|nonveg, staple: roti\|rice\|both}` into `mothers.profile.habits` → the plan |
| T2 | POST | `/api/log` | `{sid, kind, n}` feed / nappy / ifa |
| T2 | POST | `/api/visits` | `{sid, day, checks, baby_kg, note}`; also closes that mother's open alerts |
| T2 | GET / POST | `/api/family` | Family contacts and their switches |
| T3 | POST | `/api/broadcast` | `{text, pin}` → Sakhi phones every mother (cost quote first) |

### Unchanged
`POST /api/hello`, `POST /api/turn`, `POST /api/say`, `POST /api/forget`, `GET /api/me`, `GET /api/voice/{h}.mp3`, `GET /api/alerts`, `POST /api/alerts/{id}/done`, `GET /`.

### What the ASHA app uses
| Action | Call |
|---|---|
| Poll every 5 s | `GET {server}/api/asha` → `mothers[]`, `alerts[]` (newest first), `topics[]`, `asha` |
| Visit kar liya | `POST {server}/api/alerts/{id}/done` |
| Call karo | `POST {server}/api/call` with `sid`, `pin` |
| Is the server up / phone on | `GET {server}/api/status` |

## Auth and roles
- **No logins** (demo, one ASHA).
- **Open question, mother-side PIN:** the v2 "Call me" screen shows no PIN field.
  - **Default for now:** the PIN is still required; the mother app asks once and remembers it on that phone.
  - **Option:** drop the PIN for mother-side calls to *her own saved number only*, with a stricter cap (e.g. 3 calls per number per day).
  - Decide in Phase 5.
- **`CALL_PIN` guards the endpoints that spend money** (`/api/call`, later `/api/broadcast`). The guards on spend: PIN + `TimeLimit` + `CALLS_PER_HOUR` + one live call per number + the Twilio balance with auto-recharge off.
- Read endpoints stay open, as today.
- *Ceiling:* anyone with the URL can read the dashboard. Real use needs an ASHA login and data per ASHA.

## Sensitive data
| Data | Handling |
|---|---|
| Callers' phone numbers (judges, testers) | Stored as `sid` in `sakhi.db`; **masked on every screen; never logged in full** (log `tel:…1234`). **Wipe `data/sakhi.db` after the finale.** |
| Self-harm words | Never shown or read back (existing: `said` blanked for `kind == "mind"`). |
| Keys (Groq, Cartesia, Twilio) | `.env` only; never printed, logged or committed. |
| The stream token | Single-use, 2-minute life, never logged. |

## File storage
- `data/sakhi.db`: everything Sakhi remembers.
- `data/tts/{hash}.mp3`: web voice cache (existing).
- `data/tts/{hash}.ulaw`: phone voice cache (new). The hash includes the output format.
