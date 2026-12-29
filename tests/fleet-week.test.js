import test from "node:test";
import assert from "node:assert/strict";
import {monday,shiftDate,calendarWeek,weekTitle,emptyPlan,validatePlan,blocks,findVehicle,assignmentText,vehicleConflicts,dayTone} from "../src/fleet-week.js";
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222",car="33333333-3333-4333-8333-333333333333";
test("Calendar weeks handle year boundaries and Monday",()=>{
  assert.equal(monday("2026-12-29"),"2026-12-28");
  assert.deepEqual(calendarWeek("2026-12-28"),{year:2026,week:53});
  assert.deepEqual(calendarWeek("2027-01-04"),{year:2027,week:1});
  assert.equal(shiftDate("2026-12-28",7),"2027-01-04");
  assert.throws(()=>shiftDate("2027-02-31",0));
  assert.match(weekTitle("2026-12-28"),/KW 53 \/ 2026/);
});
test("Four-column groups, exact six-day plan validation",()=>{
  const roster=[{id:a,display_label:"Test A"},{id:b,display_label:"Test B"}];
  const p=emptyPlan(roster);assert.equal(p.columns.length,2);assert.equal(p.columns[0].days.length,6);
  assert.equal(validatePlan(p),p);assert.equal(blocks([1,2,3,4,5]).length,2);
  assert.throws(()=>validatePlan({...p,columns:[p.columns[0],p.columns[0]]}));
  assert.throws(()=>validatePlan({...p,columns:[{...p.columns[0],days:[]}]}));
});
test("Only unique explicit three-digit vehicle shorthand links",()=>{
  const v={id:car,registration_plate:"XX-123AB",archived_at:null};
  assert.equal(findVehicle("Tour 100 (Bus 123)",[v]),v);
  assert.equal(findVehicle("Tour 123",[v]),null);
  assert.equal(findVehicle("Tour 100 (123)",[v,{...v,registration_plate:"YY-123CD"}]),null);
  assert.equal(findVehicle("Tour 100 (123)",[{...v,archived_at:"2026-12-01"}]),null);
  assert.equal(assignmentText({text:"Tour 100 (Bus 123)",vehicle_label:"XX-123AB"}),"Tour 100 (Bus 123)");
  assert.match(assignmentText({text:"Tour 100",vehicle_label:"XX-123AB"}),/Fzg: XX-123AB/);
});
test("Duplicate vehicle assignments are visible without changing plan",()=>{
  const p=emptyPlan([{id:a,display_label:"A"},{id:b,display_label:"B"}]);
  for(const col of p.columns)col.days[0]={text:"Tour",vehicle_id:car,vehicle_label:"XX-123AB"};
  assert.deepEqual(vehicleConflicts(p),[{day:"Montag",vehicle:"XX-123AB",drivers:["A","B"]}]);
  assert.equal(dayTone("Feiertag"),"absence");assert.equal(dayTone("?"),"attention");
});
