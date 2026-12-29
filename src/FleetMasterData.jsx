import React,{useEffect,useMemo,useRef,useState} from "react";
import {Pencil,Plus,Save,Users,Route,X,RefreshCw} from "lucide-react";
import PersonnelLeave from "./PersonnelLeave.jsx";
import {DRIVER_FIELDS,TOUR_FIELDS,VEHICLE_FIELDS,LICENSES,tourNetHours,tourTotalHours,TOUR_START_TIMES,formatPlannedStart} from "./fleet-planning.js";
import {WEEKDAYS,localDateString} from "./fleet-week.js";
const button="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold disabled:opacity-50";
const primary="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50";
const control="mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal";
const departments={fuhrpark:"Fahrer"};
const driverDefaults={display_label:"",weekly_hours:"",max_workdays:"",fixed_days:[],license_classes:[],preferred_vehicle_ids:[],notes:"",active:true};
const tourDefaults={code:"",label:"",vehicle_class:"",trailer_requirement:"",weekdays:[],planned_start_time:"",planned_hours:"",route_hours:"",company_before_hours:"",company_after_hours:"",preferred_vehicle_ids:[],notes:"",active:true};
async function accessFleet(client){
  const {data,error}=await client.auth.getSession();if(error)throw error;
  const id=data.session?.user?.id;if(!id)return {state:"denied"};
  const [v,e]=await Promise.all([client.from("fleet_viewers").select("user_id").eq("user_id",id).maybeSingle(),client.from("fleet_editors").select("user_id").eq("user_id",id).maybeSingle()]);
  if(v.error||e.error)throw v.error||e.error;
  return v.data?{state:"allowed",userId:id,canEdit:Boolean(e.data)}:{state:"denied"};
}
function Field({label,children}){return <label className="block text-sm font-bold text-slate-700">{label}{children}</label>;}
function DayChecks({values,onChange}){return <div className="mt-2 flex flex-wrap gap-2">{WEEKDAYS.map((day,index)=><label key={day} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-bold"><input type="checkbox" checked={values.includes(index)} onChange={()=>onChange(values.includes(index)?values.filter(v=>v!==index):[...values,index].sort())}/>{day.slice(0,2)}</label>)}</div>;}
function VehicleChoices({values,onChange,vehicles}){return <div className="grid gap-3 md:grid-cols-3">{[0,1,2].map(i=><Field key={i} label={"Fahrzeug "+(i+1)}><select value={values[i]||""} className={control} onChange={e=>{const next=[values[0]||"",values[1]||"",values[2]||""];next[i]=e.target.value;onChange(next);}}><option value="">Keine Festlegung</option>{vehicles.filter(v=>!v.archived_at||values.includes(v.id)).map(v=><option key={v.id} value={v.id}>{v.registration_plate} · {[v.make,v.model,v.planning_category].filter(Boolean).join(" ")}{v.archived_at?" (Archiv)":""}</option>)}</select></Field>)}</div>;}
const formatHours=v=>v==null||v===""?"–":new Intl.NumberFormat("de-AT",{maximumFractionDigits:2}).format(Number(v));
const nullable=v=>String(v??"").trim()||null;
const num=(v,min,max,integer=false)=>{if(v===""||v==null)return null;const n=Number(String(v).replace(",","."));if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error("Bitte gültige Stunden/Tage eingeben.");return n;};

export function FleetMasterData({client,kind,onDirtyChange}){
  const isDriver=kind==="driver",table=isDriver?"fleet_drivers":"fleet_tours",fields=isDriver?DRIVER_FIELDS:TOUR_FIELDS;
  const [state,setState]=useState("loading"),[access,setAccess]=useState({}),[rows,setRows]=useState([]),[vehicles,setVehicles]=useState([]),[revision,setRevision]=useState(0),[draft,setDraft]=useState(null),[query,setQuery]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(null);
  const busyRef=useRef(false);
  useEffect(()=>{if(onDirtyChange)onDirtyChange(Boolean(draft));return()=>{if(onDirtyChange)onDirtyChange(false);};},[Boolean(draft),onDirtyChange]);
  useEffect(()=>{let active=true;setState("loading");setDraft(null);(async()=>{try{const a=await accessFleet(client);if(a.state!=="allowed"){if(active)setState("denied");return;}const [r,v]=await Promise.all([client.from(table).select(fields).order(isDriver?"position":"code"),client.from("fleet_vehicles").select(VEHICLE_FIELDS).order("registration_plate").limit(1000)]);if(r.error||v.error)throw r.error||v.error;if(active){setRows(r.data||[]);setVehicles(v.data||[]);setAccess(a);setState("ready");}}catch{if(active)setState("error");}})();return()=>{active=false;};},[client,kind,revision]);
  const filtered=useMemo(()=>rows.filter(r=>[r.display_label,r.code,r.label].filter(Boolean).join(" ").toLowerCase().includes(query.toLowerCase())),[rows,query]);
  const vehicleNames=ids=>(ids||[]).map(id=>vehicles.find(v=>v.id===id)?.registration_plate||"nicht mehr vorhanden").join(" · ")||"–";
  const update=(key,value)=>setDraft(d=>({...d,[key]:value,...(["route_hours","company_before_hours","company_after_hours"].includes(key)?{time_edited:true}:{})}));
  function edit(row){if(!access.canEdit||busy)return;setDraft({...((isDriver?driverDefaults:tourDefaults)),...(row||{}),preferred_vehicle_ids:row?.preferred_vehicle_ids||[],...(!isDriver?{route_hours:tourNetHours(row)??"",planned_start_time:formatPlannedStart(row?.planned_start_time),time_edited:false}:{})});setMessage(null);}
  async function save(e){
    e.preventDefault();if(!access.canEdit||busyRef.current)return;busyRef.current=true;setBusy(true);setMessage(null);
    try{
      const preferred=draft.preferred_vehicle_ids.filter(Boolean);if(new Set(preferred).size!==preferred.length)throw Error("Bitte drei unterschiedliche Fahrzeugmöglichkeiten wählen.");
      let payload;
      if(isDriver){if(!nullable(draft.display_label))throw Error("Name ist erforderlich.");payload={display_label:draft.display_label.trim(),active:draft.active,weekly_hours:num(draft.weekly_hours,0.01,80),max_workdays:num(draft.max_workdays,1,6,true),fixed_days:draft.fixed_days,license_classes:draft.license_classes,preferred_vehicle_ids:preferred,notes:nullable(draft.notes)};if(!draft.id)payload.position=Math.max(0,...rows.map(r=>r.position))+1;}
      else {
        if(!nullable(draft.code))throw Error("Tourennummer ist erforderlich.");
        const net=num(draft.route_hours,0.01,24),before=num(draft.company_before_hours,0,24),after=num(draft.company_after_hours,0,24);
        let total=draft.time_edited?tourTotalHours(net,before,after):num(draft.planned_hours,0.01,24);
        if(draft.time_edited&&net!=null&&total==null)throw Error("Bitte AZ Firma vorher und nachher eingeben (0 falls keine AZ) und insgesamt höchstens 24 Stunden.");
        payload={code:draft.code.trim(),label:nullable(draft.label),active:draft.active,vehicle_class:nullable(draft.vehicle_class),trailer_requirement:nullable(draft.trailer_requirement),preferred_vehicle_ids:preferred,weekdays:draft.weekdays,planned_start_time:nullable(draft.planned_start_time),planned_hours:total,company_before_hours:before,company_after_hours:after,notes:nullable(draft.notes)};
      }
      const result=draft.id?await client.from(table).update(payload).eq("id",draft.id).select(fields).single():await client.from(table).insert(payload).select(fields).single();
      if(result.error||!result.data)throw Error(result.error?.code==="23505"?"Eintrag existiert bereits.":"Speichern fehlgeschlagen.");
      setRows(prev=>draft.id?prev.map(r=>r.id===draft.id?result.data:r):[...prev,result.data]);setDraft(null);setMessage({error:false,text:"Stammdaten gespeichert."});
    }catch(error){setMessage({error:true,text:error.message||"Speichern fehlgeschlagen."});}finally{busyRef.current=false;setBusy(false);}
  }
  const title=isDriver?"Mitarbeiterstamm Fahrer":"Tourenstamm";
  const Icon=isDriver?Users:Route;
  const incomplete=r=>isDriver?!r.weekly_hours||!r.max_workdays||!r.license_classes?.length:!r.vehicle_class||!r.trailer_requirement||!r.planned_hours||!r.planned_start_time||!r.weekdays?.length;
  return <section className="mx-auto max-w-[1800px]">
    <header className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="rounded-xl bg-blue-50 p-3 text-blue-800"><Icon size={25}/></div><div><h1 className="text-2xl font-black">{title}</h1>{state==="ready"&&<p className="text-sm text-slate-600">{rows.filter(r=>r.active).length} aktiv · {rows.filter(r=>r.active&&incomplete(r)).length} für KI-Vorschlag noch zu ergänzen</p>}</div></div>{state==="ready"&&access.canEdit&&<button type="button" className={primary} disabled={Boolean(draft)||busy} onClick={()=>edit(null)}><Plus size={19}/>{isDriver?"Fahrer hinzufügen":"Tour hinzufügen"}</button>}</header>
    {message&&<div role={message.error?"alert":"status"} className={`mb-4 rounded-lg border p-3 font-bold ${message.error?"border-red-200 bg-red-50 text-red-800":"border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{message.text}</div>}
    {state!=="ready"?<div className="rounded-xl border bg-white p-5">{state==="loading"?"Stammdaten werden geladen …":state==="denied"?"Kein Zugriff.":"Stammdaten konnten nicht geladen werden."}{state==="error"&&<button type="button" onClick={()=>setRevision(v=>v+1)} className={button}><RefreshCw size={17}/> Erneut versuchen</button>}</div>:<>
      {draft&&<form onSubmit={save} className="mb-4 rounded-xl border border-blue-200 bg-white p-5"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-black">{draft.id?"Eintrag bearbeiten":"Neuer Eintrag"}</h2><button type="button" onClick={()=>setDraft(null)} disabled={busy} aria-label="Schließen"><X size={20}/></button></div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {isDriver?<><Field label="Name"><input className={control} required maxLength={150} value={draft.display_label} onChange={e=>update("display_label",e.target.value)}/></Field><Field label="Wochenstunden"><input className={control} type="number" step=".25" min="0.25" max="80" value={draft.weekly_hours??""} onChange={e=>update("weekly_hours",e.target.value)}/></Field><Field label="Max. Arbeitstage/Woche"><input className={control} type="number" min="1" max="6" step="1" value={draft.max_workdays??""} onChange={e=>update("max_workdays",e.target.value)}/></Field></>:<>
            <Field label="Tourennummer"><input className={control} required value={draft.code} onChange={e=>update("code",e.target.value)}/></Field><Field label="Bezeichnung"><input className={control} value={draft.label??""} onChange={e=>update("label",e.target.value)}/></Field>
            <Field label="Fahrzeugart"><select className={control} value={draft.vehicle_class??""} onChange={e=>update("vehicle_class",e.target.value)}><option value="">Offen</option>{["Bus","LKW","PKW"].map(x=><option key={x}>{x}</option>)}</select></Field>
            <Field label="Anhänger"><select className={control} value={draft.trailer_requirement??""} onChange={e=>update("trailer_requirement",e.target.value)}><option value="">Offen</option><option value="Kein">Kein Anhänger</option><option value="LKW">Anhänger LKW</option><option value="PKW">Anhänger PKW</option></select></Field>
            <Field label="Tourenstart / Abfahrt"><select className={control} value={draft.planned_start_time||""} onChange={e=>update("planned_start_time",e.target.value)}><option value="">Offen</option>{TOUR_START_TIMES.map(time=><option key={time}>{time}</option>)}</select></Field><Field label="Tourendauer netto (h)"><input className={control} type="number" min=".25" max="24" step=".25" value={draft.route_hours??""} onChange={e=>update("route_hours",e.target.value)}/></Field>
            <Field label="AZ Firma vorher (h)"><input className={control} type="number" min="0" max="24" step=".25" value={draft.company_before_hours??""} onChange={e=>update("company_before_hours",e.target.value)}/></Field>
            <Field label="AZ Firma nachher (h)"><input className={control} type="number" min="0" max="24" step=".25" value={draft.company_after_hours??""} onChange={e=>update("company_after_hours",e.target.value)}/></Field><Field label="Planstunden gesamt (h)"><div className={control+" bg-slate-100 tabular-nums"}>{formatHours(draft.time_edited?tourTotalHours(draft.route_hours===""?null:draft.route_hours,draft.company_before_hours===""?null:draft.company_before_hours,draft.company_after_hours===""?null:draft.company_after_hours):draft.planned_hours)}</div></Field>
          </>}
          <label className="flex items-end gap-2 pb-2 text-sm font-bold"><input type="checkbox" checked={draft.active} onChange={e=>update("active",e.target.checked)}/>Aktiv</label>
        </div>
        <div className="mt-4"><div className="font-bold text-sm">{isDriver?"Stammtage (leer = keine feste Vorgabe)":"Regelmäßige Tourentage"}</div><DayChecks values={draft[isDriver?"fixed_days":"weekdays"]} onChange={v=>update(isDriver?"fixed_days":"weekdays",v)}/></div>
        {isDriver&&<div className="mt-4"><div className="text-sm font-bold">Führerscheinklassen</div><div className="mt-2 flex flex-wrap gap-2">{LICENSES.map(x=><label key={x} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-bold"><input type="checkbox" checked={draft.license_classes.includes(x)} onChange={()=>update("license_classes",draft.license_classes.includes(x)?draft.license_classes.filter(c=>c!==x):[...draft.license_classes,x])}/>{x}</label>)}</div></div>}
        <div className="mt-4"><div className="mb-2 text-sm font-black">{isDriver?"Bevorzugte Fahrzeuge":"Zulässige Fahrzeugmöglichkeiten (1–3)"}</div><VehicleChoices values={draft.preferred_vehicle_ids} onChange={v=>update("preferred_vehicle_ids",v)} vehicles={vehicles}/></div>
        <div className="mt-4"><Field label="Bemerkungen"><textarea className={control} rows={2} value={draft.notes??""} onChange={e=>update("notes",e.target.value)}/></Field></div>
        <div className="mt-4 flex gap-2"><button type="submit" className={primary} disabled={busy}><Save size={17}/> Speichern</button><button type="button" className={button} disabled={busy} onClick={()=>setDraft(null)}>Abbrechen</button></div>
      </form>}
      <input className="mb-3 w-full max-w-[400px] rounded-lg border bg-white px-3 py-2" placeholder={isDriver?"Fahrer suchen":"Tour suchen"} value={query} onChange={e=>setQuery(e.target.value)}/>
      <div className="overflow-auto rounded-xl border bg-white"><table className={`${isDriver?"min-w-[900px]":"min-w-[1380px]"} w-full text-left text-sm`}><thead className="bg-slate-100"><tr>{(isDriver?["Name","Wochenstunden","Arbeitstage","Stammtage","Führerschein","Bevorzugte Fahrzeuge","Status"]:["Tour","Fahrzeugart","Anhänger","Tourenstart","FZ/Tag netto (h)","AZ vorher (h)","AZ nachher (h)","AZ gesamt (h)","Tourentage","Fahrzeug 1–3","Status"]).map(x=><th key={x} className="px-3 py-3">{x}</th>)}{access.canEdit&&<th className="px-3 py-3">Bearbeiten</th>}</tr></thead><tbody>
      {filtered.map(r=><tr key={r.id} className="border-t hover:bg-slate-50"><th scope="row" className="px-3 py-3 font-black">{isDriver?r.display_label:[r.code,r.label].filter(Boolean).join(" ")}</th>{isDriver?<><td className="px-3 py-3">{r.weekly_hours??"–"}</td><td className="px-3 py-3">{r.max_workdays??"–"}</td><td className="px-3 py-3">{r.fixed_days?.map(i=>WEEKDAYS[i].slice(0,2)).join(", ")||"–"}</td><td className="px-3 py-3">{r.license_classes?.join(", ")||"–"}</td></>:<><td className="px-3 py-3">{r.vehicle_class||"–"}</td><td className="px-3 py-3">{r.trailer_requirement||"–"}</td><td className="px-3 py-3 font-bold tabular-nums">{formatPlannedStart(r.planned_start_time)||"–"}</td><td className="px-3 py-3 tabular-nums">{formatHours(tourNetHours(r))}</td><td className="px-3 py-3 tabular-nums">{formatHours(r.company_before_hours)}</td><td className="px-3 py-3 tabular-nums">{formatHours(r.company_after_hours)}</td><td className="px-3 py-3 tabular-nums font-bold">{formatHours(r.planned_hours)}</td><td className="px-3 py-3">{r.weekdays?.map(i=>WEEKDAYS[i].slice(0,2)).join(", ")||"–"}</td></>}<td className="px-3 py-3">{vehicleNames(r.preferred_vehicle_ids)}</td><td className="px-3 py-3 font-bold">{!r.active?<span className="text-slate-500">Inaktiv</span>:incomplete(r)?<span className="text-amber-800">Offen</span>:<span className="text-emerald-700">Bereit</span>}</td>{access.canEdit&&<td className="px-3 py-3"><button type="button" className={button} disabled={Boolean(draft)||busy} onClick={()=>edit(r)}><Pencil size={15}/> Bearbeiten</button></td>}</tr>)}
      {!filtered.length&&<tr><td colSpan={(isDriver?7:11)+(access.canEdit?1:0)} className="p-5 text-slate-500">Keine Einträge.</td></tr>}
      </tbody></table></div>
    </>}
  </section>;
}

export function FleetDriverLeave({client}){
  const [access,setAccess]=useState({state:"loading"}),[drivers,setDrivers]=useState([]),[revision,setRevision]=useState(0);
  useEffect(()=>{let active=true;(async()=>{try{const a=await accessFleet(client);if(a.state!=="allowed"||!a.canEdit){if(active)setAccess({state:"denied"});return;}const {data,error}=await client.from("fleet_drivers").select("id,display_label,active").order("position");if(error)throw error;if(active){setDrivers(data||[]);setAccess({state:"allowed",userId:a.userId});}}catch{if(active)setAccess({state:"setup"});}})();return()=>{active=false;};},[client]);
  const employees=useMemo(()=>({fuhrpark:drivers.filter(d=>d.active).map(d=>({name:d.display_label}))}),[drivers]);
  return <PersonnelLeave client={client} access={access} employeesByDept={employees} departments={departments} leaveTable="fleet_driver_leave_days" allowWorkbookImport={false} today={localDateString()} revision={revision} onChange={()=>setRevision(v=>v+1)} portalHref="/?view=fahrerurlaub"/>;
}
