export type Place = {label:string;lat:number;lon:number};
export type Risk = 0|1|2|3|4;
export type Checkpoint = {mile:number;lat:number;lon:number;elapsedSeconds:number;eta:string;weather:{wind:number;rain:number;snow:number};risk:Risk;forecastRisk:Risk[]};
export type Route = {id:string;name:string;distanceMiles:number;durationSeconds:number;arrival:string;geometry:[number,number][];checkpoints:Checkpoint[];metrics:{milesByRisk:number[];averageRisk:number;maxRisk:Risk;eligible:boolean}};
export type Plan = {origin:Place;destination:Place;departure:string;loadWeight:number;intervalMiles:number;mode:'live'|'demo';routes:Route[];recommendedId:string|null;warnings:string[];providers:{routes:string;weather:string};generatedAt:string};
export const RISK_LABELS=['Low','Moderate','High','Severe','No travel'] as const;
export const RISK_COLORS=['#13a184','#d9a128','#e97b39','#d74952','#71375d'];
export const ROUTE_COLORS=['#14695e','#3b6fae','#a66bba'];
export const duration=(seconds:number)=>{const min=Math.round(seconds/60);return `${Math.floor(min/60)}h ${String(min%60).padStart(2,'0')}m`};
export const localTime=(s:string)=>new Date(s).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
export const distance=(mi:number)=>`${mi.toFixed(1)} mi`;
export async function api<T>(url:string, init?:RequestInit):Promise<T>{
  const response=await fetch(url,init);
  let data:any;try{data=await response.json()}catch{throw new Error('The server did not return a usable response. Please retry.')}
  if(!response.ok)throw new Error(data.error||'Request failed. Please retry.');
  return data as T;
}
