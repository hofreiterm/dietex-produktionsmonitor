import {test} from "node:test";
import assert from "node:assert/strict";
import {teamPlan, createTeamPdf} from "../src/fleet-team-pdf.js";
import {fleetCellFill} from "../src/fleet-week.js";
const drivers=[{id:"d",display_label:"Testfahrer",license_classes:["CE"]}];
const tours=[{id:"t",code:"400",label:"Region",planned_start_time:"07:30:00"}];
const vehicles=[{id:"v",registration_plate:"TEST-123"},{id:"a",registration_plate:"TEST-456"}];
const cell=text=>({text,vehicle_id:null,vehicle_label:null});
const doc={version:1,columns:[{driver_id:"d",label:"Testfahrer CE",excel_group:0,excel_column:0,days:[
  {...cell("Krank"),vehicle_id:"v",tour_ids:["t"],excel_fill:"#FF0000"},
  cell("Urlaub"),cell("ZA"),cell("Arzttermin vertraulich"),cell("Auf Abruf"),
  {...cell("400 Testfahrer vertrauliche Notiz"),tour_ids:["t"],vehicle_id:"v",trailer_id:"a"}
]}]};
test("Teamprojektion enthält nur erlaubte Felder und neutrale Abwesenheiten",()=>{
  const safe=teamPlan(doc,tours,drivers,vehicles), col=safe.columns[0];
  assert.equal(col.label,"Testfahrer");
  for(const x of col.days.slice(0,5))assert.deepEqual(x,{text:"Nicht eingeteilt",fill:"#FFFFFF"});
  assert.equal(col.days[5].text,"Tour 400 · 07:30\nFzg: TEST-123\nAnhänger: TEST-456");
  assert.doesNotMatch(JSON.stringify(safe),/Krank|Urlaub|ZA|Arzttermin|vertraulich|CE|Abruf|FF0000/);
  assert.notEqual(fleetCellFill(doc.columns[0].days[0]),fleetCellFill(doc.columns[0].days[1]));
  assert.equal(doc.columns[0].days[0].text,"Krank");
});
test("PDF-Renderpfad und Metadaten verwenden ausschließlich Teamdaten",()=>{
  const calls=[];
  class FakePDF{
    constructor(){this.internal={pageSize:{getWidth:()=>297,getHeight:()=>210}};this.pages=1;}
    setProperties(v){calls.push(v)} setTextColor(){} setFont(){} setFontSize(){} setFillColor(...v){calls.push(v)}
    setDrawColor(){} setLineWidth(){} rect(){} text(v){calls.push(v)}
    splitTextToSize(v){return v.split("\n")} addPage(){this.pages++} getNumberOfPages(){return this.pages} setPage(){}
  }
  const pdf=createTeamPdf(FakePDF,"2027-01-18",doc,tours,drivers,vehicles);
  assert.ok(pdf instanceof FakePDF);
  assert.match(JSON.stringify(calls),/Tour 400/);
  assert.doesNotMatch(JSON.stringify(calls),/Krank|Urlaub|ZA|Arzttermin|vertraulich|CE|Abruf/);
  assert.ok(!calls.some(x=>JSON.stringify(x)==="[255,192,0]"));
});
