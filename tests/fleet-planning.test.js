import test from "node:test";
import assert from "node:assert/strict";
import {createFleetSuggestion,licenseEligible,routeIds,reconcileFleetLeave,copyFleetWeekPlan,tourNetHours,tourTotalHours,selectFleetTour,selectFleetVehicle,fleetManualText,fleetDayUsage,fleetAssignmentConflicts,fleetCellTourIds,TOUR_START_TIMES,formatPlannedStart,licenseMeetsRequirement} from "../src/fleet-planning.js";
import {emptyPlan,vehicleConflicts,assignmentText,hasUnresolvedVehicle} from "../src/fleet-week.js";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const d=(n,changes={})=>({id:id(n),display_label:"Fahrer "+n,active:true,position:n,weekly_hours:8,max_workdays:1,fixed_days:[0,1],license_classes:["B"],preferred_vehicle_ids:[],...changes});
const v=(n,category="Bus",tow="Kein")=>({id:id(n),registration_plate:"TEST "+n,planning_category:category,tow_support:tow,required_license:category==="LKW"?"C":category==="Anhänger LKW"?"CE":category==="Anhänger PKW"?"BE":"B",archived_at:null});
const t=(n,changes={})=>({id:id(n),code:String(n),label:"Tour",active:true,vehicle_class:"Bus",trailer_requirement:"Kein",preferred_vehicle_ids:[],weekdays:[0,1],planned_hours:8,...changes});
const suggest=(drivers,tours,vehicles,changes={})=>createFleetSuggestion({document:emptyPlan(drivers),drivers,tours,vehicles,week:"2027-01-04",leaves:[],holidays:[],...changes});
test("Preference, weekly hours and number of weekdays",()=>{const drivers=[d(1,{preferred_vehicle_ids:[id(12)]}),d(2)];const result=suggest(drivers,[t(101)],[v(11),v(12)]);assert.equal(result.assigned,2);assert.equal(result.document.columns[0].days[0].vehicle_id,id(12));assert.equal(result.document.columns[1].days[1].vehicle_id,id(11));});
test("Trailer, tow support, restrictions and licence have to match",()=>{const drivers=[d(1,{license_classes:["B","C"]}),d(2,{license_classes:["B","CE"]})];const tour=t(101,{vehicle_class:"LKW",trailer_requirement:"LKW",weekdays:[0],preferred_vehicle_ids:[id(11),id(12)]});const result=suggest(drivers,[tour],[v(11,"LKW","Kein"),v(12,"LKW","LKW"),v(13,"Anhänger LKW")]);assert.equal(result.assigned,1);const cell=result.document.columns[1].days[0];assert.equal(cell.vehicle_id,id(12));assert.equal(cell.trailer_id,id(13));assert.match(assignmentText(cell),/Anhänger/);assert.equal(licenseEligible(d(3,{license_classes:["C"]}),t(102)),false);});
test("Existing plan and absence preserved; no duplicate vehicle or trailer",()=>{const drivers=[d(1),d(2),d(3)];const doc=emptyPlan(drivers);doc.columns[0].days[0]={text:"101",vehicle_id:id(11),vehicle_label:"TEST 11"};const result=suggest(drivers,[t(101,{weekdays:[0]}),t(102,{weekdays:[0]})],[v(11),v(12)],{document:doc,leaves:[{employee_name:"Fahrer 2",day:"2027-01-04",status:"urlaub"}]});assert.equal(result.assigned,1);assert.equal(result.document.columns[0].days[0].text,"101");assert.equal(result.document.columns[1].days[0].text,"Urlaub");assert.equal(result.document.columns[2].days[0].vehicle_id,id(12));assert.equal(vehicleConflicts(result.document).length,0);});
test("Missing data and holiday are never guessed",()=>{const result=suggest([d(1,{weekly_hours:null})],[t(101,{weekdays:[0]}),t(102,{weekdays:[1]}),t(103,{weekdays:[]})],[v(11)],{holidays:[1]});assert.equal(result.assigned,0);assert.equal(result.unassigned.length,1);assert.equal(result.warnings.length,2);});
test("Imported compound tours and named tour keys can be recognized",()=>{const tours=[t(101),t(102),t(103,{code:"T1"})];assert.deepEqual(routeIds("101 + 102 (Bus 555)",tours),[id(101),id(102)]);assert.deepEqual(routeIds("T1 Tour",tours),[id(103)]);});

