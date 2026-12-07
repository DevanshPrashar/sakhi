# 04 · UI/UX Design Brief
Sakhi, finale build. Local only, never commit.

> **7 Dec 2026 change:**
> - No ASHA screens.
> - The "Tell <name>" buttons (WhatsApp, SMS) and the hospital link use teal, like other calls (`src/Help.tsx`).
> - Fonts are now Roboto + Noto Sans Devanagari (CLAUDE.md).

**Source of truth for the look:** the v2 design (5 Dec), canvas "Sakhi app design directions", page **v2 · Full**: https://claude.ai/artifact/E4AcLk5Ug8mcEEEao2cxgH. Page **v1 · Simple** keeps the earlier minimal directions and the four "moment" screens (Call me, Answer, Danger, Mood check), which still apply.
How each screen behaves may change later; the visual language below should not change without a new canvas version.

## Look and feel
| Field | Choice |
|---|---|
| **Aesthetic** | **Light pink and white.** Soft, warm, a saheli, not a hospital. White cards on a blush background, rounded everything, one strong rose accent. No gradients, no emoji, no left-border cards. |
| **Mode** | Light only (used outdoors in sunlight). |
| **Frame** | Phone first, 390 × 844 design size. |
| **Both apps** | The mother app and the ASHA app share this palette. The ASHA app uses **teal** for its main actions (call, visit done). |

## Colours (tokens)
| Role | Token | Hex |
|---|---|---|
| Background | `bg` | `#FFF7F9` |
| Surface / cards | `card` | `#FFFFFF` |
| Primary (rose) | `rose` | `#B3245F` (white text on it: 6.3 : 1) |
| Primary dark (text on blush) | `rose-d` | `#8A1846` |
| Blush (soft fills, chips, rings) | `blush` | `#FCE4EC` |
| Pink 200 (progress, past days) | `pink-2` | `#F8D0DE` |
| Pink 300 (secondary bars) | `pink-3` | `#E58AAE` |
| Border | `border` | `#F3D3DF` |
| Divider | `line` | `#F3DDE5` |
| Text | `ink` | `#2A1A20` |
| Secondary text | `muted` | `#6B5560` |
| Danger | `red` / `red-l` / `red-ink` | `#C62828` / `#FDE4E2` / `#8E1B1B` |
| Mood alert | `amber` / `amber-l` / `amber-ink` | `#D98A00` / `#FFF1D6` / `#7A4A00` |
| Action / done / source | `teal` / `teal-l` / `teal-ink` | `#1F7A6D` / `#E3F2EF` / `#155A50` |

Rules:
- Red **only** for danger.
- Amber **only** for mood alerts.
- Teal for calls, "done" and sources.
- Rose for everything else.

## Type
- **Roboto** for English and **Noto Sans Devanagari** for Hindi (400 / 500 / 600 / 700), drawn to match. (Mukta and Yatra One are dropped.)
- **Mother app:** body 16–18 px; card answers 18 px / 1.45; headings 22–30 px bold.
- **ASHA app:** body ≥ 16 px; tile numbers 24–28 px bold; names 17–19 px bold.

## Shapes and spacing
- **Radii:** cards 18–24 px; buttons 16–22 px; chips and pills 999 px; small tiles 16 px.
- **Shadow:** only on key cards, `0 10px 28px rgba(179,36,95,.10)`; the main button `0 12px 26px rgba(179,36,95,.28)`.
- **Spacing:** screen padding 18 px; gap 12–14 px between blocks.
- **Touch targets:** ≥ 44 px (main actions 56–64 px).

## Components (reuse across screens)
| Component | Spec |
|---|---|
| **Main talk button** | Rose pill, 62–64 px tall, mic icon + "Sakhi se baat karo" |
| **Orb** (talk screen) | Rose circle, 6 px blush ring; waveform bars rose → pink while speaking |
| **Bottom bar** | White, top divider; 4 tabs (mother) / 3 tabs (ASHA); active tab rose + bold |
| **Answer card** | White card: topic chip (blush), answer text, divider, teal shield + source link, play / save |
| **Chip** | Pill: blush fill + `rose-d` text (selected = rose fill + white), or white + border |
| **Checklist row** | 28 px circle (empty: pink-3 ring; done: teal fill + white tick); done text struck through |
| **Day ring** | 92 px SVG ring, blush track, rose progress, "10 / 42 din" in the middle |
| **Calendar cell** | 30 px; past = pink-2, today = rose, future = bg; ASHA visit day = 2 px teal ring |
| **Alert row (ASHA)** | White card; tag chip "Khatra" (red fill, white) or "Mann" (amber-l, amber-ink); name bold; reason + time muted; teal call button |
| **Alarm overlay** | Full-screen `#C62828`, white text, name at ~52 px, one huge white "Dekh liya" button + outlined "Sakhi se call karwao" |
| **Switch** | 52 × 30 px; on = rose, off = `#E8D3DB`; real `role="switch"` |
| **Yes/No pair** | Two 56 × 36 px buttons; chosen = teal (or red for a danger answer) |
| **SOS** | 44 px red circle, "SOS", top right of Ghar |
| **Step progress** (first run) | N equal 8 px segments; done = rose, current = pink-3, rest = pink-2; "3 / 7" beside |
| **Option card** (first run) | ≥ 76 px; title 20 px bold + one muted line; selected = 2 px rose border on blush + rose tick circle |
| **Consent row** | Title bold + muted reason; right side a teal "Zaroori" chip (required) or a switch (her choice); "Bolkar suno" reads the screen aloud |
| **Text field** | 1.5 px border, radius 16, 19 px bold value; `+91` prefix block on bg; mic button inside the name field |

## Icons
- Inline stroke SVG, 24 px grid, 2 px stroke, round caps (Lucide style). **No emoji in the build.**
- Set: mic, phone, keyboard, play, pause, check, alert triangle, shield, bookmark, speaker, home, baby face, calendar, chat, users, village, settings, chevron.

## Voice: the call's "UI"
- The same Cartesia voice everywhere.
- Two short sentences per turn.
- The filler ("Hmm, achha…") starts at once.
- End turns with an invitation ("Aur kuch poochhna hai?").
- The goodbye names the ASHA: "…koi bhi pareshani ho toh Sunita didi ya 108 ko bulana. Apna khayal rakhna."
- Never more than ~8 s of Sakhi talking without a pause.

## Copy
- Hindi (Devanagari, the default) or English, never Hinglish: every mother-side string exists in both. The screens follow her switch; Sakhi's voice follows the language she speaks.
- Short, warm, "aap". Labels are verbs: "Call karo", "Suno", "Maaji ko sunao", "Visit kar liya", "Dekh liya".
- Health text comes **only** from `cards.json`, `safety.HELP` and `mood.py`. Screens never invent health advice.

## Accessibility
- The call needs no reading.
- Real `<button>`, `<a>`, `<input>` + `<label>`; `aria-label` on icon-only buttons.
- Text contrast ≥ 4.5 : 1 (all tokens above pass on their intended backgrounds).
- Colour is never the only signal: danger rows also say "Khatra", charts carry numbers.
- Large-text toggle on the talk screen (T2). The typed box is the fallback when there's no mic.
