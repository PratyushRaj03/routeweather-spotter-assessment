import React,{useState,useEffect,useCallback,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {ArrowRight,ArrowUpDown,CalendarDays,CheckCircle2,ChevronDown,ChevronRight,Clock,CloudSun,Compass,Gauge,Info,MapPin,Navigation,Route as RouteIcon,ShieldAlert,ShieldCheck,Truck,Wind,LoaderCircle,AlertTriangle} from 'lucide-react';
import MapPane from './MapPane';
import {api,Place,Plan,Route, RISK_LABELS,RISK_COLORS,ROUTE_COLORS,duration,distance,localTime} from './types';
import './style.css';
const START:Place={label:'Chicago, Illinois, US',lat:41.8781,lon:-87.6298};
const END:Place={label:'Indianapolis, Indiana, US',lat:39.7684,lon:-86.1581};
const localDate=()=>{const d=new Date(Date.now()+60*60000);d.setMinutes(Math.ceil(d.getMinutes()/15)*15,0,0);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
function PlaceInput({label,value,onSelect,disabled}:{label:string;value:Place|null;onSelect:(p:Place|null)=>void;disabled:boolean}){
  const [query,setQuery]=useState(value?.label??'');const [results,setResults]=useState<Place[]>([]);const [open,setOpen]=useState(false);const [status,setStatus]=useState('');
  const wrap=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(value){setQuery(value.label);setResults([])}},[value]);
  useEffect(()=>{
    if(!open||disabled||query.length<2||query===value?.label){setResults([]);return}
    const ctrl=new AbortController();
    const id=setTimeout(()=>{setStatus('Searching…');api<{results:Place[]}>(`/api/geocode?q=${encodeURIComponent(query)}`,{signal:ctrl.signal}).then(j=>{setResults(j.results);setStatus(j.results.length?'':'No matches. Try a nearby city.')}).catch(e=>{if(e.name!=='AbortError')setStatus(e.message)})},450);
    return()=>{clearTimeout(id);ctrl.abort()};
  },[query,open,value,disabled]);
  useEffect(()=>{const close=(e:MouseEvent)=>{if(!wrap.current?.contains(e.target as Node))setOpen(false)};document.addEventListener('mousedown',close);return()=>document.removeEventListener('mousedown',close)},[]);
  return <div className="place-input" ref={wrap}><label>{label}</label><div className="input-shell"><MapPin size={17}/><input value={query} disabled={disabled} placeholder="Search a city or town" onFocus={()=>setOpen(true)} onChange={e=>{setQuery(e.target.value);onSelect(null);setOpen(true)}} aria-label={label} autoComplete="off" onKeyDown={e=>{if(e.key==='Escape')setOpen(false);if(e.key==='Enter'&&results[0]){e.preventDefault();onSelect(results[0]);setOpen(false)}}}/>{value&&<CheckCircle2 size={15} className="input-ok"/>}</div>{open&&!disabled&&query!==value?.label&&query.length>=2&&<div className="suggestions">{status&&<p>{status}</p>}{results.map((p,i)=><button type="button" onClick={()=>{onSelect(p);setOpen(false)}} key={i}><MapPin size={14}/>{p.label}</button>)}</div>}</div>
}
function RiskBar({route}:{route:Route}){
 return <div className="risk-bar" aria-label="Distance by risk">{route.metrics.milesByRisk.map((m,i)=>m>0&&<div key={i} style={{width:`${m/route.distanceMiles*100}%`,background:RISK_COLORS[i]}} title={`${RISK_LABELS[i]}: ${m.toFixed(1)} mi`}/>)}</div>
}
function App(){
 const [origin,setOrigin]=useState<Place|null>(START),[destination,setDestination]=useState<Place|null>(END);
 const [mode,setMode]=useState<'demo'|'live'>('demo'),[departure,setDeparture]=useState(localDate),[weight,setWeight]=useState('35000'),[interval,setIntervalMiles]=useState(25);
 const [plan,setPlan]=useState<Plan|null>(null),[selected,setSelected]=useState<string|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[hour,setHour]=useState(0),[heat,setHeat]=useState(true),[markers,setMarkers]=useState(true),[details,setDetails]=useState(true);
 const controller=useRef<AbortController|null>(null);const handleSelect=useCallback((id:string)=>setSelected(id),[]);
 async function calculate(nextMode=mode, start=origin,end=destination){
   if(!start||!end){setError('Select both locations from the search results.');return}
   if(!departure||!Number.isFinite(new Date(departure).getTime())){setError('Choose a departure date and time.');return}
   const w=Number(weight);if(weight===''||!Number.isFinite(w)||w<0||w>100000){setError('Enter a load from 0 to 100,000 lb.');return}
   controller.current?.abort();const ctrl=new AbortController();controller.current=ctrl;setLoading(true);setError('');
   try{
     const p=await api<Plan>('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({origin:start,destination:end,departure:new Date(departure).toISOString(),loadWeight:w,intervalMiles:interval,mode:nextMode}),signal:ctrl.signal});
     if(ctrl.signal.aborted)return;setPlan(p);setSelected(p.recommendedId??p.routes[0]?.id??null);setHour(0);
   }catch(e:any){if(e.name!=='AbortError')setError(e.message||'Planning failed.')}
   finally{if(!ctrl.signal.aborted)setLoading(false)}
 }
 useEffect(()=>{void calculate('demo',START,END);return()=>controller.current?.abort()},[]);
 function selectMode(m:'demo'|'live'){if(m==='demo'){setOrigin(START);setDestination(END)}setMode(m);setError('')}
 const current=plan?.routes.find(r=>r.id===selected)??null;const best=plan?.routes.find(r=>r.id===plan.recommendedId);
 const changed=!!plan&&(mode!==plan.mode||Number(weight)!==plan.loadWeight||interval!==plan.intervalMiles||!origin||!destination||origin.lat!==plan.origin.lat||destination.lat!==plan.destination.lat||origin.lon!==plan.origin.lon||destination.lon!==plan.destination.lon||departure!==new Date(new Date(plan.departure).getTime()-new Date(plan.departure).getTimezoneOffset()*60000).toISOString().slice(0,16));
 const totalCp=plan?.routes.reduce((a,r)=>a+r.checkpoints.length,0)??0;
 return <div className="app">
   <header className="topbar"><a className="brand" href="/" aria-label="RouteWeather home"><div className="brand-icon"><Navigation size={22} strokeWidth={2.5}/></div><span>Route<span>Weather</span><small>Weather-aware truck routing</small></span></a><div className="header-right"><span className="header-note"><ShieldCheck size={17}/> Assessment prototype</span><a className="header-link" href="#method">How it works <ChevronRight size={15}/></a></div></header>
   <main className="workspace">
     <div className="page-title"><div><div className="eyebrow"><Compass size={15}/> TRIP PLANNER</div><h1>Plan a safer journey.</h1><p>Compare forecast conditions, route risk and arrival times before departure.</p></div><div className="mode-toggle" aria-label="Planning data source"><button className={mode==='demo'?'active':''} onClick={()=>selectMode('demo')}>Demo</button><button className={mode==='live'?'active':''} onClick={()=>selectMode('live')}><span className="live-dot"/> Live forecast</button></div></div>
     <div className="main-grid">
       <aside className="planner-card"><div className="section-heading"><span className="section-icon"><Truck size={21}/></span><div><h2>Trip details</h2><p>Set your route and load.</p></div></div>
         <form onSubmit={e=>{e.preventDefault();void calculate()}}>
           <div className="location-group"><PlaceInput label="Origin" value={origin} onSelect={setOrigin} disabled={mode==='demo'}/><button type="button" className="swap" aria-label="Swap origin and destination" disabled={mode==='demo'||!origin||!destination} onClick={()=>{const prev=origin;setOrigin(destination);setDestination(prev)}}><ArrowUpDown size={16}/></button><PlaceInput label="Destination" value={destination} onSelect={setDestination} disabled={mode==='demo'}/></div>
           <label className="field-label" htmlFor="departure">Departure date & time</label><div className="input-shell"><CalendarDays size={17}/><input id="departure" type="datetime-local" value={departure} onChange={e=>setDeparture(e.target.value)} required/></div><small className="field-hint">Your local time zone · converted to UTC</small>
           <label className="field-label" htmlFor="weight">Cargo load weight</label><div className="input-shell"><Gauge size={17}/><input id="weight" type="number" min="0" max="100000" step="1" value={weight} onChange={e=>setWeight(e.target.value)} required/><span className="unit">lb</span></div>
           <label className="field-label">Checkpoint interval</label><div className="intervals">{[10,25,50].map(x=><button type="button" key={x} className={interval===x?'active':''} onClick={()=>setIntervalMiles(x)}>{x} mi</button>)}</div>
           <button type="submit" className="primary" disabled={loading}>{loading?<><LoaderCircle size={18} className="spin"/> Calculating routes…</>:<>Compare routes <ArrowRight size={18}/></>}</button>
           {error&&<div className="error" role="alert"><AlertTriangle size={17}/>{error}</div>}
           {changed&&plan&&!loading&&<p className="changed">Inputs changed. Compare routes to update results.</p>}
         </form>
         <div className="notice"><Info size={17}/><div><strong>{mode==='demo'?'Demonstration mode':'Live planning mode'}</strong><p>{mode==='demo'?'Recorded Chicago–Indianapolis routes with simulated weather. Switch to live for current forecasts.':'Uses Valhalla truck routing and hourly Open-Meteo weather forecasts. Provider coverage may vary.'}</p></div></div>
       </aside>
       <section className="map-card"><div className="map-heading"><div><h2>Route & weather explorer</h2><p>{plan?`${plan.origin.label.split(',')[0]} → ${plan.destination.label.split(',')[0]} · ${plan.routes.length} routes · ${totalCp} checkpoints`:'Compare alternatives and forecast conditions.'}</p></div><span className="tag">{plan?.mode==='live'?'LIVE DATA':plan?'DEMO DATA':'PLANNING'}</span></div><MapPane plan={plan} selected={selected} onSelect={handleSelect} hour={hour} onHour={setHour} heat={heat} onHeat={setHeat} markers={markers} onMarkers={setMarkers}/>{loading&&<div className="map-loading"><LoaderCircle className="spin" size={22}/> Loading route and weather data…</div>}</section>
     </div>
     {plan&&<section className="results">
       <div className="results-heading"><div><h2>Route comparison <span>{plan.routes.length} alternatives</span></h2><p>Ranked by severe-risk miles, high-risk miles, average risk, then travel time.</p></div>{best?<div className="rec-banner"><ShieldCheck size={19}/><span><strong>{best.name} recommended</strong><small>{distance(best.distanceMiles)} · {duration(best.durationSeconds)}</small></span></div>:<div className="rec-banner unsafe"><ShieldAlert size={19}/><span><strong>No route recommended</strong><small>Every route contains No Travel risk</small></span></div>}</div>
       {plan.warnings.filter(x=>!x.startsWith('Demonstration')).map(w=><p className="warning-banner" key={w}><AlertTriangle size={16}/>{w}</p>)}
       <div className="route-grid">{plan.routes.map((r,i)=><button className={'route-card '+(selected===r.id?'selected':'')} key={r.id} onClick={()=>handleSelect(r.id)}><div className="route-top"><span className="route-name"><i style={{background:ROUTE_COLORS[i]}}/>{r.name}</span>{r.id===plan.recommendedId?<span className="recommended"><CheckCircle2 size={14}/> Recommended</span>:!r.metrics.eligible?<span className="blocked"><AlertTriangle size={14}/> No travel</span>:<ChevronRight size={18}/>}</div><div className="route-main"><div><small><RouteIcon size={14}/> Distance</small><strong>{distance(r.distanceMiles)}</strong></div><div><small><Clock size={14}/> Travel time</small><strong>{duration(r.durationSeconds)}</strong></div></div><RiskBar route={r}/><div className="route-stats"><span><i style={{background:RISK_COLORS[4]}}/> No travel <b>{r.metrics.milesByRisk[4].toFixed(1)} mi</b></span><span><i style={{background:RISK_COLORS[3]}}/> Severe <b>{r.metrics.milesByRisk[3].toFixed(1)} mi</b></span><span><i style={{background:RISK_COLORS[2]}}/> High <b>{r.metrics.milesByRisk[2].toFixed(1)} mi</b></span></div><div className="route-footer"><span>Average risk <b>{r.metrics.averageRisk.toFixed(2)}/4</b></span><span>ETA <b>{localTime(r.arrival)}</b></span></div></button>)}</div>
     </section>}
     {current&&<section className="checkpoint-card"><button className="checkpoint-heading" onClick={()=>setDetails(!details)} aria-expanded={details}><div><h2><MapPin size={19}/> {current.name} checkpoints</h2><p>{current.checkpoints.length} forecast estimates at each checkpoint's arrival time</p></div><ChevronDown className={details?'rotate':''} size={20}/></button>{details&&<div className="table-scroll"><table><thead><tr><th>Mile</th><th>Estimated arrival</th><th>Wind (mph)</th><th>Rain (in/h)</th><th>Snow (in/h)</th><th>Risk level</th></tr></thead><tbody>{current.checkpoints.map((c,i)=><tr key={i}><td>{c.mile.toFixed(1)}</td><td>{localTime(c.eta)}</td><td>{c.weather.wind.toFixed(1)}</td><td>{c.weather.rain.toFixed(2)}</td><td>{c.weather.snow.toFixed(2)}</td><td><span className="risk-pill" style={{color:RISK_COLORS[c.risk],background:RISK_COLORS[c.risk]+'18'}}><i style={{background:RISK_COLORS[c.risk]}}/>{RISK_LABELS[c.risk]}</span></td></tr>)}</tbody></table></div>}</section>}
     <section className="method-card" id="method"><div className="section-heading"><span className="section-icon"><ShieldAlert size={21}/></span><div><h2>How risk is calculated</h2><p>Assessment thresholds · mph, inches per hour, pounds</p></div></div>
      <div className="method-grid"><div className="table-scroll"><table><thead><tr><th>Condition</th><th>Low</th><th>Moderate</th><th>High</th><th>Severe</th><th>No travel</th></tr></thead><tbody><tr><th>Wind</th><td>&lt;25</td><td>25–&lt;35</td><td>35–&lt;45</td><td>45–&lt;55</td><td>≥55</td></tr><tr><th>Rain</th><td>&lt;0.10</td><td>0.10–&lt;0.25</td><td>0.25–&lt;0.50</td><td>0.50–1.00</td><td>&gt;1.00</td></tr><tr><th>Snow</th><td>&lt;0.5</td><td>0.5–&lt;1.0</td><td>1.0–&lt;2.0</td><td>2.0–3.0</td><td>&gt;3.0</td></tr></tbody></table></div><div className="rule-note"><Wind size={19}/><div><strong>Load-dependent wind rules</strong><p>45–&lt;55 mph + cargo over 30,000 lb: No Travel.<br/>35–&lt;45 mph + cargo over 40,000 lb: Severe.<br/>55 mph or above: No Travel for any load.</p></div></div></div>
      <p className="disclaimer">Assessment prototype, not a certified navigation or safety system. Forecasts can change; real truck operation requires verified vehicle restrictions, road advisories and professional judgment.</p>
     </section>
   </main><footer><span>RouteWeather · weather-aware route planning</span><span>Routing: <a href="https://valhalla.github.io/valhalla/">Valhalla</a> · Forecasts: <a href="https://open-meteo.com/">Open-Meteo</a> · Map: OpenStreetMap</span></footer>
 </div>
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