test("Calendar applied immediately to free cells; existing tours are preserved and flagged",()=>{
 const drivers=[d(1),d(2)], doc=emptyPlan(drivers);doc.columns[0].days[0].text="frei";doc.columns[1].days[0]={text:"101",vehicle_id:id(11),vehicle_label:"TEST 11"};
 const leaves=drivers.map(x=>({employee_name:x.display_label,day:"2027-01-04",status:"urlaub"}));
 const result=reconcileFleetLeave({document:doc,drivers,leaves,week:"2027-01-04"});
 assert.equal(result.applied,1);assert.equal(result.document.columns[0].days[0].text,"Urlaub");assert.equal(result.conflicts.length,1);assert.equal(result.conflicts[0].driverId,drivers[1].id);assert.equal(result.document.columns[1].days[0].text,"101");assert.equal(doc.columns[0].days[0].text,"frei");
});
test("Previous week's dated absences and holidays do not carry to a different week",()=>{
 const doc=emptyPlan([d(1)]);doc.columns[0].days[0].text="Urlaub";doc.columns[0].days[1].text="Feiertag";doc.columns[0].days[2].text="101";
 const result=copyFleetWeekPlan(doc);assert.equal(result.columns[0].days[0].text,"");assert.equal(result.columns[0].days[1].text,"");assert.equal(result.columns[0].days[2].text,"101");
});
test("Explicit start time and partial tour code remain linked",()=>{const tours=[t(180),t(140)];assert.deepEqual(routeIds("Start 10 Uhr 180 (305 + Bus 198) Teil 140 ohne Graz",tours),[id(180),id(140)]);});
test("Multiple imported vehicles stay occupied and missing registrations are flagged",()=>{
 const drivers=[d(1,{weekly_hours:8}),d(2)], doc=emptyPlan(drivers),vehicles=[{...v(11),registration_plate:"TEST 236"},{...v(12),registration_plate:"TEST 635"},{...v(13),registration_plate:"TEST 518"}];
 doc.columns[0].days[0]={text:"101 (236 + Bus 635)",vehicle_id:null,vehicle_label:null,additional_vehicle_ids:[id(11),id(12)]};
 assert.equal(hasUnresolvedVehicle(doc.columns[0].days[0],vehicles),false);assert.equal(hasUnresolvedVehicle({...doc.columns[0].days[0],additional_vehicle_ids:[id(11)]},vehicles),true);
 const result=suggest(drivers,[t(101,{weekdays:[0]}),t(102,{weekdays:[0]})],vehicles,{document:doc});
 assert.equal(result.assigned,1);assert.equal(result.document.columns[1].days[0].vehicle_id,id(13));
});

test("Net tour duration excludes fixed company work, total counts it exactly once",()=>{
  assert.equal(tourTotalHours(7.25,0.5,0.5),8.25);
  assert.equal(tourNetHours({planned_hours:8.25,company_before_hours:0.5,company_after_hours:0.5}),7.25);
  assert.equal(tourTotalHours(7.25,0,0),7.25);
  assert.equal(tourTotalHours(7.25,null,0),null);
  assert.equal(tourTotalHours(7.25,"",0),null);
  assert.equal(tourTotalHours(24,0.5,0.5),null);
  assert.equal(tourNetHours({planned_hours:8,company_before_hours:null,company_after_hours:0}),null);
});

