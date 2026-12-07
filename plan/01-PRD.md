# 01 · PRD: Product Requirements Document
Sakhi, finale build. Written 5 Dec 2026. **Local only: never commit** (`plan/` is in `.git/info/exclude`).

> **7 Dec 2026 change (Devansh). This supersedes everything below that says otherwise.**
> - **For every mother in India**, urban and rural, not one state. Urban mothers: health-conscious, worried about their baby, and at risk of postpartum depression. Rural mothers: myths and danger signs, as before.
> - **No Twilio phone call.** Asked about mothers without a smartphone: a **missed-call feature, added later**.
> - **No ASHA dependency.** There is no ASHA or centre number per locality for India. In its place:
>   - her **trusted person**, chosen in the first run (husband, mother, mother-in-law, sister, friend, doctor, or an ASHA if one visits). A danger sign, a high mood score or SOS gets a message ready for them, which she sends herself on WhatsApp or SMS.
>   - **national helplines:** 108, 102, 112, Tele-MANAS 14416, women's helpline 181;
>   - **the nearest government hospital** through a Maps search, which works anywhere.
>   The ASHA dashboard and ASHA app leave the pitch.
> - **What makes Sakhi different:** voice-first in Hindi or English; danger signs caught in code; postpartum depression handled with the mood check, Tele-MANAS and her person; sourced answers instead of myths and Google worry.
> - **8 Dec checkpoint, new bars.**
>   - **A:** voice works end to end on a real phone (Expo Go).
>   - **B:** a danger sign, a high mood score or SOS opens a ready message to her person, plus the right helpline and the hospital link.

| Field | |
|---|---|
| **App name** | Sakhi |
| **Tagline** | Har nayi maa ki saheli. (Was "bas ek phone call door": no call since 7 Dec.) |
| **Scope until 8 Dec** | After the birth only (the mother and her baby). Pregnancy content and menopause are out until the 8 Dec checkpoint. |
| **Design** | v2 screens (5 Dec) on the canvas "Sakhi app design directions", page **v2 · Full**: https://claude.ai/artifact/E4AcLk5Ug8mcEEEao2cxgH. The canvas sets the **look**. How each screen behaves **may change later**; this PRD sets the **scope**. |
| **Mother app** | Rebuilt from scratch to the v2 design, in **Expo** (decided 5 Dec): an Android APK, plus the same app exported to the web so judges can still scan a QR. |
| **Login** | Phone number + name, **no OTP** (decided 5 Dec: SMS to Indian numbers needs DLT registration). Her number is her id, so the app and the phone call share one memory. *Ceiling:* anyone who types her number sees her history. Real launch: OTP or a missed-call check once there is an Indian number. |

