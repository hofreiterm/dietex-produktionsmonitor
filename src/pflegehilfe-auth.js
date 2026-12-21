import { createClient } from "@supabase/supabase-js";
import { MONITOR_URL, MONITOR_PUBLISHABLE_KEY } from "./monitor-auth-config.js";
const client=createClient(MONITOR_URL,MONITOR_PUBLISHABLE_KEY);
function goLogin(){window.location.replace("/?view=pflegehilfe");}
async function approvedSession(){
  const {data,error}=await client.auth.getSession();
  const session=data?.session;
  if(error||!session?.user?.id)return null;
  const {data:viewer,error:permissionError}=await client.from("warenverfolgung_viewers").select("user_id").eq("user_id",session.user.id).maybeSingle();
  return !permissionError&&viewer?session:null;
}
async function authorizedFetch(path,options={}){
  const session=await approvedSession();
  if(!session){goLogin();throw new Error("Bitte erneut anmelden.");}
  const headers=new Headers(options.headers||{});
  headers.set("Authorization","Bearer "+session.access_token);
  const response=await fetch(path,{...options,headers});
  if(response.status===401||response.status===403)goLogin();
  return response;
}
async function init(){
  try{
    if(!await approvedSession()){goLogin();return;}
    window.dietexCareFetch=authorizedFetch;
    const script=document.createElement("script");script.src="/pflegehilfe/app.js";script.async=false;
    script.onload=()=>{document.body.style.visibility="visible";};
    script.onerror=()=>{document.body.textContent="Pflegehilfe konnte nicht geladen werden. Bitte erneut öffnen.";document.body.style.visibility="visible";};
    document.head.appendChild(script);
    client.auth.onAuthStateChange((_event,session)=>{if(!session)goLogin();});
  }catch{goLogin();}
}
init();
