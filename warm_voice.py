"""Say every fixed line once, so Sakhi's voice for them comes from disk for every mother: free and instant.

    python warm_voice.py        dry run: how many lines are missing, and how many characters (Cartesia bills per character)
    python warm_voice.py --go   make the missing lines with Cartesia and save them in data/tts/

The lines are built with the server's own code (main.py, mood.py, safety.py, cards.json), so each one is word for word
what Sakhi says, and lands on the same cache file. Lines with her name or day, and the model's general answers, are
new for each mother and are made when they are first said.
"""

import sys

from dotenv import load_dotenv

load_dotenv()

from app import main, mood, safety, voice  # noqa: E402


def fixed_lines():
    out = []
    for lang in ("hinglish", "hi"):
        s = {"lang": lang, "mood": None, "scores": [], "offer": None}
        hi = lang == "hi"
        ask_again = main.L(s, main.ASK_AGAIN, main.ASK_AGAIN_HI)
        cards = [main.card_reply(s, card)["say"] for card in main.CARDS]
        out += cards
        out += [f"{c} {ask_again}" for c in cards]                    # a card asked before she has said her name
        out += [main.L(s, h["say"], h["say_hi"]) for h in safety.HELP.values()]
        out.append(main.start_mood(dict(s))["say"])
        out += [f"{main.L(s, main.THANKS, main.THANKS_HI)[i % len(main.THANKS)]} {main.question(s, i + 1)}"
                for i in range(len(mood.QUESTIONS) - 1)]
        out += [mood.result(total, hi)[0] for total in (0, mood.POSSIBLE, mood.LIKELY)]
        about = main.about(s)["say"]
        out += [about, f"{about} {ask_again}", main.off_topic(s)["say"], f"{main.off_topic(s)['say']} {ask_again}",
                main.L(s, main.ASK_ABOUT_HER, main.ASK_ABOUT_HER_HI)]
    return list(dict.fromkeys(out))   # unique, in order


def main_():
    if not voice.ready():
        sys.exit("CARTESIA_API_KEY or TTS_VOICE is not set in .env")
    lines = fixed_lines()
    missing = [(voice.prepare(t), t) for t in lines if not voice.cached(voice.prepare(t))]
    chars = sum(len(t) for _, t in missing)
    print(f"{len(lines)} fixed lines, {len(lines) - len(missing)} already saved, "
          f"{len(missing)} to make ({chars} characters).")
    if "--go" not in sys.argv:
        print("Dry run. Add --go to make them.")
        return
    for i, (h, text) in enumerate(missing, 1):
        size = sum(len(chunk) for chunk in voice.stream(h))
        print(f"{i}/{len(missing)} {'ok' if voice.cached(h) else 'FAILED'} {size} bytes  {text[:60]}")


if __name__ == "__main__":
    main_()
