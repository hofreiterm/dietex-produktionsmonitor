import React, { useEffect, useMemo, useRef, useState } from "react";
import { Archive, Plus, RefreshCw, Search, Save, Truck, Pencil, RotateCcw, X } from "lucide-react";
import { EMPTY_FILTERS, filterFleet, vehicleType, formatSourceDate, contractStatus, FLEET_FIELDS, FLEET_COLUMNS, editText, displayValue, buildFleetPatch } from "./fleet-overview.js";

function Metric({label,value}) {return <div className="rounded-xl border bg-white p-3"><div className="text-sm font-bold text-slate-600">{label}</div><div className="mt-1 text-2xl font-black tabular-nums">{value}</div></div>;}
const baseBtn="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold disabled:opacity-50";
const primaryBtn="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50";
const cellInput="block w-full min-w-0 rounded border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none";
function FieldInput({field,value,onChange,disabled=false}) {
  if(field.options) {
    const options=field.options.includes(value)||!value?field.options:[value,...field.options];
    return <select aria-label={field.label} className={cellInput} value={value} onChange={(e)=>onChange(e.target.value)} disabled={disabled}>
      {!field.required&&<option value="">–</option>}{options.map(option=><option key={option} value={option}>{option}</option>)}
    </select>;
  }
  return <input aria-label={field.label} className={cellInput} value={value} onChange={(e)=>onChange(e.target.value)} placeholder={field.type==="month"?"MM/JJJJ":undefined} inputMode={field.type==="money"?"decimal":field.type==="integer"?"numeric":undefined} disabled={disabled}/>;
}
function Filter({label,value,options,onChange}) {return <label className="block min-w-0 text-sm font-bold text-slate-700">{label}<select value={value} onChange={event=>onChange(event.target.value)} className="mt-1 block w-full rounded-lg border bg-white px-3 py-2 font-normal text-slate-900"><option value="">Alle</option>{options.map(o=><option key={o}>{o}</option>)}</select></label>;}
function errorMessage(error) {
  if(error?.code==="23505") return "Dieses Kennzeichen existiert bereits. Prüfe auch das Fahrzeugarchiv.";
  if(error?.code==="42501") return "Keine Bearbeitungsberechtigung. Bitte neu anmelden.";
  return "Die Änderung konnte nicht gespeichert werden. Bitte erneut versuchen.";
}

