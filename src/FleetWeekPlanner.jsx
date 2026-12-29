import React,{useEffect,useMemo,useRef,useState} from "react";
import {CalendarDays,ChevronLeft,ChevronRight,Copy,Download,MessageCircle,Plus,RefreshCw,Save,X} from "lucide-react";
import {DRIVER_FIELDS,TOUR_FIELDS,VEHICLE_FIELDS,createFleetSuggestion,tourLabel,reconcileFleetLeave,copyFleetWeekPlan,isAbsenceOrFree,selectFleetTour,selectFleetVehicle,fleetManualText,fleetCellTourIds,fleetDayUsage,fleetAssignmentConflicts,formatPlannedStart,licenseMeetsRequirement,fleetLeaveStatus,fleetLeaveChanges,projectFleetLeaves,fleetSuggestionLeaves,fleetStartLabel,outstandingFleetTours} from "./fleet-planning.js";
import {austrianHoliday} from "./personnel-leave.js";
import {jsPDF} from "jspdf";
import {WEEKDAYS,monday,shiftDate,formatDate,weekTitle,emptyPlan,emptyColumn,validatePlan,blocks,FLEET_EXCEL_COLORS,fleetHeaderFill,fleetCellFill,assignmentText,hasUnresolvedVehicle} from "./fleet-week.js";
const button="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold disabled:opacity-50";
const primary="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50";
const input="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none";
const planFields="week_start,document,updated_at";
const blankSlots=group=>Array.from({length:Math.max(0,4-group.length)},(_,i)=>i);

function pdfPlan(week,plan,tours){
  const pdf=new jsPDF({orientation:"landscape",unit:"mm",format:"a4"});
  const margin=10, pageWidth=pdf.internal.pageSize.getWidth(), pageHeight=pdf.internal.pageSize.getHeight();
  const dayWidth=32, colWidth=(pageWidth-2*margin-dayWidth)/4;
  let y=0;
  const palette=FLEET_EXCEL_COLORS;
  const fill=hex=>pdf.setFillColor(...[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)));
  function heading(){
    pdf.setTextColor(0,0,0);pdf.setFont("helvetica","bold");pdf.setFontSize(15);
    fill(palette.header);pdf.rect(margin,6,pageWidth-2*margin,10,"F");
    pdf.text("DieTex · Toureneinteilung",margin+2,13);
    pdf.setFontSize(10);pdf.text(weekTitle(week),margin,23);
    y=28;
  }
  heading();
  for(const group of blocks(plan.columns)){
    pdf.setFontSize(9);pdf.setFont("helvetica","bold");
    const header=group.map(col=>pdf.splitTextToSize(col.label,colWidth-4));
    const headHeight=Math.max(11,...header.map(lines=>lines.length*4+4));
    const rows=WEEKDAYS.map((day,index)=>{
      const cells=group.map(col=>pdf.splitTextToSize([assignmentText(col.days[index]),fleetStartLabel(col.days[index],tours)?"Abfahrt (Stamm): "+fleetStartLabel(col.days[index],tours):null].filter(Boolean).join("\n"),colWidth-4));
      return {day,cells,height:Math.max(13,...cells.map(lines=>lines.length*4+4))};
    });
    const h=headHeight+rows.reduce((total,row)=>total+row.height,0)+5;
    if(y+h>pageHeight-margin && y>28){pdf.addPage();heading();}
    function drawTableHeader(){
      pdf.setDrawColor(0);pdf.setLineWidth(0.15);fill(palette.header);
      pdf.rect(margin,y,dayWidth,headHeight,"FD");
      pdf.setFontSize(9);pdf.setFont("helvetica","bold");pdf.text("Tag",margin+2,y+5);
      group.forEach((col,i)=>{const x=margin+dayWidth+i*colWidth;fill(fleetHeaderFill(col.label));pdf.rect(x,y,colWidth,headHeight,"FD");pdf.text(header[i],x+colWidth/2,y+5,{align:"center"});});
      fill(palette.normal);blankSlots(group).forEach(i=>pdf.rect(margin+dayWidth+(group.length+i)*colWidth,y,colWidth,headHeight,"FD"));
      y+=headHeight;
    }
    drawTableHeader();
    for(const [index,row] of rows.entries()){
      if(y+row.height>pageHeight-margin){pdf.addPage();heading();drawTableHeader();}
      fill(palette.weekday);pdf.rect(margin,y,dayWidth,row.height,"FD");
      pdf.setFont("helvetica","bold");pdf.text(row.day,margin+2,y+5);
      pdf.setFontSize(8);pdf.setFont("helvetica","normal");pdf.text(formatDate(shiftDate(week,index)),margin+2,y+9.5);
      pdf.setFontSize(9);pdf.setFont("helvetica","bold");
      group.forEach((col,i)=>{
        const x=margin+dayWidth+i*colWidth;
        fill(fleetCellFill(col.days[index],col.label));
        pdf.rect(x,y,colWidth,row.height,"FD");if(row.cells[i].length)pdf.text(row.cells[i],x+colWidth/2,y+5,{align:"center"});
      });
      fill(palette.normal);blankSlots(group).forEach(i=>pdf.rect(margin+dayWidth+(group.length+i)*colWidth,y,colWidth,row.height,"FD"));
      y+=row.height;
    }
    y+=5;
  }
  for(let page=1;page<=pdf.getNumberOfPages();page++){pdf.setPage(page);pdf.setFontSize(8);pdf.setTextColor(100,116,139);pdf.text("Seite "+page+" / "+pdf.getNumberOfPages(),pageWidth-margin,pageHeight-5,{align:"right"});}
  return pdf;
}

