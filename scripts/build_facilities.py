"""Trim OpenStreetMap's UP health facilities to what Sakhi needs: government centres + a pincode -> place table."""
# Rebuild: fetch UP from the Overpass API (one free call, ~3 minutes), then trim it:
#   Q='[out:json][timeout:180];area["ISO3166-2"="IN-UP"]->.up;(nwr["healthcare"~"^(centre|hospital|clinic)$"](area.up);nwr["amenity"~"^(hospital|clinic)$"](area.up););out center tags;'
#   curl -s --max-time 280 --data-urlencode "data=$Q" -o up.json https://overpass-api.de/api/interpreter
#   python3 -I scripts/build_facilities.py up.json app/facilities_up.json
# Another state: change IN-UP (and the pincode range check in app/places.py).
import json, re, sys, collections as C

src, out = sys.argv[1], sys.argv[2]
raw = json.load(open(src, encoding="utf-8"))
els = raw["elements"]
KINDS = [  # first match wins; order matters (a "CHC hospital" is a CHC)
    ("sub", r"\b(sub[\s-]*cent(re|er)|sub[\s-]*health|swasthya\s*upkendra)|उपकेंद्र|उप\s*केंद्र|उपस्वास्थ्य"),
    ("phc", r"\b(n?p\.?h\.?c\.?|primary\s+health|prathmik)\b|प्राथमिक"),
    ("chc", r"\b(c\.?h\.?c\.?|community\s+health|samudayik)\b|सामुदायिक"),
    ("hospital", r"\b(district\s+(women\s+|male\s+|combined\s+)?hospital|jila\s+(mahila\s+|purush\s+)?(chikitsalaya|aspatal)|"
                 r"zila\s+\w*\s*(chikitsalaya|aspatal)|government\s+(women\s+)?hospital|govt\.?\s+hospital|"
                 r"sarkari\s+aspatal|mahila\s+(chikitsalaya|aspatal)|combined\s+hospital)|जिला|ज़िला|राजकीय|सरकारी"),
]
def kind(t):
    n = f'{t.get("name", "")} {t.get("name:hi", "")}'
    return next((k for k, rx in KINDS if re.search(rx, n, re.I)), None)

def pos(e):
    if "lat" in e:
        return e["lat"], e["lon"]
    c = e.get("center")
    return (c["lat"], c["lon"]) if c else (None, None)

PIN = re.compile(r"^[1-9]\d{5}$")
facilities, pins = [], C.defaultdict(list)
for e in els:
    t = e.get("tags", {})
    lat, lon = pos(e)
    if lat is None:
        continue
    pin = (t.get("addr:postcode") or "").replace(" ", "")
    pin = pin if PIN.match(pin) else None
    if pin:
        pins[pin].append((lat, lon))
    k = kind(t)
    name = re.sub(r"\s+", " ", (t.get("name") or "").strip())[:80]
    if k and name:
        facilities.append([k, name, round(lat, 5), round(lon, 5), pin, (t.get("addr:district") or "")[:40] or None])

def median(xs):
    xs = sorted(xs)
    return xs[len(xs) // 2]
# A pincode's place: the median of the facilities filed under it (a median ignores one mis-tagged point).
places = {p: [round(median([a for a, _ in v]), 4), round(median([b for _, b in v]), 4)] for p, v in pins.items()}
data = {
    "about": "Government health facilities in Uttar Pradesh. Data (c) OpenStreetMap contributors, ODbL "
             "(openstreetmap.org/copyright); most entries come from India's Open Government Data health facility "
             "directories (2017). Fetched " + raw["osm3s"]["timestamp_osm_base"][:10] + ". Positions are approximate.",
    "fields": ["kind", "name", "lat", "lon", "pincode", "district"],
    "facilities": sorted(facilities, key=lambda f: (f[0], f[1])),
    "pincodes": dict(sorted(places.items())),
}
json.dump(data, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("facilities", len(facilities), C.Counter(f[0] for f in facilities), "pincodes", len(places))
