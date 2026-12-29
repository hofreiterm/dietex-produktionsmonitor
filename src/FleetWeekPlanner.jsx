import React,{useEffect,useMemo,useRef,useState} from "react";
import {CalendarDays,ChevronLeft,ChevronRight,Copy,Download,MessageCircle,Plus,RefreshCw,Save,X} from "lucide-react";
import {DRIVER_FIELDS,TOUR_FIELDS,VEHICLE_FIELDS,createFleetSuggestion,routeIds,tourLabel,reconcileFleetLeave,copyFleetWeekPlan,isAbsenceOrFree} from "./fleet-planning.js";
import {austrianHoliday} from "./personnel-leave.js";
import {jsPDF} from "jspdf";
import {WEEKDAYS,monday,shiftDate,formatDate,weekTitle,emptyPlan,emptyColumn,validatePlan,blocks,FLEET_EXCEL_COLORS,fleetHeaderFill,fleetCellFill,assignmentText,findVehicle,findMentionedVehicles,vehicleReferenceCodes,hasUnresolvedVehicle,emptyCell,vehicleConflicts} from "./fleet-week.js";
const button="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold disabled:opacity-50";
const primary="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50";
const input="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none";
const planFields="week_start,document,updated_at";
const blankSlots=group=>Array.from({length:Math.max(0,4-group.length)},(_,i)=>i);

