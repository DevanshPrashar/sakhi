"""What Sakhi remembers about each mother, in SQLite (stdlib).
# ponytail: one connection behind a lock; fine for one process. Postgres when
# several servers share mothers.
"""

import datetime as dt
import json
import os
import sqlite3
import threading

PATH = os.getenv("SAKHI_DB", os.path.join(os.path.dirname(__file__), "..", "data", "sakhi.db"))
os.makedirs(os.path.dirname(os.path.abspath(PATH)), exist_ok=True)
_conn = sqlite3.connect(PATH, check_same_thread=False)
_conn.row_factory = sqlite3.Row
_lock = threading.Lock()
_conn.executescript("""
CREATE TABLE IF NOT EXISTS mothers (sid TEXT PRIMARY KEY, name TEXT, delivered TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS turns (id INTEGER PRIMARY KEY, sid TEXT, at TEXT, said TEXT, kind TEXT, card TEXT, reply TEXT);
CREATE TABLE IF NOT EXISTS moods (id INTEGER PRIMARY KEY, sid TEXT, at TEXT, score INTEGER);
CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY, sid TEXT, at TEXT, kind TEXT, said TEXT, reason TEXT, by TEXT);
CREATE TABLE IF NOT EXISTS vaccines (sid TEXT, stop INTEGER, status TEXT, at TEXT, PRIMARY KEY (sid, stop));
CREATE TABLE IF NOT EXISTS babies (sid TEXT PRIMARY KEY, name TEXT, sex TEXT, born TEXT, birth_kg REAL);
CREATE TABLE IF NOT EXISTS feelings (sid TEXT, day TEXT, face INTEGER, PRIMARY KEY (sid, day));
CREATE TABLE IF NOT EXISTS food_log (id INTEGER PRIMARY KEY, sid TEXT, day TEXT, food TEXT, qty REAL, measure TEXT,
                                     g REAL, kcal REAL, at TEXT);
""")
for column in ("alerts ADD COLUMN done TEXT",       # when the ASHA marked it visited
               "mothers ADD COLUMN profile TEXT",   # her first-run answers and consent, JSON (plan/05)
               "vaccines ADD COLUMN missed TEXT",   # the vaccines of a visit she says were missed, JSON list
               "food_log ADD COLUMN meal TEXT"):    # "slot:meal" when it came from ticking a plan meal  # the vaccines of a visit she says were missed, JSON list
    try:
        _conn.execute(f"ALTER TABLE {column}")
    except sqlite3.OperationalError:
        pass


def today():
    # Overridable so the demo can show "day 12" without waiting twelve days.
    return dt.date.fromisoformat(os.getenv("SAKHI_TODAY")) if os.getenv("SAKHI_TODAY") else dt.date.today()


def now():
    return dt.datetime.now().isoformat(timespec="seconds")


def q(sql, args=()):
    with _lock:
        rows = _conn.execute(sql, args).fetchall()
        _conn.commit()
    return [dict(r) for r in rows]


def mother(sid):
    rows = q("SELECT * FROM mothers WHERE sid=?", (sid,))
    if not rows:
        return None
    m = rows[0]
    m["day"] = (today() - dt.date.fromisoformat(m["delivered"])).days
    return m


def add_mother(sid, name, days_ago):
    """Her name and delivery date. Keeps her profile: a phone call that asks her days again doesn't wipe it."""
    delivered = (today() - dt.timedelta(days=int(days_ago))).isoformat()
    q("INSERT INTO mothers (sid, name, delivered, created) VALUES (?,?,?,?) "
      "ON CONFLICT(sid) DO UPDATE SET name=excluded.name, delivered=excluded.delivered", (sid, name, delivered, now()))


def set_profile(sid, profile):
    q("UPDATE mothers SET profile=? WHERE sid=?", (json.dumps(profile, ensure_ascii=False), sid))


def profile(sid):
    rows = q("SELECT profile FROM mothers WHERE sid=?", (sid,))
    return json.loads(rows[0]["profile"]) if rows and rows[0]["profile"] else None


def set_baby(sid, name, sex, born, birth_kg):
    q("INSERT OR REPLACE INTO babies VALUES (?,?,?,?,?)", (sid, name, sex, born, birth_kg))


def baby(sid):
    rows = q("SELECT name, sex, born, birth_kg FROM babies WHERE sid=?", (sid,))
    return rows[0] if rows else None


def add_turn(sid, said, kind, card, reply):
    q("INSERT INTO turns (sid, at, said, kind, card, reply) VALUES (?,?,?,?,?,?)", (sid, now(), said, kind, card, reply))


