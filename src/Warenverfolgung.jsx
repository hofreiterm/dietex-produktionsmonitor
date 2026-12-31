import React, { useEffect, useMemo, useState } from "react";
import Auftragsverfolgung from "./Auftragsverfolgung.jsx";
import InterneVerrechnung from "./InterneVerrechnung.jsx";
import Bearbeitungsvorschau from "./Bearbeitungsvorschau.jsx";
import Filialverfolgung, { BranchPartTable, branchFields } from "./Filialverfolgung.jsx";

const stations = ["Bekleidung", "Verpackungsware", "Hemden", "Wiener Neustadt"];
const fields = "scan_id,erfasst_am,suchende,station,teile_id,auftrag,artikel_nr,artikel,filiale,scanner";
const btn = "rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50";
const primary = "rounded-xl border border-blue-700 bg-blue-700 px-3 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50";
const control = "rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm";
const panel = "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm";
const num = (v) => Number(v || 0).toLocaleString("de-AT");
const localDate = (d = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-CA", {year:"numeric",month:"2-digit",day:"2-digit",timeZone:"Europe/Vienna"}).formatToParts(d);
  const item = (type) => parts.find((p) => p.type === type)?.value;
  return item("year") + "-" + item("month") + "-" + item("day");
};
const dateShift = (day, offset) => {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0,10) : "";
};
const dateLabel = (s) => s ? s.slice(8,10) + "." + s.slice(5,7) + "." + s.slice(0,4) : "–";
const scanTime = (s) => s ? dateLabel(s) + " " + s.slice(11,19) : "–";
const syncTime = (s) => s ? new Intl.DateTimeFormat("de-AT", {dateStyle:"short",timeStyle:"medium",timeZone:"Europe/Vienna"}).format(new Date(s)) : "–";
const total = (row) => Number(row?.bekleidung || 0) + Number(row?.verpackungsware || 0) + Number(row?.hemden || 0) + Number(row?.wiener_neustadt || 0);
const validRange = (from, to) => /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) &&
  Number.isFinite(Date.parse(from)) && Date.parse(to) >= Date.parse(from) && (Date.parse(to) - Date.parse(from)) / 86400000 <= 365;

