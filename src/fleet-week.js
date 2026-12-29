export const WEEKDAYS = ["Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag"];
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function localDateString(date = new Date()) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
export function shiftDate(iso,days) {
  if(!datePattern.test(iso)) throw new Error("Ungültiges Datum.");
  const date=new Date(iso+"T12:00:00Z");
  if(Number.isNaN(date.getTime()) || date.toISOString().slice(0,10)!==iso)throw new Error("Ungültiges Datum.");
  date.setUTCDate(date.getUTCDate()+days);
  return date.toISOString().slice(0,10);
}
export function monday(iso = localDateString()) {
  const valid=shiftDate(iso,0), day=new Date(valid+"T12:00:00Z").getUTCDay();
  return shiftDate(valid,-((day+6)%7));
}
export function formatDate(iso) {return iso.split("-").reverse().join(".");}
export function calendarWeek(iso) {
  const t=new Date(shiftDate(monday(iso),3)+"T12:00:00Z");
  const year=t.getUTCFullYear(), jan4=monday(year+"-01-04");
  return {year,week:1+Math.round((new Date(monday(iso)+"T12:00:00Z")-new Date(jan4+"T12:00:00Z"))/(7*86400000))};
}
export function weekTitle(iso) {
  const {year,week}=calendarWeek(iso);
  return "KW "+week+" / "+year+" · "+formatDate(iso)+" – "+formatDate(shiftDate(iso,6));
}
export function emptyCell(){return {text:"",vehicle_id:null,vehicle_label:null};}
export function emptyColumn(driver){return {driver_id:driver.id,label:driver.display_label+(driver.license_classes?.length?" "+driver.license_classes.join(","):""),days:WEEKDAYS.map(emptyCell)};}
export function emptyPlan(drivers=[]){return {version:1,columns:drivers.filter(x=>x.active!==false).map(emptyColumn)};}
export function validatePlan(doc) {
  if(!doc||doc.version!==1||!Array.isArray(doc.columns)||doc.columns.length>80)throw new Error("Ungültiger Wochenplan.");
  const seen=new Set();
  for(const col of doc.columns){
    if(!uuidPattern.test(col.driver_id||"")||seen.has(col.driver_id)||typeof col.label!=="string"||!col.label.trim()||col.label.length>150||!Array.isArray(col.days)||col.days.length!==WEEKDAYS.length)throw new Error("Ungültige Fahrerspalte.");
    seen.add(col.driver_id);
    if(col.excel_group!==undefined&&(!Number.isInteger(col.excel_group)||col.excel_group<0||col.excel_group>79))throw new Error("Ungültige Excel-Gruppe.");
    if(col.excel_column!==undefined&&(!Number.isInteger(col.excel_column)||col.excel_column<0||col.excel_column>3))throw new Error("Ungültige Excel-Spalte.");
    for(const cell of col.days){
      if(!cell||typeof cell.text!=="string"||cell.text.length>350||!(cell.vehicle_id===null||uuidPattern.test(cell.vehicle_id||""))||!(cell.vehicle_label===null||(typeof cell.vehicle_label==="string"&&cell.vehicle_label.length<=80))||Boolean(cell.vehicle_id)!==Boolean(cell.vehicle_label))throw new Error("Ungültige Tourenzelle.");
      if(cell.additional_vehicle_ids!==undefined&&(!Array.isArray(cell.additional_vehicle_ids)||!cell.additional_vehicle_ids.every(id=>uuidPattern.test(id))||new Set(cell.additional_vehicle_ids).size!==cell.additional_vehicle_ids.length))throw new Error("Ungültige zusätzliche Fahrzeugzuordnung.");
      if(cell.tour_ids!==undefined&&(!Array.isArray(cell.tour_ids)||!cell.tour_ids.every(id=>uuidPattern.test(id))||new Set(cell.tour_ids).size!==cell.tour_ids.length))throw new Error("Ungültige Tourenzuordnung.");
      if((cell.trailer_id!=null&&!uuidPattern.test(cell.trailer_id))||Boolean(cell.trailer_id)!==Boolean(cell.trailer_label)||(cell.trailer_label!=null&&(typeof cell.trailer_label!=="string"||cell.trailer_label.length>80)))throw new Error("Ungültige Anhängerzuordnung.");
    }
  }
  return doc;
}
// Palette from the supplied weekly Excel templates. Keep the same status colors on screen and PDF.
export const FLEET_EXCEL_COLORS={header:"#C6E0B4",linzHeader:"#FFC000",weekday:"#EDEDED",normal:"#FFFFFF",free:"#92D050",linzFree:"#70AD47",vacation:"#FFFF00",sick:"#FFC000",holiday:"#00B0F0",onCall:"#FF0000",extra:"#ED7D31",requested:"#FFF2CC",other:"#E7E6E6",conflict:"#FECACA"};
export const fleetHeaderFill=label=>/\/\s*linz\b/i.test(String(label||""))?FLEET_EXCEL_COLORS.linzHeader:FLEET_EXCEL_COLORS.header;
export function fleetCellFill(cell,label="",conflict=false){
  const c=FLEET_EXCEL_COLORS;
  if(conflict)return c.conflict;
  const t=String(cell?.text||"").trim().toLowerCase();
  if(["frei","za","zeitausgleich"].includes(t))return /\/\s*linz\b/i.test(label)?c.linzFree:c.free;
  if(t==="urlaub")return c.vacation;
  if(t==="urlaub angefragt")return c.requested;
  if(["krank","krankenstand"].includes(t))return c.sick;
  if(t==="feiertag")return c.holiday;
  if(t==="auf abruf")return c.onCall;
  if(/^extra\b/.test(t))return c.extra;
  if(t==="sonstiges")return c.other;
  // Three bare tour numbers had manual red/green fills in the source workbook.
  if(/^\d{3}$/.test(t)&&[c.free,c.onCall].includes(cell?.excel_fill))return cell.excel_fill;
  return c.normal;
}
export function blocks(columns, size=4){
  const result=[],rest=[],groups=new Map();
  for(const col of columns){
    if(Number.isInteger(col?.excel_group)&&col.excel_group>=0){
      if(!groups.has(col.excel_group))groups.set(col.excel_group,[]);
      groups.get(col.excel_group).push(col);
    }else rest.push(col);
  }
  for(const index of [...groups.keys()].sort((a,b)=>a-b)){
    const group=groups.get(index).sort((a,b)=>(a.excel_column??size)-(b.excel_column??size));
    for(let i=0;i<group.length;i+=size)result.push(group.slice(i,i+size));
  }
  for(let i=0;i<rest.length;i+=size)result.push(rest.slice(i,i+size));
  return result;
}
export function dayTone(text){
  const value=String(text||"").trim().toLowerCase();
  if(["frei","feiertag","urlaub","krank","krankenstand","za","sonstiges","urlaub angefragt"].includes(value))return "absence";
  if(value==="auf abruf"||value==="?")return "attention";
  return "normal";
}
export function assignmentText(cell) {
  const text=cell.text.trim();
  const number=cell.vehicle_label?.match(/\d+/)?.[0];
  const shorthand=text.match(/\(\s*(?:bus\s+)?(\d{3})\s*\)/i)?.[1];
  const hasVehicle=cell.vehicle_label&&((number&&number===shorthand)||text.toLowerCase().includes(cell.vehicle_label.toLowerCase()));
  return [text,cell.vehicle_label&&!hasVehicle?"Fzg: "+cell.vehicle_label:null,cell.trailer_label?"Anhänger: "+cell.trailer_label:null].filter(Boolean).join("\n");
}
export function vehicleReferenceCodes(text){
  return [...new Set([...String(text||"").matchAll(/\(([^()]*)\)/g)].flatMap(m=>[...m[1].matchAll(/\b(\d{3})\b/g)].map(n=>n[1])))];
}
export function findMentionedVehicles(text,vehicles){
  return vehicleReferenceCodes(text).flatMap(code=>{
    const matches=vehicles.filter(v=>!v.archived_at&&v.registration_plate.match(/\d+/)?.[0]===code);
    return matches.length===1?matches:[];
  });
}
export function findVehicle(text,vehicles){
  const codes=vehicleReferenceCodes(text),matches=findMentionedVehicles(text,vehicles);
  return codes.length===1&&matches.length===1?matches[0]:null;
}
export function cellVehicleIds(cell){return [...new Set([cell.vehicle_id,cell.trailer_id,...(cell.additional_vehicle_ids||[])].filter(Boolean))];}
export function hasUnresolvedVehicle(cell,vehicles){
  const ids=new Set(cellVehicleIds(cell)),linked=vehicles.filter(v=>ids.has(v.id));
  const codes=vehicleReferenceCodes(cell.text);
  if(codes.some(code=>!linked.some(v=>v.registration_plate.match(/\d+/)?.[0]===code)))return true;
  return /\(\s*peugeot\s*\)/i.test(cell.text)&&!linked.some(v=>String(v.make||"").toLowerCase()==="peugeot");
}
export function vehicleConflicts(plan,vehicles=[]){
  const result=[];
  for(let day=0;day<WEEKDAYS.length;day++){
    const assignments=new Map();
    for(const col of plan.columns){
      const cell=col.days[day];for(const id of cellVehicleIds(cell)){const label=id===cell.vehicle_id?cell.vehicle_label:id===cell.trailer_id?cell.trailer_label:vehicles.find(v=>v.id===id)?.registration_plate||"Zusatzfahrzeug";
      if(!assignments.has(id))assignments.set(id,{label,drivers:[]});
      assignments.get(id).drivers.push(col.label);}
    }
    for(const {label,drivers} of assignments.values())if(drivers.length>1)result.push({day:WEEKDAYS[day],vehicle:label,drivers});
  }
  return result;
}
