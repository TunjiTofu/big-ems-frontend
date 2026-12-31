import type { AppraisalLibrary, Competency, Kpi, RoleTemplate, StaffCategory } from "@/lib/api/types";

/** KPI names come from the blueprint. Targets, weights and level descriptions are samples, not BIG policy. */
const kpi = (id: string, name: string, measure: string, direction: Kpi["direction"] = "higher"): Kpi => ({ id, name, measure, direction, active: true, sample: true });

const KPIS: Kpi[] = [
  kpi("shifts", "Shifts attended as planned", "%"),
  kpi("tasks", "Daily tasks finished on time", "%"),
  kpi("complaints", "Customer complaints", "complaints", "lower"),
  kpi("sales", "Sales against target", "%"),
  kpi("stock-outs", "Stock-outs", "items", "lower"),
  kpi("shrinkage", "Shrinkage", "%", "lower"),
  kpi("stock-turnover", "Stock turnover", "times"),
  kpi("food-cost", "Food cost", "%", "lower"),
  kpi("wastage", "Wastage", "%", "lower"),
  kpi("occupancy", "Occupancy", "%"),
  kpi("room-rate", "Average room rate", "naira"),
  kpi("guest-rating", "Guest rating", "out of 10"),
  kpi("output", "Output against target", "%"),
  kpi("rejects", "Rejects", "%", "lower"),
  kpi("downtime", "Machine downtime", "hours", "lower"),
  kpi("quality", "Quality test passes", "%"),
  kpi("reports", "Reports sent on time", "%"),
  kpi("records", "Records with no errors", "%"),
  kpi("requests", "Requests answered within 2 days", "%"),
];

type Item = [kpiId: string, target: number, weight: number];
const TEMPLATES: Record<string, Partial<Record<StaffCategory, Item[]>>> = {
  Retail: {
    frontline: [["shifts", 95, 40], ["tasks", 90, 30], ["complaints", 3, 30]],
    supervisor: [["sales", 100, 40], ["stock-outs", 5, 30], ["shrinkage", 2, 30]],
    manager: [["sales", 100, 40], ["shrinkage", 2, 30], ["stock-turnover", 4, 30]],
  },
  "Food service": {
    frontline: [["shifts", 95, 40], ["wastage", 4, 30], ["complaints", 3, 30]],
    supervisor: [["sales", 100, 40], ["wastage", 4, 30], ["complaints", 5, 30]],
    manager: [["sales", 100, 40], ["food-cost", 35, 30], ["wastage", 4, 30]],
  },
  Hospitality: {
    frontline: [["shifts", 95, 40], ["tasks", 90, 30], ["guest-rating", 8, 30]],
    supervisor: [["guest-rating", 8, 40], ["tasks", 90, 30], ["complaints", 5, 30]],
    manager: [["occupancy", 70, 40], ["room-rate", 40_000, 30], ["guest-rating", 8, 30]],
  },
  Manufacturing: {
    frontline: [["shifts", 95, 40], ["output", 100, 30], ["rejects", 3, 30]],
    supervisor: [["output", 100, 40], ["rejects", 3, 30], ["downtime", 12, 30]],
    manager: [["output", 100, 40], ["quality", 98, 30], ["downtime", 12, 30]],
  },
  Office: {
    frontline: [["requests", 90, 40], ["records", 98, 30], ["reports", 95, 30]],
    manager: [["reports", 95, 40], ["requests", 90, 30], ["records", 98, 30]],
  },
};
const ROLE_NAMES: Record<StaffCategory, string> = { frontline: "frontline staff", supervisor: "supervisor", manager: "manager" };

const competency = (id: string, name: string, categories: StaffCategory[], levels: [string, string, string, string, string]): Competency => ({ id, name, categories, levels, sample: true });
const EVERYONE: StaffCategory[] = ["frontline", "supervisor", "manager"];

const COMPETENCIES: Competency[] = [
  competency("punctuality", "Punctuality", ["frontline"], [
    "Often late or absent without telling anyone.",
    "Late several times. Tells others only after the fact.",
    "Usually on time. Tells the supervisor early when late.",
    "Always on time and ready to start.",
    "Always on time, and helps others keep the shift running.",
  ]),
  competency("teamwork", "Teamwork", ["frontline", "supervisor"], [
    "Works against others or refuses to help.",
    "Helps only when told to.",
    "Works well with others and does a fair share.",
    "Offers help and shares what they know.",
    "Brings people together and lifts the whole team's work.",
  ]),
  competency("customer-service", "Customer service", EVERYONE, [
    "Rude to customers, or ignores them.",
    "Polite, but leaves problems for others.",
    "Polite and solves everyday problems.",
    "Sees what customers need before they ask.",
    "Customers praise them, and others learn from them.",
  ]),
  competency("integrity", "Integrity", EVERYONE, [
    "Breaks rules or hides mistakes.",
    "Follows rules only when watched.",
    "Honest. Follows the rules and owns up to mistakes.",
    "Speaks up when something is wrong.",
    "Trusted with money, stock and private matters without checks.",
  ]),
  competency("safety", "Safety and hygiene", ["frontline", "supervisor"], [
    "Ignores safety or hygiene rules.",
    "Needs reminders about the rules.",
    "Follows the rules and keeps the area clean.",
    "Spots dangers and puts them right.",
    "Teaches others and improves how the area is kept safe.",
  ]),
  competency("leading", "Leading people", ["supervisor", "manager"], [
    "Gives no direction. The team does not know what to do.",
    "Gives direction, but does not follow up.",
    "Sets clear work, follows up and treats people fairly.",
    "Coaches people and deals with problems early.",
    "Develops people who are ready for bigger roles.",
  ]),
  competency("planning", "Planning and budgets", ["manager"], [
    "No plan. Costs are a surprise.",
    "Plans late and often goes over budget.",
    "Plans ahead and stays within budget.",
    "Adjusts plans early and saves money.",
    "Plans that other units copy.",
  ]),
];

export const seedAppraisalLibrary = (): AppraisalLibrary => ({
  kpis: KPIS.map((item) => ({ ...item })),
  templates: Object.entries(TEMPLATES).flatMap(([unitTemplate, categories]) =>
    Object.entries(categories).map(([category, items]): RoleTemplate => ({
      id: `${unitTemplate}-${category}`.toLowerCase().replaceAll(" ", "-"),
      name: `${unitTemplate} ${ROLE_NAMES[category as StaffCategory]}`,
      category: category as StaffCategory,
      unitTemplate,
      kpis: items.map(([kpiId, target, weight]) => ({ kpiId, target, weight })),
      sample: true,
    }))),
  competencies: COMPETENCIES.map((item) => ({ ...item })),
});
