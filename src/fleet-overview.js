export const EMPTY_FILTERS = { query: "", company: "", type: "", financing: "" };
export const vehicleType = (row) => row.vehicle_type || "Nicht angegeben";

export function filterFleet(rows, filters = EMPTY_FILTERS) {
  const clean = (value) => String(value || "").toLowerCase().trim();
  const normalized = (value) => clean(value).replace(/[\s-]/g, "");
  const query = clean(filters.query);
  return rows.filter((row) => {
    if (filters.company && row.company !== filters.company) return false;
    if (filters.type && vehicleType(row) !== filters.type) return false;
    if (filters.financing && row.financing_type !== filters.financing) return false;
    return !query || [row.registration_plate, row.assigned_to, row.company, row.make, row.model, row.financing_label]
      .some((value) => clean(value).includes(query))
      || normalized(row.registration_plate).includes(normalized(query));
  });
}

export function formatMonth(value) {
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(value || "");
  return match ? match[2] + "/" + match[1] : "–";
}

export function formatSourceDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  return match ? match[3] + "." + match[2] + "." + match[1] : "–";
}

export function contractStatus(value, now = new Date()) {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(value);
  if (!match) return null;
  const delta = Number(match[1]) * 12 + Number(match[2]) - 1 - (now.getFullYear() * 12 + now.getMonth());
  if (delta < 0) return { text: "Frist laut Liste überschritten – prüfen", kind: "overdue" };
  if (delta === 0) return { text: "Dieser Monat", kind: "soon" };
  if (delta <= 3) return { text: "In " + delta + " Monat" + (delta === 1 ? "" : "en"), kind: "soon" };
  return null;
}

export const FLEET_FIELDS = [
  { key:"registration_plate", label:"Kennzeichen", required:true, width:"w-36", group:"base" },
  { key:"company", label:"Gesellschaft", required:true, width:"w-56", group:"base" },
  { key:"financing_type", label:"Finanzierungsart", required:true, options:["Eigentum","Leasing","Finanzierung","Leihauto","Nicht geklärt"], width:"w-40", group:"base" },
  { key:"financing_label", label:"Finanzierung", required:true, width:"w-48", group:"base" },
  { key:"contract_end_month", label:"Ablauf (MM/JJJJ)", type:"month", width:"w-40", group:"base" },
  { key:"assigned_to", label:"Fahrer / Zuordnung", width:"w-48", group:"base" },
  { key:"make", label:"Marke", width:"w-32", group:"base" },
  { key:"model", label:"Typ / Modell", width:"w-40", group:"base" },
  { key:"vehicle_type", label:"Fahrzeugart", options:["LKW","PKW","Anhänger","Bus","Sonstiges"], width:"w-32", group:"base" },
  { key:"planning_category", label:"Planungsart", options:["Bus","LKW","PKW","Anhänger LKW","Anhänger PKW"], width:"w-40", group:"base" },
  { key:"required_license", label:"Mindestführerschein", options:["B","BE","C1","C1E","C","CE"], width:"w-40", group:"base" },
  { key:"tow_support", label:"Anhänger-Eignung", options:["Kein","LKW","PKW"], width:"w-40", group:"base" },
  { key:"use_purpose", label:"Verwendungsbestimmung", width:"w-40", group:"base" },
  { key:"model_year", label:"Baujahr", type:"integer", min:1900, max:2100, width:"w-24", group:"base" },
  { key:"power_kw", label:"kW", type:"integer", min:0, width:"w-24", group:"base" },
  { key:"payload_kg", label:"Nutzlast (kg)", type:"integer", min:0, width:"w-28", group:"base" },
  { key:"insurer", label:"Versicherer", width:"w-36", group:"insurance" },
  { key:"insurance_premium", label:"Versicherung 2026 (€)", type:"money", width:"w-40", group:"insurance" },
  { key:"insurance_product", label:"Produkt", width:"w-32", group:"insurance" },
  { key:"list_price", label:"Listenpreis (€)", type:"money", width:"w-36", group:"insurance" },
  { key:"extra_equipment", label:"Sonderausstattung (€)", type:"money", width:"w-40", group:"insurance" },
  { key:"insured_value", label:"LP gesamt (€)", type:"money", width:"w-36", group:"insurance" },
  { key:"gap", label:"GAP", options:["ja","nein"], width:"w-24", group:"insurance" },
  { key:"deductible", label:"Selbstbehalt (€)", type:"money", width:"w-36", group:"insurance" },
  { key:"kasko_premium", label:"Kasko 2026 (€)", type:"money", width:"w-36", group:"insurance" },
  { key:"notes", label:"Bemerkungen", width:"w-64", group:"insurance" },
];
export const FLEET_COLUMNS = ["id","updated_at","archived_at","source_date",...FLEET_FIELDS.map(field=>field.key)].join(",");
const eur = new Intl.NumberFormat("de-AT",{minimumFractionDigits:2,maximumFractionDigits:2});
export function editText(field,value) {
  if(value == null) return "";
  if(field.type === "month") return formatMonth(value);
  if(field.type === "money") return String(value).replace(".",",");
  return String(value);
}
export function displayValue(field,value) {
  if(value == null || value === "") return "–";
  if(field.type === "month") return formatMonth(value);
  if(field.type === "money") return eur.format(Number(value));
  return String(value);
}
export function parseField(field,value) {
  const clean=String(value == null ? "" : value).trim();
  if(!clean) {
    if(field.required) throw new Error(field.label + " ist erforderlich.");
    return null;
  }
  if(field.options && !field.options.includes(clean)) throw new Error(field.label + ": ungültige Auswahl.");
  if(field.type === "month") {
    const a= /^(0[1-9]|1[0-2])\/(\d{4})$/.exec(clean);
    const b= /^(\d{4})-(0[1-9]|1[0-2])(?:-01)?$/.exec(clean);
    if(!a && !b) throw new Error(field.label + ": Monat als MM/JJJJ eingeben.");
    const yr=Number(a?a[2]:b[1]);
    if(yr<1900||yr>2100) throw new Error(field.label + ": ungültiges Jahr.");
    return a ? a[2]+"-"+a[1]+"-01" : b[1]+"-"+b[2]+"-01";
  }
  if(field.type === "integer") {
    if(!/^\d+$/.test(clean)) throw new Error(field.label + ": ganze Zahl eingeben.");
    const n=Number(clean);
    if(!Number.isSafeInteger(n)||n<(field.min||0)||n>(field.max||2147483647)) throw new Error(field.label + ": Wert außerhalb des zulässigen Bereichs.");
    return n;
  }
  if(field.type === "money") {
    const raw=clean.replace(/[€\s]/g,"");
    const amount=raw.includes(",") ? raw.replace(/\./g,"").replace(",",".") : raw;
    if(!/^\d+(?:\.\d{1,2})?$/.test(amount)||Number(amount)>9999999999.99) throw new Error(field.label + ": gültigen Betrag eingeben.");
    return Number(amount);
  }
  return field.key === "registration_plate" ? clean.toUpperCase() : clean;
}
export function buildFleetPatch(draft) {
  const patch={};
  for(const field of FLEET_FIELDS) if(Object.prototype.hasOwnProperty.call(draft,field.key)) patch[field.key]=parseField(field,draft[field.key]);
  return patch;
}
