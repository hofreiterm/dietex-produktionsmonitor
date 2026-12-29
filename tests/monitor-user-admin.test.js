import test from "node:test";
import assert from "node:assert/strict";
import {createMonitorAdminHandler} from "../supabase/functions/monitor-user-admin/handler.js";
const uuid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const owner=uuid(1),worker=uuid(2),newId=uuid(3);
function fixture(){
 const users=[{id:owner,email:"owner@example.invalid",email_confirmed_at:"2026-01-01"},{id:worker,email:"staff@example.invalid",email_confirmed_at:"2026-01-02",last_sign_in_at:null}];
 const rows={monitor_user_admins:[owner],warenverfolgung_viewers:[owner,worker],fleet_viewers:[owner],fleet_editors:[owner],personnel_leave_editors:[owner,worker],warenverfolgung_tourplan_bearbeiter:[]};
 const calls=[],db={
   auth:{getUser:async token=>token==="owner"?{data:{user:{id:owner}}}:token==="worker"?{data:{user:{id:worker}}}:{error:true},admin:{
     listUsers:async()=>({data:{users}}),getUserById:async id=>({data:{user:users.find(u=>u.id===id)}}),
     generateLink:async input=>{calls.push(["link",input]);return {data:{user:{id:input.type==="invite"?newId:worker},properties:{action_link:"https://example.invalid/single-use"}}}}
   }},
   from(table){let filter;const q={select:()=>q,eq:(_key,val)=>{filter=val;return q;},maybeSingle:async()=>({data:(rows[table]||[]).includes(filter)?{user_id:filter}:null}),order:()=>q,range:async()=>({data:(rows[table]||[]).map(user_id=>({user_id}))}),insert:async row=>{calls.push(["audit",row]);return {data:null}}};return q;},
   rpc:async(name,params)=>{calls.push([name,params]);return {data:null};}
 };
 const handler=createMonitorAdminHandler(db);
 const call=async(token,body,origin="https://dietex-produktionsmonitor.vercel.app")=>{const response=await handler(new Request("https://example.invalid/admin",{method:"POST",headers:{authorization:"Bearer "+token,origin,"content-type":"application/json"},body:JSON.stringify(body)}));return {status:response.status,body:await response.json(),headers:response.headers}};
 return {call,calls};
}
test("Unauthenticated and normal signed-in users cannot enumerate or modify accounts",async()=>{
 const {call,calls}=fixture();
 assert.equal((await call("invalid",{action:"list"})).status,401);
 assert.equal((await call("worker",{action:"list"})).status,403);
 assert.equal((await call("worker",{action:"set_roles",target:worker,monitor:true,fleet:"edit",leave:true,tourplan:true})).status,403);
 assert.equal((await call("owner",{action:"list"},"https://wrong.invalid")).status,403);
 assert.equal(calls.length,0);
});
test("Owner lists only account/status/permission data and cannot modify protected owner",async()=>{
 const {call,calls}=fixture();const result=await call("owner",{action:"list"});
 assert.equal(result.status,200);assert.equal(result.body.users.length,2);
 assert.equal(result.body.users.find(u=>u.id===owner).admin,true);
 assert.equal(result.body.users.find(u=>u.id===worker).fleet,"none");
 assert.equal(result.headers.get("cache-control"),"no-store");
 assert.equal((await call("owner",{action:"set_roles",target:owner,monitor:false,fleet:"none",leave:false,tourplan:false})).status,403);
 assert.equal((await call("owner",{action:"reset_link",target:owner})).status,403);
 assert.equal(calls.length,0);
});
test("Owner can grant or revoke scope, with actor bound to verified token",async()=>{
 const {call,calls}=fixture();
 assert.equal((await call("owner",{action:"set_roles",target:worker,actor:worker,monitor:true,fleet:"edit",leave:true,tourplan:false})).status,200);
 assert.equal(calls[0][1].p_actor,owner);assert.equal(calls[0][1].p_target,worker);assert.equal(calls[0][1].p_fleet,"edit");
 assert.equal((await call("owner",{action:"set_roles",target:worker,monitor:false,fleet:"edit",leave:true,tourplan:true})).status,200);
 assert.deepEqual(calls[1][1],{p_actor:owner,p_target:worker,p_monitor:false,p_fleet:"none",p_leave:false,p_tourplan:false});
 assert.equal((await call("owner",{action:"set_roles",target:worker,monitor:true,fleet:"god",leave:true,tourplan:true})).status,400);
});
test("Invite and recovery use fixed redirect and never store tokens in audit",async()=>{
 const {call,calls}=fixture();
 assert.equal((await call("owner",{action:"invite",email:"staff@example.invalid",monitor:true,fleet:"none",leave:false,tourplan:false})).status,409);
 const invite=await call("owner",{action:"invite",email:"new@example.invalid",monitor:true,fleet:"read",leave:false,tourplan:false,redirectTo:"https://wrong.invalid"});
 assert.equal(invite.status,200);assert.equal(invite.body.link,"https://example.invalid/single-use");
 assert.equal(calls[0][1].options.redirectTo,"https://dietex-produktionsmonitor.vercel.app/");
 assert.equal(calls[1][1].p_target,newId);assert.equal(calls[1][1].p_fleet,"read");
 assert.equal(calls[2][1].action,"invite_link");assert.equal("link" in calls[2][1],false);
 const reset=await call("owner",{action:"reset_link",target:worker});
 assert.equal(reset.status,200);assert.equal(calls[3][1].type,"recovery");assert.equal(calls[4][1].action,"reset_link");
});