## Problem
In the weeks after birth, a rural mother is surrounded by family advice: throw away the first yellow milk, give ghutti, drink less water. She misses danger signs (bleeding, fever, a baby who won't feed), and her low mood goes unnoticed. Her ASHA worker covers around 150 households and often finds out too late.

The existing services (Kilkari, ARMMAN mMitra) are **one-way recorded messages**. They talk *at* her and can't hear her.

## Target users
- **Priya, 22, Sitapur, 10 days after delivery.** A keypad phone shared with her husband. Speaks Hinglish or Hindi and reads little. She trusts her saas more than a leaflet, and would talk to a friendly voice.
- **Sunita didi, ASHA worker.** Has a government-issued Android phone and many households. She needs to know *who needs a visit today*, not read reports. *(Assumption: to check with a real ASHA.)*

## Core value: why us
1. **Two-way voice on any phone.** Sakhi calls her, listens and answers. No smartphone, no app, no reading.
2. **Safety in code, not in the model.** Danger signs and the mood score are fixed rules. The model only routes.
3. **It remembers her:** her name, her day since delivery, what she asked last time.
4. **It closes the loop:** a danger sign reaches the ASHA's phone in seconds, and the ASHA can make Sakhi call back.

Story line: **"The mother needs no app. The ASHA has one."**

## Features
### Must have, by 8 Dec
| # | Feature |
|---|---|
| M1 | **Sakhi calls you:** an outbound phone call to any Indian mobile (Twilio). |
| M2 | **Same brain on the call:** danger rules, myth cards, mood check (EPDS), memory, Hindi and English (her spoken language, detected). |
| M3 | **ASHA app (Android, Expo):** a danger or mood alert makes the phone ring and vibrate within 10 s while the app is open. |
| M4 | **"Call karo":** from the ASHA app or the web ASHA tab, Sakhi calls that mother back. |
| M5 | **"📞 Mujhe call karo"** on the web Maa screen (for judges and smartphone users). |
| M6 | **Spend guards:** a PIN, a maximum call length, a calls-per-hour cap, one live call per number. |

### The v2 product, by tier (after the 8 Dec bar)
The v2 design shows the whole product. **Build it in this order, and only after bars A and B pass.** Anything not built still goes in the deck and video as "the product".

**Tier 1: cheap.** The data already exists; it's mostly screen work.
| Screen | Feature |
|---|---|
| Login + first run | Name, number, language → **7 questions**, one per screen, tap or speak (* = can skip): delivery date; normal or operation; first baby; any delivery problem (BP, low blood, sugar)*; baby boy/girl + name*; birth weight*; feeding (only mother's milk / formula too) → **consent** → "Sab taiyaar" summary with edit. A returning number skips straight to Ghar. |
| Ghar | Day ring (day X of 42), next ASHA visit, "haal-check due", SOS button, tip of the day (from a card) |
| Safar | 42-day calendar with ASHA visit days (3, 7, 14, 21, 28, 42), worked out from the delivery date; "Ab tak" timeline |
| Mere sawaal | Every answer she got, with its source; replay; filter by topic; "Maaji ko" |
| Madad | Helplines: 108, ASHA, Tele-MANAS 14416, 112 |
| ASHA · Aaj | Alerts on top, today's visits (worked out from each mother's day), counts for the week |
| ASHA · Maa ki kahani | One timeline of her calls, mood checks, alerts and questions |
| ASHA · Gaon | The village's most-asked myths |

**Tier 2: medium.** New tables and forms.
| Screen | Feature |
|---|---|
| Baby | Baby profile, vaccine timeline (national schedule, worked out from birth date), feed and wet-nappy counters, one-tap baby danger signs |
| Ghar | "Aaj ke kaam" checklist (iron tablet, feeds, mood check) |
| Sakhi se baat | Live captions, "galat suna? Theek karo", save the answer, suggested next questions, "Rok kar bolo" (barge-in), large text |
| Madad | Family contacts (husband, saas) |
| ASHA · Visit | Home-visit checklist (mother + baby), baby's weight, spoken note that Sakhi remembers |

**Tier 3: expensive or risky.** A slide unless there's spare time.
| Feature | Why it's expensive |
|---|---|
| "Sabko sandesh": Sakhi phones every mother with the ASHA's message | Twilio cost × every mother; needs consent |
| Sakhi calls the saas / tells the husband on danger | Consent; a new call flow |
| Scheduled calls (day 3/7/14/30, "Har 3 din", the day before a vaccine) | Needs a scheduler |
| Push notifications when the ASHA app is closed | APK + FCM setup |

**Also later:** pregnancy cards and danger signs; menopause (8 Dec decision).

### Out of scope for this version
- Menopause (decided on 8 Dec; see the checkpoint below).
- Pregnancy content.
- Inbound dialling, missed-call callback, an Indian caller number (no GST, COI or Udyam yet).
- SMS and WhatsApp.
- An iOS app.
- Logins, several ASHAs, per-ASHA data.
- Payments.

## How the first-run answers give the AI context
- They are saved as her **profile** (doc 05) and added, as a few short lines, to the prompts that **write words**: the general answer, the elder note and the opener. Examples:
  - operation → stitches and rest come up first;
  - first baby → more basic feeding help;
  - low blood → the iron card is offered.
- They **never** touch safety: the danger rules and the mood score stay in code, and a profile can't switch an alert off.
- The router (which card to show) doesn't need them.
- On a **phone call** Sakhi still asks only name and days; later calls fill in one missing question each (T2).
- **Consent** (shown before "Sab taiyaar"):
  - Required: Sakhi remembers her, and tells the ASHA about **danger signs**. Self-harm always counts as danger.
  - Her choice: share her **mood-check result** with the ASHA (a score ≥ 13 alerts the ASHA only if this is on).
  - Promises: her number isn't shared; Sakhi isn't a doctor and won't name medicines or doses; "Sab mita do" deletes everything (the existing `/api/forget`).

## User stories
- As **Priya**, I answer a few questions once, by tapping or speaking, so Sakhi's advice fits *my* delivery and *my* baby.
- As **Priya**, I want Sakhi to call my keypad phone so I can ask about my saas's advice without a smartphone.
- As **Priya**, if I say I'm bleeding heavily, I want to be told to call 108 right away, and my ASHA to know.
- As **Priya**, when Sakhi calls again I want her to remember me and ask how I am since last time.
- As **Sunita didi**, I want my phone to ring the moment a mother in my area shows a danger sign, so I visit today, not next week.
- As **Sunita didi**, I want one button that makes Sakhi call a mother back to check on her.
- As **a judge**, I want to say my number and have my phone ring, so I believe it really works.

## Success metrics (finale)
| Metric | Target |
|---|---|
| Danger test phrases caught on phone-quality audio | **all** (same as the web) |
| Filler starts after she stops talking | < 0.3 s |
| Real answer starts | < 2.5 s (median, logged every turn) |
| ASHA alarm after a danger phrase | < 10 s |
| Networks with a working real call | Jio, Airtel, Vi |
| Rehearsals in a row with no failed call | 5 |
| Real-world evidence | ≥ 1 clip of a real mother or ASHA |

## Known weaknesses and our answers
| A judge may say | Our answer |
|---|---|
| "Village mothers don't own smartphones" | M1: Sakhi calls any phone. |
| "Another health bot" | Two-way voice (Kilkari/mMitra are one-way) plus the ASHA loop. |
| "No real users" | Field clips: 5–10 mothers and 1–2 ASHAs, even 20 s each. |
| "Live demos break" | Backups: laptop + tunnel + hotspot, then a recorded video (doc 06). |
| "Who pays?" | Cost per mother: ~₹5/min call + Groq + Cartesia. Buyer: NHM or an NGO. |
| "The call shows a +1 number" | Fine on stage. Next step: Udyam (free) → a Plivo Indian number → inbound and missed-call callback. |

## 8 Dec checkpoint: the menopause decision
| Bar | Pass when |
|---|---|
| **A** | A real call to Devansh's phone runs greeting → myth answer → danger phrase → an alert row saved. |
| **B** | The ASHA app in Expo Go rings and vibrates on that alert. |

- **A and B pass** → 9–11 Dec go to **one** of these, not both:
  - **v2 Tier 1** (my recommendation: it deepens the core story the judges see), or
  - **the menopause pilot**: life stage becomes a setting, with ~5 cards and 3 danger signs.
- **Otherwise** → menopause is a vision slide ("Sakhi for every stage of a woman's life"), v2 is shown as designs, and 9–12 Dec go to polish and backups.
- Devansh has the final say.
