import React, { useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, Truck } from "lucide-react";
import { EMPTY_FILTERS, filterFleet, vehicleType, formatMonth, formatSourceDate, contractStatus } from "./fleet-overview.js";

const columns = "registration_plate,company,assigned_to,make,model,vehicle_type,use_purpose,model_year,power_kw,payload_kg,financing_type,financing_label,contract_end_month,source_date";

function Metric({ label, value }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-sm font-bold text-slate-600">{label}</div>
      <div className="mt-1 text-3xl font-black tabular-nums text-slate-900">{value}</div>
    </div>
  );
}

function Filter({ label, value, options, onChange }) {
  return (
    <label className="block min-w-0 text-sm font-bold text-slate-700">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal text-slate-900">
        <option value="">Alle</option>
        {options.map((option) => <option value={option} key={option}>{option}</option>)}
      </select>
    </label>
  );
}

function Term({ row }) {
  const status = contractStatus(row.contract_end_month);
  return (
    <div>
      <span className="font-bold tabular-nums">{formatMonth(row.contract_end_month)}</span>
      {status && <div className={`mt-1 text-xs font-bold ${status.kind === "overdue" ? "text-red-700" : "text-amber-800"}`}>{status.text}</div>}
    </div>
  );
}

function Vehicle({ row }) {
  return (
    <div>
      <div className="font-bold text-slate-900">{[row.make, row.model].filter(Boolean).join(" ") || "–"}</div>
      <div className="mt-1 text-xs text-slate-600">{[vehicleType(row), row.model_year, row.power_kw != null ? row.power_kw + " kW" : null, row.payload_kg != null ? row.payload_kg + " kg Nutzlast" : null].filter(Boolean).join(" · ")}</div>
    </div>
  );
}

