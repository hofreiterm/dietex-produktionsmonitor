import React,{useEffect,useMemo,useState} from "react";
import * as XLSX from "xlsx";
import {monthlyWorkdays,monthlyHours,vehicleMonthSummary} from "./fleet-month-report.js";
import {TOUR_FIELDS} from "./fleet-planning.js";
const control="min-w-[78px] w-full rounded border border-slate-300 px-2 py-1.5 text-sm bg-white";
const btn="rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold bg-white disabled:opacity-50";
const fmt=n=>n==null?"–":Number(n).toLocaleString("de-AT",{minimumFractionDigits:2,maximumFractionDigits:2});
const date=d=>d.split("-").reverse().join(".");
const columns=[["task","Tätigkeit / Tour","text"],["before","AZ Firma vorher (h)","number"],["start1","Abfahrt 1","time"],["end1","Rückkehr 1","time"],["start2","Abfahrt 2","time"],["end2","Rückkehr 2","time"],["pause","Pause (h)","number"],["after","AZ Firma nachher (h)","number"],];
export default function FleetMonthReport({client,month,driver,driverName,trips,editAllowed,onDraftChange}){
  const [tours,setTours]=useState(null),[error,setError]=useState(false),[edits,setEdits]=useState({});
  useEffect(()=>{let active=true;setTours(null);setError(false);client.from("fleet_tours").select(TOUR_FIELDS).order("code").then(({data,error})=>{if(!active)return;if(error)setError(true);else setTours(data||[])}).catch(()=>{if(active)setError(true)});return()=>{active=false}},[client]);
  const source=useMemo(()=>tours?monthlyWorkdays(month,trips,tours):[],[month,trips,tours]);
  const rows=source.map(row=>({...row,...edits[row.date]}));
  function update(day,k,v){setEdits(old=>({...old,[day]:{...old[day],[k]:v}}));onDraftChange?.(true);}
  const totals=rows.map(monthlyHours);
  const known=totals.filter(r=>r.total!==null);
  const incomplete=rows.filter((r,i)=>(r.task||r.sourceCount)&&totals[i].total===null).length;
  function download(){
    const headers=["Datum",...columns.map(c=>c[1]),"FZ netto (h)","AZ Firma (h)","AZ Tag gesamt (h)","Diäten (€)","Prüfhinweis"];
    const values=rows.map((r,i)=>[date(r.date),...columns.map(([k,,kind])=>r[k]===""?null:kind==="number"?Number(r[k]):r[k]),totals[i].travel,totals[i].company,totals[i].total,totals[i].diet,r.issue||""]);
    const wb=XLSX.utils.book_new();
    const sheet=XLSX.utils.aoa_to_sheet([["DieTex · Monatsstundenliste (Entwurf)"],["Fahrer",driverName,"Monat",month],["Vorbelegte Pausen/AZ Firma prüfen. Diäten: FZ netto × 2,50 €. Keine Lohnabrechnung."],headers,...values]);
    sheet["!cols"]=headers.map((h,i)=>({wch:i===1?36:i===headers.length-1?48:Math.max(14,h.length+2)}));
    XLSX.utils.book_append_sheet(wb,sheet,"Monatsstunden");
    XLSX.writeFile(wb,"Monatsstundenliste_Entwurf_"+month+"_"+driverName.replace(/[^\p{L}\p{N}-]+/gu,"_")+".xlsx");
    onDraftChange?.(false);
  }
  if(driver==="all")return <div className="rounded-xl border bg-white p-4">Bitte einen Fahrer auswählen.</div>;
  if(error)return <div role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">Tourenstamm konnte nicht geladen werden. Keine Monatsliste erzeugt.</div>;
  if(!tours)return <div className="rounded-xl border bg-white p-4">Stundenliste wird aus dem Fahrtenbuch erzeugt …</div>;
  return <div className="space-y-3 rounded-xl border bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-black">Monatsstundenliste · Entwurf</h2><p className="text-sm text-slate-600">{driverName} · {month} · {trips.length} protokollierte Fahrten</p></div><div className="flex gap-2"><button type="button" className={btn} disabled={!Object.keys(edits).length} onClick={()=>{if(window.confirm("Entwurfskorrekturen verwerfen?")){setEdits({});onDraftChange?.(false)}}}>Zurücksetzen</button><button type="button" className={btn+" !bg-blue-700 !text-white"} onClick={download}>Excel herunterladen</button></div></div>
    <div className="flex flex-wrap gap-4 text-sm"><strong>{known.length} berechenbare Tage</strong><strong>{fmt(known.length?known.reduce((s,r)=>s+r.total,0):null)} h berechneter Entwurfs-Teilstand</strong><strong>{fmt(totals.some(r=>r.diet!==null)?totals.reduce((s,r)=>s+(r.diet??0),0):null)} € berechnete Diäten</strong>{incomplete>0&&<strong className="text-amber-800">{incomplete} Tage noch zu prüfen</strong>}</div>
    <p className="text-sm text-amber-900">Entwurf, nicht zur ungeprüften Lohnabrechnung. Excel-Werte werden übernommen; nur bei fehlender Quelle sind Pausen (0,5 h) und AZ Firma aus dem Tourenstamm Vorschlagswerte. Diäten = Netto-Fahrzeit × 2,50 € laut Excel; bei fehlender Fahrzeit bleiben sie offen. Korrekturen gelten für den Excel-Entwurf; die Originalfahrten werden nicht verändert. Fehlende, mehrdeutige oder überlappende Zeiten bleiben ohne Summe.</p>
    <div className="overflow-auto"><table className="w-full min-w-[1500px] text-sm"><thead className="bg-slate-100"><tr>{["Datum",...columns.map(c=>c[1]),"FZ netto (h)","AZ Firma (h)","AZ Tag gesamt (h)","Diäten (€)","Prüfhinweis"].map(h=><th key={h} className="p-2 text-left">{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr className="border-t" key={r.date}><td className="p-2 font-semibold">{date(r.date)}</td>{columns.map(([k,label,kind])=><td className="p-1" key={k}>{editAllowed?<input aria-label={date(r.date)+" "+label} className={control+(k==="task"?" min-w-[200px]":"")} type={kind} min={kind==="number"?0:undefined} step={kind==="number"?"0.01":undefined} value={r[k]} onChange={e=>{if(kind!=="number"||e.target.value===""||Number(e.target.value)>=0)update(r.date,k,e.target.value)}}/>:r[k]||"–"}</td>)}<td className="p-2">{fmt(totals[i].travel)}</td><td className="p-2">{fmt(totals[i].company)}</td><td className="p-2 font-bold">{fmt(totals[i].total)}</td><td className="p-2">{fmt(totals[i].diet)}</td><td className="p-2 text-xs text-amber-900">{r.issue||((r.task||r.sourceCount)&&totals[i].total===null?"Eingaben prüfen":"")}</td></tr>)}</tbody></table></div>
  </div>;
}
export function FleetKmSummary({month,trips,vehicles}){
  const rows=vehicleMonthSummary(trips,vehicles);
  return <div className="space-y-3 rounded-xl border bg-white p-4"><h2 className="text-xl font-black">Kilometerübersicht · {month}</h2><p className="text-sm text-slate-600">Aus dem Fahrtenbuch berechnet. Fehlende Kilometer werden nicht als 0 gewertet. Tank-/Mautrechnungen sind noch nicht angebunden.</p><div className="overflow-auto"><table className="w-full text-sm"><thead className="bg-slate-100"><tr>{["Fahrzeug","Fahrten","Mit KM","KM fehlen","Erfasste KM"].map(h=><th className="p-2 text-left" key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.key} className="border-t"><td className="p-2 font-semibold">{r.plate}</td><td className="p-2">{r.trips}</td><td className="p-2">{r.kmKnown}</td><td className="p-2 text-amber-900">{r.missing}</td><td className="p-2 font-bold">{r.km==null?"–":r.km.toLocaleString("de-AT")}</td></tr>)}</tbody></table>{!rows.length&&<p className="p-3 text-sm text-slate-500">Keine erfassten Fahrten.</p>}</div></div>;
}

