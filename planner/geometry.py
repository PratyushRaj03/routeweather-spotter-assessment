"""Polyline decoding, distance-based interpolation and maneuver-aware ETA."""
from bisect import bisect_left
from math import asin, cos, radians, sin, sqrt

def decode_polyline(text, precision=6):
    out=[]; lat=lon=idx=0; factor=10**precision
    while idx<len(text):
        values=[]
        for _ in range(2):
            result=shift=0
            while True:
                if idx>=len(text): raise ValueError("Truncated route geometry")
                b=ord(text[idx])-63;idx+=1
                result|=(b&31)<<shift;shift+=5
                if b<32: break
                if shift>35: raise ValueError("Invalid polyline")
            values.append(~(result>>1) if result&1 else result>>1)
        lat+=values[0];lon+=values[1];out.append([lat/factor,lon/factor])
    return out

def haversine(a,b):
    lat1,lon1=map(radians,a);lat2,lon2=map(radians,b)
    h=sin((lat2-lat1)/2)**2+cos(lat1)*cos(lat2)*sin((lon2-lon1)/2)**2
    return 3958.7613*2*asin(sqrt(min(1,max(0,h))))

def route_from_trip(trip, index):
    # Alternative route API calls use exactly two endpoints and one leg.
    leg=trip["legs"][0]; shape=decode_polyline(leg["shape"]); summary=trip["summary"]
    if len(shape)<2: raise ValueError("Empty route geometry")
    d=[0.]
    for a,b in zip(shape,shape[1:]): d.append(d[-1]+haversine(a,b))
    if d[-1]<=0: raise ValueError("Empty route distance")
    length=float(summary["length"]); duration=float(summary["time"])
    if length<=0 or duration<=0: raise ValueError("Invalid provider distance or time")
    scale=length/d[-1];d=[x*scale for x in d]
    times=[0.0]*len(shape);elapsed=0.0
    for m in leg.get("maneuvers",[]):
        a=max(0,min(len(shape)-1,int(m["begin_shape_index"])))
        b=max(a,min(len(shape)-1,int(m["end_shape_index"])))
        t=max(0,float(m["time"])); span=d[b]-d[a]
        if span>0:
            for i in range(a,b+1):times[i]=elapsed+t*(d[i]-d[a])/span
        elapsed+=t
    if times[-1]>0:
        times=[t*duration/times[-1] for t in times]
        # Guard skipped/overlapping maneuver indexes.
        for i in range(1,len(times)):times[i]=max(times[i],times[i-1])
    else:times=[x/length*duration for x in d]
    return {"id":f"route-{index+1}","name":f"Route {index+1}","distanceMiles":length,
            "durationSeconds":duration,"geometry":shape,"distances":d,"times":times}

def sample_route(route, step):
    length=route["distanceMiles"]
    targets=[0.0]; n=step
    while n<length-1e-6:targets.append(float(n));n+=step
    targets.append(length)
    d=route["distances"]; geo=route["geometry"]; times=route["times"]
    out=[]
    for target in targets:
        i=min(len(d)-1,max(1,bisect_left(d,target)))
        frac=min(1,max(0,(target-d[i-1])/(d[i]-d[i-1]))) if d[i]>d[i-1] else 0
        lat=geo[i-1][0]+frac*(geo[i][0]-geo[i-1][0])
        lon=geo[i-1][1]+frac*(geo[i][1]-geo[i-1][1])
        eta=times[i-1]+frac*(times[i]-times[i-1])
        out.append({"mile":target,"lat":round(lat,5),"lon":round(lon,5),"elapsedSeconds":round(eta)})
    return out

def geometry_for_map(route, limit=2400):
    # Uniform decimation only for display; checkpoint sampling uses full geometry.
    points=route["geometry"]
    if len(points)<=limit:return [[round(x,5),round(y,5)] for x,y in points]
    return [[round(points[i][0],5),round(points[i][1],5)] for i in sorted(set(round(j*(len(points)-1)/(limit-1)) for j in range(limit)))]
