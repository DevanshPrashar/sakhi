# 02 · TRD: Technical Requirements Document
Sakhi, finale build. Local only, never commit.

> **7 Dec 2026 change:** Twilio, `app/phone.py`, Media Streams, the μ-law work and the ASHA app are **dropped**. The stack is the FastAPI server and the Expo app only. Alerts to her trusted person are WhatsApp (`https://wa.me/<number>?text=`) and SMS (`sms:` link) links the app opens: no SMS provider and no DLT. The UP facility list (`places.py`) is removed. The nearest hospital is a Maps search link. See 01-PRD.md for the full change.

## Locked choices
| Field | Choice |
|---|---|
| **Base code** | `main` after a fast-forward of `origin/no-end-date-hindi-mode` (Divya: Hindi mode, no end date, off-topic rule, Render deploy). |
| **Backend** | Python 3.12 + FastAPI (existing). **One new file: `app/phone.py`.** No other new modules. |
| **Mobile apps** | **Expo** (current SDK), TypeScript. **One Expo project, `sakhi-app/`, holds both the mother app and the ASHA app**: one theme, one set of components, one API client, one APK. The login decides which side opens: mother = phone + name; ASHA = a small "ASHA didi ho?" link → server URL + PIN. Dev in Expo Go; APK via `eas build -p android --profile preview`. |
| **Web for judges** | The same project exported with `npx expo export --platform web`, served by FastAPI, so a QR still works without installing anything. **Risk to test on day 1:** mic recording on the web export (`expo-audio`). Fallback: today's `index.html` stays the judges' web page. |
| **Database** | SQLite through `app/db.py` (existing, stdlib). See doc 05. |
| **Auth** | No logins (demo, one ASHA). `CALL_PIN` guards the only endpoint that spends money. |
| **Speech to text** | Groq Whisper `whisper-large-v3` (`brain.transcribe`). |
| **Routing model** | Groq `qwen/qwen3.8-27b` (`brain.ask_json`). |
| **Voice** | Cartesia `sonic-3` (`voice.py`), streamed and cached on disk. |
| **Phone** | Twilio Programmable Voice (outbound only) + Media Streams. |

## Reuse, don't rewrite
| Need | Existing code |
|---|---|
| One turn: her words → safe reply | `respond(sid, said)` in `app/main.py` |
| What Sakhi says when the call opens | `opener(sid)` in `app/main.py` |
| Conversation state (mood step, language) | `session(sid)` in `app/main.py` |
| Speech to text / JSON from the model | `brain.transcribe`, `brain.ask_json` in `app/brain.py` |
| Danger signs | `safety.kinds` in `app/safety.py`: every sign in her words, each part read as hers or the baby's (runs inside `respond`) |
| Voice + disk cache | `voice.prepare`, `voice.stream`, `voice.cached` in `app/voice.py` |
| Memory and alerts | `db.*` in `app/db.py` |

The phone is **a second door into the same `respond()`**. Safety, memory, the mood check and alerts are not duplicated.

## Phone call design
- **Start a call:** `httpx` POST (no Twilio SDK) to
  `https://api.twilio.com/2010-04-01/Accounts/{TWILIO_ACCOUNT_SID}/Calls.json`
  - Basic auth: `TWILIO_ACCOUNT_SID:TWILIO_AUTH_TOKEN`.
  - Form fields: `To`, `From=TWILIO_FROM`, `TimeLimit=CALL_MAX_SECONDS`, and inline `Twiml`:
    ```xml
    <Response><Connect><Stream url="wss://{PUBLIC_URL}/phone/stream">
      <Parameter name="token" value="{one-time token}"/>
    </Stream></Connect></Response>
    ```
- **Audio in:** Twilio `media` events with base64 μ-law, 8 kHz, 20 ms frames (160 bytes).
  - μ-law → PCM16 through a 256-entry table (`audioop` is gone in Python 3.13).
  - Turn detection uses the browser's rules, moved to the server:
    - learn the noise floor over 400 ms;
    - speech once energy stays above `max(floor × 2.5, min)` for 200 ms;
    - end of turn after 800 ms of quiet.
  - One utterance → in-memory WAV via stdlib `wave` → `brain.transcribe`.
- **Audio out:** Cartesia `output_format = {"container": "raw", "encoding": "pcm_mulaw", "sample_rate": 8000}`, so no conversion on our side.
  - Cut into 160-byte frames and sent as Twilio `media` events, then a `mark` so we know when playback ends.
  - Cached on disk like the mp3s, with **the format in the cache key** (`.ulaw` files).
