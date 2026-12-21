import React, {useEffect,useMemo,useState} from "react";

const panel="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm";
const button="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100";
const fmt=n=>Number(n||0).toLocaleString("de-AT");
const dayFmt=d=>d?new Intl.DateTimeFormat("de-AT",{weekday:"short",day:"2-digit",month:"2-digit",timeZone:"UTC"}).format(new Date(d+"T00:00:00Z")):"–";
const timeFmt=d=>d?new Intl.DateTimeFormat("de-AT",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Vienna"}).format(new Date(d)):"–";
const empty=()=>({offen:0,zentral:0,filialabschluss:0});
const sum=rows=>rows.reduce((a,r)=>({offen:a.offen+Number(r.offen||0),zentral:a.zentral+Number(r.zentral||0),filialabschluss:a.filialabschluss+Number(r.filialabschluss||0)}),empty());
const by=(rows,key)=>{const map=new Map();for(const r of rows){const k=key(r);if(!map.has(k))map.set(k,[]);map.get(k).push(r);}return [...map.entries()];};
const names=["Mo","Di","Mi","Do","Fr"];
const categories=["Bekleidung","Hemden","Verpackungsware","Teppiche / Leder / Schneiderei","Nicht zugeordnet"];
const categoryColors=["bg-indigo-600","bg-sky-500","bg-teal-500","bg-amber-500","bg-slate-400"];
function articleGroup(row){
  const n=String(row.artikel||"").split(/\r?\n/)[0].toLocaleLowerCase("de-AT").trim();
  const id=String(row.artikel_nr||"");
  if(id==="400137"||id==="500510"||id==="300126"||id==="400122"||/schneiderei|\bnäh\.?|\bteppich|\bleder|\bpelz|\bvelour|\breparatur|\bzip[p]?\b/.test(n))return categories[3];
  if(!n||/gutschein|hermes|gebühren|retoure|rekl[a.]|miete|verpackungspauschale|kleidersack|^diverses$/.test(n))return categories[4];
  if(/hemd|bluse/.test(n))return categories[1];
  if(/decke|polster|matratz|kissen|tuchent|leintuch|bett|vorhang|tisch|\btt\b|sitzauflage|handtuch|duschtuch|geschirrtuch|taschentuch|putztuch|microfaser|flachwäsch|frottee|haushaltswäsch|mangel|badematte|wc.matte|gardine|bezug|\bwäsche\b|\bwaschen\b/.test(n))return categories[2];
  if(/hose|rock|sakko|blazer|anzug|gilet|kleid|pulli|pullover|polo|weste|jacke|mantel|shirt|\btop\b|dirndl|schürze|overall|krawatte|fliege|schal|\btuch\b|hut|kappe|mütze|uniform|kasack|trenchcoat|tracht|stola|bolero|betrieb[s]?w[aä]sche/.test(n))return categories[0];
  return categories[4];
}

function TourRow({t,client,canEdit,onSaved}){
  const [editing,setEditing]=useState(false),[draft,setDraft]=useState([]),[original,setOriginal]=useState([]),[saving,setSaving]=useState(false),[message,setMessage]=useState("");
  const start=()=>{setOriginal([...t.abholzeiten]);setDraft(t.abholzeiten.map(x=>x?x.slice(0,5):""));setMessage("");setEditing(true);};
  const save=async()=>{
    if(!draft.some(Boolean)){setMessage("Mindestens eine Abholung pro Woche erforderlich.");return;}
    setSaving(true);setMessage("");
    try{
      const {data,error}=await client.rpc("warenverfolgung_tourplan_speichern",{p_pos:t.pos,p_bisher:original,p_neu:draft.map(x=>x||null)});
      if(error)throw error;
      if(data!==true){setMessage("Der Plan wurde zwischenzeitlich geändert. Bitte abbrechen und neu bearbeiten.");onSaved();return;}
      setEditing(false);setMessage("Gespeichert");onSaved();
    }catch{setMessage("Speichern fehlgeschlagen. Bitte erneut versuchen.");}
    finally{setSaving(false);}
  };
  return <tr className="border-b last:border-b-0"><td className="px-3 py-2 font-semibold">{t.name}</td>{t.direkt?<td colSpan={5} className="px-3 py-2 text-slate-600">Direktannahme · nächster Produktionstag</td>:t.abholzeiten.map((time,i)=><td key={i} className="px-3 py-2 tabular-nums">{editing?<input type="time" step="60" aria-label={t.name+" "+names[i]} disabled={saving} className="w-[110px] rounded-lg border border-slate-300 px-2 py-1" value={draft[i]||""} onChange={e=>setDraft(a=>a.map((v,j)=>j===i?e.target.value:v))}/>:time?time.slice(0,5):"–"}{editing&&draft[i]&&<button type="button" aria-label={t.name+" "+names[i]+" Abholung entfernen"} disabled={saving} className="ml-1 rounded border px-1 text-slate-500" onClick={()=>setDraft(a=>a.map((v,j)=>j===i?"":v))}>×</button>}</td>)}<td className={"px-3 py-2 text-xs "+(t.last_success_at?"text-slate-600":"font-bold text-amber-800")}>{t.last_success_at?timeFmt(t.last_success_at):"Nicht angebunden"}</td>{canEdit&&<td className="px-3 py-2 text-right">{!t.direkt&&(editing?<div className="flex items-center justify-end gap-1"><button type="button" disabled={saving} className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50" onClick={save}>{saving?"Speichert …":"Speichern"}</button><button type="button" disabled={saving} className={button} onClick={()=>{setEditing(false);setMessage("")}}>Abbrechen</button></div>:<button type="button" className={button} onClick={start}>Bearbeiten</button>)}{message&&<div role="status" className={"mt-1 whitespace-normal text-xs "+(message==="Gespeichert"?"text-emerald-700":"text-red-700")}>{message}</div>}</td>}</tr>;
}


function Metric({title,value,note,color="text-slate-900",onClick,active}){
  const cls=panel+" text-left "+(active?"ring-2 ring-blue-500 border-blue-300 ":"")+(onClick?"hover:bg-slate-50 cursor-pointer":"");
  const content=<><div className="text-sm font-bold text-slate-600">{title}</div><div className={"mt-2 text-3xl font-black tabular-nums "+color}>{value}</div><div className="mt-1 text-xs text-slate-500">{note}</div></>;
  return onClick?<button type="button" className={cls} onClick={onClick}>{content}</button>:<div className={cls}>{content}</div>;
}

export default function Bearbeitungsvorschau({client}){
  const [snapshot,setSnapshot]=useState(null),[error,setError]=useState(false),[refresh,setRefresh]=useState(0);
  const [day,setDay]=useState(""),[branch,setBranch]=useState(""),[groupFilter,setGroupFilter]=useState("");
  const [canEdit,setCanEdit]=useState(false);
  useEffect(()=>{
    let active=true,busy=false;
    const load=async()=>{
      if(!active||busy)return;busy=true;
      try{
        const {data,error}=await client.rpc("warenverfolgung_bearbeitungsvorschau");
        if(error||!data||!Array.isArray(data.touren)||!Array.isArray(data.gruppen)||!Array.isArray(data.tage)||!data.touren.length)throw error||new Error("Keine Datenfreigabe");
        if(active){setSnapshot(data);setError(false);}
        try{const permission=await client.rpc("warenverfolgung_tourplan_editierbar");if(active)setCanEdit(!permission.error&&permission.data===true);}catch{if(active)setCanEdit(false);}
      }catch{if(active)setError(true);}
      finally{busy=false;}
    };
    load();const tick=()=>{if(document.visibilityState==="visible")load()};
    const timer=setInterval(tick,60000);window.addEventListener("focus",tick);
    return()=>{active=false;clearInterval(timer);window.removeEventListener("focus",tick)};
  },[client,refresh]);
  const data=snapshot;
  const touren=data?.touren||[], tage=data?.tage||[], groups=data?.gruppen||[];
  const enabled=touren.filter(t=>t.last_success_at);
  const unknown=touren.filter(t=>!t.last_success_at);
  const old=enabled.filter(t=>Date.now()-Date.parse(t.last_success_at)>6*60*1000);
  const next=tage.find(d=>d>data?.heute)||tage[0]||"";
  const selected=day==="backlog"?day:tage.includes(day)?day:next;
  const nameFor=id=>touren.find(t=>t.filiale===id)?.name||id;
  const scoped=groups.filter(r=>!branch||r.filiale===branch);
  const totals=d=>sum(scoped.filter(r=>d==="backlog"?r.datum==null:r.datum===d));
  const selectedRows=scoped.filter(r=>selected==="backlog"?r.datum==null:r.datum===selected);
  const selectedTotals=sum(selectedRows);
  const perBranch=useMemo(()=>by(selectedRows,r=>r.filiale).map(([filiale,rows])=>({filiale,...sum(rows)})).sort((a,b)=>b.offen-a.offen),[selectedRows]);
  const perArticle=useMemo(()=>by(selectedRows,r=>JSON.stringify([r.artikel_nr,r.artikel])).map(([,rows])=>({artikel_nr:rows[0].artikel_nr,artikel:rows[0].artikel,...sum(rows)})).sort((a,b)=>b.offen-a.offen),[selectedRows]);
  const dailyGroups=d=>{const counts=Object.fromEntries(categories.map(g=>[g,0]));for(const r of scoped)if(d==="backlog"?r.datum==null:r.datum===d)counts[articleGroup(r)]+=Number(r.offen||0);return counts;};
  const [articleQuery,setArticleQuery]=useState("");
  const q=articleQuery.trim().toLocaleLowerCase("de-AT");
  const filtered=perArticle.filter(r=>(!groupFilter||articleGroup(r)===groupFilter)&&(!q||[r.artikel,r.artikel_nr].some(x=>String(x||"").toLocaleLowerCase("de-AT").includes(q))));
  const selectedLabel=selected==="backlog"?"Rückstand · rechnerisch überfällig":dayFmt(selected);
  return <section className="space-y-4">
    <header className={panel+" flex flex-wrap items-start justify-between gap-3"}>
      <div><h1 className="text-2xl font-black">Bearbeitungsvorschau · Lafnitz</h1><p className="mt-1 text-sm text-slate-600">Putzerei · Warenannahmen nach Tour und nächstem Produktionstag · Montag bis Donnerstag</p></div>
      <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-slate-500">Stand: {timeFmt(data?.stand)}</span><button type="button" className={button} onClick={()=>setRefresh(x=>x+1)}>Aktualisieren</button><button type="button" className={button} onClick={()=>client.auth.signOut({scope:"local"})}>Abmelden</button></div>
    </header>
    {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">Vorschau konnte nicht aktualisiert werden. {data?"Letzter erfolgreicher Stand wird angezeigt.":"Bitte erneut versuchen."}</p>}
    {!data&&!error&&<div className={panel}>Vorschau wird berechnet …</div>}
    {data&&<>
      <div className={panel+" flex flex-wrap items-center justify-between gap-3"}>
        <label className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-700">Filiale<select className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm" value={branch} onChange={e=>setBranch(e.target.value)}><option value="">Alle angebundenen Standorte</option>{enabled.map(t=><option key={t.pos} value={t.filiale}>{t.name}</option>)}</select></label>
        <span className="text-sm text-slate-600"><strong>{enabled.length} / {touren.length}</strong> Standorte angebunden · {unknown.map(t=>t.name).join(", ")||"alle verbunden"}{unknown.length?" fehlen noch":""}</span>
      </div>
      {old.length>0&&<div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">Kassendaten älter als 6 Minuten: {old.map(t=>t.name).join(", ")}. Die Vorschau kann unvollständig sein.</div>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric title={"Heute · "+dayFmt(data.heute)} value={tage.includes(data.heute)?fmt(totals(data.heute).offen):"Kein Produktionstag"} note="Noch ohne Zentral- oder Filialabschluss" onClick={tage.includes(data.heute)?()=>setDay(data.heute):undefined} active={selected===data.heute}/>
        <Metric title={"Nächster Produktionstag · "+dayFmt(next)} value={fmt(totals(next).offen)} note="Erwartete offene Teile-IDs aus bisherigen Annahmen" color="text-blue-700" onClick={()=>setDay(next)} active={selected===next}/>
        <Metric title="Rückstand" value={fmt(totals("backlog").offen)} note="Frühere Soll-Termine ohne belegten Abschluss" color={totals("backlog").offen>0?"text-amber-700":"text-slate-900"} onClick={()=>setDay("backlog")} active={selected==="backlog"}/>
      </div>
      <div className={panel}>
        <h2 className="text-lg font-black">Nächste Produktionstage</h2>
        <p className="mt-1 text-xs text-slate-500">Nur bereits angenommene, noch offene Ware – keine Hochrechnung zukünftiger Annahmen. Tag auswählen für Details.</p>
        <div className="mt-3 overflow-x-auto"><table className="w-full text-sm text-left whitespace-nowrap">
          <thead className="bg-slate-100 text-slate-700"><tr><th className="px-3 py-3">Produktionstag</th>{categories.map((g,i)=><th key={g} className="px-3 py-3 text-right"><span className={"mr-1 inline-block h-2.5 w-2.5 rounded-full "+categoryColors[i]}/>{g}</th>)}<th className="px-3 py-3 text-right">Gesamt</th></tr></thead>
          <tbody>{[...tage,"backlog"].map(d=>{const c=dailyGroups(d);return <tr key={d} className={"border-b last:border-b-0 "+(selected===d?"bg-blue-50":"hover:bg-slate-50")}>
            <td className="px-3 py-2"><button type="button" className="font-bold text-blue-800 hover:underline" onClick={()=>{setDay(d);setGroupFilter("")}}>{d==="backlog"?"Rückstand":dayFmt(d)}</button></td>
            {categories.map(g=><td key={g} className="px-3 py-2 text-right tabular-nums"><button type="button" aria-label={(d==="backlog"?"Rückstand":dayFmt(d))+" "+g+" "+fmt(c[g])+" offen"} className={"min-w-[32px] rounded px-1 py-1 hover:bg-blue-100 "+(selected===d&&groupFilter===g?"bg-blue-200 font-black":"")} onClick={()=>{setDay(d);setGroupFilter(g)}}>{fmt(c[g])}</button></td>)}
            <td className="px-3 py-2 text-right font-black tabular-nums">{fmt(totals(d).offen)}</td></tr>})}</tbody>
        </table></div>
        <p className="mt-2 text-xs text-slate-500">Spalten zeigen offene Teile-IDs. Klicke auf eine Gruppenzahl, um die zugehörigen Artikel zu sehen. Nicht zugeordnet umfasst unklare Artikel und Positionen wie Gebühren oder Gutscheine.</p>
      </div>
      <div className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-black">{selectedLabel}</h2><span className="rounded-full bg-blue-100 px-3 py-1 text-sm font-bold text-blue-900">{fmt(selectedTotals.offen)} offen</span></div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600"><span>{fmt(selectedTotals.zentral)} bereits zentral erfasst</span><span>{fmt(selectedTotals.filialabschluss)} ohne Zentralscan fertiggemeldet / ausgegeben</span></div>
        {selected==="backlog"&&<p className="mt-2 text-sm text-amber-800">Rückstand ist kein bestätigter Bestand in Lafnitz. Er wird nicht automatisch einem neuen Arbeitstag zugeschlagen.</p>}
        <div className="mt-4 overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm">
          <thead className="bg-slate-100 text-slate-600"><tr>{["Filiale","Offen","Zentral erfasst","Fertig / ausgegeben ohne Zentralscan"].map((x,i)=><th className={"px-3 py-2 "+(i?"text-right":"")} key={x}>{x}</th>)}</tr></thead>
          <tbody>{perBranch.map(r=><tr key={r.filiale} className="border-b last:border-b-0"><td className="px-3 py-2 font-semibold">{nameFor(r.filiale)}</td><td className="px-3 py-2 text-right font-black text-blue-800">{fmt(r.offen)}</td><td className="px-3 py-2 text-right">{fmt(r.zentral)}</td><td className="px-3 py-2 text-right">{fmt(r.filialabschluss)}</td></tr>)}</tbody>
        </table>{!perBranch.length&&<p className="py-3 text-sm text-slate-500">Derzeit keine passenden Annahmen.</p>}</div>
      </div>
      <div className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-black">Artikel für {selectedLabel}</h2><div className="flex flex-wrap gap-2"><select aria-label="Artikelgruppe auswählen" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" value={groupFilter} onChange={e=>setGroupFilter(e.target.value)}><option value="">Alle Artikelgruppen</option>{categories.map(g=><option key={g} value={g}>{g}</option>)}</select><input aria-label="Artikel suchen" placeholder="Artikel oder Art.-Nr." className="rounded-xl border border-slate-300 px-3 py-2 text-sm" value={articleQuery} onChange={e=>setArticleQuery(e.target.value)}/></div></div>
        <div className="mt-3 max-h-[480px] overflow-auto"><table className="w-full text-left text-sm"><thead className="sticky top-0 bg-slate-100 text-slate-600"><tr><th className="px-3 py-2">Artikel</th><th className="px-3 py-2 text-right">Offen</th><th className="px-3 py-2 text-right">Zentral erfasst</th></tr></thead><tbody>{categories.map((g,i)=>{const rows=filtered.filter(r=>articleGroup(r)===g);return rows.length?<React.Fragment key={g}><tr className="bg-slate-50 border-y"><td className="px-3 py-2 font-black"><span className={"mr-2 inline-block h-2.5 w-2.5 rounded-full "+categoryColors[i]}/>{g}</td><td className="px-3 py-2 text-right font-black">{fmt(sum(rows).offen)}</td><td className="px-3 py-2 text-right font-bold">{fmt(sum(rows).zentral)}</td></tr>{rows.map(r=><tr key={JSON.stringify([r.artikel_nr,r.artikel])} className="border-b last:border-b-0"><td className="px-3 py-2 font-semibold">{r.artikel||"–"}<div className="text-xs font-normal text-slate-500">{r.artikel_nr||"–"}</div></td><td className="px-3 py-2 text-right font-bold text-blue-800">{fmt(r.offen)}</td><td className="px-3 py-2 text-right">{fmt(r.zentral)}</td></tr>)}</React.Fragment>:null})}</tbody></table>{!filtered.length&&<p className="py-3 text-sm text-slate-500">Keine Artikel zu dieser Auswahl.</p>}</div>
      </div>
      <details className={panel}><summary className="cursor-pointer text-lg font-black">Tourenplan &amp; Datenabdeckung</summary>
        <p className="mt-2 text-sm text-slate-600">Abholzeit = Annahmeschluss für diese Tour; Anlieferung am selben Tag angenommen. Lafnitz: ohne Tour. Mo → Di · Di → Mi · Mi → Do · Do/Fr → Mo.</p>
        {canEdit&&<p className="mt-2 text-sm text-slate-600">Je Filiale bearbeiten und speichern. Leeres Zeitfeld = keine Abholung. Die Änderung gilt für den wiederkehrenden Wochenplan und berechnet alle offenen Soll-Termine neu; Lafnitz bleibt Direktannahme.</p>}
        <div className="mt-4 overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm"><thead className="bg-slate-100 text-slate-600"><tr>{["Filiale",...names,"Kassendaten",...(canEdit?["Aktion"]:[])].map(x=><th key={x} className="px-3 py-2">{x}</th>)}</tr></thead><tbody>{touren.map(t=><TourRow key={t.pos} t={t} client={client} canEdit={canEdit} onSaved={()=>setRefresh(x=>x+1)}/>)}</tbody></table></div>
      </details>
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><strong>Planungsgrundlage:</strong> Annahmen ab 18.12.2026; jede importierte Teile-ID wird einem Soll-Termin zugeordnet. Die tatsächliche Abholung oder der Eingang in Lafnitz ist damit nicht bestätigt. Noch nicht gemeldete Eigenproduktion kann die Vorschau überhöhen; Sammelpositionen können physische Stückzahlen unterschätzen. Feiertage, Betriebsurlaub, Sondertouren und zukünftige Annahmen sind im Regelplan noch nicht berücksichtigt.</div>
    </>}
  </section>;
}
