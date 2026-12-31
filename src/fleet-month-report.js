import {daysOfMonth, kmDiff, GPS_WORK_SOURCE} from "./fleet-logbook.js";
import {routeIds} from "./fleet-planning.js";
const filled=v=>v!==null&&v!==undefined&&v!=="";
const hour=v=>filled(v)&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
const mins=v=>{if(typeof v!=="string"||!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(v))return null;const [h,m,s]=v.split(":").map(Number);return h*60+m+(s||0)/60;};
const round=v=>Math.round((v+Number.EPSILON)*100)/100;
export const EXCEL_WORK_SOURCE="excel_2026_12";
export const DIET_RATE=2.5;
const excelCompany=(v,source)=>source===EXCEL_WORK_SOURCE&&v==null?0:v;
const clock=v=>v?.slice(0,5)||"";

// Drafts derive only from logged trips. Empty dates never imply an absence,
// planned tours never imply actual attendance, and missing values stay blank.
export function monthlyWorkdays(month,trips,tours){
  return daysOfMonth(month).map(date=>{
    const day=trips.filter(r=>r.trip_date===date&&!r.archived_at).sort((a,b)=>String(a.start_time||"99").localeCompare(String(b.start_time||"99")));
    const ids=[...new Set(day.flatMap(r=>routeIds(r.route,tours)))];
    const tour=day.length===1&&ids.length===1?tours.find(t=>t.id===ids[0]):null;
    const complete=day.length>0&&day.length<=2&&day.every(r=>r.start_time&&r.end_time);
    return {date,task:day.map(r=>r.route).filter(Boolean).join(" / "),before:day.length===1?(excelCompany(day[0].company_before_hours,day[0].work_time_source)??(day[0].work_time_source?null:tour?.company_before_hours)??""):"",
      start1:clock(day[0]?.start_time),end1:clock(day[0]?.end_time),start2:clock(day[1]?.start_time),end2:clock(day[1]?.end_time),
      pause:day.length===1?(day[0].pause_hours??(!day[0].work_time_source&&complete?0.5:"")):"",after:day.length===1?(excelCompany(day[0].company_after_hours,day[0].work_time_source)??(day[0].work_time_source?null:tour?.company_after_hours)??""):"",diet:"",sourceCount:day.length,
      issue:day.length>2?"Mehr als zwei Fahrten – Original-Fahrtenbuch prüfen":day.length&&!complete?"Zeitpaar fehlt":day.some(r=>r.work_time_source===GPS_WORK_SOURCE)?"GPS vorläufig – Zeiten und Diäten prüfen":day.length===1&&day[0].work_time_source===EXCEL_WORK_SOURCE?"Excel Dezember":day.length&&!tour?"AZ Firma manuell bestätigen":day.length?"Vorbelegung prüfen":""};
  });
}
export function monthlyHours(row){
  const first=[row.start1,row.end1],second=[row.start2,row.end2];
  const pairs=[first,second].filter(p=>p.some(filled));
  if(!pairs.length||row.sourceCount>2||row.sourceCount===2&&pairs.length!==2)return {travel:null,company:null,total:null,diet:null};
  const parsed=pairs.map(p=>p.map(mins));
  if(parsed.some(([a,b])=>a===null||b===null||b<a)||parsed.length===2&&parsed[1][0]<parsed[0][1]||!first.every(filled))return {travel:null,company:null,total:null,diet:null};
  const duration=parsed.reduce((s,[a,b])=>s+(b-a)/60,0),pause=hour(row.pause),before=hour(row.before),after=hour(row.after);
  const travel=pause===null||pause>duration?null:duration-pause;
  const company=before===null||after===null?null:before+after;
  return {travel:travel===null?null:round(travel),company:company===null?null:round(company),total:travel===null||company===null?null:round(travel+company),diet:travel===null?null:Math.round(travel*DIET_RATE*1e8)/1e8};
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


// Daily Excel-compatible calculation, never infers missing actual times.
export function tripWorkHours(trip){
 return monthlyHours({sourceCount:1,start1:trip.start_time,end1:trip.end_time,before:excelCompany(trip.company_before_hours,trip.work_time_source),after:excelCompany(trip.company_after_hours,trip.work_time_source),pause:trip.pause_hours});
}
