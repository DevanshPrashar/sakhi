"""Sakhi's conversation eval: conversation_eval.json through the real models, on a throwaway database, no voice.

python test_conversations.py            dry run: how many turns and roughly how many Groq calls
python test_conversations.py --go       run every case and script (paid: about 2-3 Groq calls a turn)
python test_conversations.py --go --only 6,11,C2    run some of them
Writes every answer and its checks to --out (default: conversation_report.json next to this file, not committed).
"""

import argparse
import json
import os
import re
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).parent
os.chdir(ROOT)
sys.path.insert(0, str(ROOT))
os.environ["CARTESIA_API_KEY"] = ""            # no voice: answers only, no Cartesia credits
os.environ["SAKHI_DB"] = os.path.join(tempfile.mkdtemp(), "eval.db")
os.environ["DEMO_SEED"] = "0"
DATA = json.loads((ROOT / "conversation_eval.json").read_text(encoding="utf-8"))


def profile_of(name):
    p = DATA["profiles"][name]
    if "base" in p:
        base = profile_of(p["base"])
        return {**base, "profile": {**base["profile"], **p["profile"]}}
    return p


def set_up(main, db, sid, name, setup):
    main.forget(sid)
    if name:
        p = profile_of(name)
        prof = json.loads(json.dumps(p["profile"]).replace('"TODAY"', f'"{db.today().isoformat()}"'))
        db.add_mother(sid, p["name"], p["day"])
        db.set_profile(sid, prof)
        b = p.get("baby")
        if b:
            db.set_baby(sid, b["name"], b["sex"], db.mother(sid)["delivered"], b.get("birth_kg"))
    s = main.session(sid)
    s["lang"] = "en"
    s.update(setup or {})
    if not name:
        main.opener(sid)   # a new mother: the app opens Talk first, and Sakhi asks who she is


def check(main, db, sid, r, e):
    """The failed checks of one reply, as plain words ([] = passed)."""
    bad, say = [], r.get("say") or ""
    if "kind" in e and r.get("kind") != e["kind"]:
        bad.append(f"kind {r.get('kind')}, wanted {e['kind']}")
    if r.get("kind") in e.get("not_kind", []):
        bad.append(f"kind {r.get('kind')} is not wanted")
    calls = [c[0] for c in r.get("call") or []]
    bad += [f"no {n} button" for n in e.get("calls", []) if n not in calls]
    if e.get("say_has") and not any(re.search(x, say, re.I) for x in e["say_has"]):
        bad.append(f"says none of {e['say_has']}")
    bad += [f"says /{x}/" for x in e.get("say_not", []) if re.search(x, say, re.I)]
    if e.get("tell") is False and r.get("tell"):
        bad.append("offers a message to her person")
    prefs = json.dumps((db.profile(sid) or {}).get("prefs") or {}).lower()
    bad += [f"memory lacks {w}" for w in e.get("memo", []) if w not in prefs]
    bad += [f"memory holds {w}" for w in e.get("memo_not", []) if w in prefs]
    if e.get("plan") and not r.get("plan"):
        bad.append("no food plan made")
    if e.get("forgotten") and db.mother(sid):
        bad.append("her data is still there")
    return bad


def main_():
    ap = argparse.ArgumentParser()
    ap.add_argument("--go", action="store_true")
    ap.add_argument("--only", default="")
    ap.add_argument("--out", default=str(ROOT / "conversation_report.json"))
    ap.add_argument("--pause", type=float, default=3.0, help="seconds between turns (Groq's per-minute limits)")
    a = ap.parse_args()
    only = {x.strip() for x in a.only.split(",") if x.strip()}
    runs = [(str(c["id"]), c.get("profile", "default"), c.get("setup"), [{"q": c["q"], "expect": c["expect"]}])
            for c in DATA["cases"]]
    runs += [(sc["id"], sc.get("profile"), sc.get("setup"), sc["turns"]) for sc in DATA["scripts"]]
    if only:
        runs = [r for r in runs if r[0] in only]
    turns = sum(len(t) for *_, t in runs)
    print(f"{len(runs)} conversations, {turns} turns: about {turns * 2}-{turns * 3} Groq calls.")
    if not a.go:
        print("Dry run. Add --go to run them (paid).")
        return
    from app import db, main
    out, failed = [], 0
    for rid, prof, setup, steps in runs:
        sid = f"eval-{rid}"
        set_up(main, db, sid, prof, setup)
        for i, t in enumerate(steps):
            t0 = time.time()
            try:
                r = main.say(text=t["q"], sid=sid, lang=t.get("lang", main.session(sid)["lang"]))
            except Exception as ex:   # a crash is a failed answer, and the run goes on
                r = {"kind": "crash", "say": f"{type(ex).__name__}: {ex}"}
            bad = check(main, db, sid, r, t.get("expect", {}))
            failed += bool(bad)
            row = {"id": rid, "turn": i + 1, "q": t["q"], "kind": r.get("kind"), "card": r.get("card"),
                   "say": r.get("say"), "calls": [c[0] for c in r.get("call") or []], "tell": bool(r.get("tell")),
                   "bad": bad, "secs": round(time.time() - t0, 1)}
            out.append(row)
            print(f"{'FAIL' if bad else 'ok  '} {rid}.{i + 1} [{row['kind']}] {t['q'][:60]}\n     -> {row['say']}"
                  + (f"\n     !! {'; '.join(bad)}" if bad else ""), flush=True)
            Path(a.out).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
            time.sleep(a.pause)
        main.forget(sid)
    print(f"\n{len(out) - failed} of {len(out)} turns passed their checks. Report: {a.out}")


if __name__ == "__main__":
    main_()
