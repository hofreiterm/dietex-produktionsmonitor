import React, { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { Download, RefreshCw, Search } from "lucide-react";

const START = "2026-12-21";
const sites = ["Lafnitz", "Wiener Neustadt"];
const panel = "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm";
const ctl = "min-h-10 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm";
const btn = "inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-40";
const fmt = n => Number(n || 0).toLocaleString("de-AT");
const day = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Vienna",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const nextDay = s => { const d = new Date(s+"T00:00:00Z"); d.setUTCDate(d.getUTCDate()+1); return d.toISOString().slice(0,10); };
const ts = s => s ? s.slice(8,10)+"."+s.slice(5,7)+"."+s.slice(0,4)+" "+s.slice(11,19) : "–";
const monthStart = today => today.slice(0,7)+"-01" < START ? START : today.slice(0,7)+"-01";
const sortText = (a,b) => String(a||"").localeCompare(String(b||""),"de-AT",{numeric:true});
const locations = r => (r.produktionsorte || [r.produktionsort]).join(", ");
const stationNames = r => (r.stationen || []).join(", ");
const scopeLabel = r => r.pruefen ? "Prüfen" : r.eigenstandort ? "Eigenstandort" : "Filialleistung";
const expected = s => s === "Lafnitz" ? ["Bekleidung","Verpackungsware","Hemden"] : ["Wiener Neustadt"];
const ownStation = (s,site) => site === "Lafnitz" ? expected(site).includes(s) : s==="Wiener Neustadt"||s.startsWith("Wiener Neustadt:");

export default function InterneVerrechnung({client}) {
  const [from,setFrom] = useState(()=>monthStart(day()));
  const [to,setTo] = useState(day);
  const [site,setSite] = useState("all");
  const [branch,setBranch] = useState("all");
  const [scope,setScope] = useState("all");
  const [search,setSearch] = useState("");
  const [refresh,setRefresh] = useState(0);
  const [snapshot,setSnapshot] = useState(null);
  const [error,setError] = useState(null);
  const [loading,setLoading] = useState(true);
  const [page,setPage] = useState(0);
  const [groupFilter,setGroupFilter] = useState(null);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(from)&&/^\d{4}-\d{2}-\d{2}$/.test(to)&&from>=START&&to>=from&&Number.isFinite(Date.parse(from))&&Number.isFinite(Date.parse(to))&&(Date.parse(to)-Date.parse(from))/86400000<=92;
  const key=from+"|"+to;
  const snap=snapshot?.key===key?snapshot:null;
  useEffect(()=>{
    if(!valid){setLoading(false);return;}
    let active=true;
    async function load(){
      setLoading(true);setError(null);
      try {
        const sourceResult=await client.from("warenverfolgung_sources").select("station,last_success_at").order("station");
        if(sourceResult.error)throw sourceResult.error;
        const rows=[]; let cursor=null; const until=nextDay(to);
        for(;;){
          let q=client.from("warenverfolgung_interne_verrechnung").select("teile_id,erster_scan,letzter_scan,scananzahl,stationen,produktionsorte,produktionsort,filiale,filialname,auftrag,artikel_nr,artikel,pruefen,eigenstandort")
            .gte("erster_scan",from+"T00:00:00").lt("erster_scan",until+"T00:00:00")
            .order("teile_id").limit(500);
          if(cursor!==null)q=q.gt("teile_id",cursor);
          const {data,error}=await q;
          if(error)throw error;
          if(!active)return;
          rows.push(...(data||[]));
          if(!data?.length||data.length<500)break;
          cursor=data[data.length-1].teile_id;
        }
        if(active)setSnapshot({key,rows,sources:sourceResult.data||[],updated:Date.now()});
      } catch(e) { if(active)setError({key,message:e?.message||"Unbekannter Fehler"}); }
      finally {if(active)setLoading(false);}
    }
    load();
    return()=>{active=false;};
  },[client,from,to,key,valid,refresh]);
  useEffect(()=>{setPage(0);setGroupFilter(null);},[from,to,site,branch,scope,search]);
  const branches=useMemo(()=>{
    const map=new Map();
    for(const r of snap?.rows||[])map.set(r.filiale,r.filialname);
    return [...map.entries()].sort((a,b)=>sortText(a[1],b[1]));
  },[snap]);
  const filtered=useMemo(()=>{
    const needle=search.trim().toLocaleLowerCase("de-AT");
    return (snap?.rows||[]).filter(r=>(site==="all"||(r.produktionsorte||[r.produktionsort]).includes(site)) &&
      (branch==="all"||r.filiale===branch) &&
      (scope==="all"||(scope==="review"?r.pruefen:!r.pruefen&&(scope==="own"?r.eigenstandort:!r.eigenstandort))) &&
      (!needle||[r.teile_id,r.auftrag,r.artikel_nr,r.artikel,r.filialname,locations(r),stationNames(r)].join(" ").toLocaleLowerCase("de-AT").includes(needle)));
  },[snap,site,branch,scope,search]);
  const groups=useMemo(()=>{
    const map=new Map();
    for(const r of filtered){
      if(r.pruefen)continue;
      const k=JSON.stringify([r.produktionsort,r.filiale,r.artikel_nr]);
      const g=map.get(k)||{key:k,produktionsort:r.produktionsort,filiale:r.filiale,filialname:r.filialname,artikel_nr:r.artikel_nr,artikel:r.artikel,eigenstandort:r.eigenstandort,count:0};
      g.count++;map.set(k,g);
    }
    return [...map.values()].sort((a,b)=>sortText(a.produktionsort,b.produktionsort)||sortText(a.filialname,b.filialname)||b.count-a.count||sortText(a.artikel_nr,b.artikel_nr));
  },[filtered]);
  const details=useMemo(()=>filtered.filter(r=>!groupFilter||(!r.pruefen&&JSON.stringify([r.produktionsort,r.filiale,r.artikel_nr])===groupFilter)).slice().sort((a,b)=>b.erster_scan.localeCompare(a.erster_scan)||sortText(a.teile_id,b.teile_id)),[filtered,groupFilter]);
  const pageSize=50, pageCount=Math.max(1,Math.ceil(details.length/pageSize)), currentPage=Math.min(page,pageCount-1);
  const review=filtered.filter(r=>r.pruefen).length;
  const countSite=s=>filtered.filter(r=>!r.pruefen&&r.produktionsort===s).length;
  const exportRows=()=>{
    const book=XLSX.utils.book_new();
    const overview=groups.map(g=>({"Produktionsstandort":g.produktionsort,"Herkunftsfiliale":g.filialname,"Filialnummer":g.filiale,"Artikelnummer":g.artikel_nr,"Artikel":g.artikel||"", "Leistungsart":g.eigenstandort?"Eigenstandort":"Filialleistung","Eindeutige Teile-IDs":g.count}));
    const single=filtered.map(r=>({"Produktionsstandort":locations(r),"Herkunftsfiliale":r.filialname,"Filialnummer":r.filiale,"Artikelnummer":r.artikel_nr,"Artikel":r.artikel||"","Teile-ID":r.teile_id,"Auftrag":r.auftrag,"Erster Produktionsscan":ts(r.erster_scan),"Letzter Produktionsscan":ts(r.letzter_scan),"Stationen":stationNames(r),"Scanereignisse":r.scananzahl,"Leistungsart":scopeLabel(r)}));
    XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(overview),"Artikelübersicht");
    XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(single),"Einzelteile");
    XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([["Zeitraum",from,to],["Regel","Nur Zentralscans, eine Teile-ID je Erstscan. Mehrdeutige IDs nicht in der Artikelübersicht."],["Einheit","Eindeutige Teile-IDs; keine Preise oder Buchung."],["Wiener Neustadt","Zunächst nur eigene Ware aus AUTOMAX-Fertigmeldungen."],["Ausgenommen","Neunkirchen, Guntramsdorf, Pottendorf, Leobersdorf: nur Auftragsverfolgung."],["Datenstand",new Date(snap.updated).toLocaleString("de-AT",{timeZone:"Europe/Vienna"})]]),"Hinweise");
    XLSX.writeFile(book,"DieTex_Interne_Verrechnung_"+from+"_"+to+".xlsx");
  };
  return <section className="space-y-4">
    <div className={panel+" flex flex-wrap items-start justify-between gap-3"}>
      <div><h1 className="text-2xl font-black">Interne Verrechnung</h1><p className="mt-1 text-sm text-slate-600">Produktionsleistungen der Zentralen nach Herkunftsfiliale und Artikel</p></div>
      <div className="flex flex-wrap gap-2"><button className={btn} disabled={loading||!valid} onClick={()=>setRefresh(x=>x+1)}><RefreshCw size={16}/>Aktualisieren</button><button className={btn+" border-blue-700 bg-blue-700 text-white hover:bg-blue-800"} disabled={!snap||loading||!valid||!!error||!filtered.length} onClick={exportRows}><Download size={16}/>Excel exportieren</button></div>
    </div>
    <div className="grid gap-3 md:grid-cols-2">{sites.map(s=>{
      const sources=(snap?.sources||[]).filter(r=>ownStation(r.station,s));
      const last=sources.map(r=>r.last_success_at).filter(Boolean).sort().at(-1);
      return <article key={s} className={panel}><div className="flex items-start justify-between gap-2"><div><h2 className="text-lg font-black">{s}</h2><p className="mt-1 text-xs text-slate-500">{last?"Letzter Import: "+new Date(last).toLocaleString("de-AT",{timeZone:"Europe/Vienna"}):snap?"Produktionsdaten noch nicht angebunden":"Datenquelle wird geprüft"}</p></div><span className={"rounded-full px-2.5 py-1 text-xs font-bold "+(last?"bg-emerald-100 text-emerald-800":"bg-amber-100 text-amber-900")}>{last?"Datenquelle vorhanden":snap?"Nicht angebunden":"…"}</span></div><div className="mt-3 text-3xl font-black tabular-nums">{snap?(last||countSite(s)>0?fmt(countSite(s)):"–"):"–"}</div><p className="mt-1 text-xs text-slate-500">Eindeutige Teile-IDs im Filter</p></article>;
    })}</div>
    <div className={panel+" flex flex-wrap items-end gap-3"}>
      <label className="grid gap-1 text-xs font-bold text-slate-600">Produktionsdatum von<input type="date" min={START} value={from} onChange={e=>setFrom(e.target.value)} className={ctl}/></label>
      <label className="grid gap-1 text-xs font-bold text-slate-600">Bis<input type="date" min={from||START} value={to} onChange={e=>setTo(e.target.value)} className={ctl}/></label>
      <button className={btn} onClick={()=>{setFrom(day());setTo(day());}}>Heute</button><button className={btn} onClick={()=>{setFrom(monthStart(day()));setTo(day());}}>Dieser Monat</button>
      <label className="grid gap-1 text-xs font-bold text-slate-600">Produktionsstandort<select className={ctl} value={site} onChange={e=>setSite(e.target.value)}><option value="all">Alle Zentralen</option>{sites.map(s=><option key={s}>{s}</option>)}</select></label>
      <label className="grid gap-1 text-xs font-bold text-slate-600">Herkunftsfiliale<select className={ctl} value={branch} onChange={e=>setBranch(e.target.value)}><option value="all">Alle Filialen</option>{branches.map(([id,name])=><option key={id} value={id}>{name} ({id})</option>)}</select></label>
      <label className="grid gap-1 text-xs font-bold text-slate-600">Leistungsart<select className={ctl} value={scope} onChange={e=>setScope(e.target.value)}><option value="all">Alle gescannten Teile</option><option value="external">Für andere Filialen</option><option value="own">Eigenstandort</option><option value="review">Zu prüfen</option></select></label>
      <label className="grid min-w-[180px] flex-1 gap-1 text-xs font-bold text-slate-600">Artikel / Teile-ID / Auftrag<div className="flex items-center gap-2 rounded-xl border border-slate-300 px-3"><Search size={16}/><input className="min-h-10 w-full bg-transparent text-sm outline-none" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Suchen"/></div></label>
    </div>
    <p className="px-1 text-sm text-slate-600">Nur tatsächliche Produktionsscans zählen zur Zentralleistung. Fertigmeldung oder Ausgabe ohne Zentralscan gilt laut Verrechnungsregel als Filialbearbeitung, nicht als Zentralleistung. Eine Teile-ID wird ab 21.12.2026 beim ersten erfassten Produktionsscan einmal gezählt. Neunkirchen, Guntramsdorf, Pottendorf und Leobersdorf sind von der internen Verrechnung ausgenommen. Preise und Stück-/kg-Faktoren sind noch nicht hinterlegt.</p>
    {!valid?<p className={panel+" text-amber-900"}>Bitte einen Zeitraum ab 21.12.2026 (maximal 93 Tage) auswählen.</p>:error?.key===key?<p className={panel+" text-red-700"} role="alert">Daten konnten nicht geladen werden. Bitte aktualisieren.</p>:!snap?<p className={panel}>Produktionsdaten werden geladen …</p>:<>
      <div className="grid gap-3 sm:grid-cols-3">
        {[["Erfasste Teile-IDs",filtered.length],["Davon für andere Filialen",filtered.filter(r=>!r.pruefen&&!r.eigenstandort).length],["Zu prüfen",review]].map(([label,n])=><div key={label} className={panel}><div className="text-sm font-bold text-slate-500">{label}</div><div className="mt-1 text-2xl font-black tabular-nums">{fmt(n)}</div></div>)}
      </div>
      {review>0&&<p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Mehrdeutige Teile-IDs sind in den Einzelteilen sichtbar, aber nicht in der Artikelübersicht enthalten.</p>}
      <div className={panel}><div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-lg font-black">Artikelübersicht je Filiale</h2><span className="text-sm text-slate-500">{fmt(groups.length)} Positionen</span></div>
        <div className="max-h-[520px] overflow-auto"><table className="w-full text-left text-sm"><thead className="sticky top-0 bg-slate-100 text-slate-600"><tr>{["Produktionsstandort","Herkunftsfiliale","Artikel-Nr.","Artikel","Leistungsart","Teile-IDs"].map(h=><th key={h} className="px-3 py-2">{h}</th>)}</tr></thead><tbody>
          {groups.map(g=><tr key={g.key} className={"border-b last:border-0 "+(groupFilter===g.key?"bg-blue-50":"hover:bg-slate-50")}><td className="px-3 py-2">{g.produktionsort}</td><td className="px-3 py-2 font-semibold">{g.filialname}</td><td className="px-3 py-2">{g.artikel_nr}</td><td className="px-3 py-2">{g.artikel||"–"}</td><td className="px-3 py-2 text-slate-500">{g.eigenstandort?"Eigenstandort":"Filialleistung"}</td><td className="px-3 py-2"><button className="font-black text-blue-700 underline decoration-dotted" onClick={()=>{setGroupFilter(groupFilter===g.key?null:g.key);setPage(0);}} title="Einzelteile anzeigen">{fmt(g.count)}</button></td></tr>)}
        </tbody></table>{!groups.length&&<p className="p-3 text-sm text-slate-500">Keine eindeutigen Produktionsleistungen im Filter.</p>}</div>
      </div>
      <div className={panel}><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-black">Einzelteile · {fmt(details.length)}</h2><div className="flex gap-2 items-center">{groupFilter&&<button className={btn} onClick={()=>{setGroupFilter(null);setPage(0)}}>Alle Einzelteile</button>}<span className="text-xs text-slate-500">Seite {currentPage+1} / {pageCount}</span><button className={btn} disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Zurück</button><button className={btn} disabled={currentPage>=pageCount-1} onClick={()=>setPage(currentPage+1)}>Weiter</button></div></div>
        <div className="overflow-auto"><table className="w-full whitespace-nowrap text-left text-sm"><thead className="bg-slate-100 text-slate-600"><tr>{["Erster Produktionsscan","Standort / Station","Herkunftsfiliale","Teile-ID","Auftrag","Artikel-Nr.","Artikel","Scans","Leistungsart"].map(h=><th key={h} className="px-3 py-2">{h}</th>)}</tr></thead><tbody>{details.slice(currentPage*pageSize,(currentPage+1)*pageSize).map(r=><tr key={r.teile_id} className="border-b last:border-0 hover:bg-slate-50"><td className="px-3 py-2">{ts(r.erster_scan)}</td><td className="px-3 py-2"><strong>{locations(r)}</strong><div className="text-xs text-slate-500">{stationNames(r)}</div></td><td className="px-3 py-2">{r.filialname}</td><td className="px-3 py-2 font-semibold">{r.teile_id}</td><td className="px-3 py-2">{r.auftrag||"–"}</td><td className="px-3 py-2">{r.artikel_nr||"–"}</td><td className="max-w-[280px] whitespace-normal px-3 py-2">{r.artikel||"–"}</td><td className="px-3 py-2" title={"Letzter Scan: "+ts(r.letzter_scan)}>{r.scananzahl}</td><td className={"px-3 py-2 "+(r.pruefen?"font-bold text-amber-800":"text-slate-600")}>{scopeLabel(r)}</td></tr>)}</tbody></table>{!details.length&&<p className="px-3 py-4 text-sm text-slate-500">Keine Einzelteile im Filter.</p>}</div>
      </div>
      <p className="text-xs text-slate-500">Daten geladen: {new Date(snap.updated).toLocaleString("de-AT",{timeZone:"Europe/Vienna"})}{loading?" · Aktualisierung läuft":""}. Die Übersicht ist eine Mengenbasis, keine fertige Abrechnung.</p>
    </>}
  </section>;
}
