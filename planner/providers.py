"""External provider clients. Only configured, fixed hosts receive requests."""
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
import json, logging, os, requests
from django.core.cache import cache
from .geometry import route_from_trip

LOG=logging.getLogger(__name__)
class ProviderError(Exception): pass
ROUTER=os.environ.get("VALHALLA_URL","https://valhalla1.openstreetmap.de/route")
FORECAST="https://api.open-meteo.com/v1/forecast"
GEOCODE="https://geocoding-api.open-meteo.com/v1/search"
HEADERS={"X-Client-Id":"routeweather-pratyush-assessment","User-Agent":"RouteWeatherAssessment/1.0"}

def get_json(url,params):
    try:
        response=requests.get(url,params=params,headers=HEADERS,timeout=(5,22))
        response.raise_for_status()
        return response.json()
    except (requests.RequestException, ValueError) as e:
        LOG.warning("provider request error (%s): %s",url.split('/')[2],type(e).__name__)
        raise ProviderError("A routing or weather provider is temporarily unavailable. Please retry or use the demo.") from e

def find_places(query):
    data=get_json(GEOCODE,{"name":query,"count":6,"language":"en","format":"json"})
    return [{"label":", ".join(dict.fromkeys(str(x) for x in (p["name"],p.get("admin1"),p.get("country")) if x)),
             "lat":p["latitude"],"lon":p["longitude"]} for p in data.get("results",[])]

def fetch_routes(origin,destination,weight):
    payload={"locations":[{"lat":p["lat"],"lon":p["lon"]} for p in (origin,destination)],
             "costing":"truck","alternates":2,"units":"miles","shape_format":"polyline6"}
    # Cargo weight alone is not a verified gross vehicle weight: do not send it as gross.
    # Truck profile incorporates generic OSM road constraints; not vehicle-specific clearance.
    raw=get_json(ROUTER,{"json":json.dumps(payload,separators=(",",":"))})
    if "trip" not in raw: raise ProviderError("No route was returned for these locations.")
    trips=[raw["trip"]]+[a["trip"] for a in raw.get("alternates",[]) if "trip" in a]
    routes=[];seen=set()
    for trip in trips[:3]:
        shape=trip["legs"][0]["shape"]
        if shape in seen:continue
        seen.add(shape);routes.append(route_from_trip(trip,len(routes)))
    if not routes:raise ProviderError("No usable routes found.")
    return routes

def _forecast_batch(coords):
    data=get_json(FORECAST,{"latitude":",".join(str(p[0]) for p in coords),
        "longitude":",".join(str(p[1]) for p in coords),"hourly":"wind_speed_10m,rain,snowfall",
        "timezone":"GMT","wind_speed_unit":"mph","precipitation_unit":"inch","forecast_days":5})
    data=data if isinstance(data,list) else [data]
    if len(data)!=len(coords):raise ProviderError("Weather coverage incomplete.")
    result={}
    for p,blob in zip(coords,data):
        h=blob.get("hourly",{});units=blob.get("hourly_units",{})
        if not all(k in h for k in ("time","wind_speed_10m","rain","snowfall")):raise ProviderError("Weather coverage incomplete.")
        # Open-Meteo's snowfall unit may be centimetres even when rain is inches.
        def convert(v,unit):
            if v is None:return None
            if unit=="cm":return v/2.54
            if unit=="mm":return v/25.4
            if unit in ("inch","in"):return v
            raise ProviderError("Unexpected precipitation unit.")
        result[p]={datetime.fromisoformat(t).replace(tzinfo=timezone.utc):
            (w,convert(r,units.get("rain")),convert(s,units.get("snowfall")))
            for t,w,r,s in zip(h["time"],h["wind_speed_10m"],h["rain"],h["snowfall"])}
    return result

def forecasts(coords):
    unique=list(dict.fromkeys(coords))
    # Batching avoids hundreds of individual calls; cap concurrency for fair use.
    batches=[unique[i:i+20] for i in range(0,len(unique),20)]
    result={}
    with ThreadPoolExecutor(max_workers=3) as pool:
        for values in pool.map(_forecast_batch,batches):result.update(values)
    return result
