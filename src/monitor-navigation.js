// One source of truth for the interactive navigation. Dedicated kiosk links
// are intentionally handled by App, not by this menu.
export const OVERVIEW_VIEW = "uebersicht";

export const MONITOR_GROUPS = [
  {
    key: "bereich-produktion",
    label: "Produktion",
    icon: "factory",
    items: [
      { key: "annahme", label: "Kunden übernehmen" },
      { key: "waschplan", label: "Waschplan" },
      { key: "monitor", label: "Verpackungsmonitor" },
      { key: "leitung", label: "Produktionsleitung" },
    ],
  },
  {
    key: "bereich-filialen",
    label: "Putzerei & Filialen",
    icon: "shirt",
    items: [
      { key: "warenverfolgung", label: "Warenverfolgung" },
      { key: "auftragsverfolgung", label: "Auftragsverfolgung" },
      { key: "bearbeitungsvorschau", label: "Bearbeitungsvorschau" },
      { key: "interneverrechnung", label: "Interne Verrechnung" },
    ],
  },
  {
    key: "bereich-personal",
    label: "Personal",
    icon: "users",
    items: [
      { key: "personalplanung", label: "Personalplanung" },
      { key: "personalmonitor", label: "Personalübersicht" },
      { key: "urlaubsliste", label: "Urlaubsliste" },
    ],
  },
  {
    key: "bereich-verwaltung",
    label: "Verwaltung",
    icon: "briefcase",
    items: [{ key: "stammdaten", label: "Stammdaten" }, { key: "benutzerverwaltung", label: "Benutzerverwaltung", adminOnly: true }],
  },
  {
    key: "bereich-fuhrpark",
    label: "Fuhrpark",
    icon: "truck",
    items: [
      { key: "fuhrpark", label: "Fuhrparkübersicht" },
      { key: "wochenplanung", label: "Wocheneinteilung" },
      { key: "fahrerstamm", label: "Mitarbeiterstamm" },
      { key: "tourenstamm", label: "Tourenstamm" },
      { key: "fahrerurlaub", label: "Urlaubsliste Fahrer" },
      { key: "fahrtenbuch", label: "Persönliches Fahrtenbuch" },
    ],
  },
];

const legacyGroups = {
  station: "bereich-produktion",
  luftbild: "bereich-produktion",
  touren: "bereich-produktion",
  stats: "bereich-produktion",
  personaldisplay: "bereich-personal",
};

export function getMonitorGroup(view) {
  return MONITOR_GROUPS.find((group) =>
    group.key === view ||
    group.key === legacyGroups[view] ||
    group.items.some((item) => item.key === view)
  );
}

export function getMonitorStartView(params, authenticatedPortal) {
  const requested = params.get("view");
  if (requested==="pflegehilfe") return authenticatedPortal?OVERVIEW_VIEW:"annahme";
  if (requested) return requested;
  // Never change a dedicated display, takeover, station or fixed-mode startup.
  const dedicated = ["fixed", "station", "mode", "display"].some((key) => params.has(key));
  return authenticatedPortal && !dedicated ? OVERVIEW_VIEW : "annahme";
}

// Only real existing authorization boundaries are hidden here; kiosk routes stay unchanged.
export function canOpenMonitorView(view, permissions){
  if(view==="benutzerverwaltung")return Boolean(permissions?.admin);
  if(!permissions)return true;
  if(["bereich-fuhrpark","fuhrpark","wochenplanung","fahrerstamm","tourenstamm","fahrtenbuch"].includes(view))return Boolean(permissions.fleetRead);
  if(view==="fahrerurlaub")return Boolean(permissions.fleetRead&&permissions.fleetEdit);
  if(view==="urlaubsliste")return Boolean(permissions.leave);
  return true;
}
export function getVisibleMonitorGroups(permissions){
  return MONITOR_GROUPS.map(group=>({...group,items:group.items.filter(item=>canOpenMonitorView(item.key,permissions))})).filter(group=>group.items.length>0);
}

