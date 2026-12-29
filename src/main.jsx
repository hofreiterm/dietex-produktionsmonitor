import "./index.css";
import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom/client";
import { createClient } from "@supabase/supabase-js";
import { MessageCircle, Mic, Phone } from "lucide-react";
import { jsPDF } from "jspdf";
import * as XLSX from "xlsx";
import PersonnelLeave, { useLeaveAccess, useLeaveRows } from "./PersonnelLeave.jsx";
import Warenverfolgung from "./Warenverfolgung.jsx";
import FleetOverview from "./FleetOverview.jsx";
import FleetWeekPlanner from "./FleetWeekPlanner.jsx";
import { FleetMasterData, FleetDriverLeave } from "./FleetMasterData.jsx";
import { MonitorNavigation, MonitorOverview } from "./MonitorNavigation.jsx";
import { getMonitorStartView, canOpenMonitorView } from "./monitor-navigation.js";
import UserAdministration from "./UserAdministration.jsx";
import FleetLogbook from "./FleetLogbook.jsx";
import { groupWashRows, washItemIds, washGroupMove } from "./wash-plan.js";
import { LEAVE_DEPARTMENTS, LEAVE_TYPES, leaveIdentity, mergeLeaveStatuses } from "./personnel-leave.js";
import personnelFloorPlanUrl from "./assets/plan-waescherei-putzerei.jpg";
import tvFloorPlanUrl from "./assets/tv-grundriss.jpg";

// Capture the auth link type before the SDK processes the URL fragment.
const authLinkType = new URLSearchParams(window.location.hash.slice(1)).get("type")
  || new URLSearchParams(window.location.search).get("type");
const isPasswordSetupLink = authLinkType === "invite" || authLinkType === "recovery";
const supabase = createClient(
  "https://dkdusyigghttjxdpbofy.supabase.co",
  "sb_publishable_Mr55Ge_ud02QSvXwWj0hTg_EQa19pPs"
);

const ADMIN_PIN = import.meta.env.VITE_ADMIN_PIN || "";
const PROTECTED_VIEWS = new Set(["stammdaten", "leitung", "personalplanung"]);
const MANUAL_LEAVE_STATUSES = new Set(["urlaub", "za", "krank"]);

function isProtectedView(view) {
  return PROTECTED_VIEWS.has(view);
}

function isAdminSessionUnlocked() {
  try {
    return sessionStorage.getItem("dietexAdminUnlocked") === "1";
  } catch {
    return false;
  }
}

const CATEGORIES = {
  Bettwäsche: ["Deckenbezüge + Leintücher", "Polsterbezüge"],
  Frottee: ["Frottee", "Spannleintücher", "Bademäntel"],
  Tischwäsche: ["Tischtücher + Deckservietten", "Mundservietten"],
  Putzerei: ["Putzerei"],
};

const WASH_CATEGORIES = ["Bettwäsche", "Frottee", "Tischwäsche"];

const WASH_STREETS = [
  {
    key: "ws-1",
    name: "Waschstrasse 1",
    capacity: "25 kg",
    description: "Frottee, Spannleintuecher, Bademaentel",
    categories: ["Frottee"],
    className: "border-emerald-400 bg-emerald-50 text-emerald-950",
  },
  {
    key: "ws-2",
    name: "Waschstrasse 2",
    capacity: "50 kg",
    description: "Alles andere",
    categories: ["Bettwäsche", "Tischwäsche"],
    className: "border-blue-400 bg-blue-50 text-blue-950",
  },
];

const ALL_SUBCATEGORIES = [
  "Deckenbezüge + Leintücher",
  "Polsterbezüge",
  "Frottee",
  "Spannleintücher",
  "Bademäntel",
  "Tischtücher + Deckservietten",
  "Tischtücher + Deckservietten",
  "Mundservietten",
  "Putzerei",
];

const CAT_ICON = {
  Bettwäsche: "🛏️",
  Frottee: "🥋",
  Tischwäsche: "🍽️",
  Putzerei: "P",
};

const STATIONS = [
  { key: "jenway-kleinteile", name: "Jenway Kleinteile", items: ["Polsterbezüge", "Mundservietten", "Tischtücher", "Deckservietten", "Tischtücher + Deckservietten"] },
  { key: "jenway-grossteile", name: "Jenway Großteile", items: ["Deckenbezüge + Leintücher"] },
  { key: "jenway-frottee", name: "Jenway Frottee", items: ["Frottee"] },
  { key: "frottee-splt-bm", name: "Frottee SPLT + BM", items: ["Bademäntel", "Spannleintücher"] },
];

const ROWS = [1, 2, 3, 4, 5];
const PLACES = 10;

const PERSONNEL_SHIFTS = [
  { key: "07-12", label: "07:00–12:00" },
  { key: "12-15", label: "12:00–15:00" },
  { key: "15-schluss", label: "15:00–Schluss" },
];

const DEFAULT_PERSONNEL_SHIFT_LABELS = Object.fromEntries(
  PERSONNEL_SHIFTS.map((shift) => [shift.key, shift.label])
);

const PERSONNEL_DAY_STRENGTHS = [
  { key: "schwach", label: "Schwach" },
  { key: "mittel", label: "Mittel" },
  { key: "stark", label: "Stark" },
];

const PERSONNEL_SECTION_PRIORITIES = [
  { key: "must", label: "Muss besetzt sein", rank: 0 },
  { key: "high", label: "Hohe Priorität", rank: 1 },
  { key: "normal", label: "Normal", rank: 2 },
  { key: "optional", label: "Optional", rank: 3 },
];

function normalizePersonnelSectionPriority(priority) {
  return PERSONNEL_SECTION_PRIORITIES.some((entry) => entry.key === priority) ? priority : "normal";
}

const PERSONNEL_SECTIONS = [
  { name: "Übernahme", target: { default: 4 } },
  { name: "Waschstraßen", target: { default: 1 } },
  { name: "Waschmaschinen", target: { "07-12": 1, default: 0 } },
  { name: "Absortierung", target: { default: 2 } },
  { name: "Mangel 1", target: { default: 4 } },
  { name: "Mangel 2", target: { default: 4 } },
  { name: "Frottee 1", target: { default: 1 } },
  { name: "Frottee 2", target: { default: 1 } },
  { name: "BM + SPLT", target: { default: 1 } },
  { name: "Jenway Frottee", target: { default: 1 } },
  { name: "Jenway Kleinteile", target: { default: 1 } },
  { name: "Jenway Großteile", target: { default: 1 } },
  { name: "Expedit", target: { default: 1 } },
  { name: "Poolwäsche", target: { default: 2 } },
  { name: "Wäsche auspacken", target: { flexible: true } },
  { name: "Leitung Wäscherei", target: { default: 1 } },
];


const PERSONNEL_GROUPS = [
  {
    name: "Schmutzwäsche",
    sections: ["Übernahme", "Waschstraßen", "Waschmaschinen"],
  },
  {
    name: "Finishbereich",
    sections: ["Absortierung", "Mangel 1", "Mangel 2", "Frottee 1", "Frottee 2", "BM + SPLT"],
  },
  {
    name: "Verpackung",
    sections: ["Jenway Frottee", "Jenway Kleinteile", "Jenway Großteile", "Expedit", "Poolwäsche"],
  },
];

const PERSONNEL_EMPLOYEES = [
  { name: "Janos", hours: 40 }, { name: "Arpi", hours: 40 }, { name: "Dida", hours: 40 },
  { name: "Laszlo", hours: 40 }, { name: "Mate", hours: 40, maxWorkDaysPerWeek: 2 }, { name: "Milena", hours: 40 },
  { name: "Manu K.", hours: 40 }, { name: "Ibolya", hours: 30 }, { name: "Gabriella", hours: 20 },
  { name: "Olga", hours: 40 }, { name: "Attila", hours: 40 }, { name: "Ahmed", hours: 40 },
  { name: "Norbert", hours: 40 }, { name: "Carina", hours: 24 }, { name: "Krisztian", hours: 40 },
  { name: "Petra", hours: 40 }, { name: "Peter K.", hours: 40 }, { name: "Gabi", hours: 24 },
  { name: "Walid", hours: 40 }, { name: "Edina N.", hours: 30 }, { name: "Laszlo Chef", hours: "" },
  { name: "Edina", hours: 40 }, { name: "Kinga", hours: 20 }, { name: "Lumi", hours: 30 },
  { name: "Martina", hours: 30 }, { name: "Anita", hours: 40 }, { name: "Katalin", hours: 40 },
  { name: "Mari H.", hours: 12 }, { name: "Csaba", hours: 20 }, { name: "Barbara", hours: 20 },
  { name: "Renate", hours: 40 }, { name: "Margret", hours: 40 }, { name: "Nicole", hours: 20 },
  { name: "Brigitte", hours: 27 },
];


const PUTZEREI_SECTIONS = [
  { name: "Übernahme", target: { default: 1 } },
  { name: "Expedit", target: { default: 1 } },
  { name: "Kleinteile", target: { default: 3 } },
  { name: "Verpackung", target: { default: 1 } },
  { name: "Waschmaschinen", target: { default: 1 } },
  { name: "Reinigungsmaschinen", target: { default: 1 } },
  { name: "Tunnelfinisher", target: { default: 1 } },
  { name: "Hemden", target: { default: 2 } },
  { name: "Bügeln", target: { default: 5 } },
];

const PUTZEREI_GROUPS = [
  {
    name: "Putzerei",
    sections: PUTZEREI_SECTIONS.map((section) => section.name),
  },
];

function normalizePersonnelSections(sections, fallback) {
  const source = Array.isArray(sections) && sections.length ? sections : fallback;
  return source.map((section, index) => {
    const allowedEmployeeNames = Array.isArray(section.allowedEmployeeNames)
      ? [...new Set(section.allowedEmployeeNames.map((name) => String(name || "").trim()).filter(Boolean))]
      : [];
    const baseTarget = Object.fromEntries(PERSONNEL_SHIFTS.map((shift) => [
      shift.key,
      section.target?.[shift.key] ?? section.target?.default ?? (section.target?.flexible ? null : 0),
    ]));

    return {
      ...section,
      id: section.id || `section-${index}-${String(section.name || "abteilung").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      startTime: String(section.startTime || "").trim(),
      priority: normalizePersonnelSectionPriority(section.priority),
      restrictedEmployees: section.restrictedEmployees === undefined
        ? allowedEmployeeNames.length > 0
        : Boolean(section.restrictedEmployees),
      allowedEmployeeNames,
      target: baseTarget,
      targetsByStrength: Object.fromEntries(PERSONNEL_DAY_STRENGTHS.map((strength) => [
        strength.key,
        Object.fromEntries(PERSONNEL_SHIFTS.map((shift) => [
          shift.key,
          section.targetsByStrength?.[strength.key]?.[shift.key] ?? baseTarget[shift.key],
        ])),
      ])),
    };
  });
}

const PUTZEREI_SECTION_ALIASES = {
  Putzmaschinen: "Reinigungsmaschinen",
  Kleinwäscheabteilung: "Kleinteile",
  Hemdenabteilung: "Hemden",
  Bügeltische: "Bügeln",
};

function normalizePersonnelPlan(plan) {
  if (!plan || typeof plan !== "object") return {};

  const normalized = {};
  Object.entries(plan).forEach(([key, dayPlan]) => {
    if (!dayPlan || typeof dayPlan !== "object") {
      normalized[key] = dayPlan;
      return;
    }

    const nextDayPlan = { ...dayPlan };
    const previousAutoZa = new Set(Array.isArray(nextDayPlan.autoZa) ? nextDayPlan.autoZa : []);
    if (previousAutoZa.size && Array.isArray(nextDayPlan.za)) {
      nextDayPlan.za = nextDayPlan.za.filter((name) => !previousAutoZa.has(name));
    }
    delete nextDayPlan.autoZa;

    if (key.startsWith("putzerei_")) {
      Object.entries(PUTZEREI_SECTION_ALIASES).forEach(([oldName, newName]) => {
        const oldAssignments = Array.isArray(nextDayPlan[oldName]) ? nextDayPlan[oldName] : [];
        const newAssignments = Array.isArray(nextDayPlan[newName]) ? nextDayPlan[newName] : [];
        if (oldAssignments.length || newAssignments.length) {
          nextDayPlan[newName] = [...new Set([...newAssignments, ...oldAssignments])];
        }
        delete nextDayPlan[oldName];
      });
    }
    normalized[key] = nextDayPlan;
  });

  return normalized;
}

const PUTZEREI_EMPLOYEES = [
  { name: "Elfi", hours: 40 },
  { name: "Sandra", hours: 40 },
  { name: "Nadine", hours: 40 },
  { name: "Natascha", hours: 40 },
  { name: "Timi", hours: 40 },
  { name: "Renate", hours: 30 },
  { name: "Chani", hours: 40 },
  { name: "Nelly", hours: 40 },
  { name: "Carmen", hours: 40 },
  { name: "Kopi", hours: 35 },
  { name: "Silvia", hours: 40 },
  { name: "Siri", hours: 40 },
  { name: "Sylvia L.", hours: 40 },
  { name: "Andrea P.", hours: 40 },
];

const PERSONNEL_WEEKDAYS = [
  { key: 1, label: "Montag", short: "Mo" },
  { key: 2, label: "Dienstag", short: "Di" },
  { key: 3, label: "Mittwoch", short: "Mi" },
  { key: 4, label: "Donnerstag", short: "Do" },
  { key: 5, label: "Freitag", short: "Fr" },
];

const PERSONNEL_START_TIME_OPTIONS = Array.from({ length: 48 }, (_, index) => {
  const hours = String(Math.floor(index / 2)).padStart(2, "0");
  const minutes = index % 2 ? "30" : "00";
  return `${hours}:${minutes}`;
});

const EMPTY_EMPLOYEE_FORM = {
  name: "",
  hours: "",
  maxWorkDaysPerWeek: "",
  preferredWorkplace1: "",
  preferredWorkplace2: "",
  noGoWorkplace1: "",
  noGoWorkplace2: "",
  regularDays: [1, 2, 3, 4, 5],
  regularShifts: ["07-12", "12-15", "15-schluss"],
};

function normalizePersonnelEmployee(employee) {
  const rawMaxWorkDays = employee?.maxWorkDaysPerWeek === undefined && employee?.name === "Mate"
    ? 2
    : employee?.maxWorkDaysPerWeek;
  const parsedMaxWorkDays = rawMaxWorkDays === "" || rawMaxWorkDays === null || rawMaxWorkDays === undefined
    ? ""
    : Number(rawMaxWorkDays);
  return {
    ...employee,
    maxWorkDaysPerWeek: Number.isInteger(parsedMaxWorkDays) && parsedMaxWorkDays >= 1 && parsedMaxWorkDays <= 7
      ? parsedMaxWorkDays
      : "",
    preferredWorkplace1: employee?.preferredWorkplace1 || "",
    preferredWorkplace2: employee?.preferredWorkplace2 || "",
    noGoWorkplace1: employee?.noGoWorkplace1 || "",
    noGoWorkplace2: employee?.noGoWorkplace2 || "",
    regularDays: Array.isArray(employee?.regularDays) ? employee.regularDays : [1, 2, 3, 4, 5],
    regularShifts: Array.isArray(employee?.regularShifts) ? employee.regularShifts : ["07-12", "12-15", "15-schluss"],
  };
}

function normalizePersonnelEmployees(employees, fallback) {
  const source = Array.isArray(employees) ? employees : fallback;
  return source.map(normalizePersonnelEmployee);
}

function normalizeRemovedLeaveEmployees(employees) {
  if (!Array.isArray(employees)) return [];
  const people = new Map();
  for (const row of employees) {
    if (!row || typeof row.employee_name !== "string" || !row.employee_name.trim()
      || !Object.prototype.hasOwnProperty.call(LEAVE_DEPARTMENTS, row.department)) continue;
    const { department, employee_name } = row;
    people.set(leaveIdentity(department, employee_name), { department, employee_name });
  }
  return [...people.values()];
}

const PERSONNEL_DEPARTMENTS = {
  waescherei: {
    label: "Wäscherei",
    sections: PERSONNEL_SECTIONS,
    groups: PERSONNEL_GROUPS,
    employees: PERSONNEL_EMPLOYEES,
  },
  putzerei: {
    label: "Putzerei",
    sections: PUTZEREI_SECTIONS,
    groups: PUTZEREI_GROUPS,
    employees: PUTZEREI_EMPLOYEES,
  },
};


const PERSONNEL_MAPS = {
  waescherei: {
    title: "Gesamtuebersicht Waescherei",
    image: "/plan-skizze-waescherei.jpg",
    imageFallbacks: ["/plan skizze wäscherei.jpg", "/plan%20skizze%20w%C3%A4scherei.jpg"],
    aspect: "aspect-[715/720]",
    zones: [
      { section: "Übernahme", x: 12, y: 88, w: 14 },
      { section: "Waschstraßen", x: 18, y: 32, w: 14 },
      { section: "Waschmaschinen", x: 13, y: 43, w: 14 },
      { section: "Absortierung", x: 48, y: 22, w: 15 },
      { section: "Mangel 1", x: 64, y: 29, w: 14 },
      { section: "Mangel 2", x: 64, y: 50, w: 14 },
      { section: "Frottee 1", x: 86, y: 20, w: 12 },
      { section: "Frottee 2", x: 86, y: 48, w: 12 },
      { section: "BM + SPLT", x: 88, y: 82, w: 12 },
      { section: "Jenway Großteile", x: 42, y: 34, w: 14 },
      { section: "Jenway Kleinteile", x: 42, y: 52, w: 14 },
      { section: "Jenway Frottee", x: 42, y: 68, w: 14 },
      { section: "Poolwäsche", x: 70, y: 84, w: 13 },
      { section: "Expedit", x: 74, y: 75, w: 13 },
      { section: "Wäsche auspacken", x: 25, y: 92, w: 14 },
    ],
  },
  putzerei: {
    title: "Gesamtuebersicht Putzerei",
    image: "/plan-skizze-putzerei.jpg",
    imageFallbacks: ["/plan skizze Putzerei.jpg", "/plan%20skizze%20Putzerei.jpg"],
    aspect: "aspect-[715/522]",
    zones: [
      { section: "Übernahme", x: 10, y: 90, w: 15 },
      { section: "Waschmaschinen", x: 22, y: 38, w: 14 },
      { section: "Putzmaschinen", x: 43, y: 43, w: 14 },
      { section: "Tunnelfinisher", x: 71, y: 25, w: 14 },
      { section: "Hemdenabteilung", x: 77, y: 78, w: 14 },
      { section: "Bügeltische", x: 60, y: 58, w: 14 },
      { section: "Verpackung", x: 88, y: 45, w: 14 },
      { section: "Kleinwäscheabteilung", x: 28, y: 80, w: 15 },
      { section: "Expedit", x: 10, y: 57, w: 13 },
    ],
  },
};

const COMBINED_PERSONNEL_ZONES = [
  { department: "waescherei", section: "Übernahme", x: 5.5, y: 87, w: 5.2 },
  { department: "waescherei", section: "Waschstraßen", x: 8.5, y: 43, w: 5.2 },
  { department: "waescherei", section: "Waschmaschinen", x: 16.5, y: 43, w: 5.8 },
  { department: "waescherei", section: "Absortierung", x: 24, y: 20, w: 5.2 },
  { department: "waescherei", section: "Mangel 1", x: 29, y: 29, w: 5.2 },
  { department: "waescherei", section: "Mangel 2", x: 29, y: 49, w: 5.2 },
  { department: "waescherei", section: "Frottee 1", x: 43, y: 18, w: 5.2 },
  { department: "waescherei", section: "Frottee 2", x: 43, y: 43, w: 5.2 },
  { department: "waescherei", section: "BM + SPLT", x: 45, y: 63, w: 5.2 },
  { department: "waescherei", section: "Jenway Großteile", x: 20, y: 33, w: 6.2 },
  { department: "waescherei", section: "Jenway Kleinteile", x: 20, y: 54, w: 6.2 },
  { department: "waescherei", section: "Jenway Frottee", x: 20, y: 70, w: 5.8 },
  { department: "waescherei", section: "Poolwäsche", x: 29, y: 82, w: 5.2 },
  { department: "waescherei", section: "Expedit", x: 46, y: 84, w: 4.5 },
  { department: "waescherei", section: "Wäsche auspacken", x: 39, y: 75, w: 6.2 },
  { department: "waescherei", section: "Leitung Wäscherei", x: 46, y: 92, w: 6.2 },
  { department: "putzerei", section: "Übernahme", x: 55, y: 88, w: 5.2 },
  { department: "putzerei", section: "Expedit", x: 55, y: 56, w: 4.5 },
  { department: "putzerei", section: "Kleinteile", x: 64, y: 79, w: 5.2 },
  { department: "putzerei", section: "Verpackung", x: 94, y: 48, w: 5.2 },
  { department: "putzerei", section: "Waschmaschinen", x: 61, y: 39, w: 5.8 },
  { department: "putzerei", section: "Reinigungsmaschinen", x: 72, y: 39, w: 6.5 },
  { department: "putzerei", section: "Tunnelfinisher", x: 85, y: 24, w: 5.8 },
  { department: "putzerei", section: "Hemden", x: 89, y: 79, w: 4.8 },
  { department: "putzerei", section: "Bügeln", x: 80, y: 59, w: 4.5 },
];

function normalizePersonnelFloorPlanZones(value) {
  const savedZones = Array.isArray(value) ? value : [];
  const savedByKey = new Map(savedZones.map((zone) => [`${zone.department}-${zone.section}`, zone]));
  const defaultKeys = new Set(COMBINED_PERSONNEL_ZONES.map((zone) => `${zone.department}-${zone.section}`));
  const normalizeZone = (fallback, suppliedSaved = null) => {
    const saved = suppliedSaved || savedByKey.get(`${fallback.department}-${fallback.section}`) || {};
    const x = Number(saved.x);
    const y = Number(saved.y);
    const w = Number(saved.w);
    const normalizedX = Number.isFinite(x) ? Math.min(98, Math.max(2, x)) : fallback.x;
    const normalizedY = Number.isFinite(y) ? Math.min(98, Math.max(2, y)) : fallback.y;
    const normalizedW = Number.isFinite(w) ? Math.min(20, Math.max(3.5, w)) : fallback.w;
    const defaultStartX = Math.min(98, Math.max(2, normalizedX + (normalizedX > 88 ? -normalizedW : normalizedW)));
    const startX = Number(saved.startX);
    const startY = Number(saved.startY);
    return {
      ...fallback,
      x: normalizedX,
      y: normalizedY,
      w: normalizedW,
      startX: Number.isFinite(startX) ? Math.min(98, Math.max(2, startX)) : defaultStartX,
      startY: Number.isFinite(startY) ? Math.min(98, Math.max(2, startY)) : normalizedY,
    };
  };
  const defaults = COMBINED_PERSONNEL_ZONES.map((fallback) => normalizeZone(fallback));
  const custom = savedZones
    .filter((zone) => zone?.department && zone?.section && !defaultKeys.has(`${zone.department}-${zone.section}`))
    .map((zone) => normalizeZone({
      department: zone.department,
      section: zone.section,
      x: Number(zone.x) || 50,
      y: Number(zone.y) || 50,
      w: Number(zone.w) || 5.2,
    }, zone));
  return [...defaults, ...custom];
}

function normalizePersonnelFloorPlanNotes(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((note) => note && String(note.text || "").trim())
    .map((note, index) => {
      const department = note.department === "putzerei" ? "putzerei" : "waescherei";
      const x = Number(note.x);
      const y = Number(note.y);
      const w = Number(note.w);
      return {
        id: String(note.id || `note-${department}-${index}`),
        department,
        text: String(note.text || "").trim(),
        x: Number.isFinite(x) ? Math.min(98, Math.max(2, x)) : department === "waescherei" ? 35 : 72,
        y: Number.isFinite(y) ? Math.min(98, Math.max(2, y)) : 10 + index * 7,
        w: Number.isFinite(w) ? Math.min(35, Math.max(8, w)) : 16,
      };
    });
}

function Button({ children, active, className = "", ...props }) {
  return (
    <button
      type="button"
      className={`rounded-xl border px-4 py-2 text-sm font-semibold transition active:scale-[0.98] ${
        active ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white hover:bg-slate-50"
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

function WhatsAppShareButton({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Tagesübersicht mit allen drei Schichten als PDF über WhatsApp teilen"
      aria-label="Tagesübersicht mit allen drei Schichten als PDF über WhatsApp teilen"
      className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-green-700 bg-[#25D366] text-white shadow-sm transition hover:bg-[#1fbd59] active:scale-95"
    >
      <MessageCircle size={27} strokeWidth={2.4} />
      <Phone className="absolute" size={12} strokeWidth={2.8} />
    </button>
  );
}

function VoiceAssignmentButton({ active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={active ? "Spracheingabe beenden" : "Einteilung per Sprache erfassen"}
      aria-label={active ? "Spracheingabe beenden" : "Einteilung per Sprache erfassen"}
      aria-pressed={active}
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-white shadow-sm transition active:scale-95 ${
        active
          ? "animate-pulse border-red-800 bg-red-600 hover:bg-red-700"
          : "border-emerald-900 bg-emerald-700 hover:bg-emerald-800"
      }`}
    >
      <Mic size={22} strokeWidth={2.6} />
    </button>
  );
}

function Input(props) {
  return (
    <input
      {...props}
      className={`rounded-xl border border-slate-300 px-4 py-2 outline-none focus:ring-2 focus:ring-blue-300 ${
        props.className || ""
      }`}
    />
  );
}

function Logo({ compact = false } = {}) {
  return (
    <div className={`flex items-center ${compact ? "gap-1.5" : "gap-3"}`}>
      <div className={`flex items-center justify-center rounded-full border-red-600 font-black text-red-600 ${compact ? "h-6 w-6 border text-[8px]" : "h-12 w-12 border-4"}`}>
        DIE
      </div>
      <div>
        <div className={`${compact ? "text-sm" : "text-2xl"} font-black leading-none text-sky-600`}>WÄSCHEREI</div>
        <div className={`${compact ? "text-[7px] leading-none" : "text-xs"} font-bold text-sky-600`}>
          by <span className="text-red-600">♡</span> DieTex
        </div>
      </div>
    </div>
  );
}

function categoryStyle(cat, selected) {
  const styles = {
    Bettwäsche: "border-blue-400 bg-blue-50 text-blue-900",
    Frottee: "border-green-400 bg-green-50 text-green-900",
    Tischwäsche: "border-orange-400 bg-orange-50 text-orange-900",
    Putzerei: "border-violet-400 bg-violet-50 text-violet-900",
  };
  return `${styles[cat]} ${selected ? "scale-105 ring-4 ring-blue-200 shadow-lg" : "opacity-90 hover:opacity-100"}`;
}

function getContainerPlan(selected) {
  const plan = [];
  if (selected.includes("Bettwäsche")) plan.push({ type: "Bettwäsche" });
  if (selected.includes("Tischwäsche")) plan.push({ type: "Tischwäsche" });
  if (selected.includes("Frottee")) {
    plan.push({ type: "Frottee" });
    plan.push({ type: "SPLT + BM" });
  }
  return plan;
}

function fmtTime(ts) {
  if (!ts) return "-";
  return new Date(ts).toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit" });
}

function fmtDateTime(ts) {
  if (!ts) return "-";
  return new Date(ts).toLocaleString("de-AT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtDateInput(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

function localDateKey(value = new Date()) {
  const d = value instanceof Date ? value : new Date(value);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateKeyInTimeZone(value = new Date(), timeZone = "Europe/Vienna") {
  const parts = new Intl.DateTimeFormat("de-AT", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function addDaysToDateKey(dateKey, days) {
  const [year, month, day] = String(dateKey).split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function getPersonnelDisplaySchedule(value = new Date(), timeZone = "Europe/Vienna") {
  const parts = new Intl.DateTimeFormat("de-AT", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const minutes = Number(values.hour) * 60 + Number(values.minute);
  let date = `${values.year}-${values.month}-${values.day}`;
  let shift = "07-12";

  if (minutes >= 21 * 60) {
    date = addDaysToDateKey(date, 1);
  } else if (minutes >= 14 * 60 + 30) {
    shift = "15-schluss";
  } else if (minutes >= 11 * 60) {
    shift = "12-15";
  }

  return { date, shift };
}

function getHtmlBuildSignature(html) {
  const match = String(html || "").match(/\/assets\/index-[^"']+\.js/);
  return match ? match[0] : "";
}

function reloadWithCacheBuster() {
  const url = new URL(window.location.href);
  url.searchParams.set("dietex_reload", Date.now().toString());
  window.location.replace(url.toString());
}

function splitIntoColumns(rows, count) {
  const cols = Array.from({ length: count }, () => []);
  rows.forEach((row, idx) => cols[idx % count].push(row));
  return cols;
}

function displaySubcategory(subcategory) {
  if (subcategory === "Tischtücher" || subcategory === "Deckservietten") {
    return "Tischtücher + Deckservietten";
  }
  return subcategory;
}

function normalizePersonnelVoiceText(value) {
  return String(value || "")
    .toLocaleLowerCase("de-DE")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/\b(eins|ein)\b/g, "1")
    .replace(/\bzwei\b/g, "2")
    .replace(/\bdrei\b/g, "3")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function personnelVoiceComparableText(value) {
  return normalizePersonnelVoiceText(value)
    .replace(/ph/g, "f")
    .replace(/ck/g, "k")
    .replace(/tz/g, "z")
    .replace(/ie/g, "i")
    .replace(/y/g, "i")
    .replace(/v/g, "f")
    .replace(/c(?=[aou])/g, "k")
    .replace(/(.)\1+/g, "$1");
}

function personnelVoiceEditDistance(leftValue, rightValue) {
  const left = personnelVoiceComparableText(leftValue);
  const right = personnelVoiceComparableText(rightValue);
  if (!left) return right.length;
  if (!right) return left.length;
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);

  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex];
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const substitutionCost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1;
      current[rightIndex] = Math.min(
        current[rightIndex - 1] + 1,
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + substitutionCost
      );
    }
    previous.splice(0, previous.length, ...current);
  }

  return previous[right.length];
}

function personnelVoiceSimilarity(leftValue, rightValue) {
  const left = personnelVoiceComparableText(leftValue);
  const right = personnelVoiceComparableText(rightValue);
  if (!left || !right) return 0;
  if (left === right) return 1;
  return 1 - (personnelVoiceEditDistance(left, right) / Math.max(left.length, right.length));
}

function personnelVoiceTokenPositions(value) {
  const normalized = normalizePersonnelVoiceText(value);
  const tokens = [];
  const expression = /\S+/g;
  let match;
  while ((match = expression.exec(normalized))) {
    tokens.push({ value: match[0], start: match.index, end: match.index + match[0].length });
  }
  return { normalized, tokens };
}

function personnelVoiceBestOccurrence(textValue, phraseValue) {
  const { normalized, tokens } = personnelVoiceTokenPositions(textValue);
  const phrase = normalizePersonnelVoiceText(phraseValue);
  if (!normalized || !phrase) return null;
  const exactExpression = new RegExp(`(?:^|\\s)(${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")})(?=\\s|$)`);
  const exactMatch = exactExpression.exec(normalized);
  if (exactMatch) {
    const start = exactMatch.index + (exactMatch[0].length - exactMatch[1].length);
    return { start, end: start + exactMatch[1].length, score: 1 };
  }

  const phraseTokenCount = phrase.split(" ").length;
  const phraseLength = personnelVoiceComparableText(phrase).replace(/\s/g, "").length;
  if (phraseLength <= 3) return null;
  const candidateLengths = [...new Set([
    phraseTokenCount,
    phraseTokenCount > 1 ? phraseTokenCount - 1 : phraseTokenCount,
    phraseTokenCount + 1,
  ])];
  let best = null;

  candidateLengths.forEach((candidateLength) => {
    for (let index = 0; index + candidateLength <= tokens.length; index += 1) {
      const endIndex = index + candidateLength - 1;
      const candidate = normalized.slice(tokens[index].start, tokens[endIndex].end);
      const score = personnelVoiceSimilarity(candidate, phrase);
      if (!best || score > best.score) {
        best = { start: tokens[index].start, end: tokens[endIndex].end, score };
      }
    }
  });

  const threshold = phraseTokenCount > 1 ? 0.7 : phraseLength <= 5 ? 0.82 : 0.74;
  return best && best.score >= threshold ? best : null;
}

function personnelVoiceSpokenNumber(value) {
  const token = normalizePersonnelVoiceText(value);
  if (/^\d{1,4}$/.test(token)) return Number(token);
  const cardinalNumbers = {
    elf: 11,
    zwoelf: 12,
    dreizehn: 13,
    vierzehn: 14,
    fuenfzehn: 15,
    sechzehn: 16,
    siebzehn: 17,
    achtzehn: 18,
    neunzehn: 19,
    zwanzig: 20,
    einundzwanzig: 21,
    zweiundzwanzig: 22,
    dreiundzwanzig: 23,
    vierundzwanzig: 24,
    fuenfundzwanzig: 25,
    sechsundzwanzig: 26,
    siebenundzwanzig: 27,
    achtundzwanzig: 28,
    neunundzwanzig: 29,
    dreissig: 30,
    einunddreissig: 31,
  };
  if (Object.prototype.hasOwnProperty.call(cardinalNumbers, token)) return cardinalNumbers[token];
  const ordinalStems = [
    "", "erst", "zweit", "dritt", "viert", "fuenft", "sechst", "siebt", "acht", "neunt", "zehnt",
    "elft", "zwoelft", "dreizehnt", "vierzehnt", "fuenfzehnt", "sechzehnt", "siebzehnt", "achtzehnt", "neunzehnt", "zwanzigst",
    "einundzwanzigst", "zweiundzwanzigst", "dreiundzwanzigst", "vierundzwanzigst", "fuenfundzwanzigst", "sechsundzwanzigst",
    "siebenundzwanzigst", "achtundzwanzigst", "neunundzwanzigst", "dreissigst", "einunddreissigst",
  ];
  const stem = token.replace(/(?:en|er|es|e)$/g, "");
  const ordinalValue = ordinalStems.indexOf(stem);
  return ordinalValue > 0 ? ordinalValue : null;
}

function personnelVoiceDateKey(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parsePersonnelVoiceDate(value, referenceDateKey) {
  const normalized = normalizePersonnelVoiceText(value);
  if (!normalized) return null;
  if (/\bvorgestern\b/.test(normalized)) return addDaysToDateKey(referenceDateKey, -2);
  if (/\bgestern\b/.test(normalized)) return addDaysToDateKey(referenceDateKey, -1);
  if (/\bheute\b/.test(normalized)) return referenceDateKey;

  const referenceDate = new Date(`${referenceDateKey}T12:00:00`);
  const weekdayMap = {
    sonntag: 0,
    montag: 1,
    dienstag: 2,
    mittwoch: 3,
    donnerstag: 4,
    freitag: 5,
    samstag: 6,
  };
  const weekdayEntry = Object.entries(weekdayMap).find(([weekday]) => new RegExp(`\\b${weekday}\\b`).test(normalized));
  if (weekdayEntry) {
    const targetWeekday = weekdayEntry[1];
    let dayDifference = (referenceDate.getDay() - targetWeekday + 7) % 7;
    if (dayDifference === 0) dayDifference = 7;
    return addDaysToDateKey(referenceDateKey, -dayDifference);
  }

  const monthMap = {
    januar: 1,
    jaenner: 1,
    februar: 2,
    maerz: 3,
    april: 4,
    mai: 5,
    juni: 6,
    juli: 7,
    august: 8,
    september: 9,
    oktober: 10,
    november: 11,
    dezember: 12,
  };
  const tokens = normalized.split(" ");
  let day = null;
  let month = null;
  let year = referenceDate.getFullYear();
  const monthIndex = tokens.findIndex((token) => Object.prototype.hasOwnProperty.call(monthMap, token));

  if (monthIndex >= 0) {
    month = monthMap[tokens[monthIndex]];
    for (let index = monthIndex - 1; index >= 0; index -= 1) {
      const possibleDay = personnelVoiceSpokenNumber(tokens[index]);
      if (possibleDay >= 1 && possibleDay <= 31) {
        day = possibleDay;
        break;
      }
    }
    const possibleYear = personnelVoiceSpokenNumber(tokens[monthIndex + 1]);
    if (possibleYear !== null) year = possibleYear < 100 ? 2000 + possibleYear : possibleYear;
  } else {
    const spokenNumbers = tokens
      .map((token) => personnelVoiceSpokenNumber(token))
      .filter((number) => number !== null);
    if (spokenNumbers.length >= 2) {
      [day, month] = spokenNumbers;
      if (spokenNumbers[2] !== undefined) year = spokenNumbers[2] < 100 ? 2000 + spokenNumbers[2] : spokenNumbers[2];
    }
  }

  if (!(day >= 1 && day <= 31 && month >= 1 && month <= 12)) return null;
  return personnelVoiceDateKey(year, month, day);
}

function App({ authenticatedPortal = false, permissions = null }) {
  const params = new URLSearchParams(window.location.search);
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
  const personnelDisplayPathMatch = pathname.match(/^\/personaldisplay(?:\/(07-12|12-15|15-schluss))?$/);
  const personnelDisplayPath = Boolean(personnelDisplayPathMatch);
  const externalAccessPortal = authenticatedPortal;
  const initialView = personnelDisplayPath
    ? "personaldisplay"
    : getMonitorStartView(params, externalAccessPortal);
  const personnelDisplayMode = initialView === "personaldisplay" || params.get("display") === "waescherei-gang";
  const requestedDisplayShiftValue = personnelDisplayPathMatch?.[1] || params.get("shift");
  const requestedDisplayShift = PERSONNEL_SHIFTS.some((shift) => shift.key === requestedDisplayShiftValue)
    ? requestedDisplayShiftValue
    : null;
  const initialStationKey = params.get("station");
  const initialStation = STATIONS.find((s) => s.key === initialStationKey) || STATIONS[0];
  const fixedView = params.get("fixed") === "1" || personnelDisplayMode;
  const expeditMode = params.get("view") === "expedit";
  const takeoverMode = fixedView && (initialView === "annahme" || initialView === "uebernahme" || params.get("mode") === "uebernahme");
  const requestedInitialViewRaw = takeoverMode
    ? "annahme"
    : expeditMode
      ? "monitor"
      : initialView === "stats"
        ? "leitung"
        : initialView === "uebernahme"
        ? "annahme"
        : initialView;
  const requestedInitialView = requestedInitialViewRaw === "station"
    ? "annahme"
    : requestedInitialViewRaw === "touren"
      ? "monitor"
      : requestedInitialViewRaw;
  const initialAdminUnlocked = externalAccessPortal || isAdminSessionUnlocked();

  const [view, setView] = useState(() => (isProtectedView(requestedInitialView) && !initialAdminUnlocked ? "annahme" : requestedInitialView));
  const fleetUnsavedRef = useRef(false);
  const [adminUnlocked, setAdminUnlocked] = useState(initialAdminUnlocked);
  const [pinModal, setPinModal] = useState(() =>
    isProtectedView(requestedInitialView) && !initialAdminUnlocked ? { nextView: requestedInitialView } : null
  );
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [activeStation, setActiveStation] = useState(initialStation);
  const [customers, setCustomers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [items, setItems] = useState([]);
  const [containers, setContainers] = useState([]);
  const [history, setHistory] = useState([]);
  const [articleSettings, setArticleSettings] = useState([]);

  const [customerSearch, setCustomerSearch] = useState("");
  const [customerNumber, setCustomerNumber] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [info, setInfo] = useState("");
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [excludedOrderArticles, setExcludedOrderArticles] = useState({});
  const [takeoverBusy, setTakeoverBusy] = useState(false);
  const [takeoverMessage, setTakeoverMessage] = useState("");

  const [stationSearch, setStationSearch] = useState("");
  const [masterSearch, setMasterSearch] = useState("");
  const [statsDate, setStatsDate] = useState(fmtDateInput());
  const [statsFrom, setStatsFrom] = useState("00:00");
  const [statsTo, setStatsTo] = useState("23:59");
  const [leitungStatusFilter, setLeitungStatusFilter] = useState("alle");
  const [leitungDateFrom, setLeitungDateFrom] = useState(fmtDateInput());
  const [leitungDateTo, setLeitungDateTo] = useState(fmtDateInput());
  const [leitungSort, setLeitungSort] = useState("customer_asc");
  const [leitungDeleteModal, setLeitungDeleteModal] = useState(false);
  const [leitungDeleteFrom, setLeitungDeleteFrom] = useState(() => `${fmtDateInput()}T00:00`);
  const [leitungDeleteTo, setLeitungDeleteTo] = useState(() => `${fmtDateInput()}T23:59`);
  const [leitungDeleteBusy, setLeitungDeleteBusy] = useState(false);
  const [tick, setTick] = useState(Date.now());
  const [hiddenStationOrders, setHiddenStationOrders] = useState({});

  const [personalDate, setPersonalDate] = useState(() => {
    if (!personnelDisplayMode) return localDateKey();
    return requestedDisplayShift ? dateKeyInTimeZone() : getPersonnelDisplaySchedule().date;
  });
  const [personalDepartment, setPersonalDepartment] = useState("waescherei");
  const [copyPersonalDate, setCopyPersonalDate] = useState(() => new Date(Date.now() - 86400000).toISOString().slice(0, 10));
  const [personalStatsFrom, setPersonalStatsFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [personalStatsTo, setPersonalStatsTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [personalShift, setPersonalShift] = useState(() => {
    if (!personnelDisplayMode) return "07-12";
    if (requestedDisplayShift) return requestedDisplayShift;
    return getPersonnelDisplaySchedule().shift;
  });
  const [personnelShiftLabels, setPersonnelShiftLabels] = useState(() => {
    try {
      return { ...DEFAULT_PERSONNEL_SHIFT_LABELS, ...JSON.parse(localStorage.getItem("dietexPersonnelShiftLabels") || "{}") };
    } catch {
      return DEFAULT_PERSONNEL_SHIFT_LABELS;
    }
  });
  const [personnelShiftModal, setPersonnelShiftModal] = useState(false);
  const [personnelShiftDraft, setPersonnelShiftDraft] = useState(DEFAULT_PERSONNEL_SHIFT_LABELS);
  const [personnelStartTimesByDate, setPersonnelStartTimesByDate] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("dietexPersonnelStartTimesByDate") || "{}");
    } catch {
      return {};
    }
  });
  const [personnelStartTimeModal, setPersonnelStartTimeModal] = useState(null);
  const [personnelDayStrengthByDate, setPersonnelDayStrengthByDate] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("dietexPersonnelDayStrengthByDate") || "{}");
    } catch {
      return {};
    }
  });
  const [personnelFloorPlanZones, setPersonnelFloorPlanZones] = useState(() => {
    try {
      return normalizePersonnelFloorPlanZones(JSON.parse(localStorage.getItem("dietexPersonnelFloorPlanZones") || "null"));
    } catch {
      return normalizePersonnelFloorPlanZones(null);
    }
  });
  const [personnelFloorPlanNotes, setPersonnelFloorPlanNotes] = useState(() => {
    try {
      return normalizePersonnelFloorPlanNotes(JSON.parse(localStorage.getItem("dietexPersonnelFloorPlanNotes") || "[]"));
    } catch {
      return [];
    }
  });
  const [floorPlanEditMode, setFloorPlanEditMode] = useState(false);
  const [floorPlanDraft, setFloorPlanDraft] = useState(() => normalizePersonnelFloorPlanZones(null));
  const [floorPlanNoteDraft, setFloorPlanNoteDraft] = useState([]);
  const [personnelSectionsByDept, setPersonnelSectionsByDept] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("dietexPersonnelSectionsByDept") || "null");
      if (saved && typeof saved === "object") {
        return {
          waescherei: normalizePersonnelSections(saved.waescherei, PERSONNEL_SECTIONS),
          putzerei: normalizePersonnelSections(saved.putzerei, PUTZEREI_SECTIONS),
        };
      }
    } catch {}
    return {
      waescherei: normalizePersonnelSections(PERSONNEL_SECTIONS, PERSONNEL_SECTIONS),
      putzerei: normalizePersonnelSections(PUTZEREI_SECTIONS, PUTZEREI_SECTIONS),
    };
  });
  const [personalPlan, setPersonalPlan] = useState(() => {
    try {
      return normalizePersonnelPlan(JSON.parse(localStorage.getItem("dietexPersonalPlan") || "{}"));
    } catch {
      return {};
    }
  });
  const [employeeStatus, setEmployeeStatus] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("dietexEmployeeStatus") || "{}");
    } catch {
      return {};
    }
  });
  const [dragEmployee, setDragEmployee] = useState(null);
  const [overviewDragEmployee, setOverviewDragEmployee] = useState(null);
  const [selectedPersonnelEmployee, setSelectedPersonnelEmployee] = useState(null);
  const [personnelEmployeesByDept, setPersonnelEmployeesByDept] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("dietexPersonnelEmployeesByDept") || "null");
      if (saved && typeof saved === "object") {
        return {
          waescherei: normalizePersonnelEmployees(saved.waescherei, PERSONNEL_EMPLOYEES),
          putzerei: normalizePersonnelEmployees(saved.putzerei, PUTZEREI_EMPLOYEES),
        };
      }
    } catch {}
    return {
      waescherei: normalizePersonnelEmployees(PERSONNEL_EMPLOYEES, PERSONNEL_EMPLOYEES),
      putzerei: normalizePersonnelEmployees(PUTZEREI_EMPLOYEES, PUTZEREI_EMPLOYEES),
    };
  });
  const [newEmployeeName, setNewEmployeeName] = useState("");
  const [newEmployeeHours, setNewEmployeeHours] = useState("");
  const [exchangeEmployeeName, setExchangeEmployeeName] = useState("");
  const [exchangeTargetDept, setExchangeTargetDept] = useState("putzerei");
  const [personnelEmployeeModal, setPersonnelEmployeeModal] = useState(false);
  const [editingEmployeeName, setEditingEmployeeName] = useState(null);
  const [employeeForm, setEmployeeForm] = useState(EMPTY_EMPLOYEE_FORM);
  const [personnelDepartmentModal, setPersonnelDepartmentModal] = useState(false);
  const [departmentDraft, setDepartmentDraft] = useState([]);
  const [personnelNoteDraft, setPersonnelNoteDraft] = useState([]);
  const [personnelSyncStatus, setPersonnelSyncStatus] = useState("loading");
  const [removedLeaveEmployees, setRemovedLeaveEmployees] = useState(() => {
    try {
      return normalizeRemovedLeaveEmployees(JSON.parse(localStorage.getItem("dietexRemovedLeaveEmployees") || "[]"));
    } catch {
      return [];
    }
  });
  const [leaveRevision, setLeaveRevision] = useState(0);
  const leaveAccess = useLeaveAccess(supabase, !fixedView);
  const useLeaveInPlanning = leaveAccess.state === "allowed" && (view === "personalplanung" || view === "personalmonitor");
  const selectedLeave = useLeaveRows(supabase, useLeaveInPlanning ? leaveAccess.userId : null, personalDate, personalDate, leaveRevision);
  const leaveByDepartment = useMemo(() => {
    const byDepartment = { waescherei: [], putzerei: [] };
    const knownEmployees = new Set(Object.entries(personnelEmployeesByDept).flatMap(([department, employees]) =>
      (employees || []).map(({ name }) => leaveIdentity(department, name))
    ));
    for (const entry of selectedLeave.rows) {
      if (knownEmployees.has(leaveIdentity(entry.department, entry.employee_name))) byDepartment[entry.department].push(entry);
    }
    return byDepartment;
  }, [selectedLeave.rows, personnelEmployeesByDept]);
  const leaveStatusByEmployee = useMemo(() => new Map(Object.values(leaveByDepartment).flatMap((entries) => entries
    .filter((entry) => entry.status !== "angefragt")
    .map((entry) => [leaveIdentity(entry.department, entry.employee_name), entry.status]))), [leaveByDepartment]);
  const [personnelVoiceListening, setPersonnelVoiceListening] = useState(false);
  const [personnelVoiceStatus, setPersonnelVoiceStatus] = useState("");

  const [tourModal, setTourModal] = useState(null);
  const [tourContainerCount, setTourContainerCount] = useState("");
  const [tourNumberInput, setTourNumberInput] = useState("");
  const [pendingWash, setPendingWash] = useState({});
  const [pendingFinishedOrders, setPendingFinishedOrders] = useState({});
  const [monitorDetailOrder, setMonitorDetailOrder] = useState(null);
  const washTimers = useRef({});
  const finishedTimers = useRef({});
  const reloadTimer = useRef(null);
  const reloadDueAt = useRef(0);
  const loadAllRunning = useRef(false);
  const loadAllQueued = useRef(false);
  const personnelSyncReady = useRef(false);
  const personnelSyncAvailable = useRef(false);
  const personnelSaveTimer = useRef(null);
  const lastPersonnelStateJson = useRef("");
  const personnelDisplayClockOffset = useRef(0);
  const [tvFloorPlanRetry, setTvFloorPlanRetry] = useState("");
  const floorPlanRef = useRef(null);
  const floorPlanDrag = useRef(null);
  const personnelVoiceRecognition = useRef(null);
  const manualLeaveWrites = useRef(new Set());

  useEffect(() => () => {
    if (personnelVoiceRecognition.current) {
      personnelVoiceRecognition.current.abort();
      personnelVoiceRecognition.current = null;
    }
  }, []);

  const createPersonnelStatePayload = () => ({
    plan: personalPlan,
    employeeStatus,
    employeesByDept: personnelEmployeesByDept,
    removedLeaveEmployees,
    sectionsByDept: personnelSectionsByDept,
    dayStrengthByDate: personnelDayStrengthByDate,
    floorPlanZones: personnelFloorPlanZones,
    floorPlanNotes: personnelFloorPlanNotes,
    shiftLabels: personnelShiftLabels,
    startTimesByDate: personnelStartTimesByDate,
  });
  const latestPersonnelState = useRef(null);
  latestPersonnelState.current = createPersonnelStatePayload();
  const hasUnsavedPersonnelChanges = () => personnelSyncReady.current && !personnelDisplayMode
    && JSON.stringify(latestPersonnelState.current) !== lastPersonnelStateJson.current;

  const applyRemotePersonnelState = (remoteState) => {
    if (!remoteState || typeof remoteState !== "object") return;

    const nextState = {
      plan: normalizePersonnelPlan(remoteState.plan || {}),
      employeeStatus: remoteState.employeeStatus && typeof remoteState.employeeStatus === "object" ? remoteState.employeeStatus : {},
      employeesByDept: {
        waescherei: normalizePersonnelEmployees(remoteState.employeesByDept?.waescherei, PERSONNEL_EMPLOYEES),
        putzerei: normalizePersonnelEmployees(remoteState.employeesByDept?.putzerei, PUTZEREI_EMPLOYEES),
      },
      removedLeaveEmployees: normalizeRemovedLeaveEmployees(remoteState.removedLeaveEmployees),
      sectionsByDept: {
        waescherei: normalizePersonnelSections(remoteState.sectionsByDept?.waescherei, PERSONNEL_SECTIONS),
        putzerei: normalizePersonnelSections(remoteState.sectionsByDept?.putzerei, PUTZEREI_SECTIONS),
      },
      dayStrengthByDate: remoteState.dayStrengthByDate && typeof remoteState.dayStrengthByDate === "object" ? remoteState.dayStrengthByDate : {},
      floorPlanZones: normalizePersonnelFloorPlanZones(remoteState.floorPlanZones),
      floorPlanNotes: normalizePersonnelFloorPlanNotes(remoteState.floorPlanNotes),
      shiftLabels: { ...DEFAULT_PERSONNEL_SHIFT_LABELS, ...(remoteState.shiftLabels || {}) },
      startTimesByDate: remoteState.startTimesByDate && typeof remoteState.startTimesByDate === "object"
        ? remoteState.startTimesByDate
        : {},
    };

    lastPersonnelStateJson.current = JSON.stringify(nextState);
    setPersonalPlan(nextState.plan);
    setEmployeeStatus(nextState.employeeStatus);
    setPersonnelEmployeesByDept(nextState.employeesByDept);
    setRemovedLeaveEmployees(nextState.removedLeaveEmployees);
    setPersonnelSectionsByDept(nextState.sectionsByDept);
    setPersonnelDayStrengthByDate(nextState.dayStrengthByDate);
    setPersonnelFloorPlanZones(nextState.floorPlanZones);
    setPersonnelFloorPlanNotes(nextState.floorPlanNotes);
    setPersonnelShiftLabels(nextState.shiftLabels);
    setPersonnelStartTimesByDate(nextState.startTimesByDate);
    setPersonnelSyncStatus("connected");
  };

  useEffect(() => {
    let active = true;

    const loadRemotePersonnelState = async () => {
      const { data, error } = await supabase
        .from("personnel_planning_state")
        .select("state, updated_at")
        .eq("id", "main")
        .maybeSingle();

      if (!active) return;
      if (error) {
        personnelSyncAvailable.current = false;
        personnelSyncReady.current = false;
        setPersonnelSyncStatus(error.code === "42P01" || error.code === "PGRST205" ? "setup_required" : "error");
        return;
      }

      personnelSyncAvailable.current = true;
      if (data?.state) {
        if (hasUnsavedPersonnelChanges()) return;
        applyRemotePersonnelState(data.state);
        personnelSyncReady.current = true;
        return;
      }

      if (personnelDisplayMode) {
        setPersonnelSyncStatus("waiting");
        return;
      }

      const localState = latestPersonnelState.current;
      const localJson = JSON.stringify(localState);
      const { error: insertError } = await supabase.from("personnel_planning_state").upsert({
        id: "main",
        state: localState,
        updated_at: new Date().toISOString(),
      }, { onConflict: "id" });

      if (!active) return;
      if (insertError) {
        setPersonnelSyncStatus("error");
        return;
      }
      lastPersonnelStateJson.current = localJson;
      personnelSyncReady.current = true;
      setPersonnelSyncStatus("connected");
    };

    const channel = supabase
      .channel("dietex-personnel-planning-live")
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "personnel_planning_state",
        filter: "id=eq.main",
      }, (payload) => {
        if (payload.new?.state && !hasUnsavedPersonnelChanges()) {
          applyRemotePersonnelState(payload.new.state);
          personnelSyncAvailable.current = true;
          personnelSyncReady.current = true;
        }
      })
      .subscribe();

    const refreshPersonnelDisplay = () => {
      if (personnelDisplayMode || document.visibilityState === "visible") {
        loadRemotePersonnelState();
      }
    };

    loadRemotePersonnelState();
    const pollInterval = window.setInterval(refreshPersonnelDisplay, 15000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") loadRemotePersonnelState();
    };
    window.addEventListener("focus", refreshPersonnelDisplay);
    window.addEventListener("pageshow", refreshPersonnelDisplay);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      active = false;
      window.clearInterval(pollInterval);
      window.removeEventListener("focus", refreshPersonnelDisplay);
      window.removeEventListener("pageshow", refreshPersonnelDisplay);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (personnelSaveTimer.current) window.clearTimeout(personnelSaveTimer.current);
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    if (personnelDisplayMode || !personnelSyncReady.current || !personnelSyncAvailable.current) return undefined;

    const nextState = createPersonnelStatePayload();
    const nextJson = JSON.stringify(nextState);
    if (nextJson === lastPersonnelStateJson.current) return undefined;

    if (personnelSaveTimer.current) window.clearTimeout(personnelSaveTimer.current);
    personnelSaveTimer.current = window.setTimeout(async () => {
      const { error } = await supabase.from("personnel_planning_state").upsert({
        id: "main",
        state: nextState,
        updated_at: new Date().toISOString(),
      }, { onConflict: "id" });

      if (error) {
        setPersonnelSyncStatus("error");
        personnelSaveTimer.current = null;
        return;
      }
      lastPersonnelStateJson.current = nextJson;
      setPersonnelSyncStatus("connected");
      personnelSaveTimer.current = null;
    }, 500);

    return () => {
      if (personnelSaveTimer.current) window.clearTimeout(personnelSaveTimer.current);
    };
  }, [personalPlan, employeeStatus, personnelEmployeesByDept, removedLeaveEmployees, personnelSectionsByDept, personnelDayStrengthByDate, personnelFloorPlanZones, personnelFloorPlanNotes, personnelShiftLabels, personnelStartTimesByDate]);

  useEffect(() => {
    if (personnelDisplayMode) return undefined;
    scheduleLoadAll(0);
    const channel = supabase
      .channel("dietex-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => scheduleLoadAll(2000))
      .on("postgres_changes", { event: "*", schema: "public", table: "order_categories" }, () => scheduleLoadAll(2000))
      .on("postgres_changes", { event: "*", schema: "public", table: "containers" }, () => scheduleLoadAll(2000))
      .on("postgres_changes", { event: "*", schema: "public", table: "customer_article_settings" }, () => scheduleLoadAll(2000))
      .subscribe();

    return () => {
      if (reloadTimer.current) window.clearTimeout(reloadTimer.current);
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const currentScript = document.querySelector('script[type="module"][src*="/assets/index-"]');
    const currentSignature = currentScript ? new URL(currentScript.src).pathname : "";
    let reloadStarted = false;

    async function checkForAppUpdate() {
      if (!currentSignature || reloadStarted) return;
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("dietex_update_check", Date.now().toString());
        const response = await fetch(url.toString(), {
          cache: "reload",
          headers: {
            "Cache-Control": "no-cache",
            Pragma: "no-cache",
          },
        });
        if (!response.ok) return;
        if (personnelDisplayMode) {
          const serverTime = Date.parse(response.headers.get("date") || "");
          if (Number.isFinite(serverTime)) {
            personnelDisplayClockOffset.current = serverTime - Date.now();
            const serverNow = new Date(serverTime);
            const schedule = getPersonnelDisplaySchedule(serverNow);
            setPersonalDate(requestedDisplayShift ? dateKeyInTimeZone(serverNow) : schedule.date);
            setPersonalShift(requestedDisplayShift || schedule.shift);
          }
        }
        const nextSignature = getHtmlBuildSignature(await response.text());
        if (nextSignature && nextSignature !== currentSignature) {
          const lastReloadAt = Number(sessionStorage.getItem("dietexLastAutoReloadAt") || "0");
          if (Date.now() - lastReloadAt < 10 * 60 * 1000) return;
          sessionStorage.setItem("dietexLastAutoReloadAt", Date.now().toString());
          reloadStarted = true;
          reloadWithCacheBuster();
        }
      } catch {
        // Offline or temporary network issue: keep the current screen running.
      }
    }

    checkForAppUpdate();
    const interval = window.setInterval(checkForAppUpdate, 60000);
    const onVisibilityChange = () => {
      if (!document.hidden) checkForAppUpdate();
    };
    const onUserReturns = () => checkForAppUpdate();
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", onUserReturns);
    window.addEventListener("online", onUserReturns);
    window.addEventListener("pointerdown", onUserReturns);
    window.addEventListener("touchstart", onUserReturns);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", onUserReturns);
      window.removeEventListener("online", onUserReturns);
      window.removeEventListener("pointerdown", onUserReturns);
      window.removeEventListener("touchstart", onUserReturns);
    };
  }, []);


  useEffect(() => {
    localStorage.setItem("dietexPersonalPlan", JSON.stringify(personalPlan));
  }, [personalPlan]);

  useEffect(() => {
    localStorage.setItem("dietexEmployeeStatus", JSON.stringify(employeeStatus));
  }, [employeeStatus]);

  useEffect(() => {
    localStorage.setItem("dietexPersonnelEmployeesByDept", JSON.stringify(personnelEmployeesByDept));
  }, [personnelEmployeesByDept]);

  useEffect(() => {
    localStorage.setItem("dietexRemovedLeaveEmployees", JSON.stringify(removedLeaveEmployees));
  }, [removedLeaveEmployees]);

  useEffect(() => {
    localStorage.setItem("dietexPersonnelSectionsByDept", JSON.stringify(personnelSectionsByDept));
  }, [personnelSectionsByDept]);

  useEffect(() => {
    localStorage.setItem("dietexPersonnelDayStrengthByDate", JSON.stringify(personnelDayStrengthByDate));
  }, [personnelDayStrengthByDate]);

  useEffect(() => {
    localStorage.setItem("dietexPersonnelFloorPlanZones", JSON.stringify(personnelFloorPlanZones));
  }, [personnelFloorPlanZones]);

  useEffect(() => {
    localStorage.setItem("dietexPersonnelFloorPlanNotes", JSON.stringify(personnelFloorPlanNotes));
  }, [personnelFloorPlanNotes]);

  useEffect(() => {
    localStorage.setItem("dietexPersonnelShiftLabels", JSON.stringify(personnelShiftLabels));
  }, [personnelShiftLabels]);

  useEffect(() => {
    localStorage.setItem("dietexPersonnelStartTimesByDate", JSON.stringify(personnelStartTimesByDate));
  }, [personnelStartTimesByDate]);

  useEffect(() => {
    setSelectedPersonnelEmployee(null);
    setDragEmployee(null);
  }, [personalDate, personalShift]);

  useEffect(() => {
    if (!personnelDisplayMode) return;
    const now = new Date(tick + personnelDisplayClockOffset.current);
    const schedule = getPersonnelDisplaySchedule(now);
    setPersonalDepartment("waescherei");
    setPersonalDate(requestedDisplayShift ? dateKeyInTimeZone(now) : schedule.date);
    setPersonalShift(requestedDisplayShift || schedule.shift);
  }, [personnelDisplayMode, requestedDisplayShift, tick]);

  useEffect(() => {
    return () => {
      Object.values(washTimers.current).forEach((timer) => clearTimeout(timer));
    };
  }, []);


  useEffect(() => {
    const interval = setInterval(() => {
      setTick(Date.now());
      if (!personnelDisplayMode) autoMoveFinishedToTourAtMidnight();
    }, 1000);
    return () => clearInterval(interval);
  }, [orders, items]);

  useEffect(() => {
    setHiddenStationOrders((prev) => {
      const next = { ...prev };
      orders.forEach((order) => {
        STATIONS.forEach((station) => {
          const relevant = enabledItemsForOrder(order).filter((i) => station.items.includes(i.subcategory) && i.washed_at);
          const key = `${order.id}-${station.key}`;
          if (relevant.length > 0 && relevant.every((i) => i.is_done) && !next[key]) {
            next[key] = Date.now() + 10000;
          }
        });
      });
      return next;
    });
  }, [orders, items, articleSettings]);

  async function safeSupabaseQuery(label, queryFactory, retries = 2) {
    let lastResult = { data: null, error: null };

    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        const result = await queryFactory();
        lastResult = result || lastResult;
        if (!result?.error) return result;
      } catch (error) {
        lastResult = { data: null, error };
      }

      if (attempt < retries) {
        await new Promise((resolve) => window.setTimeout(resolve, 700 * (attempt + 1)));
      }
    }

    console.warn(`Supabase load failed: ${label}`, lastResult.error);
    return lastResult;
  }

  function scheduleLoadAll(delay = 15000) {
    const dueAt = Date.now() + delay;
    if (reloadTimer.current && reloadDueAt.current <= dueAt) return;

    if (reloadTimer.current) window.clearTimeout(reloadTimer.current);
    reloadDueAt.current = dueAt;
    reloadTimer.current = window.setTimeout(() => {
      reloadTimer.current = null;
      reloadDueAt.current = 0;
      loadAll();
    }, delay);
  }

  async function loadAll() {
    if (loadAllRunning.current) {
      loadAllQueued.current = true;
      return;
    }

    loadAllRunning.current = true;
    try {
      const [c, o, co, h, s] = await Promise.all([
        safeSupabaseQuery("customers", () => supabase.from("customers").select("*").order("customer_number")),
        safeSupabaseQuery("orders", () =>
          supabase
            .from("orders")
            .select("*")
            .neq("status", "archiviert")
            .order("sort_order", { ascending: true })
            .order("created_at", { ascending: true })
        ),
        safeSupabaseQuery("containers", () => supabase.from("containers").select("*").is("removed_at", null).order("row_number").order("place_number")),
        safeSupabaseQuery("order_history", () => supabase.from("order_history").select("*").order("completed_at", { ascending: false })),
        safeSupabaseQuery("customer_article_settings", () => supabase.from("customer_article_settings").select("*")),
      ]);

      const activeOrders = o.data || [];

      if (!c.error) setCustomers(c.data || []);
      if (!o.error) setOrders(activeOrders);
      if (!co.error) setContainers(co.data || []);
      if (!h.error) setHistory(h.data || []);
      if (!s.error) setArticleSettings(s.data || []);

      if (o.error) return;

      const result = await loadOrderCategoriesForOrders(activeOrders.map((order) => order.id));
      setItems(result.data || []);
    } finally {
      loadAllRunning.current = false;
      if (loadAllQueued.current) {
        loadAllQueued.current = false;
        scheduleLoadAll(1000);
      }
    }
  }

  function isArticleEnabled(customerNumber, subcategory) {
    const setting = articleSettings.find((s) => String(s.customer_number) === String(customerNumber) && s.subcategory === subcategory);
    return setting ? setting.is_enabled : true;
  }

  async function loadAllOrderCategories() {
    const pageSize = 1000;
    const allRows = [];

    for (let from = 0; ; from += pageSize) {
      const { data, error } = await supabase
        .from("order_categories")
        .select("*")
        .order("subcategory")
        .range(from, from + pageSize - 1);

      if (error) return { data: allRows, error };
      allRows.push(...(data || []));
      if (!data || data.length < pageSize) break;
    }

    return { data: allRows, error: null };
  }

  async function loadOrderCategoriesForOrders(orderIds, onChunk) {
    const uniqueIds = [...new Set(orderIds.filter(Boolean))];
    const allRows = [];
    const chunkSize = 10;

    for (let index = 0; index < uniqueIds.length; index += chunkSize) {
      const chunk = uniqueIds.slice(index, index + chunkSize);
      const { data, error } = await safeSupabaseQuery("order_categories chunk", () =>
        supabase.from("order_categories").select("*").in("order_id", chunk).order("subcategory")
      );

      if (error) {
        if (allRows.length && onChunk) onChunk([...allRows]);
        continue;
      }
      allRows.push(...(data || []));
      if (onChunk) onChunk([...allRows]);
    }

    return { data: allRows, error: null };
  }

  function orderArticleKey(category, subcategory) {
    return `${category}__${subcategory}`;
  }

  function isOrderArticleIncluded(category, subcategory) {
    return !excludedOrderArticles[orderArticleKey(category, subcategory)];
  }

  function selectedOrderRows() {
    return selectedCategories.flatMap((cat) =>
      (CATEGORIES[cat] || [])
        .filter((sub) => isOrderArticleIncluded(cat, sub))
        .map((sub) => ({ category: cat, subcategory: sub }))
    );
  }

  function toggleOrderCategory(category) {
    setSelectedCategories((prev) => {
      if (prev.includes(category)) {
        setExcludedOrderArticles((old) => {
          const next = { ...old };
          (CATEGORIES[category] || []).forEach((sub) => delete next[orderArticleKey(category, sub)]);
          return next;
        });
        return prev.filter((cat) => cat !== category);
      }

      return [...prev, category];
    });
  }

  function toggleOrderArticle(category, subcategory) {
    setExcludedOrderArticles((prev) => {
      const key = orderArticleKey(category, subcategory);
      const next = { ...prev };
      if (next[key]) delete next[key];
      else next[key] = true;
      return next;
    });
  }

  function enabledItemsForOrder(order) {
    return items.filter((i) => i.order_id === order.id && isArticleEnabled(order.customer_number, i.subcategory));
  }

  async function toggleCustomerArticle(customerNumber, subcategory) {
    const current = isArticleEnabled(customerNumber, subcategory);
    const next = !current;

    const existing = articleSettings.find(
      (s) =>
        String(s.customer_number) === String(customerNumber) &&
        s.subcategory === subcategory
    );

    if (existing) {
      await supabase
        .from("customer_article_settings")
        .update({ is_enabled: next })
        .eq("id", existing.id);
    } else {
      await supabase.from("customer_article_settings").insert({
        customer_number: String(customerNumber),
        subcategory,
        is_enabled: next,
      });
    }

    setArticleSettings((prev) => {
      if (existing) {
        return prev.map((s) =>
          s.id === existing.id ? { ...s, is_enabled: next } : s
        );
      }

      return [
        ...prev,
        {
          id: `${customerNumber}-${subcategory}`,
          customer_number: String(customerNumber),
          subcategory,
          is_enabled: next,
        },
      ];
    });
  }

  async function autoMoveFinishedToTourAtMidnight() {
    const todayKey = localDateKey();
    const lastRunKey = localStorage.getItem("dietexAutoTourMidnightDate");

    if (!lastRunKey) {
      localStorage.setItem("dietexAutoTourMidnightDate", todayKey);
      return;
    }

    if (lastRunKey !== todayKey) {
      localStorage.setItem("dietexAutoTourMidnightDate", todayKey);
      await archiveFinishedOrders();
    }
  }

  async function archiveFinishedOrders(orderIds = null) {
    const finished = orders.filter((o) => {
      if (o.status !== "fertig") return false;
      const related = enabledItemsForOrder(o).filter((i) => i.category !== "Putzerei");
      return related.length > 0 && related.every((i) => i.is_done);
    });
    const ids = orderIds || finished.map((o) => o.id);
    if (!ids.length) return;

    const now = new Date().toISOString();
    const { error } = await supabase
      .from("orders")
      .update({
        status: "auf_tour",
        container_count: null,
        tour_number: null,
      })
      .in("id", ids);

    if (error) {
      alert("Kunde konnte nicht auf Tour gesetzt werden: " + error.message);
      return;
    }

    await supabase
      .from("containers")
      .update({ removed_at: now })
      .in("order_id", ids);

    setOrders((prev) =>
      prev.map((o) =>
        ids.includes(o.id)
          ? {
              ...o,
              status: "auf_tour",
              container_count: null,
              tour_number: null,
            }
          : o
      )
    );
    setContainers((prev) => prev.filter((c) => !ids.includes(c.order_id)));
    setPendingFinishedOrders((prev) => {
      const next = { ...prev };
      ids.forEach((id) => delete next[id]);
      return next;
    });
    scheduleLoadAll(1000);
  }

  async function confirmTourModal() {
    if (!tourContainerCount.trim()) {
      alert("Bitte Container- oder Packerlanzahl eingeben.");
      return;
    }

    if (!tourNumberInput.trim()) {
      alert("Bitte Tourennummer eingeben.");
      return;
    }

    const ids = tourModal?.ids || [];
    if (!ids.length) return;

    await supabase
      .from("orders")
      .update({
        status: "auf_tour",
        container_count: tourContainerCount.trim(),
        tour_number: tourNumberInput.trim(),
      })
      .in("id", ids);

    await supabase
      .from("containers")
      .update({ removed_at: new Date().toISOString() })
      .in("order_id", ids);

    setOrders((prev) =>
      prev.map((o) =>
        ids.includes(o.id)
          ? {
              ...o,
              status: "auf_tour",
              container_count: tourContainerCount.trim(),
              tour_number: tourNumberInput.trim(),
            }
          : o
      )
    );
    setContainers((prev) => prev.filter((c) => !ids.includes(c.order_id)));

    setTourModal(null);
    setTourContainerCount("");
    setTourNumberInput("");
    loadAll();
  }

  async function importCustomersExcel(event) {
    if (!adminUnlocked) {
      event.target.value = "";
      openPinModal(null);
      return;
    }

    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });

      const imported = rows
        .slice(1)
        .map((row) => ({
          customer_number: String(row[0] || "").trim(),
          customer_name: String(row[1] || "").trim(),
        }))
        .filter((row) => row.customer_number && row.customer_name);

      if (!imported.length) {
        alert("Keine Kunden gefunden. Erwartet: Spalte A Kundennummer, Spalte B Kundenname.");
        return;
      }

      const { error } = await supabase.from("customers").upsert(imported, { onConflict: "customer_number" });
      if (error) {
        alert("Import fehlgeschlagen: " + error.message);
        return;
      }

      alert(`${imported.length} Kunden wurden importiert.`);
      loadAll();
    } catch (err) {
      alert("Excel-Import fehlgeschlagen. Bitte Datei prüfen.");
    }

    event.target.value = "";
  }

  function findFreeSlots(count) {
    if (count <= 0) return [];
    const occupied = new Set(
      containers
        .filter((container) => !container.removed_at)
        .map((container) => `${Number(container.row_number)}-${Number(container.place_number)}`)
    );
    const freeSlots = [];

    for (const row of ROWS) {
      for (let place = 1; place <= PLACES; place += 1) {
        if (!occupied.has(`${row}-${place}`)) freeSlots.push({ row, place });
        if (freeSlots.length === count) return freeSlots;
      }
    }
    return null;
  }

  async function addOrder() {
    if (takeoverBusy) return;
    setTakeoverBusy(true);
    setTakeoverMessage("Uebernahme laeuft...");
    try {
    const number = customerNumber.trim();
    const name = customerName.trim();
    const orderRows = selectedOrderRows();
    let containerCapacityWarning = false;

    if (!number || !name) return alert("Kundennummer und Kundenname eingeben.");
    if (!selectedCategories.length) return alert("Mindestens eine Kategorie auswählen.");

    if (!orderRows.length) return alert("Mindestens einen Artikel fuer diesen Auftrag auswaehlen.");

    let customer = customers.find((c) => String(c.customer_number) === String(number));
    if (!customer) {
      const { data, error } = await supabase
        .from("customers")
        .insert({ customer_number: number, customer_name: name })
        .select()
        .single();
      if (error) return alert("Kunde konnte nicht gespeichert werden: " + error.message);
      customer = data;
    }

    const today = new Date().toISOString().slice(0, 10);

    const existingOrder = orders.find(
      (o) =>
        String(o.customer_number) === String(number) &&
        String(o.created_at || "").slice(0, 10) === today &&
        o.status !== "archiviert" &&
        o.status !== "auf_tour"
    );

    if (existingOrder) {
      const { data: existingItemsData, error: existingItemsError } = await supabase
        .from("order_categories")
        .select("subcategory")
        .eq("order_id", existingOrder.id);

      if (existingItemsError) {
        return alert("Bestehende Artikel konnten nicht geprueft werden: " + existingItemsError.message);
      }

      const existingItems = existingItemsData || [];
      const existingSubcategories = new Set(existingItems.map((i) => i.subcategory));

      const rowsToAdd = orderRows
        .filter((row) => !existingSubcategories.has(row.subcategory))
        .map((row) => ({ order_id: existingOrder.id, category: row.category, subcategory: row.subcategory }));

      if (rowsToAdd.length) {
        const { error: itemsError } = await supabase.from("order_categories").insert(rowsToAdd);
        if (itemsError) return alert("Artikel konnten nicht hinzugefuegt werden: " + itemsError.message);
      }

      const existingContainerTypes = new Set(
        containers
          .filter((c) => c.order_id === existingOrder.id && !c.removed_at)
          .map((c) => c.container_type)
      );

      const newContainerPlan = getContainerPlan(selectedCategories).filter((p) => !existingContainerTypes.has(p.type));

      if (newContainerPlan.length) {
        const slots = findFreeSlots(newContainerPlan.length);
        if (!slots) {
          containerCapacityWarning = true;
        } else {
          const { error: containerError } = await supabase.from("containers").insert(
            newContainerPlan.map((p, idx) => ({
              order_id: existingOrder.id,
              container_type: p.type,
              row_number: slots[idx].row,
              place_number: slots[idx].place,
              status: "bearbeitung",
            }))
          );
          if (containerError) return alert("Container konnten nicht angelegt werden: " + containerError.message);
        }
      }

      if (info.trim()) {
        const mergedInfo = existingOrder.info
          ? `${existingOrder.info} | ${info.trim()}`
          : info.trim();

        const { error: infoError } = await supabase.from("orders").update({ info: mergedInfo }).eq("id", existingOrder.id);
        if (infoError) return alert("Info konnte nicht gespeichert werden: " + infoError.message);
      }

      if (!rowsToAdd.length && !newContainerPlan.length && !info.trim()) {
        alert("Dieser Kunde ist heute mit diesen Artikelgruppen bereits uebernommen.");
      }

      setCustomerSearch("");
      setCustomerNumber("");
      setCustomerName("");
      setInfo("");
      setSelectedCategories([]);
      setExcludedOrderArticles({});
      setTakeoverMessage(containerCapacityWarning
        ? "Kunde wurde übernommen. Aktuell konnte kein Containerplatz zugeordnet werden."
        : "Kunde wurde übernommen.");
      loadAll();
      return;
    }

    const plan = getContainerPlan(selectedCategories);
    const slots = findFreeSlots(plan.length);
    if (!slots) containerCapacityWarning = true;

    const maxSort = Math.max(0, ...orders.map((o) => Number(o.sort_order || 0)));

    const { data: order, error } = await supabase
      .from("orders")
      .insert({
        customer_id: customer.id,
        customer_number: number,
        customer_name: name,
        info: info.trim() || null,
        sequence_number: 1,
        status: "uebernommen",
        sort_order: maxSort + 10,
      })
      .select()
      .single();

    if (error) return alert("Auftrag konnte nicht erstellt werden: " + error.message);

    const rows = orderRows.map((row) => ({ order_id: order.id, category: row.category, subcategory: row.subcategory }));
    if (rows.length) {
      const { error: itemError } = await supabase.from("order_categories").insert(rows);
      if (itemError) return alert("Artikel konnten nicht erstellt werden: " + itemError.message);
    }

    if (plan.length && slots) {
      const { error: containerError } = await supabase.from("containers").insert(
        plan.map((p, idx) => ({
          order_id: order.id,
          container_type: p.type,
          row_number: slots[idx].row,
          place_number: slots[idx].place,
          status: "bearbeitung",
        }))
      );
      if (containerError) return alert("Container konnten nicht erstellt werden: " + containerError.message);
    }

    setCustomerSearch("");
    setCustomerNumber("");
    setCustomerName("");
    setInfo("");
    setSelectedCategories([]);
    setExcludedOrderArticles({});
    setTakeoverMessage(containerCapacityWarning
      ? "Kunde wurde übernommen. Aktuell konnte kein Containerplatz zugeordnet werden."
      : "Kunde wurde übernommen.");
    loadAll();
    } catch (error) {
      const message = error?.message || String(error);
      setTakeoverMessage("Uebernahme fehlgeschlagen: " + message);
      alert("Uebernahme fehlgeschlagen: " + message);
    } finally {
      setTakeoverBusy(false);
    }
  }

  async function toggleItem(item) {
    const next = !item.is_done;
    await supabase
      .from("order_categories")
      .update({ is_done: next, done_at: next ? new Date().toISOString() : null })
      .eq("id", item.id);

    const order = orders.find((o) => o.id === item.order_id);
    const orderItems = enabledItemsForOrder(order).map((i) => (i.id === item.id ? { ...i, is_done: next } : i));
    const laundryItems = orderItems.filter((i) => i.category !== "Putzerei");
    const allDone = laundryItems.length > 0 && laundryItems.every((i) => i.is_done);

    if (allDone) {
      const completedAt = new Date();
      const acceptedAt = new Date(order.created_at);
      const duration = Math.max(0, Math.round((completedAt - acceptedAt) / 60000));

      await supabase.from("orders").update({ status: "fertig", completed_at: completedAt.toISOString() }).eq("id", item.order_id);
      await supabase.from("containers").update({ status: "fertig" }).eq("order_id", item.order_id);
      await supabase.from("order_history").insert({
        order_id: order.id,
        customer_number: order.customer_number,
        customer_name: order.customer_name,
        accepted_at: order.created_at,
        completed_at: completedAt.toISOString(),
        duration_minutes: duration,
      });

      setHiddenStationOrders((p) => {
        const nextHidden = { ...p };
        STATIONS.forEach((station) => {
          const relevant = orderItems.filter((i) => station.items.includes(i.subcategory) && i.washed_at);
          if (relevant.length > 0 && relevant.every((i) => i.is_done)) {
            nextHidden[`${order.id}-${station.key}`] = Date.now() + 10000;
          }
        });
        return nextHidden;
      });
    }

    loadAll();
  }

  async function toggleStationGroup(groupItems) {
    if (!groupItems.length) return;

    const next = !groupItems.every((item) => item.is_done);

    await supabase
      .from("order_categories")
      .update({ is_done: next, done_at: next ? new Date().toISOString() : null })
      .in("id", groupItems.map((item) => item.id));

    loadAll();
  }

  function getWashKey(orderId, category) {
    return `${orderId}-${category}`;
  }

  function categoryIconsForRow(row) {
    return (row.categories || [])
      .filter((cat) => cat !== "Putzerei")
      .map((cat) => ({ cat, icon: CAT_ICON[cat] || cat.slice(0, 1) }));
  }

  async function washCategory(order, category) {
    const relatedIds=washItemIds(order,category,items,i=>isArticleEnabled(order.customer_number,i.subcategory));
    if(!relatedIds.length)return;
    if((order.orderIds?.length||0)>1&&!window.confirm(order.customer_name+": Alle "+order.orderIds.length+" offenen Aufträge in "+category+" gemeinsam als gewaschen markieren?"))return;
    const washedAt = new Date().toISOString();
    const { error } = await supabase
      .from("order_categories")
      .update({ washed_at: washedAt })
      .in("id", relatedIds)
      .is("washed_at",null);

    if (error) {
      alert("Waschstatus konnte nicht gespeichert werden: " + error.message);
      return;
    }

    setItems((prev) => prev.map((item) => (relatedIds.includes(item.id) ? { ...item, washed_at: washedAt } : item)));
    scheduleLoadAll(5000);
  }

  async function moveOrder(order, direction, category = null) {
    if(category){
      const updates=washGroupMove(washRowsForCategory(category),order.groupKey,direction);
      if(!updates.length)return;
      const results=await Promise.all(updates.map(update=>supabase.from("orders").update({sort_order:update.sort_order}).in("id",update.ids)));
      if(results.some(result=>result.error))alert("Sortierung konnte nicht vollständig gespeichert werden. Bitte erneut prüfen.");
      loadAll();
      return;
    }
    const visibleOrders = category ? washRowsForCategory(category) : sortedOrders;
    const current = visibleOrders.findIndex((entry) => entry.id === order.id);
    const other = visibleOrders[current + direction];
    if (!other) return;

    const aSort = Number(order.sort_order || current * 10);
    const bSort = Number(other.sort_order || (current + direction) * 10);

    await Promise.all([
      supabase.from("orders").update({ sort_order: bSort }).eq("id", order.id),
      supabase.from("orders").update({ sort_order: aSort }).eq("id", other.id),
    ]);
    loadAll();
  }

  async function removeContainer(container) {
    if (container.status !== "fertig") return;
    await supabase.from("containers").update({ removed_at: new Date().toISOString() }).eq("id", container.id);
  }

  async function removeAllFinished() {
    const finishedContainers = containers.filter((c) => c.status === "fertig");
    if (!finishedContainers.length) return alert("Keine fertigen Container vorhanden.");
    await supabase
      .from("containers")
      .update({ removed_at: new Date().toISOString() })
      .in("id", finishedContainers.map((c) => c.id));
  }

  async function deleteMasterCustomer(customer) {
    if (!confirm(`Kunde wirklich löschen?\n${customer.customer_number} ${customer.customer_name}`)) return;
    const { error } = await supabase.from("customers").delete().eq("id", customer.id);
    if (error) {
      alert("Kunde konnte nicht gelöscht werden: " + error.message);
      return;
    }
    loadAll();
  }

  const sortedOrders = useMemo(() => {
    return [...orders].sort((a, b) => {
      const sa = Number(a.sort_order || 0);
      const sb = Number(b.sort_order || 0);
      if (sa !== sb) return sa - sb;
      return new Date(a.created_at) - new Date(b.created_at);
    });
  }, [orders]);

  const customerSuggestions = customers
    .filter((c) => customerSearch && (c.customer_number.includes(customerSearch) || c.customer_name.toLowerCase().includes(customerSearch.toLowerCase())))
    .slice(0, 8);

  function getOrderCategories(orderId) {
    const cats = items.filter((i) => i.order_id === orderId).map((i) => i.category);
    return [...new Set(cats)];
  }

  const takeoverListToday = useMemo(() => {
    const today = localDateKey();
    return sortedOrders
      .filter((order) => localDateKey(order.created_at) === today && order.status !== "archiviert")
      .map((order) => {
        const groups = getOrderCategories(order.id);
        return {
          ...order,
          takeoverGroups: groups.length ? groups.join(", ") : "-",
          takeoverTime: fmtTime(order.created_at),
        };
      })
      .sort((a, b) => String(a.customer_number || "").localeCompare(String(b.customer_number || ""), "de", { numeric: true }));
  }, [sortedOrders, items]);

  function washRowsForCategory(category) {
    return groupWashRows(sortedOrders.map(order=>{
      const relevant=enabledItemsForOrder(order).filter(i=>i.category===category);
      const open=["auf_tour","archiviert"].includes(order.status)?[]:relevant.filter(i=>!i.washed_at);
      return {...order,washTotal:relevant.length,washOpen:open.length,openItemIds:open.map(i=>i.id),categories:getOrderCategories(order.id)};
    }));
  }

  function washRowsForStreet(street) {
    return sortedOrders
      .map((order) => {
        const relevant = enabledItemsForOrder(order).filter((i) => {
          if (street.key === "ws-2") {
            return WASH_CATEGORIES.includes(i.category) && i.category !== "Frottee";
          }

          return street.categories.includes(i.category);
        });
        const open = order.status === "auf_tour" ? [] : relevant.filter((i) => !i.washed_at);
        const labels = [...new Set(open.map((i) => displaySubcategory(i.subcategory)))];
        return {
          ...order,
          washTotal: relevant.length,
          washOpen: open.length,
          openItemIds: open.map((i) => i.id),
          washLabels: labels,
          categories: getOrderCategories(order.id),
        };
      })
      .filter((row) => row.washOpen > 0);
  }

  const monitorRows = useMemo(() => {
    return sortedOrders
      .map((order) => {
        const related = enabledItemsForOrder(order);
        const laundryItems = related.filter((i) => i.category !== "Putzerei");
        const putzereiItems = related.filter((i) => i.category === "Putzerei");
        const done = laundryItems.filter((i) => i.is_done).length;
        const total = laundryItems.length;
        const putzereiOpen = putzereiItems.length > 0 && putzereiItems.some((i) => !i.is_done);

        let monitorState = "uebernommen";
        if (order.status === "auf_tour") {
          monitorState = "auf_tour";
        } else if (total > 0 && done === total) {
          monitorState = "fertig";
        } else if (done > 0) {
          monitorState = "bearbeitung";
        }

        return {
          ...order,
          progressDone: done,
          progressTotal: total,
          putzereiOpen,
          putzereiPresent: putzereiItems.length > 0,
          monitorState,
          categories: getOrderCategories(order.id),
        };
      });
  }, [sortedOrders, items, articleSettings]);

  const workingRows = monitorRows.filter((r) => r.monitorState === "bearbeitung" && r.status !== "auf_tour");
  const finishedRows = monitorRows.filter((r) => r.monitorState === "fertig" && r.status !== "auf_tour");
  const tourRows = monitorRows.filter((r) => r.monitorState === "auf_tour");
  const packagingInfoRows = sortedOrders
    .filter((order) => order.status !== "auf_tour")
    .map((order) => {
      const laundryItems = enabledItemsForOrder(order).filter((item) => item.category !== "Putzerei");
      const washItems = laundryItems.filter((item) => WASH_CATEGORIES.includes(item.category));
      const washedItems = washItems.filter((item) => item.washed_at);
      const latestWashedAt = washedItems.map((item) => item.washed_at).filter(Boolean).sort().at(-1) || null;
      const latestStatusAt = [
        order.updated_at,
        order.completed_at,
        order.created_at,
        ...laundryItems.flatMap((item) => [item.updated_at, item.done_at, item.washed_at]),
      ]
        .filter(Boolean)
        .sort()
        .at(-1) || order.created_at;
      return {
        ...order,
        groups: getOrderCategories(order.id).join(", ") || "-",
        washed: washedItems.length,
        washTotal: washItems.length,
        latestWashedAt,
        latestStatusAt,
      };
    })
    .sort((a, b) => {
      const statusDifference = new Date(b.latestStatusAt).getTime() - new Date(a.latestStatusAt).getTime();
      if (statusDifference !== 0) return statusDifference;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  const todayKey = new Date().toISOString().slice(0, 10);

  function monitorDetailItems(order) {
    if (!order) return [];
    return enabledItemsForOrder(order).filter((item) => item.category !== "Putzerei");
  }

  function monitorDetailGroups(order) {
    return Object.values(
      monitorDetailItems(order).reduce((acc, item) => {
        const key = item.category || "Sonstiges";
        if (!acc[key]) acc[key] = { category: key, items: [] };
        acc[key].items.push(item);
        return acc;
      }, {})
    );
  }

  async function finishMonitorItem(item) {
    if (!item || item.is_done) return;

    const doneAt = new Date().toISOString();
    const order = orders.find((o) => o.id === item.order_id);
    if (!order) return;

    const { error } = await supabase
      .from("order_categories")
      .update({
        is_done: true,
        done_at: doneAt,
        washed_at: item.washed_at || doneAt,
      })
      .eq("id", item.id);

    if (error) {
      alert("Artikel konnte nicht auf fertig gesetzt werden: " + error.message);
      return;
    }

    const orderItems = enabledItemsForOrder(order).map((row) =>
      row.id === item.id ? { ...row, is_done: true, done_at: doneAt, washed_at: row.washed_at || doneAt } : row
    );
    const allDone = orderItems.filter((row) => row.category !== "Putzerei").every((row) => row.is_done);

    setItems((prev) =>
      prev.map((row) =>
        row.id === item.id ? { ...row, is_done: true, done_at: doneAt, washed_at: row.washed_at || doneAt } : row
      )
    );

    if (allDone) {
      const acceptedAt = new Date(order.created_at);
      const completedAt = new Date(doneAt);
      const duration = Math.max(0, Math.round((completedAt - acceptedAt) / 60000));

      await supabase.from("orders").update({ status: "fertig", completed_at: doneAt }).eq("id", item.order_id);
      await supabase.from("containers").update({ status: "fertig" }).eq("order_id", item.order_id);

      if (order.status !== "fertig") {
        await supabase.from("order_history").insert({
          order_id: order.id,
          customer_number: order.customer_number,
          customer_name: order.customer_name,
          accepted_at: order.created_at,
          completed_at: doneAt,
          duration_minutes: duration,
        });
      }
    }

    loadAll();
  }
  
  async function removeTourCustomer(orderId) {
    if (!window.confirm("Kunde von der Tour entfernen?")) return;

    await supabase
      .from("orders")
      .update({
        status: "archiviert",
      })
      .eq("id", orderId);

    loadAll();
  }

  async function removeWholeTour(tourNumber) {
    if (!window.confirm(`Gesamte Tour ${tourNumber} löschen?`)) return;

    const ids = tourRows
      .filter((r) => String(r.tour_number || "") === String(tourNumber))
      .map((r) => r.id);

    if (!ids.length) return;

    await supabase
      .from("orders")
      .update({
        status: "archiviert",
      })
      .in("id", ids);

    loadAll();
  }

const tourColumns = Object.entries(
    tourRows
      .reduce((acc, row) => {
        const tour = row.tour_number || "Ohne Tour";
        if (!acc[tour]) acc[tour] = [];
        acc[tour].push(row);
        return acc;
      }, {})
  )
    .sort(([a], [b]) => {
      const na = Number(a);
      const nb = Number(b);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
      return String(a).localeCompare(String(b), "de", { numeric: true });
    })
    .map(([tour, rows]) => ({
      tour,
      rows: rows.sort((a, b) => String(a.customer_number).localeCompare(String(b.customer_number), "de", { numeric: true })),
    }));
  const sortedProductionOrders = [...sortedOrders].sort((a, b) => {
    const aTour = a.status === "auf_tour" ? Number(a.tour_number || 999999) : -1;
    const bTour = b.status === "auf_tour" ? Number(b.tour_number || 999999) : -1;

    if (a.status === "auf_tour" && b.status === "auf_tour" && aTour !== bTour) return aTour - bTour;
    if (a.status === "auf_tour" && b.status !== "auf_tour") return 1;
    if (a.status !== "auf_tour" && b.status === "auf_tour") return -1;

    const sa = Number(a.sort_order || 0);
    const sb = Number(b.sort_order || 0);
    if (sa !== sb) return sa - sb;
    return new Date(a.created_at) - new Date(b.created_at);
  });

  const stationOrders = useMemo(() => {
    return [...sortedOrders]
      .sort((a, b) =>
        String(a.customer_number).localeCompare(
          String(b.customer_number),
          "de",
          { numeric: true }
        )
      )
      .filter((order) => {
      const related = enabledItemsForOrder(order).filter((i) => activeStation.items.includes(i.subcategory) && i.washed_at);
      if (!related.length) return false;

      if (
        stationSearch &&
        !order.customer_number.includes(stationSearch) &&
        !order.customer_name.toLowerCase().includes(stationSearch.toLowerCase())
      ) {
        return false;
      }

      const stationDone = related.length > 0 && related.every((i) => i.is_done);

      if (stationDone) {
        const latestDoneAt = Math.max(
          ...related.map((i) => (i.done_at ? new Date(i.done_at).getTime() : 0))
        );

        if (!latestDoneAt) return false;

        return Date.now() - latestDoneAt < 5000;
      }

      return true;
    });
  }, [sortedOrders, items, articleSettings, activeStation, stationSearch, tick]);

  const statsRows = history.filter((h) => {
    const d = h.completed_at ? h.completed_at.slice(0, 10) : "";
    const t = h.completed_at ? fmtTime(h.completed_at) : "";
    return d === statsDate && t >= statsFrom && t <= statsTo;
  });


  function getCustomerProductionStatus(order) {
    const enabled = enabledItemsForOrder(order);
    const laundryEnabled = enabled.filter((i) => i.category !== "Putzerei");
    const packDone = laundryEnabled.length > 0 && laundryEnabled.every((i) => i.is_done);

    const washRelevant = laundryEnabled.filter((i) => WASH_CATEGORIES.includes(i.category));
    const washDone = washRelevant.length === 0 || washRelevant.every((i) => i.washed_at);

    if (order.status === "auf_tour") return { label: "Auf der Tour", className: "bg-violet-100 text-violet-800 border-violet-300" };
    if (packDone) return { label: "Fertig", className: "bg-green-100 text-green-800 border-green-300" };
    if (washDone) return { label: "Gewaschen", className: "bg-blue-100 text-blue-800 border-blue-300" };
    return { label: "Übernommen", className: "bg-yellow-100 text-yellow-800 border-yellow-300" };
  }

  function getCustomerStatusDetails(order) {
    const enabled = enabledItemsForOrder(order);
    const laundryEnabled = enabled.filter((i) => i.category !== "Putzerei");
    const putzereiItems = enabled.filter((i) => i.category === "Putzerei");
    const washRelevant = laundryEnabled.filter((i) => WASH_CATEGORIES.includes(i.category));
    const washed = washRelevant.filter((i) => i.washed_at).length;
    const packed = laundryEnabled.filter((i) => i.is_done).length;
    const putzereiDone = putzereiItems.filter((i) => i.is_done).length;

    return {
      washed,
      washTotal: washRelevant.length,
      packed,
      packTotal: laundryEnabled.length,
      putzereiDone,
      putzereiTotal: putzereiItems.length,
      putzereiOpen: putzereiItems.length > 0 && putzereiDone < putzereiItems.length,
    };
  }

  function getCustomerProductionStatusWithTime(order) {
    const enabled = enabledItemsForOrder(order);
    const laundryEnabled = enabled.filter((i) => i.category !== "Putzerei");
    const packDone = laundryEnabled.length > 0 && laundryEnabled.every((i) => i.is_done);
    const washRelevant = laundryEnabled.filter((i) => WASH_CATEGORIES.includes(i.category));
    const washDone = washRelevant.length === 0 || washRelevant.every((i) => i.washed_at);
    const latestWashedAt = washRelevant.map((i) => i.washed_at).filter(Boolean).sort().at(-1);
    const latestDoneAt = laundryEnabled.map((i) => i.done_at).filter(Boolean).sort().at(-1);
    const finishedAt = order.completed_at || latestDoneAt;

    if (order.status === "auf_tour") return { key: "auf_tour", label: "Auf der Tour", changedAt: finishedAt || latestWashedAt || order.created_at, className: "bg-violet-100 text-violet-800 border-violet-300" };
    if (packDone) return { key: "fertig", label: "Fertig", changedAt: finishedAt || order.created_at, className: "bg-green-100 text-green-800 border-green-300" };
    if (washDone) return { key: "gewaschen", label: "Gewaschen", changedAt: latestWashedAt || order.created_at, className: "bg-blue-100 text-blue-800 border-blue-300" };
    return { key: "uebernommen", label: "Uebernommen", changedAt: order.created_at, className: "bg-yellow-100 text-yellow-800 border-yellow-300" };
  }

  async function archiveProductionOrder(order) {
    if (!window.confirm(`${order.customer_number} ${order.customer_name} wirklich ausblenden/archivieren?`)) return;

    const now = new Date().toISOString();
    const { error } = await supabase.from("orders").update({ status: "archiviert", completed_at: now }).eq("id", order.id);
    if (error) {
      alert("Auftrag konnte nicht archiviert werden: " + error.message);
      return;
    }

    await supabase.from("containers").update({ removed_at: now }).eq("order_id", order.id).is("removed_at", null);
    setOrders((prev) => prev.filter((o) => o.id !== order.id));
    setContainers((prev) => prev.filter((c) => c.order_id !== order.id));
    scheduleLoadAll(1000);
  }

  async function deleteProductionOrdersInRange() {
    const fromDate = new Date(leitungDeleteFrom);
    const toDate = new Date(leitungDeleteTo);
    if (!leitungDeleteFrom || !leitungDeleteTo || Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
      alert("Bitte Von und Bis mit Datum und Uhrzeit vollständig eingeben.");
      return;
    }
    if (fromDate > toDate) {
      alert("Der Von-Zeitpunkt muss vor dem Bis-Zeitpunkt liegen.");
      return;
    }

    setLeitungDeleteBusy(true);
    try {
      const { data: matchingOrders, error: selectError } = await supabase
        .from("orders")
        .select("id, customer_number, customer_name, created_at")
        .gte("created_at", fromDate.toISOString())
        .lte("created_at", toDate.toISOString())
        .order("created_at", { ascending: true });

      if (selectError) throw selectError;
      if (!matchingOrders?.length) {
        alert("In diesem Zeitraum wurden keine Kundenaufträge gefunden.");
        return;
      }

      const fromLabel = fromDate.toLocaleString("de-AT");
      const toLabel = toDate.toLocaleString("de-AT");
      if (!window.confirm(
        `${matchingOrders.length} Kundenaufträge von ${fromLabel} bis ${toLabel} endgültig löschen?\n\nArtikelzeilen, Container und Historieneinträge dieser Aufträge werden ebenfalls gelöscht.`
      )) return;

      const ids = matchingOrders.map((order) => order.id);
      const chunks = [];
      for (let index = 0; index < ids.length; index += 150) chunks.push(ids.slice(index, index + 150));

      for (const chunk of chunks) {
        for (const table of ["order_history", "containers", "order_categories", "orders"]) {
          const column = table === "orders" ? "id" : "order_id";
          const { error } = await supabase.from(table).delete().in(column, chunk);
          if (error) throw new Error(`${table}: ${error.message}`);
        }
      }

      const deletedIds = new Set(ids);
      setOrders((current) => current.filter((order) => !deletedIds.has(order.id)));
      setItems((current) => current.filter((item) => !deletedIds.has(item.order_id)));
      setContainers((current) => current.filter((container) => !deletedIds.has(container.order_id)));
      setHistory((current) => current.filter((entry) => !deletedIds.has(entry.order_id)));
      setLeitungDeleteModal(false);
      alert(`${ids.length} Kundenaufträge wurden gelöscht.`);
      scheduleLoadAll(1000);
    } catch (error) {
      alert("Kunden konnten nicht vollständig gelöscht werden: " + (error?.message || String(error)));
    } finally {
      setLeitungDeleteBusy(false);
    }
  }

  async function changeProductionStatus(order, nextStatus) {
    const enabled = enabledItemsForOrder(order);
    const laundryEnabled = enabled.filter((i) => i.category !== "Putzerei");
    const washRelevant = laundryEnabled.filter((i) => WASH_CATEGORIES.includes(i.category));
    const now = new Date().toISOString();

    if (nextStatus === "uebernommen") {
      if (!window.confirm(`${order.customer_number} ${order.customer_name} auf Uebernommen zuruecksetzen? Verpackt/Fertig/Tour wird zurueckgenommen.`)) return;

      const { error: orderError } = await supabase
        .from("orders")
        .update({ status: "uebernommen", completed_at: null, container_count: null, tour_number: null })
        .eq("id", order.id);
      if (orderError) {
        alert("Status konnte nicht geaendert werden: " + orderError.message);
        return;
      }

      if (enabled.length) {
        const { error: itemError } = await supabase
          .from("order_categories")
          .update({ is_done: false, done_at: null })
          .in("id", enabled.map((i) => i.id));
        if (itemError) {
          alert("Artikelstatus konnte nicht geaendert werden: " + itemError.message);
          return;
        }
      }

      await supabase.from("containers").update({ removed_at: null }).eq("order_id", order.id);
    }

    if (nextStatus === "gewaschen") {
      const missingWash = washRelevant.filter((i) => !i.washed_at);
      const { error: orderError } = await supabase.from("orders").update({ status: "uebernommen" }).eq("id", order.id);
      if (orderError) {
        alert("Status konnte nicht geaendert werden: " + orderError.message);
        return;
      }

      if (missingWash.length) {
        const { error: itemError } = await supabase
          .from("order_categories")
          .update({ washed_at: now })
          .in("id", missingWash.map((i) => i.id));
        if (itemError) {
          alert("Waschstatus konnte nicht geaendert werden: " + itemError.message);
          return;
        }
      }
    }

    if (nextStatus === "fertig") {
      const openItems = laundryEnabled.filter((i) => !i.is_done);
      const { error: orderError } = await supabase.from("orders").update({ status: "fertig", completed_at: now }).eq("id", order.id);
      if (orderError) {
        alert("Status konnte nicht geaendert werden: " + orderError.message);
        return;
      }

      if (openItems.length) {
        const { error: itemError } = await supabase
          .from("order_categories")
          .update({ is_done: true, done_at: now })
          .in("id", openItems.map((i) => i.id));
        if (itemError) {
          alert("Artikelstatus konnte nicht geaendert werden: " + itemError.message);
          return;
        }
      }
    }

    if (nextStatus === "auf_tour") {
      const { error } = await supabase
        .from("orders")
        .update({ status: "auf_tour", completed_at: now, container_count: null, tour_number: null })
        .eq("id", order.id);
      if (error) {
        alert("Status konnte nicht geaendert werden: " + error.message);
        return;
      }

      await supabase.from("containers").update({ removed_at: now }).eq("order_id", order.id).is("removed_at", null);
    }

    await loadAll();
  }

  const productionRows = sortedOrders
    .map((order) => ({ order, status: getCustomerProductionStatusWithTime(order), details: getCustomerStatusDetails(order) }))
    .filter(({ status }) => {
      if (leitungStatusFilter !== "alle" && status.key !== leitungStatusFilter) return false;

      const dateKey = status.changedAt ? String(status.changedAt).slice(0, 10) : "";
      const from = leitungDateFrom || "0000-01-01";
      const to = leitungDateTo || "9999-12-31";
      return dateKey >= from && dateKey <= to;
    })
    .sort((a, b) => {
      if (leitungSort === "customer_asc" || leitungSort === "customer_desc") {
        const result = String(a.order.customer_number).localeCompare(String(b.order.customer_number), "de", { numeric: true });
        if (result !== 0) return leitungSort === "customer_asc" ? result : -result;
      }

      const aTime = a.status.changedAt ? new Date(a.status.changedAt).getTime() : 0;
      const bTime = b.status.changedAt ? new Date(b.status.changedAt).getTime() : 0;
      if (aTime !== bTime) return bTime - aTime;
      return String(a.order.customer_number).localeCompare(String(b.order.customer_number), "de", { numeric: true });
    });


  const currentDepartmentConfig = () => PERSONNEL_DEPARTMENTS[personalDepartment] || PERSONNEL_DEPARTMENTS.waescherei;
  const getPersonnelShiftLabel = (shiftKey) => personnelShiftLabels[shiftKey]
    || PERSONNEL_SHIFTS.find((shift) => shift.key === shiftKey)?.label
    || shiftKey;
  const openPersonnelShiftEditor = () => {
    setPersonnelShiftDraft({ ...DEFAULT_PERSONNEL_SHIFT_LABELS, ...personnelShiftLabels });
    setPersonnelShiftModal(true);
  };
  const savePersonnelShiftLabels = () => {
    const nextLabels = Object.fromEntries(PERSONNEL_SHIFTS.map((shift) => [
      shift.key,
      String(personnelShiftDraft[shift.key] || "").trim() || shift.label,
    ]));
    setPersonnelShiftLabels(nextLabels);
    setPersonnelShiftModal(false);
  };

  const currentSections = () => personnelSectionsByDept[personalDepartment] || currentDepartmentConfig().sections;
  const currentGroups = () => currentDepartmentConfig().groups;
  const currentBaseEmployees = () => personnelEmployeesByDept[personalDepartment] || currentDepartmentConfig().employees;
  const sectionsForDepartment = (department) => personnelSectionsByDept[department] || PERSONNEL_DEPARTMENTS[department]?.sections || [];
  const getPersonnelStartTimeKey = (section, department = personalDepartment, date = personalDate) => (
    `${department}_${date}_${section.id || section.name}`
  );
  const getPersonnelSectionStartTime = (section, department = personalDepartment, date = personalDate) => {
    const key = getPersonnelStartTimeKey(section, department, date);
    return Object.prototype.hasOwnProperty.call(personnelStartTimesByDate, key)
      ? String(personnelStartTimesByDate[key] || "")
      : String(section.startTime || "");
  };
  const openPersonnelStartTimeEditor = (section, department = personalDepartment) => {
    if (!section || personnelDisplayMode || floorPlanEditMode) return;
    setPersonnelStartTimeModal({
      department,
      sectionId: section.id,
      sectionName: section.name,
      value: getPersonnelSectionStartTime(section, department, personalDate),
    });
  };
  const savePersonnelStartTime = () => {
    if (!personnelStartTimeModal) return;
    const section = sectionsForDepartment(personnelStartTimeModal.department)
      .find((entry) => entry.id === personnelStartTimeModal.sectionId);
    if (!section) {
      setPersonnelStartTimeModal(null);
      return;
    }
    const key = getPersonnelStartTimeKey(section, personnelStartTimeModal.department, personalDate);
    setPersonnelStartTimesByDate((prev) => ({
      ...prev,
      [key]: personnelStartTimeModal.value || "",
    }));
    setPersonnelStartTimeModal(null);
  };
  const resetPersonnelStartTime = () => {
    if (!personnelStartTimeModal) return;
    const section = sectionsForDepartment(personnelStartTimeModal.department)
      .find((entry) => entry.id === personnelStartTimeModal.sectionId);
    if (section) {
      const key = getPersonnelStartTimeKey(section, personnelStartTimeModal.department, personalDate);
      setPersonnelStartTimesByDate((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    setPersonnelStartTimeModal(null);
  };
  const isEmployeeAllowedInSection = (employeeName, section) => {
    if (!section?.restrictedEmployees) return true;
    return (section.allowedEmployeeNames || []).includes(employeeName);
  };
  const getAllPersonnelEmployees = () => {
    const employeesByName = new Map();
    ["waescherei", "putzerei"].forEach((department) => {
      (personnelEmployeesByDept[department] || []).forEach((employee) => {
        if (!employeesByName.has(employee.name)) employeesByName.set(employee.name, { ...employee, department });
      });
    });
    return [...employeesByName.values()].sort((a, b) => String(a.name).localeCompare(String(b.name), "de", { numeric: true }));
  };
  const resolvePersonnelFloorPlanZones = (sourceZones = personnelFloorPlanZones) => {
    const zones = normalizePersonnelFloorPlanZones(sourceZones);
    const resolved = [];

    ["waescherei", "putzerei"].forEach((department) => {
      const sections = sectionsForDepartment(department);
      const sectionNames = new Set(sections.map((section) => section.name));
      const departmentZones = zones.filter((zone) => zone.department === department);
      const validZones = departmentZones.filter((zone) => sectionNames.has(zone.section));
      const orphanZones = departmentZones.filter((zone) => !sectionNames.has(zone.section));
      const positionedNames = new Set(validZones.map((zone) => zone.section));
      const missingSections = sections.filter((section) => !positionedNames.has(section.name));

      resolved.push(...validZones);
      missingSections.forEach((section, index) => {
        const inherited = orphanZones[index];
        const x = inherited?.x ?? (department === "waescherei" ? 8 + (index % 5) * 9 : 56 + (index % 4) * 10);
        const y = inherited?.y ?? (88 - Math.floor(index / (department === "waescherei" ? 5 : 4)) * 9);
        const w = inherited?.w ?? 5.2;
        resolved.push({
          department,
          section: section.name,
          x,
          y,
          w,
          startX: inherited?.startX ?? Math.min(98, Math.max(2, x + (x > 88 ? -w : w))),
          startY: inherited?.startY ?? y,
        });
      });
    });

    return resolved;
  };
  const rawPlanForDepartment = (department, shift = personalShift) => personalPlan[getPersonalKey(personalDate, shift, department)] || {};
  const planForDepartment = (department, shift = personalShift) =>
    mergeLeaveStatuses(rawPlanForDepartment(department, shift), leaveByDepartment[department] || []);
  const leaveConflicts = () => {
    if (!leaveStatusByEmployee.size) return [];
    return Object.keys(PERSONNEL_DEPARTMENTS).flatMap((department) => {
      const plan = rawPlanForDepartment(department);
      const assigned = new Set(sectionsForDepartment(department).flatMap((section) => plan[section.name] || []));
      return employeesForDepartment(department).flatMap((employee) => {
        const status = leaveStatusByEmployee.get(leaveIdentity(employee.borrowedFrom || department, employee.name));
        return status && assigned.has(employee.name) ? [`${employee.name} (${LEAVE_TYPES[status].label})`] : [];
      });
    });
  };
  const sectionTargetForDepartment = (section, department, shift = personalShift) => {
    if (!section) return null;
    const minimum = section.priority === "must" ? 1 : 0;
    if (section.target?.flexible && minimum === 0) return null;
    const strength = personnelDayStrengthByDate[`${department}_${personalDate}`] || "mittel";
    const strengthTargets = section.targetsByStrength?.[strength];
    const shiftTarget = strengthTargets && Object.prototype.hasOwnProperty.call(strengthTargets, shift)
      ? strengthTargets[shift]
      : section.target?.[shift];
    if (shiftTarget === null || shiftTarget === "") return minimum || null;
    return Math.max(minimum, Number(shiftTarget ?? section.target?.default ?? 0));
  };
  const employeesForDepartment = (department = personalDepartment, shift = personalShift) => {
    const baseEmployees = personnelEmployeesByDept[department] || PERSONNEL_DEPARTMENTS[department]?.employees || [];
    const sourceDepartment = department === "waescherei" ? "putzerei" : "waescherei";
    const transferZone = department === "waescherei" ? "waescherei" : "putzerei";
    const sourcePlanKey = getPersonalKey(personalDate, shift, sourceDepartment);
    const borrowedNames = personalPlan[sourcePlanKey]?.[transferZone] || [];
    const sourceEmployees = personnelEmployeesByDept[sourceDepartment] || [];
    const existingNames = new Set(baseEmployees.map((employee) => employee.name.toLowerCase()));
    const borrowedEmployees = borrowedNames
      .map((name) => sourceEmployees.find((employee) => employee.name === name))
      .filter((employee) => employee && !existingNames.has(employee.name.toLowerCase()))
      .map((employee) => ({ ...employee, borrowedFrom: sourceDepartment }));

    return [...baseEmployees, ...borrowedEmployees];
  };
  const currentEmployees = () => employeesForDepartment(personalDepartment, personalShift);

  const getPersonnelDayStrengthKey = () => `${personalDepartment}_${personalDate}`;
  const getPersonnelDayStrength = () => personnelDayStrengthByDate[getPersonnelDayStrengthKey()] || "mittel";
  const setPersonnelDayStrength = (strength) => {
    setPersonnelDayStrengthByDate((prev) => ({ ...prev, [getPersonnelDayStrengthKey()]: strength }));
  };

  const getPersonalKey = (date = personalDate, shift = personalShift, dept = personalDepartment) => `${dept}_${date}_${shift}`;
  const getPersonnelWeekBounds = (dateKey) => {
    const date = new Date(`${dateKey}T12:00:00`);
    const weekday = date.getDay() || 7;
    const monday = new Date(date);
    monday.setDate(date.getDate() - weekday + 1);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    const toKey = (value) => [
      value.getFullYear(),
      String(value.getMonth() + 1).padStart(2, "0"),
      String(value.getDate()).padStart(2, "0"),
    ].join("-");
    return { from: toKey(monday), to: toKey(sunday) };
  };
  const getEmployeeAssignedWorkDates = (employeeName, referenceDate = personalDate) => {
    const bounds = getPersonnelWeekBounds(referenceDate);
    const assignedDates = new Set();

    Object.entries(personalPlan).forEach(([key, plan]) => {
      const match = key.match(/^(waescherei|putzerei)_(\d{4}-\d{2}-\d{2})_/);
      if (!match) return;
      const [, department, date] = match;
      if (date < bounds.from || date > bounds.to || assignedDates.has(date)) return;
      const isAssigned = sectionsForDepartment(department).some((section) => (
        (plan?.[section.name] || []).includes(employeeName)
      ));
      if (isAssigned) assignedDates.add(date);
    });

    return assignedDates;
  };
  const getEmployeeWeeklyDayOverage = (employee, date = personalDate) => {
    const limit = Number(employee?.maxWorkDaysPerWeek);
    if (!Number.isInteger(limit) || limit < 1) return null;
    const assignedDates = getEmployeeAssignedWorkDates(employee.name, date);
    if (assignedDates.has(date) || assignedDates.size < limit) return null;
    return { name: employee.name, limit, total: assignedDates.size + 1 };
  };
  const formatWeeklyDayOverage = ({ name, limit, total }) =>
    `${name}: ${total} Arbeitstage in dieser Kalenderwoche (maximal ${limit}).`;
  const confirmPersonnelWorkplaceMove = (employee) => {
    const overage = getEmployeeWeeklyDayOverage(employee);
    return !overage || window.confirm(
      `Wochenlimit wird überschritten!\n\n${formatWeeklyDayOverage(overage)}\n\nTrotzdem einteilen?`
    );
  };
  const isPersonnelOverviewStatusVisible = (zoneKey, shift = personalShift) => {
    if (zoneKey === "end15") return shift !== "07-12";
    if (zoneKey === "end18") return shift === "15-schluss";
    return true;
  };
  const getVisibleStatusNames = (zoneKey, names, shift = personalShift) => {
    if (zoneKey === "start12" && shift !== "07-12") return [];
    if (zoneKey === "end12" && shift === "07-12") return [];
    if (!isPersonnelOverviewStatusVisible(zoneKey, shift)) return [];
    return names || [];
  };

  const getCurrentPersonalPlan = () => planForDepartment(personalDepartment);

  const getEmployeesInSection = (sectionName) => getCurrentPersonalPlan()[sectionName] || [];

  const getEmployeeAssignment = (employeeName) => {
    const plan = getCurrentPersonalPlan();
    for (const sectionName of Object.keys(plan)) {
      if ((plan[sectionName] || []).includes(employeeName)) return sectionName;
    }
    return null;
  };

  const setEmployeeToSection = (
    employeeName, sectionName, targetShift = personalShift, department = personalDepartment, sourceDepartment = department,
    { workplaceConfirmed = false } = {}
  ) => {
    const departmentEmployees = personnelEmployeesByDept[department] || PERSONNEL_DEPARTMENTS[department]?.employees || [];
    const counterpartDepartment = department === "putzerei" ? "waescherei" : "putzerei";
    const counterpartEmployees = personnelEmployeesByDept[counterpartDepartment] || PERSONNEL_DEPARTMENTS[counterpartDepartment]?.employees || [];
    const employee = departmentEmployees.find((entry) => entry.name === employeeName)
      || counterpartEmployees.find((entry) => entry.name === employeeName);
    const employeeBorrowedFrom = departmentEmployees.some((entry) => entry.name === employeeName)
      ? null
      : counterpartDepartment;
    const destinationSection = sectionsForDepartment(department).find((section) => section.name === sectionName);
    const isWorkplace = Boolean(destinationSection);

    if (isWorkplace && !workplaceConfirmed && !confirmPersonnelWorkplaceMove(employee)) return false;
    if (sectionName === "start12" && department !== "waescherei") return false;

    if (sourceDepartment !== department) {
      if (!setEmployeeToSection(employeeName, department, targetShift, sourceDepartment)) return false;
    }

    if (["start12", "end12", "end15", "end18"].includes(sectionName)) {
      const allowedShiftsByTimingZone = {
        start12: new Set(["12-15", "15-schluss"]),
        end12: new Set(["07-12"]),
        end15: new Set(["07-12", "12-15"]),
        end18: new Set(PERSONNEL_SHIFTS.map((shift) => shift.key)),
      };
      const allowedShifts = allowedShiftsByTimingZone[sectionName];

      setPersonalPlan((prev) => {
        const updatedPlans = { ...prev };
        const timingZones = ["start12", "end12", "end15", "end18", "urlaub", "za", "krank", "sonstiges"];

        PERSONNEL_SHIFTS.forEach((shift) => {
          ["waescherei", "putzerei"].forEach((planDepartment) => {
            const key = getPersonalKey(personalDate, shift.key, planDepartment);
            const current = prev[key] || {};
            const next = { ...current };

            timingZones.forEach((zone) => {
              if (Array.isArray(current[zone])) {
                next[zone] = current[zone].filter((name) => name !== employeeName);
              }
            });

            const storesStatus = sectionName === "start12"
              ? planDepartment === "waescherei" && shift.key === "07-12"
              : planDepartment === department;
            if (storesStatus) {
              next[sectionName] = [...new Set([...(next[sectionName] || []), employeeName])];
            }

            if (!allowedShifts.has(shift.key)) {
              sectionsForDepartment(planDepartment).forEach((section) => {
                next[section.name] = (current[section.name] || []).filter((name) => name !== employeeName);
              });
              next.waescherei = (current.waescherei || []).filter((name) => name !== employeeName);
              next.putzerei = (current.putzerei || []).filter((name) => name !== employeeName);
            }

            updatedPlans[key] = next;
          });
        });

        return updatedPlans;
      });
      return true;
    }

    setPersonalPlan((prev) => {
      const allZones = allPlanningZones(department);
      const globalZones = new Set(["end12", "end15", "end18", "urlaub", "za", "krank", "sonstiges", "waescherei", "putzerei"]);
      const independentTimingZones = new Set(["start12", "end12", "end15", "end18"]);
      const isPlacementDestination = isWorkplace || sectionName === "pool" || sectionName === "waescherei" || sectionName === "putzerei";
      const hasGlobalAssignment = PERSONNEL_SHIFTS.some((shift) => {
        const shiftPlan = prev[getPersonalKey(personalDate, shift.key, department)] || {};
        return [...globalZones].some((zone) => (shiftPlan[zone] || []).includes(employeeName));
      });
      const applyToAllShifts = globalZones.has(sectionName) || (sectionName === "pool" && hasGlobalAssignment);
      const shiftsToUpdate = applyToAllShifts ? PERSONNEL_SHIFTS.map((shift) => shift.key) : [targetShift];
      const updatedPlans = { ...prev };

      shiftsToUpdate.forEach((shiftKey) => {
        const key = getPersonalKey(personalDate, shiftKey, department);
        const current = prev[key] || {};
        const next = {};

        allZones.forEach((zone) => {
          next[zone] = isPlacementDestination && independentTimingZones.has(zone)
            ? [...(current[zone] || [])]
            : (current[zone] || []).filter((name) => name !== employeeName);
        });

        if (sectionName !== "pool") {
          next[sectionName] = [...(next[sectionName] || []), employeeName];
        }

        updatedPlans[key] = next;
      });

      if (!employeeBorrowedFrom && !(MANUAL_LEAVE_STATUSES.has(sectionName)
        && counterpartEmployees.some((employee) => employee.name === employeeName))) {
        shiftsToUpdate.forEach((shiftKey) => {
          const counterpartKey = getPersonalKey(personalDate, shiftKey, counterpartDepartment);
          const counterpartPlan = prev[counterpartKey] || {};
          updatedPlans[counterpartKey] = Object.fromEntries(
            Object.entries(counterpartPlan).map(([zone, names]) => [
              zone,
              Array.isArray(names) ? names.filter((name) => name !== employeeName) : names,
            ])
          );
        });
      }

      return updatedPlans;
    });
    return true;
  };

  const movePersonnelEmployeeManually = async (
    employeeName, sectionName, targetShift = personalShift, department = personalDepartment, sourceDepartment = department
  ) => {
    const move = (options) => setEmployeeToSection(employeeName, sectionName, targetShift, department, sourceDepartment, options);
    const assigningLeave = MANUAL_LEAVE_STATUSES.has(sectionName);
    const assigningWorkplace = sectionsForDepartment(department).some((section) => section.name === sectionName);
    if (!assigningLeave && !assigningWorkplace) return move();
    if (assigningWorkplace && (leaveAccess.state === "loading" || (useLeaveInPlanning && selectedLeave.state !== "ready"))) {
      window.alert("Die Urlaubsliste konnte für diesen Tag noch nicht geladen werden. Bitte erneut versuchen.");
      return false;
    }

    const employee = employeesForDepartment(sourceDepartment, targetShift).find((entry) => entry.name === employeeName);
    const homeDepartment = employee?.borrowedFrom || sourceDepartment;
    const otherDepartment = homeDepartment === "waescherei" ? "putzerei" : "waescherei";
    const hasNamesake = (personnelEmployeesByDept[otherDepartment] || []).some((entry) => entry.name === employeeName);
    const dayPlanKeys = (hasNamesake ? [homeDepartment] : [homeDepartment, otherDepartment])
      .flatMap((dept) => PERSONNEL_SHIFTS.map((shift) => getPersonalKey(personalDate, shift.key, dept)));
    const calendarStatus = leaveStatusByEmployee.get(leaveIdentity(homeDepartment, employeeName));
    const clearingCalendar = assigningWorkplace && MANUAL_LEAVE_STATUSES.has(calendarStatus);
    const clearingPlan = assigningWorkplace && dayPlanKeys.some((key) => [...MANUAL_LEAVE_STATUSES]
      .some((status) => (personalPlan[key]?.[status] || []).includes(employeeName)));
    const writeKey = JSON.stringify([personalDate, homeDepartment, employeeName]);
    if (manualLeaveWrites.current.has(writeKey)) return false;
    if (!assigningLeave && !clearingCalendar && !clearingPlan) return move();

    if (leaveAccess.state !== "allowed") {
      window.alert(leaveAccess.state === "loading"
        ? "Die Freigabe für die Urlaubsliste wird geprüft. Bitte erneut versuchen."
        : "Für Urlaub, ZA oder Krankenstand bitte mit einem für die Urlaubsliste freigegebenen Konto anmelden.");
      return false;
    }
    if (!employee) {
      window.alert("Die Stammabteilung konnte nicht ermittelt werden. Bitte die Einteilung neu laden.");
      return false;
    }

    if (assigningWorkplace && !confirmPersonnelWorkplaceMove(employee)) return false;
    manualLeaveWrites.current.add(writeKey);
    try {
      if (!assigningLeave) {
        if (clearingCalendar) {
          const { data, error } = await supabase.from("personnel_leave_days").delete()
            .eq("day", personalDate).eq("department", homeDepartment).eq("employee_name", employeeName)
            .eq("status", calendarStatus).select("day").maybeSingle();
          if (error || !data) {
            setLeaveRevision((revision) => revision + 1);
            throw error || new Error("Absence entry changed");
          }
          setLeaveRevision((revision) => revision + 1);
        }

        if (!move({ workplaceConfirmed: true })) return false;
        // The absence covers the whole day, but the new workplace is only for the selected shift.
        setPersonalPlan((prev) => {
          const next = { ...prev };
          dayPlanKeys.forEach((key) => {
            if (!prev[key]) return;
            const plan = { ...prev[key] };
            MANUAL_LEAVE_STATUSES.forEach((status) => {
              if (plan[status]?.includes(employeeName)) plan[status] = plan[status].filter((name) => name !== employeeName);
            });
            next[key] = plan;
          });
          return next;
        });
        return true;
      }

      const { error } = await supabase.from("personnel_leave_days").upsert({
        day: personalDate,
        department: homeDepartment,
        employee_name: employeeName,
        status: sectionName,
        assigned_by_planning: sectionName === "urlaub" || sectionName === "za",
      }, { onConflict: "day,department,employee_name" });
      if (error) throw error;

      // The TV also reads the planning state, without access to the leave calendar.
      const moved = setEmployeeToSection(employeeName, sectionName, targetShift, homeDepartment);
      setLeaveRevision((revision) => revision + 1);
      return moved;
    } catch {
      window.alert(assigningLeave
        ? "Der Eintrag konnte nicht in der Urlaubsliste gespeichert werden. Die Einteilung wurde nicht geändert."
        : "Die Abwesenheit konnte nicht aus der Urlaubsliste entfernt werden. Die Einteilung wurde nicht geändert.");
      return false;
    } finally {
      manualLeaveWrites.current.delete(writeKey);
    }
  };

  const getPersonnelVoiceTargets = () => {
    const aliasesBySection = {
      Übernahme: ["Uebernahme", "Annahme"],
      Absortierung: ["Absor tierung", "Sortierung"],
      "Waschstraßen": ["Waschstraße", "Waschstrassen"],
      Waschmaschinen: ["Waschmaschine"],
      Reinigungsmaschinen: ["Reinigungsmaschine", "Putzmaschinen"],
      "BM + SPLT": ["BM SPLT", "B M S P L T", "B M plus S P L T"],
      "Leitung Wäscherei": ["Leitung", "Leitung Waescherei"],
      "Wäsche auspacken": ["Auspacken", "Waesche auspacken"],
      "Jenway Frottee": ["Genway Frottee"],
      "Jenway Kleinteile": ["Genway Kleinteile"],
      "Jenway Großteile": ["Genway Grossteile"],
      Poolwäsche: ["Pool Waesche", "Poolwaesche"],
      Tunnelfinisher: ["Tunnel Finisher"],
    };
    const statusTargets = [
      { sectionName: "pool", label: "Nicht eingeteilt", aliases: ["nicht eingeteilt"] },
      { sectionName: "urlaub", label: "Urlaub", aliases: ["Urlaub"] },
      { sectionName: "za", label: "ZA", aliases: ["ZA", "Z A", "Zeitausgleich"] },
      { sectionName: "krank", label: "Krank", aliases: ["Krank", "Krankenstand"] },
      { sectionName: "sonstiges", label: "Büro/Tour/Sonstiges", aliases: ["Buero", "Tour", "Sonstiges", "Buero Tour Sonstiges"] },
      ...(personalDepartment === "waescherei" ? [
        { sectionName: "start12", label: "Start 12 Uhr", aliases: ["Start 12 Uhr", "Start um 12 Uhr"] },
      ] : []),
      { sectionName: "end12", label: "Ende 12 Uhr", aliases: ["Ende 12 Uhr", "Ende um 12 Uhr"] },
      { sectionName: "end15", label: "Ende 15 Uhr", aliases: ["Ende 15 Uhr", "Ende um 15 Uhr"] },
      { sectionName: "end18", label: "Ende 18 Uhr", aliases: ["Ende 18 Uhr", "Ende um 18 Uhr"] },
    ];
    const otherDepartment = personalDepartment === "waescherei" ? "putzerei" : "waescherei";
    const targets = [];
    const seenAliases = new Set();
    const addTarget = (department, sectionName, label, aliases, type) => {
      aliases.forEach((alias) => {
        const normalizedAlias = normalizePersonnelVoiceText(alias);
        if (!normalizedAlias || seenAliases.has(normalizedAlias)) return;
        seenAliases.add(normalizedAlias);
        targets.push({ department, sectionName, label, alias: normalizedAlias, type });
      });
    };

    [personalDepartment, otherDepartment].forEach((department) => {
      sectionsForDepartment(department).forEach((section) => {
        addTarget(department, section.name, section.name, [section.name, ...(aliasesBySection[section.name] || [])], "workplace");
      });
    });
    statusTargets.forEach((target) => addTarget(personalDepartment, target.sectionName, target.label, target.aliases, "status"));
    return targets.sort((a, b) => b.alias.length - a.alias.length);
  };

  const findPersonnelVoiceTargetOccurrences = (command) => {
    const candidates = getPersonnelVoiceTargets()
      .map((target) => {
        const occurrence = personnelVoiceBestOccurrence(command, target.alias);
        return occurrence ? { ...target, ...occurrence } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score || b.alias.length - a.alias.length);
    const selected = [];

    candidates.forEach((candidate) => {
      if (selected.some((entry) => candidate.start < entry.end && candidate.end > entry.start)) return;
      if (selected.some((entry) => entry.department === candidate.department && entry.sectionName === candidate.sectionName)) return;
      selected.push(candidate);
    });

    return selected.sort((a, b) => a.start - b.start);
  };

  const findPersonnelVoiceEmployeeMatches = (segment) => {
    const employees = getAllPersonnelEmployees();
    const firstNameCounts = employees.reduce((counts, employee) => {
      const firstName = normalizePersonnelVoiceText(employee.name).split(" ")[0];
      counts[firstName] = (counts[firstName] || 0) + 1;
      return counts;
    }, {});
    const matches = employees
      .map((employee) => {
        const fullName = normalizePersonnelVoiceText(employee.name);
        const firstName = fullName.split(" ")[0];
        const aliases = [fullName];
        if (firstName.length >= 3 && firstNameCounts[firstName] === 1) aliases.push(firstName);
        const occurrences = aliases
          .map((alias) => personnelVoiceBestOccurrence(segment, alias))
          .filter(Boolean)
          .sort((a, b) => b.score - a.score);
        return occurrences[0] ? { employee, ...occurrences[0] } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score || (b.end - b.start) - (a.end - a.start));
    const selected = [];

    matches.forEach((match) => {
      if (selected.some((entry) => match.start < entry.end && match.end > entry.start)) return;
      selected.push(match);
    });

    return selected.sort((a, b) => a.start - b.start);
  };

  const findPersonnelVoiceEmployees = (segment) => findPersonnelVoiceEmployeeMatches(segment).map((match) => match.employee.name);

  const detectPersonnelVoiceDepartment = (command) => {
    const departments = [
      { department: "waescherei", aliases: ["Wäscherei", "Waescherei", "Wäschereibereich"] },
      { department: "putzerei", aliases: ["Putzerei", "Putzereibereich"] },
    ];
    const matches = departments.flatMap((entry) => entry.aliases.map((alias) => {
      const occurrence = personnelVoiceBestOccurrence(command, alias);
      return occurrence ? { department: entry.department, ...occurrence } : null;
    })).filter(Boolean).sort((a, b) => b.score - a.score);
    return matches[0]?.department || personalDepartment;
  };

  const detectPersonnelVoiceTimingStatus = (command) => {
    const timingRules = [
      { sectionName: "start12", label: "Start 12 Uhr", patterns: ["Start 12 Uhr", "erst ab 12 Uhr", "kommt ab 12 Uhr", "beginnt ab 12 Uhr"] },
      { sectionName: "end12", label: "Ende 12 Uhr", patterns: ["Ende 12 Uhr", "bis 12 Uhr", "ab 12 Uhr zuhause", "Schluss um 12 Uhr"] },
      { sectionName: "end15", label: "Ende 15 Uhr", patterns: ["Ende 15 Uhr", "bis 15 Uhr", "ab 15 Uhr zuhause", "Schluss um 15 Uhr"] },
      { sectionName: "end18", label: "Ende 18 Uhr", patterns: ["Ende 18 Uhr", "bis 18 Uhr", "ab 18 Uhr zuhause", "Schluss um 18 Uhr", "geht um 18 Uhr heim"] },
    ];
    const matches = timingRules.flatMap((rule) => rule.patterns.map((pattern) => {
      const occurrence = personnelVoiceBestOccurrence(command, pattern);
      return occurrence ? { ...rule, ...occurrence } : null;
    })).filter(Boolean).sort((a, b) => b.score - a.score);
    return matches[0] || null;
  };

  const detectPersonnelVoiceShift = (command) => {
    const shiftRules = [
      { shift: "07-12", phrases: ["erste Schicht", "Schicht 1", "Frühschicht"] },
      { shift: "12-15", phrases: ["zweite Schicht", "Schicht 2", "Mittagsschicht"] },
      { shift: "15-schluss", phrases: ["dritte Schicht", "Schicht 3", "letzte Schicht", "Abendschicht"] },
    ];
    const matches = shiftRules.flatMap((rule) => rule.phrases.map((phrase) => {
      const occurrence = personnelVoiceBestOccurrence(command, phrase);
      return occurrence ? { shift: rule.shift, ...occurrence } : null;
    })).filter(Boolean).sort((a, b) => b.score - a.score);
    return matches[0] || null;
  };

  const detectPersonnelVoicePlanningAction = (command) => {
    const normalized = normalizePersonnelVoiceText(command);
    const previousShiftPhrases = [
      "vorherige Schicht übernehmen",
      "vorige Schicht übernehmen",
      "letzte Schicht übernehmen",
      "Schicht von vorher übernehmen",
      "übernimm die Schicht davor",
      "nimm die vorherige Schicht",
      "Einteilung von vorher übernehmen",
    ];
    const previousShiftMatch = previousShiftPhrases
      .map((phrase) => personnelVoiceBestOccurrence(normalized, phrase))
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)[0];
    if (previousShiftMatch) {
      const hasExplicitTargetShift = /\b(erste|zweite|dritte|schicht [123]|fruehschicht|mittagsschicht|abendschicht)\b/.test(normalized);
      return {
        type: "copy-previous-shift",
        department: detectPersonnelVoiceDepartment(normalized),
        shift: hasExplicitTargetShift ? detectPersonnelVoiceShift(normalized)?.shift || personalShift : personalShift,
        confidence: previousShiftMatch.score,
      };
    }

    const copyDayPhrases = [
      "Tag kopieren",
      "kopiere den Tag",
      "übernimm den Tag",
      "Einteilung vom",
      "Einteilung von",
      "kopiere vom",
      "nimm den Tag vom",
    ];
    const copyDayMatch = copyDayPhrases
      .map((phrase) => personnelVoiceBestOccurrence(normalized, phrase))
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)[0];
    const spokenDate = parsePersonnelVoiceDate(normalized, personalDate);
    const hasCopyVerb = ["kopieren", "kopiere", "übernehmen", "uebernehmen", "übernimm", "uebernimm", "nimm"]
      .some((phrase) => personnelVoiceBestOccurrence(normalized, phrase));
    if (copyDayMatch || (spokenDate && hasCopyVerb && !/\bschicht\b/.test(normalized))) {
      return {
        type: spokenDate ? "copy-day" : "copy-day-missing-date",
        sourceDate: spokenDate,
        confidence: copyDayMatch?.score || 0.82,
      };
    }

    const requestedShift = detectPersonnelVoiceShift(normalized);
    const navigationPhrases = ["zeige", "öffne", "oeffne", "wechsle", "wechsel", "gehe zu"];
    const hasNavigationIntent = navigationPhrases.some((phrase) => personnelVoiceBestOccurrence(normalized, phrase));
    if (requestedShift && hasNavigationIntent) {
      return {
        type: "select-shift",
        shift: requestedShift.shift,
        department: detectPersonnelVoiceDepartment(normalized),
        confidence: requestedShift.score,
      };
    }

    return null;
  };

  const detectPersonnelVoiceSuggestion = (command) => {
    const normalized = normalizePersonnelVoiceText(command);
    const suggestionPhrases = [
      "Vorschlag",
      "KI Vorschlag",
      "mach einen Vorschlag",
      "mache mir einen Vorschlag",
      "automatisch einteilen",
      "teile alles ein",
      "teile die ganze Wäscherei ein",
      "teile die ganze Putzerei ein",
      "erstelle die Einteilung",
      "plane alle ein",
    ];
    const match = suggestionPhrases
      .map((phrase) => personnelVoiceBestOccurrence(normalized, phrase))
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)[0];
    if (!match) return null;
    return {
      type: "suggestion",
      department: detectPersonnelVoiceDepartment(normalized),
      shift: personalShift,
      confidence: match.score,
    };
  };

  const interpretPersonnelVoiceCommand = (transcript) => {
    const normalizedCommand = normalizePersonnelVoiceText(transcript);
    if (!normalizedCommand) return null;
    const planningAction = detectPersonnelVoicePlanningAction(normalizedCommand);
    if (planningAction) return planningAction;
    const suggestion = detectPersonnelVoiceSuggestion(normalizedCommand);
    if (suggestion) return suggestion;

    const occurrences = findPersonnelVoiceTargetOccurrences(normalizedCommand);
    const employeeMatches = findPersonnelVoiceEmployeeMatches(normalizedCommand);
    const workplaceOccurrences = occurrences.filter((entry) => entry.type === "workplace");
    const timingStatus = detectPersonnelVoiceTimingStatus(normalizedCommand);

    if (timingStatus && employeeMatches.length === 0 && workplaceOccurrences.length > 0) {
      return {
        type: "group-status",
        source: workplaceOccurrences[0],
        destination: { ...timingStatus, department: workplaceOccurrences[0].department, type: "status" },
        confidence: Math.min(workplaceOccurrences[0].score, timingStatus.score),
      };
    }

    if (timingStatus && employeeMatches.length > 0 && !occurrences.some((entry) => entry.type === "status")) {
      occurrences.push({
        ...timingStatus,
        department: personalDepartment,
        type: "status",
      });
      occurrences.sort((a, b) => a.start - b.start);
    }

    if (!occurrences.length) return null;
    const targetFirstMode = findPersonnelVoiceEmployees(normalizedCommand.slice(0, occurrences[0].start)).length === 0;
    const assignments = [];
    const assignedPairs = new Set();

    occurrences.forEach((target, index) => {
      const segment = targetFirstMode
        ? normalizedCommand.slice(target.end, occurrences[index + 1]?.start ?? normalizedCommand.length)
        : normalizedCommand.slice(index === 0 ? 0 : occurrences[index - 1].end, target.start);
      findPersonnelVoiceEmployees(segment).forEach((name) => {
        const pairKey = `${name}_${target.department}_${target.sectionName}`;
        if (assignedPairs.has(pairKey)) return;
        assignedPairs.add(pairKey);
        assignments.push({ name, target });
      });
    });

    if (timingStatus && workplaceOccurrences.length > 0 && employeeMatches.length > 0) {
      employeeMatches.forEach((match) => {
        const pairKey = `${match.employee.name}_${personalDepartment}_${timingStatus.sectionName}`;
        if (assignedPairs.has(pairKey)) return;
        assignedPairs.add(pairKey);
        assignments.push({
          name: match.employee.name,
          target: { ...timingStatus, department: personalDepartment, type: "status" },
        });
      });
    }

    if (!assignments.length) return null;
    const confidenceValues = [
      ...occurrences.map((entry) => entry.score || 1),
      ...employeeMatches.map((entry) => entry.score || 1),
    ];
    return {
      type: "assignments",
      assignments,
      confidence: Math.min(...confidenceValues),
    };
  };

  const applyPersonnelVoiceCommand = async (transcript, interpretedCommand = null) => {
    const command = interpretedCommand || interpretPersonnelVoiceCommand(transcript);
    if (!command) {
      setPersonnelVoiceStatus(`Nicht eindeutig erkannt: „${transcript.trim()}“`);
      return;
    }

    if (command.type === "copy-previous-shift") {
      setPersonalDepartment(command.department);
      setPersonalShift(command.shift);
      if (copyPreviousShiftSafe({ department: command.department, shift: command.shift })) {
        const departmentLabel = PERSONNEL_DEPARTMENTS[command.department]?.label || command.department;
        setPersonnelVoiceStatus(`Vorherige Schicht übernommen: ${departmentLabel} · ${getPersonnelShiftLabel(command.shift)}`);
      }
      return;
    }

    if (command.type === "copy-day-missing-date") {
      setPersonnelVoiceStatus("Der Kopierbefehl wurde erkannt, aber das Quelldatum fehlt oder war nicht eindeutig.");
      return;
    }

    if (command.type === "copy-day") {
      if (copyWholePersonalDay(command.sourceDate)) {
        setPersonnelVoiceStatus(`Tag kopiert: ${command.sourceDate} → ${personalDate}`);
      }
      return;
    }

    if (command.type === "select-shift") {
      setPersonalDepartment(command.department);
      setPersonalShift(command.shift);
      const departmentLabel = PERSONNEL_DEPARTMENTS[command.department]?.label || command.department;
      setPersonnelVoiceStatus(`Geöffnet: ${departmentLabel} · ${getPersonnelShiftLabel(command.shift)}`);
      return;
    }

    if (command.type === "suggestion") {
      setPersonalDepartment(command.department);
      if (!await applyPersonnelSuggestions({ department: command.department, shift: command.shift })) {
        setPersonnelVoiceStatus("KI-Vorschlag konnte nicht erstellt werden.");
        return;
      }
      const departmentLabel = PERSONNEL_DEPARTMENTS[command.department]?.label || command.department;
      setPersonnelVoiceStatus(`KI-Vorschlag erstellt: ${departmentLabel} · ${getPersonnelShiftLabel(command.shift)}`);
      return;
    }

    if (command.type === "group-status") {
      const sourcePlan = personalPlan[getPersonalKey(personalDate, personalShift, command.source.department)] || {};
      const names = [...new Set(sourcePlan[command.source.sectionName] || [])];
      if (!names.length) {
        setPersonnelVoiceStatus(`${command.source.label} ist in dieser Schicht nicht besetzt.`);
        return;
      }
      const appliedNames = names.filter((name) => setEmployeeToSection(
        name,
        command.destination.sectionName,
        personalShift,
        command.source.department
      ));
      setPersonnelVoiceStatus(
        `${command.source.label}: ${appliedNames.length} Personen → ${command.destination.label}`
      );
      return;
    }

    const applied = [];
    command.assignments.forEach(({ name, target }) => {
      if (setEmployeeToSection(name, target.sectionName, personalShift, target.department)) {
        applied.push(`${name} → ${target.label}`);
      }
    });
    setPersonnelVoiceStatus(applied.length
      ? `Eingeteilt: ${applied.join(" · ")}`
      : `Keine Änderung: „${transcript.trim()}“`);
  };

  const togglePersonnelVoiceAssignment = () => {
    if (personnelVoiceRecognition.current) {
      personnelVoiceRecognition.current.stop();
      personnelVoiceRecognition.current = null;
      setPersonnelVoiceListening(false);
      setPersonnelVoiceStatus("Spracheingabe beendet");
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      window.alert("Die Spracheingabe wird von diesem Browser nicht unterstützt. Bitte Chrome oder Edge verwenden.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "de-DE";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 5;
    recognition.onstart = () => {
      setPersonnelVoiceListening(true);
      setPersonnelVoiceStatus(`Mikrofon aktiv · ${getPersonnelShiftLabel(personalShift)}`);
    };
    recognition.onresult = (event) => {
      const finalParts = [];
      const interimParts = [];
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const spokenText = result[0]?.transcript?.trim();
        if (!spokenText) continue;
        if (result.isFinal) {
          const alternatives = Array.from(result)
            .map((alternative) => {
              const transcript = alternative.transcript?.trim();
              return transcript ? { transcript, command: interpretPersonnelVoiceCommand(transcript) } : null;
            })
            .filter(Boolean)
            .sort((a, b) => (b.command?.confidence || 0) - (a.command?.confidence || 0));
          finalParts.push(alternatives[0] || { transcript: spokenText, command: null });
        }
        else interimParts.push(spokenText);
      }
      if (interimParts.length) setPersonnelVoiceStatus(`Gehört: ${interimParts.join(" ")}`);
      finalParts.forEach((entry) => applyPersonnelVoiceCommand(entry.transcript, entry.command));
    };
    recognition.onerror = (event) => {
      const denied = event.error === "not-allowed" || event.error === "service-not-allowed";
      setPersonnelVoiceStatus(denied ? "Mikrofonzugriff wurde nicht freigegeben" : "Spracheingabe konnte nicht fortgesetzt werden");
      setPersonnelVoiceListening(false);
      personnelVoiceRecognition.current = null;
    };
    recognition.onend = () => {
      setPersonnelVoiceListening(false);
      if (personnelVoiceRecognition.current === recognition) personnelVoiceRecognition.current = null;
    };
    personnelVoiceRecognition.current = recognition;
    recognition.start();
  };

  const selectPersonnelEmployee = (employeeName, department = personalDepartment) => {
    if (department !== personalDepartment) setPersonalDepartment(department);
    setSelectedPersonnelEmployee((current) => current === employeeName ? null : employeeName);
  };

  const assignSelectedPersonnelEmployee = async (sectionName) => {
    if (!selectedPersonnelEmployee) return;
    if (await movePersonnelEmployeeManually(selectedPersonnelEmployee, sectionName)) {
      setSelectedPersonnelEmployee((current) => current === selectedPersonnelEmployee ? null : current);
    }
  };

  const moveOverviewEmployee = async (draggedEmployee, targetDepartment, sectionName) => {
    if (!draggedEmployee?.name || !draggedEmployee?.department) return false;
    const destinationDepartment = targetDepartment || draggedEmployee.department;
    const moved = await movePersonnelEmployeeManually(
      draggedEmployee.name, sectionName, personalShift, destinationDepartment, draggedEmployee.department
    );
    if (moved) {
      setPersonalDepartment(destinationDepartment);
      setSelectedPersonnelEmployee(null);
    }
    return moved;
  };

  const reorderEmployeeInSection = (draggedEmployee, targetName, department, sectionName) => {
    if (!draggedEmployee?.name || draggedEmployee.department !== department || draggedEmployee.name === targetName) return false;
    if (MANUAL_LEAVE_STATUSES.has(draggedEmployee.status)) return false;
    const key = getPersonalKey(personalDate, personalShift, department);
    const names = personalPlan[key]?.[sectionName] || [];
    if (!names.includes(draggedEmployee.name) || !names.includes(targetName)) return false;

    setPersonalPlan((prev) => {
      const current = prev[key] || {};
      const reordered = [...(current[sectionName] || [])].filter((name) => name !== draggedEmployee.name);
      const targetIndex = reordered.indexOf(targetName);
      reordered.splice(targetIndex < 0 ? reordered.length : targetIndex, 0, draggedEmployee.name);
      return { ...prev, [key]: { ...current, [sectionName]: reordered } };
    });
    return true;
  };

  const reorderPlanningEmployee = (draggedName, targetName, sectionName) => reorderEmployeeInSection(
    { name: draggedName, department: personalDepartment },
    targetName,
    personalDepartment,
    sectionName
  );

  const getSectionTarget = (section) => {
    const minimum = section.priority === "must" ? 1 : 0;
    if (section.target.flexible && minimum === 0) return null;
    const strengthTargets = section.targetsByStrength?.[getPersonnelDayStrength()];
    const shiftTarget = strengthTargets && Object.prototype.hasOwnProperty.call(strengthTargets, personalShift)
      ? strengthTargets[personalShift]
      : section.target?.[personalShift];
    if (shiftTarget === null || shiftTarget === "") return minimum || null;
    return Math.max(minimum, Number(shiftTarget ?? section.target?.default ?? 0));
  };

  const getSectionColor = (section) => {
    const target = getSectionTarget(section);
    if (target === null) return "border-slate-300 bg-slate-50";

    const actual = getEmployeesInSection(section.name).length;
    if (section.priority === "must" && actual < 1) return "border-red-500 bg-red-50";
    if (actual < target) return "border-yellow-400 bg-yellow-50";
    if (actual > target) return "border-red-400 bg-red-50";
    return "border-green-300 bg-green-50";
  };

  const getSortedEmployees = (list) =>
    [...list].sort((a, b) => String(a.name).localeCompare(String(b.name), "de", { numeric: true }));

  const getUnassignedEmployees = () => {
    const plan = getCurrentPersonalPlan();
    const start12Names = personalDepartment === "waescherei"
      ? personalPlan[getPersonalKey(personalDate, "07-12", "waescherei")]?.start12 || []
      : [];
    const assignedNames = new Set([
      ...currentSections().flatMap((section) => plan[section.name] || []),
      ...(plan.waescherei || []),
      ...(plan.putzerei || []),
    ]);
    const unavailableNames = new Set([
      ...(plan.urlaub || []),
      ...(plan.za || []),
      ...(plan.krank || []),
      ...(plan.sonstiges || []),
      ...(personalShift === "07-12" ? start12Names : []),
      ...(personalShift === "07-12" ? [] : plan.end12 || []),
      ...(personalShift === "15-schluss" ? plan.end15 || [] : []),
    ]);
    return getSortedEmployees(
      currentEmployees().filter((employee) => (
        !assignedNames.has(employee.name) && !unavailableNames.has(employee.name)
      ))
    );
  };

  const getEmployeeAssignmentStats = (employeeName) => {
    const counts = {};
    Object.entries(personalPlan)
      .filter(([key]) => key.startsWith(`${personalDepartment}_`))
      .forEach(([, plan]) => {
        currentSections().forEach((section) => {
          if ((plan?.[section.name] || []).includes(employeeName)) {
            counts[section.name] = (counts[section.name] || 0) + 1;
          }
        });
      });

    return Object.entries(counts)
      .map(([section, count]) => ({ section, count }))
      .sort((a, b) => b.count - a.count || a.section.localeCompare(b.section, "de"));
  };

  const openPersonnelEmployeeEditor = (employeeName = null) => {
    const employee = employeeName ? currentBaseEmployees().find((entry) => entry.name === employeeName) : null;
    setEditingEmployeeName(employee?.name || null);
    setEmployeeForm(employee ? {
      name: employee.name,
      hours: employee.hours ?? "",
      maxWorkDaysPerWeek: employee.maxWorkDaysPerWeek ?? "",
      preferredWorkplace1: employee.preferredWorkplace1 || "",
      preferredWorkplace2: employee.preferredWorkplace2 || "",
      noGoWorkplace1: employee.noGoWorkplace1 || "",
      noGoWorkplace2: employee.noGoWorkplace2 || "",
      regularDays: Array.isArray(employee.regularDays) ? employee.regularDays : [1, 2, 3, 4, 5],
      regularShifts: Array.isArray(employee.regularShifts) ? employee.regularShifts : PERSONNEL_SHIFTS.map((shift) => shift.key),
    } : {
      ...EMPTY_EMPLOYEE_FORM,
      regularDays: [...EMPTY_EMPLOYEE_FORM.regularDays],
      regularShifts: [...EMPTY_EMPLOYEE_FORM.regularShifts],
    });
    setPersonnelEmployeeModal(true);
  };

  const resetPersonnelEmployeeForm = () => {
    setEditingEmployeeName(null);
    setEmployeeForm({
      ...EMPTY_EMPLOYEE_FORM,
      regularDays: [...EMPTY_EMPLOYEE_FORM.regularDays],
      regularShifts: [...EMPTY_EMPLOYEE_FORM.regularShifts],
    });
  };

  const savePersonnelEmployee = () => {
    const name = employeeForm.name.trim();
    const hoursText = String(employeeForm.hours ?? "").trim();
    const hours = hoursText === "" ? "" : Number(hoursText);
    const maxWorkDaysText = String(employeeForm.maxWorkDaysPerWeek ?? "").trim();
    const maxWorkDaysPerWeek = maxWorkDaysText === "" ? "" : Number(maxWorkDaysText);

    if (!name) {
      window.alert("Bitte Namen eingeben.");
      return;
    }
    if (hoursText !== "" && Number.isNaN(hours)) {
      window.alert("Wochenstunden bitte als Zahl eingeben.");
      return;
    }
    if (maxWorkDaysText !== "" && (!Number.isInteger(maxWorkDaysPerWeek) || maxWorkDaysPerWeek < 1 || maxWorkDaysPerWeek > 7)) {
      window.alert("Maximale Arbeitstage bitte als ganze Zahl zwischen 1 und 7 eingeben.");
      return;
    }
    if (employeeForm.preferredWorkplace1 && employeeForm.preferredWorkplace1 === employeeForm.preferredWorkplace2) {
      window.alert("Bitte zwei unterschiedliche Prioritäten auswählen.");
      return;
    }
    if (employeeForm.noGoWorkplace1 && employeeForm.noGoWorkplace1 === employeeForm.noGoWorkplace2) {
      window.alert("Bitte zwei unterschiedliche No-Go-Arbeitsplätze auswählen.");
      return;
    }
    const priorities = [employeeForm.preferredWorkplace1, employeeForm.preferredWorkplace2].filter(Boolean);
    const noGoWorkplaces = [employeeForm.noGoWorkplace1, employeeForm.noGoWorkplace2].filter(Boolean);
    if (priorities.some((workplace) => noGoWorkplaces.includes(workplace))) {
      window.alert("Eine Priorität kann nicht gleichzeitig als No-Go festgelegt werden.");
      return;
    }
    if (!employeeForm.regularDays.length) {
      window.alert("Bitte mindestens einen Stamm-Arbeitstag auswählen.");
      return;
    }
    if (!employeeForm.regularShifts.length) {
      window.alert("Bitte mindestens eine Stamm-Schicht auswählen.");
      return;
    }
    if (currentBaseEmployees().some((employee) => employee.name.toLowerCase() === name.toLowerCase() && employee.name !== editingEmployeeName)) {
      window.alert("Dieser Mitarbeiter existiert bereits.");
      return;
    }

    const savedEmployee = normalizePersonnelEmployee({
      name,
      hours,
      maxWorkDaysPerWeek,
      preferredWorkplace1: employeeForm.preferredWorkplace1,
      preferredWorkplace2: employeeForm.preferredWorkplace2,
      noGoWorkplace1: employeeForm.noGoWorkplace1,
      noGoWorkplace2: employeeForm.noGoWorkplace2,
      regularDays: [...employeeForm.regularDays].sort(),
      regularShifts: [...employeeForm.regularShifts],
    });

    setPersonnelEmployeesByDept((prev) => {
      const existing = prev[personalDepartment] || [];
      const next = editingEmployeeName
        ? existing.map((employee) => employee.name === editingEmployeeName ? savedEmployee : employee)
        : [...existing, savedEmployee];
      return { ...prev, [personalDepartment]: getSortedEmployees(next) };
    });
    forgetRemovedLeaveEmployee({ department: personalDepartment, employee_name: name });

    if (editingEmployeeName) {
      if (editingEmployeeName !== name) {
        setPersonnelSectionsByDept((prev) => Object.fromEntries(
          Object.entries(prev).map(([department, sections]) => [
            department,
            (sections || []).map((section) => ({
              ...section,
              allowedEmployeeNames: (section.allowedEmployeeNames || []).map((allowedName) => (
                allowedName === editingEmployeeName ? name : allowedName
              )),
            })),
          ])
        ));
      }
      setPersonalPlan((prev) => {
        const next = {};
        Object.entries(prev).forEach(([key, plan]) => {
          next[key] = {};
          Object.entries(plan || {}).forEach(([section, names]) => {
            const renamedNames = (names || []).map((assignedName) => assignedName === editingEmployeeName ? name : assignedName);
            next[key][section] = renamedNames;
          });
        });
        return next;
      });

      if (editingEmployeeName !== name) {
        setEmployeeStatus((prev) => {
          const next = { ...prev };
          const oldKey = `${personalDepartment}_${editingEmployeeName}`;
          const newKey = `${personalDepartment}_${name}`;
          if (Object.prototype.hasOwnProperty.call(next, oldKey)) next[newKey] = next[oldKey];
          delete next[oldKey];
          return next;
        });
      }
    }

    resetPersonnelEmployeeForm();
  };

  const openPersonnelDepartmentEditor = () => {
    setDepartmentDraft(currentSections().map((section) => ({
      id: section.id,
      name: section.name,
      startTime: section.startTime || "",
      priority: normalizePersonnelSectionPriority(section.priority),
      restrictedEmployees: Boolean(section.restrictedEmployees),
      allowedEmployeeNames: [...(section.allowedEmployeeNames || [])],
      targetsByStrength: Object.fromEntries(PERSONNEL_DAY_STRENGTHS.map((strength) => [
        strength.key,
        Object.fromEntries(PERSONNEL_SHIFTS.map((shift) => [
          shift.key,
          section.targetsByStrength?.[strength.key]?.[shift.key] ?? section.target?.[shift.key] ?? "",
        ])),
      ])),
    })));
    setPersonnelNoteDraft(
      personnelFloorPlanNotes
        .filter((note) => note.department === personalDepartment)
        .map((note) => ({ ...note }))
    );
    setPersonnelDepartmentModal(true);
  };

  const savePersonnelDepartments = () => {
    const cleaned = departmentDraft.map((section) => {
      const targetsByStrength = Object.fromEntries(PERSONNEL_DAY_STRENGTHS.map((strength) => [
        strength.key,
        Object.fromEntries(PERSONNEL_SHIFTS.map((shift) => {
          const rawValue = section.targetsByStrength?.[strength.key]?.[shift.key];
          return [shift.key, rawValue === "" || rawValue === null ? null : Number(rawValue)];
        })),
      ]));

      return {
        id: section.id,
        name: section.name.trim(),
        startTime: String(section.startTime || "").trim(),
        priority: normalizePersonnelSectionPriority(section.priority),
        restrictedEmployees: Boolean(section.restrictedEmployees),
        allowedEmployeeNames: [...new Set((section.allowedEmployeeNames || []).map((name) => String(name || "").trim()).filter(Boolean))],
        target: { ...targetsByStrength.mittel },
        targetsByStrength,
      };
    });

    if (!cleaned.length) {
      window.alert("Mindestens eine Abteilung muss bestehen bleiben.");
      return;
    }
    if (cleaned.some((section) => !section.name)) {
      window.alert("Jede Abteilung benötigt einen Namen.");
      return;
    }
    if (new Set(cleaned.map((section) => section.name.toLowerCase())).size !== cleaned.length) {
      window.alert("Jeder Abteilungsname darf nur einmal vorkommen.");
      return;
    }
    if (cleaned.some((section) => Object.values(section.targetsByStrength).some((targets) =>
      Object.values(targets).some((value) => value !== null && (!Number.isFinite(value) || value < 0))
    ))) {
      window.alert("Soll-Personen bitte als positive Zahl oder 0 eingeben.");
      return;
    }
    if (cleaned.some((section) => section.restrictedEmployees && !section.allowedEmployeeNames.length)) {
      window.alert("Bei einer beschränkten Abteilung muss mindestens eine zugelassene Person ausgewählt sein.");
      return;
    }

    const oldSections = currentSections();
    const renames = oldSections
      .map((section) => ({
        oldName: section.name,
        newName: cleaned.find((entry) => entry.id === section.id)?.name || section.name,
        exists: cleaned.some((entry) => entry.id === section.id),
      }))
      .filter(({ exists }) => exists)
      .filter(({ oldName, newName }) => oldName !== newName);
    const deletedNames = oldSections
      .filter((section) => !cleaned.some((entry) => entry.id === section.id))
      .map((section) => section.name);

    setPersonnelSectionsByDept((prev) => ({ ...prev, [personalDepartment]: cleaned }));
    setPersonnelFloorPlanNotes((prev) => normalizePersonnelFloorPlanNotes([
      ...prev.filter((note) => note.department !== personalDepartment),
      ...personnelNoteDraft.map((note) => ({ ...note, department: personalDepartment })),
    ]));

    setPersonalPlan((prev) => {
      const next = {};
      Object.entries(prev).forEach(([key, plan]) => {
        if (!key.startsWith(`${personalDepartment}_`)) {
          next[key] = plan;
          return;
        }
        const nextPlan = { ...(plan || {}) };
        renames.forEach(({ oldName, newName }) => {
          const oldNames = Array.isArray(nextPlan[oldName]) ? nextPlan[oldName] : [];
          const newNames = Array.isArray(nextPlan[newName]) ? nextPlan[newName] : [];
          nextPlan[newName] = [...new Set([...newNames, ...oldNames])];
          delete nextPlan[oldName];
        });
        deletedNames.forEach((deletedName) => delete nextPlan[deletedName]);
        next[key] = nextPlan;
      });
      return next;
    });

    if (renames.length || deletedNames.length) {
      setPersonnelEmployeesByDept((prev) => ({
        ...prev,
        [personalDepartment]: (prev[personalDepartment] || []).map((employee) => {
          const preferred1 = renames.find((rename) => rename.oldName === employee.preferredWorkplace1)?.newName || employee.preferredWorkplace1;
          const preferred2 = renames.find((rename) => rename.oldName === employee.preferredWorkplace2)?.newName || employee.preferredWorkplace2;
          const noGo1 = renames.find((rename) => rename.oldName === employee.noGoWorkplace1)?.newName || employee.noGoWorkplace1;
          const noGo2 = renames.find((rename) => rename.oldName === employee.noGoWorkplace2)?.newName || employee.noGoWorkplace2;
          return {
            ...employee,
            preferredWorkplace1: deletedNames.includes(preferred1) ? "" : preferred1,
            preferredWorkplace2: deletedNames.includes(preferred2) ? "" : preferred2,
            noGoWorkplace1: deletedNames.includes(noGo1) ? "" : noGo1,
            noGoWorkplace2: deletedNames.includes(noGo2) ? "" : noGo2,
          };
        }),
      }));

      setPersonnelFloorPlanZones((prev) => {
        const renamedZones = prev
          .filter((zone) => !(zone.department === personalDepartment && deletedNames.includes(zone.section)))
          .map((zone) => {
            if (zone.department !== personalDepartment) return zone;
            const renamed = renames.find((entry) => entry.oldName === zone.section);
            return renamed ? { ...zone, section: renamed.newName } : zone;
          });
        return normalizePersonnelFloorPlanZones(renamedZones);
      });
    }

    setPersonnelDepartmentModal(false);
  };

  const copyWholePersonalDay = (sourceDateValue = copyPersonalDate) => {
    const sourceDate = typeof sourceDateValue === "string" ? sourceDateValue : copyPersonalDate;
    if (!sourceDate) {
      window.alert("Bitte Kopierdatum auswählen.");
      return false;
    }
    if (sourceDate === personalDate) {
      window.alert("Quelltag und Zieltag sind identisch. Bitte zwei unterschiedliche Tage auswählen.");
      return false;
    }

    const sourceDepartments = Object.entries(PERSONNEL_DEPARTMENTS)
      .map(([department, config]) => {
        const plans = Object.fromEntries(PERSONNEL_SHIFTS.map((shift) => [
          shift.key,
          personalPlan[getPersonalKey(sourceDate, shift.key, department)],
        ]));
        return { department, label: config.label, plans };
      })
      .filter(({ plans }) => PERSONNEL_SHIFTS.some((shift) => plans[shift.key]));

    if (!sourceDepartments.length) {
      window.alert(`Für ${sourceDate} wurde keine Einteilung gefunden.`);
      return false;
    }

    const copiedLabels = sourceDepartments.map(({ label }) => label).join(" und ");
    const copiedNames = new Set(sourceDepartments.flatMap(({ department, plans }) =>
      Object.values(plans).flatMap((plan) =>
        sectionsForDepartment(department).flatMap((section) => plan?.[section.name] || [])
      )
    ));
    const overages = getAllPersonnelEmployees()
      .filter((employee) => copiedNames.has(employee.name))
      .map((employee) => getEmployeeWeeklyDayOverage(employee))
      .filter(Boolean);
    const weeklyWarning = overages.length
      ? `\n\nWochenlimit wird überschritten!\n${overages.map(formatWeeklyDayOverage).join("\n")}\n\nTrotzdem kopieren?`
      : "";
    if (!window.confirm(
      `Kompletten Tag vom ${sourceDate} auf ${personalDate} kopieren? Für ${copiedLabels} werden alle drei Zielschichten ersetzt.`
      + weeklyWarning
    )) return false;
    setCopyPersonalDate(sourceDate);

    setPersonalPlan((prev) => {
      const next = { ...prev };

      sourceDepartments.forEach(({ department, plans }) => {
        PERSONNEL_SHIFTS.forEach((shift) => {
          const targetKey = getPersonalKey(personalDate, shift.key, department);
          next[targetKey] = plans[shift.key]
            ? JSON.parse(JSON.stringify(plans[shift.key]))
            : {};
        });
      });

      return next;
    });

    setPersonnelDayStrengthByDate((prev) => {
      const next = { ...prev };
      sourceDepartments.forEach(({ department }) => {
        const sourceStrengthKey = `${department}_${sourceDate}`;
        const targetStrengthKey = `${department}_${personalDate}`;
        next[targetStrengthKey] = prev[sourceStrengthKey] || "mittel";
      });
      return next;
    });

    window.setTimeout(() => {
      window.alert(`Der Tag wurde für ${copiedLabels} mit allen drei Schichten kopiert.`);
    }, 0);
    return true;
  };

  const addPersonnelEmployee = () => {
    const name = newEmployeeName.trim();
    const hoursText = newEmployeeHours.trim();

    if (!name) {
      window.alert("Bitte Namen eingeben.");
      return;
    }

    if (currentEmployees().some((e) => e.name.toLowerCase() === name.toLowerCase())) {
      window.alert("Dieser Mitarbeiter existiert bereits.");
      return;
    }

    const hours = hoursText === "" ? "" : Number(hoursText);
    if (hoursText !== "" && Number.isNaN(hours)) {
      window.alert("Wochenstunden bitte als Zahl eingeben.");
      return;
    }

    setPersonnelEmployeesByDept((prev) => ({
      ...prev,
      [personalDepartment]: [...(prev[personalDepartment] || []), { name, hours }].sort((a, b) =>
        String(a.name).localeCompare(String(b.name), "de", { numeric: true })
      ),
    }));
    forgetRemovedLeaveEmployee({ department: personalDepartment, employee_name: name });

    setNewEmployeeName("");
    setNewEmployeeHours("");
  };

  const editPersonnelEmployee = (oldName) => {
    const emp = currentEmployees().find((e) => e.name === oldName);
    if (!emp) return;

    const nextName = window.prompt("Name bearbeiten:", emp.name);
    if (nextName === null) return;

    const cleanName = nextName.trim();
    if (!cleanName) {
      window.alert("Name darf nicht leer sein.");
      return;
    }

    if (cleanName !== oldName && currentEmployees().some((e) => e.name.toLowerCase() === cleanName.toLowerCase())) {
      window.alert("Dieser Name existiert bereits.");
      return;
    }

    const nextHoursText = window.prompt("Wochenstunden bearbeiten:", emp.hours ?? "");
    if (nextHoursText === null) return;

    const hoursClean = String(nextHoursText).trim();
    const nextHours = hoursClean === "" ? "" : Number(hoursClean);

    if (hoursClean !== "" && Number.isNaN(nextHours)) {
      window.alert("Wochenstunden bitte als Zahl eingeben.");
      return;
    }

    setPersonnelEmployeesByDept((prev) => ({
      ...prev,
      [personalDepartment]: (prev[personalDepartment] || [])
        .map((e) => (e.name === oldName ? { name: cleanName, hours: nextHours } : e))
        .sort((a, b) => String(a.name).localeCompare(String(b.name), "de", { numeric: true })),
    }));

    setPersonalPlan((prev) => {
      const next = {};
      Object.entries(prev).forEach(([key, plan]) => {
        next[key] = {};
        Object.entries(plan || {}).forEach(([section, names]) => {
          next[key][section] = (names || []).map((name) => (name === oldName ? cleanName : name));
        });
      });
      return next;
    });

    setEmployeeStatus((prev) => {
      const next = { ...prev };
      const oldStatusKey = `${personalDepartment}_${oldName}`;
      const newStatusKey = `${personalDepartment}_${cleanName}`;
      if (Object.prototype.hasOwnProperty.call(next, oldStatusKey)) {
        next[newStatusKey] = next[oldStatusKey];
        delete next[oldStatusKey];
      }
      return next;
    });
  };

  const forgetRemovedLeaveEmployee = ({ department, employee_name }) => {
    setRemovedLeaveEmployees((prev) => prev.some((row) => row.department === department && row.employee_name === employee_name)
      ? prev.filter((row) => row.department !== department || row.employee_name !== employee_name)
      : prev);
  };

  const deletePersonnelEmployee = (name) => {
    if (!window.confirm(`${name} wirklich löschen?`)) return;

    setRemovedLeaveEmployees((prev) => normalizeRemovedLeaveEmployees([
      ...prev, { department: personalDepartment, employee_name: name },
    ]));
    setPersonnelEmployeesByDept((prev) => ({
      ...prev,
      [personalDepartment]: (prev[personalDepartment] || []).filter((e) => e.name !== name),
    }));

    setPersonnelSectionsByDept((prev) => Object.fromEntries(
      Object.entries(prev).map(([department, sections]) => [
        department,
        (sections || []).map((section) => ({
          ...section,
          allowedEmployeeNames: (section.allowedEmployeeNames || []).filter((allowedName) => allowedName !== name),
        })),
      ])
    ));

    setPersonalPlan((prev) => {
      const next = {};
      Object.entries(prev).forEach(([key, plan]) => {
        next[key] = {};
        Object.entries(plan || {}).forEach(([section, names]) => {
          next[key][section] = (names || []).filter((n) => n !== name);
        });
      });
      return next;
    });

    setEmployeeStatus((prev) => {
      const next = { ...prev };
      delete next[`${personalDepartment}_${name}`];
      return next;
    });
  };

  const exchangeEmployeeDepartment = () => {
    if (!exchangeEmployeeName) {
      window.alert("Bitte Mitarbeiter auswählen.");
      return;
    }

    if (!exchangeTargetDept || exchangeTargetDept === personalDepartment) {
      window.alert("Bitte andere Abteilung auswählen.");
      return;
    }

    const emp = currentEmployees().find((e) => e.name === exchangeEmployeeName);
    if (!emp) return;

    if (!window.confirm(`${emp.name} zu ${PERSONNEL_DEPARTMENTS[exchangeTargetDept].label} verschieben?`)) return;

    setPersonnelEmployeesByDept((prev) => {
      const sourceList = (prev[personalDepartment] || []).filter((e) => e.name !== emp.name);
      const targetListRaw = prev[exchangeTargetDept] || PERSONNEL_DEPARTMENTS[exchangeTargetDept].employees;
      const alreadyThere = targetListRaw.some((e) => e.name.toLowerCase() === emp.name.toLowerCase());
      const targetList = alreadyThere ? targetListRaw : [...targetListRaw, emp];

      return {
        ...prev,
        [personalDepartment]: sourceList.sort((a, b) => String(a.name).localeCompare(String(b.name), "de", { numeric: true })),
        [exchangeTargetDept]: targetList.sort((a, b) => String(a.name).localeCompare(String(b.name), "de", { numeric: true })),
      };
    });

    setPersonalPlan((prev) => {
      const next = {};
      Object.entries(prev).forEach(([key, plan]) => {
        next[key] = {};
        Object.entries(plan || {}).forEach(([section, names]) => {
          next[key][section] = (names || []).filter((n) => n !== emp.name);
        });
      });
      return next;
    });

    setExchangeEmployeeName("");
  };

  
  const allPlanningZones = (department = personalDepartment) => [
    ...sectionsForDepartment(department).map((section) => section.name),
    "start12",
    "end12",
    "end15",
    "end18",
    "urlaub",
    "za",
    "krank",
    "sonstiges",
    "waescherei",
    "putzerei",
  ];

  const applyPersonnelSuggestions = async (options = {}) => {
    if (useLeaveInPlanning && selectedLeave.state !== "ready") {
      window.alert("Die Urlaubsliste konnte für diesen Tag noch nicht geladen werden. Bitte erneut versuchen.");
      return null;
    }
    if (!useLeaveInPlanning) {
      const { data: leaveRequired, error } = await supabase.rpc("personnel_leave_planning_required");
      if (leaveRequired) {
        window.alert("Für den KI-Vorschlag bitte mit einem für die Urlaubsliste freigegebenen Konto anmelden.");
        return null;
      }
      if (error && error.code !== "PGRST202") {
        window.alert("Die Freigabe für den KI-Vorschlag konnte nicht geprüft werden. Bitte erneut versuchen.");
        return null;
      }
    }
    const targetDepartment = typeof options === "string" ? options : options?.department || personalDepartment;
    const targetShift = options?.shift || personalShift;
    const targetSections = sectionsForDepartment(targetDepartment);
    const targetEmployees = employeesForDepartment(targetDepartment, targetShift);
    const targetWeekday = new Date(`${personalDate}T12:00:00`).getDay();
    const currentKey = getPersonalKey(personalDate, targetShift, targetDepartment);
    const currentPlan = personalPlan[currentKey] || {};
    const start12Names = targetDepartment === "waescherei"
      ? personalPlan[getPersonalKey(personalDate, "07-12", "waescherei")]?.start12 || []
      : [];

    const nextPlan = {
      ...(targetDepartment === "waescherei" && targetShift === "07-12" ? { start12: [...start12Names] } : {}),
      end12: [...(currentPlan.end12 || [])],
      end15: [...(currentPlan.end15 || [])],
      end18: [...(currentPlan.end18 || [])],
      urlaub: [...(currentPlan.urlaub || [])],
      za: [...(currentPlan.za || [])],
      krank: [...(currentPlan.krank || [])],
      sonstiges: [...(currentPlan.sonstiges || [])],
      waescherei: [...(currentPlan.waescherei || [])],
      putzerei: [...(currentPlan.putzerei || [])],
    };

    targetSections.forEach((section) => {
      nextPlan[section.name] = [];
    });

    const unavailable = new Set([
      ...(targetShift === "07-12" ? [] : nextPlan.end12),
      ...(targetShift === "15-schluss" ? nextPlan.end15 : []),
      ...nextPlan.urlaub,
      ...nextPlan.za,
      ...nextPlan.krank,
      ...nextPlan.sonstiges,
      ...nextPlan.waescherei,
      ...nextPlan.putzerei,
      ...(targetDepartment === "waescherei" && targetShift === "07-12" ? start12Names : []),
    ]);

    const historyPlans = Object.entries(personalPlan)
      .filter(([key]) => key.startsWith(`${targetDepartment}_`) && key !== currentKey)
      .map(([, plan]) => plan || {});

    const historyByEmployee = {};
    targetEmployees.forEach((employee) => {
      const sectionCounts = {};
      targetSections.forEach((section) => {
        sectionCounts[section.name] = historyPlans.reduce(
          (count, plan) => count + ((plan[section.name] || []).includes(employee.name) ? 1 : 0),
          0
        );
      });
      const mostAssigned = Object.entries(sectionCounts)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "de"))[0];
      historyByEmployee[employee.name] = {
        sectionCounts,
        mostAssignedSection: mostAssigned?.[1] > 0 ? mostAssigned[0] : "",
      };
    });

    const assigned = new Set(unavailable);
    const priorityRanks = Object.fromEntries(PERSONNEL_SECTION_PRIORITIES.map((priority) => [priority.key, priority.rank]));
    const prioritizedSections = targetSections
      .map((section, index) => ({ section, index }))
      .sort((a, b) => {
        const rankDifference = priorityRanks[normalizePersonnelSectionPriority(a.section.priority)]
          - priorityRanks[normalizePersonnelSectionPriority(b.section.priority)];
        return rankDifference || a.index - b.index;
      })
      .map(({ section }) => section);

    const eligibleEmployees = targetEmployees
      .filter((emp) => (employeeStatus[`${targetDepartment}_${emp.name}`] || "anwesend") === "anwesend")
      .filter((emp) => !leaveStatusByEmployee.has(leaveIdentity(emp.borrowedFrom || targetDepartment, emp.name)))
      .filter((emp) => {
        const days = Array.isArray(emp.regularDays) ? emp.regularDays : EMPTY_EMPLOYEE_FORM.regularDays;
        const shifts = Array.isArray(emp.regularShifts) ? emp.regularShifts : EMPTY_EMPLOYEE_FORM.regularShifts;
        return days.includes(targetWeekday) && shifts.includes(targetShift);
      })
      .filter((emp) => !unavailable.has(emp.name) && !getEmployeeWeeklyDayOverage(emp));

    const eligibleEmployeesForSection = (section) => eligibleEmployees
      .filter((emp) => !assigned.has(emp.name))
      .filter((emp) => emp.noGoWorkplace1 !== section.name && emp.noGoWorkplace2 !== section.name)
      .filter((emp) => isEmployeeAllowedInSection(emp.name, section));

    const fillSectionTo = (section, desiredCount) => {
      const missingCount = Math.max(0, desiredCount - (nextPlan[section.name] || []).length);
      if (missingCount <= 0) return;
      const candidates = eligibleEmployeesForSection(section)
        .map((emp) => {
          let score = 0;
          const history = historyByEmployee[emp.name];

          if (emp.preferredWorkplace1 === section.name) score += 1000;
          else if (emp.preferredWorkplace1) score -= 120;

          if (emp.preferredWorkplace2 === section.name) score += 600;
          else if (emp.preferredWorkplace2) score -= 40;

          score += (history?.sectionCounts?.[section.name] || 0) * 30;
          if (history?.mostAssignedSection === section.name) score += 180;

          return { emp, score };
        })
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          return String(a.emp.name).localeCompare(String(b.emp.name), "de", { numeric: true });
        });

      candidates.slice(0, missingCount).forEach(({ emp }) => {
        nextPlan[section.name].push(emp.name);
        assigned.add(emp.name);
      });
    };

    const uncoveredSections = prioritizedSections.filter((section) => {
      const target = sectionTargetForDepartment(section, targetDepartment, targetShift);
      return target !== null && target > 0;
    });

    while (uncoveredSections.length) {
      uncoveredSections.sort((a, b) => {
        const candidateDifference = eligibleEmployeesForSection(a).length - eligibleEmployeesForSection(b).length;
        if (candidateDifference) return candidateDifference;
        const restrictionDifference = Number(Boolean(b.restrictedEmployees)) - Number(Boolean(a.restrictedEmployees));
        if (restrictionDifference) return restrictionDifference;
        return prioritizedSections.indexOf(a) - prioritizedSections.indexOf(b);
      });
      fillSectionTo(uncoveredSections.shift(), 1);
    }

    prioritizedSections.forEach((section) => {
      const target = sectionTargetForDepartment(section, targetDepartment, targetShift);
      if (target === null || target <= 0) return;
      fillSectionTo(section, target);
    });

    setPersonalPlan((prev) => ({ ...prev, [currentKey]: nextPlan }));
    return { department: targetDepartment, shift: targetShift };
  };

  const absenceStatsRows = () => {
    const from = personalStatsFrom || new Date().toISOString().slice(0, 10);
    const to = personalStatsTo || from;

    const byDate = {};

    Object.entries(personalPlan)
      .filter(([key]) => key.startsWith(`${personalDepartment}_`))
      .forEach(([key, plan]) => {
        const parts = key.split("_");
        const date = parts[1];

        if (!date || date < from || date > to) return;

        if (!byDate[date]) {
          byDate[date] = {
            date,
            urlaubNames: new Set(),
            zaNames: new Set(),
            krankNames: new Set(),
          };
        }

        (plan?.urlaub || []).forEach((name) => byDate[date].urlaubNames.add(name));
        (plan?.za || []).forEach((name) => byDate[date].zaNames.add(name));
        (plan?.krank || []).forEach((name) => byDate[date].krankNames.add(name));
      });

    return Object.values(byDate)
      .map((row) => ({
        date: row.date,
        urlaub: row.urlaubNames.size,
        za: row.zaNames.size,
        krank: row.krankNames.size,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  };

  const printAbsenceStats = () => {
    const rows = absenceStatsRows();
    const htmlRows = rows.map((r) => `
      <tr>
        <td>${r.date}</td>
        <td>${r.urlaub}</td>
        <td>${r.za}</td>
        <td>${r.krank}</td>
      </tr>
    `).join("");

    const deptLabel = currentDepartmentConfig().label;
    const html = `
      <html>
        <head>
          <title>Personalstatistik</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 22px; color: #111827; }
            h1 { margin: 0 0 8px 0; }
            .meta { margin-bottom: 18px; color: #4b5563; }
            table { width: 100%; border-collapse: collapse; font-size: 13px; }
            th { background: #e5e7eb; text-align: left; }
            th, td { border: 1px solid #cbd5e1; padding: 8px; }
          </style>
        </head>
        <body>
          <h1>Personalstatistik ${deptLabel}</h1>
          <div class="meta">Zeitraum: ${personalStatsFrom} bis ${personalStatsTo}</div>
          <table>
            <thead><tr><th>Datum</th><th>Urlaub</th><th>ZA</th><th>Krank</th></tr></thead>
            <tbody>${htmlRows}</tbody>
          </table>
          <script>window.onload = () => window.print();</script>
        </body>
      </html>
    `;

    const win = window.open("", "_blank");
    if (!win) {
      window.alert("Druckfenster wurde vom Browser blockiert.");
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  };


  const clearPersonalPlanSafe = () => {
    if (!window.confirm("Personalplanung für diese Schicht wirklich leeren?")) return;

    setPersonalPlan((prev) => {
      const next = { ...prev };
      delete next[getPersonalKey()];
      return next;
    });
  };

  const copyPreviousShiftSafe = (options = {}) => {
    const targetDepartment = options?.department || personalDepartment;
    const targetShift = options?.shift || personalShift;
    const idx = PERSONNEL_SHIFTS.findIndex((s) => s.key === targetShift);
    if (idx <= 0) {
      window.alert("Die erste Schicht wird direkt geplant und kann keine vorherige Schicht übernehmen.");
      return false;
    }

    const previousShift = PERSONNEL_SHIFTS[idx - 1].key;
    const sourceKey = getPersonalKey(personalDate, previousShift, targetDepartment);
    const targetKey = getPersonalKey(personalDate, targetShift, targetDepartment);
    if (!personalPlan[sourceKey]) {
      window.alert("Für die vorherige Schicht ist kein Plan vorhanden.");
      return false;
    }

    setPersonalPlan((prev) => {
      const source = prev[sourceKey];
      if (!source) return prev;

      const copiedPlan = Object.fromEntries(
        Object.entries(source)
          .filter(([zone]) => zone !== "start12")
          .map(([zone, names]) => [zone, Array.isArray(names) ? [...new Set(names.filter(Boolean))] : names])
      );
      const workplaceSections = sectionsForDepartment(targetDepartment).map((section) => section.name);
      const workplaceAssignments = new Map();

      workplaceSections.forEach((sectionName) => {
        (copiedPlan[sectionName] || []).forEach((name) => {
          const assignedSections = workplaceAssignments.get(name) || [];
          assignedSections.push(sectionName);
          workplaceAssignments.set(name, assignedSections);
        });
      });

      workplaceAssignments.forEach((assignedSections, employeeName) => {
        if (assignedSections.length < 2) return;

        const employee = [
          ...(personnelEmployeesByDept[targetDepartment] || []),
          ...(personnelEmployeesByDept[targetDepartment === "waescherei" ? "putzerei" : "waescherei"] || []),
        ].find((entry) => entry.name === employeeName);
        const preferredSection = [employee?.preferredWorkplace1, employee?.preferredWorkplace2]
          .find((sectionName) => assignedSections.includes(sectionName));
        const sectionToKeep = preferredSection || assignedSections[assignedSections.length - 1];

        assignedSections.forEach((sectionName) => {
          if (sectionName === sectionToKeep) return;
          copiedPlan[sectionName] = (copiedPlan[sectionName] || []).filter((name) => name !== employeeName);
        });
      });

      const timingBlockedNames = new Set(copiedPlan.end12 || []);
      if (targetShift === "15-schluss") {
        (copiedPlan.end15 || []).forEach((name) => timingBlockedNames.add(name));
      }
      if (timingBlockedNames.size) {
        workplaceSections.forEach((sectionName) => {
          copiedPlan[sectionName] = (copiedPlan[sectionName] || []).filter((name) => !timingBlockedNames.has(name));
        });
        copiedPlan.waescherei = (copiedPlan.waescherei || []).filter((name) => !timingBlockedNames.has(name));
        copiedPlan.putzerei = (copiedPlan.putzerei || []).filter((name) => !timingBlockedNames.has(name));
      }

      return { ...prev, [targetKey]: copiedPlan };
    });
    return true;
  };

  const printPersonalPlanSafe = () => {
    const plan = getCurrentPersonalPlan();
    const shiftLabel = getPersonnelShiftLabel(personalShift);

    const rows = currentSections().map((section) => {
      const names = plan[section.name] || [];
      const target = getSectionTarget(section);
      return `<tr><td>${section.name}</td><td>${target === null ? "bei Bedarf" : target}</td><td>${names.join(", ")}</td></tr>`;
    }).join("");

    const html = `
      <html>
        <head>
          <title>Personalplanung</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 22px; color: #111827; }
            h1 { margin: 0 0 8px 0; }
            .meta { margin-bottom: 18px; color: #4b5563; }
            table { width: 100%; border-collapse: collapse; font-size: 13px; }
            th { background: #e5e7eb; text-align: left; }
            th, td { border: 1px solid #cbd5e1; padding: 8px; vertical-align: top; }
          </style>
        </head>
        <body>
          <h1>DieTex Personalplanung</h1>
          <div class="meta">Datum: ${personalDate} | Schicht: ${shiftLabel}</div>
          <table>
            <thead><tr><th>Bereich</th><th>Soll</th><th>Mitarbeiter</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <script>window.onload = () => window.print();</script>
        </body>
      </html>
    `;

    const win = window.open("", "_blank");
    if (!win) {
      window.alert("Druckfenster wurde vom Browser blockiert.");
      return;
    }

    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  const exportPersonalPlanImage = async () => {
    const plan = getCurrentPersonalPlan();
    const departmentLabel = currentDepartmentConfig().label;
    const shiftLabel = getPersonnelShiftLabel(personalShift);
    const canvasWidth = 1600;
    const horizontalPadding = 70;
    const contentWidth = canvasWidth - horizontalPadding * 2;
    const titleColumnWidth = 360;
    const targetColumnWidth = 150;
    const namesColumnWidth = contentWidth - titleColumnWidth - targetColumnWidth;
    const lineHeight = 32;

    const sectionGroups = personalDepartment === "waescherei"
      ? [
          { title: "Schmutzwäscheabteilung", names: ["Übernahme", "Waschstraßen", "Waschmaschinen"] },
          { title: "Finishabteilung", names: ["Absortierung", "Mangel 1", "Mangel 2", "Frottee 1", "BM + SPLT"] },
          { title: "Fertigstellung", names: ["Jenway Frottee", "Jenway Kleinteile", "Jenway Großteile", "Expedit", "Poolwäsche"] },
          { title: "Weitere Abteilungen", names: currentSections()
            .filter((section) => !["Übernahme", "Waschstraßen", "Waschmaschinen", "Absortierung", "Mangel 1", "Mangel 2", "Frottee 1", "BM + SPLT", "Jenway Frottee", "Jenway Kleinteile", "Jenway Großteile", "Expedit", "Poolwäsche"].includes(section.name))
            .map((section) => section.name) },
        ]
      : [{ title: "Putzerei", names: currentSections().map((section) => section.name) }];

    const specialZones = [
      { key: "pool", title: "Nicht eingeteilt", names: getUnassignedEmployees().map((employee) => employee.name) },
      ...(personalDepartment === "waescherei" ? [{
        key: "start12",
        title: "Start 12 Uhr",
        names: getVisibleStatusNames("start12", personalPlan[getPersonalKey(personalDate, "07-12", "waescherei")]?.start12 || []),
      }] : []),
      { key: "end12", title: "Ende 12 Uhr", names: getVisibleStatusNames("end12", plan.end12) },
      { key: "end15", title: "Ende 15 Uhr", names: getVisibleStatusNames("end15", plan.end15) },
      { key: "end18", title: "Ende 18 Uhr", names: getVisibleStatusNames("end18", plan.end18) },
      { key: "urlaub", title: "Urlaub", names: plan.urlaub || [] },
      { key: "za", title: "ZA", names: plan.za || [] },
      { key: "krank", title: "Krank", names: plan.krank || [] },
      { key: "sonstiges", title: "Büro/Tour/Sonstiges", names: plan.sonstiges || [] },
      ...(personalDepartment === "waescherei" ? [{ key: "putzerei", title: "Putzerei", names: plan.putzerei || [] }] : []),
      ...(personalDepartment === "putzerei" ? [{ key: "waescherei", title: "Wäscherei", names: plan.waescherei || [] }] : []),
    ].filter(({ key }) => isPersonnelOverviewStatusVisible(key));

    const measureCanvas = document.createElement("canvas");
    const measureContext = measureCanvas.getContext("2d");
    measureContext.font = "700 27px Arial";

    const wrapText = (context, text, maxWidth) => {
      const words = String(text || "").split(/\s+/).filter(Boolean);
      if (!words.length) return ["-"];
      const lines = [];
      let line = "";
      words.forEach((word) => {
        const candidate = line ? `${line} ${word}` : word;
        if (line && context.measureText(candidate).width > maxWidth) {
          lines.push(line);
          line = word;
        } else {
          line = candidate;
        }
      });
      if (line) lines.push(line);
      return lines;
    };

    const imageRows = [];
    sectionGroups.forEach((group) => {
      const sections = group.names
        .map((name) => currentSections().find((section) => section.name === name))
        .filter(Boolean);
      if (!sections.length) return;
      imageRows.push({ type: "group", title: group.title });
      sections.forEach((section) => {
        const names = plan[section.name] || [];
        const target = getSectionTarget(section);
        imageRows.push({
          type: "row",
          title: section.name === "Waschstraßen" ? "Waschstraße" : section.name,
          target: target === null ? "Bedarf" : String(target),
          names,
          state: target === null ? "neutral" : names.length < target ? "under" : names.length > target ? "over" : "optimal",
        });
      });
    });
    imageRows.push({ type: "group", title: "Mitarbeiterstatus" });
    specialZones.forEach((zone) => imageRows.push({ type: "row", title: zone.title, target: "", names: zone.names, state: "neutral" }));

    const rowHeights = imageRows.map((row) => {
      if (row.type === "group") return 66;
      const nameLines = wrapText(measureContext, row.names.join(", "), namesColumnWidth - 48);
      return Math.max(74, nameLines.length * lineHeight + 34);
    });
    const canvasHeight = 210 + rowHeights.reduce((sum, height) => sum + height, 0) + 60;
    const canvas = document.createElement("canvas");
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const context = canvas.getContext("2d");

    context.fillStyle = "#f8fafc";
    context.fillRect(0, 0, canvasWidth, canvasHeight);
    context.fillStyle = "#0f172a";
    context.font = "900 54px Arial";
    context.fillText(`DieTex Personalplanung ${departmentLabel}`, horizontalPadding, 82);
    context.fillStyle = "#475569";
    context.font = "700 28px Arial";
    context.fillText(`Datum: ${personalDate}   |   Schicht: ${shiftLabel}   |   Umsatz: ${PERSONNEL_DAY_STRENGTHS.find((entry) => entry.key === getPersonnelDayStrength())?.label || "Mittel"}`, horizontalPadding, 132);

    let y = 172;
    imageRows.forEach((row, index) => {
      const height = rowHeights[index];
      if (row.type === "group") {
        context.fillStyle = "#1d4ed8";
        context.fillRect(horizontalPadding, y + 8, contentWidth, height - 16);
        context.fillStyle = "#ffffff";
        context.font = "900 30px Arial";
        context.fillText(row.title, horizontalPadding + 24, y + 48);
        y += height;
        return;
      }

      const stateColors = {
        under: "#fef3c7",
        optimal: "#dcfce7",
        over: "#fee2e2",
        neutral: "#ffffff",
      };
      context.fillStyle = stateColors[row.state] || stateColors.neutral;
      context.strokeStyle = "#cbd5e1";
      context.lineWidth = 2;
      context.fillRect(horizontalPadding, y, contentWidth, height - 6);
      context.strokeRect(horizontalPadding, y, contentWidth, height - 6);
      context.beginPath();
      context.moveTo(horizontalPadding + titleColumnWidth, y);
      context.lineTo(horizontalPadding + titleColumnWidth, y + height - 6);
      context.moveTo(horizontalPadding + titleColumnWidth + targetColumnWidth, y);
      context.lineTo(horizontalPadding + titleColumnWidth + targetColumnWidth, y + height - 6);
      context.stroke();

      context.fillStyle = "#0f172a";
      context.font = "900 27px Arial";
      context.fillText(row.title, horizontalPadding + 22, y + 45);
      context.textAlign = "center";
      context.fillText(row.target, horizontalPadding + titleColumnWidth + targetColumnWidth / 2, y + 45);
      context.textAlign = "left";
      context.font = "700 27px Arial";
      wrapText(context, row.names.join(", "), namesColumnWidth - 48).forEach((line, lineIndex) => {
        context.fillText(line, horizontalPadding + titleColumnWidth + targetColumnWidth + 24, y + 42 + lineIndex * lineHeight);
      });
      y += height;
    });

    const fileName = `personalplan-${personalDepartment}-${personalDate}-${personalShift}.png`;
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png", 1));
    if (!blob) {
      window.alert("Die Bilddatei konnte nicht erstellt werden.");
      return;
    }

    const file = new File([blob], fileName, { type: "image/png" });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: `Personalplan ${departmentLabel} ${personalDate}` });
        return;
      } catch (error) {
        if (error?.name === "AbortError") return;
      }
    }

    const imageUrl = URL.createObjectURL(blob);
    const downloadLink = document.createElement("a");
    downloadLink.href = imageUrl;
    downloadLink.download = fileName;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    window.setTimeout(() => URL.revokeObjectURL(imageUrl), 1000);
  };

  const createPersonnelOverviewCanvas = async (shiftKey) => {
    const plans = {
      waescherei: planForDepartment("waescherei", shiftKey),
      putzerei: planForDepartment("putzerei", shiftKey),
    };
    const canvasWidth = 2400;
    const headerHeight = 400;
    const floorHeight = Math.round(canvasWidth * 2274 / 4638);
    const canvas = document.createElement("canvas");
    canvas.width = canvasWidth;
    canvas.height = headerHeight + floorHeight;
    const context = canvas.getContext("2d");
    const shiftLabel = getPersonnelShiftLabel(shiftKey);
    const displayDate = new Date(`${personalDate}T12:00:00`).toLocaleDateString("de-AT", {
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#0f172a";
    context.font = "900 42px Arial";
    context.fillText("DieTex Personalübersicht", 48, 58);
    context.fillText("Wäscherei + Putzerei", 48, 106);
    context.fillStyle = "#475569";
    context.font = "700 27px Arial";
    context.fillText(`${displayDate}   |   ${shiftLabel}`, 48, 150);

    const floorPlanImage = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = personnelFloorPlanUrl;
    });
    context.drawImage(floorPlanImage, 0, headerHeight, canvasWidth, floorHeight);

    const drawTextBox = (text, x, y, options = {}) => {
      const font = options.font || "900 28px Arial";
      const paddingX = options.paddingX ?? 10;
      const paddingY = options.paddingY ?? 7;
      context.font = font;
      const width = context.measureText(text).width + paddingX * 2;
      const height = options.height || 42;
      const left = Math.max(4, Math.min(canvasWidth - width - 4, x));
      context.fillStyle = options.background || "rgba(255,255,255,0.94)";
      context.fillRect(left, y, width, height);
      context.strokeStyle = options.border || "#cbd5e1";
      context.lineWidth = options.lineWidth || 2;
      context.strokeRect(left, y, width, height);
      context.fillStyle = options.color || "#0f172a";
      context.fillText(text, left + paddingX, y + height - paddingY);
      return { width, height, left };
    };

    resolvePersonnelFloorPlanZones().forEach((zone) => {
      const section = sectionsForDepartment(zone.department).find((entry) => entry.name === zone.section);
      if (!section) return;
      const assigned = plans[zone.department][section.name] || [];
      const target = sectionTargetForDepartment(section, zone.department, shiftKey);
      const border = section.priority === "must" && assigned.length < 1
        ? "#dc2626"
        : target === null
        ? "#64748b"
        : assigned.length < target
          ? "#eab308"
          : assigned.length > target
            ? "#dc2626"
            : "#16a34a";
      const centerX = zone.x / 100 * canvasWidth;
      const centerY = headerHeight + zone.y / 100 * floorHeight;
      const baseTitle = section.name === "Waschstraßen" ? "Waschstraße" : section.name;
      const sectionStartTime = getPersonnelSectionStartTime(section, zone.department, personalDate);
      const visibleStartTime = shiftKey === "07-12" && sectionStartTime && sectionStartTime !== "00:00" ? sectionStartTime : "";
      context.font = "900 27px Arial";
      const titleNameWidth = context.measureText(baseTitle).width;
      context.font = "900 25px Arial";
      const titleTimeWidth = visibleStartTime ? context.measureText(visibleStartTime).width : 0;
      const titleWidth = Math.max(titleNameWidth, titleTimeWidth) + 24;
      const zoneWidth = Math.max(120, Number(zone.w || 5.2) / 100 * canvasWidth, titleWidth);
      const titleHeight = visibleStartTime ? 74 : 42;
      const totalHeight = assigned.length ? titleHeight + 48 + (assigned.length - 1) * 48 : titleHeight;
      const left = Math.max(4, Math.min(canvasWidth - zoneWidth - 4, centerX - zoneWidth / 2));
      const top = Math.max(
        headerHeight + 4,
        Math.min(canvas.height - totalHeight - 4, centerY - totalHeight / 2),
      );
      context.fillStyle = "rgba(236,253,245,0.96)";
      context.fillRect(left, top, zoneWidth, titleHeight);
      context.strokeStyle = border;
      context.lineWidth = 5;
      context.strokeRect(left, top, zoneWidth, titleHeight);
      context.fillStyle = "#065f46";
      context.font = "900 27px Arial";
      context.fillText(baseTitle, left + 12, top + 32);
      if (visibleStartTime) {
        context.fillStyle = "#047857";
        context.font = "900 25px Arial";
        context.fillText(visibleStartTime, left + 12, top + 64);
      }
      assigned.forEach((name, index) => {
        drawTextBox(name, left, top + titleHeight + 4 + index * 48, {
          font: "900 30px Arial",
          height: 44,
          paddingY: 7,
          background: zone.department === "waescherei" ? "#dbeafe" : "#ede9fe",
          border: zone.department === "waescherei" ? "#93c5fd" : "#c4b5fd",
        });
      });

    });

    personnelFloorPlanNotes.forEach((note) => {
      const boxWidth = Math.max(220, Number(note.w || 16) / 100 * canvasWidth);
      const centerX = note.x / 100 * canvasWidth;
      const centerY = headerHeight + note.y / 100 * floorHeight;
      const padding = 14;
      const lineHeight = 29;
      context.font = "900 24px Arial";
      const lines = [];
      String(note.text || "").split(/\s+/).filter(Boolean).forEach((word) => {
        const current = lines[lines.length - 1] || "";
        const candidate = current ? `${current} ${word}` : word;
        if (current && context.measureText(candidate).width > boxWidth - padding * 2) {
          lines.push(word);
        } else if (lines.length) {
          lines[lines.length - 1] = candidate;
        } else {
          lines.push(candidate);
        }
      });
      const visibleLines = lines.slice(0, 5);
      const boxHeight = Math.max(48, padding * 2 + visibleLines.length * lineHeight);
      const left = Math.max(4, Math.min(canvasWidth - boxWidth - 4, centerX - boxWidth / 2));
      const top = Math.max(headerHeight + 4, Math.min(canvas.height - boxHeight - 4, centerY - boxHeight / 2));
      context.fillStyle = "rgba(253,224,71,0.96)";
      context.fillRect(left, top, boxWidth, boxHeight);
      context.strokeStyle = "#dc2626";
      context.lineWidth = 4;
      context.strokeRect(left, top, boxWidth, boxHeight);
      context.fillStyle = "#b91c1c";
      visibleLines.forEach((line, index) => context.fillText(line, left + padding, top + padding + 22 + index * lineHeight));
    });

    const start12Names = personalPlan[getPersonalKey(personalDate, "07-12", "waescherei")]?.start12 || [];
    const assignedNames = new Set(["waescherei", "putzerei"].flatMap((department) => [
      ...sectionsForDepartment(department).flatMap((section) => plans[department][section.name] || []),
      ...(plans[department].waescherei || []),
      ...(plans[department].putzerei || []),
    ]));
    const unavailableNames = new Set(["waescherei", "putzerei"].flatMap((department) => [
      ...(plans[department].urlaub || []),
      ...(plans[department].za || []),
      ...(plans[department].krank || []),
      ...(plans[department].sonstiges || []),
      ...(shiftKey === "07-12" && department === "waescherei" ? start12Names : []),
      ...(shiftKey === "07-12" ? [] : plans[department].end12 || []),
      ...(shiftKey === "15-schluss" ? plans[department].end15 || [] : []),
    ]));
    const unassignedNames = Object.entries(personnelEmployeesByDept)
      .flatMap(([department, employees]) => (employees || [])
        .filter((employee) => (employeeStatus[`${department}_${employee.name}`] || "anwesend") === "anwesend")
      .map((employee) => employee.name))
      .filter((name) => !assignedNames.has(name) && !unavailableNames.has(name))
      .sort((a, b) => a.localeCompare(b, "de"));
    const uniqueNames = (names) => [...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b, "de"));
    const statusRows = [
      { key: "start12", title: "Start 12 Uhr", names: uniqueNames(getVisibleStatusNames("start12", start12Names, shiftKey)), color: "#ecfdf5", border: "#059669" },
      { key: "end12", title: "Ende 12 Uhr", names: uniqueNames(getVisibleStatusNames("end12", [...(plans.waescherei.end12 || []), ...(plans.putzerei.end12 || [])], shiftKey)), color: "#ecfeff", border: "#0891b2" },
      { key: "end15", title: "Ende 15 Uhr", names: uniqueNames(getVisibleStatusNames("end15", [...(plans.waescherei.end15 || []), ...(plans.putzerei.end15 || [])], shiftKey)), color: "#f0f9ff", border: "#0284c7" },
      { key: "end18", title: "Ende 18 Uhr", names: uniqueNames(getVisibleStatusNames("end18", [...(plans.waescherei.end18 || []), ...(plans.putzerei.end18 || [])], shiftKey)), color: "#eef2ff", border: "#4f46e5" },
      { title: "Urlaub", names: uniqueNames([...(plans.waescherei.urlaub || []), ...(plans.putzerei.urlaub || [])]), color: "#eff6ff", border: "#3b82f6" },
      { title: "ZA", names: uniqueNames([...(plans.waescherei.za || []), ...(plans.putzerei.za || [])]), color: "#fffbeb", border: "#f59e0b" },
      { title: "Krank", names: uniqueNames([...(plans.waescherei.krank || []), ...(plans.putzerei.krank || [])]), color: "#fef2f2", border: "#ef4444" },
      { title: "Büro/Tour/Sonstiges", names: uniqueNames([...(plans.waescherei.sonstiges || []), ...(plans.putzerei.sonstiges || [])]), color: "#f8fafc", border: "#475569" },
      { title: "Nicht eingeteilt", names: uniqueNames(unassignedNames), color: "#f8fafc", border: "#64748b" },
    ].filter(({ key }) => isPersonnelOverviewStatusVisible(key, shiftKey));
    const panelX = 900;
    const panelY = 44;
    const panelWidth = 1450;
    const cellWidth = panelWidth / 5;
    const cellHeight = 165;
    const statusRowCount = Math.ceil(statusRows.length / 5);
    context.fillStyle = "rgba(255,255,255,0.96)";
    context.fillRect(panelX - 12, panelY - 42, panelWidth + 24, cellHeight * statusRowCount + 58);
    context.strokeStyle = "#94a3b8";
    context.lineWidth = 3;
    context.strokeRect(panelX - 12, panelY - 42, panelWidth + 24, cellHeight * statusRowCount + 58);
    context.fillStyle = "#0f172a";
    context.font = "900 24px Arial";
    context.fillText("Abwesenheiten & Status", panelX, panelY - 12);
    statusRows.forEach((status, index) => {
      const column = index % 5;
      const row = Math.floor(index / 5);
      const x = panelX + column * cellWidth;
      const y = panelY + row * cellHeight;
      context.fillStyle = status.color;
      context.fillRect(x, y, cellWidth - 8, cellHeight - 8);
      context.fillStyle = status.border;
      context.fillRect(x, y, 7, cellHeight - 8);
      context.fillStyle = "#0f172a";
      context.font = "900 18px Arial";
      context.fillText(`${status.title} (${status.names.length})`, x + 16, y + 26);
      context.font = "900 16px Arial";
      const words = (status.names.length ? status.names.join(", ") : "-").split(" ");
      let line = "";
      let lineIndex = 0;
      words.forEach((word) => {
        const candidate = line ? `${line} ${word}` : word;
        if (line && context.measureText(candidate).width > cellWidth - 32) {
          context.fillText(line, x + 16, y + 52 + lineIndex * 20);
          line = word;
          lineIndex += 1;
        } else {
          line = candidate;
        }
      });
      if (line) context.fillText(line, x + 16, y + 52 + lineIndex * 20);
    });

    return canvas;
  };

  const sharePersonnelOverviewPdf = async () => {
    if (leaveAccess.state === "loading" || (useLeaveInPlanning && selectedLeave.state !== "ready")) {
      window.alert("Die Urlaubsliste konnte für diesen Tag noch nicht geladen werden. Bitte erneut versuchen.");
      return;
    }
    let pdf = null;
    for (let index = 0; index < PERSONNEL_SHIFTS.length; index += 1) {
      const shift = PERSONNEL_SHIFTS[index];
      const canvas = await createPersonnelOverviewCanvas(shift.key);
      if (!canvas) {
        window.alert("Die Personalübersicht konnte nicht als PDF erstellt werden.");
        return;
      }
      if (!pdf) {
        pdf = new jsPDF({
          orientation: "landscape",
          unit: "px",
          format: [canvas.width, canvas.height],
          hotfixes: ["px_scaling"],
          compress: true,
        });
      } else {
        pdf.addPage([canvas.width, canvas.height], "landscape");
      }
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, canvas.width, canvas.height, undefined, "FAST");
    }

    const blob = pdf?.output("blob");
    if (!blob) {
      window.alert("Die Personalübersicht konnte nicht als PDF erstellt werden.");
      return;
    }
    const displayDate = new Date(`${personalDate}T12:00:00`).toLocaleDateString("de-AT", {
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
    const fileName = `personaluebersicht-${personalDate}-alle-schichten.pdf`;
    const file = new File([blob], fileName, { type: "application/pdf" });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `Personalübersicht ${displayDate}`,
          text: "Personalübersicht für alle drei Schichten",
        });
        return;
      } catch (error) {
        if (error?.name === "AbortError") return;
      }
    }
    const pdfUrl = URL.createObjectURL(blob);
    const downloadLink = document.createElement("a");
    downloadLink.href = pdfUrl;
    downloadLink.download = fileName;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    window.setTimeout(() => URL.revokeObjectURL(pdfUrl), 1000);
    window.alert("Die PDF wurde heruntergeladen. Auf diesem Gerät ist die direkte WhatsApp-Freigabe nicht verfügbar.");
  };

  function openPinModal(nextView = null) {
    setPinInput("");
    setPinError("");
    setPinModal({ nextView });
  }

  function goToView(nextView) {
    if(externalAccessPortal&&!canOpenMonitorView(nextView,permissions))return;
    if (["fuhrpark", "wochenplanung", "fahrerstamm", "tourenstamm", "fahrtenbuch"].includes(view) && nextView !== view && fleetUnsavedRef.current && !window.confirm("Ungespeicherte Fuhrparkänderungen verwerfen?")) return;
    if (takeoverMode && !["annahme", "station"].includes(nextView)) {
      setView("annahme");
      return;
    }

    if (isProtectedView(nextView) && !adminUnlocked) {
      openPinModal(nextView);
      return;
    }

    setView(nextView);
  }

  function confirmPin() {
    if (!ADMIN_PIN) {
      setPinError("PIN ist noch nicht in Vercel konfiguriert.");
      return;
    }

    if (pinInput.trim() !== ADMIN_PIN) {
      setPinError("PIN ist falsch.");
      return;
    }

    setAdminUnlocked(true);
    try {
      sessionStorage.setItem("dietexAdminUnlocked", "1");
    } catch {}

    if (pinModal?.nextView) {
      setView(pinModal.nextView);
    }

    setPinModal(null);
    setPinInput("");
    setPinError("");
  }

  function lockAdminArea() {
    setAdminUnlocked(false);
    try {
      sessionStorage.removeItem("dietexAdminUnlocked");
    } catch {}

    if (isProtectedView(view)) {
      setView("annahme");
    }
  }


  function SmallCustomerCard({ row, onClick, pending = false }) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`grid w-full grid-cols-[80px_1fr_35px] items-center rounded-lg border bg-white px-3 py-2 text-left text-sm hover:shadow ${
          onClick ? "cursor-pointer" : ""
        } ${pending ? "border-emerald-500 bg-emerald-100 ring-2 ring-emerald-300" : ""}`}
      >
        <span>{row.customer_number}</span>
        <b className="text-[16px] leading-tight break-words whitespace-normal">{row.customer_name}</b>
        <b className="text-right">{row.progressDone}/{row.progressTotal}</b>
        {row.putzereiOpen && (
          <div className="col-span-3 mt-1 inline-flex w-fit rounded-full bg-violet-100 px-2 py-0.5 text-xs font-black text-violet-800">
            P
          </div>
        )}
        {row.info && <div className="col-span-3 mt-1 rounded bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-900">ℹ {row.info}</div>}
        {pending && (
          <div className="col-span-3 mt-2 rounded-lg bg-emerald-600 px-3 py-1 text-center text-xs font-black text-white">
            Wird in 5 Sekunden entfernt - erneut antippen zum Abbrechen
          </div>
        )}
      </button>
    );
  }

  function WashCard({ row, category, compact = false, canMoveUp = true, canMoveDown = true }) {
    const washKey = getWashKey(row.id, category);
    const isPending = Boolean(pendingWash[washKey]);
    const categoryIcons = categoryIconsForRow(row);

    return (
      <div
        className={`w-full rounded-xl border ${compact ? "px-2 py-1.5" : "px-3 py-2"} text-left shadow-sm transition ${
          isPending ? "border-emerald-500 bg-emerald-100 ring-2 ring-emerald-300" : "bg-white hover:ring-2 hover:ring-blue-300"
        }`}
      >
        <div className={`grid ${compact ? "grid-cols-[48px_62px_1fr_auto] gap-1.5" : "grid-cols-[58px_84px_1fr_auto] gap-3"} items-center`}>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              disabled={!canMoveUp}
              onClick={() => moveOrder(row, -1, category)}
              className={`${compact ? "h-7 w-5" : "h-9 w-7"} rounded border border-slate-300 bg-slate-100 font-black text-slate-800 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-25`}
              title="Nach oben verschieben"
            >
              ↑
            </button>
            <button
              type="button"
              disabled={!canMoveDown}
              onClick={() => moveOrder(row, 1, category)}
              className={`${compact ? "h-7 w-5" : "h-9 w-7"} rounded border border-slate-300 bg-slate-100 font-black text-slate-800 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-25`}
              title="Nach unten verschieben"
            >
              ↓
            </button>
          </div>
          <div className={`font-mono ${compact ? "text-[12px]" : "text-[15px]"} leading-tight`}>{row.customer_number}</div>
          <button
            type="button"
            onClick={() => washCategory(row, category)}
            className={`text-left font-bold ${compact ? "text-[13px]" : "text-[16px]"} leading-tight break-words whitespace-normal`}
            title={isPending ? "Nochmals antippen = rueckgaengig" : "Antippen = gewaschen"}
          >
            {row.customer_name}
            {row.orderIds?.length>1&&<span className="ml-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-700">{row.orderIds.length} Aufträge</span>}
          </button>
          <div className={`${compact ? "min-w-[50px]" : "min-w-[72px]"} flex justify-end gap-1`}>
            {categoryIcons.map(({ cat, icon }) => (
              <span
                key={cat}
                className={`${compact ? "h-5 w-5 text-xs" : "h-7 w-7 text-base"} flex items-center justify-center rounded-full bg-slate-100 font-black`}
                title={cat}
              >
                {icon}
              </span>
            ))}
          </div>
        </div>
        {isPending && (
          <div className="mt-2 rounded-lg bg-emerald-600 px-3 py-1 text-center text-xs font-black text-white">
            Wird in 5 Sekunden ausgeblendet - erneut antippen zum Abbrechen
          </div>
        )}
        {row.info && (
          <div className="mt-1 rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-900">
            ℹ {row.info}
          </div>
        )}
      </div>
    );
  }

  const beginFloorPlanEdit = () => {
    setFloorPlanDraft(resolvePersonnelFloorPlanZones().map((zone) => ({ ...zone })));
    setFloorPlanNoteDraft(personnelFloorPlanNotes.map((note) => ({ ...note })));
    setFloorPlanEditMode(true);
  };

  const saveFloorPlanPositions = () => {
    setPersonnelFloorPlanZones(normalizePersonnelFloorPlanZones(floorPlanDraft));
    setPersonnelFloorPlanNotes(normalizePersonnelFloorPlanNotes(floorPlanNoteDraft));
    setFloorPlanEditMode(false);
    floorPlanDrag.current = null;
  };

  const cancelFloorPlanEdit = () => {
    setFloorPlanDraft(resolvePersonnelFloorPlanZones().map((zone) => ({ ...zone })));
    setFloorPlanNoteDraft(personnelFloorPlanNotes.map((note) => ({ ...note })));
    setFloorPlanEditMode(false);
    floorPlanDrag.current = null;
  };

  const resetFloorPlanDraft = () => {
    setFloorPlanDraft(resolvePersonnelFloorPlanZones(normalizePersonnelFloorPlanZones(null)));
    setFloorPlanNoteDraft((current) => current.map((note, index) => ({
      ...note,
      x: note.department === "waescherei" ? 35 : 72,
      y: 10 + index * 7,
    })));
  };

  const moveFloorPlanZone = (event, zoneKey, positionType = "section") => {
    if (!floorPlanEditMode || floorPlanDrag.current !== `${positionType}:${zoneKey}` || !floorPlanRef.current) return;
    const bounds = floorPlanRef.current.getBoundingClientRect();
    const x = Math.min(98, Math.max(2, ((event.clientX - bounds.left) / bounds.width) * 100));
    const y = Math.min(98, Math.max(2, ((event.clientY - bounds.top) / bounds.height) * 100));
    setFloorPlanDraft((current) => current.map((zone) => (
      `${zone.department}-${zone.section}` === zoneKey
        ? positionType === "start" ? { ...zone, startX: x, startY: y } : { ...zone, x, y }
        : zone
    )));
  };

  const moveFloorPlanNote = (event, noteId) => {
    if (!floorPlanEditMode || floorPlanDrag.current !== `note:${noteId}` || !floorPlanRef.current) return;
    const bounds = floorPlanRef.current.getBoundingClientRect();
    const x = Math.min(98, Math.max(2, ((event.clientX - bounds.left) / bounds.width) * 100));
    const y = Math.min(98, Math.max(2, ((event.clientY - bounds.top) / bounds.height) * 100));
    setFloorPlanNoteDraft((current) => current.map((note) => note.id === noteId ? { ...note, x, y } : note));
  };

  function CombinedPersonnelFloorPlan({ editable = false, assignmentsEditable = false } = {}) {
    const visibleZones = editable ? floorPlanDraft : resolvePersonnelFloorPlanZones();
    const waeschereiPlan = planForDepartment("waescherei");
    const putzereiPlan = planForDepartment("putzerei");
    const start12Names = personalPlan[getPersonalKey(personalDate, "07-12", "waescherei")]?.start12 || [];
    const uniqueSortedNames = (names) => [...new Set(names.filter(Boolean))]
      .sort((a, b) => String(a).localeCompare(String(b), "de", { numeric: true }));
    const unassignedNamesForDepartment = (department) => {
      const departmentPlan = planForDepartment(department);
      const assignedNames = new Set([
        ...sectionsForDepartment(department).flatMap((section) => departmentPlan[section.name] || []),
        ...(departmentPlan.waescherei || []),
        ...(departmentPlan.putzerei || []),
      ]);
      const unavailableNames = new Set([
        ...(departmentPlan.urlaub || []),
        ...(departmentPlan.za || []),
        ...(departmentPlan.krank || []),
        ...(departmentPlan.sonstiges || []),
        ...(department === "waescherei" && personalShift === "07-12" ? start12Names : []),
        ...(personalShift === "07-12" ? [] : departmentPlan.end12 || []),
        ...(personalShift === "15-schluss" ? departmentPlan.end15 || [] : []),
      ]);
      const employees = personnelEmployeesByDept[department] || PERSONNEL_DEPARTMENTS[department]?.employees || [];
      return employees
        .filter((employee) => assignmentsEditable || (employeeStatus[`${department}_${employee.name}`] || "anwesend") === "anwesend")
        .filter((employee) => !assignedNames.has(employee.name) && !unavailableNames.has(employee.name))
        .map((employee) => employee.name);
    };
    const statusZones = [
      { key: "start12", title: "Start 12 Uhr", names: uniqueSortedNames(getVisibleStatusNames("start12", start12Names)), color: "border-emerald-600 bg-emerald-50/95 text-emerald-950" },
      { key: "end12", title: "Ende 12 Uhr", names: uniqueSortedNames(getVisibleStatusNames("end12", [...(waeschereiPlan.end12 || []), ...(putzereiPlan.end12 || [])])), color: "border-cyan-600 bg-cyan-50/95 text-cyan-950" },
      { key: "end15", title: "Ende 15 Uhr", names: uniqueSortedNames(getVisibleStatusNames("end15", [...(waeschereiPlan.end15 || []), ...(putzereiPlan.end15 || [])])), color: "border-sky-600 bg-sky-50/95 text-sky-950" },
      { key: "end18", title: "Ende 18 Uhr", names: uniqueSortedNames(getVisibleStatusNames("end18", [...(waeschereiPlan.end18 || []), ...(putzereiPlan.end18 || [])])), color: "border-indigo-600 bg-indigo-50/95 text-indigo-950" },
      { key: "urlaub", title: "Urlaub", names: uniqueSortedNames([...(waeschereiPlan.urlaub || []), ...(putzereiPlan.urlaub || [])]), color: "border-blue-500 bg-blue-50/95 text-blue-950" },
      { key: "za", title: "ZA", names: uniqueSortedNames([...(waeschereiPlan.za || []), ...(putzereiPlan.za || [])]), color: "border-amber-500 bg-amber-50/95 text-amber-950" },
      { key: "krank", title: "Krank", names: uniqueSortedNames([...(waeschereiPlan.krank || []), ...(putzereiPlan.krank || [])]), color: "border-red-500 bg-red-50/95 text-red-950" },
      { key: "sonstiges", title: "Büro/Tour/Sonstiges", names: uniqueSortedNames([...(waeschereiPlan.sonstiges || []), ...(putzereiPlan.sonstiges || [])]), color: "border-slate-600 bg-slate-100/95 text-slate-950" },
      { key: "pool", title: "Nicht eingeteilt", names: uniqueSortedNames([
        ...unassignedNamesForDepartment("waescherei"),
        ...unassignedNamesForDepartment("putzerei"),
      ]), color: "border-slate-500 bg-slate-50/95 text-slate-950" },
    ].filter(({ key }) => isPersonnelOverviewStatusVisible(key));
    const departmentForName = (name, zoneKey) => {
      if ((waeschereiPlan[zoneKey] || []).includes(name) || (zoneKey === "start12" && start12Names.includes(name))) return "waescherei";
      if ((putzereiPlan[zoneKey] || []).includes(name)) return "putzerei";
      if ((personnelEmployeesByDept.waescherei || []).some((employee) => employee.name === name)) return "waescherei";
      return "putzerei";
    };
    const visibleNotes = editable ? floorPlanNoteDraft : personnelFloorPlanNotes;
    return (
      <div className="relative overflow-hidden rounded-xl border bg-white shadow-sm">
        <div className="pointer-events-none absolute right-[1.5%] top-[3%] z-30 w-[46%]">
          <div className={`${assignmentsEditable ? "pointer-events-auto" : "pointer-events-none"} max-h-52 w-full overflow-y-auto rounded-md border border-slate-300 bg-white p-1.5 shadow-sm`}>
            <div className="mb-1 flex items-center justify-between border-b border-slate-200 pb-1 text-[9px] font-black leading-none text-slate-900">
              <span>Abwesenheiten &amp; Status</span>
              <span>{getPersonnelShiftLabel(personalShift)}</span>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {statusZones.map((zone) => (
                <div
                  key={zone.key}
                  onDragOver={assignmentsEditable ? (event) => event.preventDefault() : undefined}
                  onDrop={assignmentsEditable ? (event) => {
                    event.preventDefault();
                    if (!overviewDragEmployee) return;
                    const targetDepartment = zone.key === "start12" ? "waescherei" : overviewDragEmployee.department;
                    moveOverviewEmployee(overviewDragEmployee, targetDepartment, zone.key);
                    setOverviewDragEmployee(null);
                  } : undefined}
                  className={`min-w-0 border-l-4 px-1 py-0.5 ${assignmentsEditable ? "transition hover:ring-2 hover:ring-blue-500" : ""} ${zone.color}`}
                >
                  <div className="flex items-start justify-between gap-1 text-[10px] font-black leading-tight">
                    <span className="min-w-0 break-words">{zone.title}</span>
                    <span className="shrink-0">{zone.names.length}</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-1 text-[15px] font-black leading-tight">
                    {!zone.names.length && "-"}
                    {zone.names.map((name) => assignmentsEditable ? (
                      <button
                        type="button"
                        key={`${zone.key}-${name}`}
                        draggable
                        onDragStart={() => setOverviewDragEmployee({ name, department: departmentForName(name, zone.key), status: zone.key })}
                        onDragEnd={() => setOverviewDragEmployee(null)}
                        onClick={() => selectPersonnelEmployee(name, departmentForName(name, zone.key))}
                        className="cursor-grab rounded-sm border border-black/30 bg-[#FFFF00] px-1.5 py-0.5 text-left text-black shadow-sm hover:ring-2 hover:ring-blue-500 active:cursor-grabbing"
                        style={{ backgroundColor: "#FFFF00", color: "#000000" }}
                      >
                        {name}
                      </button>
                    ) : (
                      <span
                        key={`${zone.key}-${name}`}
                        className="rounded-sm border border-black/30 bg-[#FFFF00] px-1.5 py-0.5 text-black shadow-sm"
                        style={{ backgroundColor: "#FFFF00", color: "#000000" }}
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div ref={floorPlanRef} className="relative w-full overflow-hidden bg-white" style={{ paddingTop: "49.03%" }}>
          <img
            src={personnelDisplayMode ? tvFloorPlanRetry || tvFloorPlanUrl : personnelFloorPlanUrl}
            alt="Gebäudeplan Wäscherei und Putzerei"
            className="absolute inset-0 h-full w-full object-fill"
            onError={personnelDisplayMode && !tvFloorPlanRetry
              ? () => setTvFloorPlanRetry(`${tvFloorPlanUrl}?retry=${Date.now()}`)
              : undefined}
          />

          {visibleNotes.map((note) => (
            <div
              key={note.id}
              className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 whitespace-pre-wrap rounded border-2 border-red-600 bg-yellow-300/95 px-2 py-1 text-[13px] font-black leading-tight text-red-700 shadow-sm ${editable ? "cursor-grab touch-none select-none ring-2 ring-blue-600 ring-offset-1 active:cursor-grabbing" : "pointer-events-none"}`}
              style={{ left: `${note.x}%`, top: `${note.y}%`, width: `${note.w}%`, minWidth: "130px" }}
              onPointerDown={editable ? (event) => {
                event.preventDefault();
                floorPlanDrag.current = `note:${note.id}`;
                event.currentTarget.setPointerCapture(event.pointerId);
              } : undefined}
              onPointerMove={editable ? (event) => moveFloorPlanNote(event, note.id) : undefined}
              onPointerUp={editable ? (event) => {
                floorPlanDrag.current = null;
                if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
              } : undefined}
              onPointerCancel={editable ? () => { floorPlanDrag.current = null; } : undefined}
            >
              {note.text}
            </div>
          ))}

          {visibleZones.map((zone) => {
            const section = sectionsForDepartment(zone.department).find((entry) => entry.name === zone.section);
            if (!section) return null;
            const assigned = planForDepartment(zone.department)[section.name] || [];
            const target = sectionTargetForDepartment(section, zone.department);
            const occupancyClass = section.priority === "must" && assigned.length < 1
              ? "border-red-600"
              : target === null
              ? "border-slate-500"
              : assigned.length < target
                ? "border-yellow-500"
                : assigned.length > target
                  ? "border-red-500"
                  : "border-green-600";
            const departmentClass = "text-emerald-950";
            const employeeClass = "border-black/30 bg-[#FFFF00] text-black";
            const employeeStyle = { backgroundColor: "#FFFF00", color: "#000000" };
            const displayName = section.name === "Waschstraßen" ? "Waschstraße" : section.name;
            const sectionStartTime = getPersonnelSectionStartTime(section, zone.department, personalDate);
            const visibleStartTime = personalShift === "07-12" && sectionStartTime && sectionStartTime !== "00:00" ? sectionStartTime : "";
            const zoneKey = `${zone.department}-${zone.section}`;
            const labelMinWidth = Math.max(92, Math.min(250, displayName.length * 9.5 + 24));

            return (
              <React.Fragment key={zoneKey}>
                <div
                  className={`absolute -translate-x-1/2 -translate-y-1/2 ${editable ? "cursor-grab touch-none select-none rounded bg-white/55 p-1 ring-2 ring-blue-600 ring-offset-1 active:cursor-grabbing" : ""}`}
                  style={{
                    left: `${zone.x}%`,
                    top: `${zone.y}%`,
                    width: `${zone.w}%`,
                    minWidth: `${labelMinWidth}px`,
                  }}
                  onPointerDown={editable ? (event) => {
                    event.preventDefault();
                    floorPlanDrag.current = `section:${zoneKey}`;
                    event.currentTarget.setPointerCapture(event.pointerId);
                  } : undefined}
                  onPointerMove={editable ? (event) => moveFloorPlanZone(event, zoneKey, "section") : undefined}
                  onPointerUp={editable ? (event) => {
                    floorPlanDrag.current = null;
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                  } : undefined}
                  onPointerCancel={editable ? () => { floorPlanDrag.current = null; } : undefined}
                  onDragOver={assignmentsEditable ? (event) => event.preventDefault() : undefined}
                  onDrop={assignmentsEditable ? (event) => {
                    event.preventDefault();
                    if (!overviewDragEmployee) return;
                    moveOverviewEmployee(overviewDragEmployee, zone.department, section.name);
                    setOverviewDragEmployee(null);
                  } : undefined}
                >
                  <button
                    type="button"
                    disabled={editable || personnelDisplayMode}
                    title={!editable && !personnelDisplayMode ? "Startzeit für diesen Tag ändern" : undefined}
                    onClick={(event) => {
                      event.stopPropagation();
                      openPersonnelStartTimeEditor(section, zone.department);
                    }}
                    className={`flex w-full flex-col items-start border-l-4 bg-emerald-50/95 px-1.5 py-0.5 text-left text-[16px] font-black leading-tight shadow-sm ${!editable && !personnelDisplayMode ? "cursor-pointer hover:bg-emerald-100" : ""} ${occupancyClass} ${departmentClass}`}
                  >
                    <span className="whitespace-nowrap">{displayName}</span>
                    {visibleStartTime && <span className="whitespace-nowrap text-emerald-800">{visibleStartTime}</span>}
                  </button>
                  <div className="mt-0.5 flex flex-col items-start gap-px">
                    {assigned.map((name) => assignmentsEditable ? (
                      <button
                        type="button"
                        key={name}
                        draggable
                        onDragStart={() => setOverviewDragEmployee({ name, department: zone.department })}
                        onDragEnd={() => setOverviewDragEmployee(null)}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          if (!overviewDragEmployee) return;
                          if (!reorderEmployeeInSection(overviewDragEmployee, name, zone.department, section.name)) {
                            moveOverviewEmployee(overviewDragEmployee, zone.department, section.name);
                          }
                          setOverviewDragEmployee(null);
                        }}
                        onClick={() => selectPersonnelEmployee(name, zone.department)}
                        className={`block w-max cursor-grab whitespace-nowrap rounded-sm border px-1.5 py-0.5 text-left text-[18px] font-black leading-tight shadow-sm hover:ring-2 hover:ring-blue-500 active:cursor-grabbing ${employeeClass}`}
                        style={employeeStyle}
                      >
                        {name}
                      </button>
                    ) : (
                      <span
                        key={name}
                        className={`block w-max whitespace-nowrap rounded-sm border px-1.5 py-0.5 text-[18px] font-black leading-tight shadow-sm ${employeeClass}`}
                        style={employeeStyle}
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    );
  }

  function PersonnelMapOverview({ compact = false }) {
    if (personalDepartment === "waescherei") {
      const rowDefinitions = [
        { title: "Schmutzwäscheabteilung", sections: ["Übernahme", "Waschstraßen", "Waschmaschinen"] },
        { title: "Finishabteilung", sections: ["Absortierung", "Mangel 1", "Mangel 2", "Frottee 1", "BM + SPLT"] },
        { title: "Fertigstellung", sections: ["Jenway Frottee", "Jenway Kleinteile", "Jenway Großteile", "Expedit", "Poolwäsche"] },
      ];
      const listedNames = new Set(rowDefinitions.flatMap((row) => row.sections));
      const additionalSections = currentSections().filter((section) => !listedNames.has(section.name));

      const renderSectionField = (section, stationNumber) => {
        const assigned = getEmployeesInSection(section.name);
        const target = getSectionTarget(section);
        const freePlaces = target === null ? 0 : Math.max(0, target - assigned.length);
        const displayName = section.name === "Waschstraßen" ? "Waschstraße" : section.name;

        return (
          <div
            key={section.id || section.name}
            onClick={() => assignSelectedPersonnelEmployee(section.name)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={() => {
              if (dragEmployee) movePersonnelEmployeeManually(dragEmployee, section.name);
              setDragEmployee(null);
            }}
            className={`min-h-28 rounded-xl border-2 p-3 transition ${getSectionColor(section)} ${selectedPersonnelEmployee ? "cursor-pointer ring-2 ring-blue-300" : ""}`}
          >
            <div className="mb-2 flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-700 text-xs font-black text-white">
                  {stationNumber}
                </span>
                <button
                  type="button"
                  className="break-words text-left text-sm font-black leading-tight hover:text-blue-700 hover:underline"
                  title="Startzeit für diesen Tag ändern"
                  onClick={(event) => {
                    event.stopPropagation();
                    openPersonnelStartTimeEditor(section, personalDepartment);
                  }}
                >
                  {displayName}
                </button>
              </div>
              <span className="shrink-0 rounded-full bg-white px-2 py-1 text-[10px] font-black text-slate-700">
                {assigned.length}/{target === null ? "Bedarf" : target}
              </span>
            </div>

            <div className="grid gap-1 sm:grid-cols-2">
              {assigned.map((name) => {
                const employee = currentEmployees().find((entry) => entry.name === name);
                return (
                  <button
                    type="button"
                    key={name}
                    draggable
                    onDragStart={() => setDragEmployee(name)}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      if (dragEmployee) reorderPlanningEmployee(dragEmployee, name, section.name);
                      setDragEmployee(null);
                    }}
                    onClick={(event) => {
                      event.stopPropagation();
                      selectPersonnelEmployee(name);
                    }}
                    className="cursor-pointer rounded-md border border-blue-200 bg-white px-2 py-1.5 text-left shadow-sm"
                  >
                    <div className="text-[11px] font-black leading-tight">{name}</div>
                    <div className="text-[9px] leading-none text-slate-500">
                      {employee?.borrowedFrom ? `Aus ${employee.borrowedFrom === "waescherei" ? "Wäscherei" : "Putzerei"}` : employee?.hours ? `${employee.hours} h/Woche` : "Chef"}
                    </div>
                  </button>
                );
              })}
              {Array.from({ length: freePlaces }, (_, placeIndex) => (
                <div
                  key={`free-${placeIndex}`}
                  className="flex min-h-10 items-center justify-center rounded-md border border-dashed border-slate-300 bg-white/60 px-2 py-1 text-[10px] font-bold text-slate-400"
                >
                  Freier Platz
                </div>
              ))}
            </div>
          </div>
        );
      };

      let stationNumber = 0;
      return (
        <div className="rounded-2xl border bg-white p-3 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-black">Stationsfolge Wäscherei</h3>
            <div className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
              {personalDate} | {getPersonnelShiftLabel(personalShift)}
            </div>
          </div>

          <div className="space-y-2">
            {rowDefinitions.map((row, rowIndex) => {
              const sections = row.sections.map((name) => currentSections().find((section) => section.name === name)).filter(Boolean);
              const rowStart = stationNumber;
              stationNumber += sections.length;
              return (
                <div key={row.title}>
                  <h4 className="mb-2 mt-3 text-sm font-black text-slate-700 first:mt-0">{row.title}</h4>
                  <div className={`grid gap-2 ${rowIndex === 0 ? "md:grid-cols-3" : "md:grid-cols-2 xl:grid-cols-5"}`}>
                    {sections.map((section, index) => renderSectionField(section, rowStart + index + 1))}
                  </div>
                </div>
              );
            })}
          </div>

          {additionalSections.length > 0 && (
            <div className="mt-3 border-t pt-3">
              <h4 className="mb-2 text-sm font-black text-slate-600">Weitere Abteilungen</h4>
              <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
                {additionalSections.map((section, index) => renderSectionField(section, stationNumber + index + 1))}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (personalDepartment === "putzerei") {
      return (
        <div className="rounded-2xl border bg-white p-3 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-black">Stationsfolge Putzerei</h3>
              {!compact && <p className="text-sm text-slate-500">Mitarbeiter werden per Ziehen einer Station zugeteilt.</p>}
            </div>
            <div className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
              {personalDate} | {getPersonnelShiftLabel(personalShift)}
            </div>
          </div>

          {selectedPersonnelEmployee && (
            <div className="mb-3 flex items-center justify-between rounded-xl border border-blue-300 bg-blue-50 px-3 py-2">
              <div className="text-sm font-black text-blue-900">Ausgewählt: {selectedPersonnelEmployee}</div>
              <button type="button" className="text-xs font-bold text-blue-800 hover:underline" onClick={() => setSelectedPersonnelEmployee(null)}>
                Auswahl aufheben
              </button>
            </div>
          )}

          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {currentSections().map((section, index) => {
              const assigned = getEmployeesInSection(section.name);
              const maximum = getSectionTarget(section) ?? 0;
              const freePlaces = Math.max(0, maximum - assigned.length);

              return (
                <div
                  key={section.name}
                  onClick={() => assignSelectedPersonnelEmployee(section.name)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragEmployee) movePersonnelEmployeeManually(dragEmployee, section.name);
                    setDragEmployee(null);
                  }}
                  className={`min-h-28 rounded-xl border-2 p-3 transition ${getSectionColor(section)} ${selectedPersonnelEmployee ? "cursor-pointer ring-2 ring-blue-300 hover:ring-blue-500" : ""}`}
                >
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-700 text-xs font-black text-white">
                        {index + 1}
                      </span>
                      <button
                        type="button"
                        className="break-words text-left text-sm font-black leading-tight hover:text-blue-700 hover:underline"
                        title="Startzeit für diesen Tag ändern"
                        onClick={(event) => {
                          event.stopPropagation();
                          openPersonnelStartTimeEditor(section, personalDepartment);
                        }}
                      >
                        {section.name}
                      </button>
                    </div>
                    <span className="shrink-0 rounded-full bg-white px-2 py-1 text-[10px] font-black text-slate-700">
                      {assigned.length}/{maximum}
                    </span>
                  </div>

                  <div className="grid gap-1 sm:grid-cols-2">
                    {assigned.map((name) => {
                      const employee = currentEmployees().find((entry) => entry.name === name);
                      return (
                        <button
                          type="button"
                          key={name}
                          draggable
                          onDragStart={() => setDragEmployee(name)}
                          onDragOver={(event) => event.preventDefault()}
                          onDrop={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            if (dragEmployee) reorderPlanningEmployee(dragEmployee, name, section.name);
                            setDragEmployee(null);
                          }}
                          onClick={(event) => {
                            event.stopPropagation();
                            selectPersonnelEmployee(name);
                          }}
                          className={`cursor-pointer rounded-md border bg-white px-2 py-1.5 text-left shadow-sm ${selectedPersonnelEmployee === name ? "border-blue-600 ring-2 ring-blue-400" : "border-blue-200"}`}
                        >
                          <div className="text-[11px] font-black leading-tight">{name}</div>
                          <div className="text-[9px] leading-none text-slate-500">
                            {employee?.hours ? `${employee.hours} h/Woche` : "Chef"}
                          </div>
                        </button>
                      );
                    })}
                    {Array.from({ length: freePlaces }, (_, placeIndex) => (
                      <div
                        key={`free-${placeIndex}`}
                        className="flex min-h-10 items-center justify-center rounded-md border border-dashed border-slate-300 bg-white/60 px-2 py-1 text-[10px] font-bold text-slate-400"
                      >
                        Freier Platz
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    const map = PERSONNEL_MAPS[personalDepartment];
    if (!map) return null;
    const extraSections = currentSections().slice(map.zones.length);

    return (
      <div className="rounded-2xl border bg-white p-3 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-black">{map.title}</h3>
            {!compact && <p className="text-sm text-slate-500">
              Mitarbeiter werden dort angezeigt, wo sie in der aktuellen Schicht eingeteilt sind.
            </p>}
          </div>
          <div className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
            {personalDate} | {getPersonnelShiftLabel(personalShift)}
          </div>
        </div>

        <div className={`relative overflow-hidden rounded-xl border bg-slate-100 ${compact ? "h-[calc(100vh-280px)] min-h-[390px]" : "h-[calc(100vh-320px)] min-h-[520px]"}`}>
          <img
            src={map.image}
            alt={map.title}
            className="absolute inset-0 h-full w-full object-contain p-6"
            data-fallback-index="0"
            onError={(e) => {
              const fallbacks = map.imageFallbacks || [];
              const index = Number(e.currentTarget.dataset.fallbackIndex || "0");
              if (index < fallbacks.length) {
                e.currentTarget.dataset.fallbackIndex = String(index + 1);
                e.currentTarget.src = fallbacks[index];
              }
            }}
          />

          {map.zones.map((zone, index) => {
            const section = currentSections()[index];
            if (!section) return null;
            const sectionName = section.name;
            const names = getEmployeesInSection(sectionName);

            return (
              <div
                key={sectionName}
                className={`absolute rounded-lg border-2 p-1 shadow-md backdrop-blur-sm ${section ? getSectionColor(section) : "border-slate-300 bg-white/80"}`}
                style={{
                  left: `${zone.x}%`,
                  top: `${zone.y}%`,
                  width: `${zone.w}%`,
                  transform: "translate(-50%, -50%)",
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => dragEmployee && movePersonnelEmployeeManually(dragEmployee, sectionName)}
              >
                <div className="mb-1 truncate text-[9px] font-black text-blue-900">{sectionName}</div>
                <div className="flex flex-wrap gap-1">
                  {names.map((name) => (
                    <button
                      type="button"
                      key={name}
                      draggable
                      onDragStart={() => setDragEmployee(name)}
                      onClick={() => selectPersonnelEmployee(name)}
                      className="cursor-pointer rounded-md bg-blue-700 px-1.5 py-0.5 text-[9px] font-black leading-tight text-white"
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {extraSections.length > 0 && (
          <div className="mt-2 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {extraSections.map((section) => {
              const names = getEmployeesInSection(section.name);
              const target = getSectionTarget(section);
              return (
                <div
                  key={section.id}
                  onClick={() => assignSelectedPersonnelEmployee(section.name)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => dragEmployee && movePersonnelEmployeeManually(dragEmployee, section.name)}
                  className={`min-h-20 rounded-xl border-2 p-2 ${getSectionColor(section)}`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="text-sm font-black">{section.name}</div>
                    <div className="rounded-full bg-white px-2 py-0.5 text-[10px] font-black">{names.length}/{target === null ? "Bedarf" : target}</div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {names.map((name) => (
                      <button
                        type="button"
                        key={name}
                        onClick={(event) => {
                          event.stopPropagation();
                          selectPersonnelEmployee(name);
                        }}
                        className="rounded-md bg-blue-700 px-2 py-1 text-[10px] font-black text-white"
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  function PersonnelSidePanel() {
    const absenceZones = [
      ...(personalDepartment === "waescherei" ? [{ key: "start12", title: "Start 12 Uhr" }] : []),
      { key: "end12", title: "Ende 12 Uhr" },
      { key: "end15", title: "Ende 15 Uhr" },
      { key: "end18", title: "Ende 18 Uhr" },
      { key: "urlaub", title: "Urlaub" },
      { key: "za", title: "ZA" },
      { key: "krank", title: "Krank" },
      { key: "sonstiges", title: "Büro/Tour/Sonstiges" },
      ...(personalDepartment === "putzerei" ? [{ key: "waescherei", title: "Wäscherei" }] : []),
      ...(personalDepartment === "waescherei" ? [{ key: "putzerei", title: "Putzerei" }] : []),
    ];

    return (
      <aside className="rounded-2xl border bg-slate-50 p-2">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-base font-black">Mitarbeiter</h3>
          <div className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold">
            {currentEmployees().length}
          </div>
        </div>

        <div
          className={`mb-2 rounded-xl border bg-white p-2 ${selectedPersonnelEmployee ? "cursor-pointer hover:border-blue-400" : ""}`}
          onClick={() => assignSelectedPersonnelEmployee("pool")}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (dragEmployee) setEmployeeToSection(dragEmployee, "pool");
            setDragEmployee(null);
          }}
        >
          <div className="mb-1 flex items-center justify-between">
            <div className="text-xs font-black">Nicht eingeteilt</div>
            <div className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold">
              {getUnassignedEmployees().length}
            </div>
          </div>
          <div
            className="grid h-[28vh] min-h-40 max-h-72 grid-cols-2 content-start gap-1 overflow-y-auto overscroll-contain pr-1 touch-pan-y"
            style={{ WebkitOverflowScrolling: "touch" }}
          >
            {getUnassignedEmployees().map((emp) => (
              <button
                type="button"
                key={emp.name}
                draggable
                onDragStart={() => setDragEmployee(emp.name)}
                onClick={(event) => {
                  event.stopPropagation();
                  selectPersonnelEmployee(emp.name);
                }}
                className={`cursor-pointer rounded-md border px-2 py-1 text-left ${selectedPersonnelEmployee === emp.name ? "border-blue-600 bg-blue-50 ring-2 ring-blue-400" : "bg-slate-50"}`}
              >
                <div className="text-[11px] font-black leading-tight">{emp.name}</div>
                <div className="text-[9px] text-slate-500 leading-none">
                  {emp.borrowedFrom ? `Aus ${emp.borrowedFrom === "waescherei" ? "Wäscherei" : "Putzerei"}` : emp.hours ? `${emp.hours} h` : "Chef"}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-2">
          {absenceZones.map((zone) => {
            const zoneNames = zone.key === "start12"
              ? personalPlan[getPersonalKey(personalDate, "07-12", "waescherei")]?.start12 || []
              : getCurrentPersonalPlan()[zone.key] || [];
            const zoneEmployees = getSortedEmployees(getVisibleStatusNames(
              zone.key,
              currentEmployees().filter((employee) => zoneNames.includes(employee.name)),
            ));

            return (
              <div
                key={zone.key}
                onClick={() => assignSelectedPersonnelEmployee(zone.key)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragEmployee) movePersonnelEmployeeManually(dragEmployee, zone.key);
                  setDragEmployee(null);
                }}
                className={`rounded-xl border p-2 ${zone.key === "start12" ? "border-emerald-300 bg-emerald-50" : "bg-white"} ${selectedPersonnelEmployee ? "cursor-pointer hover:border-blue-400" : ""}`}
              >
                <div className="mb-1 flex items-center justify-between">
                  <div className="text-xs font-black">{zone.title}</div>
                  <div className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold">
                    {zoneEmployees.length}
                  </div>
                </div>
                <div className="flex min-h-8 flex-wrap gap-1">
                  {zoneEmployees.map((emp) => (
                    <button
                      type="button"
                      key={emp.name}
                      draggable
                      onDragStart={() => setDragEmployee(emp.name)}
                      onClick={(event) => {
                        event.stopPropagation();
                        selectPersonnelEmployee(emp.name);
                      }}
                      className={`cursor-pointer rounded-md border px-2 py-1 text-[10px] font-black ${selectedPersonnelEmployee === emp.name ? "border-blue-600 bg-blue-50 ring-2 ring-blue-400" : "bg-slate-50"}`}
                    >
                      {emp.name}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </aside>
    );
  }

  function PersonnelDisplayStatusPanel() {
    const plan = getCurrentPersonalPlan();
    const zones = [
      { key: "pool", title: "Nicht eingeteilt", names: getUnassignedEmployees().map((employee) => employee.name) },
      { key: "end12", title: "Ende 12 Uhr", names: getVisibleStatusNames("end12", plan.end12) },
      { key: "end15", title: "Ende 15 Uhr", names: getVisibleStatusNames("end15", plan.end15) },
      { key: "end18", title: "Ende 18 Uhr", names: getVisibleStatusNames("end18", plan.end18) },
      { key: "urlaub", title: "Urlaub", names: plan.urlaub || [] },
      { key: "za", title: "ZA", names: plan.za || [] },
      { key: "krank", title: "Krank", names: plan.krank || [] },
      { key: "sonstiges", title: "Büro/Tour/Sonstiges", names: plan.sonstiges || [] },
      { key: "putzerei", title: "Putzerei", names: plan.putzerei || [] },
    ].filter(({ key }) => isPersonnelOverviewStatusVisible(key));

    return (
      <aside className="rounded-xl border bg-white p-3 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2 border-b pb-2">
          <h3 className="text-lg font-black">Mitarbeiterstatus</h3>
          <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-black">{currentEmployees().length}</span>
        </div>
        <div className="grid gap-2">
          {zones.map((zone) => (
            <div key={zone.key} className="rounded-lg border bg-slate-50 p-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <div className="text-sm font-black">{zone.title}</div>
                <div className="rounded-full bg-white px-2 py-0.5 text-xs font-black">{zone.names.length}</div>
              </div>
              <div className="flex min-h-8 flex-wrap content-start gap-1">
                {getSortedEmployees(zone.names.map((name) => ({ name }))).map((employee) => (
                  <span key={employee.name} className="rounded-md border bg-white px-2 py-1 text-xs font-bold">
                    {employee.name}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </aside>
    );
  }
  /*
        }`}
      >
        <div className="grid grid-cols-[28px_92px_1fr_54px] items-start gap-3">
          <div className="cursor-grab select-none text-lg text-slate-400" title="Ziehen">↕</div>
          <div className="font-mono text-xl font-black leading-tight">{row.customer_number}</div>
          <button
            type="button"
            onClick={handleWash}
            className="text-left text-xl font-black leading-tight break-words whitespace-normal"
            title="Antippen = gewaschen"
          >
            {row.customer_name}
          </button>
          <div className="rounded-xl bg-slate-100 px-2 py-1 text-center text-2xl font-black">{row.washOpen}</div>
        </div>
        {row.washLabels?.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2 pl-10">
            {row.washLabels.map((label) => (
              <span key={label} className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold text-slate-700">
                {label}
              </span>
            ))}
          </div>
        )}
        {row.info && (
          <div className="mt-1 rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-900">
            ℹ {row.info}
          </div>
        )}
      </div>
    );
  }

  */
  const personnelTvDesignWidth = 2100;
  const personnelTvDesignHeight = 1140;
  const personnelTvHeaderHeight = 29;
  const personnelTvScale = personnelDisplayMode
    ? Math.min(
        window.innerWidth / personnelTvDesignWidth,
        Math.max(1, window.innerHeight - personnelTvHeaderHeight) / personnelTvDesignHeight,
      )
    : 1;

  return (
    <div className={`${personnelDisplayMode ? "h-screen overflow-hidden" : "min-h-screen"} bg-slate-50 text-slate-900`}>
      <header className={`border-b bg-white ${personnelDisplayMode ? "px-2 py-0" : `px-8 ${fixedView ? "py-2" : "py-4"}`}`}>
        <div className="grid grid-cols-3 items-center">
          <Logo compact={personnelDisplayMode} />
          <div className={`${personnelDisplayMode && fixedView ? "text-sm" : fixedView ? "text-2xl" : "text-3xl"} text-center font-black`}>
            {personnelDisplayMode ? "Personalplanung Wäscherei + Putzerei" : expeditMode ? "DieTex Expedit" : "DieTex Produktionsmonitor"}
          </div>
          <div className="flex items-center justify-end gap-3">
            {!fixedView && externalAccessPortal && (
              <Button onClick={() => supabase.auth.signOut({scope:"local"})}>
                Abmelden
              </Button>
            )}
            {!fixedView && !externalAccessPortal && (adminUnlocked ? (
              <Button className="border-emerald-200 bg-emerald-50 text-emerald-800" onClick={lockAdminArea}>
                Admin sperren
              </Button>
            ) : (
              <Button className="border-slate-300 bg-slate-100 text-slate-700" onClick={() => openPinModal(null)}>
                Admin entsperren
              </Button>
            ))}
            <span className={`${personnelDisplayMode ? "text-sm" : "text-2xl"} font-bold`}>◷ {fmtTime(new Date())}</span>
          </div>
        </div>
      </header>

      {selectedPersonnelEmployee && (view === "personalplanung" || view === "personalmonitor") && !personnelEmployeeModal && !personnelDepartmentModal && !personnelShiftModal && !personnelStartTimeModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-500">Mitarbeiter verschieben</div>
                <h2 className="text-2xl font-black">{selectedPersonnelEmployee}</h2>
                <div className="text-sm text-slate-500">
                  Aktuell: {getEmployeeAssignment(selectedPersonnelEmployee) || "Nicht eingeteilt"}
                </div>
              </div>
              <Button onClick={() => setSelectedPersonnelEmployee(null)}>Abbrechen</Button>
            </div>

            <div className="mb-3 flex flex-wrap gap-2 text-xs font-bold">
              <span className="rounded-md border-2 border-yellow-400 bg-yellow-50 px-2 py-1">Unterbesetzt</span>
              <span className="rounded-md border-2 border-green-300 bg-green-50 px-2 py-1">Optimal besetzt</span>
              <span className="rounded-md border-2 border-red-400 bg-red-50 px-2 py-1">Überbesetzt</span>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <button
                type="button"
                onClick={() => assignSelectedPersonnelEmployee("pool")}
                className="min-h-16 rounded-xl border-2 border-slate-300 bg-slate-50 px-3 py-2 text-left font-black hover:border-blue-500"
              >
                Nicht eingeteilt
              </button>
              {currentSections().map((section) => {
                const target = getSectionTarget(section);
                const actual = getEmployeesInSection(section.name).length;
                return (
                  <button
                    type="button"
                    key={section.name}
                    onClick={() => assignSelectedPersonnelEmployee(section.name)}
                    className={`min-h-16 rounded-xl border-2 px-3 py-2 text-left hover:ring-2 hover:ring-blue-500 ${getSectionColor(section)}`}
                  >
                    <div className="font-black">{section.name}</div>
                    <div className="text-xs font-bold text-slate-500">{actual}/{target === null ? "bei Bedarf" : target} Personen</div>
                  </button>
                );
              })}
              {[
                ...(personalDepartment === "waescherei" ? [{ key: "start12", label: "Start 12 Uhr" }] : []),
                { key: "end12", label: "Ende 12 Uhr" },
                { key: "end15", label: "Ende 15 Uhr" },
                { key: "end18", label: "Ende 18 Uhr" },
                { key: "urlaub", label: "Urlaub" },
                { key: "za", label: "ZA" },
                { key: "krank", label: "Krankenstand" },
                { key: "sonstiges", label: "Büro/Tour/Sonstiges" },
                ...(personalDepartment === "putzerei" ? [{ key: "waescherei", label: "Wäscherei" }] : []),
                ...(personalDepartment === "waescherei" ? [{ key: "putzerei", label: "Putzerei" }] : []),
              ].map((destination) => (
                <button
                  type="button"
                  key={destination.key}
                  onClick={() => assignSelectedPersonnelEmployee(destination.key)}
                  className="min-h-16 rounded-xl border-2 border-slate-300 bg-white px-3 py-2 text-left font-black hover:border-blue-500"
                >
                  {destination.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {personnelShiftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-black">Schichtzeiten bearbeiten</h2>
                <p className="text-sm text-slate-500">Die Bezeichnungen gelten in Planung, Übersicht und PDF.</p>
              </div>
              <Button onClick={() => setPersonnelShiftModal(false)}>Schließen</Button>
            </div>
            <div className="grid gap-3">
              {PERSONNEL_SHIFTS.map((shift, index) => (
                <label key={shift.key} className="text-sm font-black text-slate-700">
                  {index + 1}. Schicht
                  <Input
                    className="mt-1 w-full"
                    value={personnelShiftDraft[shift.key] || ""}
                    onChange={(event) => setPersonnelShiftDraft((prev) => ({ ...prev, [shift.key]: event.target.value }))}
                    placeholder={shift.label}
                  />
                </label>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-2 border-t pt-4">
              <Button onClick={() => setPersonnelShiftDraft(DEFAULT_PERSONNEL_SHIFT_LABELS)}>Standard</Button>
              <Button active onClick={savePersonnelShiftLabels}>Speichern</Button>
            </div>
          </div>
        </div>
      )}

      {personnelStartTimeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-black">Startzeit festlegen</h2>
                <p className="text-sm font-semibold text-slate-600">
                  {personnelStartTimeModal.sectionName} · {new Date(`${personalDate}T12:00:00`).toLocaleDateString("de-AT")}
                </p>
              </div>
              <Button onClick={() => setPersonnelStartTimeModal(null)}>Schließen</Button>
            </div>

            <label className="block text-sm font-black text-slate-700">
              Tagesaktuelle Startzeit
              <select
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-lg font-black text-slate-900"
                value={personnelStartTimeModal.value}
                onChange={(event) => setPersonnelStartTimeModal((prev) => ({ ...prev, value: event.target.value }))}
              >
                <option value="">Keine Startzeit anzeigen</option>
                {PERSONNEL_START_TIME_OPTIONS.map((time) => <option key={time} value={time}>{time} Uhr</option>)}
              </select>
              <span className="mt-2 block text-xs font-semibold text-slate-500">
                Die Auswahl gilt nur für diesen Tag. Die Vorschläge erfolgen im Halbstundentakt.
              </span>
            </label>

            <div className="mt-5 flex flex-wrap justify-end gap-2 border-t pt-4">
              <Button onClick={resetPersonnelStartTime}>Grundeinstellung verwenden</Button>
              <Button active onClick={savePersonnelStartTime}>Speichern</Button>
            </div>
          </div>
        </div>
      )}

      {pinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
            <h2 className="text-2xl font-black">Admin-PIN</h2>
            <p className="mt-1 text-sm text-slate-500">
              Dieser Bereich ist geschuetzt.
            </p>

            <form
              className="mt-5 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                confirmPin();
              }}
            >
              <Input
                className="w-full text-center text-2xl tracking-[0.35em]"
                inputMode="numeric"
                type="password"
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError("");
                }}
                autoFocus
              />
              {pinError && <div className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{pinError}</div>}

              <div className="flex justify-end gap-3">
                <Button onClick={() => setPinModal(null)}>Abbrechen</Button>
                <Button type="submit" className="bg-blue-700 text-white">
                  Entsperren
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {personnelEmployeeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b px-5 py-4">
              <div>
                <h2 className="text-xl font-black">Mitarbeiter bearbeiten</h2>
                <p className="text-sm text-slate-500">{currentDepartmentConfig().label}</p>
              </div>
              <Button onClick={() => setPersonnelEmployeeModal(false)}>Schließen</Button>
            </div>

            <div className="grid min-h-0 flex-1 md:grid-cols-[340px_1fr]">
              <aside className="overflow-auto border-r bg-slate-50 p-3">
                <Button className="mb-3 w-full bg-blue-700 text-white" onClick={resetPersonnelEmployeeForm}>
                  Neuen Mitarbeiter anlegen
                </Button>
                <div className="space-y-2">
                  {getSortedEmployees(currentBaseEmployees()).map((employee) => {
                    const assignmentStats = getEmployeeAssignmentStats(employee.name);
                    const topAssignment = assignmentStats[0];
                    const isEditing = editingEmployeeName === employee.name;
                    return (
                      <div key={employee.name} className={`rounded-xl border p-2 ${isEditing ? "border-blue-500 bg-blue-50" : "bg-white"}`}>
                        <button type="button" className="w-full text-left" onClick={() => openPersonnelEmployeeEditor(employee.name)}>
                          <div className="font-black">{employee.name}</div>
                          <div className="text-xs text-slate-500">
                            {employee.hours !== "" ? `${employee.hours} Wochenstunden` : "Keine Wochenstunden"}
                          </div>
                          <div className="mt-1 text-[11px] font-semibold text-blue-800">
                            {topAssignment ? `Am häufigsten: ${topAssignment.section} (${topAssignment.count}x)` : "Noch keine Einteilung gespeichert"}
                          </div>
                        </button>
                        <button
                          type="button"
                          className="mt-2 text-xs font-bold text-red-700 hover:underline"
                          onClick={() => {
                            deletePersonnelEmployee(employee.name);
                            if (editingEmployeeName === employee.name) resetPersonnelEmployeeForm();
                          }}
                        >
                          Mitarbeiter löschen
                        </button>
                      </div>
                    );
                  })}
                </div>
              </aside>

              <div className="overflow-auto p-5">
                <h3 className="mb-4 text-lg font-black">{editingEmployeeName ? "Stammdaten bearbeiten" : "Neuer Mitarbeiter"}</h3>
                <div className="grid gap-4 lg:grid-cols-2">
                  <label className="block text-sm font-bold">
                    Name
                    <Input
                      className="mt-1 w-full"
                      value={employeeForm.name}
                      onChange={(e) => setEmployeeForm((prev) => ({ ...prev, name: e.target.value }))}
                    />
                  </label>
                  <label className="block text-sm font-bold">
                    Wochenstunden
                    <Input
                      className="mt-1 w-full"
                      type="number"
                      min="0"
                      step="0.5"
                      value={employeeForm.hours}
                      onChange={(e) => setEmployeeForm((prev) => ({ ...prev, hours: e.target.value }))}
                    />
                  </label>
                  <label className="block text-sm font-bold">
                    Max. Arbeitstage pro Woche
                    <Input
                      className="mt-1 w-full"
                      type="number"
                      min="1"
                      max="7"
                      step="1"
                      placeholder="Keine Begrenzung"
                      value={employeeForm.maxWorkDaysPerWeek}
                      onChange={(e) => setEmployeeForm((prev) => ({ ...prev, maxWorkDaysPerWeek: e.target.value }))}
                    />
                    <span className="mt-1 block text-xs font-semibold text-slate-500">Leer lassen, wenn kein Tageslimit gilt.</span>
                  </label>
                  <label className="block text-sm font-bold">
                    Priorität 1
                    <select
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                      value={employeeForm.preferredWorkplace1}
                      onChange={(e) => setEmployeeForm((prev) => ({ ...prev, preferredWorkplace1: e.target.value }))}
                    >
                      <option value="">Keine Angabe</option>
                      {currentSections().map((section) => <option key={section.name} value={section.name}>{section.name}</option>)}
                    </select>
                  </label>
                  <label className="block text-sm font-bold">
                    Priorität 2
                    <select
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                      value={employeeForm.preferredWorkplace2}
                      onChange={(e) => setEmployeeForm((prev) => ({ ...prev, preferredWorkplace2: e.target.value }))}
                    >
                      <option value="">Keine Angabe</option>
                      {currentSections().map((section) => <option key={section.name} value={section.name}>{section.name}</option>)}
                    </select>
                  </label>
                  <label className="block text-sm font-bold">
                    No-Go 1
                    <select
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                      value={employeeForm.noGoWorkplace1}
                      onChange={(e) => setEmployeeForm((prev) => ({ ...prev, noGoWorkplace1: e.target.value }))}
                    >
                      <option value="">Keine Angabe</option>
                      {currentSections().map((section) => <option key={section.name} value={section.name}>{section.name}</option>)}
                    </select>
                  </label>
                  <label className="block text-sm font-bold">
                    No-Go 2
                    <select
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                      value={employeeForm.noGoWorkplace2}
                      onChange={(e) => setEmployeeForm((prev) => ({ ...prev, noGoWorkplace2: e.target.value }))}
                    >
                      <option value="">Keine Angabe</option>
                      {currentSections().map((section) => <option key={section.name} value={section.name}>{section.name}</option>)}
                    </select>
                  </label>
                </div>

                <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-bold text-blue-900">
                  Prioritäten, No-Gos, Stammtage und Stammschichten gelten nur für den KI-Vorschlag. Manuell kann jede Person beliebig eingeteilt werden.
                </div>

                <fieldset className="mt-5">
                  <legend className="mb-2 text-sm font-black">Stammschichten</legend>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {PERSONNEL_SHIFTS.map((shift, index) => {
                      const checked = employeeForm.regularShifts.includes(shift.key);
                      return (
                        <label key={shift.key} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold ${checked ? "border-blue-400 bg-blue-50 text-blue-900" : "bg-white text-slate-500"}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setEmployeeForm((prev) => ({
                              ...prev,
                              regularShifts: checked
                                ? prev.regularShifts.filter((key) => key !== shift.key)
                                : [...prev.regularShifts, shift.key],
                            }))}
                          />
                          {index + 1}. Schicht
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <fieldset className="mt-5">
                  <legend className="mb-2 text-sm font-black">Stammtage</legend>
                  <div className="grid gap-2 sm:grid-cols-5">
                    {PERSONNEL_WEEKDAYS.map((day) => {
                      const checked = employeeForm.regularDays.includes(day.key);
                      return (
                        <label key={day.key} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold ${checked ? "border-blue-400 bg-blue-50 text-blue-900" : "bg-white text-slate-500"}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setEmployeeForm((prev) => ({
                              ...prev,
                              regularDays: checked
                                ? prev.regularDays.filter((key) => key !== day.key)
                                : [...prev.regularDays, day.key],
                            }))}
                          />
                          {day.short}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                {editingEmployeeName && (
                  <div className="mt-5 rounded-xl border bg-slate-50 p-3">
                    <div className="mb-2 text-sm font-black">Bisherige Einteilungen</div>
                    <div className="flex flex-wrap gap-2">
                      {getEmployeeAssignmentStats(editingEmployeeName).length ? getEmployeeAssignmentStats(editingEmployeeName).map((entry) => (
                        <span key={entry.section} className="rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-700">
                          {entry.section}: {entry.count}x
                        </span>
                      )) : <span className="text-sm text-slate-500">Noch keine Einteilung gespeichert.</span>}
                    </div>
                  </div>
                )}

                <div className="mt-6 flex justify-end gap-2 border-t pt-4">
                  <Button onClick={resetPersonnelEmployeeForm}>Eingaben leeren</Button>
                  <Button active onClick={savePersonnelEmployee}>
                    {editingEmployeeName ? "Änderungen speichern" : "Mitarbeiter speichern"}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {personnelDepartmentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b px-5 py-4">
              <div>
                <h2 className="text-xl font-black">Abteilungen bearbeiten</h2>
                <p className="text-sm text-slate-500">{currentDepartmentConfig().label} · Pflichtabteilungen erhalten beim KI-Vorschlag mindestens eine Person.</p>
              </div>
              <Button onClick={() => setPersonnelDepartmentModal(false)}>Schließen</Button>
            </div>

            <div className="overflow-auto p-5">
              <div className="grid gap-3">
                {departmentDraft.map((section, sectionIndex) => (
                  <div key={section.id} className="rounded-xl border bg-slate-50 p-3">
                    <div className="mb-3 flex flex-wrap items-end gap-2">
                      <label className="block min-w-0 flex-1 text-xs font-black text-slate-600">
                        Abteilungsname
                        <Input
                          className="mt-1 w-full bg-white"
                          value={section.name}
                          onChange={(event) => setDepartmentDraft((prev) => prev.map((entry, index) => index === sectionIndex ? { ...entry, name: event.target.value } : entry))}
                        />
                      </label>
                      <label className="block w-40 text-xs font-black text-slate-600">
                        Startzeit
                        <Input
                          type="time"
                          className="mt-1 w-full bg-white"
                          value={section.startTime || ""}
                          onChange={(event) => setDepartmentDraft((prev) => prev.map((entry, index) => index === sectionIndex ? { ...entry, startTime: event.target.value } : entry))}
                        />
                      </label>
                      <label className="block w-52 text-xs font-black text-slate-600">
                        Priorität beim KI-Vorschlag
                        <select
                          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800"
                          value={normalizePersonnelSectionPriority(section.priority)}
                          onChange={(event) => setDepartmentDraft((prev) => prev.map((entry, index) => index === sectionIndex ? { ...entry, priority: event.target.value } : entry))}
                        >
                          {PERSONNEL_SECTION_PRIORITIES.map((priority) => (
                            <option key={priority.key} value={priority.key}>{priority.label}</option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="rounded-xl border border-red-300 bg-white px-3 py-2 text-sm font-black text-red-700 hover:bg-red-50"
                        onClick={() => setDepartmentDraft((prev) => prev.filter((entry) => entry.id !== section.id))}
                      >
                        Löschen
                      </button>
                    </div>

                    <div className="mb-3 rounded-lg border border-blue-200 bg-blue-50/70 p-3">
                      <label className="flex cursor-pointer items-start gap-2 text-sm font-black text-blue-950">
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4"
                          checked={Boolean(section.restrictedEmployees)}
                          onChange={(event) => setDepartmentDraft((prev) => prev.map((entry, index) => index === sectionIndex ? {
                            ...entry,
                            restrictedEmployees: event.target.checked,
                          } : entry))}
                        />
                        <span>
                          Nur ausgewählte Mitarbeiter zulassen
                          <span className="mt-0.5 block text-xs font-semibold text-blue-800">
                            Gilt ausschließlich für den KI-Vorschlag. Manuelles Anklicken und Verschieben bleibt immer möglich.
                          </span>
                        </span>
                      </label>
                      {section.restrictedEmployees && (
                        <div className="mt-3 max-h-48 overflow-auto rounded-lg border border-blue-200 bg-white p-2">
                          <div className="mb-2 text-xs font-black text-slate-600">
                            Zugelassene Personen ({(section.allowedEmployeeNames || []).length})
                          </div>
                          <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                            {getAllPersonnelEmployees().map((employee) => {
                              const checked = (section.allowedEmployeeNames || []).includes(employee.name);
                              return (
                                <label key={employee.name} className={`flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-xs font-bold ${checked ? "border-blue-400 bg-blue-50 text-blue-950" : "border-slate-200 bg-white text-slate-600"}`}>
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => setDepartmentDraft((prev) => prev.map((entry, index) => {
                                      if (index !== sectionIndex) return entry;
                                      const currentNames = entry.allowedEmployeeNames || [];
                                      return {
                                        ...entry,
                                        allowedEmployeeNames: checked
                                          ? currentNames.filter((name) => name !== employee.name)
                                          : [...currentNames, employee.name],
                                      };
                                    }))}
                                  />
                                  <span className="min-w-0">
                                    <span className="block truncate">{employee.name}</span>
                                    <span className="block text-[10px] font-semibold text-slate-400">{PERSONNEL_DEPARTMENTS[employee.department]?.label}</span>
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="min-w-[650px] overflow-hidden rounded-lg border bg-white">
                      <div className="grid grid-cols-[130px_1fr_1fr_1fr] bg-slate-100 px-3 py-2 text-xs font-black text-slate-600">
                        <div>Tagesstärke</div>
                        {PERSONNEL_SHIFTS.map((shift, index) => <div key={shift.key}>Soll {index + 1}. Schicht</div>)}
                      </div>
                      {PERSONNEL_DAY_STRENGTHS.map((strength) => (
                        <div key={strength.key} className="grid grid-cols-[130px_1fr_1fr_1fr] items-center gap-2 border-t p-2">
                          <div className="text-sm font-black">{strength.label}</div>
                          {PERSONNEL_SHIFTS.map((shift) => (
                            <Input
                              key={shift.key}
                              type="number"
                              min="0"
                              step="1"
                              className="w-full text-center"
                              placeholder="bei Bedarf"
                              value={section.targetsByStrength?.[strength.key]?.[shift.key] ?? ""}
                              onChange={(event) => setDepartmentDraft((prev) => prev.map((entry, index) => index === sectionIndex ? {
                                ...entry,
                                targetsByStrength: {
                                  ...entry.targetsByStrength,
                                  [strength.key]: {
                                    ...entry.targetsByStrength?.[strength.key],
                                    [shift.key]: event.target.value,
                                  },
                                },
                              } : entry))}
                            />
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <Button
                className="mt-3 border-blue-300 bg-blue-50 text-blue-900"
                onClick={() => setDepartmentDraft((prev) => [...prev, {
                  id: `custom-${Date.now()}`,
                  name: "Neue Abteilung",
                  startTime: "",
                  priority: "normal",
                  restrictedEmployees: false,
                  allowedEmployeeNames: [],
                  targetsByStrength: Object.fromEntries(PERSONNEL_DAY_STRENGTHS.map((strength) => [
                    strength.key,
                    Object.fromEntries(PERSONNEL_SHIFTS.map((shift) => [shift.key, 0])),
                  ])),
                }])}
              >
                Neue Abteilung hinzufügen
              </Button>

              <div className="mt-6 border-t pt-5">
                <div className="mb-3">
                  <h3 className="text-base font-black">Hinweisfelder Personalübersicht</h3>
                  <p className="text-xs font-semibold text-slate-500">Für Besonderheiten und wichtige Informationen. Die Position wird anschließend über „Positionen bearbeiten“ festgelegt.</p>
                </div>
                <div className="grid gap-2">
                  {personnelNoteDraft.map((note, noteIndex) => (
                    <div key={note.id} className="flex items-start gap-2 rounded-lg border border-red-300 bg-yellow-300 p-2">
                      <textarea
                        className="min-h-20 min-w-0 flex-1 resize-y rounded-lg border border-red-400 bg-yellow-200 px-3 py-2 text-sm font-bold text-red-700 outline-none placeholder:text-red-400 focus:border-red-600 focus:ring-2 focus:ring-red-200"
                        value={note.text}
                        placeholder="Besonderheit eingeben"
                        onChange={(event) => setPersonnelNoteDraft((prev) => prev.map((entry, index) => index === noteIndex ? { ...entry, text: event.target.value } : entry))}
                      />
                      <button
                        type="button"
                        className="rounded-lg border border-red-300 bg-white px-3 py-2 text-sm font-black text-red-700 hover:bg-red-50"
                        onClick={() => setPersonnelNoteDraft((prev) => prev.filter((entry) => entry.id !== note.id))}
                      >
                        Löschen
                      </button>
                    </div>
                  ))}
                </div>
                <Button
                  className="mt-3 border-amber-400 bg-amber-50 text-amber-950"
                  onClick={() => setPersonnelNoteDraft((prev) => [...prev, {
                    id: `note-${Date.now()}`,
                    department: personalDepartment,
                    text: "",
                    x: personalDepartment === "waescherei" ? 35 : 72,
                    y: 10 + prev.length * 7,
                    w: 16,
                  }])}
                >
                  Textfeld hinzufügen
                </Button>
              </div>

              <div className="mt-5 flex justify-end gap-2 border-t pt-4">
                <Button onClick={() => setPersonnelDepartmentModal(false)}>Abbrechen</Button>
                <Button active onClick={savePersonnelDepartments}>Abteilungen speichern</Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {leitungDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-xl rounded-3xl bg-white p-6 shadow-2xl">
            <h2 className="text-2xl font-black text-red-800">Kundenaufträge löschen</h2>
            <p className="mt-1 text-sm font-semibold text-slate-600">
              Gelöscht werden alle Aufträge, die im angegebenen Zeitraum übernommen wurden.
            </p>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label>
                <span className="mb-1 block text-xs font-black uppercase text-slate-500">Von</span>
                <Input className="w-full" type="datetime-local" value={leitungDeleteFrom} onChange={(event) => setLeitungDeleteFrom(event.target.value)} />
              </label>
              <label>
                <span className="mb-1 block text-xs font-black uppercase text-slate-500">Bis</span>
                <Input className="w-full" type="datetime-local" value={leitungDeleteTo} onChange={(event) => setLeitungDeleteTo(event.target.value)} />
              </label>
            </div>

            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-800">
              Diese Löschung entfernt auch die zugehörigen Artikelzeilen, Container und Historieneinträge und kann nicht rückgängig gemacht werden.
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <Button disabled={leitungDeleteBusy} onClick={() => setLeitungDeleteModal(false)}>Abbrechen</Button>
              <button
                type="button"
                disabled={leitungDeleteBusy}
                onClick={deleteProductionOrdersInRange}
                className="rounded-xl bg-red-700 px-4 py-2 text-sm font-black text-white hover:bg-red-800 disabled:opacity-50"
              >
                {leitungDeleteBusy ? "Wird geprüft..." : "Zeitraum endgültig löschen"}
              </button>
            </div>
          </div>
        </div>
      )}

      {tourModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <h2 className="text-2xl font-black">Auf Tour setzen</h2>
            <p className="mt-1 text-slate-500">
              {tourModal.customerNumber} {tourModal.customerName}
            </p>

            <div className="mt-5 space-y-3">
              <Input
                className="w-full"
                placeholder="Containeranzahl oder Packerlanzahl"
                value={tourContainerCount}
                onChange={(e) => setTourContainerCount(e.target.value)}
                autoFocus
              />
              <Input
                className="w-full"
                placeholder="Tourennummer"
                value={tourNumberInput}
                onChange={(e) => setTourNumberInput(e.target.value)}
              />
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <Button onClick={() => setTourModal(null)}>Abbrechen</Button>
              <Button className="bg-blue-700 text-white" onClick={confirmTourModal}>
                Speichern und entfernen
              </Button>
            </div>
          </div>
        </div>
      )}

      {monitorDetailOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl font-black">
                  {monitorDetailOrder.customer_number} {monitorDetailOrder.customer_name}
                </h2>
                <p className="text-slate-500">Artikelstatus Verpackung</p>
              </div>
              <Button onClick={() => setMonitorDetailOrder(null)}>Schliessen</Button>
            </div>

            <div className="space-y-4">
              {monitorDetailGroups(monitorDetailOrder).map((group) => (
                <div key={group.category} className="rounded-2xl border bg-slate-50 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-lg font-black">
                      <span className="mr-2">{CAT_ICON[group.category]}</span>{group.category}
                    </h3>
                    <div className="text-sm font-bold text-slate-500">
                      {group.items.filter((item) => item.is_done).length}/{group.items.length}
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {group.items.map((item) => (
                      <button
                        type="button"
                        key={item.id}
                        disabled={item.is_done}
                        onClick={() => finishMonitorItem(item)}
                        className={`rounded-xl border px-3 py-2 text-left text-sm font-bold transition ${
                          item.is_done
                            ? "cursor-default border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 active:scale-[0.99]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span>{displaySubcategory(item.subcategory)}</span>
                          <span>{item.is_done ? "Fertig" : "Offen"}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <main className={`mx-auto w-full ${view === "personalmonitor" || view === "personaldisplay" ? "max-w-none" : "max-w-[1800px]"} ${personnelDisplayMode ? "p-0" : fixedView ? "p-2" : "p-5"}`}>
        {(!fixedView || takeoverMode) && (
          takeoverMode || expeditMode ? (
            <nav className="mb-5 flex flex-wrap justify-center gap-2">
              {takeoverMode ? (
                <Button active={view === "annahme"} onClick={() => goToView("annahme")}>Kunden übernehmen</Button>
              ) : (
                <Button active={view === "monitor"} onClick={() => goToView("monitor")}>Verpackungsmonitor</Button>
              )}
            </nav>
          ) : (
            <MonitorNavigation
              permissions={permissions}
              view={view}
              onNavigate={goToView}
              onOpenCare={() => window.location.assign(externalAccessPortal ? "/pflegehilfe?portal=personalplanung" : "/pflegehilfe")}
            />
          )
        )}
        {!fixedView && !takeoverMode && !expeditMode && (
          <MonitorOverview
            permissions={permissions}
            view={view}
            onNavigate={goToView}
            onOpenCare={() => window.location.assign(externalAccessPortal ? "/pflegehilfe?portal=personalplanung" : "/pflegehilfe")}
          />
        )}

        {view === "benutzerverwaltung" && !fixedView && externalAccessPortal && permissions?.admin && <UserAdministration client={supabase} />}
        {!fixedView && externalAccessPortal && !canOpenMonitorView(view,permissions) && <div role="alert" className="rounded-xl border bg-white p-5"><h2 className="text-xl font-black">Kein Zugriff</h2><p className="mt-2 text-slate-600">Dieses Konto ist für diesen Bereich noch nicht freigeschaltet. Bitte an die Verwaltung wenden.</p><Button className="mt-3" onClick={()=>goToView("uebersicht")}>Zur Übersicht</Button></div>}
        {view === "fuhrpark" && !fixedView && externalAccessPortal && canOpenMonitorView(view,permissions) && <FleetOverview client={supabase} onDirtyChange={(dirty) => { fleetUnsavedRef.current = dirty; }} />}
        {view === "wochenplanung" && !fixedView && externalAccessPortal && canOpenMonitorView(view,permissions) && <FleetWeekPlanner client={supabase} onNavigate={goToView} onDirtyChange={(dirty) => { fleetUnsavedRef.current = dirty; }} />}
        {view === "fahrerstamm" && !fixedView && externalAccessPortal && canOpenMonitorView(view,permissions) && <FleetMasterData key="driver" client={supabase} kind="driver" onDirtyChange={(dirty) => { fleetUnsavedRef.current = dirty; }} />}
        {view === "tourenstamm" && !fixedView && externalAccessPortal && canOpenMonitorView(view,permissions) && <FleetMasterData key="tour" client={supabase} kind="tour" onDirtyChange={(dirty) => { fleetUnsavedRef.current = dirty; }} />}
        {view === "fahrerurlaub" && !fixedView && externalAccessPortal && canOpenMonitorView(view,permissions) && <FleetDriverLeave client={supabase} />}
        {view === "fahrtenbuch" && !fixedView && externalAccessPortal && canOpenMonitorView(view,permissions) && <FleetLogbook client={supabase} onDirtyChange={(dirty) => { fleetUnsavedRef.current = dirty; }} />}

        {view === "warenverfolgung" && !fixedView && <Warenverfolgung client={supabase} key="scan" />}
        {view === "auftragsverfolgung" && !fixedView && <Warenverfolgung client={supabase} mode="orders" key="orders" />}
        {view === "bearbeitungsvorschau" && !fixedView && <Warenverfolgung client={supabase} mode="forecast" key="forecast" />}
        {view === "interneverrechnung" && !fixedView && <Warenverfolgung client={supabase} mode="billing" key="billing" />}

        {view === "urlaubsliste" && !fixedView && (!externalAccessPortal||canOpenMonitorView(view,permissions)) && (
          <PersonnelLeave
            client={supabase}
            access={leaveAccess}
            employeesByDept={personnelEmployeesByDept}
            removedEmployees={removedLeaveEmployees}
            directoryReady={personnelSyncStatus === "connected"}
            onRemoveEmployee={forgetRemovedLeaveEmployee}
            today={personalDate}
            revision={leaveRevision}
            onChange={() => setLeaveRevision((revision) => revision + 1)}
            portalHref="/?portal=personalplanung&view=urlaubsliste"
          />
        )}
        {useLeaveInPlanning && leaveConflicts().length > 0 && (
          <p role="status" className="mb-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm font-bold text-amber-950">
            Abwesend und in dieser Schicht eingeteilt: {leaveConflicts().join(" · ")}
          </p>
        )}

        {view === "annahme" && (
          <section className="rounded-3xl border bg-white p-4 shadow-sm">
            <div className="mb-3 flex justify-end">
              <input id="customer-excel-import" type="file" accept=".xlsx,.xls" className="hidden" onChange={importCustomersExcel} />
              <label htmlFor="customer-excel-import" className="cursor-pointer rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-100">
                📄 Kunden Excel importieren
              </label>
            </div>

            <Input className="mb-2 w-full" placeholder="Kundennummer oder Name suchen" value={customerSearch} onChange={(e) => setCustomerSearch(e.target.value)} />

            {customerSuggestions.length > 0 && (
              <div className="mb-3 rounded-xl border bg-white">
                {customerSuggestions.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="grid w-full grid-cols-[120px_1fr] border-b p-2 text-left"
                    onClick={() => {
                      setCustomerNumber(c.customer_number);
                      setCustomerName(c.customer_name);
                      setCustomerSearch(`${c.customer_number} ${c.customer_name}`);
                    }}
                  >
                    <span>{c.customer_number}</span><b>{c.customer_name}</b>
                  </button>
                ))}
              </div>
            )}

            <div className="grid gap-3 md:grid-cols-[220px_1fr]">
              <Input placeholder="Kundennummer" value={customerNumber} onChange={(e) => setCustomerNumber(e.target.value)} />
              <Input placeholder="Kundenname" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            </div>

            <Input className="mt-2 w-full" placeholder="Optionale Info für Verpackung / Produktion" value={info} onChange={(e) => setInfo(e.target.value)} />

            <h2 className="my-3 text-center text-xl font-black text-blue-700">Überkategorie wählen</h2>

            <div className="grid gap-5 md:grid-cols-4">
              {Object.keys(CATEGORIES).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleOrderCategory(cat)}
                  className={`rounded-3xl border-4 p-4 text-center transition-all ${categoryStyle(cat, selectedCategories.includes(cat))}`}
                >
                  <div className="text-4xl">{CAT_ICON[cat]}</div>
                  <b className="mt-2 block text-xl">{cat}</b>
                  <small>{CATEGORIES[cat].join(", ")}</small>
                </button>
              ))}
            </div>

            {selectedCategories.length > 0 && (
              <div className="mt-4 rounded-2xl border bg-slate-50 p-4">
                <h3 className="mb-3 text-center text-lg font-black">Artikel fuer diesen Auftrag</h3>
                <div className="grid gap-3 md:grid-cols-3">
                  {selectedCategories.map((cat) => (
                    <div key={cat} className="rounded-xl border bg-white p-3">
                      <div className="mb-2 font-black">
                        <span className="mr-2">{CAT_ICON[cat]}</span>{cat}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(CATEGORIES[cat] || []).map((sub) => {
                          const active = isOrderArticleIncluded(cat, sub);
                          return (
                            <button
                              key={sub}
                              type="button"
                              onClick={() => toggleOrderArticle(cat, sub)}
                              className={`rounded-xl border px-3 py-2 text-sm font-bold ${
                                active
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                  : "border-slate-200 bg-slate-100 text-slate-400"
                              }`}
                            >
                              {sub}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-5 flex justify-center border-t pt-4">
              <button type="button" onClick={addOrder} className="rounded-2xl bg-blue-700 px-8 py-3 text-base font-black text-white shadow-lg hover:bg-blue-800">
                Kunde übernehmen
              </button>
            </div>
            {takeoverMessage && (
              <div className="mx-auto mt-3 max-w-xl rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-center text-sm font-bold text-blue-900">
                {takeoverMessage}
              </div>
            )}

            <div className="mt-5 rounded-2xl border bg-slate-50 p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-lg font-black">Heute bereits übernommen</h3>
                <span className="rounded-full bg-white px-3 py-1 text-sm font-black text-blue-800">{takeoverListToday.length}</span>
              </div>
              {takeoverListToday.length === 0 ? (
                <div className="rounded-xl border bg-white p-3 text-sm font-semibold text-slate-500">
                  Heute noch keine Kunden übernommen.
                </div>
              ) : (
                <div className="max-h-72 overflow-auto rounded-xl border bg-white">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="sticky top-0 bg-slate-100">
                      <tr className="border-b text-xs uppercase text-slate-500">
                        <th className="px-3 py-2">Kundennummer</th>
                        <th className="px-3 py-2">Kunde</th>
                        <th className="px-3 py-2">Artikelgruppe</th>
                        <th className="px-3 py-2 text-right">Übernahme</th>
                      </tr>
                    </thead>
                    <tbody>
                      {takeoverListToday.map((order) => (
                        <tr key={order.id} className="border-b last:border-b-0">
                          <td className="px-3 py-2 font-mono">{order.customer_number}</td>
                          <td className="px-3 py-2 font-bold">{order.customer_name}</td>
                          <td className="px-3 py-2">{order.takeoverGroups}</td>
                          <td className="px-3 py-2 text-right font-bold">{order.takeoverTime}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {view === "waschplan" && (
          <section className={`grid ${fixedView ? "grid-cols-3 gap-2" : "gap-5 lg:grid-cols-3"}`}>
            {WASH_CATEGORIES.map((cat) => {
              const rows = washRowsForCategory(cat);

              return (
                <div key={cat} className={`${fixedView ? "rounded-2xl p-2" : "rounded-3xl p-4"} border-4 ${categoryStyle(cat, false)}`}>
                  <h2 className={`${fixedView ? "mb-2 text-xl" : "mb-4 text-2xl"} border-b-2 border-current pb-2 text-center font-black`}>
                    <span className="mr-2">{CAT_ICON[cat]}</span>{cat}
                  </h2>
                  <div className="grid gap-2">
                    {rows.map((row, index) => (
                      <WashCard
                        key={`${row.groupKey}-${cat}`}
                        row={row}
                        category={cat}
                        compact={fixedView}
                        canMoveUp={index > 0}
                        canMoveDown={index < rows.length - 1}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {view === "station" && (
          <section className="grid gap-5 lg:grid-cols-[300px_1fr]">
            {(!fixedView || takeoverMode) && (
              <aside className="space-y-2 rounded-3xl border bg-white p-4">
                <b>Station auswählen</b>
                {STATIONS.map((s) => (
                  <Button key={s.key} className="w-full text-left" active={activeStation.key === s.key} onClick={() => setActiveStation(s)}>
                    <div>{s.name}</div><small>{s.items.join(" • ")}</small>
                  </Button>
                ))}
              </aside>
            )}

            <div className={`rounded-3xl border bg-white p-4 ${fixedView && !takeoverMode ? "lg:col-span-2" : ""}`}>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-2xl font-black">{activeStation.name}</h2>
                <Input placeholder="Suchen" value={stationSearch} onChange={(e) => setStationSearch(e.target.value)} />
              </div>

              <div className="grid gap-2 md:grid-cols-3 xl:grid-cols-4">
                {stationOrders.map((order) => {
                  const relevant = enabledItemsForOrder(order)
                    .filter((i) => activeStation.items.includes(i.subcategory) && i.washed_at)
                    .sort((a, b) => activeStation.items.indexOf(a.subcategory) - activeStation.items.indexOf(b.subcategory));

                  const groupedRelevant = Object.values(
                    relevant.reduce((acc, item) => {
                      const label = displaySubcategory(item.subcategory);
                      if (!acc[label]) acc[label] = { label, items: [] };
                      acc[label].items.push(item);
                      return acc;
                    }, {})
                  );

                  return (
                    <div key={order.id} className="rounded-xl border bg-white p-3">
                      <div className="mb-2">
                        <span className="text-sm">{order.customer_number}</span> <b>{order.customer_name}</b>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {groupedRelevant.map((group) => {
                          const done = group.items.every((item) => item.is_done);
                          return (
                            <button
                              key={group.label}
                              type="button"
                              onClick={() => toggleStationGroup(group.items)}
                              className={`rounded-lg border px-3 py-2 text-xs font-bold ${done ? "bg-green-100" : "bg-yellow-50"}`}
                            >
                              {done ? "✅" : "⭕"} {group.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {view === "monitor" && (
          <section className="rounded-3xl border bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-black">Verpackungsmonitor</h2>
                <p className="text-slate-500">Reine Übersicht aller übernommenen Kunden und ihres Waschstatus.</p>
              </div>
              <div className="rounded-full bg-slate-100 px-3 py-1 text-sm font-black text-slate-700">
                {packagingInfoRows.length} Kunden
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border">
              <table className="w-full min-w-[880px] border-collapse text-left">
                <thead className="bg-slate-100 text-sm">
                  <tr>
                    <th className="px-4 py-3">Kundennummer</th>
                    <th className="px-4 py-3">Kunde</th>
                    <th className="px-4 py-3">Übernommen</th>
                    <th className="px-4 py-3">Artikelgruppen</th>
                    <th className="px-4 py-3">Bereits gewaschen</th>
                  </tr>
                </thead>
                <tbody>
                  {packagingInfoRows.map((order) => {
                    const noWashRequired = order.washTotal === 0;
                    const fullyWashed = order.washTotal > 0 && order.washed === order.washTotal;
                    const partiallyWashed = order.washed > 0 && !fullyWashed;
                    return (
                      <tr key={order.id} className="border-t text-sm">
                        <td className="px-4 py-3 font-mono font-bold">{order.customer_number}</td>
                        <td className="px-4 py-3">
                          <div className="font-black">{order.customer_name}</div>
                          {order.info && <div className="mt-1 text-xs font-semibold text-blue-800">{order.info}</div>}
                        </td>
                        <td className="px-4 py-3 font-semibold">{fmtDateTime(order.created_at)}</td>
                        <td className="px-4 py-3 font-semibold">{order.groups}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full border px-3 py-1 font-black ${
                            noWashRequired
                              ? "border-slate-300 bg-slate-100 text-slate-700"
                              : fullyWashed
                                ? "border-emerald-300 bg-emerald-100 text-emerald-800"
                                : partiallyWashed
                                  ? "border-blue-300 bg-blue-100 text-blue-800"
                                  : "border-amber-300 bg-amber-100 text-amber-800"
                          }`}>
                            {noWashRequired ? "Kein Waschgang" : fullyWashed ? "Gewaschen" : `${order.washed}/${order.washTotal} gewaschen`}
                          </span>
                          {order.latestWashedAt && <div className="mt-1 text-xs font-semibold text-slate-500">{fmtDateTime(order.latestWashedAt)}</div>}
                        </td>
                      </tr>
                    );
                  })}
                  {!packagingInfoRows.length && (
                    <tr>
                      <td colSpan="5" className="px-4 py-10 text-center font-semibold text-slate-500">Keine übernommenen Kunden vorhanden.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {view === "luftbild" && (
          <section className="rounded-3xl border bg-white p-5">
            <div className="mb-4 flex justify-between">
              <div><h2 className="text-2xl font-black">Luftbild Container</h2><p className="text-slate-500">Gelb = in Bearbeitung, Grün = fertig</p></div>
              <Button onClick={removeAllFinished}>Fertige Aufträge entfernen</Button>
            </div>
            <div className="grid grid-cols-5 gap-4">
              {ROWS.map((row) => (
                <div key={row} className="rounded-2xl border bg-slate-50 p-3">
                  <h3 className="mb-3 text-center font-black">Reihe {row}</h3>
                  <div className="grid gap-2">
                    {Array.from({ length: PLACES }, (_, i) => {
                      const place = i + 1;
                      const cont = containers.find((c) => c.row_number === row && c.place_number === place);
                      const order = cont ? orders.find((o) => o.id === cont.order_id) : null;
                      const color = !cont ? "bg-white border-dashed text-slate-400" : cont.status === "fertig" ? "bg-green-50 border-green-300 cursor-pointer" : "bg-yellow-50 border-yellow-300";
                      return (
                        <div key={place} onClick={() => cont?.status === "fertig" && removeContainer(cont)} className={`min-h-24 rounded-xl border p-2 text-xs ${color}`}>
                          {cont && order ? (
                            <>
                              <b>{order.customer_number}</b>
                              <b className="block break-words">{order.customer_name}</b>
                              <div className="mt-1 rounded bg-white/60 px-1">{cont.container_type}</div>
                              {cont.status === "fertig" && <div className="mt-1 text-center text-[10px] font-bold text-green-700">Antippen zum Entfernen</div>}
                            </>
                          ) : <div className="text-center">{place}</div>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {view === "touren" && (
          <section className="space-y-5">
            <div className="rounded-3xl border bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-black">Fertige Kunden</h2>
                  <p className="text-slate-500">Alle abgeschlossenen fertigen Kunden, aufsteigend nach Kundennummer.</p>
                </div>
                <div className="text-sm font-semibold text-slate-500">
                  {new Date().toLocaleDateString("de-AT")}
                </div>
              </div>

              {tourRows.length === 0 ? (
                <div className="rounded-2xl border border-dashed bg-slate-50 p-8 text-center text-slate-500">
                  Noch keine fertigen Kunden abgeschlossen.
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {[...tourRows]
                    .sort((a, b) => String(a.customer_number).localeCompare(String(b.customer_number), "de", { numeric: true }))
                    .map((row) => (
                      <div key={row.id} className="rounded-xl border bg-white p-3 shadow-sm">
                        <div className="grid grid-cols-[90px_1fr] gap-2">
                          <span className="font-mono font-semibold">{row.customer_number}</span>
                          <b className="break-words">{row.customer_name}</b>
                        </div>
                        {row.putzereiOpen && (
                          <div className="mt-2 inline-flex rounded-full bg-violet-100 px-3 py-1 text-sm font-black text-violet-800">
                            P
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>
          </section>
        )}

        {view === "personalplanung" && (
          <section className="space-y-2">
            <div className="rounded-2xl border bg-white p-3 shadow-sm">
              <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-xl font-black">Personalplanung</h2>
                  <div className={`mt-1 text-xs font-bold ${personnelSyncStatus === "connected" ? "text-emerald-700" : "text-amber-700"}`}>
                    {personnelSyncStatus === "connected" ? "Zentral gespeichert" : personnelSyncStatus === "setup_required" ? "Supabase-Einrichtung fehlt" : personnelSyncStatus === "loading" ? "Zentrale Planung wird geladen" : "Derzeit nur lokal gespeichert"}
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-1.5">
                  {Object.entries(PERSONNEL_DEPARTMENTS).map(([deptKey, dept]) => (
                    <Button
                      key={deptKey}
                      active={personalDepartment === deptKey}
                      onClick={() => {
                        setPersonalDepartment(deptKey);
                        setExchangeTargetDept(deptKey === "waescherei" ? "putzerei" : "waescherei");
                        setExchangeEmployeeName("");
                      }}
                    >
                      {dept.label}
                    </Button>
                  ))}
                  <Input type="date" value={personalDate} onChange={(e) => setPersonalDate(e.target.value)} />
                  <span className="self-center text-xs font-bold text-slate-500">Kopieren von:</span>
                  <Input type="date" value={copyPersonalDate} onChange={(e) => setCopyPersonalDate(e.target.value)} />
                  <Button onClick={copyWholePersonalDay}>Tag kopieren</Button>
                  <Button onClick={() => openPersonnelEmployeeEditor()}>Mitarbeiter bearbeiten</Button>
                  <Button onClick={openPersonnelDepartmentEditor}>Abteilungen bearbeiten</Button>
                  <Button onClick={openPersonnelShiftEditor}>Schichtzeiten bearbeiten</Button>
                  <div className="flex items-center rounded-xl border bg-slate-50 p-1">
                    <span className="px-2 text-xs font-black text-slate-600">Umsatz:</span>
                    {PERSONNEL_DAY_STRENGTHS.map((strength) => (
                      <button
                        type="button"
                        key={strength.key}
                        onClick={() => setPersonnelDayStrength(strength.key)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-black ${getPersonnelDayStrength() === strength.key ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-white"}`}
                      >
                        {strength.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={applyPersonnelSuggestions}
                    className="rounded-xl border border-green-900 bg-green-700 px-4 py-2 text-sm font-black text-white hover:bg-green-800 active:scale-[0.98]"
                  >
                    KI-Vorschlag erstellen
                  </button>
                  <VoiceAssignmentButton active={personnelVoiceListening} onClick={togglePersonnelVoiceAssignment} />
                </div>
              </div>

              <div className="mb-2 flex flex-wrap items-center gap-1.5 border-t border-slate-200 pt-2">
                <div className="grid min-w-[420px] flex-1 grid-cols-3 gap-1.5">
                  {PERSONNEL_SHIFTS.map((shift) => (
                    <Button key={shift.key} active={personalShift === shift.key} onClick={() => setPersonalShift(shift.key)}>
                      {getPersonnelShiftLabel(shift.key)}
                    </Button>
                  ))}
                </div>
                <Button
                  disabled={personalShift === "07-12"}
                  className={personalShift === "07-12" ? "cursor-not-allowed opacity-45" : ""}
                  onClick={copyPreviousShiftSafe}
                >
                  Vorherige Schicht übernehmen
                </Button>
                <Button onClick={clearPersonalPlanSafe}>Leeren</Button>
                <WhatsAppShareButton onClick={sharePersonnelOverviewPdf} />
              </div>

              {personnelVoiceStatus && (
                <div className={`mb-2 text-sm font-black ${personnelVoiceListening ? "text-red-700" : "text-emerald-800"}`} role="status">
                  {personnelVoiceStatus}
                </div>
              )}

              <div className="grid gap-3 xl:grid-cols-[310px_1fr]">
                {PersonnelSidePanel()}
                {PersonnelMapOverview({ compact: true })}
              </div>

              {false && <div className="mb-4 rounded-2xl border bg-slate-50 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-black">Personalstatistik Urlaub / ZA / Krank</h3>
                    <p className="text-xs text-slate-500">Auswertung der gespeicherten Einteilungstage je Abteilung.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Input type="date" value={personalStatsFrom} onChange={(e) => setPersonalStatsFrom(e.target.value)} />
                    <Input type="date" value={personalStatsTo} onChange={(e) => setPersonalStatsTo(e.target.value)} />
                    <Button onClick={printAbsenceStats}>Statistik drucken</Button>
                  </div>
                </div>

                <div className="grid gap-2 md:grid-cols-3">
                  <div className="rounded-xl border bg-white p-3">
                    <small>Urlaub</small>
                    <div className="text-2xl font-black">
                      {absenceStatsRows().reduce((sum, r) => sum + r.urlaub, 0)}
                    </div>
                  </div>
                  <div className="rounded-xl border bg-white p-3">
                    <small>Zeitausgleich</small>
                    <div className="text-2xl font-black">
                      {absenceStatsRows().reduce((sum, r) => sum + r.za, 0)}
                    </div>
                  </div>
                  <div className="rounded-xl border bg-white p-3">
                    <small>Krank</small>
                    <div className="text-2xl font-black">
                      {absenceStatsRows().reduce((sum, r) => sum + r.krank, 0)}
                    </div>
                  </div>
                </div>
              </div>}

              {false && PersonnelMapOverview({})}

              {false && <div className="grid gap-5 lg:grid-cols-[310px_1fr]">
                <aside className="rounded-3xl border bg-slate-50 p-3">
                  <h3 className="mb-2 text-lg font-black">Mitarbeiter</h3>

                  <div
                    className="mb-3 rounded-xl border bg-white p-2"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => dragEmployee && setEmployeeToSection(dragEmployee, "pool")}
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <div className="text-sm font-black">Nicht eingeteilt</div>
                      <div className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold">
                        {getUnassignedEmployees().length}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1">
                      {getUnassignedEmployees().map((emp) => (
                        <div
                          key={emp.name}
                          draggable
                          onDragStart={() => setDragEmployee(emp.name)}
                          className="cursor-grab rounded-md border bg-slate-50 px-2 py-1"
                        >
                          <div className="text-[11px] font-black leading-tight">{emp.name}</div>
                          <div className="text-[9px] text-slate-500 leading-none">
                            {emp.hours ? `${emp.hours} h` : "Chef"}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {[
                    { key: "urlaub", title: "Urlaub" },
                    { key: "za", title: "Zeitausgleich" },
                    { key: "krank", title: "Krank" },
                  ].map((zone) => {
                    const zoneEmployees = getSortedEmployees(
                      currentEmployees().filter((emp) => getEmployeeAssignment(emp.name) === zone.key)
                    );

                    return (
                      <div
                        key={zone.key}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => dragEmployee && movePersonnelEmployeeManually(dragEmployee, zone.key)}
                        className="mb-3 rounded-xl border bg-white p-2"
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <div className="text-sm font-black">{zone.title}</div>
                          <div className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold">
                            {zoneEmployees.length}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-1">
                          {zoneEmployees.map((emp) => (
                            <div
                              key={emp.name}
                              draggable
                              onDragStart={() => setDragEmployee(emp.name)}
                              className="cursor-grab rounded-md border bg-slate-50 px-2 py-1"
                            >
                              <div className="text-[11px] font-black leading-tight">{emp.name}</div>
                              <div className="text-[9px] text-slate-500 leading-none">
                                {emp.hours ? `${emp.hours} h` : "Chef"}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}

                  <div className="mb-3 rounded-xl border bg-white p-2">
                    <div className="mb-2 text-sm font-black">Mitarbeiter tauschen</div>
                    <select
                      className="mb-1 w-full rounded-xl border border-slate-300 px-2 py-1 text-sm"
                      value={exchangeEmployeeName}
                      onChange={(e) => setExchangeEmployeeName(e.target.value)}
                    >
                      <option value="">Mitarbeiter wählen</option>
                      {getSortedEmployees(currentEmployees()).map((emp) => (
                        <option key={emp.name} value={emp.name}>{emp.name}</option>
                      ))}
                    </select>
                    <select
                      className="mb-2 w-full rounded-xl border border-slate-300 px-2 py-1 text-sm"
                      value={exchangeTargetDept}
                      onChange={(e) => setExchangeTargetDept(e.target.value)}
                    >
                      {Object.entries(PERSONNEL_DEPARTMENTS)
                        .filter(([deptKey]) => deptKey !== personalDepartment)
                        .map(([deptKey, dept]) => (
                          <option key={deptKey} value={deptKey}>{dept.label}</option>
                        ))}
                    </select>
                    <Button className="w-full py-1" onClick={exchangeEmployeeDepartment}>
                      Verschieben
                    </Button>
                  </div>

                  <div className="rounded-xl border bg-white p-2">
                    <div className="mb-2 text-sm font-black">Mitarbeiter anlegen</div>
                    <div className="grid grid-cols-[1fr_70px] gap-1">
                      <Input
                        className="px-2 py-1 text-sm"
                        placeholder="Name"
                        value={newEmployeeName}
                        onChange={(e) => setNewEmployeeName(e.target.value)}
                      />
                      <Input
                        className="px-2 py-1 text-sm"
                        placeholder="Std."
                        value={newEmployeeHours}
                        onChange={(e) => setNewEmployeeHours(e.target.value)}
                      />
                    </div>
                    <Button className="mt-2 w-full py-1" onClick={addPersonnelEmployee}>
                      Mitarbeiter hinzufügen
                    </Button>
                  </div>
                </aside>

                <div className="space-y-3">
                  {currentGroups().map((group) => (
                    <div key={group.name} className="rounded-2xl border bg-white p-2">
                      <h3 className="mb-2 border-b pb-1 text-lg font-black text-slate-800">{group.name}</h3>

                      <div className="grid auto-rows-min gap-2 xl:grid-cols-3 2xl:grid-cols-6">
                        {group.sections.map((sectionName) => {
                          const section = currentSections().find((s) => s.name === sectionName);
                          if (!section) return null;

                          const target = getSectionTarget(section);
                          const assigned = getEmployeesInSection(section.name);

                          return (
                            <div
                              key={section.name}
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={() => dragEmployee && movePersonnelEmployeeManually(dragEmployee, section.name)}
                              className={`rounded-xl border p-1 ${getSectionColor(section)}`}
                            >
                              <div className="mb-1 flex items-start justify-between gap-1">
                                <div>
                                  <button
                                    type="button"
                                    className="text-left text-[13px] font-black leading-tight hover:text-blue-700 hover:underline"
                                    title="Startzeit für diesen Tag ändern"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      openPersonnelStartTimeEditor(section, personalDepartment);
                                    }}
                                  >
                                    {section.name}
                                  </button>
                                  <div className="text-[10px] font-bold leading-tight">
                                    Soll: {target === null ? "bei Bedarf" : target} | Ist: {assigned.length}
                                  </div>
                                </div>
                                <div className="text-lg leading-none">
                                  {target === null ? "⚪" : assigned.length < target ? "🔴" : assigned.length > target ? "🟡" : "🟢"}
                                </div>
                              </div>

                              <div className="space-y-1">
                                {assigned.map((name) => {
                                  const emp = currentEmployees().find((e) => e.name === name);
                                  return (
                                    <div
                                      key={name}
                                      draggable
                                      onDragStart={() => setDragEmployee(name)}
                                      className="cursor-grab rounded-md border bg-white px-1 py-[1px]"
                                    >
                                      <div className="text-[11px] font-black leading-tight">{name}</div>
                                      <div className="text-[9px] text-slate-500 leading-none">{emp?.hours ? `${emp.hours} h/Woche` : "Chef"}</div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>}
            </div>
          </section>
        )}

        {view === "personaldisplay" && (
          <section className="relative overflow-hidden" style={{ height: `calc(100vh - ${personnelTvHeaderHeight}px)` }}>
            <div
              className="absolute top-0 space-y-2"
              style={{
                left: "50%",
                marginLeft: `${-personnelTvDesignWidth / 2}px`,
                width: `${personnelTvDesignWidth}px`,
                transform: `scale(${personnelTvScale})`,
                transformOrigin: "top center",
              }}
            >
              <div className="flex items-center justify-between rounded-lg border bg-white px-5 py-2 shadow-sm">
                <div>
                  <h2 className="text-base font-black text-slate-600">Aktuelle Einteilung Wäscherei + Putzerei</h2>
                  <div className="text-3xl font-black leading-tight text-slate-950">
                    {new Date(`${personalDate}T12:00:00`).toLocaleDateString("de-AT", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" })}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-4xl font-black leading-tight">{getPersonnelShiftLabel(personalShift)}</div>
                  <div className={`text-xs font-black ${personnelSyncStatus === "connected" ? "text-emerald-700" : "text-red-700"}`}>
                    {personnelSyncStatus === "connected" ? "Automatisch aktuell" : personnelSyncStatus === "waiting" ? "Warte auf die erste Planung" : personnelSyncStatus === "setup_required" ? "Supabase-Einrichtung fehlt" : "Verbindung wird hergestellt"}
                  </div>
                </div>
              </div>
              <div className="pointer-events-none">{CombinedPersonnelFloorPlan()}</div>
            </div>
          </section>
        )}

        {view === "personalmonitor" && (
          <section className="space-y-2">
            <div className="rounded-xl border bg-white px-4 py-3 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-black">Personalübersicht Wäscherei + Putzerei</h2>
                  <div className={`text-xs font-black ${personnelSyncStatus === "connected" ? "text-emerald-700" : "text-amber-700"}`}>
                    {personnelSyncStatus === "connected" ? "Zentral gespeichert und automatisch aktuell" : personnelSyncStatus === "setup_required" ? "Supabase-Einrichtung fehlt" : "Verbindung wird hergestellt"}
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-1.5">
                  {!floorPlanEditMode && (
                    <>
                      {Object.entries(PERSONNEL_DEPARTMENTS).map(([deptKey, dept]) => (
                        <Button
                          key={deptKey}
                          active={personalDepartment === deptKey}
                          onClick={() => {
                            setPersonalDepartment(deptKey);
                            setExchangeTargetDept(deptKey === "waescherei" ? "putzerei" : "waescherei");
                            setExchangeEmployeeName("");
                          }}
                        >
                          {dept.label}
                        </Button>
                      ))}
                      <Input type="date" value={personalDate} onChange={(event) => setPersonalDate(event.target.value)} />
                      <span className="self-center text-xs font-bold text-slate-500">Kopieren von:</span>
                      <Input type="date" value={copyPersonalDate} onChange={(event) => setCopyPersonalDate(event.target.value)} />
                      <Button onClick={copyWholePersonalDay}>Tag kopieren</Button>
                      <Button onClick={() => openPersonnelEmployeeEditor()}>Mitarbeiter bearbeiten</Button>
                      <Button onClick={openPersonnelDepartmentEditor}>Abteilungen bearbeiten</Button>
                      <Button onClick={openPersonnelShiftEditor}>Schichtzeiten bearbeiten</Button>
                      <div className="flex items-center rounded-xl border bg-slate-50 p-1">
                        <span className="px-2 text-xs font-black text-slate-600">Umsatz:</span>
                        {PERSONNEL_DAY_STRENGTHS.map((strength) => (
                          <button
                            type="button"
                            key={strength.key}
                            onClick={() => setPersonnelDayStrength(strength.key)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-black ${getPersonnelDayStrength() === strength.key ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-white"}`}
                          >
                            {strength.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={applyPersonnelSuggestions}
                        className="rounded-xl border border-green-900 bg-green-700 px-4 py-2 text-sm font-black text-white hover:bg-green-800 active:scale-[0.98]"
                      >
                        KI-Vorschlag erstellen
                      </button>
                      <VoiceAssignmentButton active={personnelVoiceListening} onClick={togglePersonnelVoiceAssignment} />
                      <Button active onClick={beginFloorPlanEdit}>
                        Positionen bearbeiten
                      </Button>
                    </>
                  )}
                  {floorPlanEditMode && (
                    <>
                      <Button onClick={resetFloorPlanDraft}>Standardpositionen</Button>
                      <Button onClick={cancelFloorPlanEdit}>Abbrechen</Button>
                      <Button active onClick={saveFloorPlanPositions}>
                        Positionen speichern
                      </Button>
                    </>
                  )}
                </div>
              </div>
              {!floorPlanEditMode && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-200 pt-2">
                  <div className="grid min-w-[420px] flex-1 grid-cols-3 gap-1.5">
                    {PERSONNEL_SHIFTS.map((shift) => (
                      <Button key={shift.key} active={personalShift === shift.key} onClick={() => setPersonalShift(shift.key)}>
                        {getPersonnelShiftLabel(shift.key)}
                      </Button>
                    ))}
                  </div>
                  <Button
                    disabled={personalShift === "07-12"}
                    className={personalShift === "07-12" ? "cursor-not-allowed opacity-45" : ""}
                    onClick={copyPreviousShiftSafe}
                  >
                    Vorherige Schicht übernehmen
                  </Button>
                  <Button onClick={clearPersonalPlanSafe}>Leeren</Button>
                  <WhatsAppShareButton onClick={sharePersonnelOverviewPdf} />
                </div>
              )}
              {!floorPlanEditMode && personnelVoiceStatus && (
                <div className={`mt-2 text-sm font-black ${personnelVoiceListening ? "text-red-700" : "text-emerald-800"}`} role="status">
                  {personnelVoiceStatus}
                </div>
              )}
            </div>
            {CombinedPersonnelFloorPlan({ editable: floorPlanEditMode, assignmentsEditable: !floorPlanEditMode })}
          </section>
        )}

        {view === "stats" && (
          <section className="rounded-3xl border bg-white p-6">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div><h2 className="text-2xl font-black">Statistiken</h2><p className="text-slate-500">Verpackungszeit je Kunde</p></div>
              <div className="flex gap-2">
                <Input type="date" value={statsDate} onChange={(e) => setStatsDate(e.target.value)} />
                <Input type="time" value={statsFrom} onChange={(e) => setStatsFrom(e.target.value)} />
                <Input type="time" value={statsTo} onChange={(e) => setStatsTo(e.target.value)} />
              </div>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100">
                <tr><th className="p-3">Datum</th><th className="p-3">Nr.</th><th className="p-3">Kunde</th><th className="p-3">Übernahme</th><th className="p-3">Fertig</th><th className="p-3">Zeit</th></tr>
              </thead>
              <tbody>
                {statsRows.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="p-3">{new Date(r.completed_at).toLocaleDateString("de-AT")}</td>
                    <td className="p-3">{r.customer_number}</td>
                    <td className="p-3 font-semibold">{r.customer_name}</td>
                    <td className="p-3">{fmtTime(r.accepted_at)}</td>
                    <td className="p-3">{fmtTime(r.completed_at)}</td>
                    <td className="p-3 font-semibold">{r.duration_minutes} Min.</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {view === "stammdaten" && (
          <section className="rounded-3xl border bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div><h2 className="text-2xl font-black">Stammdaten Kunden</h2><p className="text-slate-500">Pro Kunde festlegen, welche Unterkategorien bei den Stationen sichtbar sind.</p></div>
              <Input placeholder="Kunde suchen" value={masterSearch} onChange={(e) => setMasterSearch(e.target.value)} />
            </div>
            <div className="max-h-[650px] overflow-auto rounded-2xl border">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-slate-100">
                  <tr><th className="p-3">Kundennummer</th><th className="p-3">Name</th><th className="p-3">Unterkategorien</th><th className="p-3 text-right">Aktion</th></tr>
                </thead>
                <tbody>
                  {customers.filter((c) => !masterSearch || c.customer_number.includes(masterSearch) || c.customer_name.toLowerCase().includes(masterSearch.toLowerCase())).map((c) => (
                    <tr key={c.id} className="border-t align-top">
                      <td className="p-3 font-semibold">{c.customer_number}</td>
                      <td className="p-3 font-semibold">{c.customer_name}</td>
                      <td className="p-3">
                        <div className="grid gap-2 md:grid-cols-3">
                          {ALL_SUBCATEGORIES.map((sub) => (
                            <label key={sub} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1 ${isArticleEnabled(c.customer_number, sub) ? "bg-green-50 border-green-200" : "bg-slate-50 text-slate-400"}`}>
                              <input type="checkbox" checked={isArticleEnabled(c.customer_number, sub)} onChange={() => toggleCustomerArticle(c.customer_number, sub)} />
                              <span>{sub}</span>
                            </label>
                          ))}
                        </div>
                      </td>
                      <td className="p-3 text-right"><Button className="border-red-200 bg-red-50 text-red-700" onClick={() => deleteMasterCustomer(c)}>Löschen</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {view === "leitung" && (
          <section className="space-y-5">
            <div className="rounded-3xl border bg-white p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-black">Produktionsleitung</h2>
                  <p className="text-slate-500">Kunden nach letztem Produktionsstatus und Zeitraum filtern.</p>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <button
                    type="button"
                    onClick={() => setLeitungDeleteModal(true)}
                    className="rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-sm font-black text-red-800 hover:bg-red-100"
                  >
                    Kunden löschen
                  </button>
                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Status</label>
                    <select
                      className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold"
                      value={leitungStatusFilter}
                      onChange={(e) => setLeitungStatusFilter(e.target.value)}
                    >
                      <option value="alle">Alle</option>
                      <option value="uebernommen">Uebernommen</option>
                      <option value="gewaschen">Gewaschen</option>
                      <option value="fertig">Fertig</option>
                      <option value="auf_tour">Auf der Tour</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Von</label>
                    <Input type="date" value={leitungDateFrom} onChange={(e) => setLeitungDateFrom(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Bis</label>
                    <Input type="date" value={leitungDateTo} onChange={(e) => setLeitungDateTo(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Sortierung</label>
                    <select
                      className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold"
                      value={leitungSort}
                      onChange={(e) => setLeitungSort(e.target.value)}
                    >
                      <option value="customer_asc">Kundennummer aufsteigend</option>
                      <option value="customer_desc">Kundennummer absteigend</option>
                      <option value="status_time">Letzter Status zuerst</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="p-3">Kundennummer</th>
                      <th className="p-3">Kunde</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Letzter Status</th>
                      <th className="p-3">Waschen</th>
                      <th className="p-3">Verpacken</th>
                      <th className="p-3">Container/Packerl</th>
                      <th className="p-3">Zusatz</th>
                      <th className="p-3">Tour</th>
                      <th className="p-3">Korrektur</th>
                    </tr>
                  </thead>
                  <tbody>
                    {productionRows.map(({ order, status, details }) => (
                      <tr key={order.id} className="border-t">
                        <td className="p-3 font-mono font-semibold">{order.customer_number}</td>
                        <td className="p-3">
                          <b>{order.customer_name}</b>
                          {order.info && (
                            <div className="mt-1 rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-900">
                              i {order.info}
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <span className={`inline-flex rounded-full border px-3 py-1 font-black ${status.className}`}>
                            {status.label}
                          </span>
                        </td>
                        <td className="p-3 font-semibold">{fmtDateTime(status.changedAt)}</td>
                        <td className="p-3 font-semibold">{details.washed}/{details.washTotal}</td>
                        <td className="p-3 font-semibold">{details.packed}/{details.packTotal}</td>
                        <td className="p-3 font-black">{order.container_count || "-"}</td>
                        <td className="p-3">
                          {details.putzereiOpen ? (
                            <span className="rounded-full bg-violet-100 px-3 py-1 font-black text-violet-800">P</span>
                          ) : "-"}
                        </td>
                        <td className="p-3">
                          {order.status === "auf_tour" ? (
                            <span className="rounded-full bg-violet-100 px-3 py-1 font-black text-violet-800">
                              Tour {order.tour_number || "-"}
                            </span>
                          ) : "-"}
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
                              value={status.key}
                              onChange={(e) => changeProductionStatus(order, e.target.value)}
                            >
                              <option value="uebernommen">Uebernommen</option>
                              <option value="gewaschen">Gewaschen</option>
                              <option value="fertig">Fertig</option>
                              <option value="auf_tour">Auf der Tour</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => archiveProductionOrder(order)}
                              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-black text-red-700 hover:bg-red-100"
                            >
                              Archivieren
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!productionRows.length && (
                      <tr>
                        <td className="p-6 text-center font-semibold text-slate-500" colSpan="10">
                          Keine Kunden im gewaehlten Zeitraum.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {false && view === "leitung" && (
          <section className="space-y-5">
            <div className="grid gap-5 md:grid-cols-4">
              <div className="rounded-2xl border bg-white p-5">
                <small>Waschplan</small>
                <div className="text-3xl font-black">
                  {WASH_CATEGORIES.reduce((sum, c) => sum + washRowsForCategory(c).length, 0)}
                </div>
              </div>
              <div className="rounded-2xl border bg-white p-5">
                <small>In Bearbeitung</small>
                <div className="text-3xl font-black">{workingRows.length}</div>
              </div>
              <div className="rounded-2xl border bg-white p-5">
                <small>Fertig</small>
                <div className="text-3xl font-black">{finishedRows.length}</div>
              </div>
              <div className="rounded-2xl border bg-white p-5">
                <small>Auf der Tour</small>
                <div className="text-3xl font-black">{tourRows.length}</div>
              </div>
            </div>

            <div className="rounded-3xl border bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-black">Produktionsstatus je Kunde</h2>
                  <p className="text-slate-500">
                    Übernommen → Gewaschen → Fertig → Auf der Tour. Mit ↑ ↓ kann die Reihenfolge geändert werden.
                  </p>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="p-3">Reihenfolge</th>
                      <th className="p-3">Kundennummer</th>
                      <th className="p-3">Kunde</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Waschen</th>
                      <th className="p-3">Verpacken</th>
                      <th className="p-3">Container/Packerl</th>
                      <th className="p-3">Zusatz</th>
                      <th className="p-3">Tour</th>
                      <th className="p-3 text-right">Verschieben</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedProductionOrders.map((order, index) => {
                      const status = getCustomerProductionStatus(order);
                      const details = getCustomerStatusDetails(order);
                      return (
                        <tr key={order.id} className="border-t">
                          <td className="p-3 font-semibold">{index + 1}</td>
                          <td className="p-3 font-mono font-semibold">{order.customer_number}</td>
                          <td className="p-3">
                            <b>{order.customer_name}</b>
                            {order.info && (
                              <div className="mt-1 rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-900">
                                ℹ {order.info}
                              </div>
                            )}
                          </td>
                          <td className="p-3">
                            <span className={`inline-flex rounded-full border px-3 py-1 font-black ${status.className}`}>
                              {status.label}
                            </span>
                          </td>
                          <td className="p-3 font-semibold">
                            {details.washed}/{details.washTotal}
                          </td>
                          <td className="p-3 font-semibold">
                            {details.packed}/{details.packTotal}
                          </td>
                          <td className="p-3 font-black">
                            {order.container_count || "-"}
                          </td>
                          <td className="p-3">
                            {details.putzereiOpen ? (
                              <span className="rounded-full bg-violet-100 px-3 py-1 font-black text-violet-800">
                                P
                              </span>
                            ) : (
                              "-"
                            )}
                          </td>
                          <td className="p-3">
                            {order.status === "auf_tour" ? (
                              <span className="rounded-full bg-violet-100 px-3 py-1 font-black text-violet-800">
                                Tour {order.tour_number || "-"}
                              </span>
                            ) : (
                              "-"
                            )}
                          </td>
                          <td className="p-3">
                            <div className="flex justify-end gap-2">
                              <Button onClick={() => moveOrder(order, -1)}>↑</Button>
                              <Button onClick={() => moveOrder(order, 1)}>↓</Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function ExternalAccessPortal() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [recoveryMode, setRecoveryMode] = useState(isPasswordSetupLink);
  const [permission, setPermission] = useState({userId:null,state:"loading"});
  const requestedCare = new URLSearchParams(window.location.search).get("view") === "pflegehilfe";
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [loginMessage, setLoginMessage] = useState("");
  const [resetBusy, setResetBusy] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session || null);
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY") setRecoveryMode(true);
      setSession(nextSession);
      setLoading(false);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user?.id || null;
  useEffect(() => {
    let active = true;
    if (!userId) { setPermission({userId:null,state:"loading"}); return () => {active=false;}; }
    setPermission({userId,state:"loading"});
    let running=false;
    const check=async(initial=false)=>{
      if(running||!active)return;
      running=true;
      try{
        const tables=["warenverfolgung_viewers","monitor_user_admins","fleet_viewers","fleet_editors","personnel_leave_editors","warenverfolgung_tourplan_bearbeiter"];
        const results=await Promise.all(tables.map(table=>supabase.from(table).select("user_id").eq("user_id",userId).maybeSingle()));
        if(!active)return;
        if(results[0].error){if(initial)setPermission({userId,state:"error"});return;}
        const flags=results.map(result=>!result.error&&Boolean(result.data));
        setPermission({userId,state:flags[0]?"allowed":"denied",admin:flags[1],fleetRead:flags[2],fleetEdit:flags[3],leave:flags[4],tourplan:flags[5]});
      }catch{if(active&&initial)setPermission({userId,state:"error"});}
      finally{running=false;}
    };
    check(true);
    const refresh=()=>{if(document.visibilityState!=="hidden")check();};
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    const timer=window.setInterval(refresh,60000);
    return ()=>{active=false;window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);window.clearInterval(timer);};
  }, [userId]);
  const allowed = !!userId && permission.userId === userId && permission.state === "allowed";
  useEffect(()=>{ if(allowed&&!recoveryMode&&requestedCare)window.location.replace("/pflegehilfe"); },[allowed,recoveryMode,requestedCare]);

  const signIn = async (event) => {
    event.preventDefault();
    if (!email.trim() || !password) return;
    setLoginBusy(true);
    setLoginError("");
    try {
      const { error } = await supabase.auth.signInWithPassword({email:email.trim(),password});
      if (error) setLoginError("E-Mail-Adresse oder Passwort ist falsch.");
      else setPassword("");
    } catch {setLoginError("Anmeldung fehlgeschlagen. Bitte erneut versuchen.");}
    finally {setLoginBusy(false);}
  };

  const requestPasswordReset = async () => {
    if (!email.trim()) {
      setLoginError("Bitte zuerst die E-Mail-Adresse eingeben.");
      return;
    }
    setResetBusy(true);
    setLoginError("");
    setLoginMessage("");
    const redirectTo = `${window.location.origin}/`;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    if (error) {
      setLoginError("Der Link konnte nicht versendet werden. Bitte die E-Mail-Adresse prüfen.");
    } else {
      setLoginMessage("Ein neuer Link zum Ändern des Passworts wurde per E-Mail versendet.");
    }
    setResetBusy(false);
  };

  const changePassword = async (event) => {
    event.preventDefault();
    setLoginError("");
    if (!allowed) {setLoginError("Diese Einladung oder Passwortfreigabe ist nicht gültig.");return;}
    if (newPassword.length < 8) {
      setLoginError("Das neue Passwort muss mindestens 8 Zeichen lang sein.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setLoginError("Die beiden Passwörter stimmen nicht überein.");
      return;
    }
    setLoginBusy(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      setLoginError("Das Passwort konnte nicht geändert werden. Bitte einen neuen Link anfordern.");
      setLoginBusy(false);
      return;
    }
    window.history.replaceState({}, "", "/");
    setRecoveryMode(false);
    setNewPassword("");
    setConfirmPassword("");
    setLoginMessage("Das Passwort wurde gespeichert.");
    setLoginBusy(false);
  };

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-slate-50 text-lg font-black text-slate-600">Anmeldung wird geprüft</div>;
  }

  if (userId && (permission.userId !== userId || permission.state === "loading")) {
    return <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-slate-600">Berechtigung wird geprüft …</div>;
  }
  if (userId && !allowed) {
    return <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4"><div className="w-full max-w-md rounded-xl border bg-white p-6 text-center shadow"><h1 className="text-xl font-black">Zugang zum Produktionsmonitor</h1><p className="my-4 text-sm text-slate-600">{permission.state==="error"?"Berechtigung konnte nicht geprüft werden. Bitte neu anmelden.":"Dieses Konto ist noch nicht für den Produktionsmonitor freigeschaltet."}</p><Button onClick={()=>supabase.auth.signOut({scope:"local"})}>Abmelden</Button></div></div>;
  }
  if (recoveryMode && !userId) {
    return <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4"><div className="w-full max-w-md rounded-xl border bg-white p-6 text-center shadow"><h1 className="text-xl font-black">Link nicht mehr gültig</h1><p className="my-4 text-sm text-slate-600">Bitte einen neuen Einladungs- oder Passwortlink anfordern.</p><Button onClick={()=>{window.history.replaceState({},"","/");setRecoveryMode(false)}}>Zur Anmeldung</Button></div></div>;
  }
  if (recoveryMode) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 text-slate-900">
        <div className="w-full max-w-md rounded-xl border bg-white p-6 shadow-lg">
          <div className="mb-6 flex justify-center"><Logo /></div>
          <h1 className="text-center text-2xl font-black">Neues Passwort festlegen</h1>
          <p className="mt-1 text-center text-sm font-semibold text-slate-500">Geschützter externer Zugang</p>
          <form className="mt-6 space-y-3" onSubmit={changePassword}>
            <label className="block text-sm font-black text-slate-700">
              Neues Passwort
              <Input
                className="mt-1 w-full"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
              />
            </label>
            <label className="block text-sm font-black text-slate-700">
              Passwort wiederholen
              <Input
                className="mt-1 w-full"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </label>
            {loginError && <div className="rounded-md bg-red-50 px-3 py-2 text-sm font-bold text-red-700">{loginError}</div>}
            <Button type="submit" active className="w-full" disabled={loginBusy || !newPassword || !confirmPassword}>
              {loginBusy ? "Passwort wird gespeichert" : "Passwort speichern"}
            </Button>
          </form>
        </div>
      </div>
    );
  }

  if (allowed) return requestedCare?<div className="p-6">Pflegehilfe wird geöffnet …</div>:<App authenticatedPortal permissions={permission} />;

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 text-slate-900">
      <div className="w-full max-w-md rounded-xl border bg-white p-6 shadow-lg">
        <div className="mb-6 flex justify-center"><Logo /></div>
        <h1 className="text-center text-2xl font-black">DieTex Produktionsmonitor</h1>
        <p className="mt-1 text-center text-sm font-semibold text-slate-500">Geschützter externer Zugang</p>
        <form className="mt-6 space-y-3" onSubmit={signIn}>
          <label className="block text-sm font-black text-slate-700">
            E-Mail-Adresse
            <Input
              className="mt-1 w-full"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label className="block text-sm font-black text-slate-700">
            Passwort
            <Input
              className="mt-1 w-full"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          {loginError && <div className="rounded-md bg-red-50 px-3 py-2 text-sm font-bold text-red-700">{loginError}</div>}
          {loginMessage && <div className="rounded-md bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700">{loginMessage}</div>}
          <Button type="submit" active className="w-full" disabled={loginBusy || !email.trim() || !password}>
            {loginBusy ? "Anmeldung läuft" : "Anmelden"}
          </Button>
          <button
            type="button"
            className="w-full text-sm font-black text-blue-700 hover:underline disabled:text-slate-400"
            disabled={resetBusy}
            onClick={requestPasswordReset}
          >
            {resetBusy ? "E-Mail wird versendet" : "Passwort vergessen?"}
          </button>
        </form>
      </div>
    </div>
  );
}

// Preserve only established, dedicated production-display links. Normal interactive routes
// use the same authenticated session, including the former ?portal=personalplanung links.
const startupParams = new URLSearchParams(window.location.search);
const startupPath = window.location.pathname.replace(/\/+$/, "") || "/";
const startupView = startupParams.get("view") || "annahme";
const isKiosk = !startupParams.has("portal") && !isPasswordSetupLink && (
  /^\/personaldisplay(?:\/(07-12|12-15|15-schluss))?$/.test(startupPath)
  || startupView === "personaldisplay" || startupParams.get("display") === "waescherei-gang"
  || startupView === "expedit"
  || (startupParams.get("fixed") === "1" && ["annahme","uebernahme","waschplan","monitor","station","touren"].includes(startupView))
);
ReactDOM.createRoot(document.getElementById("root")).render(isKiosk ? <App /> : <ExternalAccessPortal />);
