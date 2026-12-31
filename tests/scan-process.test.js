import {test} from "node:test";
import assert from "node:assert/strict";
import {applyStationFilters, centralEvidence, scanIntervalHours} from "../src/scan-process.js";
test("Stationsfilter lassen Datenbank vor Paginierung kombinieren",()=>{
  const calls=[];
  const q={eq:(...args)=>{calls.push(["eq",...args]);return q;},in:(...args)=>{calls.push(["in",...args]);return q;}};
  assert.equal(applyStationFilters(q,{central:"mindestens",returned:"offen",issued:"voll"}),q);
  assert.deepEqual(calls,[["in","zentral_filter",["teil","voll"]],["in","rueck_filter",["kein","teil"]],["eq","ausgabe_filter","voll"]]);
  calls.length=0;
  applyStationFilters(q,{central:"nicht_vorgesehen",returned:"unbekannt",issued:""});
  assert.deepEqual(calls,[["eq","zentral_filter","nicht_vorgesehen"],["eq","rueck_filter","unbekannt"]]);
});
test("Lafnitz, Wiener Neustadt und Pottendorf: fehlender Scan kein Fehlbearbeitungsnachweis",()=>{
  assert.equal(centralEvidence({filiale:"823"}),"Nicht vorgesehen");
  assert.match(centralEvidence({filiale:"812"}),/Eigenproduktion möglich/);
  assert.match(centralEvidence({filiale:"813"}),/Eigenproduktion möglich/);
  assert.equal(centralEvidence({filiale:"111"}),"Kein Zentralscan belegt");
  assert.equal(centralEvidence({filiale:"111",zentral_am:"2026-12-29T10:00:00"}),"Zentralscan vorhanden");
});
test("Abschnittsdauer nur aus belegten und chronologischen Scanzeitpunkten",()=>{
  assert.equal(scanIntervalHours("2026-12-22T11:00:00","2026-12-28T11:00:00"),144);
  assert.equal(scanIntervalHours("2026-12-22T11:00:00","2026-12-30T11:00:00"),192);
  assert.equal(scanIntervalHours("2026-12-22T11:00:00",null),null);
  assert.equal(scanIntervalHours("2026-12-29T11:00:00","2026-12-28T11:00:00"),null);
  assert.equal(scanIntervalHours("ungültig","2026-12-30T11:00:00"),null);
});