export default function FleetOverview({client,onDirtyChange}) {
  const [filters,setFilters]=useState(EMPTY_FILTERS);
  const [rows,setRows]=useState([]);
  const [state,setState]=useState("loading");
  const [revision,setRevision]=useState(0);
  const [canEdit,setCanEdit]=useState(false);
  const [editing,setEditing]=useState(false);
  const [drafts,setDrafts]=useState({});
  const [newVehicle,setNewVehicle]=useState(null);
  const [archiveView,setArchiveView]=useState(false);
  const [group,setGroup]=useState("base");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState(null);
  const busyRef=useRef(false);
  const dirty=Object.keys(drafts).length;
  useEffect(()=>{ if(onDirtyChange) onDirtyChange(Boolean(dirty||newVehicle)); return()=>{if(onDirtyChange)onDirtyChange(false);}; },[dirty,Boolean(newVehicle),onDirtyChange]);

  useEffect(()=>{
    let active=true;
    setState("loading");setRows([]);setCanEdit(false);
    (async()=>{
      try {
        const {data:sessionData,error:sessionError}=await client.auth.getSession();
        if(sessionError)throw sessionError;
        const id=sessionData.session?.user?.id;
        if(!id){if(active)setState("denied");return;}
        const {data:permission,error:permissionError}=await client.from("fleet_viewers").select("user_id").eq("user_id",id).maybeSingle();
        if(permissionError)throw permissionError;
        if(!permission){if(active)setState("denied");return;}
        const [{data,error},{data:editor,error:editorError}]=await Promise.all([
          client.from("fleet_vehicles").select(FLEET_COLUMNS).order("registration_plate").limit(1000),
          client.from("fleet_editors").select("user_id").eq("user_id",id).maybeSingle()
        ]);
        if(error||editorError)throw error||editorError;
        if(active){setRows(data||[]);setCanEdit(Boolean(editor));setState("ready");}
      }catch{if(active)setState("error");}
    })();
    return()=>{active=false;};
  },[client,revision]);
  useEffect(()=>{
    if(!dirty&&!newVehicle)return;
    const warn=(event)=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return()=>window.removeEventListener("beforeunload",warn);
  },[dirty,Boolean(newVehicle)]);

  const activeRows=useMemo(()=>rows.filter(row=>!row.archived_at),[rows]);
  const shownRows=useMemo(()=>rows.filter(row=>archiveView?Boolean(row.archived_at):!row.archived_at),[rows,archiveView]);
  const filtered=useMemo(()=>filterFleet(shownRows,filters),[shownRows,filters]);
  const options=useMemo(()=>({
    companies:[...new Set(shownRows.map(row=>row.company))].sort(),
    types:[...new Set(shownRows.map(vehicleType))].sort(),
    financing:[...new Set(shownRows.map(row=>row.financing_type))].sort()
  }),[shownRows]);
  const fields=FLEET_FIELDS.filter(field=>field.key==="registration_plate"||group==="all"||field.group===group);
  const updateFilter=(key,value)=>setFilters(previous=>({...previous,[key]:value}));
  const begin=()=>{if(busyRef.current)return false;busyRef.current=true;setBusy(true);setMessage(null);return true;};
  const finish=()=>{busyRef.current=false;setBusy(false);};
  const putRow=(saved)=>setRows(previous=>previous.map(row=>row.id===saved.id?saved:row));
  const clearRow=(id)=>setDrafts(previous=>{const next={...previous};delete next[id];return next;});
  const changeCell=(row,field,value)=>setDrafts(previous=>{
    const rowDraft={...(previous[row.id]||{})};
    if(value===editText(field,row[field.key]))delete rowDraft[field.key];else rowDraft[field.key]=value;
    const next={...previous};if(Object.keys(rowDraft).length)next[row.id]=rowDraft;else delete next[row.id];return next;
  });
  const valueOf=(row,field)=>Object.prototype.hasOwnProperty.call(drafts[row.id]||{},field.key)?drafts[row.id][field.key]:editText(field,row[field.key]);
  async function persist(row,draft) {
    let patch;
    try{patch=buildFleetPatch(draft);}catch(error){setMessage({error:true,text:row.registration_plate+": "+error.message});return false;}
    if(!Object.keys(patch).length)return true;
    try {
      const {data,error}=await client.from("fleet_vehicles").update(patch).eq("id",row.id).eq("updated_at",row.updated_at).select(FLEET_COLUMNS).maybeSingle();
      if(error){setMessage({error:true,text:row.registration_plate+": "+errorMessage(error)});return false;}
      if(!data){setMessage({error:true,text:"Der Eintrag wurde zwischenzeitlich geändert. Bitte ungespeicherte Eingaben prüfen, verwerfen und aktualisieren."});return false;}
      putRow(data);clearRow(row.id);return true;
    }catch{setMessage({error:true,text:"Verbindung unterbrochen. Die Eingaben bleiben erhalten."});return false;}
  }
  async function saveRows(rowId) {
    if(!canEdit||!begin())return;
    try {
      const selected=rows.filter(row=>drafts[row.id]&&(!rowId||row.id===rowId));
      let count=0;
      for(const row of selected) {if(!await persist(row,drafts[row.id]))return;count++;}
      if(count)setMessage({error:false,text:count===1?"Fahrzeug gespeichert.":count+" Fahrzeuge gespeichert."});
    }finally{finish();}
  }
  async function addVehicle(event) {
    event.preventDefault();if(!canEdit||!begin())return;
    try {
      let patch;
      try{patch=buildFleetPatch(Object.assign({registration_plate:"",company:"",financing_type:"Nicht geklärt",financing_label:"Nicht geklärt"},newVehicle));}
      catch(error){setMessage({error:true,text:error.message});return;}
      const {data,error}=await client.from("fleet_vehicles").insert(patch).select(FLEET_COLUMNS).single();
      if(error){setMessage({error:true,text:errorMessage(error)});return;}
      setRows(previous=>[...previous,data].sort((a,b)=>a.registration_plate.localeCompare(b.registration_plate,"de")));
      setArchiveView(false);setFilters(EMPTY_FILTERS);setNewVehicle(null);setMessage({error:false,text:"Fahrzeug hinzugefügt."});
    }catch{setMessage({error:true,text:"Verbindung unterbrochen. Die Eingaben bleiben erhalten."});}finally{finish();}
  }
  async function archive(row) {
    if(!canEdit||drafts[row.id]||busyRef.current)return;
    const restoring=Boolean(row.archived_at);
    if(!window.confirm(restoring?"Fahrzeug "+row.registration_plate+" wiederherstellen?":"Fahrzeug "+row.registration_plate+" aus der aktiven Liste löschen? Es bleibt zur Historie im Archiv."))return;
    if(!begin())return;
    try{
      const {data,error}=await client.from("fleet_vehicles").update({archived_at:restoring?null:new Date().toISOString()}).eq("id",row.id).eq("updated_at",row.updated_at).select(FLEET_COLUMNS).maybeSingle();
      if(error||!data){setMessage({error:true,text:error?errorMessage(error):"Eintrag wurde geändert. Bitte aktualisieren."});return;}
      putRow(data);setMessage({error:false,text:restoring?"Fahrzeug wiederhergestellt.":"Fahrzeug ins Archiv verschoben."});
    }catch{setMessage({error:true,text:"Verbindung unterbrochen."});}finally{finish();}
  }

  return <section className="mx-auto max-w-[1800px]">
    <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-center gap-3"><div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-800"><Truck size={26}/></div><div><h1 className="text-2xl font-black">Fuhrparkübersicht</h1>{state==="ready"&&<p className="text-sm text-slate-600">{canEdit?"Fahrzeugstammdaten":"Nur-Lese-Zugriff"}</p>}</div></div>
      <div className="flex flex-wrap gap-2">
        {state==="ready"&&canEdit&&<><button type="button" className={editing?primaryBtn:baseBtn} disabled={busy||archiveView||dirty>0} onClick={()=>setEditing(v=>!v)}><Pencil size={16}/> {editing?"Bearbeitung beenden":"Bearbeiten"}</button><button type="button" className={primaryBtn} disabled={busy||newVehicle!==null} onClick={()=>{setNewVehicle({financing_type:"Nicht geklärt",financing_label:"Nicht geklärt"});setMessage(null);}}><Plus size={18}/> Fahrzeug hinzufügen</button></>}
        <button type="button" className={baseBtn} disabled={busy||state==="loading"||dirty>0||newVehicle!==null} onClick={()=>setRevision(v=>v+1)}><RefreshCw size={17}/> Aktualisieren</button>
      </div>
    </header>
    {message&&<div role={message.error?"alert":"status"} className={`mb-4 flex items-center justify-between gap-3 rounded-lg border p-3 text-sm font-bold ${message.error?"border-red-200 bg-red-50 text-red-800":"border-emerald-200 bg-emerald-50 text-emerald-900"}`}>{message.text}<button type="button" onClick={()=>setMessage(null)} aria-label="Meldung schließen"><X size={17}/></button></div>}
    {state==="loading"&&<div role="status" className="rounded-xl border bg-white p-5 text-slate-600">Fuhrpark wird geladen …</div>}
    {state==="denied"&&<div className="rounded-xl border bg-white p-5"><h2 className="font-black">Kein Zugriff auf die Fuhrparkübersicht</h2><p className="mt-2 text-sm text-slate-600">Die Freigabe erfolgt gesondert durch die Verwaltung.</p></div>}
    {state==="error"&&<div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 font-bold text-red-800">Die Fuhrparkdaten konnten nicht geladen werden. Bitte aktualisieren.</div>}
    {state==="ready"&&<>
      {newVehicle!==null&&<form onSubmit={addVehicle} className="mb-4 rounded-xl border border-blue-200 bg-white p-4">
        <h2 className="mb-3 text-lg font-black">Neues Fahrzeug</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FLEET_FIELDS.map(field=><label key={field.key} className="text-sm font-bold text-slate-700">{field.label}{field.required?" *":""}<FieldInput field={field} value={newVehicle[field.key]||""} disabled={busy} onChange={value=>setNewVehicle(previous=>({...previous,[field.key]:value}))}/></label>)}
        </div><div className="mt-4 flex gap-2"><button type="submit" className={primaryBtn} disabled={busy}><Save size={17}/> Speichern</button><button type="button" className={baseBtn} disabled={busy} onClick={()=>setNewVehicle(null)}>Abbrechen</button></div>
      </form>}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Metric label="Aktive Einträge" value={activeRows.length}/><Metric label="LKW laut Liste" value={activeRows.filter(r=>r.vehicle_type==="LKW").length}/><Metric label="PKW laut Liste" value={activeRows.filter(r=>r.vehicle_type==="PKW").length}/><Metric label="Anhänger" value={activeRows.filter(r=>r.vehicle_type==="Anhänger").length}/><Metric label="Leihautos" value={activeRows.filter(r=>r.financing_type==="Leihauto").length}/>
      </div>
      <div className="mb-4 rounded-xl border bg-white p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="text-sm font-bold text-slate-700">Suche<div className="relative mt-1"><Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={filters.query} onChange={e=>updateFilter("query",e.target.value)} placeholder="Kennzeichen, Fahrzeug, Fahrer" className="w-full rounded-lg border px-3 py-2 pl-9 font-normal"/></div></label>
          <Filter label="Gesellschaft" value={filters.company} options={options.companies} onChange={v=>updateFilter("company",v)}/><Filter label="Fahrzeugart" value={filters.type} options={options.types} onChange={v=>updateFilter("type",v)}/><Filter label="Vertragsart" value={filters.financing} options={options.financing} onChange={v=>updateFilter("financing",v)}/>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-slate-600">{filtered.length} von {shownRows.length} Einträgen</span>
          <div className="flex flex-wrap gap-2">{[["base","Stammdaten"],["insurance","Versicherung"],["all","Alle Spalten"]].map(([key,label])=><button type="button" key={key} className={group===key?primaryBtn:baseBtn} onClick={()=>setGroup(key)}>{label}</button>)}<button type="button" className={archiveView?primaryBtn:baseBtn} disabled={busy||dirty>0} onClick={()=>{setArchiveView(v=>!v);setEditing(false);setFilters(EMPTY_FILTERS);}}><Archive size={16}/> {archiveView?"Aktive Fahrzeuge":"Archiv ("+rows.filter(r=>r.archived_at).length+")"}</button><button type="button" className={baseBtn} onClick={()=>setFilters(EMPTY_FILTERS)}>Filter zurücksetzen</button></div>
        </div>
      </div>
      {dirty>0&&<div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3"><span className="text-sm font-bold text-amber-900">{dirty} Fahrzeug(e) mit ungespeicherten Änderungen</span><button type="button" className={primaryBtn} disabled={busy} onClick={()=>saveRows()}><Save size={16}/> Alle Änderungen speichern</button><button type="button" className={baseBtn} disabled={busy} onClick={()=>{if(window.confirm("Ungespeicherte Änderungen verwerfen?"))setDrafts({});}}>Verwerfen</button></div>}
      {filtered.length===0?<div className="rounded-xl border bg-white p-5 text-slate-600">Keine passenden Fahrzeuge gefunden.</div>:<div className="max-h-[70vh] overflow-auto rounded-xl border bg-white">
        <table className="min-w-max w-full border-separate border-spacing-0 text-left text-sm">
          <thead className="sticky top-0 z-30 bg-slate-100"><tr>
            {canEdit&&<th className="sticky left-0 z-40 w-32 bg-slate-100 px-2 py-3">Aktionen</th>}
            {fields.map((field,index)=><th key={field.key} scope="col" className={`border-b border-slate-200 px-3 py-3 font-black ${field.width} ${index===0?(canEdit?"sticky left-32 z-40 bg-slate-100":"sticky left-0 z-40 bg-slate-100"):""}`}>{field.label}</th>)}
          </tr></thead><tbody>
            {filtered.map(row=><tr key={row.id} className="hover:bg-blue-50">
              {canEdit&&<td className="sticky left-0 z-20 w-32 min-w-[128px] border-b bg-white px-2 py-2"><div className="flex flex-wrap gap-1">{drafts[row.id]?<><button type="button" className={primaryBtn} disabled={busy} onClick={()=>saveRows(row.id)} title="Zeile speichern"><Save size={15}/><span>Speichern</span></button><button type="button" className="rounded border p-2" disabled={busy} onClick={()=>clearRow(row.id)} title="Zeile verwerfen"><X size={15}/></button></>:<button type="button" className={baseBtn} disabled={busy} onClick={()=>archive(row)}>{row.archived_at?<><RotateCcw size={15}/> Aktivieren</>:<><Archive size={15}/> Löschen</>}</button>}</div></td>}
              {fields.map((field,index)=><td key={field.key} className={`border-b border-slate-200 px-2 py-2 ${field.width} ${index===0?(canEdit?"sticky left-32 z-20 bg-white font-black":"sticky left-0 z-20 bg-white font-black"):""}`}>
                {editing&&!row.archived_at?<div className={`${field.width} ${Object.prototype.hasOwnProperty.call(drafts[row.id]||{},field.key)?"rounded bg-blue-100 p-0.5":""}`}><FieldInput field={field} value={valueOf(row,field)} disabled={busy} onChange={value=>changeCell(row,field,value)}/></div>:<><div className={field.width}>{displayValue(field,row[field.key])}</div>{field.key==="contract_end_month"&&contractStatus(row.contract_end_month)&&<div className="mt-1 text-xs font-bold text-amber-800">{contractStatus(row.contract_end_month).text}</div>}</>}
              </td>)}
            </tr>)}
          </tbody>
        </table>
      </div>}
      {state==="ready"&&activeRows.length>0&&<p className="mt-2 text-xs text-slate-500">Ursprüngliche Liste: {formatSourceDate(activeRows.reduce((min,row)=>row.source_date<min?row.source_date:min,activeRows[0].source_date))}. Änderungen werden zeilenweise gespeichert.</p>}
    </>}
  </section>;
}