export default function FleetOverview({ client }) {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [rows, setRows] = useState([]);
  const [state, setState] = useState("loading");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setState("loading");
    setRows([]);
    (async () => {
      try {
        const { data: sessionData, error: sessionError } = await client.auth.getSession();
        if (sessionError) throw sessionError;
        const id = sessionData.session?.user?.id;
        if (!id) { if (active) setState("denied"); return; }
        const { data: permission, error: permissionError } = await client.from("fleet_viewers")
          .select("user_id").eq("user_id", id).maybeSingle();
        if (permissionError) throw permissionError;
        if (!permission) { if (active) setState("denied"); return; }
        const { data, error } = await client.from("fleet_vehicles").select(columns).order("registration_plate").limit(1000);
        if (error) throw error;
        if (active) {
          setRows(data || []);
          setState("ready");
        }
      } catch {
        if (active) setState("error");
      }
    })();
    return () => { active = false; };
  }, [client, revision]);

  const filtered = useMemo(() => filterFleet(rows, filters), [rows, filters]);
  const options = useMemo(() => ({
    companies: [...new Set(rows.map((row) => row.company))].sort(),
    types: [...new Set(rows.map(vehicleType))].sort(),
    financing: [...new Set(rows.map((row) => row.financing_type))].sort()
  }), [rows]);
  const update = (key, value) => setFilters((previous) => ({ ...previous, [key]: value }));

  return (
    <section className="mx-auto max-w-[1600px]">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-800"><Truck size={26} aria-hidden="true" /></div>
          <div>
            <h1 className="text-2xl font-black">Fuhrparkübersicht</h1>
            {state === "ready" && rows.length > 0 && <p className="mt-1 text-sm text-slate-600">Datenstand: {formatSourceDate(rows[0].source_date)} · Schreibgeschützt</p>}
          </div>
        </div>
        <button type="button" disabled={state === "loading"} onClick={() => setRevision((value) => value + 1)} className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold disabled:opacity-50"><RefreshCw size={17} aria-hidden="true" /> Aktualisieren</button>
      </header>

      {state === "loading" && <div role="status" className="rounded-xl border bg-white p-5 text-slate-600">Fuhrpark wird geladen …</div>}
      {state === "denied" && <div className="rounded-xl border bg-white p-5"><h2 className="font-black">Kein Zugriff auf die Fuhrparkübersicht</h2><p className="mt-2 text-sm text-slate-600">Die Freigabe erfolgt gesondert durch die Verwaltung.</p></div>}
      {state === "error" && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 font-bold text-red-800">Die Fuhrparkdaten konnten nicht geladen werden. Bitte aktualisieren.</div>}
      {state === "ready" && (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Metric label="Einträge gesamt" value={rows.length} />
            <Metric label="LKW laut Liste" value={rows.filter((row) => row.vehicle_type === "LKW").length} />
            <Metric label="PKW laut Liste" value={rows.filter((row) => row.vehicle_type === "PKW").length} />
            <Metric label="Anhänger" value={rows.filter((row) => row.vehicle_type === "Anhänger").length} />
            <Metric label="Leihautos" value={rows.filter((row) => row.financing_type === "Leihauto").length} />
          </div>
          <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <label className="block min-w-0 text-sm font-bold text-slate-700">
                Suche
                <div className="relative mt-1">
                  <Search aria-hidden="true" size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input value={filters.query} onChange={(event) => update("query", event.target.value)} placeholder="Kennzeichen, Fahrzeug, Fahrer" className="block w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 font-normal text-slate-900" />
                </div>
              </label>
              <Filter label="Gesellschaft" value={filters.company} options={options.companies} onChange={(value) => update("company", value)} />
              <Filter label="Fahrzeugart" value={filters.type} options={options.types} onChange={(value) => update("type", value)} />
              <Filter label="Vertragsart" value={filters.financing} options={options.financing} onChange={(value) => update("financing", value)} />
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 text-sm text-slate-600">
              <span role="status">{filtered.length} von {rows.length} Einträgen</span>
              <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="font-bold text-blue-700 hover:underline">Filter zurücksetzen</button>
            </div>
          </div>

          {filtered.length === 0 ? <div className="rounded-xl border bg-white p-5 text-slate-600">Keine passenden Fahrzeuge gefunden.</div> : (
            <>
              <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>{["Kennzeichen", "Gesellschaft", "Fahrzeug", "Fahrer / Zuordnung", "Vertragsart", "Ablauf laut Liste"].map((heading) => <th scope="col" key={heading} className="px-4 py-3 font-black">{heading}</th>)}</tr>
                  </thead>
                  <tbody>
                    {filtered.map((row) => (
                      <tr key={row.registration_plate} className="border-t border-slate-200 hover:bg-slate-50">
                        <td className="whitespace-nowrap px-4 py-3 font-black">{row.registration_plate}</td>
                        <td className="px-4 py-3">{row.company}</td>
                        <td className="px-4 py-3"><Vehicle row={row} /></td>
                        <td className="px-4 py-3">{row.assigned_to || "–"}</td>
                        <td className="px-4 py-3"><div className="font-bold">{row.financing_type}</div><div className="text-xs text-slate-600">{row.financing_label}</div></td>
                        <td className="px-4 py-3"><Term row={row} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="grid gap-3 md:hidden">
                {filtered.map((row) => (
                  <article key={row.registration_plate} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="mb-2 text-lg font-black">{row.registration_plate}</div>
                    <Vehicle row={row} />
                    <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 border-t pt-3 text-sm">
                      <dt className="text-slate-500">Gesellschaft</dt><dd>{row.company}</dd>
                      <dt className="text-slate-500">Zuordnung</dt><dd>{row.assigned_to || "–"}</dd>
                      <dt className="text-slate-500">Vertrag</dt><dd>{row.financing_label}</dd>
                      <dt className="text-slate-500">Ablauf laut Liste</dt><dd><Term row={row} /></dd>
                    </dl>
                  </article>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
