import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, Clock3, MapPin, Search, X } from "lucide-react";
import { branchFields } from "./Filialverfolgung.jsx";
import { applyStationFilters, scanIntervalHours } from "./scan-process.js";

const panel="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm";
const control="min-h-10 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm";
const button="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-40";
const fmt=n=>Number(n||0).toLocaleString("de-AT");
const ts=s=>s?s.slice(8,10)+"."+s.slice(5,7)+"."+s.slice(0,4)+" "+s.slice(11,16):"–";
const austriaDay=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Vienna",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const TRACKING_START="2026-12-18";
const shift=(day,n)=>{const d=new Date(day+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const duration=h=>h==null?"–":Number(h)<24?Number(h).toLocaleString("de-AT",{maximumFractionDigits:1})+" h":(Number(h)/24).toLocaleString("de-AT",{maximumFractionDigits:1})+" Tage";
const between=(a,b)=>duration(scanIntervalHours(a,b));
const configuration={
  abholbereit:{title:"Grün",label:"Abholbereit",hint:"Alle aktiven Teile fertig gemeldet, noch keine Ausgabe",style:"bg-emerald-100 text-emerald-900 border-emerald-300",dot:"bg-emerald-600"},
  teilweise_abgeholt:{title:"Grün",label:"Teilweise abgeholt",hint:"Alle aktiven Teile fertig oder ausgegeben; ein Teil bereits abgeholt",style:"bg-emerald-100 text-emerald-900 border-emerald-300",dot:"bg-emerald-600"},
  ausgegeben:{title:"Grün",label:"Ausgegeben",hint:"Alle aktiven Teile an Kunden ausgegeben",style:"bg-emerald-100 text-emerald-900 border-emerald-300",dot:"bg-emerald-600"},
  orange:{title:"Orange",label:"Überfällig",hint:"Rückkehr nicht vollständig belegt · ab 6 Tagen",style:"bg-orange-100 text-orange-900 border-orange-300",dot:"bg-orange-500"},
  rot:{title:"Rot",label:"Stark überfällig",hint:"Rückkehr nicht vollständig belegt · ab 8 Tagen",style:"bg-red-100 text-red-900 border-red-300",dot:"bg-red-600"},
  offen:{title:"Blau",label:"In Bearbeitung",hint:"Rückkehr noch nicht vollständig belegt · unter 6 Tagen",style:"bg-blue-100 text-blue-900 border-blue-300",dot:"bg-blue-500"},
  ausgabe_offen:{title:"Ausgabe offen",label:"Ausgabe offen",hint:"Nur Annahme und Kundenausgabe; kein Rücklieferungsalarm",style:"bg-slate-100 text-slate-800 border-slate-300",dot:"bg-slate-400"},
  eigenproduktion:{title:"Eigenproduktion",label:"Eigenproduktion",hint:"Kein Rücklieferungsscan erforderlich",style:"bg-blue-100 text-blue-900 border-blue-300",dot:"bg-blue-500"},
  storniert:{title:"Storniert",label:"Storniert",hint:"Alle Teile storniert",style:"bg-slate-100 text-slate-600 border-slate-300",dot:"bg-slate-400"}
};
const onlyIssue=filiale=>filiale==="823";
function ExpressBadge(){return <span className="ml-1 inline-flex rounded-full border border-amber-400 bg-amber-100 px-2 py-1 text-xs font-black text-amber-950">EXPRESS</span>;}
function Ampel({status}) {
  const c=configuration[status]||configuration.offen;
  const label=c.label;
  return <span className={"inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-bold "+c.style}><span className={"h-2.5 w-2.5 shrink-0 rounded-full "+c.dot}/>{label}</span>;
}
const centralLabel=s=>s==="Wiener Neustadt"?"Wiener Neustadt · Automax": ["Bekleidung","Verpackungsware","Hemden"].includes(s)?"Lafnitz · "+s:(s||"Zentralscan");
const rowKey=r=>[r.filiale,r.auftrag,r.auftragstag].join("|");
const fields="filiale,auftrag,auftragstag,angenommen_am,erste_aktive_annahme,filialname,ruecklieferung_noetig,teile_gesamt,teile_aktiv,teile_storniert,teile_ausgegeben,teile_ausgabe_mit_zeit,letzte_ausgabe,alter_stunden,ausgabe_stunden,ampel,altdaten,last_success_at,teile_rueckgemeldet,teile_rueckbelegt,letzte_rueckmeldung,rueck_stunden,rueck_scan_angebunden,teile_zentralgescannt,status_detail,express";

function ProcessFilter({label,value,onChange,scan=false,unknown=false}) {
  const options=[["","Alle"],["mindestens",scan?"Mindestens ein Teil gescannt":"Mindestens ein Teil ausgegeben"],["kein",scan?"Kein Scan belegt":"Keine Ausgabe belegt"],["teil","Teilweise"],["voll","Vollständig"],["offen","Noch nicht vollständig"]];
  if(scan)options.push(["nicht_vorgesehen","Nicht vorgesehen"]);
  if(unknown)options.push(["unbekannt","Keine Fertigmeldungen vorhanden"]);
  return <label className="grid gap-1 text-xs font-bold text-slate-600">{label}<select className={control} value={value} onChange={e=>onChange(e.target.value)}>{options.map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>;
}
function Step({label,value,description,done=false}) {
  return <div className={"relative min-w-0 flex-1 rounded-xl border p-3 "+(done?"border-emerald-200 bg-emerald-50":"border-slate-200 bg-slate-50")}>
    <div className="flex items-center gap-2 text-xs font-bold text-slate-600">{done?<CheckCircle2 size={16} className="shrink-0 text-emerald-600"/>:<Clock3 size={16} className="shrink-0 text-slate-400"/>}{label}</div>
    <div className="mt-2 break-words text-sm font-black text-slate-900">{value}</div>
    {description&&<div className="mt-1 text-xs text-slate-600">{description}</div>}
  </div>;
}
function OrderDetail({client,order,onClose,refresh}) {
  const [detail,setDetail]=useState(null);
  const [error,setError]=useState(false);
  const key=rowKey(order);
  useEffect(()=>{
    let active=true,busy=false;
    const load=async()=>{
      if(busy||!active)return;busy=true;
      try{
        const {data,error}=await client.from("warenverfolgung_filialverlauf").select(branchFields+",rueck_am,rueck_typ")
          .eq("filiale",order.filiale).eq("auftrag",order.auftrag)
          .gte("angenommen_am",order.auftragstag+"T00:00:00").lt("angenommen_am",shift(order.auftragstag,1)+"T00:00:00")
          .order("angenommen_am").order("teil_key").limit(1000);
        if(error)throw error;
        if(active){setDetail({key,rows:data||[]});setError(false);}
      }catch{if(active)setError(true);}
      finally{busy=false;}
    };
    load();const timer=setInterval(()=>{if(document.visibilityState==="visible")load()},30000);
    return()=>{active=false;clearInterval(timer)};
  },[client,key,refresh]);
  const rows=detail?.key===key?detail.rows:null;
  const active=rows?.filter(r=>!r.storniert)||[];
  const scans=active.filter(r=>r.zentral_am);
  const issued=active.filter(r=>r.abgeholt);
  const ready=active.filter(r=>r.rueck_am);
  const confirmed=active.filter(r=>r.rueck_am||r.abgeholt);
  const acceptanceAndIssue=onlyIssue(order.filiale);
  return <section className={panel+" border-blue-300 ring-1 ring-blue-100"} aria-label="Auftragsdetails">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex items-center gap-2 text-xs font-bold text-blue-700"><MapPin size={14}/>{order.filialname} · {order.filiale}</div><h2 className="mt-1 text-2xl font-black">Auftrag {order.auftrag}</h2><p className="mt-1 text-sm text-slate-600">Annahme {ts(order.angenommen_am)} · {fmt(order.teile_aktiv)} aktive Teile{order.teile_storniert?" · "+fmt(order.teile_storniert)+" storniert":""}</p></div>
      <div className="flex items-center gap-2"><Ampel status={order.status_detail}/>{order.express&&<ExpressBadge/>}<button type="button" aria-label="Auftragsdetails schließen" onClick={onClose} className={button}><X size={18}/></button></div>
    </div>
    {order.altdaten&&<p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Altdaten: Nicht ausgegebene Einträge sind kein Nachweis für tatsächlich noch vorhandene Ware.</p>}
    {error?<p role="alert" className="mt-3 text-sm text-red-700">Auftragsdetails konnten nicht aktualisiert werden.</p>:!rows?<p className="mt-4 text-sm text-slate-500">Auftragsverlauf wird geladen …</p>:<>
      {acceptanceAndIssue&&<p className="mt-3 text-sm text-slate-600">Pottendorf: Annahme und Kundenausgabe werden verfolgt. Kein Produktions- oder Rücklieferungsnachweis vorgesehen.</p>}
      <div className={"mt-4 grid gap-2 "+(acceptanceAndIssue?"lg:grid-cols-2":"lg:grid-cols-4")}>
        <Step label="Annahme in Filiale" value={ts(order.angenommen_am)} description={order.filialname} done/>
        {!acceptanceAndIssue&&<><Step label="Produktion / Zentralscan" value={fmt(scans.length)+" / "+fmt(active.length)+" Teile belegt"} description={scans.length?[...new Set(scans.map(x=>centralLabel(x.zentral_station)))].join(", "):"Kein verknüpfter Zentralscan"} done={active.length>0&&scans.length===active.length}/>
        <Step label={order.ruecklieferung_noetig?"Rücklieferung in Filiale":"Fertigmeldung in Filiale"} value={fmt(ready.length)+" / "+fmt(active.length)+" Teile fertig gemeldet"} description={order.rueck_stunden!=null?ts(order.letzte_rueckmeldung)+" · nach "+duration(order.rueck_stunden):active.length>0&&confirmed.length===active.length?"Spätestens bei Ausgabe belegt; Rückkehrzeit teils unbekannt":ready.length?"Letzte Fertigmeldung: "+ts(order.letzte_rueckmeldung):order.rueck_scan_angebunden?"Keine Fertigmeldung gefunden":order.ruecklieferung_noetig?"Fertigmeldungen noch nicht angebunden":"Eigenproduktion; kein Rücklieferungsscan erforderlich"} done={active.length>0&&confirmed.length===active.length}/></>}
        <Step label="Kundenausgabe" value={fmt(issued.length)+" / "+fmt(active.length)+" Teile"} description={order.ausgabe_stunden!=null?"Annahme → letzte Ausgabe: "+duration(order.ausgabe_stunden):order.letzte_ausgabe?"Letzte belegte Ausgabe: "+ts(order.letzte_ausgabe):"Keine bestätigte Ausgabe"} done={active.length>0&&issued.length===active.length}/>
      </div>
      <h3 className="mb-2 mt-5 text-lg font-black">Verlauf je Teil</h3>
      <div className="grid gap-3 xl:grid-cols-2">{rows.map(r=><article key={r.teil_key} className="rounded-xl border border-slate-200 p-3">
        <div className="flex flex-wrap justify-between gap-2"><div><div className="font-bold">{r.artikel||"Artikel ohne Bezeichnung"}</div><div className="text-xs text-slate-500">Teile-ID {r.teile_id} · Art.-Nr. {r.artikel_nr||"–"}</div></div><span className={"h-fit rounded-full px-2 py-1 text-xs font-bold "+(r.storniert?"bg-slate-100 text-slate-700":(r.abgeholt||(!acceptanceAndIssue&&r.rueck_am))?"bg-emerald-100 text-emerald-800":!acceptanceAndIssue&&r.zentral_am?"bg-blue-100 text-blue-800":"bg-slate-100 text-slate-700")}>{r.storniert?"Storniert":r.abgeholt?"Ausgegeben":acceptanceAndIssue?"Ausgabe offen":r.rueck_am?"Fertig gemeldet":r.zentral_am?"Zentralscan belegt":"Annahme belegt"}</span></div>
        <ol className="mt-3 space-y-3 border-l-2 border-slate-200 pl-3 text-sm">
          <li><div className="font-semibold">{order.filialname} · angenommen</div><div className="text-xs text-slate-600">{ts(r.angenommen_am)}</div></li>
          {!r.storniert&&<>
            {!acceptanceAndIssue&&<><li><div className="font-semibold">{r.zentral_am?centralLabel(r.zentral_station):"Produktion nicht belegt"}</div><div className="text-xs text-slate-600">{r.zentral_am?ts(r.zentral_am)+" · nach "+between(r.angenommen_am,r.zentral_am):"Eigenproduktion / Wiener Neustadt möglich; kein Standortnachweis."}</div></li>
            <li><div className="font-semibold">{r.rueck_am?order.filialname+" · fertig gemeldet":order.ruecklieferung_noetig?"Rücklieferung":"Eigenproduktion"}</div><div className="text-xs text-slate-600">{r.rueck_am?ts(r.rueck_am)+" · "+(r.rueck_typ==="Beleg"?"Belegmeldung":"Teilmeldung")+" · seit Annahme "+between(r.angenommen_am,r.rueck_am)+(r.zentral_am?" · seit Zentralscan "+between(r.zentral_am,r.rueck_am):""):r.abgeholt?"Ausgabe belegt; genauer Rückkehrzeitpunkt unbekannt":order.rueck_scan_angebunden?"Keine Fertigmeldung gefunden":order.ruecklieferung_noetig?"Fertigmeldungen noch nicht angebunden":"Kein Rücklieferungsscan erforderlich"}</div></li></>}
            <li><div className="font-semibold">{r.abgeholt?"Kundenausgabe · "+order.filialname:"Kundenausgabe nicht belegt"}</div><div className="text-xs text-slate-600">{r.abgeholt?(r.abgeholt_am?ts(r.abgeholt_am)+" · insgesamt "+between(r.angenommen_am,r.abgeholt_am):"Laut Kasse ausgegeben, ohne Zeitangabe"):acceptanceAndIssue?"Ausgabe noch nicht bestätigt; aktueller Standort unbekannt.":"Letzter belegter Schritt oben; aktueller Standort unbekannt."}</div></li>
          </>}
        </ol>
      </article>)}</div>
      {rows.length===1000&&<p className="mt-3 text-xs text-slate-500">Anzeige auf 1.000 Teile begrenzt.</p>}
    </>}
  </section>;
}
export default function Auftragsverfolgung({client}) {
  const today=austriaDay();
  const recentStart=shift(today,-30)<TRACKING_START?TRACKING_START:shift(today,-30);
  const [from,setFrom]=useState(recentStart),[to,setTo]=useState(today);
  const [branch,setBranch]=useState(""),[status,setStatus]=useState(""),[kind,setKind]=useState("auftrag");
  const [express,setExpress]=useState("");
  const [central,setCentral]=useState(""),[returned,setReturned]=useState(""),[issued,setIssued]=useState("");
  const [needle,setNeedle]=useState(""),[query,setQuery]=useState("");
  const [sort,setSort]=useState("oldest"),[page,setPage]=useState(0),[refresh,setRefresh]=useState(0);
  const [branches,setBranches]=useState([]),[data,setData]=useState(null),[error,setError]=useState(false),[selected,setSelected]=useState(null);
  const detailAnchor=useRef(null);
  const limit=50,valid=(!from||from>=TRACKING_START)&&(!to||to>=TRACKING_START)&&(!from||!to||from<=to);
  const key=JSON.stringify([from,to,branch,status,kind,query,sort,page,central,returned,issued,express]);
  const current=data?.key===key?data:null;
  useEffect(()=>{let active=true;client.from("warenverfolgung_filialen").select("filiale,name").order("name").then(({data,error})=>{if(active&&!error)setBranches(data||[])});return()=>{active=false}},[client,refresh]);
  useEffect(()=>{
    if(!valid)return;
    let active=true,busy=false;
    const load=async()=>{
      if(!active||busy)return;busy=true;
      try{
        let q=client.from("warenverfolgung_auftraege_status").select(fields,{count:"exact"});
        if(from)q=q.gte("auftragstag",from);
        if(to)q=q.lte("auftragstag",to);
        if(branch)q=q.eq("filiale",branch);
        if(status)q=q.eq("status_detail",status);
        if(express)q=q.eq("express",express==="yes");
        q=applyStationFilters(q,{central,returned,issued});
        if(query)q=q.ilike(kind==="auftrag"?"auftrag":"suchtext","%"+query+"%");
        if(sort==="returnDuration")q=q.order("rueck_stunden",{ascending:false,nullsFirst:false});
        else if(sort==="duration")q=q.order("ausgabe_stunden",{ascending:false,nullsFirst:false});
        else if(sort==="age")q=q.order("alter_stunden",{ascending:false,nullsFirst:false});
        else q=q.order("angenommen_am",{ascending:sort==="oldest"});
        const {data,error,count}=await q.order("filiale").order("auftragstag").order("auftrag").range(page*limit,(page+1)*limit-1);
        if(error)throw error;
        if(active){setData({key,rows:data||[],count:count||0,updated:new Date()});setError(false);}
      }catch{if(active)setError(true);}
      finally{busy=false;}
    };
    load();const timer=setInterval(()=>{if(document.visibilityState==="visible")load()},30000);
    const focus=()=>load();window.addEventListener("focus",focus);
    return()=>{active=false;clearInterval(timer);window.removeEventListener("focus",focus)};
  },[client,key,refresh,valid]);
  const changed=fn=>v=>{fn(v);setPage(0);setSelected(null)};
  const selectOrder=r=>{setSelected(r);requestAnimationFrame(()=>detailAnchor.current?.scrollIntoView({behavior:"smooth",block:"start"}))};
  const shown=selected?(current?.rows.find(r=>rowKey(r)===rowKey(selected))||(current?null:selected)):null;
  return <section className="space-y-4">
    <header className={panel+" flex flex-wrap items-start justify-between gap-3"}>
      <div><h1 className="text-2xl font-black">Auftragsverfolgung</h1><p className="mt-1 text-sm text-slate-600">Aufträge ab Annahme 18.12.2026 · Produktion, Rücklieferung und Kundenausgabe</p></div>
      <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-slate-500">{current?"Aktualisiert "+current.updated.toLocaleTimeString("de-AT"):""}</span><button type="button" className={button} onClick={()=>setRefresh(r=>r+1)}>Aktualisieren</button><button type="button" className={button} onClick={()=>client.auth.signOut({scope:"local"})}>Abmelden</button></div>
    </header>
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">{(branch==="823"?["ausgegeben","ausgabe_offen"]:["abholbereit","teilweise_abgeholt","ausgegeben","offen","orange","rot"]).map(s=>{const c=configuration[s];return <button key={s} type="button" onClick={()=>changed(setStatus)(status===s?"":s)} aria-pressed={status===s} className={c.style+" rounded-2xl border p-4 text-left transition hover:shadow-md "+(status===s?"ring-2 ring-blue-600 ring-offset-2":"")}><div className="flex items-center gap-2 text-lg font-black"><span className={"h-3 w-3 rounded-full "+c.dot}/>{c.title}</div><div className="mt-1 text-sm font-semibold">{c.label}</div><div className="mt-1 text-xs">{c.hint}</div></button>})}</div>
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><strong>Stichtag 18.12.2026:</strong> Ältere Annahmen bleiben außerhalb der Auftragsverfolgung; Zentralscans werden weiterhin erfasst. Grün: Abholbereit = alle aktiven Teile fertig gemeldet, keine Ausgabe; Teilweise abgeholt = alle Teile fertig oder ausgegeben und mindestens ein Teil noch offen; Ausgegeben = alle aktiven Teile ausgegeben. Blau = Rückkehr noch nicht vollständig belegt, unter 6 Tagen. Zentrale gescannt und Rückkehr gescannt zählen jeweils eindeutig belegte aktive Teile, keine Mehrfachscans. Eine Kundenausgabe ohne Rückkehrscan zählt als Rückkehrnachweis für die Ampel, nicht als Rückkehrscan. Orange ab 6 Tagen, Rot ab 8 Tagen bei fehlendem Rückkehrnachweis. Pottendorf: nur Annahme und Kundenausgabe, ohne Rücklieferungsalarm. Lafnitz: Eigenproduktion, keine Rücklieferungswarnung. Die angezeigte Ampel misst das Gesamtalter ab Annahme; einzelne Abschnittszeiten werden nur bei belegten Scans angezeigt. Eigenproduktion und Stornos bleiben separat.</div>
    <div className={panel}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs font-bold text-slate-600">Filiale<select className={control} value={branch} onChange={e=>{changed(setBranch)(e.target.value);if(e.target.value==="823"&&!(["","ausgegeben","ausgabe_offen","storniert"].includes(status)))setStatus("");if(e.target.value&&e.target.value!=="823"&&status==="ausgabe_offen")setStatus("");}}><option value="">Alle Filialen</option>{branches.map(b=><option key={b.filiale} value={b.filiale}>{b.name} ({b.filiale})</option>)}</select></label>
        <label className="grid gap-1 text-xs font-bold text-slate-600">Ampel / Status<select className={control} value={status} onChange={e=>changed(setStatus)(e.target.value)}><option value="">Alle Status</option>{Object.entries(configuration).filter(([v])=>branch==="823"?["ausgegeben","ausgabe_offen","storniert"].includes(v):!branch||v!=="ausgabe_offen").map(([v,c])=><option key={v} value={v}>{c.title} · {c.label}</option>)}</select></label>
        <label className="grid gap-1 text-xs font-bold text-slate-600">Annahme von<input type="date" min={TRACKING_START} className={control} value={from} onChange={e=>changed(setFrom)(e.target.value)}/></label>
        <label className="grid gap-1 text-xs font-bold text-slate-600">Bis<input type="date" min={TRACKING_START} className={control} value={to} onChange={e=>changed(setTo)(e.target.value)}/></label>
        <button type="button" className={button} onClick={()=>{setFrom(TRACKING_START);setTo("");setPage(0);setSelected(null)}}>Alle seit Stichtag</button>
        <button type="button" className={button} onClick={()=>{setFrom(recentStart);setTo(today);setPage(0);setSelected(null)}}>Letzte 30 Tage</button>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <form className="flex min-w-[240px] flex-1 flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();changed(setQuery)(needle.trim().replace(/[%_*]/g,""));}}>
          <label className="grid gap-1 text-xs font-bold text-slate-600">Suche nach<select className={control} value={kind} onChange={e=>{changed(setKind)(e.target.value);setQuery("")}}><option value="auftrag">Auftragsnummer</option><option value="suchtext">Teile-ID / Artikel</option></select></label>
          <label className="grid min-w-[150px] flex-1 gap-1 text-xs font-bold text-slate-600">Suchbegriff<input className={control} value={needle} onChange={e=>setNeedle(e.target.value)} placeholder="Nummer oder Bezeichnung" maxLength={100}/></label>
          <button type="submit" className="flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800"><Search size={16}/>Suchen</button><button type="button" className={button} onClick={()=>{setNeedle("");changed(setQuery)("")}}>Löschen</button>
        </form>
        <label className="grid gap-1 text-xs font-bold text-slate-600">Sortierung<select className={control} value={sort} onChange={e=>changed(setSort)(e.target.value)}><option value="oldest">Älteste Annahme zuerst</option><option value="newest">Neueste Annahme zuerst</option><option value="age">Auftragsalter absteigend</option><option value="returnDuration">Dauer bis Fertigmeldung absteigend</option><option value="duration">Dauer bis Ausgabe absteigend</option></select></label>
      </div>
      {!valid&&<p role="alert" className="mt-2 text-red-700 text-sm">Bitte einen gültigen Datumsbereich ab dem 18.12.2026 auswählen.</p>}
    </div>
    <div ref={detailAnchor} className="scroll-mt-4">{shown&&<OrderDetail key={rowKey(shown)} client={client} order={shown} refresh={refresh} onClose={()=>setSelected(null)}/>}</div>
    {valid&&<div className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3"><h2 className="text-lg font-black">{current?fmt(current.count)+" Aufträge":"Aufträge"}</h2><div className="flex items-center gap-2"><span className="text-xs text-slate-600">Seite {page+1} / {Math.max(1,Math.ceil((current?.count||0)/limit))}</span><button type="button" className={button} disabled={page===0} onClick={()=>{setPage(p=>p-1);setSelected(null)}}>Zurück</button><button type="button" className={button} disabled={!current||(page+1)*limit>=current.count} onClick={()=>{setPage(p=>p+1);setSelected(null)}}>Weiter</button></div></div>
      <div className="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <h3 className="mb-2 text-sm font-bold text-slate-800">Stationen filtern</h3>
        <div className="flex flex-wrap items-end gap-3">
          <ProcessFilter label="Zentrale gescannt" value={central} onChange={changed(setCentral)} scan/>
          <ProcessFilter label="Rückkehr gescannt" value={returned} onChange={changed(setReturned)} scan unknown/>
          <label className="grid gap-1 text-xs font-bold text-slate-600">Express<select className={control} value={express} onChange={e=>changed(setExpress)(e.target.value)}><option value="">Alle Aufträge</option><option value="yes">Nur Express</option><option value="no">Ohne erkannten Expressartikel</option></select></label><ProcessFilter label="Teile ausgegeben" value={issued} onChange={changed(setIssued)}/>
          <button type="button" className={button} onClick={()=>{setCentral("");setReturned("");setIssued("");setExpress("");setStatus("");setPage(0);setSelected(null)}}>Statusfilter zurücksetzen</button>
        </div>
        <p className="mt-2 text-xs text-slate-500">Die Filter beziehen sich auf aktive Teile. Fehlender Scan bedeutet fehlenden Nachweis, nicht zwingend fehlende Bearbeitung. Für Pottendorf ist nur die Kundenausgabe vorgesehen; Lafnitz hat keine Rücklieferungswarnung.</p>
      </div>
      {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">Aufträge konnten nicht aktualisiert werden. {current?"Letzter erfolgreicher Stand: "+current.updated.toLocaleTimeString("de-AT"):"Bitte erneut versuchen."}</p>}
      {!current&&!error?<p className="p-3 text-sm text-slate-500">Aufträge werden geladen …</p>:current&&!current.rows.length?<p className="p-3 text-sm text-slate-500">Keine Aufträge zu diesen Filtern.</p>:current&&<div className="overflow-x-auto"><table className="w-full text-left text-sm whitespace-nowrap">
        <thead className="bg-slate-100 text-slate-600"><tr>{["Ampel","Auftrag","Filiale","Annahme","Zentrale gescannt","Rückkehr gescannt","Teile ausgegeben","Dauer / Alter","Datenstand",""].map((x,i)=><th key={i} className="p-3">{x}</th>)}</tr></thead>
        <tbody>{current.rows.map(r=><tr key={rowKey(r)} className={"cursor-pointer border-b last:border-b-0 hover:bg-blue-50 "+(shown&&rowKey(shown)===rowKey(r)?"bg-blue-50":"")} onClick={()=>selectOrder(r)}>
          <td className="p-3"><Ampel status={r.status_detail}/>{r.express&&<ExpressBadge/>}{r.altdaten&&<span className="ml-1 text-xs text-slate-500">Altdaten</span>}</td><td className="p-3"><button type="button" className="font-black text-blue-700 underline-offset-2 hover:underline" onClick={e=>{e.stopPropagation();selectOrder(r)}}>{r.auftrag}</button></td><td className="p-3 font-semibold">{r.filialname}</td><td className="p-3 tabular-nums">{ts(r.angenommen_am)}</td>
          <td className="p-3">{onlyIssue(r.filiale)?<span className="text-xs text-slate-500">Nicht vorgesehen</span>:<span className={"font-bold "+(r.teile_zentralgescannt>0?"text-blue-700":"text-slate-700")}>{fmt(r.teile_zentralgescannt)} / {fmt(r.teile_aktiv)}</span>}</td>
          <td className="p-3">{onlyIssue(r.filiale)?<span className="text-xs text-slate-500">Nicht vorgesehen</span>:<><span className="font-bold">{fmt(r.teile_rueckgemeldet)} / {fmt(r.teile_aktiv)}</span>{r.teile_rueckbelegt>r.teile_rueckgemeldet&&<div className="text-xs text-slate-500">+{fmt(r.teile_rueckbelegt-r.teile_rueckgemeldet)} durch Ausgabe belegt</div>}{!r.rueck_scan_angebunden&&<div className="text-xs text-slate-500">Keine Fertigmeldungen vorhanden</div>}</>}</td><td className="p-3"><span className="font-bold">{fmt(r.teile_ausgegeben)} / {fmt(r.teile_aktiv)}</span>{r.teile_storniert>0&&<span className="ml-2 text-xs text-slate-500">+{r.teile_storniert} storniert</span>}</td>
          <td className="p-3 tabular-nums font-semibold">{r.ampel==="gruen"?(r.rueck_stunden!=null?duration(r.rueck_stunden):r.ausgabe_stunden!=null?duration(r.ausgabe_stunden):onlyIssue(r.filiale)?"Ohne Ausgabezeit":"Ohne Rückkehrzeit"):r.ampel==="storniert"?"–":duration(r.alter_stunden)}<div className="text-xs font-normal text-slate-500">{r.ampel==="gruen"?(r.rueck_stunden!=null?"bis Fertigmeldung":r.ausgabe_stunden!=null?(onlyIssue(r.filiale)?"bis Ausgabe":"bis Ausgabe (Rückkehrzeit unbekannt)"):""):r.ampel==="storniert"?"":"seit Annahme"}</div></td>
          <td className="p-3 text-xs">{r.last_success_at&&Date.now()-Date.parse(r.last_success_at)<360000?<span className="text-emerald-700">Aktuell</span>:<span className="font-semibold text-amber-700">Quelle älter / unbekannt</span>}</td><td className="p-3 text-blue-700"><ArrowRight size={17}/></td>
        </tr>)}</tbody>
      </table></div>}
      <p className="mt-3 text-xs text-slate-500">Auftrag = Filiale + Auftragsnummer + Annahmetag. Laufzeiten werden ab der ersten aktiven Teileannahme gemessen. Keine vollständigen historischen Daten vor dem Importzeitraum garantiert.</p>
    </div>}
  </section>;
}

