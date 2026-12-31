import {WEEKDAYS,shiftDate,emptyCell,validatePlan,cellVehicleIds,hasUnresolvedVehicle,findMentionedVehicles,vehicleReferenceCodes} from "./fleet-week.js";
export const DRIVER_FIELDS="id,display_label,position,active,weekly_hours,max_workdays,fixed_days,license_classes,preferred_vehicle_ids,notes";
export const TOUR_FIELDS="id,code,label,active,vehicle_class,trailer_requirement,preferred_vehicle_ids,weekdays,planned_start_time,planned_hours,company_before_hours,company_after_hours,notes";
export const VEHICLE_FIELDS="id,registration_plate,make,model,archived_at,planning_category,tow_support,required_license";
export const LICENSES=["B","BE","C","CE","C1","C1E","E"];
export const TOUR_START_TIMES=Array.from({length:96},(_,i)=>String(Math.floor(i/4)).padStart(2,"0")+":"+String((i%4)*15).padStart(2,"0"));
export const formatPlannedStart=value=>typeof value==="string"?value.slice(0,5):"";
export function licenseMeetsRequirement(driver,requirement){
  const c=new Set(driver?.license_classes||[]);
  if(!requirement)return false;
  if(requirement==="B")return c.has("B")||c.has("BE");
  if(requirement==="BE")return c.has("BE")||c.has("B")&&c.has("E");
  if(requirement==="C1")return ["C1","C1E","C","CE"].some(x=>c.has(x));
  if(requirement==="C1E")return c.has("C1E")||c.has("CE")||(c.has("C1")||c.has("C"))&&c.has("E");
  if(requirement==="C")return c.has("C")||c.has("CE");
  if(requirement==="CE")return c.has("CE")||c.has("C")&&c.has("E");
  return false;
}
export const driverLabel=d=>d.display_label+(d.license_classes?.length?" "+d.license_classes.join(","):"");
export const tourLabel=t=>[t.code,t.label].filter(Boolean).join(" ");
export function routeIds(text,tours){
  const value=String(text||"").trim().replace(/^Start\s+\d{1,2}(?::\d{2})?\s*Uhr\s*/i,"").replace(/^Tour\s+/i,"");
  const m=value.match(/^(?:Teil\s+)?(\d{3}(?:\s*\+\s*\d{3})*)\b/i);
  const codes=m?m[1].match(/\d{3}/g):tours.filter(t=>{const code=String(t.code).toLowerCase(),input=value.toLowerCase();return input===code||input.startsWith(code+" ")||input.startsWith(code+"(");}).map(t=>t.code);
  for(const part of value.matchAll(/\bTeil\s+(\d{3})\b/gi))codes.push(part[1]);
  return tours.filter(t=>codes.includes(t.code)).map(t=>t.id);
}
// The compact surname format matches the existing Excel entries. Preserve group labels.
export function fleetDriverShortName(name){
  const value=String(name||"").trim();
  return /[/&+,]/.test(value)?value:(value.split(/\s+/).pop()||"");
}
export function selectFleetTour(cell,tour,driverName){
  if(!tour)return cell;
  const short=fleetDriverShortName(driverName);
  return {...emptyCell(),text:[tourLabel(tour),short&&!String(tour.label||"").toLowerCase().includes(short.toLowerCase())?short:""].filter(Boolean).join(" "),
    tour_ids:[tour.id],vehicle_id:cell.vehicle_id||null,vehicle_label:cell.vehicle_label||null,trailer_id:cell.trailer_id||null,trailer_label:cell.trailer_label||null};
}
function platePattern(plate){
  // Match a complete registration (with or without the usual spaces/hyphens).
  const normalized=String(plate||"").replace(/[^a-z0-9]/gi,"");
  if(normalized.length<5)return null;
  return new RegExp("(^|[^a-z0-9])("+normalized.split("").join("[\\s-]*")+")(?=$|[^a-z0-9])","i");
}
function mentionedFleetVehicles(text,vehicles){
  const found=new Map(findMentionedVehicles(text,vehicles).map(v=>[v.id,v]));
  for(const v of vehicles)if(!v.archived_at&&platePattern(v.registration_plate)?.test(text))found.set(v.id,v);
  return [...found.values()];
}
export function selectFleetVehicle(cell,vehicle){
  // Replace old single-vehicle shorthand, without erasing combined tour/vehicle notes.
  const refs=vehicleReferenceCodes(cell.text),previous=cell.vehicle_label;
  let text=cell.text;
  if(refs.length===1)text=text.replace(/\(\s*(?:bus\s+)?\d{3}\s*\)/gi,"").trim();
  if(previous){
    text=text.split("("+previous+")").join("").trim();
    const pattern=platePattern(previous);
    if(pattern)text=text.replace(pattern,"$1").replace(/\(\s*\)/g,"").trim();
  }
  return {...cell,text,excel_fill:undefined,vehicle_id:vehicle?.id||null,vehicle_label:vehicle?.registration_plate||null,
    additional_vehicle_ids:(cell.additional_vehicle_ids||[]).filter(id=>id!==vehicle?.id)};
}
export function fleetManualText(cell,text,tours,vehicles){
  if(isAbsenceOrFree(text))return {...emptyCell(),text};
  const found=mentionedFleetVehicles(text,vehicles),old=mentionedFleetVehicles(cell.text,vehicles);
  const suggestion=found.length===1?found[0]:null,oldSuggestion=old.length===1?old[0]:null;
  const keep=oldSuggestion?.id!==cell.vehicle_id;
  return {...cell,excel_fill:undefined,text,tour_ids:routeIds(text,tours),additional_vehicle_ids:found.length>1?found.map(v=>v.id):[],
    vehicle_id:suggestion?.id||(keep?cell.vehicle_id:null),vehicle_label:suggestion?.registration_plate||(keep?cell.vehicle_label:null)};
}
export function fleetCellTourIds(cell,tours){
  return [...new Set([...(cell.tour_ids||[]),...routeIds(cell.text,tours)])];
}
export function fleetDayUsage(document,tours,vehicles){
  return WEEKDAYS.map((day,di)=>{
    const usage={tours:new Map(),vehicles:new Map()};
    for(const col of document?.columns||[]){
      const cell=col.days[di],entry={driverId:col.driver_id,driver:col.label};
      const vehicleIds=new Set([...cellVehicleIds(cell),...mentionedFleetVehicles(cell.text,vehicles).map(v=>v.id)]);
      // Unknown historical vehicle shorthand is still comparable with another identical shorthand.
      for(const code of vehicleReferenceCodes(cell.text)){
        if(!vehicles.some(v=>vehicleIds.has(v.id)&&v.registration_plate?.match(/\d+/)?.[0]===code))vehicleIds.add("code:"+code);
      }
      for(const [map,ids] of [[usage.tours,fleetCellTourIds(cell,tours)],[usage.vehicles,vehicleIds]]){
        for(const id of ids){if(!map.has(id))map.set(id,[]);map.get(id).push(entry);}
      }
    }
    return usage;
  });
}
export function fleetAssignmentConflicts(usage,tours,vehicles){
  return usage.flatMap((day,di)=>["tours","vehicles"].flatMap(type=>[...day[type]].filter(([,entries])=>entries.length>1).map(([id,entries])=>{
    const label=type==="tours"?tourLabel(tours.find(t=>t.id===id)||{code:"Unbekannte Tour"}):id.startsWith("code:")?"Fahrzeugnummer "+id.slice(5):vehicles.find(v=>v.id===id)?.registration_plate||"Unbekanntes Fahrzeug";
    return {type,id,day:WEEKDAYS[di],dayIndex:di,label,entries};
  })));
}
export function licenseEligible(driver,tour,vehicle=null,trailer=null){
  const c=new Set(driver?.license_classes||[]);
  if(vehicle){
    if(!licenseMeetsRequirement(driver,vehicle.required_license))return false;
  }else if(!licenseMeetsRequirement(driver,tour.vehicle_class==="LKW"?"C":"B"))return false;
  if(trailer&&!licenseMeetsRequirement(driver,trailer.required_license))return false;
  if(tour.trailer_requirement==="LKW"&&!licenseMeetsRequirement(driver,"CE")&&!(vehicle&&trailer&&licenseMeetsRequirement(driver,"C1E")))return false;
  if(tour.trailer_requirement==="PKW"&&!licenseMeetsRequirement(driver,"BE"))return false;
  return true;
}
const unavailable={urlaub:"Urlaub",za:"ZA",krank:"Krankenstand",sonstiges:"Sonstiges",angefragt:"Urlaub angefragt"};
const nonWork=new Set(["frei","feiertag","urlaub","za","zeitausgleich","krank","krankenstand","sonstiges","urlaub angefragt","auf abruf","?"]);
const isWork=cell=>!!(cellVehicleIds(cell).length||cell.tour_ids?.length||cell.text.trim()&&!nonWork.has(cell.text.trim().toLowerCase()));
export function isAbsenceOrFree(text){return !String(text||"").trim()||nonWork.has(String(text).trim().toLowerCase());}
const normalizeAbsence=text=>String(text||"").trim().toLowerCase().replace(/^krank$/,"krankenstand").replace(/^zeitausgleich$/,"za");
export function reconcileFleetLeave({document,drivers,leaves,week,resolveConflicts=false}){
  let applied=0;const conflicts=[];
  const names=new Map(drivers.map(d=>[d.id,d.display_label]));
  const calendar=new Map(leaves.filter(l=>unavailable[l.status]).map(l=>[l.employee_name+"|"+l.day,unavailable[l.status]]));
  const next={...document,columns:document.columns.map(col=>({...col,days:col.days.map((cell,di)=>{
    const date=shiftDate(week,di),status=calendar.get(names.get(col.driver_id)+"|"+date);
    if(!status)return cell;
    const value=normalizeAbsence(cell.text);
    if(!isWork(cell)&&["","frei","auf abruf","?"].includes(value)){applied++;return {...emptyCell(),text:status};}
    if(isWork(cell)||(value!=="feiertag"&&value!==normalizeAbsence(status))){
      conflicts.push({driverId:col.driver_id,driver:col.label,date,dayIndex:di,status,text:cell.text,cell});
      if(resolveConflicts){applied++;return {...emptyCell(),text:status};}
    }
    return cell;
  })}))};
  return {document:next,applied,conflicts};
}
export function copyFleetWeekPlan(document){
  return {...document,columns:document.columns.map(col=>({...col,days:col.days.map(cell=>{
    const t=normalizeAbsence(cell.text);
    return !isWork(cell)&&["urlaub","urlaub angefragt","za","krankenstand","sonstiges","feiertag"].includes(t)?emptyCell():{...cell,excel_fill:undefined};
  })}))};
}
export function tourNetHours(t){
  if(t?.planned_hours==null||t.company_before_hours==null||t.company_after_hours==null)return null;
  const result=Number(t.planned_hours)-Number(t.company_before_hours)-Number(t.company_after_hours);
  return Number.isFinite(result)&&result>0?Math.round(result*100)/100:null;
}
export function tourTotalHours(net,before,after){
  if([net,before,after].some(v=>v==null||v===""))return null;
  const numbers=[net,before,after].map(Number),total=numbers.reduce((a,b)=>a+b,0);
  return numbers.every(Number.isFinite)&&numbers[0]>0&&numbers.slice(1).every(n=>n>=0)&&total<=24?Math.round(total*100)/100:null;
}
const hours=t=>t?.planned_hours==null?null:Number(t.planned_hours);
export function createFleetSuggestion({document,drivers,tours,vehicles,leaves,week,holidays=[]}){
  const reconciled=reconcileFleetLeave({document:validatePlan(document),drivers,leaves,week,resolveConflicts:true});
  const plan=JSON.parse(JSON.stringify(reconciled.document));
  const byDriver=new Map(drivers.map(d=>[d.id,d])),byTour=new Map(tours.map(t=>[t.id,t]));
  const activeVehicles=vehicles.filter(v=>!v.archived_at);
  const leave=new Map(leaves.filter(l=>unavailable[l.status]).map(l=>[l.employee_name+"|"+l.day,l.status]));
  const totals=new Map(plan.columns.map(col=>[col.driver_id,{hours:0,days:0,unknown:false}]));
  const warnings=reconciled.conflicts.map(c=>c.driver+" · "+c.date+": "+c.status+" – bisherige Einteilung aufgehoben: "+(c.text||"Fahrzeug")),unassigned=[];let assigned=0,absenceCount=reconciled.applied;
  // Existing work is retained; unknown manual durations prevent overbooking a configured hours limit.
  for(const col of plan.columns)for(let di=0;di<6;di++){
    const cell=col.days[di],d=byDriver.get(col.driver_id),date=shiftDate(week,di);
    if(isWork(cell)){
      const total=totals.get(col.driver_id);total.days++;
      const ids=fleetCellTourIds(cell,tours);
      const h=ids.map(id=>hours(byTour.get(id)));
      if(!h.length||h.some(x=>x===null||!Number.isFinite(x)))total.unknown=true;else total.hours+=h.reduce((a,b)=>a+b,0);
    }
  }
  for(let di=0;di<6;di++){
    if(holidays.includes(di))continue;
    const day=shiftDate(week,di),occupied=new Set(),covered=new Set();
    for(const col of plan.columns){const cell=col.days[di];for(const id of cellVehicleIds(cell))occupied.add(id);for(const v of mentionedFleetVehicles(cell.text,vehicles))occupied.add(v.id);for(const code of vehicleReferenceCodes(cell.text))for(const v of activeVehicles.filter(v=>v.registration_plate?.match(/\d+/)?.[0]===code))occupied.add(v.id);for(const id of fleetCellTourIds(cell,tours))covered.add(id);}
    const unresolved=plan.columns.some(col=>{const cell=col.days[di];return hasUnresolvedVehicle(cell,vehicles)&&(vehicleReferenceCodes(cell.text).some(code=>!activeVehicles.some(v=>v.registration_plate?.match(/\d+/)?.[0]===code))||/\(\s*peugeot\s*\)/i.test(cell.text));});
    if(plan.columns.some(col=>hasUnresolvedVehicle(col.days[di],vehicles)))warnings.push(WEEKDAYS[di]+": Fahrzeugkurzzeichen prüfen; alle erkennbaren möglichen Fahrzeuge wurden reserviert.");
    const displaced=new Set(reconciled.conflicts.filter(c=>c.dayIndex===di).flatMap(c=>fleetCellTourIds(c.cell,tours)));
    for(const c of reconciled.conflicts.filter(c=>c.dayIndex===di&&isWork(c.cell)&&!fleetCellTourIds(c.cell,tours).length))unassigned.push(WEEKDAYS[di]+" · "+c.text+": Aufgehobene manuelle Einteilung bitte neu zuordnen.");
    const jobs=tours.filter(t=>t.active&&((t.weekdays||[]).includes(di)||displaced.has(t.id))&&!covered.has(t.id));
    for(const id of displaced)if(!tours.some(t=>t.id===id&&t.active)&&!covered.has(id))unassigned.push(WEEKDAYS[di]+" · Nicht aktive Tour aus Abwesenheitskonflikt bitte klären.");
    const availability=t=>activeVehicles.filter(v=>v.planning_category===t.vehicle_class&&v.required_license&&!occupied.has(v.id)&&(t.trailer_requirement==="Kein"||v.tow_support===t.trailer_requirement)).length;
    jobs.sort((a,b)=>Number(b.trailer_requirement!=="Kein")-Number(a.trailer_requirement!=="Kein")||availability(a)-availability(b)||String(a.planned_start_time||"99").localeCompare(String(b.planned_start_time||"99"))||String(a.code).localeCompare(String(b.code),"de",{numeric:true}));
    for(const tour of jobs){
      if(unresolved){unassigned.push(WEEKDAYS[di]+" · "+tour.code+": Bestehende Fahrzeugzuordnung zuerst klären.");continue;}
      const duration=hours(tour);
      if(!tour.vehicle_class||!tour.trailer_requirement||duration==null){unassigned.push(WEEKDAYS[di]+" · "+tour.code+": Fahrzeugart, Anhänger oder Dauer fehlt.");continue;}
      const preferred=tour.preferred_vehicle_ids||[];
      let cars=activeVehicles.filter(v=>v.planning_category===tour.vehicle_class&&v.required_license&&!occupied.has(v.id)&&(!preferred.length||preferred.includes(v.id)));
      if(tour.trailer_requirement!=="Kein")cars=cars.filter(v=>v.tow_support===tour.trailer_requirement);
      const trailers=tour.trailer_requirement==="Kein"?[null]:activeVehicles.filter(v=>v.planning_category==="Anhänger "+tour.trailer_requirement&&v.required_license&&!occupied.has(v.id));
      if(!cars.length||!trailers.length){unassigned.push(WEEKDAYS[di]+" · "+tour.code+": Kein passendes freies Fahrzeug/Anhänger mit hinterlegtem Mindestführerschein.");continue;}
      const options=[];
      for(const col of plan.columns){
        const driver=byDriver.get(col.driver_id),used=totals.get(col.driver_id),cell=col.days[di];
        if(!driver?.active||cell.text||cellVehicleIds(cell).length||leave.has(driver.display_label+"|"+day))continue;
        if(driver.weekly_hours==null||driver.max_workdays==null||used.unknown||used.days>=Number(driver.max_workdays)||used.hours+duration>Number(driver.weekly_hours)+1e-8)continue;
        if(driver.fixed_days?.length&&!driver.fixed_days.includes(di))continue;
        for(const vehicle of cars)for(const trailer of trailers){
          if(!licenseEligible(driver,tour,vehicle,trailer))continue;
          const a=preferred.indexOf(vehicle.id),b=(driver.preferred_vehicle_ids||[]).indexOf(vehicle.id);
          const score=(a<0?6:a)*8+(b<0?6:b)*4+used.hours/100+used.days/1000;
          options.push({col,driver,vehicle,trailer,used,score});
        }
      }
      options.sort((a,b)=>a.score-b.score||a.driver.position-b.driver.position||a.driver.display_label.localeCompare(b.driver.display_label,"de"));
      const chosen=options[0];
      if(!chosen){unassigned.push(WEEKDAYS[di]+" · "+tour.code+": Kein verfügbarer Fahrer mit bestätigten Klassen, Tagen und Stunden. Fehlende Stammdaten bzw. Abwesenheit prüfen.");continue;}
      const {col,vehicle,trailer,used}=chosen;
      col.days[di]={text:tourLabel(tour)+" ("+vehicle.registration_plate+")",vehicle_id:vehicle.id,vehicle_label:vehicle.registration_plate,tour_ids:[tour.id],trailer_id:trailer?.id||null,trailer_label:trailer?.registration_plate||null};
      used.days++;used.hours+=duration;occupied.add(vehicle.id);if(trailer)occupied.add(trailer.id);assigned++;
    }
  }
  const scheduled=tours.filter(t=>t.active&&t.weekdays?.length).length;
  const unscheduled=tours.filter(t=>t.active&&!t.weekdays?.length).length;
  if(unscheduled)warnings.push(unscheduled+" aktive Touren ohne regelmäßige Tage; sie werden nicht automatisch vorgeschlagen.");
  const incompleteDrivers=drivers.filter(d=>d.active&&(d.weekly_hours==null||d.max_workdays==null||!d.license_classes?.length)).length;
  if(incompleteDrivers)warnings.push(incompleteDrivers+" aktive Fahrer ohne vollständige Stunden-, Tage- oder Führerscheindaten.");
  const unknownMinimum=activeVehicles.filter(v=>v.planning_category&&!v.required_license).length;
  if(unknownMinimum)warnings.push(unknownMinimum+" Fahrzeuge/Anhänger ohne bestätigten Mindestführerschein; nicht automatisch einteilen.");
  return {document:plan,assigned,absenceCount,scheduled,unassigned,warnings};
}

