import React, {useEffect,useState} from "react";
import { centralEvidence } from "./scan-process.js";

export const branchFields="teil_key,filiale,teile_id,auftrag,artikel_nr,artikel,angenommen_am,abgeholt,abgeholt_am,storniert,zentral_am,zentral_station";
const panel="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm";
const control="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm";
const btn="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50";
const num=v=>Number(v||0).toLocaleString("de-AT");
const time=v=>v?v.slice(8,10)+"."+v.slice(5,7)+"."+v.slice(0,4)+" "+v.slice(11,19):"–";
const sync=v=>v?new Intl.DateTimeFormat("de-AT",{dateStyle:"short",timeStyle:"medium",timeZone:"Europe/Vienna"}).format(new Date(v)):"–";
const shift=(day,offset)=>{const d=new Date(day+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10)};
const modes=[["open","Offen · letzte 30 Tage"],["accepted","Angenommen im Zeitraum"],["central","Zentral erfasst im Zeitraum"],["issued","Ausgegeben im Zeitraum"],["old","Offene Altdaten"],["cancelled","Stornierte Annahmen im Zeitraum"]];
function PartStatus({r}){
  const [label,color]=r.storniert?["Storniert","bg-slate-100 text-slate-600"]:r.abgeholt?["Ausgegeben laut Kasse","bg-emerald-100 text-emerald-800"]:r.filiale==="823"?["Ausgabe offen","bg-slate-100 text-slate-700"]:r.zentral_am?[centralEvidence(r),"bg-blue-100 text-blue-800"]:[centralEvidence(r),"bg-slate-100 text-slate-700"];
  return <span className={"inline-block rounded-full px-2 py-1 text-xs font-bold "+color}>{label}</span>;
}
export function BranchPartTable({rows,description}){
  if(!rows.length)return <p className="py-4 text-sm text-slate-500">{description||"Keine passenden Filialdatensätze."}</p>;
  return <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm">
    <thead className="border-b bg-slate-100 text-slate-600"><tr>{["Filiale","Teile-ID","Auftrag","Artikel","Annahme","Zentralscan","Kassenausgabe","Status"].map(x=><th key={x} className="px-3 py-2">{x}</th>)}</tr></thead>
    <tbody>{rows.map(r=><tr key={r.teil_key} className="border-b last:border-b-0 hover:bg-slate-50">
      <td className="px-3 py-2">{r.filiale}</td><td className="px-3 py-2 font-semibold">{r.teile_id}</td><td className="px-3 py-2">{r.auftrag}</td>
      <td className="max-w-[240px] whitespace-normal px-3 py-2">{r.artikel||"–"}<div className="text-xs text-slate-500">{r.artikel_nr}</div></td>
      <td className="px-3 py-2 tabular-nums">{time(r.angenommen_am)}</td>
      <td className="px-3 py-2 tabular-nums">{r.filiale==="823"?"Nicht vorgesehen":<>{time(r.zentral_am)}{r.zentral_station&&<div className="text-xs text-slate-500">{r.zentral_station}</div>}</>}</td>
      <td className="px-3 py-2 tabular-nums">{r.abgeholt?(r.abgeholt_am?time(r.abgeholt_am):"Ohne Zeitangabe"):"–"}</td>
      <td className="px-3 py-2"><PartStatus r={r}/></td>
    </tr>)}</tbody>
  </table></div>;
}
const formatDuration=(hours,n)=>hours==null||!n?"–":(Number(hours)<24?Number(hours).toLocaleString("de-AT",{maximumFractionDigits:1})+" h":(Number(hours)/24).toLocaleString("de-AT",{maximumFractionDigits:1})+" Tage")+" (n="+num(n)+")";
const pageSize=100;
export default function Filialverfolgung({client,from,to,today,rangeOK,refresh,clock}){
  const dateKey=from+"|"+to;
  const [stats,setStats]=useState(null);
  const [statsError,setStatsError]=useState(false);
  const [branch,setBranch]=useState("");
  const [mode,setMode]=useState("open");
  const [page,setPage]=useState(0);
  const [detail,setDetail]=useState(null);
  const [detailError,setDetailError]=useState(false);
  const rows=stats?.key===dateKey?stats.rows:undefined;
  const selected=rows?.find(r=>r.filiale===branch)||rows?.[0];
  const branchId=selected?.filiale;
  useEffect(()=>{
    if(!rangeOK)return;
    let active=true,busy=false;
    const load=async()=>{
      if(!active||busy)return;
      busy=true;
      try{
        const {data,error}=await client.rpc("warenverfolgung_filialauswertung",{p_von:from,p_bis:to});
        if(error)throw error;
        if(active){setStats({key:dateKey,rows:data||[]});setStatsError(false);}
      }catch{if(active){setStatsError(true);setStats(null);}}
      finally{busy=false;}
    };
    load();
    const update=()=>{if(document.visibilityState==="visible")load()};
    const timer=window.setInterval(update,30000);
    window.addEventListener("focus",update);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",update)};
  },[client,from,to,dateKey,rangeOK,refresh]);
  useEffect(()=>{setPage(0)},[dateKey,branchId,mode,today]);
  const detailKey=[branchId,mode,dateKey,today,page].join("|");
  useEffect(()=>{
    if(!rangeOK||!branchId)return;
    let active=true,busy=false;
    const load=async()=>{
      if(!active||busy)return;
      busy=true;
      try{
        let query=client.from("warenverfolgung_filialverlauf").select(branchFields,{count:"exact"}).eq("filiale",branchId);
        let dateColumn="angenommen_am";
        if(mode==="open"||mode==="old"){
          query=query.eq("storniert",false).eq("abgeholt",false);
          const cut=shift(today,-30)+"T00:00:00";
          query=mode==="open"?query.gte("angenommen_am",cut):query.lt("angenommen_am",cut);
        }else{
          query=query.eq("storniert",mode==="cancelled");
          if(mode==="issued"){dateColumn="abgeholt_am";query=query.eq("abgeholt",true);}
          if(mode==="central")dateColumn="zentral_am";
          query=query.gte(dateColumn,from+"T00:00:00").lt(dateColumn,shift(to,1)+"T00:00:00");
        }
        const {data,error,count}=await query.order(dateColumn,{ascending:false}).order("teil_key").range(page*pageSize,(page+1)*pageSize-1);
        if(error)throw error;
        if(active){setDetail({key:detailKey,rows:data||[],count:count||0});setDetailError(false);}
      }catch{if(active){setDetailError(true);setDetail(null);}}
      finally{busy=false;}
    };
    load();
    const update=()=>{if(document.visibilityState==="visible")load()};
    const timer=window.setInterval(update,30000);
    window.addEventListener("focus",update);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",update)};
  },[client,branchId,mode,from,to,today,page,detailKey,rangeOK,refresh]);
  const current=detail?.key===detailKey?detail:null;
  if(!rangeOK)return null;
  return <div className="space-y-3">
    <div className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-xl font-black">Filialverfolgung</h2><p className="mt-1 text-sm text-slate-600">Nur Filialannahmen ab 18.12.2026 · Annahme und Ausgabe im gewählten Zeitraum</p></div></div>
      {statsError?<p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">Filialdaten konnten nicht geladen werden.</p>:!rows?<p className="py-3 text-sm text-slate-500">Filialdaten werden geladen …</p>:!rows.length?<p className="py-3 text-sm text-slate-500">Noch keine Filiale angebunden.</p>:<>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{rows.map(r=>{
          const fresh=r.last_success_at&&(clock-Date.parse(r.last_success_at))/60000<6;
          return <div key={r.filiale} className="rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-black">{r.name} · {r.filiale}</span><span className={"rounded-full px-2 py-1 text-xs font-bold "+(fresh?"bg-emerald-100 text-emerald-800":"bg-amber-100 text-amber-900")}>{fresh?"Übertragung aktuell":r.last_success_at?"Übertragung älter":"Noch kein Import"}</span></div>
            <div className="mt-2 text-xs text-slate-600">Letzter Import: <strong>{sync(r.last_success_at)}</strong> · {r.source_rows==null?"–":num(r.source_rows)} Quelldatensätze</div>
            <div className="mt-1 text-xs text-slate-600">{r.filiale==="823"?"Nur Annahme und Kundenausgabe · keine Rücklieferungswarnung":<>{r.ruecklieferung_noetig?"Rücklieferung erforderlich":"Kein Rücklieferungsscan erforderlich"} · {r.fristwarnungen?"Fristwarnungen aktiv":"Fristwarnungen aus"}</>}</div>
          </div>;
        })}</div>
        <div className="mt-4 overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm"><thead className="border-b bg-slate-100 text-slate-600"><tr>{["Filiale","Angenommen","Zentral erfasst","Ausgegeben","Offen ≤ 30 Tage","Offene Altdaten","Storniert*"].map((x,i)=><th className={"px-3 py-2 "+(i?"text-right":"")} key={x}>{x}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.filiale} className="border-b last:border-b-0"><td className="px-3 py-2 font-bold">{r.name} ({r.filiale})</td>{[r.angenommen,r.zentral_erfasst,r.ausgegeben,r.offen_aktuell,r.offen_alt,r.storniert].map((n,i)=><td key={i} className={"px-3 py-2 text-right tabular-nums font-semibold "+(i===2?"text-emerald-700":i>=3?"text-slate-600":"")}>{r.filiale==="823"&&i===1?"–":r.last_success_at?num(n):"–"}</td>)}</tr>)}</tbody></table></div>
        <p className="mt-2 text-xs text-slate-500">Offen = laut Kasse nicht abgeholt, unabhängig vom ausgewählten Zeitraum. Altdaten sind kein bestätigter Warenbestand. *Stornierte Annahmen im Zeitraum; in den übrigen Zahlen nicht enthalten.</p>
        <div className="mt-4 overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm"><thead className="border-b bg-slate-100 text-slate-600"><tr><th className="px-3 py-2">Durchlaufzeit · Mittelwert</th><th className="px-3 py-2">Annahme → erste zentrale Erfassung</th><th className="px-3 py-2">Annahme → Kassenausgabe</th></tr></thead><tbody>{rows.map(r=><tr className="border-b last:border-b-0" key={r.filiale}><td className="px-3 py-2 font-bold">{r.name}</td><td className="px-3 py-2 tabular-nums">{r.filiale==="823"?"–":formatDuration(r.annahme_zentral_stunden,r.annahme_zentral_anzahl)}</td><td className="px-3 py-2 tabular-nums">{formatDuration(r.annahme_ausgabe_stunden,r.annahme_ausgabe_anzahl)}</td></tr>)}</tbody></table></div>
        <p className="mt-2 text-xs text-slate-500">Nur Vorgänge mit belegten Zeitstempeln und Abschluss im gewählten Zeitraum. n = Anzahl der berücksichtigten Teile.</p>
      </>}
    </div>
    {selected&&<div className={panel}><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-lg font-black">Filialteile im Detail</h3><div className="flex flex-wrap gap-2"><select value={selected.filiale} aria-label="Filiale" className={control} onChange={e=>{setBranch(e.target.value);setPage(0)}}>{rows.map(r=><option key={r.filiale} value={r.filiale}>{r.name} ({r.filiale})</option>)}</select><select value={mode} aria-label="Filialstatus" className={control} onChange={e=>{setMode(e.target.value);setPage(0)}}>{modes.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div></div>
      {mode==="old"&&<p className="mt-3 rounded-xl bg-amber-50 p-2 text-sm text-amber-900">Alte, nicht als abgeholt markierte Einträge. Keine Bestätigung, dass sich diese Ware noch im Betrieb befindet.</p>}
      <div className="mt-3">{detailError?<p role="alert" className="text-sm text-red-700">Filialteile konnten nicht geladen werden.</p>:!current?<p className="text-sm text-slate-500">Filialteile werden geladen …</p>:<>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-slate-500">{num(current.count)} Einträge · Seite {page+1} von {Math.max(1,Math.ceil(current.count/pageSize))}</span><div className="flex gap-2"><button type="button" className={btn} disabled={page===0} onClick={()=>setPage(v=>Math.max(0,v-1))}>Zurück</button><button type="button" className={btn} disabled={(page+1)*pageSize>=current.count} onClick={()=>setPage(v=>v+1)}>Weiter</button></div></div><BranchPartTable rows={current.rows}/>
      </>}</div>
    </div>}
  </div>;
}