test("Cell tour and vehicle selections generate the familiar short driver name and car",()=>{
  const tour=t(200,{label:null}), vehicle={...v(11),registration_plate:"TEST-347"};
  const doc=emptyPlan([d(1,{display_label:"Given Example"})]);
  let cell=selectFleetTour(doc.columns[0].days[0],tour,"Given Example");
  assert.equal(cell.text,"200 Example");
  assert.deepEqual(cell.tour_ids,[tour.id]);
  cell=selectFleetVehicle(cell,vehicle);
  assert.equal(assignmentText(cell),"200 Example\nFzg: TEST-347");
  assert.equal(cell.vehicle_id,vehicle.id);
  const next=selectFleetVehicle({...cell,text:"200 Example (347)"},{...v(12),registration_plate:"TEST-350"});
  assert.equal(next.text,"200 Example");assert.match(assignmentText(next),/TEST-350/);
  const manual=fleetManualText(next,"200 Example extra notes",[tour],[vehicle,v(12)]);
  assert.deepEqual(manual.tour_ids,[tour.id]);assert.equal(manual.vehicle_id,v(12).id);
  const free=fleetManualText(manual,"Frei",[tour],[vehicle,v(12)]);
  assert.equal(free.vehicle_id,null);assert.deepEqual(fleetCellTourIds(free,[tour]),[]);
});
test("Duplicate tour and vehicle warnings cover all driver groups, only on the same day",()=>{
  const tours=[t(200,{label:null}),t(201,{label:null})],vehicles=[{...v(11),registration_plate:"TEST-347"}],doc=emptyPlan([d(1),d(2),d(3)]);
  doc.columns[0].days[0]=selectFleetVehicle(selectFleetTour(doc.columns[0].days[0],tours[0],"Given Example"),vehicles[0]);
  doc.columns[1].days[0]=fleetManualText(doc.columns[1].days[0],"Tour 200 (347)",tours,vehicles);
  doc.columns[2].days[1]=fleetManualText(doc.columns[2].days[1],"200 other (347)",tours,vehicles);
  let conflicts=fleetAssignmentConflicts(fleetDayUsage(doc,tours,vehicles),tours,vehicles);
  assert.equal(conflicts.length,2);
  assert.deepEqual(conflicts.map(c=>[c.type,c.dayIndex,c.entries.length]),[["tours",0,2],["vehicles",0,2]]);
  doc.columns[1].days[0]=fleetManualText(doc.columns[1].days[0],"201 other",tours,vehicles);
  conflicts=fleetAssignmentConflicts(fleetDayUsage(doc,tours,vehicles),tours,vehicles);
  assert.equal(conflicts.length,0);
});
test("Manual combined and named routes, full plates, and unresolved duplicate shorthand",()=>{
  const tours=[t(200),t(201),t(202,{code:"T1"})],vehicles=[{...v(11),registration_plate:"TEST-347"}],doc=emptyPlan([d(1),d(2)]);
  const cell=fleetManualText(doc.columns[0].days[0],"200 + 201 TEST-347",tours,vehicles);
  assert.deepEqual(cell.tour_ids,[id(200),id(201)]);assert.equal(cell.vehicle_id,id(11));
  assert.deepEqual(routeIds("t1 other",tours),[id(202)]);
  doc.columns[0].days[0]=fleetManualText(doc.columns[0].days[0],"200 (999)",tours,vehicles);
  doc.columns[1].days[0]=fleetManualText(doc.columns[1].days[0],"201 (999)",tours,vehicles);
  const conflicts=fleetAssignmentConflicts(fleetDayUsage(doc,tours,vehicles),tours,vehicles);
  assert.equal(conflicts.length,1);assert.equal(conflicts[0].label,"Fahrzeugnummer 999");
});

test("Minimum licence is an explicit vehicle qualification, not guessed from its category",()=>{
  assert.equal(licenseMeetsRequirement(d(1,{license_classes:["C1"]}),"C"),false);
  assert.equal(licenseMeetsRequirement(d(1,{license_classes:["CE"]}),"C1E"),true);
  assert.equal(licenseMeetsRequirement(d(1),null),false);
  const vehicles=[{...v(11),required_license:null},v(12)];
  const result=suggest([d(1)],[t(101,{weekdays:[0]})],vehicles);
  assert.equal(result.assigned,1);assert.equal(result.document.columns[0].days[0].vehicle_id,id(12));
  assert.equal(suggest([d(1)],[t(101,{weekdays:[0]})],vehicles.slice(0,1)).assigned,0);
  assert.equal(TOUR_START_TIMES.length,96);assert.equal(formatPlannedStart("05:30:00"),"05:30");
});