// Explicit planner edits only: imported/historical entries and untouched calendar
// rows are never silently rewritten. The server verifies the observed row on save.
export function fleetLeaveStatus(text){
  const value=String(text||"").trim().toLowerCase();
  return ({urlaub:"urlaub",za:"za",zeitausgleich:"za",krank:"krank",krankenstand:"krank"})[value]||null;
}
export function fleetLeaveChanges({document,drivers,leaves,week,touched}){
  const rows=new Map(leaves.map(l=>[l.employee_name+"|"+l.day,l]));
  const names=new Map(drivers.map(d=>[d.id,d.display_label]));
  const changes=[];
  for(const col of document?.columns||[])for(const [di,cell] of col.days.entries()){
    if(!touched.has(col.driver_id+"|"+di))continue;
    const name=names.get(col.driver_id);if(!name)continue;
    const day=shiftDate(week,di),old=rows.get(name+"|"+day),status=fleetLeaveStatus(cell.text);
    if(!status&&(!old||!["urlaub","za","krank"].includes(old.status)))continue;
    const assigned=status==="urlaub"||status==="za";
    if(old?.status===status&&Boolean(old?.assigned_by_planning)===assigned)continue;
    changes.push({driver_id:col.driver_id,day,employee_name:name,status,assigned_by_planning:assigned,expected_status:old?.status??null,expected_assigned:old?.assigned_by_planning??null});
  }
  return changes;
}
export function projectFleetLeaves(leaves,changes){
  const rows=new Map(leaves.map(l=>[l.employee_name+"|"+l.day,l]));
  for(const c of changes){const key=c.employee_name+"|"+c.day;if(c.status)rows.set(key,{day:c.day,employee_name:c.employee_name,status:c.status,assigned_by_planning:c.assigned_by_planning});else rows.delete(key);}
  return [...rows.values()];
}
export function fleetStartLabel(cell,tours){
  const ids=fleetCellTourIds(cell,tours);
  const selected=ids.map(id=>tours.find(t=>t.id===id)).filter(Boolean);
  if(!selected.length)return "";
  return selected.map(t=>(selected.length>1?t.code+": ":"")+(formatPlannedStart(t.planned_start_time)||"offen")).join(" · ");
}
export function outstandingFleetTours(usage,tours,holidays=[]){
  return WEEKDAYS.flatMap((day,di)=>holidays.includes(di)?[]:tours.filter(t=>t.active&&t.weekdays?.includes(di)&&!usage[di]?.tours.has(t.id)).map(t=>({day,dayIndex:di,tour:t})));
}

// Preserve recorded absences when calculating a suggestion.
export function fleetSuggestionLeaves(leaves,changes){
  const rows=new Map(leaves.map(l=>[l.employee_name+"|"+l.day,l]));
  for(const c of changes)if(c.status&&!rows.has(c.employee_name+"|"+c.day))rows.set(c.employee_name+"|"+c.day,{day:c.day,employee_name:c.employee_name,status:c.status,assigned_by_planning:c.assigned_by_planning});
  return [...rows.values()];
}

