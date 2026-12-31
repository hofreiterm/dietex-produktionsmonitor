import test from "node:test";
import assert from "node:assert/strict";
import { MONITOR_GROUPS, OVERVIEW_VIEW, getMonitorGroup, getMonitorStartView, getVisibleMonitorGroups, canOpenMonitorView } from "../src/monitor-navigation.js";

test("Every existing interactive menu item remains reachable once", () => {
  const expected = ["annahme", "waschplan", "monitor", "stammdaten", "leitung", "personalplanung", "personalmonitor", "urlaubsliste", "warenverfolgung", "auftragsverfolgung", "bearbeitungsvorschau", "interneverrechnung", "fuhrpark", "wochenplanung", "fahrerstamm", "tourenstamm", "fahrerurlaub","benutzerverwaltung","fahrtenbuch"];
  const items = MONITOR_GROUPS.flatMap((group) => group.items);
  assert.deepEqual(items.map((item) => item.key).sort(), expected.sort());
  assert.equal(new Set(items.map((item) => item.key)).size, items.length);
  assert.deepEqual(items.filter((item) => item.external).map((item) => item.key), []);
  for (const group of MONITOR_GROUPS) {
    assert.equal(getMonitorGroup(group.key), group);
    for (const item of group.items) assert.equal(getMonitorGroup(item.key), group);
  }
  assert.equal(getMonitorGroup(OVERVIEW_VIEW), undefined);
});

test("Overview is the default only in the authenticated interactive application", () => {
  assert.equal(getMonitorStartView(new URLSearchParams(), true), OVERVIEW_VIEW);
  assert.equal(getMonitorStartView(new URLSearchParams("portal=personalplanung"), true), OVERVIEW_VIEW);
  assert.equal(getMonitorStartView(new URLSearchParams(), false), "annahme");
  for (const query of ["fixed=1", "station=jenway-kleinteile", "mode=uebernahme", "display=waescherei-gang"]) {
    assert.equal(getMonitorStartView(new URLSearchParams(query), true), "annahme");
  }
});

test("Explicit links including old kiosk and personnel routes keep their requested view", () => {
  for (const view of ["uebernahme", "annahme", "monitor", "station", "waschplan", "touren", "expedit", "personaldisplay", "urlaubsliste", "personalplanung", "warenverfolgung", "auftragsverfolgung", "bearbeitungsvorschau", "interneverrechnung", "uebersicht", "fuhrpark", "wochenplanung", "fahrerstamm", "tourenstamm", "fahrerurlaub"]) {
    for (const authenticated of [true, false]) {
      assert.equal(getMonitorStartView(new URLSearchParams("view=" + view), authenticated), view);
    }
  }
});

test("Fleet owns its separate main area",()=>{assert.equal(getMonitorGroup("fuhrpark").key,"bereich-fuhrpark");assert.equal(getMonitorGroup("stammdaten").key,"bereich-verwaltung");});

test("Weekly planning is under fleet",()=>assert.equal(getMonitorGroup("wochenplanung").key,"bereich-fuhrpark"));

test("Administrative navigation only appears with a real administrator permission",()=>{
  const keys=p=>getVisibleMonitorGroups(p).flatMap(g=>g.items.map(i=>i.key));
  assert.equal(keys({admin:false,fleetRead:false,leave:false}).includes("benutzerverwaltung"),false);
  assert.equal(keys({admin:true,fleetRead:true,fleetEdit:true,leave:true}).includes("benutzerverwaltung"),true);
  assert.equal(keys({admin:false,fleetRead:true,fleetEdit:false,leave:true}).includes("fahrerurlaub"),false);
  assert.equal(keys({admin:false,fleetRead:false,leave:true}).includes("fuhrpark"),false);
  assert.equal(canOpenMonitorView("benutzerverwaltung",null),false);
  assert.equal(canOpenMonitorView("wochenplanung",{fleetRead:true}),true);
  assert.equal(canOpenMonitorView("annahme",null),true);
  assert.equal(canOpenMonitorView("waschplan",null),true);
});
test("Removed Pflegehilfe has no navigation item and old links return to overview",()=>{
 assert.equal(getMonitorStartView(new URLSearchParams("view=pflegehilfe"),true),OVERVIEW_VIEW);
 assert.equal(getMonitorGroup("pflegehilfe"),undefined);
});
