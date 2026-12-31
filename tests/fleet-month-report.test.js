import {test} from "node:test";
import assert from "node:assert/strict";
import {monthlyWorkdays,monthlyHours,vehicleMonthSummary} from "../src/fleet-month-report.js";
const tour={id:"t",code:"400",company_before_hours:0.5,company_after_hours:0.5};
test("Monatsentwurf verwendet nur tatsächliche Fahrten und markiert Vorschlagswerte",()=>{
  const vals=monthlyWorkdays("2026-12",[{trip_date:"2026-12-01",route:"400",start_time:"06:00",end_time:"14:00"}],[tour]);
  assert.equal(vals.length,31);
  assert.deepEqual(monthlyHours(vals[0]),{travel:7.5,company:1,total:8.5,diet:18.75});
  assert.deepEqual(monthlyHours(vals[1]),{travel:null,company:null,total:null,diet:null});
  assert.equal(vals[0].diet,"");
  assert.equal(vals[1].task,"");
});
test("fehlende oder überlappende Zeiten werden nicht als Nullstunden gerechnet",()=>{
  const base={sourceCount:2,start1:"06:00",end1:"10:00",start2:"09:00",end2:"12:00",pause:0.5,before:0.5,after:0.5};
  assert.equal(monthlyHours(base).total,null);
  assert.equal(monthlyHours({...base,start2:"10:30",end2:"12:00",pause:""}).total,null);
  assert.equal(monthlyHours({...base,start2:"10:30",end2:"12:00"}).total,6);
  assert.equal(monthlyHours({...base,start2:"10:30",end2:"12:00",sourceCount:3}).total,null);
});
test("Mehr als zwei Fahrten werden explizit als unvollständig markiert",()=>{
  const trips=Array.from({length:3},()=>({trip_date:"2026-12-01",route:"400",start_time:"06:00",end_time:"08:00"}));
  const row=monthlyWorkdays("2026-12",trips,[tour])[0];
  assert.match(row.issue,/Mehr als zwei/);assert.equal(monthlyHours(row).total,null);
});
test("Kilometerübersicht kennzeichnet fehlende KM und offene Fahrzeuge",()=>{
  const rows=vehicleMonthSummary([{vehicle_id:"v",km_start:100,km_end:150},{vehicle_id:"v",km_start:null,km_end:null},{vehicle_id:null,km_start:null,km_end:null}],[{id:"v",registration_plate:"TEST-1"}]);
  assert.equal(rows.find(r=>r.key==="v").km,50);
  assert.equal(rows.find(r=>r.key==="v").missing,1);
  assert.equal(rows.find(r=>r.key==="unknown").km,null);
});
test("Excel: historical zero break and blank Linz company times are preserved",async()=>{
 const {tripWorkHours}=await import("../src/fleet-month-report.js");
 const trip={trip_date:"2026-12-01",route:"400",start_time:"06:00",end_time:"14:15",company_before_hours:null,company_after_hours:null,pause_hours:0,work_time_source:"excel_2026_12"};
 assert.deepEqual(tripWorkHours(trip),{travel:8.25,company:0,total:8.25,diet:20.625});
 const row=monthlyWorkdays("2026-12",[trip],[tour])[0];assert.equal(row.pause,0);assert.equal(row.before,0);assert.equal(row.after,0);assert.deepEqual(monthlyHours(row),tripWorkHours(trip));
 assert.equal(tripWorkHours({...trip,work_time_source:null}).total,null);
 assert.equal(tripWorkHours({...trip,end_time:null}).diet,null);
});

test("GPS estimates use Excel formula and remain marked in the monthly draft",async()=>{
 const {tripWorkHours}=await import("../src/fleet-month-report.js");
 const trip={trip_date:"2026-12-29",route:"400",start_time:"05:34",end_time:"17:21",company_before_hours:0.5,company_after_hours:0.5,pause_hours:0.5,work_time_source:"texroute_gps"};
 const row=monthlyWorkdays("2026-12",[trip],[tour])[28];
 assert.match(row.issue,/GPS vorläufig/);
 assert.equal(monthlyHours(row).travel,11.28);
 assert.equal(monthlyHours(row).total,12.28);
 assert.equal(monthlyHours(row).diet.toFixed(2),"28.21");
 assert.deepEqual(monthlyHours(row),tripWorkHours(trip));
});