def last_card_turn(sid):
    rows = q("SELECT * FROM turns WHERE sid=? AND card IS NOT NULL ORDER BY id DESC LIMIT 1", (sid,))
    return rows[0] if rows else None


def recent_turns(sid, minutes=30, n=3):
    """The last few exchanges of the conversation going on now, oldest first (for follow-ups like "aur kitna?")."""
    since = (dt.datetime.now() - dt.timedelta(minutes=minutes)).isoformat(timespec="seconds")
    rows = q("SELECT said, reply FROM turns WHERE sid=? AND at>=? AND reply != '' ORDER BY id DESC LIMIT ?",
             (sid, since, n))
    return rows[::-1]


def answers(sid, limit=100):
    """Her questions that got an answer (a card or two general sentences), newest first."""
    return q("SELECT * FROM turns WHERE sid=? AND kind IN ('card', 'general') AND reply != '' "
             "ORDER BY id DESC LIMIT ?", (sid, limit))


def conversation(sid, limit=40):
    """Her last turns for Talk's conversation view, oldest first. Never a danger or mood-check turn: her phone is often
    the family's phone, and what she said about hurting herself or being hurt is never shown again."""
    rows = q("SELECT * FROM turns WHERE sid=? AND kind IN ('card', 'general', 'log', 'about', 'off_topic') AND said != '' "
             "AND reply != '' ORDER BY id DESC LIMIT ?", (sid, limit))
    return rows[::-1]


def add_mood(sid, score):
    q("INSERT INTO moods (sid, at, score) VALUES (?,?,?)", (sid, now(), score))


def moods(sid):
    return q("SELECT at, score FROM moods WHERE sid=? ORDER BY id", (sid,))


def set_feeling(sid, face):
    """Her one tap a day on Ghar (1 = very low ... 5 = very good). A second tap the same day replaces the first."""
    q("INSERT OR REPLACE INTO feelings (sid, day, face) VALUES (?,?,?)", (sid, today().isoformat(), face))


def feelings(sid, days=14):
    """Her faces for the last `days` days, oldest first: [{day: 'YYYY-MM-DD', face}]."""
    since = (today() - dt.timedelta(days=days - 1)).isoformat()
    return q("SELECT day, face FROM feelings WHERE sid=? AND day>=? ORDER BY day", (sid, since))


def add_alert(sid, kind, said, reason, by):
    q("INSERT INTO alerts (sid, at, kind, said, reason, by) VALUES (?,?,?,?,?,?)", (sid, now(), kind, said, reason, by))


def recent_alert(sid, hours=48):
    since = (dt.datetime.now() - dt.timedelta(hours=hours)).isoformat(timespec="seconds")
    rows = q("SELECT * FROM alerts WHERE sid=? AND at>=? ORDER BY id DESC LIMIT 1", (sid, since))
    return rows[0] if rows else None


def followed_up(sid, at):
    """Sakhi has already asked how she is after the alert raised at `at`."""
    return bool(q("SELECT 1 FROM turns WHERE sid=? AND kind='followup' AND at>=? LIMIT 1", (sid, at)))


def all_alerts():
    return q("""SELECT a.*, m.name, m.delivered FROM alerts a LEFT JOIN mothers m ON m.sid=a.sid
                ORDER BY a.id DESC LIMIT 100""")


def alert_done(alert_id):
    q("UPDATE alerts SET done=? WHERE id=?", (now(), alert_id))


def vaccines(sid):
    """{visit day: 'given' | 'check' | 'missed'} for one baby. 'check' = she is not sure: the card is read at the next
    visit. 'missed' = she named the vaccines of that visit that were not given (vaccine_missed)."""
    return {r["stop"]: r["status"] for r in vaccine_marks(sid)}


def vaccine_missed(sid):
    """{visit day: [vaccine names she says were missed]}, for the visits marked 'missed'."""
    return {r["stop"]: json.loads(r["missed"] or "[]") for r in vaccine_marks(sid) if r["status"] == "missed"}


def vaccine_marks(sid):
    """The same marks with when she made them, for her timeline."""
    return q("SELECT stop, status, at, missed FROM vaccines WHERE sid=? ORDER BY at", (sid,))


def alerts_for(sid):
    return q("SELECT * FROM alerts WHERE sid=? ORDER BY id", (sid,))


