"""Assessment's exact weather thresholds and route recommendation rules."""
from math import isfinite

LABELS = ("Low", "Moderate", "High", "Severe", "No travel")
COLORS = ("#0d9777", "#db9d28", "#e87431", "#d94755", "#6b315e")

def risk(wind, rain, snow, weight):
    """Return ordinal 0–4. Wind mph, rain/snow inches per hour, load pounds."""
    if any(not isinstance(x, (int, float)) or not isfinite(x) or x < 0
           for x in (wind, rain, snow, weight)):
        raise ValueError("Invalid or missing weather observation")
    w = 4 if wind >= 55 else 3 if wind >= 45 else 2 if wind >= 35 else 1 if wind >= 25 else 0
    r = 4 if rain > 1 else 3 if rain >= .50 else 2 if rain >= .25 else 1 if rain >= .10 else 0
    s = 4 if snow > 3 else 3 if snow >= 2 else 2 if snow >= 1 else 1 if snow >= .5 else 0
    if wind >= 45 and weight > 30000: w = 4
    elif wind >= 35 and weight > 40000: w = max(w, 3)
    return max(w, r, s)

def metrics(checkpoints):
    """Assign each interval the worse of its endpoint risks; weight by miles."""
    miles = [0.0]*5
    for a,b in zip(checkpoints,checkpoints[1:]):
        distance = b["mile"]-a["mile"]
        miles[max(a["risk"],b["risk"])] += distance
    total = sum(miles)
    avg = sum(i*m for i,m in enumerate(miles))/total if total else 0
    return {"milesByRisk":[round(m,3) for m in miles], "averageRisk":round(avg,5),
            "maxRisk":max(p["risk"] for p in checkpoints),
            "eligible":all(p["risk"]!=4 for p in checkpoints)}

def rank_routes(routes):
    """No-travel routes never recommended; lexicographic scoring per the brief."""
    eligible = [r for r in routes if r["metrics"]["eligible"]]
    order = sorted(eligible, key=lambda r:(r["metrics"]["milesByRisk"][3],
        r["metrics"]["milesByRisk"][2],r["metrics"]["averageRisk"],r["durationSeconds"],r["id"]))
    return order[0]["id"] if order else None
