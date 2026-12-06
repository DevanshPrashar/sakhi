"""Her nearest government health centres, from her pincode. Uttar Pradesh only for now (the demo state).

The list (facilities_up.json, built by scripts/build_facilities.py) is OpenStreetMap's import of India's open
government health facility directories: sub-centres, PHCs, CHCs and government hospitals, with coordinates.
A pincode is placed at the middle of the facilities filed under it; a pincode with none is placed at the middle of
its postal district (its first three digits) and marked approximate. Distances are straight lines, so "lagbhag".
Data (c) OpenStreetMap contributors, ODbL: any screen that shows these names shows that credit.
# ponytail: a 2017 snapshot, one state. All India = the same build over every state, ~10x the file.
"""

import json
import math
import re
from pathlib import Path

DATA = json.loads((Path(__file__).parent / "facilities_up.json").read_text(encoding="utf-8"))
GENERIC = re.compile(r"^(n?phc|chc|sub\s*cent(re|er)|subcentre|(district|government|govt\.?)?\s*hospital)$", re.I)


def _named(f):
    """A bare "CHC" or "Government hospital" means nothing to her: add the district, or leave it out."""
    if not GENERIC.match(re.sub(r"[^\w\s.]", "", f["name"]).strip()):
        return f
    return {**f, "name": f'{f["name"]}, {f["district"]}'} if f["district"] else None


FACILITIES = [f for f in (_named(dict(zip(DATA["fields"], row))) for row in DATA["facilities"]) if f]
PINCODES = {p: tuple(ll) for p, ll in DATA["pincodes"].items()}
CREDIT = "© OpenStreetMap contributors"
PIN = re.compile(r"^[1-9]\d{5}$")

# What each kind is for her, so the app can say it plainly. Hospital and CHC: where a delivery or an emergency goes.
GROUPS = (("sub", ("sub",)), ("phc", ("phc",)), ("hospital", ("chc", "hospital")))

# UP's district towns have a "Male" hospital and a "Women" hospital: a new mother belongs at the women's one.
# Choosing, a women's hospital counts as this much nearer and a men's as this much farther (she is still shown the
# real distance). The data misses some women's hospitals (Agra's): then a district "Male" hospital 1 km away, with
# its emergency ward, still beats a CHC 16 km out.
MALE = re.compile(r"\bmale\b", re.I)  # not "Female"
WOMEN = re.compile(r"women|mahila|female|maternity", re.I)
LEAN_KM = 10


def _district_middle(prefix):
    pts = [ll for p, ll in PINCODES.items() if p.startswith(prefix)]
    if not pts:
        return None
    return sum(a for a, _ in pts) / len(pts), sum(b for _, b in pts) / len(pts)


def locate(pincode):
    """(lat, lon, approximate) for a pincode we can place, else None (not a pincode, or outside UP)."""
    # Uttar Pradesh's postal circle is 20xxxx-28xxxx. Facilities near a border carry the next state's pincodes
    # (Noida's hospitals list Delhi's 110xxx), so those must not place a Delhi mother in UP.
    if not PIN.match(pincode or "") or not "20" <= pincode[:2] <= "28":
        return None
    if pincode in PINCODES:
        return (*PINCODES[pincode], False)
    mid = _district_middle(pincode[:3])
    return (*mid, True) if mid else None


def km(a, b):
    """Straight-line distance in km (haversine)."""
    (la1, lo1), (la2, lo2) = a, b
    p = math.pi / 180
    h = math.sin((la2 - la1) * p / 2) ** 2 + math.cos(la1 * p) * math.cos(la2 * p) * math.sin((lo2 - lo1) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def near(pincode):
    """Her nearest sub-centre, PHC, and CHC or government hospital. None if we can't place the pincode."""
    where = locate(pincode)
    if not where:
        return None
    lat, lon, approx = where
    dist = lambda f: km((lat, lon), (f["lat"], f["lon"]))  # noqa: E731
    out = []
    for group, kinds in GROUPS:
        lean = (lambda f: dist(f) - LEAN_KM * bool(WOMEN.search(f["name"])) + LEAN_KM * bool(MALE.search(f["name"]))) \
            if group == "hospital" else dist
        best = min((f for f in FACILITIES if f["kind"] in kinds), key=lean)
        d = dist(best)
        out.append({"group": group, "kind": best["kind"], "name": best["name"], "district": best["district"],
                    "km": max(1, round(d)), "lat": best["lat"], "lon": best["lon"]})
    return {"pincode": pincode, "approx": approx, "places": out, "credit": CREDIT}
