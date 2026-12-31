export const GPS_WORK_SOURCE="texroute_gps";
export const TRIP_FIELDS="id,driver_id,trip_date,vehicle_id,vehicle_label,route,start_time,end_time,km_start,km_end,notes,company_before_hours,company_after_hours,pause_hours,work_time_source,archived_at,updated_at";
export function monthBounds(month){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error("Bitte einen gültigen Monat auswählen.");
  const [y,m]=month.split("-").map(Number);
  return [month+"-01",m===12?(y+1)+"-01-01":y+"-"+String(m+1).padStart(2,"0")+"-01"];
}
export function daysOfMonth(month){
  const [start,end]=monthBounds(month),days=[];
  const date=new Date(start+"T12:00:00Z");
  while(date.toISOString().slice(0,10)<end){days.push(date.toISOString().slice(0,10));date.setUTCDate(date.getUTCDate()+1);}
  return days;
}
export function kmDiff(row){return row.km_start==null||row.km_start===""||row.km_end==null||row.km_end===""?null:Number(row.km_end)-Number(row.km_start);}
const km=v=>{if(v==null||v==="")return null;if(!/^\d+$/.test(String(v))||Number(v)>9999999)throw Error("Kilometerstand: Bitte ganze, nicht negative Kilometer eingeben.");return Number(v);};
const hours=v=>{if(v==null||v==="")return null;const n=Number(v);if(!Number.isFinite(n)||n<0||n>24)throw Error("Arbeits- und Pausenstunden: 0 bis 24 eingeben.");return n;};
const time=v=>{if(!v)return null;const t=String(v).slice(0,5);if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))throw Error("Bitte gültige Uhrzeiten eingeben.");return t;};
export function tripPayload(draft,driver,month,vehicles){
  if(!driver)throw Error("Bitte Fahrer auswählen.");
  if(!daysOfMonth(month).includes(draft.trip_date))throw Error("Das Datum muss im ausgewählten Monat liegen.");
  const vehicle=vehicles.find(v=>v.id===draft.vehicle_id);
  if(draft.vehicle_id&&(!vehicle||(!draft.id&&vehicle.archived_at)))throw Error("Bitte ein Fahrzeug auswählen.");
  const route=String(draft.route||"").trim(),notes=String(draft.notes||"").trim();
  if(!route||route.length>250)throw Error("Bitte Tour oder Fahrtzweck (max. 250 Zeichen) eingeben.");
  if(notes.length>500)throw Error("Bemerkung: maximal 500 Zeichen.");
  const ks=km(draft.km_start),ke=km(draft.km_end);
  if(ks!=null&&ke!=null&&ke<ks)throw Error("Kilometerstand Ende darf nicht kleiner als Start sein.");
  const before=hours(draft.company_before_hours),after=hours(draft.company_after_hours),pause=hours(draft.pause_hours);
  const changed=Boolean(draft.id)&&[["company_before_hours",before],["company_after_hours",after],["pause_hours",pause]].some(([k,v])=>v!==(draft.original_work_time?.[k]??null));
  const gps=draft.work_time_source===GPS_WORK_SOURCE;
  const start=time(draft.start_time),end=time(draft.end_time);
  if(gps&&draft.gps_verified&&(!start||!end||end<start))throw Error("Für die Bestätigung bitte beide gültigen Uhrzeiten eingeben.");
  const source=gps?(draft.gps_verified?"manual":GPS_WORK_SOURCE):changed||(!draft.id&&[before,after,pause].some(v=>v!==null))?"manual":draft.work_time_source??null;
  return {company_before_hours:before,company_after_hours:after,pause_hours:pause,work_time_source:source,driver_id:driver,trip_date:draft.trip_date,vehicle_id:vehicle?.id??null,vehicle_label:vehicle?(draft.id&&draft.vehicle_id===draft.original_vehicle_id?draft.vehicle_label:vehicle.registration_plate):null,route,start_time:start,end_time:end,km_start:ks,km_end:ke,notes:notes||null};
}
export function printRows(month,rows,blank=false){
  if(blank)return daysOfMonth(month).map(trip_date=>({trip_date}));
  return [...rows].sort((a,b)=>a.trip_date.localeCompare(b.trip_date)||String(a.start_time||"").localeCompare(String(b.start_time||"")));
}