test("Only explicit absence edits synchronize; assigned leave dates are precise and keep untouched rows",async()=>{
 const {fleetLeaveChanges,projectFleetLeaves,fleetLeaveStatus}=await import("../src/fleet-planning.js");
 const drivers=[d(1),d(2)], doc=emptyPlan(drivers),week="2027-01-04";
 doc.columns[0].days[0].text="Urlaub";doc.columns[0].days[1].text="ZA";doc.columns[1].days[0].text="krank";doc.columns[1].days[1].text="Urlaub";
 const leaves=[{employee_name:"Fahrer 1",day:week,status:"urlaub",assigned_by_planning:false},{employee_name:"Fahrer 2",day:"2027-01-05",status:"urlaub",assigned_by_planning:false}];
 const touched=new Set([id(1)+"|0",id(1)+"|1",id(2)+"|0"]);
 const c=fleetLeaveChanges({document:doc,drivers,leaves,week,touched});
 assert.equal(c.length,3);assert.equal(c[0].expected_status,"urlaub");assert.equal(c[0].assigned_by_planning,true);
 assert.equal(c[1].status,"za");assert.equal(c[2].status,"krank");assert.equal(c[2].assigned_by_planning,false);
 assert.equal(projectFleetLeaves(leaves,c).find(x=>x.employee_name==="Fahrer 2"&&x.day==="2027-01-05").assigned_by_planning,false);
 assert.equal(fleetLeaveStatus("Zeitausgleich"),"za");
 doc.columns[0].days[0].text="101";const remove=fleetLeaveChanges({document:doc,drivers,leaves,week,touched});
 assert.equal(remove[0].status,null);assert.equal(remove[0].expected_status,"urlaub");
});
test("Start time from tour master appears for assigned tours; unassigned status is always calculated",async()=>{
 const {fleetStartLabel,outstandingFleetTours}=await import("../src/fleet-planning.js");
 const tours=[t(101,{weekdays:[0,1],planned_start_time:"07:15:00"}),t(102,{weekdays:[0],planned_start_time:null}),t(103,{weekdays:[0],active:false})];
 const doc=emptyPlan([d(1)]);doc.columns[0].days[0]=selectFleetTour(doc.columns[0].days[0],tours[0],"Fahrer 1");
 assert.equal(fleetStartLabel(doc.columns[0].days[0],tours),"07:15");
 let open=outstandingFleetTours(fleetDayUsage(doc,tours,[]),tours,[1]);assert.equal(open.length,1);assert.equal(open[0].tour.code,"102");
 doc.columns[0].days[0]=fleetManualText(doc.columns[0].days[0],"ZA",tours,[]);open=outstandingFleetTours(fleetDayUsage(doc,tours,[]),tours,[1]);assert.equal(open.length,2);
});
test("AI frees existing assignments on recorded leave and reassigns only to eligible available drivers",()=>{
 const drivers=[d(1),d(2),d(3),d(4)],week="2027-01-18",doc=emptyPlan(drivers);
 doc.columns[0].days[0]={text:"101",vehicle_id:id(11),vehicle_label:"TEST 11",tour_ids:[id(101)]};
 doc.columns[1].days[0]={text:"102",vehicle_id:id(12),vehicle_label:"TEST 12",tour_ids:[id(102)]};
 const leaves=[{employee_name:"Fahrer 1",day:week,status:"urlaub"},{employee_name:"Fahrer 2",day:week,status:"za"},{employee_name:"Fahrer 3",day:week,status:"krank"}];
 const result=suggest(drivers,[t(101,{weekdays:[0]}),t(102,{weekdays:[]})],[v(11),v(12)],{week,document:doc,leaves});
 assert.equal(result.absenceCount,3);
 assert.deepEqual(result.document.columns.slice(0,3).map(c=>c.days[0].text),["Urlaub","ZA","Krankenstand"]);
 assert.equal(result.document.columns[0].days[0].vehicle_id,null);
 assert.equal(result.assigned,1);assert.equal(result.unassigned.length,1);assert.match(result.unassigned[0],/102/);
 assert.equal(reconcileFleetLeave({...result,drivers,leaves,week}).conflicts.length,0);
 assert.equal(doc.columns[0].days[0].text,"101");
});
test("AI keeps authoritative calendar even when local unsaved edits propose removing a leave",async()=>{
 const {fleetSuggestionLeaves}=await import("../src/fleet-planning.js");
 const leaves=[{employee_name:"Fahrer 1",day:"2027-01-18",status:"urlaub"}];
 const merged=fleetSuggestionLeaves(leaves,[{employee_name:"Fahrer 1",day:"2027-01-18",status:null},{employee_name:"Fahrer 2",day:"2027-01-18",status:"krank"}]);
 assert.equal(merged.length,2);assert.equal(merged[0].status,"urlaub");assert.equal(merged[1].status,"krank");
});
test("AI reserves ambiguous historical shorthand and still proposes a verified free permitted alternative vehicle",()=>{
 const drivers=[d(1),d(2)], doc=emptyPlan(drivers);
 doc.columns[0].days[0]={text:"101 (555)",vehicle_id:null,vehicle_label:null};
 const vs=[v(11),v(12),v(13)].map((x,i)=>({...x,registration_plate:i<2?"TEST-555"+(i===0?"A":"B"):"TEST-777"}));
 const result=suggest(drivers,[t(101,{weekdays:[0]}),t(102,{weekdays:[0],preferred_vehicle_ids:[id(11),id(13)]})],vs,{document:doc});
 assert.equal(result.assigned,1);
 assert.equal(result.document.columns[1].days[0].vehicle_id,id(13));
});
