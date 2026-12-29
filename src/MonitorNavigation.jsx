import React from "react";
import { Briefcase, ChevronRight, Factory, LayoutGrid, Shirt, Truck, Users } from "lucide-react";
import { getMonitorGroup, getVisibleMonitorGroups, OVERVIEW_VIEW } from "./monitor-navigation.js";

const ICONS = { factory: Factory, shirt: Shirt, users: Users, briefcase: Briefcase, truck: Truck };
const navButton = (active) =>
  `flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${active
    ? "border-blue-700 bg-blue-700 text-white"
    : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50"}`;

function ModuleButton({ item, onSelect, current = false }) {
  return (
    <button
      type="button"
      aria-current={current ? "page" : undefined}
      onClick={() => onSelect(item)}
      className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${current
        ? "border-blue-700 bg-blue-50 text-blue-900"
        : "border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-300 hover:bg-blue-50"}`}
    >
      {item.label}
      <ChevronRight className="shrink-0 text-slate-400" size={18} aria-hidden="true" />
    </button>
  );
}

function GroupCard({ group, onSelect }) {
  const Icon = ICONS[group.icon];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby={group.key}>
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-800">
          <Icon size={24} aria-hidden="true" />
        </div>
        <h2 id={group.key} className="text-xl font-black text-slate-900">{group.label}</h2>
      </div>
      <div className="flex flex-col gap-2">
        {group.items.map((item) => <ModuleButton key={item.key} item={item} onSelect={onSelect} />)}
      </div>
    </section>
  );
}

export function MonitorNavigation({ view, onNavigate, onOpenCare, permissions }) {
  const groups=getVisibleMonitorGroups(permissions);
  const group=groups.find(g=>g.key===getMonitorGroup(view)?.key);
  const onSelect = (item) => item.external ? onOpenCare() : onNavigate(item.key);
  return (
    <>
      <nav aria-label="Hauptbereiche" className="mb-4 flex flex-wrap gap-2">
        <button type="button" className={navButton(view === OVERVIEW_VIEW)} aria-current={view === OVERVIEW_VIEW ? "page" : undefined} onClick={() => onNavigate(OVERVIEW_VIEW)}>
          <LayoutGrid size={18} aria-hidden="true" /> Übersicht
        </button>
        {groups.map((entry) => {
          const Icon = ICONS[entry.icon];
          return (
            <button type="button" key={entry.key} className={navButton(group === entry)} aria-current={group === entry ? (view === entry.key ? "page" : "true") : undefined} onClick={() => onNavigate(entry.key)}>
              <Icon size={18} aria-hidden="true" /> {entry.label}
            </button>
          );
        })}
      </nav>
      {group && view !== group.key && (
        <nav aria-label={group.label} className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-4">
          {group.items.map((item) => (
            <button type="button" key={item.key} className={navButton(view === item.key)} aria-current={view === item.key ? "page" : undefined} onClick={() => onSelect(item)}>
              {item.label}
            </button>
          ))}
        </nav>
      )}
    </>
  );
}

export function MonitorOverview({ view, onNavigate, onOpenCare, permissions }) {
  const groups=getVisibleMonitorGroups(permissions);
  const group=groups.find(g=>g.key===getMonitorGroup(view)?.key);
  const allGroups = view === OVERVIEW_VIEW;
  if (!allGroups && (!group || view !== group.key)) return null;
  const onSelect = (item) => item.external ? onOpenCare() : onNavigate(item.key);
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="mb-5 text-2xl font-black text-slate-900">{allGroups ? "Übersicht" : group.label}</h1>
      <div className={allGroups ? "grid gap-4 sm:grid-cols-2" : "max-w-2xl"}>
        {(allGroups ? groups : [group]).map((entry) => <GroupCard key={entry.key} group={entry} onSelect={onSelect} />)}
      </div>
    </div>
  );
}
