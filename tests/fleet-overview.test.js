import test from "node:test";
import assert from "node:assert/strict";
import { filterFleet, vehicleType, formatMonth, formatSourceDate, contractStatus, EMPTY_FILTERS } from "../src/fleet-overview.js";

const sample = [
  { registration_plate: "XX-123AB", company: "Beispiel GmbH", assigned_to: "Test", make: "Fahrzeug", model: "A", vehicle_type: "LKW", financing_type: "Leasing", financing_label: "Leasing 02/27" },
  { registration_plate: "XX-456CD", company: "Muster KG", assigned_to: null, make: "Fahrzeug", model: "B", vehicle_type: null, financing_type: "Leihauto", financing_label: "Leihauto" }
];

test("Search normalizes license plate spacing and hyphens", () => {
  assert.deepEqual(filterFleet(sample, { ...EMPTY_FILTERS, query: "xx 123ab" }), [sample[0]]);
  assert.deepEqual(filterFleet(sample, { ...EMPTY_FILTERS, query: "Fahrzeug" }), sample);
});
test("Filters combine and missing types are explicit", () => {
  assert.equal(vehicleType(sample[1]), "Nicht angegeben");
  assert.deepEqual(filterFleet(sample, { ...EMPTY_FILTERS, company: "Muster KG", type: "Nicht angegeben", financing: "Leihauto" }), [sample[1]]);
  assert.deepEqual(filterFleet(sample, { ...EMPTY_FILTERS, company: "Muster KG", type: "LKW" }), []);
});
test("Month-only contract data is not displayed as an invented day", () => {
  assert.equal(formatMonth("2027-02-01"), "02/2027");
  assert.equal(formatMonth(null), "–");
  assert.equal(formatSourceDate("2026-10-16"), "16.10.2026");
  assert.equal(contractStatus("2026-11-01", new Date(2026, 11, 29)).kind, "overdue");
  assert.equal(contractStatus("2027-02-01", new Date(2026, 11, 29)).kind, "soon");
  assert.equal(contractStatus("2028-02-01", new Date(2026, 11, 29)), null);
});

import { FLEET_FIELDS, buildFleetPatch, parseField, editText } from "../src/fleet-overview.js";
const field=(key)=>FLEET_FIELDS.find(f=>f.key===key);
test("Validates, normalizes and changes individual cells without overwriting other fields",()=>{
  assert.deepEqual(buildFleetPatch({registration_plate:"xx-123ab",power_kw:"103",insurance_premium:"1.035,10",contract_end_month:"03/2030"}),{registration_plate:"XX-123AB",power_kw:103,insurance_premium:1035.1,contract_end_month:"2030-03-01"});
  assert.deepEqual(buildFleetPatch({assigned_to:""}),{assigned_to:null});
  assert.equal(parseField(field("gap"),"nein"),"nein");
  assert.throws(()=>buildFleetPatch({company:""}));
  assert.throws(()=>buildFleetPatch({contract_end_month:"13/2030"}));
  assert.throws(()=>buildFleetPatch({model_year:"1899"}));
  assert.throws(()=>buildFleetPatch({insurance_premium:"-1"}));
  assert.equal(editText(field("insurance_premium"),331.23),"331,23");
});
