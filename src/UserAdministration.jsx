import React,{useEffect,useMemo,useState} from "react";
import {UserCog,Plus,Pencil,KeyRound,RefreshCw,Save,X,Copy} from "lucide-react";
const button="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold disabled:opacity-50";
const primary="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50";
const input="mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const fleetLabel={none:"Kein Zugriff",read:"Lesen",edit:"Lesen & bearbeiten"};
const date=value=>value?new Intl.DateTimeFormat("de-AT",{dateStyle:"short",timeStyle:"short"}).format(new Date(value)):"–";
const emptyRights={monitor:true,fleet:"none",leave:false,tourplan:false};
function RightsFields({value,onChange,disabled=false,invite=false}){
  const change=(key,val)=>onChange({...value,[key]:val,...(key==="monitor"&&!val?{fleet:"none",leave:false,tourplan:false}:{})});
  return <div className="grid gap-3 md:grid-cols-2">
    <label className="flex items-center gap-3 rounded-lg border p-3 font-bold"><input type="checkbox" checked={value.monitor} disabled={disabled||invite} onChange={e=>change("monitor",e.target.checked)}/> Produktionsmonitor freigeschaltet</label>
    <label className="block rounded-lg border p-3 text-sm font-bold">Fuhrpark<select aria-label="Fuhrparkrechte" className={input} disabled={disabled||!value.monitor} value={value.fleet} onChange={e=>change("fleet",e.target.value)}>{Object.entries(fleetLabel).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>
    <label className="flex items-center gap-3 rounded-lg border p-3 font-bold"><input type="checkbox" checked={value.leave} disabled={disabled||!value.monitor} onChange={e=>change("leave",e.target.checked)}/> Urlaubsliste Personal bearbeiten</label>
    <label className="flex items-center gap-3 rounded-lg border p-3 font-bold"><input type="checkbox" checked={value.tourplan} disabled={disabled||!value.monitor} onChange={e=>change("tourplan",e.target.checked)}/> Warenverfolgung – Abholzeiten bearbeiten</label>
  </div>;
}
export default function UserAdministration({client}){
  const [users,setUsers]=useState([]),[state,setState]=useState("loading"),[query,setQuery]=useState(""),[draft,setDraft]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(null),[link,setLink]=useState(null);
  async function invoke(body){
    // Session JWT and API key are supplied by the existing authenticated client.
    const {data,error}=await client.functions.invoke("monitor-user-admin",{body});
    if(error){
      let detail=null;try{detail=await error.context?.json();}catch{}
      throw Error(detail?.error||"Anfrage fehlgeschlagen. Bitte erneut versuchen.");
    }
    if(data?.error)throw Error(data.error);
    return data;
  }
  async function load(){
    setState("loading");
    try{const data=await invoke({action:"list"});setUsers(data.users||[]);setState("ready");}
    catch(e){setState("error");setMessage({error:true,text:e.message});}
  }
  useEffect(()=>{load();},[client]);
  const filtered=useMemo(()=>users.filter(u=>u.email.toLowerCase().includes(query.trim().toLowerCase())),[users,query]);
  function edit(u){setMessage(null);setLink(null);setDraft({...u,mode:"edit"});}
  function invite(){setMessage(null);setLink(null);setDraft({...emptyRights,email:"",mode:"invite"});}
  async function submit(event){
    event.preventDefault();if(!draft||busy)return;
    const creating=draft.mode==="invite";
    if(!creating&&!draft.monitor&&!window.confirm("Monitorzugriff für dieses Konto entziehen? Die gespeicherten Bereichsrechte werden ebenfalls entfernt."))return;
    setBusy(true);setMessage(null);setLink(null);
    try{
      const data=await invoke({action:creating?"invite":"set_roles",target:draft.id,email:draft.email,monitor:draft.monitor,fleet:draft.fleet,leave:draft.leave,tourplan:draft.tourplan});
      if(creating)setLink({email:data.email,url:data.link,kind:"Einladungslink"});
      setDraft(null);setMessage({error:false,text:creating?"Konto angelegt und freigeschaltet. Bitte Einladungslink persönlich weitergeben.":"Berechtigungen gespeichert."});
      await load();
    }catch(error){setMessage({error:true,text:error.message});}
    finally{setBusy(false);}
  }
  async function reset(user){
    if(busy||!user.monitor||user.admin)return;
    if(!window.confirm("Neuen persönlichen Passwortlink für "+user.email+" erstellen?"))return;
    setBusy(true);setMessage(null);setLink(null);
    try{const data=await invoke({action:"reset_link",target:user.id});setLink({email:data.email,url:data.link,kind:user.confirmed?"Passwortlink":"Einladungslink"});setMessage({error:false,text:"Link erstellt. Bitte ausschließlich an diese Person weitergeben."});}
    catch(error){setMessage({error:true,text:error.message});}finally{setBusy(false);}
  }
  async function copy(){try{await navigator.clipboard.writeText(link.url);setMessage({error:false,text:"Link kopiert."});}catch{setMessage({error:true,text:"Bitte den Link im Feld vollständig markieren und kopieren."});}}
  return <section className="mx-auto max-w-[1500px]">
    <header className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="rounded-xl bg-blue-50 p-3 text-blue-800"><UserCog size={26}/></div><div><h1 className="text-2xl font-black">Benutzerverwaltung</h1>{state==="ready"&&<p className="text-sm text-slate-600">{users.filter(u=>u.monitor).length} freigeschaltete Konten · {users.length} Benutzer</p>}</div></div>{state==="ready"&&<button type="button" className={primary} disabled={busy||Boolean(draft)} onClick={invite}><Plus size={19}/> Benutzer hinzufügen</button>}</header>
    {message&&<div role={message.error?"alert":"status"} className={`mb-4 rounded-lg border p-3 text-sm font-bold ${message.error?"border-red-300 bg-red-50 text-red-800":"border-emerald-300 bg-emerald-50 text-emerald-800"}`}>{message.text}</div>}
    {link&&<div className="mb-4 rounded-xl border border-blue-300 bg-blue-50 p-4"><div className="flex items-center justify-between gap-2"><strong>{link.kind}: {link.email}</strong><button type="button" className={button} onClick={()=>setLink(null)} aria-label="Link ausblenden"><X size={16}/></button></div><label className="mt-2 block text-sm">Persönlicher Einmal-Link (kein Passwort)<input className={input} value={link.url} readOnly onFocus={e=>e.target.select()}/></label><button type="button" className={primary+" mt-2"} onClick={copy}><Copy size={17}/> Link kopieren</button></div>}
    {draft&&<form className="mb-4 rounded-xl border border-blue-200 bg-white p-4" onSubmit={submit}><div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-lg font-black">{draft.mode==="invite"?"Neues Benutzerkonto":draft.email}</h2><button type="button" className={button} disabled={busy} onClick={()=>setDraft(null)}><X size={16}/> Schließen</button></div>{draft.mode==="invite"&&<label className="mb-3 block text-sm font-bold">E-Mail-Adresse<input type="email" autoComplete="off" maxLength={254} required className={input} value={draft.email} onChange={e=>setDraft({...draft,email:e.target.value})}/></label>}
      <RightsFields value={draft} onChange={setDraft} disabled={busy} invite={draft.mode==="invite"}/>
      <div className="mt-4 flex flex-wrap gap-2"><button type="submit" className={primary} disabled={busy}>{draft.mode==="invite"?<Plus size={16}/>:<Save size={16}/>} {busy?"Bitte warten …":draft.mode==="invite"?"Einladung erstellen":"Rechte speichern"}</button><button type="button" className={button} onClick={()=>setDraft(null)} disabled={busy}>Abbrechen</button></div>
    </form>}
    {state==="loading"&&<div className="rounded-xl border bg-white p-4">Benutzer werden geladen …</div>}
    {state==="error"&&<div className="rounded-xl border bg-white p-4"><button type="button" className={button} disabled={busy} onClick={load}><RefreshCw size={17}/> Erneut laden</button></div>}
    {state==="ready"&&<>
      <div className="mb-3 flex flex-wrap gap-2"><input className="w-full max-w-sm rounded-lg border bg-white px-3 py-2" aria-label="Benutzer suchen" placeholder="E-Mail suchen" value={query} onChange={e=>setQuery(e.target.value)}/><button type="button" className={button} disabled={busy||Boolean(draft)} onClick={()=>{setLink(null);load();}}><RefreshCw size={16}/> Aktualisieren</button></div>
      <div className="overflow-auto rounded-xl border bg-white"><table className="w-full min-w-[1050px] text-left text-sm"><thead className="bg-slate-100"><tr>{["E-Mail / Konto","Monitor","Fuhrpark","Urlaubsliste","Abholzeiten","Letzte Anmeldung","Aktionen"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>
      {filtered.map(u=><tr key={u.id} className="border-t hover:bg-slate-50"><th scope="row" className="p-3"><div>{u.email}</div><div className="text-xs font-normal text-slate-500">{u.admin?"Administrator (geschützt)":u.confirmed?"Bestätigt":"Einladung offen"}</div></th><td className={`p-3 font-bold ${u.monitor?"text-emerald-700":"text-red-700"}`}>{u.monitor?"Aktiv":"Gesperrt"}</td><td className="p-3">{fleetLabel[u.fleet]||"–"}</td><td className="p-3">{u.leave?"Bearbeiten":"Kein Zugriff"}</td><td className="p-3">{u.tourplan?"Bearbeiten":"Nur lesen"}</td><td className="p-3 tabular-nums">{date(u.lastSignIn)}</td><td className="p-3">{u.admin?<span className="font-bold text-slate-600">Geschützt</span>:<div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy||Boolean(draft)} onClick={()=>edit(u)}><Pencil size={15}/> Rechte</button><button type="button" className={button} disabled={busy||Boolean(draft)||!u.monitor} onClick={()=>reset(u)}><KeyRound size={15}/> {u.confirmed?"Passwortlink":"Einladungslink"}</button></div>}</td></tr>)}
      {!filtered.length&&<tr><td colSpan={7} className="p-5 text-slate-500">Keine Benutzer gefunden.</td></tr>}
      </tbody></table></div>
    </>}
    <p className="mt-4 text-sm text-slate-600">Die vorhandenen Produktions-Direktlinks bleiben unverändert. Die hier vergebenen Rechte gelten für die bereits zugriffsgeschützten Funktionen. Passwörter werden von den Mitarbeitern selbst über den persönlichen Link festgelegt.</p>
  </section>;
}