function Metric({label, value, color="text-slate-900"}) {
  return <div className={panel}><div className="text-sm font-bold text-slate-500">{label}</div><div className={"mt-2 text-3xl font-black tabular-nums " + color}>{value}</div></div>;
}
function ScanTable({rows, description}) {
  if (!rows.length) return <p className="py-5 text-sm text-slate-500">{description || "Keine Scans im ausgewählten Zeitraum."}</p>;
  return <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm">
    <thead className="border-b bg-slate-100 text-slate-600"><tr>{["Erfasst am","Station","Teile-ID","Auftrag","Artikel-Nr.","Artikel","Filiale","Scanner"].map(x=><th key={x} className="px-3 py-2">{x}</th>)}</tr></thead>
    <tbody>{rows.map((r)=><tr key={r.scan_id} className="border-b last:border-b-0 hover:bg-slate-50">
      <td className="px-3 py-2 tabular-nums">{scanTime(r.erfasst_am)}</td>
      <td className="px-3 py-2"><span className={"rounded-full px-2 py-1 text-xs font-bold " + (r.station==="Bekleidung"?"bg-blue-100 text-blue-800":r.station==="Hemden"?"bg-violet-100 text-violet-800":r.station==="Wiener Neustadt"?"bg-emerald-100 text-emerald-800":"bg-amber-100 text-amber-900")}>{r.station}</span></td>
      <td className="px-3 py-2 font-semibold">{r.teile_id}</td><td className="px-3 py-2">{r.auftrag || "–"}</td><td className="px-3 py-2">{r.artikel_nr || "–"}</td>
      <td className="max-w-[280px] whitespace-normal px-3 py-2">{r.artikel || "–"}</td><td className="px-3 py-2">{r.filiale || "–"}</td><td className="px-3 py-2">{r.scanner || "–"}</td>
    </tr>)}</tbody>
  </table></div>;
}
function SummaryTable({rows, dateRows=false}) {
  return <div className="max-h-[380px] overflow-auto"><table className="w-full text-left text-sm">
    <thead className="sticky top-0 bg-slate-100 text-slate-600"><tr>
      <th className="px-3 py-2">{dateRows?"Datum":"Filiale"}</th><th className="px-2 py-2 text-right">Bekleidung</th><th className="px-2 py-2 text-right">Verpackungsware</th><th className="px-2 py-2 text-right">Hemden</th><th className="px-2 py-2 text-right">Wiener Neustadt</th><th className="px-3 py-2 text-right">Gesamt</th>
    </tr></thead>
    <tbody>{rows.map((r)=><tr key={r.datum||r.filiale} className="border-b last:border-b-0">
      <td className="px-3 py-2 font-semibold">{dateRows?dateLabel(r.datum):r.filiale}</td>
      <td className="px-2 py-2 text-right tabular-nums">{num(r.bekleidung)}</td>
      <td className="px-2 py-2 text-right tabular-nums">{num(r.verpackungsware)}</td>
      <td className="px-2 py-2 text-right tabular-nums">{num(r.hemden)}</td><td className="px-2 py-2 text-right tabular-nums">{num(r.wiener_neustadt)}</td>
      <td className="px-3 py-2 text-right font-bold tabular-nums">{num(total(r))}</td>
    </tr>)}</tbody>
  </table>{!rows.length&&<p className="p-3 text-sm text-slate-500">Keine Daten im Zeitraum.</p>}</div>;
}
function HourChart({data, multipleDays}) {
  const hours = Array.from({length:24},(_,i)=>data.find(r=>r.stunde===i)||{stunde:i,bekleidung:0,verpackungsware:0,hemden:0,wiener_neustadt:0});
  const max = Math.max(1,...hours.map(total));
  return <div className={panel}>
    <h3 className="text-lg font-black">Stündliche Scanleistung</h3>
    <p className="mt-1 text-xs text-slate-500">{multipleDays?"Summiert nach Uhrzeit über den ausgewählten Zeitraum.":"Scans pro Stunde (Ortszeit Österreich)."}</p>
    <div className="mt-3 flex flex-wrap gap-4 text-xs font-bold text-slate-600"><span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-blue-600"/>Bekleidung</span><span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-amber-500"/>Verpackungsware</span><span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-violet-600"/>Hemden</span><span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-emerald-600"/>Wiener Neustadt</span></div>
    <div className="mt-3 overflow-x-auto pb-2"><div className="grid min-w-[790px] gap-1" style={{gridTemplateColumns:"repeat(24,minmax(28px,1fr))"}}>
      {hours.map(h=><div key={h.stunde} className="text-center" title={String(h.stunde).padStart(2,"0")+":00 – Bekleidung "+h.bekleidung+", Verpackungsware "+h.verpackungsware+", Hemden "+(h.hemden||0)+", Wiener Neustadt "+(h.wiener_neustadt||0)}>
        <div className="flex h-[150px] flex-col justify-end border-b border-slate-300">
          {total(h)>0&&<div className="text-[11px] font-bold text-slate-700">{num(total(h))}</div>}
          <div className="mx-auto flex w-3/4 flex-col-reverse overflow-hidden rounded-t-sm" style={{height:(total(h)/max*126)+"px"}}>
            <div className="bg-blue-600" style={{height:(h.bekleidung/max*126)+"px"}}/><div className="bg-amber-500" style={{height:(h.verpackungsware/max*126)+"px"}}/><div className="bg-violet-600" style={{height:((h.hemden||0)/max*126)+"px"}}/><div className="bg-emerald-600" style={{height:((h.wiener_neustadt||0)/max*126)+"px"}}/>
          </div>
        </div><div className="mt-1 text-[10px] font-semibold text-slate-600">{String(h.stunde).padStart(2,"0")}:00</div>
      </div>)}
    </div></div>
    <details className="mt-2 text-sm"><summary className="cursor-pointer font-bold text-slate-600">Stundentabelle</summary>
      <div className="mt-2 max-h-64 overflow-auto"><table className="w-full text-sm"><thead className="sticky top-0 bg-slate-100"><tr><th className="p-2 text-left">Stunde</th><th className="p-2 text-right">Bekleidung</th><th className="p-2 text-right">Verpackungsware</th><th className="p-2 text-right">Hemden</th><th className="p-2 text-right">Wiener Neustadt</th><th className="p-2 text-right">Gesamt</th></tr></thead><tbody>{hours.map(h=><tr key={h.stunde} className="border-b"><td className="p-2">{String(h.stunde).padStart(2,"0")}:00</td><td className="p-2 text-right">{num(h.bekleidung)}</td><td className="p-2 text-right">{num(h.verpackungsware)}</td><td className="p-2 text-right">{num(h.hemden)}</td><td className="p-2 text-right">{num(h.wiener_neustadt)}</td><td className="p-2 text-right font-bold">{num(total(h))}</td></tr>)}</tbody></table></div>
    </details>
  </div>;
}