- **Filler:** a cached "Hmm, achha…" clip starts the moment her turn ends, so the line is never silent while Whisper and the router run.
- **Half duplex at first:** we ignore her audio while Sakhi is speaking. Barge-in (Twilio `clear`) comes later.
- **Hang up:** close the WebSocket. After `<Connect>` there's no more TwiML, so the call ends.
- **Threads:** the WebSocket handler is async. The blocking Groq and Cartesia calls run in `asyncio.to_thread`.

## Login and profile
- `POST /api/login {phone, name, lang}` → `{sid: "tel:+91…", known, profile}`. No OTP.
  - A known number goes straight to Ghar.
  - The app keeps `sid` in AsyncStorage.
- First-run answers → `POST /api/profile`, stored on the mother (doc 05).
- `main.py` builds a 2–4 line "About her" block from the profile and adds it to the `GENERAL` and `ELDER_NOTE` prompts and to `opener()`. **Never to `safety` or the mood scoring.**
- The mood-share consent gates only the score ≥ 13 alert. Danger and self-harm alerts always go.

## ASHA app design
- **Libraries:**
  - `expo-audio` (alarm sound);
  - React Native `Vibration`;
  - `@react-native-async-storage/async-storage` (settings);
  - `expo-font` (Roboto, Noto Sans Devanagari).
- **Navigation: Expo Router** (the SDK 58 default; tabs and stacks come free, and Android Back works). No state library: `useState` + AsyncStorage. The Login screen (5 Dec) is a single screen in `App.tsx`; it moves under `src/app/` when the second screen lands.
- **Alerts:** poll `GET /api/asha` every 5 s while the app is open. A higher alert id than the last one seen sets off the alarm.
- **Push when the app is closed** (later, APK only): `expo-notifications` + FCM. Since SDK 53, Expo Go on Android can't receive remote push.

## Hosting
| When | Where |
|---|---|
| Dev (6–10 Dec) | Laptop + `cloudflared` quick tunnel (https and wss work). `PUBLIC_URL` = the tunnel host. |
| Finale | Chosen 11 Dec after measuring a full turn from a phone. Leading option: a Render paid instance in Singapore + a persistent disk. The free plan sleeps (12.6 s cold start measured 5 Dec) and has no disk. |
| Backup | Laptop + tunnel + our own phone hotspot → a recorded video of a real call. |

## Third-party services
| Service | Purpose | Cost |
|---|---|---|
| Groq | Whisper + routing model | Paid, small per turn |
| Cartesia | Sakhi's voice | Paid per character; cache makes repeats free |
| Twilio | Outbound calls + media stream | ~$0.0496/min to Indian mobiles + ~$0.004/min stream ≈ ₹4.6/min; US number ~$1.15/month; **$20 top-up, auto-recharge off** |
| Expo / EAS | ASHA app build | Free tier |

## Environment variables (names only; values live in `.env`)
Existing: `GROQ_API_KEY`, `STT_MODEL`, `STT_LANGUAGE`, `LLM_MODEL`, `CARTESIA_API_KEY`, `TTS_VOICE`, `TTS_MODEL`, `ASHA_NAME`, `ASHA_PHONE`, `SAKHI_DB`, `SAKHI_TODAY`, `DEMO_SEED`.

New:
| Variable | Meaning |
|---|---|
| `TWILIO_ACCOUNT_SID` | Twilio account |
| `TWILIO_AUTH_TOKEN` | Twilio secret |
| `TWILIO_FROM` | Our US caller number, `+1…` |
| `PUBLIC_URL` | Host Twilio can reach, without the scheme (the tunnel or the Render host) |
| `CALL_PIN` | Needed to start any call |
| `CALL_MAX_SECONDS` | Default 300; Twilio hangs up after this |
| `CALLS_PER_HOUR` | Default 20; caps spend |

## Dependencies
- Backend: add **`websockets`** to `requirements.txt` (uvicorn needs it to serve WebSockets). Nothing else.
- ASHA app: the Expo template plus the four libraries above.

## Constraints and rules
- Keys only in `.env`: never printed, logged or committed. Phone numbers are never logged in full.
- Quote the cost to Devansh before any run over ~20 paid calls (Groq, Cartesia, Twilio).
- Commit or push only when Devansh asks. No Co-Authored-By trailer.
- `python test_sakhi.py` stays network-free and must pass after every phase.
- Must work on a ₹1,000 keypad phone (the call) and a basic Android phone (the ASHA app).