function pdfPlan(week,plan){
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
      const cells=group.map(col=>pdf.splitTextToSize(assignmentText(col.days[index]),colWidth-4));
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
  const [expandedVehicles,setExpandedVehicles]=useState(false);
  const busyRef=useRef(false);
  useEffect(()=>{if(onDirtyChange)onDirtyChange(dirty||addDriver);return()=>{if(onDirtyChange)onDirtyChange(false);};},[dirty,addDriver,onDirtyChange]);
  useEffect(()=>{if(!dirty&&!addDriver)return;const warn=e=>{e.preventDefault();e.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[dirty,addDriver]);
  useEffect(()=>{
    let active=true;setState("loading");setMessage(null);setSuggestion(null);setDocument(null);setDirty(false);setAddDriver(false);setSavedVersion(null);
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
          client.from("fleet_driver_leave_days").select("day,employee_name,status").gte("day",week).lte("day",shiftDate(week,5))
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
  const conflicts=useMemo(()=>document?vehicleConflicts(document,vehicles):[],[document,vehicles]);
  const absenceCheck=useMemo(()=>document?reconcileFleetLeave({document,drivers,leaves,week}):{conflicts:[],applied:0},[document,drivers,leaves,week]);
  const absenceConflicts=absenceCheck.conflicts;
  const absenceConflictMap=useMemo(()=>new Map(absenceConflicts.map(c=>[c.driverId+"|"+c.dayIndex,c])),[absenceConflicts]);
  const unmatched=useMemo(()=>document?document.columns.reduce((total,col)=>total+col.days.filter(cell=>hasUnresolvedVehicle(cell,vehicles)).length,0):0,[document,vehicles]);
  const start=()=>{if(busyRef.current)return false;busyRef.current=true;setBusy(true);setMessage(null);return true;};
  const finish=()=>{busyRef.current=false;setBusy(false);};
  const mark=mutator=>{setSuggestion(null);setDocument(previous=>mutator(previous));setDirty(true);};
  const switchWeek=value=>{if(!value||busyRef.current)return;let next;try{next=monday(value);}catch{return;}if(next===week)return;if((dirty||addDriver)&&!window.confirm("Ungespeicherte Eingaben verwerfen?"))return;setWeek(next);};
  function cellUpdate(driverId,day,key,value){
    mark(previous=>({...previous,columns:previous.columns.map(col=>col.driver_id!==driverId?col:{...col,days:col.days.map((cell,index)=>{
      if(index!==day)return cell;
      if(key==="trailer"){const trailer=activeVehicles.find(v=>v.id===value);return {...cell,trailer_id:trailer?.id||null,trailer_label:trailer?.registration_plate||null};}
      if(key==="tour"){const tour=tours.find(t=>t.id===value);if(!tour)return {...cell,tour_ids:[]};return {...cell,text:tour.code,tour_ids:[tour.id],excel_fill:undefined};}
      if(key==="vehicle"){
        const vehicle=activeVehicles.find(v=>v.id===value);return {...cell,excel_fill:undefined,vehicle_id:vehicle?.id||null,vehicle_label:vehicle?.registration_plate||null};
      }
      if(isAbsenceOrFree(value))return {...emptyCell(),text:value};
      const refs=vehicleReferenceCodes(value),extra=refs.length>1?findMentionedVehicles(value,activeVehicles).map(v=>v.id):[];
      const suggestion=findVehicle(value,activeVehicles);
      const oldSuggestion=findVehicle(cell.text,activeVehicles);
      // Auto-link a new unambiguous code; remove an old automatic association when its code is erased.
      // A deliberately selected vehicle without a matching shorthand stays assigned.
      return {...cell,excel_fill:undefined,text:value,tour_ids:routeIds(value,tours),additional_vehicle_ids:extra,vehicle_id:suggestion?.id||(oldSuggestion?.id===cell.vehicle_id?null:cell.vehicle_id),vehicle_label:suggestion?.registration_plate||(oldSuggestion?.id===cell.vehicle_id?null:cell.vehicle_label)};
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
  function generateSuggestion(){
    if(!canEdit||busy||!document)return;
    try{
      const result=createFleetSuggestion({document,drivers,tours,vehicles,leaves,week,holidays:WEEKDAYS.map((_,i)=>i).filter(i=>austrianHoliday(shiftDate(week,i)))});
      setSuggestion(result);
      if(result.assigned||result.absenceCount){setDocument(result.document);setDirty(true);}
      setMessage({error:false,text:result.scheduled?result.assigned+" Touren vorgeschlagen, "+result.absenceCount+" Abwesenheiten übernommen. Bitte prüfen und speichern.":"Noch keine regelmäßigen Tourentage im Stammdatenblatt hinterlegt. Bitte zuerst die Touren konfigurieren."});
    }catch{setMessage({error:true,text:"Vorschlag konnte nicht erstellt werden. Bitte Stammdaten prüfen."});}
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
      setSuggestion(null);setDocument(copied);setDirty(true);setMessage({error:false,text:"Vorwoche übernommen. Bitte prüfen und speichern."});
    }catch{setMessage({error:true,text:"Vorwoche konnte nicht geladen werden."});}finally{finish();}
  }
  async function save(){
    if(!canEdit||!start())return;
    try{
      const next=reconcileFleetLeave({document:validatePlan(document),drivers,leaves,week}).document;
      const payload={week_start:week,document:next};
      const response=savedVersion?await client.from("fleet_week_plans").update({document:next}).eq("week_start",week).eq("updated_at",savedVersion).select(planFields).maybeSingle():await client.from("fleet_week_plans").insert(payload).select(planFields).single();
      if(response.error||!response.data){setMessage({error:true,text:"Speichern nicht möglich. Die Woche wurde möglicherweise inzwischen geändert. Deine Eingaben bleiben erhalten."});return;}
      setDocument(next);setSavedVersion(response.data.updated_at);setDirty(false);setMessage({error:false,text:"Wocheneinteilung gespeichert."});
    }catch{setMessage({error:true,text:"Woche konnte nicht gespeichert werden. Deine Eingaben bleiben erhalten."});}finally{finish();}
  }
  function download(){if(!document||dirty||!savedVersion||absenceConflicts.length||absenceCheck.applied)return;pdfPlan(week,document).save("Toureneinteilung_"+week+".pdf");}
  async function share(){
    if(!document||dirty||!savedVersion||absenceConflicts.length||absenceCheck.applied)return;
    const pdf=pdfPlan(week,document), filename="Toureneinteilung_"+week+".pdf";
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
          <button type="button" className={button} onClick={()=>setExpandedVehicles(v=>!v)}>{expandedVehicles?"Touren- und Fahrzeugauswahl ausblenden":"Touren und Fahrzeuge zuordnen"}</button>
        </div><div className="flex flex-wrap items-center gap-2"><span className={dirty?"font-bold text-amber-800":"text-sm text-slate-500"}>{dirty?"Ungespeichert":savedVersion?"Gespeichert":"Neue Woche"}</span><button type="button" className={button} disabled={!savedVersion||dirty||busy||absenceConflicts.length>0||absenceCheck.applied>0} onClick={download}><Download size={17}/> PDF</button><button type="button" className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={!savedVersion||dirty||busy||absenceConflicts.length>0||absenceCheck.applied>0} onClick={share}><MessageCircle size={17}/> WhatsApp</button></div>
      </div>
      {onNavigate&&<div className="mb-4 flex flex-wrap gap-2">{[["fahrerstamm","Mitarbeiterstamm"],["tourenstamm","Tourenstamm"],["fahrerurlaub","Urlaubsliste Fahrer"]].map(([key,label])=><button key={key} type="button" className={button} onClick={()=>onNavigate(key)}>{label}</button>)}</div>}
      {absenceConflicts.length>0&&<div role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-950"><strong>{absenceConflicts.length} Konflikte mit der Urlaubsliste – vor PDF/WhatsApp klären.</strong><ul className="mt-2 list-disc pl-5">{absenceConflicts.map(c=><li key={c.driverId+c.date}>{formatDate(c.date)} · {c.driver}: {c.status} / {c.text||"Fahrzeug eingeteilt"} – neu einteilen.</li>)}</ul></div>}
      {suggestion&&<div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm"><strong>{suggestion.assigned} vorgeschlagen · {suggestion.absenceCount} Abwesenheiten · {suggestion.unassigned.length} offene Touren</strong>{(suggestion.unassigned.length>0||suggestion.warnings.length>0)&&<ul className="mt-2 max-h-56 overflow-auto list-disc pl-5">{[...suggestion.unassigned,...suggestion.warnings].map((x,i)=><li key={i}>{x}</li>)}</ul>}</div>}
      {addDriver&&<form onSubmit={addColumn} className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4"><label className="text-sm font-bold">Bestehender Fahrer<select className={input} value={selectDriver} onChange={e=>{setSelectDriver(e.target.value);setNewName("");}}><option value="">Neuen Fahrer anlegen</option>{availableDrivers.map(d=><option key={d.id} value={d.id}>{d.display_label}</option>)}</select></label>{!selectDriver&&<label className="text-sm font-bold">Name<input className={input} value={newName} onChange={e=>setNewName(e.target.value)} maxLength={150}/></label>}<button className={primary} type="submit" disabled={busy}>Hinzufügen</button><button className={button} type="button" disabled={busy} onClick={()=>setAddDriver(false)}>Abbrechen</button></form>}
      {(conflicts.length>0||unmatched>0)&&<div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><strong>Bitte prüfen:</strong> {unmatched>0&&<span>{unmatched} Zellen mit nicht eindeutig zugeordnetem Fahrzeug. </span>}{conflicts.map(c=><div key={c.day+c.vehicle}>{c.day}: {c.vehicle} mehrfach eingeteilt ({c.drivers.join(", ")}).</div>)}</div>}
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2 text-xs font-bold">{[["Frei",FLEET_EXCEL_COLORS.free],["Urlaub",FLEET_EXCEL_COLORS.vacation],["Krank",FLEET_EXCEL_COLORS.sick],["Feiertag",FLEET_EXCEL_COLORS.holiday],["Auf Abruf",FLEET_EXCEL_COLORS.onCall],["Extra",FLEET_EXCEL_COLORS.extra]].map(([label,color])=><span key={label} className="inline-flex items-center gap-1.5"><span className="h-4 w-4 border border-black" style={{backgroundColor:color}}/>{label}</span>)}</div>
      {blocks(document.columns).map(group=><div key={group.map(c=>c.driver_id).join("-")} className="mb-5 overflow-x-auto border border-black bg-white">
        <table className="w-full min-w-[980px] table-fixed border-collapse text-sm text-black">
          <thead><tr style={{backgroundColor:FLEET_EXCEL_COLORS.header}}><th scope="col" className="w-36 border border-black p-3 text-left">Tag</th>{group.map(col=><th key={col.driver_id} scope="col" style={{backgroundColor:fleetHeaderFill(col.label)}} className="border border-black p-3 text-center font-black"><div className="relative flex items-center justify-center gap-2">{col.label}{canEdit&&<button type="button" disabled={busy} onClick={()=>removeDriver(col)} title="Spalte aus dieser Woche entfernen" aria-label={col.label+" entfernen"} className="rounded p-1 text-slate-700 hover:bg-white/50"><X size={16}/></button>}</div></th>)}{blankSlots(group).map(i=><th key={"blank"+i} aria-hidden="true" className="border border-black bg-white"/>)}</tr></thead>
          <tbody>{WEEKDAYS.map((day,di)=><tr key={day}><th scope="row" style={{backgroundColor:FLEET_EXCEL_COLORS.weekday}} className="border border-black p-3 text-left"><strong>{day}</strong><div className="text-xs font-normal text-slate-700">{formatDate(shiftDate(week,di))}</div></th>{group.map(col=>{const cell=col.days[di],absence=absenceConflictMap.get(col.driver_id+"|"+di);return <td key={col.driver_id} style={{backgroundColor:fleetCellFill(cell,col.label,Boolean(absence))}} className="border border-black p-2 align-middle">
            {absence&&<div className="mb-1 rounded bg-red-200 p-1 text-xs font-black text-red-900">{absence.status} · neu einteilen</div>}
            {canEdit?<textarea aria-label={day+" "+col.label} value={cell.text} onChange={e=>cellUpdate(col.driver_id,di,"text",e.target.value)} maxLength={350} disabled={busy} rows={2} className="block w-full resize-y rounded border border-transparent bg-transparent p-2 text-center font-bold leading-tight text-black focus:border-blue-600 focus:outline-none"/>:<div className="flex min-h-[54px] items-center justify-center whitespace-pre-wrap p-2 text-center font-bold">{cell.text}</div>}
            {cell.additional_vehicle_ids?.length>0&&<div className="text-xs font-bold text-slate-600">Fahrzeuge: {cell.additional_vehicle_ids.map(id=>vehicles.find(v=>v.id===id)?.registration_plate||"unbekannt").join(" + ")}</div>}
            {expandedVehicles&&canEdit&&<select aria-label={"Tour "+day+" "+col.label} value={cell.tour_ids?.length===1?cell.tour_ids[0]:""} disabled={busy} onChange={e=>cellUpdate(col.driver_id,di,"tour",e.target.value)} className="mb-1 w-full rounded-md border bg-white p-1 text-xs"><option value="">– Tour –</option>{tours.filter(t=>t.active||cell.tour_ids?.includes(t.id)).map(t=><option key={t.id} value={t.id}>{tourLabel(t)}</option>)}</select>}
            {expandedVehicles&&(canEdit?<select aria-label={"Fahrzeug "+day+" "+col.label} value={cell.vehicle_id||""} disabled={busy} onChange={e=>cellUpdate(col.driver_id,di,"vehicle",e.target.value)} className="w-full rounded-md border bg-white p-1 text-xs"><option value="">– Fahrzeug –</option>{cell.vehicle_id&&!activeVehicles.some(v=>v.id===cell.vehicle_id)&&<option value={cell.vehicle_id}>{cell.vehicle_label} (historisch)</option>}{activeVehicles.filter(v=>!v.planning_category?.startsWith("Anhänger")).map(v=><option key={v.id} value={v.id}>{v.registration_plate} · {[v.make,v.model].filter(Boolean).join(" ")}</option>)}</select>:<div className="text-xs text-slate-500">{cell.vehicle_label||"–"}</div>)}
            {expandedVehicles&&(canEdit?<select aria-label={"Anhänger "+day+" "+col.label} value={cell.trailer_id||""} disabled={busy} onChange={e=>cellUpdate(col.driver_id,di,"trailer",e.target.value)} className="mt-1 w-full rounded-md border bg-white p-1 text-xs"><option value="">– Anhänger –</option>{cell.trailer_id&&!activeVehicles.some(v=>v.id===cell.trailer_id)&&<option value={cell.trailer_id}>{cell.trailer_label} (historisch)</option>}{activeVehicles.filter(v=>v.planning_category?.startsWith("Anhänger")).map(v=><option key={v.id} value={v.id}>{v.registration_plate} · {v.planning_category}</option>)}</select>:cell.trailer_label&&<div className="text-xs text-slate-500">Anhänger: {cell.trailer_label}</div>)}
          </td>})}{blankSlots(group).map(i=><td key={"blank"+i} aria-hidden="true" className="border border-black bg-white"/>)}</tr>)}</tbody>
        </table>
      </div>)}
      {document.columns.length===0&&<div className="rounded-xl border bg-white p-4">Noch keine Fahrer eingeteilt.</div>}
    </>}
  </section>;
}