function ScanDashboard({client}) {
  const [clock,setClock]=useState(Date.now);
  const today=localDate(new Date(clock));
  const [preset,setPreset]=useState("today");
  const [customFrom,setCustomFrom]=useState(today);
  const [customTo,setCustomTo]=useState(today);
  const dow=new Date(today+"T00:00:00Z").getUTCDay();
  const from=preset==="today"?today:preset==="week"?dateShift(today,-((dow+6)%7)):preset==="month"?today.slice(0,7)+"-01":customFrom;
  const to=preset==="custom"?customTo:today;
  const rangeOK=validRange(from,to);
  const key=from+"|"+to;
  const [snapshot,setSnapshot]=useState(null);
  const [error,setError]=useState(null);
  const [refresh,setRefresh]=useState(0);
  const [needle,setNeedle]=useState("");
  const [searchKind,setSearchKind]=useState("teile_id");
  const [request,setRequest]=useState(null);
  const [result,setResult]=useState(null);
  const [searchError,setSearchError]=useState("");
  const summary=snapshot?.key===key?snapshot:null;
  useEffect(()=>{
    const tick=()=>setClock(Date.now());
    const timer=window.setInterval(tick,15000);
    window.addEventListener("focus",tick);
    return ()=>{window.clearInterval(timer);window.removeEventListener("focus",tick);};
  },[]);
  useEffect(()=>{
    if(!rangeOK)return;
    let active=true, busy=false;
    const load=async()=>{
      if(busy||!active)return;
      busy=true;
      try{
        const [stats,sources,recent]=await Promise.all([
          client.rpc("warenverfolgung_auswertung",{p_von:from,p_bis:to}),
          client.from("warenverfolgung_sources").select("station,source_modified_at,source_rows,last_success_at").order("station"),
          client.from("warenverfolgung_scans").select(fields).gte("erfasst_am",from+"T00:00:00").lt("erfasst_am",dateShift(to,1)+"T00:00:00").order("erfasst_am",{ascending:false}).order("scan_id").limit(100)
        ]);
        if(stats.error||sources.error||recent.error)throw stats.error||sources.error||recent.error;
        if(active){setSnapshot({key,stats:stats.data,sources:sources.data,recent:recent.data,updated:Date.now()});setError(null);}
      }catch(e){if(active){setError({key,denied:e?.code==="42501"});if(e?.code==="42501")setSnapshot(null);}}
      finally{busy=false;}
    };
    load();
    const update=()=>{if(document.visibilityState==="visible")load();};
    const timer=window.setInterval(update,30000);
    window.addEventListener("focus",update);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",update);};
  },[client,from,to,key,rangeOK,refresh]);
  useEffect(()=>{
    if(!request)return;
    let active=true;
    const load=async()=>{
      try{
        const [scans,parts]=await Promise.all([
          client.from("warenverfolgung_scans").select(fields).eq(request.kind,request.value).order("erfasst_am",{ascending:false}).order("scan_id").limit(201),
          client.from("warenverfolgung_filialverlauf").select(branchFields).eq(request.kind,request.value).order("angenommen_am",{ascending:false}).order("teil_key").limit(201)
        ]);
        if(active)setResult({request,rows:(scans.data||[]).slice(0,200),more:(scans.data||[]).length>200,error:!!scans.error,branchRows:(parts.data||[]).slice(0,200),branchMore:(parts.data||[]).length>200,branchError:!!parts.error});
      }catch{if(active)setResult({request,rows:[],more:false,error:true,branchRows:[],branchMore:false,branchError:true});}
    };
    load();
    const timer=window.setInterval(()=>{if(document.visibilityState==="visible")load();},30000);
    return()=>{active=false;window.clearInterval(timer);};
  },[client,request]);
  const startSearch=e=>{
    e.preventDefault();
    const value=needle.trim();
    if(searchKind==="teile_id"?!/^\d{6,18}$/.test(value):!value||value.length>64){setSearchError("Bitte eine gültige Nummer eingeben.");return;}
    setSearchError("");setResult(null);setRequest({kind:searchKind,value});
  };
  const errorHere=error?.key===key?error:null;
  const stats=summary?.stats;
  const resultHere=result?.request===request?result:null;
  const sortedBranches=useMemo(()=>[...(stats?.filialen||[])].sort((a,b)=>a.filiale.localeCompare(b.filiale,"de-AT",{numeric:true})),[stats]);
  return <section className="space-y-4">
    <div className={panel+" flex flex-wrap items-start justify-between gap-3"}>
      <div><h1 className="text-2xl font-black">Warenverfolgung</h1><p className="mt-1 text-sm text-slate-600">Zentralscans und Filialdaten · Aktualisierung alle 30 Sekunden</p></div>
      <div className="flex items-center gap-2"><span className="text-xs text-slate-500">{summary?"Ansicht aktualisiert: "+syncTime(summary.updated):"Daten werden geladen"}</span><button className={btn} onClick={()=>setRefresh(v=>v+1)}>Aktualisieren</button><button className={btn} onClick={()=>client.auth.signOut({scope:"local"})}>Abmelden</button></div>
    </div>
    {errorHere&&<p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800">{errorHere.denied?"Keine Freigabe für diese Auswertung.":"Daten konnten nicht aktualisiert werden. "+(summary?"Letzter erfolgreicher Stand wird angezeigt.":"Bitte erneut versuchen.")}</p>}
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {stations.map(station=>{
        const src=summary?.sources?.find(s=>s.station===station);
        const age=src?(clock-Date.parse(src.last_success_at))/60000:Infinity;
        const fileAge=src?(clock-Date.parse(src.source_modified_at))/60000:Infinity;
        const fresh=!!src&&(station==="Wiener Neustadt"?age<11:age<4&&fileAge<4);
        return <div key={station} className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-black">{station}</h3><span className={"rounded-full px-3 py-1 text-xs font-bold "+(fresh?"bg-emerald-100 text-emerald-800":src?"bg-amber-100 text-amber-900":"bg-slate-100 text-slate-600")}>{fresh?"Übertragung aktuell":src?"Übertragung / Quelle älter":"Noch nicht angebunden"}</span></div>
          <div className="mt-2 grid gap-1 text-xs text-slate-600 sm:grid-cols-2"><span>Letzter Import: <strong>{syncTime(src?.last_success_at)}</strong></span><span>{(station==="Hemden"||station==="Wiener Neustadt")?"Datenbankabfrage":"Dateistand"}: <strong>{syncTime(src?.source_modified_at)}</strong></span><span>{(station==="Hemden"||station==="Wiener Neustadt")?"Datensätze im Abfragefenster":"Datensätze in Quelldatei"}: <strong>{src?num(src.source_rows):"–"}</strong></span></div>
        </div>;
      })}
    </div>
    <div className={panel+" flex flex-wrap items-end gap-3"}>
      <div className="flex flex-wrap gap-2">{[["today","Heute"],["week","Diese Woche"],["month","Dieser Monat"],["custom","Zeitraum"]].map(([value,label])=><button key={value} className={preset===value?primary:btn} onClick={()=>setPreset(value)}>{label}</button>)}</div>
      {preset==="custom"&&<><label className="grid gap-1 text-xs font-bold text-slate-600">Von<input type="date" className={control} value={customFrom} onChange={e=>setCustomFrom(e.target.value)}/></label><label className="grid gap-1 text-xs font-bold text-slate-600">Bis<input type="date" className={control} value={customTo} onChange={e=>setCustomTo(e.target.value)}/></label></>}
      <span className="pb-2 text-sm font-semibold text-slate-500">{rangeOK?dateLabel(from)+(from===to?"":" – "+dateLabel(to)):"Bitte einen gültigen Zeitraum (max. 366 Tage) auswählen."}</span>
    </div>
    {rangeOK&&stats?<><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
      <Metric label="Erfasste Vorgänge gesamt" value={num(stats.gesamt)}/><Metric label="Bekleidung" value={num(stats.bekleidung)} color="text-blue-700"/><Metric label="Verpackungsware" value={num(stats.verpackungsware)} color="text-amber-700"/><Metric label="Hemden" value={summary?.sources?.some(s=>s.station==="Hemden")?num(stats.hemden):"–"} color="text-violet-700"/><Metric label="Wiener Neustadt (eigene Ware)" value={summary?.sources?.some(s=>s.station==="Wiener Neustadt")?num(stats.wiener_neustadt):"–"} color="text-emerald-700"/><Metric label="Unterschiedliche Teile-IDs" value={num(stats.eindeutige_teile)} color="text-emerald-700"/>
    </div><p className="text-xs text-slate-500">Scanereignisse und Automax-Fertigmeldungen können Mehrfacherfassungen enthalten. Letzter erfasster Scan im Zeitraum: <strong>{scanTime(stats.letzter_scan)}</strong></p>
    <HourChart data={stats.stunden||[]} multipleDays={from!==to}/>
    <div className="grid items-start gap-3 xl:grid-cols-2">
      <div className={panel}><h3 className="mb-3 text-lg font-black">Auswertung je Filiale</h3><SummaryTable rows={sortedBranches}/></div>
      <div className={panel}><h3 className="mb-3 text-lg font-black">Tagesleistung</h3><SummaryTable rows={(stats.tage||[]).slice().reverse()} dateRows/></div>
    </div></>:rangeOK&&!errorHere?<div className={panel+" text-slate-600"}>Auswertung wird geladen …</div>:null}
    <Filialverfolgung client={client} from={from} to={to} today={today} rangeOK={rangeOK} refresh={refresh} clock={clock}/>
    <div className={panel}>
      <h3 className="text-lg font-black">Teile- und Auftragssuche</h3><p className="mt-1 text-xs text-slate-500">Durchsucht alle vorhandenen Filialdatensätze und Zentralscans, unabhängig vom ausgewählten Datum. Auftragsnummern können in mehreren Filialen vorkommen.</p>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={startSearch}>
        <select className={control} aria-label="Suchart" value={searchKind} onChange={e=>setSearchKind(e.target.value)}><option value="teile_id">Teile-ID</option><option value="auftrag">Auftragsnummer</option></select>
        <input aria-label="Suchnummer" className={control+" min-w-[200px] flex-1"} placeholder="Nummer eingeben oder scannen" value={needle} onChange={e=>setNeedle(e.target.value)} maxLength={64} autoComplete="off"/>
        <button className={primary} type="submit">Suchen</button><button className={btn} type="button" onClick={()=>{setRequest(null);setResult(null);setNeedle("");setSearchError("");}}>Löschen</button>
      </form>
      {searchError&&<p className="mt-2 text-sm text-red-700">{searchError}</p>}
      {request&&<div className="mt-3"><p className="mb-2 text-sm font-bold">{request.kind==="teile_id"?"Teile-ID":"Auftrag"}: {request.value}</p>
        {!resultHere?<p className="text-sm text-slate-500">Suche läuft …</p>:<>
          <h4 className="mb-2 mt-3 text-sm font-black">Filialverlauf</h4>
          {resultHere.branchError?<p className="text-sm text-red-700">Filialsuche fehlgeschlagen.</p>:<><p className="mb-2 text-xs text-slate-500">{num(resultHere.branchRows.length)} Treffer{resultHere.branchMore?" (Anzeige auf 200 begrenzt)":""}</p><BranchPartTable rows={resultHere.branchRows} description="Keine Filialdatensätze zu dieser Nummer vorhanden."/></>}
          <h4 className="mb-2 mt-4 text-sm font-black">Zentralscans</h4>
          {resultHere.error?<p className="text-sm text-red-700">Zentralsuche fehlgeschlagen.</p>:<><p className="mb-2 text-xs text-slate-500">{num(resultHere.rows.length)} Treffer{resultHere.more?" (Anzeige auf 200 begrenzt)":""}</p><ScanTable rows={resultHere.rows} description="Keine Zentralscans zu dieser Nummer gefunden."/></>}
        </>}
      </div>}
    </div>
    {summary&&<div className={panel}><h3 className="mb-3 text-lg font-black">Letzte Scans im Zeitraum</h3><p className="mb-2 text-xs text-slate-500">Maximal 100 neueste Datensätze.</p><ScanTable rows={summary.recent}/></div>}
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><strong>Warenstatus und Fristen:</strong> Wiener Neustadt: zunächst eigene Ware aus AUTOMAX-Fertigmeldungen; Verpackung fremder Filialartikel noch nicht verifiziert.  Lafnitz meldet Annahme und Kassenausgabe; dort ist kein Rücklieferungsscan erforderlich. Fehlende Zentralscans sind kein Nachweis für fehlende Bearbeitung (z. B. lokale Leistungen, ältere Daten). Die Auftragsampel verwendet 6/8 Tage ab Annahme. Getrennte Abschnittsalarme bleiben bis zur Prüfung der Datenabdeckung und Artikelzuordnung deaktiviert. DTScan-Suchen und Automax-Fertigmeldungen belegen nicht automatisch eine tatsächliche Auslieferung.</div>
  </section>;
}

export default function Warenverfolgung({client,mode="scans"}) {
  const [userId,setUserId]=useState(undefined);
  const [permission,setPermission]=useState(null);
  useEffect(()=>{
    let active=true;
    const {data}=client.auth.onAuthStateChange((_event,session)=>{if(active)setUserId(session?.user?.id||null);});
    return()=>{active=false;data.subscription.unsubscribe();};
  },[client]);
  useEffect(()=>{
    if(!userId)return;
    let active=true,busy=false;
    const check=async()=>{
      if(busy)return;busy=true;
      try{
        const {data,error}=await client.from("warenverfolgung_viewers").select("user_id").eq("user_id",userId).maybeSingle();
        if(active)setPermission({userId,state:error?"error":data?"allowed":"denied"});
      }catch{if(active)setPermission({userId,state:"error"});}
      finally{busy=false;}
    };
    check();
    const timer=window.setInterval(check,30000);
    return()=>{active=false;window.clearInterval(timer);};
  },[client,userId]);
  if(userId===null)return <section className={panel+" mx-auto max-w-lg text-center"}><h1 className="text-2xl font-black">Warenverfolgung</h1><p className="my-4 text-sm text-slate-600">Bitte mit deinem bestehenden EDV-Konto anmelden, um die Scandaten und Auswertungen zu öffnen.</p><a className={primary+" inline-block"} href={"/?portal=personalplanung&view="+(mode==="billing"?"interneverrechnung":mode==="orders"?"auftragsverfolgung":mode==="forecast"?"bearbeitungsvorschau":"warenverfolgung")}>Anmelden</a></section>;
  if(!userId||permission?.userId!==userId)return <section className={panel}>Berechtigung wird geprüft …</section>;
  if(permission.state!=="allowed")return <section className={panel}><h1 className="text-xl font-black">Warenverfolgung</h1><p className="my-3 text-sm text-slate-600">{permission.state==="error"?"Berechtigung konnte nicht überprüft werden.":"Dieses Konto hat noch keine Freigabe für die Warenverfolgung."}</p><button className={btn} onClick={()=>client.auth.signOut({scope:"local"})}>Abmelden</button></section>;
  return mode==="forecast"?<Bearbeitungsvorschau client={client} key={userId}/>:mode==="billing"?<InterneVerrechnung client={client} key={userId}/>:mode==="orders"?<Auftragsverfolgung client={client} key={userId}/>:<ScanDashboard client={client} key={userId}/>;
}
