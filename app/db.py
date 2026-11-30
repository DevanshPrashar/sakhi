"""What Sakhi remembers about each mother, in SQLite (stdlib).
# ponytail: one connection behind a lock; fine for one process. Postgres when
# several servers share mothers.
"""

import datetime as dt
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
""")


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
    delivered = (today() - dt.timedelta(days=int(days_ago))).isoformat()
    q("INSERT OR REPLACE INTO mothers VALUES (?,?,?,?)", (sid, name, delivered, now()))


def add_turn(sid, said, kind, card, reply):
    q("INSERT INTO turns (sid, at, said, kind, card, reply) VALUES (?,?,?,?,?,?)", (sid, now(), said, kind, card, reply))


def last_card_turn(sid):
    rows = q("SELECT * FROM turns WHERE sid=? AND card IS NOT NULL ORDER BY id DESC LIMIT 1", (sid,))
    return rows[0] if rows else None


def add_mood(sid, score):
    q("INSERT INTO moods (sid, at, score) VALUES (?,?,?)", (sid, now(), score))


def moods(sid):
    return q("SELECT at, score FROM moods WHERE sid=? ORDER BY id", (sid,))


def add_alert(sid, kind, said, reason, by):
    q("INSERT INTO alerts (sid, at, kind, said, reason, by) VALUES (?,?,?,?,?,?)", (sid, now(), kind, said, reason, by))


def recent_alert(sid, hours=48):
    since = (dt.datetime.now() - dt.timedelta(hours=hours)).isoformat(timespec="seconds")
    rows = q("SELECT * FROM alerts WHERE sid=? AND at>=? ORDER BY id DESC LIMIT 1", (sid, since))
    return rows[0] if rows else None


def all_alerts():
    return q("""SELECT a.*, m.name, m.delivered FROM alerts a LEFT JOIN mothers m ON m.sid=a.sid
                ORDER BY a.id DESC LIMIT 100""")


def forget(sid):
    for table in ("mothers", "turns", "moods", "alerts"):
        q(f"DELETE FROM {table} WHERE sid=?", (sid,))