function FleetCellChoices({cell,dayIndex,col,driver,tours,vehicles,dayUsage,busy,onChange,onClose}){
  const day=WEEKDAYS[dayIndex],ids=fleetCellTourIds(cell,tours),chosen=ids.length===1?ids[0]:"";
  const currentTour=tours.find(t=>t.id===chosen);
  const preferred=currentTour?.preferred_vehicle_ids||[];
  const otherNames=(map,id)=>(map.get(id)||[]).filter(e=>e.driverId!==col.driver_id).map(e=>e.driver);
  const suffix=(map,id)=>{const names=otherNames(map,id);return names.length?" · ⚠ belegt: "+names.join(", "):"";};
  const active=tours.filter(t=>t.active),today=active.filter(t=>t.weekdays?.includes(dayIndex)),others=active.filter(t=>!t.weekdays?.includes(dayIndex));
  const history=tours.filter(t=>!t.active&&ids.includes(t.id));
  const order=(a,b)=>{const x=preferred.indexOf(a.id),y=preferred.indexOf(b.id);return (x<0?99:x)-(y<0?99:y)||a.registration_plate.localeCompare(b.registration_plate,"de",{numeric:true});};
  const cars=vehicles.filter(v=>!v.archived_at&&!v.planning_category?.startsWith("Anhänger")).sort(order);
  const trailers=vehicles.filter(v=>!v.archived_at&&v.planning_category?.startsWith("Anhänger"));
  const tourOption=t=><option key={t.id} value={t.id}>{tourLabel(t)+(t.planned_start_time?" · "+formatPlannedStart(t.planned_start_time):"")+suffix(dayUsage.tours,t.id)}</option>;
  const vehicleOption=v=><option key={v.id} value={v.id}>{v.registration_plate}{v.make?" · "+v.make:""}{preferred.includes(v.id)?" · bevorzugt":""}{v.required_license?(licenseMeetsRequirement(driver,v.required_license)?" · FS "+v.required_license:" · ⚠ FS "+v.required_license+" fehlt"):" · ⚠ FS offen"}{suffix(dayUsage.vehicles,v.id)}</option>;
  const disabledVehicle=busy||Boolean(cell.text.trim()&&isAbsenceOrFree(cell.text));
  return <div className="mt-1 grid gap-2 rounded-md border border-slate-400 bg-white p-2 text-left text-xs" onKeyDown={event=>{if(event.key==="Escape"){event.stopPropagation();onClose();}}}>
    <label className="font-bold">Abwesenheit<select aria-label={"Abwesenheit "+day+" "+col.label} className={input+" mt-1 min-w-0"} value={fleetLeaveStatus(cell.text)||""} disabled={busy} onChange={e=>{if(e.target.value)onChange("absence",e.target.value);}}><option value="">Abwesenheit auswählen</option><option value="urlaub">Urlaub</option><option value="za">ZA</option><option value="krank">Krank</option><option value="frei">Frei</option></select></label>
    <label className="font-bold">Tour<select aria-label={"Tour "+day+" "+col.label} value={chosen} disabled={busy} onChange={e=>{if(e.target.value)onChange("tour",e.target.value);}} className={input+" mt-1 min-w-0"}>
      <option value="" disabled>{ids.length>1?"Mehrere Touren – ersetzen":"Tour auswählen"}</option>
      {today.length>0&&<optgroup label={day+"stouren"}>{today.map(tourOption)}</optgroup>}
      {others.length>0&&<optgroup label="Weitere Touren">{others.map(tourOption)}</optgroup>}
      {history.length>0&&<optgroup label="Historische Tour">{history.map(tourOption)}</optgroup>}
    </select></label>
    <label className="font-bold">Fahrzeug<select aria-label={"Fahrzeug "+day+" "+col.label} value={cell.vehicle_id||""} disabled={disabledVehicle} onChange={e=>onChange("vehicle",e.target.value)} className={input+" mt-1 min-w-0"}>
      <option value="">– Kein Fahrzeug –</option>
      {cell.vehicle_id&&!cars.some(v=>v.id===cell.vehicle_id)&&<option value={cell.vehicle_id}>{cell.vehicle_label} (historisch)</option>}
      {cars.map(vehicleOption)}
    </select></label>
    <label className="font-bold">Anhänger<select aria-label={"Anhänger "+day+" "+col.label} value={cell.trailer_id||""} disabled={disabledVehicle} onChange={e=>onChange("trailer",e.target.value)} className={input+" mt-1 min-w-0"}>
      <option value="">– Kein Anhänger –</option>
      {cell.trailer_id&&!trailers.some(v=>v.id===cell.trailer_id)&&<option value={cell.trailer_id}>{cell.trailer_label} (historisch)</option>}
      {trailers.map(vehicleOption)}
    </select></label>
    <button type="button" className="rounded-md bg-blue-700 px-3 py-2 font-bold text-white" onClick={onClose}>Fertig</button>
  </div>;
}

