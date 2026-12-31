import {daysOfMonth, kmDiff} from "./fleet-logbook.js";
import {routeIds} from "./fleet-planning.js";
const filled=v=>v!==null&&v!==undefined&&v!=="";
const hour=v=>filled(v)&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
const mins=v=>{if(typeof v!=="string"||!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(v))return null;const [h,m,s]=v.split(":").map(Number);return h*60+m+(s||0)/60;};
const round=v=>Math.round(v*100)/100;
const clock=v=>v?.slice(0,5)||"";

// Drafts derive only from logged trips. Empty dates never imply an absence,
// planned tours never imply actual attendance, and missing values stay blank.
export function monthlyWorkdays(month,trips,tours){
  return daysOfMonth(month).map(date=>{
    const day=trips.filter(r=>r.trip_date===date&&!r.archived_at).sort((a,b)=>String(a.start_time||"99").localeCompare(String(b.start_time||"99")));
    const ids=[...new Set(day.flatMap(r=>routeIds(r.route,tours)))];
    const tour=day.length===1&&ids.length===1?tours.find(t=>t.id===ids[0]):null;
    const complete=day.length>0&&day.length<=2&&day.every(r=>r.start_time&&r.end_time);
    return {date,task:day.map(r=>r.route).filter(Boolean).join(" / "),before:tour?.company_before_hours??"",
      start1:clock(day[0]?.start_time),end1:clock(day[0]?.end_time),start2:clock(day[1]?.start_time),end2:clock(day[1]?.end_time),
      pause:complete?0.5:"",after:tour?.company_after_hours??"",diet:"",sourceCount:day.length,
      issue:day.length>2?"Mehr als zwei Fahrten – Original-Fahrtenbuch prüfen":day.length&&!complete?"Zeitpaar fehlt":day.length&&!tour?"AZ Firma manuell bestätigen":""};
  });
}
export function monthlyHours(row){
  const first=[row.start1,row.end1],second=[row.start2,row.end2];
  const pairs=[first,second].filter(p=>p.some(filled));
  if(!pairs.length||row.sourceCount>2||row.sourceCount===2&&pairs.length!==2)return {travel:null,company:null,total:null};
  const parsed=pairs.map(p=>p.map(mins));
  if(parsed.some(([a,b])=>a===null||b===null||b<a)||parsed.length===2&&parsed[1][0]<parsed[0][1]||!first.every(filled))return {travel:null,company:null,total:null};
  const duration=parsed.reduce((s,[a,b])=>s+(b-a)/60,0),pause=hour(row.pause),before=hour(row.before),after=hour(row.after);
  const travel=pause===null||pause>duration?null:round(duration-pause);
  const company=before===null||after===null?null:round(before+after);
  return {travel,company,total:travel===null||company===null?null:round(travel+company)};
}
export function vehicleMonthSummary(trips,vehicles){
  const map=new Map();
  for(const trip of trips.filter(r=>!r.archived_at)){
    const key=trip.vehicle_id||"unknown",v=vehicles.find(v=>v.id===trip.vehicle_id);
    if(!map.has(key))map.set(key,{key,plate:trip.vehicle_id?(v?.registration_plate||trip.vehicle_label||"Unbekanntes Fahrzeug"):"Fahrzeug offen",trips:0,kmKnown:0,kmSum:0});
    const row=map.get(key);row.trips++;
    const km=kmDiff(trip);
    if(km!==null&&Number.isFinite(km)&&km>=0){row.kmSum+=km;row.kmKnown++;}
  }
  return [...map.values()].map(({kmSum,...r})=>({...r,km:r.kmKnown?kmSum:null,missing:r.trips-r.kmKnown})).sort((a,b)=>a.plate.localeCompare(b.plate,"de-AT",{numeric:true}));
}