def set_vaccine(sid, stop, status, missed=None):
    """Mark one vaccine visit; no status takes the mark away (she tapped by mistake). missed: the names, for 'missed'."""
    if status:
        q("INSERT OR REPLACE INTO vaccines (sid, stop, status, at, missed) VALUES (?,?,?,?,?)",
          (sid, int(stop), status, now(), json.dumps(missed, ensure_ascii=False) if missed else None))
    else:
        q("DELETE FROM vaccines WHERE sid=? AND stop=?", (sid, int(stop)))


def overview():
    """The ASHA's dashboard: every mother with her day, mood scores and open alerts, and the village's topics."""
    mothers = q("SELECT * FROM mothers ORDER BY delivered DESC")
    for m in mothers:
        m["day"] = (today() - dt.date.fromisoformat(m["delivered"])).days
        m["moods"] = [r["score"] for r in moods(m["sid"])]
        m["open"] = q("SELECT COUNT(*) n FROM alerts WHERE sid=? AND done IS NULL", (m["sid"],))[0]["n"]
        m["asked"] = q("SELECT COUNT(*) n FROM turns WHERE sid=?", (m["sid"],))[0]["n"]
        m["teeka_check"] = sorted(d for d, st in vaccines(m["sid"]).items() if st in ("check", "missed"))
    topics = q("SELECT card, COUNT(*) n FROM turns WHERE card IS NOT NULL GROUP BY card ORDER BY n DESC LIMIT 6")
    return mothers, topics


DEMO = [  # (sid, name, days since delivery, mood scores, questions by card, alert)
    ("demo-rekha", "Rekha (demo)", 21, [8, 11, 14], ["colostrum", "crying_nazar", "food", "less_milk"],
     ("mood", "haan, roz rona aata hai", "Mood check score 14 of 30 (13 or more: likely postpartum depression). "
      "Please visit.", "mood check")),
    ("demo-anjali", "Anjali (demo)", 5, [], ["ghutti", "papaya", "colostrum", "bath"],
     ("mother", "kal raat se bukhaar hai aur kaanp rahi hoon", "Danger sign (mother)", "code")),
    ("demo-farzana", "Farzana (demo)", 33, [6, 5, 4], ["food", "iron_tablet", "papaya", "greens_gas", "food"], None),
    # Well through her 40 days, then low at month 3: why the checks go on after the confinement ends.
    ("demo-meena", "Meena (demo)", 96, [5, 4, 9, 15], ["bed_rest", "food", "less_milk"],
     ("mood", "kisi cheez mein mann nahi lagta, raat ko neend nahi aati", "Mood check score 15 of 30 (13 or more: "
      "likely postpartum depression). Please visit.", "mood check")),
]


def seed_demo():
    """Sample mothers so the ASHA view is not empty in a demo. Names say (demo). DEMO_SEED=0 turns it off."""
    if os.getenv("DEMO_SEED", "1") == "0":
        return
    for sid, name, days, scores, cards, alert in DEMO:
        if mother(sid):
            continue
        add_mother(sid, name, days)
        for card in cards:
            add_turn(sid, "(demo)", "card", card, "")
        for s in scores:
            add_mood(sid, s)
        if alert:
            add_alert(sid, *alert)


def forget(sid):
    for table in ("mothers", "turns", "moods", "alerts", "vaccines", "babies", "feelings", "food_log"):
        q(f"DELETE FROM {table} WHERE sid=?", (sid,))


# What she ate and drank, by voice (foods.py): one row a dish; water is food "water", qty in glasses, no kcal.
def add_food(sid, items, meal=None):
    for it in items:
        q("INSERT INTO food_log (sid, day, food, qty, measure, g, kcal, at, meal) VALUES (?,?,?,?,?,?,?,?,?)",
          (sid, today().isoformat(), it["id"], it["qty"], it["measure"], it.get("g"), it.get("kcal"), now(), meal))


def update_food(sid, food_id, it):
    """She corrects the amount of what she just logged ("around 50 grams")."""
    q("UPDATE food_log SET qty=?, measure=?, g=?, kcal=? WHERE sid=? AND id=?",
      (it["qty"], it["measure"], it.get("g"), it.get("kcal"), sid, food_id))


def forget_meal(sid, slot):
    """Untick a plan meal time: what it logged today goes."""
    q("DELETE FROM food_log WHERE sid=? AND day=? AND meal LIKE ?", (sid, today().isoformat(), f"{slot}:%"))


def food_day(sid, day=None):
    return q("SELECT id, food, qty, measure, g, kcal, at, meal FROM food_log WHERE sid=? AND day=? ORDER BY id",
             (sid, (day or today()).isoformat()))


def forget_food(sid, food_id):
    q("DELETE FROM food_log WHERE sid=? AND id=?", (sid, food_id))
