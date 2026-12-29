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
