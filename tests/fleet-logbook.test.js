import {test} from "node:test";
import assert from "node:assert/strict";
import {monthBounds,daysOfMonth,tripPayload,kmDiff,printRows} from "../src/fleet-logbook.js";
test("Month selection handles December and leap years",()=>{assert.deepEqual(monthBounds("2026-12"),["2026-12-01","2027-01-01"]);assert.equal(daysOfMonth("2028-02").length,29);assert.equal(printRows("2026-12",[],true).length,31);});
const v=[{id:"v",registration_plate:"TEST 123"}],d={trip_date:"2026-12-01",vehicle_id:"v",route:"Test",start_time:"06:30",end_time:"23:00",km_start:"100",km_end:"500"};
test("Trip validates real date, vehicle, integer odometer and nondecreasing kilometres",()=>{const p=tripPayload(d,"d","2026-12",v);assert.equal(kmDiff(p),400);assert.equal(p.vehicle_label,"TEST 123");assert.throws(()=>tripPayload({...d,km_end:"99"},"d","2026-12",v));assert.throws(()=>tripPayload({...d,km_start:"1.5"},"d","2026-12",v));assert.throws(()=>tripPayload({...d,trip_date:"2026-12-32"},"d","2026-12",v));assert.throws(()=>tripPayload(d,"d","2026-12",[{...v[0],archived_at:"x"}]));});
test("Missing real values stay missing and multiple trips on one day are preserved",()=>{const p=tripPayload({...d,km_start:"",km_end:""},"d","2026-12",v);assert.equal(kmDiff(p),null);assert.equal(printRows("2026-12",[d,{...d,start_time:"05:00"}])[0].start_time,"05:00");assert.equal(printRows("2026-12",[d,d]).length,2);});
test("Historical import can retain genuine departure and return without inventing a vehicle",()=>{
 const p=tripPayload({...d,vehicle_id:"",km_start:"",km_end:""},"d","2026-12",v);
 assert.equal(p.vehicle_id,null);assert.equal(p.vehicle_label,null);assert.equal(p.start_time,"06:30");assert.equal(kmDiff(p),null);
 assert.throws(()=>tripPayload({...d,vehicle_id:"unknown"},"d","2026-12",v));
});

test("GPS estimates remain provisional during edits until explicit confirmation",()=>{
 const gps={...d,id:"trip",work_time_source:"texroute_gps",company_before_hours:0.5,company_after_hours:0.5,pause_hours:0.5};
 assert.equal(tripPayload({...gps,pause_hours:0.75},"d","2026-12",v).work_time_source,"texroute_gps");
 assert.equal(tripPayload({...gps,gps_verified:true},"d","2026-12",v).work_time_source,"manual");
 assert.throws(()=>tripPayload({...gps,end_time:"",gps_verified:true},"d","2026-12",v));
});
