from datetime import datetime, timedelta, timezone
from pathlib import Path
from math import sin,cos,pi,exp
import json
from .risk import risk,metrics,rank_routes,LABELS
from .geometry import route_from_trip,sample_route,geometry_for_map
from .providers import fetch_routes, forecasts, ProviderError

def parse_time(value):
    try:
        t=datetime.fromisoformat(value.replace("Z","+00:00"))
        if t.tzinfo is None:raise ValueError
        return t.astimezone(timezone.utc)
    except (ValueError,TypeError,AttributeError):raise ValueError("Departure must include a valid timezone.")
def iso(t):return t.isoformat().replace("+00:00","Z")

def demo_weather(lat,lon,hour):
    # Explicitly synthetic scenario; a moving wind/rain band from the northwest.
    center=-87.32+hour*.014
    storm=exp(-((lon-center)/.17)**2-((lat-41.22)/.44)**2)
    secondary=exp(-((lon+87.65)/.15)**2-((lat-41.2)/.35)**2)
    wind=18+36*storm+10*secondary+2*sin(hour/5)
    rain=.025+.54*storm+.13*secondary
    snow=max(0,.55*secondary*(.5+.5*cos(hour/8)))
    return wind,rain,snow

def weather_at(series,t):
    # Nearest forecast hour; use exactly the point ETA, not departure time.
    rounded=(t+timedelta(minutes=30)).replace(minute=0,second=0,microsecond=0)
    values=series.get(rounded)
    if not values or any(v is None for v in values):raise ProviderError("Forecast does not cover the entire trip.")
    return values

def make_plan(origin,destination,departure,weight,step,mode):
    if mode=="demo":
        raw=json.loads((Path(__file__).parent/"fixtures"/"chicago-indianapolis.json").read_text())
        routes=[route_from_trip(t,i) for i,t in enumerate(raw)]
        origin={"label":"Chicago, Illinois, US","lat":41.8781,"lon":-87.6298}
        destination={"label":"Indianapolis, Indiana, US","lat":39.7684,"lon":-86.1581}
    else:routes=fetch_routes(origin,destination,weight)
    if any(r["durationSeconds"]>48*3600 for r in routes):raise ValueError("This assessment supports routes of up to 48 hours.")
    checkpoints=[sample_route(r,step) for r in routes]
    coords=[(p["lat"],p["lon"]) for group in checkpoints for p in group]
    if len(coords)>450:raise ValueError("Trip requires too many checkpoints. Choose 25 or 50 miles, or a shorter trip.")
    weather=forecasts(coords) if mode=="live" else {}
    result=[]
    for r,points in zip(routes,checkpoints):
        for p in points:
            time=departure+timedelta(seconds=p["elapsedSeconds"]); coord=(p["lat"],p["lon"])
            values=demo_weather(*coord,p["elapsedSeconds"]/3600) if mode=="demo" else weather_at(weather[coord],time)
            p["weather"]={"wind":round(values[0],2),"rain":round(values[1],3),"snow":round(values[2],3)}
            p["risk"]=risk(*values,weight);p["eta"]=iso(time)
            p["forecastRisk"]=[risk(*(demo_weather(*coord,h) if mode=="demo" else
                weather_at(weather[coord],departure+timedelta(hours=h))),weight) for h in range(49)]
            p["mile"]=round(p["mile"],3)
        result.append({"id":r["id"],"name":r["name"],"distanceMiles":round(r["distanceMiles"],2),
            "durationSeconds":round(r["durationSeconds"]),"arrival":iso(departure+timedelta(seconds=r["durationSeconds"])),
            "geometry":geometry_for_map(r),"checkpoints":points,"metrics":metrics(points)})
    warning=[] if len(result)==3 else [f"Routing provider returned {len(result)} distinct route(s); no alternatives were fabricated."]
    if mode=="demo":warning.append("Demonstration: recorded truck routes, synthetic weather; not a live forecast.")
    recommended=rank_routes(result)
    if not recommended:warning.append("Every returned route has a No Travel checkpoint. No route is recommended.")
    return {"origin":origin,"destination":destination,"departure":iso(departure),"loadWeight":weight,
        "intervalMiles":step,"mode":mode,"routes":result,"recommendedId":recommended,"warnings":warning,
        "providers":{"routes":"Valhalla / OpenStreetMap","weather":"Synthetic scenario" if mode=="demo" else "Open-Meteo"},
        "generatedAt":iso(datetime.now(timezone.utc))}