export default function FleetWeekPlanner({client,onDirtyChange,onNavigate}){
  const [week,setWeek]=useState(()=>monday());
  const [state,setState]=useState("loading");
  const [canEdit,setCanEdit]=useState(false);
  const [drivers,setDrivers]=useState([]);
  const [vehicles,setVehicles]=useState([]);
  const [tours,setTours]=useState([]),[leaves,setLeaves]=useState([]),[suggestion,setSuggestion]=useState(null);
  const [document,setDocument]=useState(null);
  const [savedVersion,setSavedVersion]=useState(null);
  const [dirty,setDirty]=useState(false);
  const [busy,setBusy]=useState(false);
  const [revision,setRevision]=useState(0);
  const [message,setMessage]=useState(null);
  const [addDriver,setAddDriver]=useState(false);
  const [selectDriver,setSelectDriver]=useState("");
  const [newName,setNewName]=useState("");
  const [editingCell,setEditingCell]=useState(null);
  const busyRef=useRef(false);
  const [touched,setTouched]=useState(()=>new Set());
  useEffect(()=>{if(onDirtyChange)onDirtyChange(dirty||addDriver);return()=>{if(onDirtyChange)onDirtyChange(false);};},[dirty,addDriver,onDirtyChange]);
  useEffect(()=>{if(!dirty&&!addDriver)return;const warn=e=>{e.preventDefault();e.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[dirty,addDriver]);
  useEffect(()=>{
    let active=true;setState("loading");setMessage(null);setSuggestion(null);setDocument(null);setDirty(false);setAddDriver(false);setEditingCell(null);setSavedVersion(null);setTouched(new Set());
    (async()=>{
      try{
        const {data:sessionData,error:sessionError}=await client.auth.getSession();
        if(sessionError)throw sessionError;
        const id=sessionData.session?.user?.id;
        if(!id){if(active)setState("denied");return;}
        const {data:permission,error:pError}=await client.from("fleet_viewers").select("user_id").eq("user_id",id).maybeSingle();
        if(pError)throw pError;if(!permission){if(active)setState("denied");return;}
        const [p,d,v,w,t,l]=await Promise.all([
          client.from("fleet_editors").select("user_id").eq("user_id",id).maybeSingle(),
          client.from("fleet_drivers").select(DRIVER_FIELDS).order("position").order("display_label"),
          client.from("fleet_vehicles").select(VEHICLE_FIELDS).order("registration_plate").limit(1000),
          client.from("fleet_week_plans").select(planFields).eq("week_start",week).maybeSingle(),
          client.from("fleet_tours").select(TOUR_FIELDS).order("code"),
          client.from("fleet_driver_leave_days").select("day,employee_name,status,assigned_by_planning").gte("day",week).lte("day",shiftDate(week,5))
        ]);
        if(p.error||d.error||v.error||w.error||t.error||(p.data&&l.error))throw p.error||d.error||v.error||w.error||t.error||l.error;
        const source=validatePlan(w.data?w.data.document:emptyPlan(d.data||[]));
        const applied=reconcileFleetLeave({document:source,drivers:d.data||[],leaves:l.data||[],week});
        const doc=applied.document;
        if(active){setCanEdit(Boolean(p.data));setDrivers(d.data||[]);setVehicles(v.data||[]);setTours(t.data||[]);setLeaves(l.data||[]);setDocument(doc);setDirty(Boolean(p.data&&applied.applied));setSavedVersion(w.data?.updated_at||null);setState("ready");}
      }catch{if(active)setState("error");}
    })();
    return()=>{active=false;};
  },[client,week,revision]);
  const activeVehicles=useMemo(()=>vehicles.filter(v=>!v.archived_at),[vehicles]);
  const availableDrivers=useMemo(()=>drivers.filter(driver=>driver.active&&!document?.columns.some(col=>col.driver_id===driver.id)),[drivers,document]);
  const dayUsage=useMemo(()=>fleetDayUsage(document,tours,vehicles),[document,tours,vehicles]);
  const conflicts=useMemo(()=>fleetAssignmentConflicts(dayUsage,tours,vehicles),[dayUsage,tours,vehicles]);
  const conflictMap=useMemo(()=>{const map=new Map();for(const conflict of conflicts)for(const entry of conflict.entries){const key=entry.driverId+"|"+conflict.dayIndex;if(!map.has(key))map.set(key,[]);map.get(key).push(conflict);}return map;},[conflicts]);
  const changes=useMemo(()=>fleetLeaveChanges({document,drivers,leaves,week,touched}),[document,drivers,leaves,week,touched]);
  const projectedLeaves=useMemo(()=>projectFleetLeaves(leaves,changes),[leaves,changes]);
  const openTours=useMemo(()=>outstandingFleetTours(dayUsage,tours,WEEKDAYS.map((_,i)=>i).filter(i=>austrianHoliday(shiftDate(week,i)))),[dayUsage,tours,week]);
  const absenceCheck=useMemo(()=>document?reconcileFleetLeave({document,drivers,leaves:projectedLeaves,week}):{conflicts:[],applied:0},[document,drivers,projectedLeaves,week]);
  const absenceConflicts=absenceCheck.conflicts;
  const absenceConflictMap=useMemo(()=>new Map(absenceConflicts.map(c=>[c.driverId+"|"+c.dayIndex,c])),[absenceConflicts]);
  const unmatched=useMemo(()=>document?document.columns.reduce((total,col)=>total+col.days.filter(cell=>hasUnresolvedVehicle(cell,vehicles)).length,0):0,[document,vehicles]);
  const start=()=>{if(busyRef.current)return false;busyRef.current=true;setBusy(true);setMessage(null);return true;};
  const finish=()=>{busyRef.current=false;setBusy(false);};
  const mark=mutator=>{setSuggestion(null);setDocument(previous=>mutator(previous));setDirty(true);};
  const switchWeek=value=>{if(!value||busyRef.current)return;let next;try{next=monday(value);}catch{return;}if(next===week)return;if((dirty||addDriver)&&!window.confirm("Ungespeicherte Eingaben verwerfen?"))return;setWeek(next);};
  function cellUpdate(driverId,day,key,value){
    if(["tour","text","absence"].includes(key))setTouched(prev=>new Set([...prev,driverId+"|"+day]));
    mark(previous=>({...previous,columns:previous.columns.map(col=>col.driver_id!==driverId?col:{...col,days:col.days.map((cell,index)=>{
      if(index!==day)return cell;
      if(key==="absence")return fleetManualText(cell,({urlaub:"Urlaub",za:"ZA",krank:"Krank",frei:"frei"})[value]||"",tours,activeVehicles);
      if(key==="trailer"){const trailer=activeVehicles.find(v=>v.id===value);return {...cell,trailer_id:trailer?.id||null,trailer_label:trailer?.registration_plate||null};}
      if(key==="tour")return selectFleetTour(cell,tours.find(t=>t.id===value),drivers.find(d=>d.id===driverId)?.display_label||col.label);
      if(key==="vehicle")return selectFleetVehicle(cell,activeVehicles.find(v=>v.id===value));
      return fleetManualText(cell,value,tours,activeVehicles);
    })})}));
  }
  function removeDriver(col){if(!canEdit||busy)return;if(col.days.some(c=>c.text||c.vehicle_id)&&!window.confirm("Fahrerspalte aus dieser Woche entfernen?"))return;mark(doc=>({...doc,columns:doc.columns.filter(c=>c.driver_id!==col.driver_id)}));}
  async function addColumn(event){
    event.preventDefault();if(!canEdit||!start())return;
    try{
      let driver=drivers.find(d=>d.id===selectDriver);
      if(!driver){
        const label=newName.trim();if(!label||label.length>150){setMessage({error:true,text:"Bitte einen gültigen Fahrernamen eingeben."});return;}
        const existing=drivers.find(d=>d.display_label.toLowerCase()===label.toLowerCase());
        if(existing){driver=existing;}else{
          const {data,error}=await client.from("fleet_drivers").insert({display_label:label,position:Math.max(0,...drivers.map(d=>d.position))+1}).select(DRIVER_FIELDS).single();
          if(error||!data){setMessage({error:true,text:"Fahrer konnte nicht hinzugefügt werden. Bitte Namen und Zugriff prüfen."});return;}
          driver=data;setDrivers(prev=>[...prev,data]);
        }
      }
      if(document.columns.some(c=>c.driver_id===driver.id)){setMessage({error:true,text:"Fahrer ist bereits in dieser Woche vorhanden."});return;}
      if(document.columns.length>=80){setMessage({error:true,text:"Maximal 80 Fahrerspalten."});return;}
      mark(doc=>reconcileFleetLeave({document:{...doc,columns:[...doc.columns,emptyColumn(driver)]},drivers:[...drivers,driver],leaves,week}).document);setAddDriver(false);setSelectDriver("");setNewName("");
    }catch{setMessage({error:true,text:"Verbindung unterbrochen."});}finally{finish();}
  }
  async function generateSuggestion(){
    if(!canEdit||!document||!start())return;
    try{
      const {data:latest,error}=await client.from("fleet_driver_leave_days").select("day,employee_name,status,assigned_by_planning").gte("day",week).lte("day",shiftDate(week,5));
      if(error)throw error;
      setLeaves(latest||[]);
      const result=createFleetSuggestion({document,drivers,tours,vehicles,leaves:fleetSuggestionLeaves(latest||[],changes),week,holidays:WEEKDAYS.map((_,i)=>i).filter(i=>austrianHoliday(shiftDate(week,i)))});
      setEditingCell(null);setSuggestion(result);
      if(result.assigned||result.absenceCount){setDocument(result.document);setDirty(true);
        setTouched(prev=>new Set([...prev].filter(key=>{const [id,day]=key.split("|");const col=result.document.columns.find(c=>c.driver_id===id);const name=drivers.find(d=>d.id===id)?.display_label;return !latest?.some(l=>l.employee_name===name&&l.day===shiftDate(week,Number(day))&&fleetLeaveStatus(col?.days[Number(day)]?.text)===l.status); })));}
      setMessage({error:false,text:result.scheduled?result.assigned+" Touren vorgeschlagen, "+result.absenceCount+" Abwesenheiten übernommen. Bitte prüfen und speichern.":"Noch keine regelmäßigen Tourentage im Stammdatenblatt hinterlegt. Bitte zuerst die Touren konfigurieren."});
    }catch{setMessage({error:true,text:"Vorschlag konnte nicht erstellt werden. Bitte Stammdaten und Urlaubsliste prüfen."});}finally{finish();}
  }
  async function copyWeek(){
    if(!canEdit||busyRef.current)return;
    if((savedVersion||dirty||document.columns.some(c=>c.days.some(d=>d.text||d.vehicle_id)))&&!window.confirm("Alle Einteilungen dieser Arbeitsansicht durch die Vorwoche ersetzen? Erst beim Speichern wird die Woche geändert."))return;
    if(!start())return;
    try{
      const {data,error}=await client.from("fleet_week_plans").select("document").eq("week_start",shiftDate(week,-7)).maybeSingle();
      if(error)throw error;
      if(!data){setMessage({error:true,text:"Keine gespeicherte Vorwoche gefunden."});return;}
      const copied=reconcileFleetLeave({document:copyFleetWeekPlan(validatePlan(data.document)),drivers,leaves,week}).document;
      setEditingCell(null);setTouched(new Set());setSuggestion(null);setDocument(copied);setDirty(true);setMessage({error:false,text:"Vorwoche übernommen. Bitte prüfen und speichern."});
    }catch{setMessage({error:true,text:"Vorwoche konnte nicht geladen werden."});}finally{finish();}
  }
  async function save(){
    if(!canEdit||!start())return;
    try{
      const overwritten=changes.filter(c=>c.expected_status&&c.expected_status!==c.status);
      if(overwritten.length&&!window.confirm(overwritten.length+" bestehende Abwesenheit(en) in der Urlaubsliste ändern/entfernen?\n"+overwritten.map(c=>c.employee_name+" · "+formatDate(c.day)+": "+c.expected_status+" → "+(c.status||"entfernen")).join("\n")))return;
      const {data:latest,error}=await client.from("fleet_driver_leave_days").select("day,employee_name,status,assigned_by_planning").gte("day",week).lte("day",shiftDate(week,5));
      if(error)throw error;
      const projectedNow=projectFleetLeaves(latest||[],changes);
      const checked=reconcileFleetLeave({document:validatePlan(document),drivers,leaves:projectedNow,week});
      if(checked.conflicts.length){setLeaves(latest||[]);setMessage({error:true,text:"Touren und Urlaubsliste widersprechen sich. Bitte KI-Vorschlag neu erstellen bzw. Konflikte klären."});return;}
      const next=checked.document;
      const response=await client.rpc("fleet_save_week_with_leave",{p_week:week,p_document:next,p_expected:savedVersion,p_changes:changes.map(({employee_name,...c})=>c)});
      if(response.error||!response.data){setMessage({error:true,text:"Speichern nicht möglich. Die Woche wurde möglicherweise inzwischen geändert. Deine Eingaben bleiben erhalten."});return;}
      setEditingCell(null);setDocument(next);setSavedVersion(response.data.updated_at);setLeaves(projectedNow);setTouched(new Set());setDirty(false);setMessage({error:false,text:"Wocheneinteilung gespeichert."+(changes.length?" "+changes.length+" Abwesenheit(en) mit der Urlaubsliste abgeglichen.":"")});
    }catch{setMessage({error:true,text:"Woche konnte nicht gespeichert werden. Deine Eingaben bleiben erhalten."});}finally{finish();}
  }
  function download(){if(!document||dirty||!savedVersion||absenceConflicts.length||absenceCheck.applied)return;pdfPlan(week,document,tours).save("Toureneinteilung_"+week+".pdf");}
  async function share(){
    if(!document||dirty||!savedVersion||absenceConflicts.length||absenceCheck.applied)return;
    const pdf=pdfPlan(week,document,tours), filename="Toureneinteilung_"+week+".pdf";
    try{
      const file=new File([pdf.output("blob")],filename,{type:"application/pdf"});
      if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){
        await navigator.share({files:[file],title:"DieTex Toureneinteilung "+weekTitle(week)});return;
      }
    }catch(error){if(error?.name==="AbortError")return;}
    pdf.save(filename);
    window.open("https://web.whatsapp.com/","_blank","noopener,noreferrer");
    setMessage({error:false,text:"PDF heruntergeladen. In WhatsApp den gewünschten Chat wählen und die PDF anhängen."});
  }
  return <section className="mx-auto max-w-[1800px]">
    <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3"><div className="rounded-xl bg-blue-50 p-3 text-blue-800"><CalendarDays size={26}/></div><div><h1 className="text-2xl font-black">Wocheneinteilung</h1><p className="text-sm text-slate-600">{weekTitle(week)}</p></div></div>
      <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy} onClick={()=>switchWeek(shiftDate(week,-7))} aria-label="Vorige Woche"><ChevronLeft size={18}/></button><input type="date" aria-label="Woche auswählen" value={week} disabled={busy} className="rounded-lg border bg-white px-3 py-2" onChange={event=>switchWeek(event.target.value)}/><button type="button" className={button} disabled={busy} onClick={()=>switchWeek(shiftDate(week,7))} aria-label="Nächste Woche"><ChevronRight size={18}/></button><button type="button" className={button} disabled={busy} onClick={()=>switchWeek(monday())}>Aktuelle Woche</button></div>
    </header>
    {message&&<div role={message.error?"alert":"status"} className={`mb-4 flex justify-between gap-3 rounded-lg border p-3 font-bold ${message.error?"border-red-200 bg-red-50 text-red-800":"border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{message.text}<button type="button" onClick={()=>setMessage(null)} aria-label="Schließen"><X size={18}/></button></div>}
    {state==="loading"&&<div className="rounded-xl border bg-white p-5">Woche wird geladen …</div>}
    {state==="denied"&&<div className="rounded-xl border bg-white p-5">Kein Zugriff auf die Wocheneinteilung.</div>}
    {state==="error"&&<div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 font-bold text-red-800">Wocheneinteilung kann nicht geladen werden. <button className={button} onClick={()=>setRevision(v=>v+1)}><RefreshCw size={17}/> Erneut versuchen</button></div>}
    {state==="ready"&&document&&<>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-3">
        <div className="flex flex-wrap gap-2">
          {canEdit&&<><button type="button" className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={busy} onClick={generateSuggestion}>KI-Vorschlag erstellen</button><button type="button" className={primary} disabled={busy||(!dirty&&Boolean(savedVersion))} onClick={save}><Save size={17}/> Speichern</button><button type="button" className={button} disabled={busy} onClick={copyWeek}><Copy size={17}/> Vorwoche übernehmen</button><button type="button" className={button} disabled={busy||addDriver} onClick={()=>setAddDriver(true)}><Plus size={17}/> Fahrer hinzufügen</button></>}

        </div><div className="flex flex-wrap items-center gap-2"><span className={dirty?"font-bold text-amber-800":"text-sm text-slate-500"}>{dirty?"Ungespeichert":savedVersion?"Gespeichert":"Neue Woche"}</span><button type="button" className={button} disabled={!savedVersion||dirty||busy||absenceConflicts.length>0||absenceCheck.applied>0} onClick={download}><Download size={17}/> PDF</button><button type="button" className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={!savedVersion||dirty||busy||absenceConflicts.length>0||absenceCheck.applied>0} onClick={share}><MessageCircle size={17}/> WhatsApp</button></div>
      </div>
      {onNavigate&&<div className="mb-4 flex flex-wrap gap-2">{[["fahrerstamm","Mitarbeiterstamm"],["tourenstamm","Tourenstamm"],["fahrerurlaub","Urlaubsliste Fahrer"]].map(([key,label])=><button key={key} type="button" className={button} onClick={()=>onNavigate(key)}>{label}</button>)}</div>}
      {absenceConflicts.length>0&&<div role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-950"><strong>{absenceConflicts.length} Konflikte mit der Urlaubsliste – vor PDF/WhatsApp klären.</strong><ul className="mt-2 list-disc pl-5">{absenceConflicts.map(c=><li key={c.driverId+c.date}>{formatDate(c.date)} · {c.driver}: {c.status} / {c.text||"Fahrzeug eingeteilt"} – neu einteilen.</li>)}</ul></div>}
      {suggestion&&<div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm"><strong>{suggestion.assigned} vorgeschlagen · {suggestion.absenceCount} Abwesenheiten · {suggestion.unassigned.length} offene Touren</strong>{(suggestion.unassigned.length>0||suggestion.warnings.length>0)&&<ul className="mt-2 max-h-56 overflow-auto list-disc pl-5">{[...suggestion.unassigned,...suggestion.warnings].map((x,i)=><li key={i}>{x}</li>)}</ul>}</div>}
      {addDriver&&<form onSubmit={addColumn} className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4"><label className="text-sm font-bold">Bestehender Fahrer<select className={input} value={selectDriver} onChange={e=>{setSelectDriver(e.target.value);setNewName("");}}><option value="">Neuen Fahrer anlegen</option>{availableDrivers.map(d=><option key={d.id} value={d.id}>{d.display_label}</option>)}</select></label>{!selectDriver&&<label className="text-sm font-bold">Name<input className={input} value={newName} onChange={e=>setNewName(e.target.value)} maxLength={150}/></label>}<button className={primary} type="submit" disabled={busy}>Hinzufügen</button><button className={button} type="button" disabled={busy} onClick={()=>setAddDriver(false)}>Abbrechen</button></form>}
      {(conflicts.length>0||unmatched>0)&&<div aria-live="polite" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><strong>Bitte prüfen:</strong> {unmatched>0&&<span>{unmatched} Zellen mit nicht eindeutig zugeordnetem Fahrzeug. </span>}{conflicts.map(c=><div key={c.day+"|"+c.type+"|"+c.id}>{c.day}: {c.type==="tours"?"Tour ":""}{c.label} mehrfach eingeteilt ({c.entries.map(e=>e.driver).join(", ")}).</div>)}</div>}
      <div className={"mb-4 rounded-lg border p-3 text-sm "+(openTours.length?"border-amber-300 bg-amber-50 text-amber-950":"border-emerald-200 bg-emerald-50 text-emerald-800")} aria-live="polite"><strong>{openTours.length?openTours.length+" regelmäßige Touren nicht zugeordnet":"Alle regelmäßigen Touren zugeordnet"}</strong>{openTours.length>0&&<div className="mt-2 grid gap-2 md:grid-cols-3">{WEEKDAYS.map((day,di)=>{const entries=openTours.filter(t=>t.dayIndex===di);return entries.length>0&&<div key={day}><strong>{day} ({entries.length})</strong><ul className="list-disc pl-5">{entries.map(({tour})=><li key={tour.id}>{tourLabel(tour)} · {formatPlannedStart(tour.planned_start_time)||"Start offen"}</li>)}</ul></div>})}</div>}<div className="mt-1 text-xs">Laut regelmäßigen Tourentagen im Stamm; Feiertage ausgenommen.</div></div>
      {canEdit&&<p className="mb-2 text-sm text-slate-600">In eine Zelle tippen: Urlaub, ZA, Krank, Tour und Fahrzeug auswählen oder Freitext eingeben. Abwesenheiten werden beim Speichern in die Urlaubsliste übernommen.</p>}
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2 text-xs font-bold">{[["Frei",FLEET_EXCEL_COLORS.free],["Urlaub",FLEET_EXCEL_COLORS.vacation],["Krank",FLEET_EXCEL_COLORS.sick],["Feiertag",FLEET_EXCEL_COLORS.holiday],["Auf Abruf",FLEET_EXCEL_COLORS.onCall],["Extra",FLEET_EXCEL_COLORS.extra]].map(([label,color])=><span key={label} className="inline-flex items-center gap-1.5"><span className="h-4 w-4 border border-black" style={{backgroundColor:color}}/>{label}</span>)}</div>
      {blocks(document.columns).map(group=><div key={group.map(c=>c.driver_id).join("-")} className="mb-5 overflow-x-auto border border-black bg-white">
        <table className="w-full min-w-[980px] table-fixed border-collapse text-sm text-black">
          <thead><tr style={{backgroundColor:FLEET_EXCEL_COLORS.header}}><th scope="col" className="w-36 border border-black p-3 text-left">Tag</th>{group.map(col=><th key={col.driver_id} scope="col" style={{backgroundColor:fleetHeaderFill(col.label)}} className="border border-black p-3 text-center font-black"><div className="relative flex items-center justify-center gap-2">{col.label}{canEdit&&<button type="button" disabled={busy} onClick={()=>removeDriver(col)} title="Spalte aus dieser Woche entfernen" aria-label={col.label+" entfernen"} className="rounded p-1 text-slate-700 hover:bg-white/50"><X size={16}/></button>}</div></th>)}{blankSlots(group).map(i=><th key={"blank"+i} aria-hidden="true" className="border border-black bg-white"/>)}</tr></thead>
          <tbody>{WEEKDAYS.map((day,di)=><tr key={day}><th scope="row" style={{backgroundColor:FLEET_EXCEL_COLORS.weekday}} className="border border-black p-3 text-left"><strong>{day}</strong><div className="text-xs font-normal text-slate-700">{formatDate(shiftDate(week,di))}</div></th>{group.map(col=>{
            const key=col.driver_id+"|"+di,cell=col.days[di],absence=absenceConflictMap.get(key),cellConflicts=conflictMap.get(key)||[],editing=canEdit&&editingCell===key;
            return <td key={col.driver_id} style={{backgroundColor:fleetCellFill(cell,col.label,Boolean(absence))}} className={`border border-black p-2 align-middle ${editing?"ring-2 ring-inset ring-blue-600":""}`}>
              {absence&&<div className="mb-1 rounded bg-red-200 p-1 text-xs font-black text-red-900">{absence.status} · neu einteilen</div>}
              {cellConflicts.map(c=><div key={c.type+c.id} className="mb-1 rounded border border-red-300 bg-red-100 p-1 text-xs font-black text-red-900">{c.type==="tours"?"Tour "+c.label:c.label} doppelt · {c.entries.filter(e=>e.driverId!==col.driver_id).map(e=>e.driver).join(", ")}</div>)}
              {canEdit?<textarea aria-label={day+" "+col.label} value={cell.text} onChange={e=>cellUpdate(col.driver_id,di,"text",e.target.value)} onFocus={()=>setEditingCell(key)} onClick={()=>setEditingCell(key)} maxLength={350} disabled={busy} rows={2} placeholder={editing?"Tour oder Freitext":""} className="block w-full resize-y rounded border border-transparent bg-transparent p-2 text-center font-bold leading-tight text-black focus:border-blue-600 focus:outline-none"/>:<div className="flex min-h-[54px] items-center justify-center whitespace-pre-wrap p-2 text-center font-bold">{cell.text}</div>}
              {assignmentText(cell).slice(cell.text.trim().length).trim()&&<div className="whitespace-pre-wrap pb-1 text-center text-xs font-bold">{assignmentText(cell).slice(cell.text.trim().length).trim()}</div>}
              {fleetStartLabel(cell,tours)&&<div className="text-center text-xs font-bold text-blue-900">Abfahrt (Stamm): {fleetStartLabel(cell,tours)}</div>}
              {cell.additional_vehicle_ids?.length>0&&<div className="text-center text-xs font-bold text-slate-600">Fahrzeuge: {cell.additional_vehicle_ids.map(id=>vehicles.find(v=>v.id===id)?.registration_plate||"unbekannt").join(" + ")}</div>}
              {editing&&<FleetCellChoices cell={cell} dayIndex={di} col={col} driver={drivers.find(d=>d.id===col.driver_id)} tours={tours} vehicles={vehicles} dayUsage={dayUsage[di]} busy={busy} onChange={(field,value)=>cellUpdate(col.driver_id,di,field,value)} onClose={()=>setEditingCell(null)}/>}
            </td>})}{blankSlots(group).map(i=><td key={"blank"+i} aria-hidden="true" className="border border-black bg-white"/>)}</tr>)}</tbody>
        </table>
      </div>)}
      {document.columns.length===0&&<div className="rounded-xl border bg-white p-4">Noch keine Fahrer eingeteilt.</div>}
    </>}
  </section>;
}
