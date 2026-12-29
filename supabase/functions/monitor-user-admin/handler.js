const REDIRECT = "https://dietex-produktionsmonitor.vercel.app/";
const ORIGINS = new Set([new URL(REDIRECT).origin,"https://dietex-produktionsmonitor-die-tex-s-projects.vercel.app","https://dietex-produktionsmonitor-git-main-die-tex-s-projects.vercel.app"]);
const ROLES = {monitor:"warenverfolgung_viewers",fleetRead:"fleet_viewers",fleetEdit:"fleet_editors",leave:"personnel_leave_editors",tourplan:"warenverfolgung_tourplan_bearbeiter",admin:"monitor_user_admins"};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
const fail=(status,message)=>{throw new HttpError(status,message);};
const checked=result=>{if(result.error)fail(502,"Dienst konnte die Anfrage nicht abschließen.");return result.data;};
function validatedRoles(body){
  if(typeof body.monitor!=="boolean"||typeof body.leave!=="boolean"||typeof body.tourplan!=="boolean"||!["none","read","edit"].includes(body.fleet))fail(400,"Ungültige Rechte.");
  return body.monitor?{monitor:true,fleet:body.fleet,leave:body.leave,tourplan:body.tourplan}:{monitor:false,fleet:"none",leave:false,tourplan:false};
}
async function hasRole(db,table,id){return Boolean(checked(await db.from(table).select("user_id").eq("user_id",id).maybeSingle()));}
async function listRole(db,table){
  const ids=new Set();
  for(let offset=0;offset<100000;offset+=500){
    const rows=checked(await db.from(table).select("user_id").order("user_id").range(offset,offset+499))||[];
    rows.forEach(row=>ids.add(row.user_id));
    if(rows.length<500)return ids;
  }
  fail(502,"Zu viele Berechtigungseinträge.");
}
async function listUsers(db){
  const result=[];
  for(let page=1;page<=100;page++){
    const data=checked(await db.auth.admin.listUsers({page,perPage:200}));
    const users=data?.users||[];
    result.push(...users);
    if(users.length<200)return result;
  }
  fail(502,"Zu viele Benutzerkonten.");
}
async function permissions(db,actor,target,roles){
  checked(await db.rpc("monitor_admin_set_roles",{p_actor:actor,p_target:target,p_monitor:roles.monitor,p_fleet:roles.fleet,p_leave:roles.leave,p_tourplan:roles.tourplan}));
}
async function audit(db,actor,target,action){checked(await db.from("monitor_user_access_log").insert({actor_id:actor,target_id:target,action}));}
async function targetUser(db,target,actor){
  if(!UUID.test(String(target||"")))fail(400,"Ungültiges Benutzerkonto.");
  if(target===actor||await hasRole(db,ROLES.admin,target))fail(403,"Das Administratorkonto ist geschützt.");
  const {data,error}=await db.auth.admin.getUserById(target);
  if(error||!data?.user?.email)fail(404,"Benutzerkonto nicht gefunden.");
  return data.user;
}
export function createMonitorAdminHandler(db){
  return async request=>{
    const origin=request.headers.get("origin");
    const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type"};
    if(origin&&ORIGINS.has(origin))headers["Access-Control-Allow-Origin"]=origin;
    const respond=(status,data)=>new Response(JSON.stringify(data),{status,headers});
    if(origin&&!ORIGINS.has(origin))return respond(403,{error:"Nicht zugelassener Ursprung."});
    if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
    if(request.method!=="POST")return respond(405,{error:"Nur POST erlaubt."});
    try{
      const auth=request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i);
      if(!auth)fail(401,"Anmeldung erforderlich.");
      const {data,error}=await db.auth.getUser(auth[1]);
      const actor=data?.user?.id;
      if(error||!actor||!UUID.test(actor))fail(401,"Anmeldung erforderlich.");
      if(!await hasRole(db,ROLES.admin,actor)||!await hasRole(db,ROLES.monitor,actor))fail(403,"Keine Berechtigung für die Benutzerverwaltung.");
      let body;try{body=await request.json();}catch{fail(400,"Ungültige Anfrage.");}
      if(!body||typeof body!=="object"||Array.isArray(body))fail(400,"Ungültige Anfrage.");
      if(body.action==="list"){
        const [users,...sets]=await Promise.all([listUsers(db),...Object.values(ROLES).map(table=>listRole(db,table))]);
        const [monitor,fleetRead,fleetEdit,leave,tourplan,admins]=sets;
        return respond(200,{users:users.filter(u=>u.email).map(u=>({id:u.id,email:u.email,confirmed:Boolean(u.email_confirmed_at),lastSignIn:u.last_sign_in_at||null,monitor:monitor.has(u.id),fleet:fleetRead.has(u.id)?fleetEdit.has(u.id)?"edit":"read":"none",leave:leave.has(u.id),tourplan:tourplan.has(u.id),admin:admins.has(u.id)})).sort((a,b)=>a.email.localeCompare(b.email,"de"))});
      }
      if(body.action==="set_roles"){
        const user=await targetUser(db,body.target,actor),roles=validatedRoles(body);
        await permissions(db,actor,user.id,roles);return respond(200,{ok:true});
      }
      if(body.action==="invite"){
        const roles=validatedRoles(body);
        if(!roles.monitor)fail(400,"Einladung braucht Monitorzugriff.");
        const email=String(body.email||"").trim().toLowerCase();
        if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail(400,"Bitte gültige E-Mail-Adresse eingeben.");
        if((await listUsers(db)).some(u=>u.email?.toLowerCase()===email))fail(409,"Konto existiert bereits. Bitte in der Benutzerliste bearbeiten.");
        const result=await db.auth.admin.generateLink({type:"invite",email,options:{redirectTo:REDIRECT}});
        if(result.error||!result.data?.user?.id||!result.data?.properties?.action_link)fail(502,"Einladung konnte nicht erstellt werden.");
        const target=result.data.user.id;
        try{await permissions(db,actor,target,roles);await audit(db,actor,target,"invite_link");}
        catch{fail(502,"Einladung nicht freigegeben. Konto kann bereits angelegt sein; bitte Benutzerliste aktualisieren und Rechte prüfen.");}
        return respond(200,{ok:true,link:result.data.properties.action_link,email});
      }
      if(body.action==="reset_link"){
        const user=await targetUser(db,body.target,actor);
        if(!await hasRole(db,ROLES.monitor,user.id))fail(400,"Zuerst Monitorzugriff freischalten.");
        const type=user.email_confirmed_at?"recovery":"invite";
        const result=await db.auth.admin.generateLink({type,email:user.email,options:{redirectTo:REDIRECT}});
        if(result.error||!result.data?.properties?.action_link)fail(502,"Passwortlink konnte nicht erstellt werden.");
        await audit(db,actor,user.id,"reset_link");
        return respond(200,{ok:true,link:result.data.properties.action_link,email:user.email});
      }
      fail(400,"Unbekannte Aktion.");
    }catch(error){return respond(error instanceof HttpError?error.status:500,{error:error instanceof HttpError?error.message:"Benutzerverwaltung nicht verfügbar."});}
  };
}
