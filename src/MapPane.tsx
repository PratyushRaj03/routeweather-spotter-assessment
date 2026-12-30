import {useEffect,useRef,useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {HeatLayer} from 'leaflet.heat';
import {Plan,Route,RISK_COLORS,RISK_LABELS,ROUTE_COLORS,localTime} from './types';
import {Layers3,LocateFixed,ZoomIn,ZoomOut,CloudSun} from 'lucide-react';
type Props={plan:Plan|null;selected:string|null;onSelect:(id:string)=>void;hour:number;onHour:(h:number)=>void;heat:boolean;onHeat:(v:boolean)=>void;markers:boolean;onMarkers:(v:boolean)=>void};
function popup(p:Route['checkpoints'][number]){
  const elem=document.createElement('div');elem.className='cp-popup';
  const heading=document.createElement('strong');heading.textContent=`Mile ${p.mile.toFixed(1)} · ${RISK_LABELS[p.risk]}`;
  const copy=document.createElement('p');copy.textContent=localTime(p.eta);
  const stats=document.createElement('p');stats.textContent=`Wind ${p.weather.wind} mph | Rain ${p.weather.rain} in/h | Snow ${p.weather.snow} in/h`;
  elem.append(heading,copy,stats);return elem;
}
export default function MapPane({plan,selected,onSelect,hour,onHour,heat,onHeat,markers,onMarkers}:Props){
  const target=useRef<HTMLDivElement>(null);const map=useRef<L.Map|null>(null);
  const lines=useRef<L.LayerGroup|null>(null);const dots=useRef<L.LayerGroup|null>(null);const stops=useRef<L.LayerGroup|null>(null);
  const heatLayer=useRef<L.Layer|null>(null);const [tileError,setTileError]=useState(false);
  const allBounds=()=>plan?.routes.flatMap(r=>r.geometry)??[];
  useEffect(()=>{
    if(!target.current)return;
    const m=L.map(target.current,{zoomControl:false,preferCanvas:true,attributionControl:true,minZoom:3}).setView([40.8,-87],7);
    map.current=m;
    const weatherPane=m.createPane("weatherHeat");weatherPane.style.zIndex="350";weatherPane.style.opacity=".64";weatherPane.style.pointerEvents="none";
    const tile=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',maxZoom:19});
    tile.on('tileerror',()=>setTileError(true));tile.on('tileload',()=>setTileError(false));tile.addTo(m);
    lines.current=L.layerGroup().addTo(m);dots.current=L.layerGroup().addTo(m);stops.current=L.layerGroup().addTo(m);
    const ro=new ResizeObserver(()=>m.invalidateSize());ro.observe(target.current);
    return()=>{ro.disconnect();m.remove();map.current=null};
  },[]);
  useEffect(()=>{
    if(!map.current||!plan)return;
    const m=map.current, group=stops.current!;group.clearLayers();
    for(const [i,p] of [plan.origin,plan.destination].entries()){
      L.marker([p.lat,p.lon],{icon:L.divIcon({className:'stop-icon',html:`<span>${i?'B':'A'}</span>`,iconSize:[34,34],iconAnchor:[17,17]}),keyboard:true,title:p.label}).bindTooltip(p.label,{direction:'top'}).addTo(group);
    }
    const bounds=allBounds();if(bounds.length)m.fitBounds(L.latLngBounds(bounds),{paddingTopLeft:[52,65],paddingBottomRight:[52,170],maxZoom:11});
  },[plan]);
  useEffect(()=>{
    if(!plan||!lines.current||!dots.current)return;
    const g=lines.current, d=dots.current;g.clearLayers();d.clearLayers();
    // Selected route drawn last so overlap is legible.
    const ordered=[...plan.routes].sort((a,b)=>Number(a.id===selected)-Number(b.id===selected));
    for(const r of ordered){
      const ri=plan.routes.indexOf(r);const active=r.id===selected;
      const p=L.polyline(r.geometry,{color:ROUTE_COLORS[ri],weight:active?6:4,opacity:active?1:.72,lineCap:'round',interactive:true});
      p.on('click',()=>onSelect(r.id));p.addTo(g);
      if(markers)for(const c of r.checkpoints){
        L.circleMarker([c.lat,c.lon],{radius:active?5:3.5,color:'#fff',weight:1.5,fillColor:RISK_COLORS[c.risk],fillOpacity:1,opacity:active?1:.8}).bindPopup(popup(c)).on('click',()=>onSelect(r.id)).addTo(d);
      }
    }
  },[plan,selected,markers,onSelect]);
  useEffect(()=>{
    const m=map.current;if(!m)return;
    if(heatLayer.current){m.removeLayer(heatLayer.current);heatLayer.current=null}
    if(!heat||!plan)return;
    // Separate risk bands: overlapping low-risk checkpoints can never turn red
    // merely because they are dense. Higher-risk bands are drawn above lower ones.
    const samples=new Map<string,{lat:number;lon:number;risk:number}>();
    for(const r of plan.routes)for(const c of r.checkpoints){
      const key=c.lat.toFixed(4)+','+c.lon.toFixed(4), risk=c.forecastRisk[hour];
      if(!samples.has(key)||samples.get(key)!.risk<risk)samples.set(key,{lat:c.lat,lon:c.lon,risk});
    }
    const group=L.layerGroup();
    RISK_COLORS.forEach((color,risk)=>{
      const points=[...samples.values()].filter(p=>p.risk===risk).map(p=>[p.lat,p.lon,.6] as [number,number,number]);
      if(points.length)group.addLayer(new HeatLayer(points,{pane:"weatherHeat",radius:36,blur:26,maxZoom:7,minOpacity:.14,max:1,gradient:{0:color,1:color}}) as unknown as L.Layer);
    });
    group.addTo(m);heatLayer.current=group;
  },[plan,hour,heat]);
  const fit=()=>{const points=allBounds();if(points.length)map.current?.fitBounds(L.latLngBounds(points),{paddingTopLeft:[52,65],paddingBottomRight:[52,170],maxZoom:11})};
  const forecastTime=plan?new Date(new Date(plan.departure).getTime()+hour*3600000).toISOString():null;
  return <div className="map-wrap">
    <div className="leaflet-host" ref={target} aria-label="Interactive map showing truck route alternatives and weather checkpoints"/>
    <div className="map-top"><div className="map-chip"><span className="pulse-dot"/>{plan?.mode==='live'?'Live forecast':plan?'Demo scenario':'Route overview'}</div><div className="map-chip map-legend"><span>Route lines</span>{plan?.routes.map((r,i)=><button key={r.id} onClick={()=>onSelect(r.id)} className={selected===r.id?'route-key active':'route-key'} title={r.name}><i style={{background:ROUTE_COLORS[i]}}/>{i+1}</button>)}</div></div>
    <div className="map-controls">
      <button aria-label="Fit routes on map" title="Fit routes" onClick={fit}><LocateFixed size={18}/></button>
      <button aria-label="Zoom in" onClick={()=>map.current?.zoomIn()}><ZoomIn size={18}/></button>
      <button aria-label="Zoom out" onClick={()=>map.current?.zoomOut()}><ZoomOut size={18}/></button>
    </div>
    {tileError&&<div className="map-tile-warning">Map tiles unavailable; route geometry remains visible.</div>}
    <div className="forecast-panel">
      <div className="forecast-title"><div className="forecast-icon"><CloudSun size={20}/></div><div><strong>Weather forecast</strong><small>{forecastTime?localTime(forecastTime):'No route selected'} · +{hour}h</small></div><button onClick={()=>onHeat(!heat)} className={'tiny-switch '+(heat?'on':'')} aria-label="Toggle heatmap" aria-pressed={heat}><Layers3 size={16}/> Heatmap</button></div>
      <input type="range" min="0" max="48" step="1" value={hour} onChange={e=>onHour(Number(e.target.value))} disabled={!plan} aria-label="Forecast hours after departure"/>
      <div className="slider-ticks"><span>Departure</span><span>+12h</span><span>+24h</span><span>+36h</span><span>+48h</span></div>
      <div className="forecast-bottom"><div className="risk-legend">{RISK_LABELS.map((name,i)=><span key={name}><i style={{background:RISK_COLORS[i]}}/>{name}</span>)}</div><label className="check-label"><input type="checkbox" checked={markers} onChange={e=>onMarkers(e.target.checked)}/> Checkpoints</label></div>
    </div>
  </div>
}
