import json, logging
from datetime import datetime, timedelta, timezone
from math import isfinite
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET,require_POST
from .service import make_plan,parse_time
from .providers import find_places,ProviderError
LOG=logging.getLogger(__name__)
def failure(message,status):return JsonResponse({"error":message},status=status)
def place(value):
    if not isinstance(value,dict):raise ValueError("Select an origin and destination.")
    label=value.get("label"); lat=value.get("lat");lon=value.get("lon")
    if not isinstance(label,str) or not 1<=len(label)<=150:raise ValueError("Invalid location name.")
    if type(lat) not in (int,float) or type(lon) not in (int,float) or not isfinite(lat) or not isfinite(lon) or not -85<=lat<=85 or not -180<=lon<=180:
        raise ValueError("Invalid location coordinates.")
    return {"label":label,"lat":lat,"lon":lon}
@require_GET
def health(request):return JsonResponse({"status":"ok","service":"RouteWeather","framework":"Django"})
@require_GET
def geocode(request):
    q=request.GET.get("q","").strip()
    if not 2<=len(q)<=100:return failure("Enter a city or town (2–100 characters).",400)
    try:return JsonResponse({"results":find_places(q)})
    except ProviderError as e:return failure(str(e),502)
@csrf_exempt
@require_POST
def plan(request):
    # No authentication or cookies; all actions are read-only. No cross-origin headers.
    if request.content_type!="application/json":return failure("Send application/json.",415)
    try:
        if len(request.body)>16384:return failure("Request too large.",413)
        data=json.loads(request.body)
        if not isinstance(data,dict):raise ValueError("Expected an object.")
        mode=data.get("mode","live")
        if mode not in ("live","demo"):raise ValueError("Invalid planning mode.")
        origin=place(data.get("origin"));destination=place(data.get("destination"))
        if origin["lat"]==destination["lat"] and origin["lon"]==destination["lon"]:raise ValueError("Origin and destination must differ.")
        departure=parse_time(data.get("departure",""));now=datetime.now(timezone.utc)
        if mode=="live" and not now-timedelta(minutes=10)<=departure<=now+timedelta(hours=48):raise ValueError("Live departure must be within the next 48 hours.")
        load=data.get("loadWeight");step=data.get("intervalMiles")
        if type(load) not in (int,float) or not isfinite(load) or not 0<=load<=100000:raise ValueError("Enter load weight from 0 to 100,000 lb.")
        if type(step) is not int or step not in (10,25,50):raise ValueError("Select 10, 25 or 50 miles.")
        return JsonResponse(make_plan(origin,destination,departure,load,step,mode))
    except (ValueError,TypeError,KeyError,json.JSONDecodeError) as e:return failure(str(e) if isinstance(e,ValueError) else "Invalid request.",400)
    except ProviderError as e:return failure(str(e),502)
    except Exception:
        LOG.exception("Trip planning failed");return failure("Unable to calculate the trip. Please try again.",500)
