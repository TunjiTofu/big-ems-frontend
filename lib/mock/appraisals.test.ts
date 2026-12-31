// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppraisalDetail, AppraisalSheet, PersonAppraisals, TeamAppraisal } from "@/lib/api/types";
import { addDays, todayInLagos } from "@/lib/dates";
import { appealReviewerOf, lineManagerOf, secondReviewerOf } from "@/lib/mock/managers";
import { handleMockRequest } from "@/lib/mock/router";
import { findPerson, getStore, resetStore } from "@/lib/mock/store";
import { SESSION_COOKIE } from "@/lib/session/shared";
import { bandFor, finalScore, kpiResult, parseAmount, percentOfTarget, scoreForPercent, scoreSheet, weightProblem } from "@/modules/appraisals/rules";

async function call(as: string, path: string, method = "GET", body?: unknown) {
  const url = new URL(`http://test.local/api/v1${path}`);
  const response = await handleMockRequest(
    new Request(url, { method, headers: { Cookie: `${SESSION_COOKIE}=${as}` }, body: body === undefined ? undefined : JSON.stringify(body) }),
    url.pathname.replace("/api/v1/", "").split("/"),
  );
  const raw = await response.text();
  return { status: response.status, json: raw ? JSON.parse(raw) : null };
}
const find = (personId: string, type: "quarterly" | "annual" = "quarterly") => {
  const store = getStore();
  const cycle = store.appraisalCycles.find((item) => item.type === type && item.status === "open")!;
  return store.appraisals.find((item) => item.personId === personId && item.cycleId === cycle.id)!;
};
const read = async (as: string, id: string) => (await call(as, `/appraisals/${id}`)).json.data as AppraisalDetail;
const post = (as: string, id: string, step: string, body: unknown) => call(as, `/appraisals/${id}/${step}`, "POST", body);
const sheetFor = ({ kpis, competencies }: Pick<AppraisalDetail, "kpis" | "competencies">, rating = 4): AppraisalSheet => ({
  kpis: kpis.map(({ id, target }) => ({ id, actual: target, evidence: "", comment: "", attachments: [] })),
  competencies: competencies.map(({ id }) => ({ id, rating, comment: "" })),
});
const meeting = { heldOn: todayInLagos(), strengths: "Good.", gaps: "Few.", developmentPlan: "Learn.", recommendations: ["training"], trainingNeed: "Stock records" };

beforeEach(() => {
  vi.stubEnv("MOCK_API", "1");
  resetStore();
});

describe("scoring rules", () => {
  const { rules } = (() => getStore().appraisalCycles[0])();
  it("counts a lower result as better where it is", () => {
    expect(percentOfTarget(90, 100, "higher")).toBe(90);
    expect(percentOfTarget(2, 4, "lower")).toBe(200);
    expect(percentOfTarget(8, 4, "lower")).toBe(50);
    expect(percentOfTarget(0, 4, "lower")).toBe(200);
  });
  it("turns a share of the target into a score at each step", () => {
    expect([0, 49, 50, 74, 75, 99, 100, 119, 120, 300].map((percent) => scoreForPercent(percent, rules.kpiConversion))).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });
  it("finds the band at its edges", () => {
    expect([1, 1.99, 2, 3.8, 5].map((score) => bandFor(score, rules.ratingBands))).toEqual(["Sample band 1", "Sample band 1", "Sample band 2", "Sample band 3", "Sample band 4"]);
  });
  it("says how far the weights are from 100%", () => {
    expect(weightProblem(100)).toBeNull();
    expect(weightProblem(90)).toContain("Add 10%");
    expect(weightProblem(110)).toContain("Take away 10%");
  });
  it("reads typed amounts", () => {
    expect(["95", "40,000", "2.5", "", "abc", "-1", "1.234"].map(parseAmount)).toEqual([95, 40000, 2.5, null, null, null, null]);
  });
  it("scores the guide's example from results, and rolls quarters into an annual score", () => {
    const kpi = (id: string, weight: number) => ({ id, name: id, measure: "%", direction: "higher" as const, target: 100, weight });
    const kpis = [kpi("a", 40), kpi("b", 30), kpi("c", 30)];
    const entry = (id: string, actual: number) => ({ id, actual, evidence: "", comment: "", attachments: [] });
    const sheet = { kpis: [entry("a", 100), entry("b", 80), entry("c", 130)], competencies: [{ id: "x", rating: 3, comment: "" }, { id: "y", rating: 4, comment: "" }] };
    expect(sheet.kpis.map((item, index) => kpiResult(kpis[index], item.actual, rules).score)).toEqual([4, 3, 5]);
    expect(finalScore(kpis, sheet, rules, [])).toMatchObject({ kpi: 4, competency: 3.5, overall: 3.8, final: 3.8 });
    // 3 × 70% + 3.8 × 30%
    expect(finalScore(kpis, sheet, rules, [2, 4])).toMatchObject({ quarterAverage: 3, final: 3.24 });
    expect(scoreSheet(kpis, { ...sheet, competencies: [{ id: "x", rating: null }] }, rules)).toBeNull();
  });
});

describe("who reviews whom", () => {
  it("never names a person as their own manager, second reviewer or appeal reviewer", () => {
    const store = getStore();
    for (const person of store.people) {
      const others = [lineManagerOf(store, person)?.id, secondReviewerOf(store, person)?.id, appealReviewerOf(store, person)?.id];
      expect(others).not.toContain(person.id);
      if (others[1]) expect(others[1]).not.toBe(others[0]);
    }
  });
  it("goes to the manager's manager, else Group HR", () => {
    const store = getStore();
    expect(secondReviewerOf(store, findPerson(store, "demo-staff")!)?.id).toBe("demo-unit-manager");
    expect(secondReviewerOf(store, findPerson(store, "demo-supervisor")!)?.id).toBe("demo-md");
    expect(secondReviewerOf(store, findPerson(store, "demo-unit-manager")!)?.id).toBe("demo-hr");
    expect(secondReviewerOf(store, findPerson(store, "demo-hr")!)).toBeNull();
  });
});

describe("a quarterly appraisal", () => {
  it("goes from goals to the outcome", async () => {
    const { id } = find("demo-guest-house-manager");
    const start = await read("demo-guest-house-manager", id);
    expect(start.actions).toEqual(["set_goals"]);
    const goals = start.kpis.map(({ id: kpi, target, weight }) => ({ id: kpi, target, weight }));

    const short = await post("demo-guest-house-manager", id, "goals", { kpis: goals.map((goal, index) => ({ ...goal, weight: index === 0 ? goal.weight - 10 : goal.weight })) });
    expect(short.status).toBe(422);
    expect(short.json.errors.weights[0]).toContain("Add 10%");
    expect((await post("demo-guest-house-manager", id, "goals", { kpis: goals })).json.data.waitsOn).toMatchObject({ actor: "manager", name: findPerson(getStore(), "demo-md")!.name });

    expect((await post("demo-md", id, "goals-decision", { action: "return", comment: "" })).status).toBe(422);
    expect((await post("demo-md", id, "goals-decision", { action: "return", comment: "Raise the occupancy target." })).status).toBe(200);
    expect((await read("demo-guest-house-manager", id)).note?.text).toContain("occupancy");
    await post("demo-guest-house-manager", id, "goals", { kpis: goals });
    await post("demo-md", id, "goals-decision", { action: "agree", comment: "" });

    expect((await post("demo-guest-house-manager", id, "self-review", { ...sheetFor(start), competencies: [] })).status).toBe(422);
    expect((await post("demo-guest-house-manager", id, "self-review", sheetFor(start, 5))).json.data.stage).toBe("manager_review");
    await post("demo-md", id, "manager-review", sheetFor(start, 3));
    expect((await post("demo-md", id, "meeting", { ...sheetFor(start), ...meeting, trainingNeed: "" })).json.errors.trainingNeed).toBeDefined();
    // Shared today, so the meeting can be neither yesterday nor tomorrow.
    for (const [days, problem] of [[1, "in the future"], [-1, "too early"]] as const) {
      const refused = await post("demo-md", id, "meeting", { ...sheetFor(start), ...meeting, heldOn: addDays(todayInLagos(), days) });
      expect(refused.status).toBe(422);
      expect(refused.json.errors.heldOn[0]).toContain(problem);
    }
    await post("demo-md", id, "meeting", { ...sheetFor(start), ...meeting });

    expect((await post("demo-guest-house-manager", id, "response", { action: "disagreed", comment: "" })).status).toBe(422);
    await post("demo-guest-house-manager", id, "response", { action: "acknowledged", comment: "" });
    expect((await post("demo-hr", id, "second-review", { action: "confirm", comment: "" })).json.data).toMatchObject({ stage: "outcome", waitsOn: null, outcome: { score: 4, band: "Sample band 4" } });
    expect((await read("demo-guest-house-manager", id)).recommendations).toEqual(["training"]);
  });

  it("hides the manager's ratings, agreed scores and recommendation until each is shared", async () => {
    const { id } = find("staff-sm-sales-floor-2");
    const store = getStore();
    const item = store.appraisals.find((candidate) => candidate.id === id)!;
    const person = findPerson(store, item.personId)!;
    person.demoRole = "Test";
    const detail = await read("demo-supervisor", id);
    await post("demo-supervisor", id, "manager-review", sheetFor(detail, 2));
    expect(await read(person.id, id)).toMatchObject({ stage: "meeting", agreed: null, recommendations: null, outcome: null });
    expect((await read(person.id, id)).managerSheet?.competencies[0].rating).toBe(2);
    await post("demo-supervisor", id, "meeting", { ...sheetFor(detail), ...meeting });
    const shared = await read(person.id, id);
    expect(shared.agreed).not.toBeNull();
    expect(shared).toMatchObject({ recommendations: null, trainingNeed: null });
    // Sent back: the scores are being changed again, so they are hidden again.
    await post(person.id, id, "response", { action: "disagreed", comment: "June is missing." });
    await post("demo-unit-manager", id, "second-review", { action: "return", comment: "Add June." });
    expect(await read(person.id, id)).toMatchObject({ stage: "meeting", agreed: null, note: null });
    expect((await read("demo-supervisor", id)).note?.text).toBe("Add June.");
  });

  it("hides ratings that are only written down, and refuses everyone who has no part in it", async () => {
    const { id } = find("staff-sm-checkout-1");
    expect((await call("demo-staff", `/appraisals/${id}`)).status).toBe(403);
    expect((await call("demo-finance", `/appraisals/${id}`)).status).toBe(403);
    expect((await call("demo-supervisor", `/appraisals/${id}`)).status).toBe(403);
    expect((await call("demo-staff", "/appraisals/AP-9999")).status).toBe(403);
    expect((await call("demo-auditor", `/appraisals/${id}`)).status).toBe(200);
    expect((await post("demo-hr", id, "second-review", { action: "confirm", comment: "" })).status).toBe(422);
    expect((await post("demo-unit-manager", id, "second-review", { action: "confirm", comment: "" })).status).toBe(200);
    // A second click finds the step done.
    expect((await post("demo-unit-manager", id, "second-review", { action: "confirm", comment: "" })).status).toBe(422);
  });

  it("takes one appeal, which Group HR can send back to the manager", async () => {
    const { id } = find("demo-supervisor");
    expect((await read("demo-supervisor", id)).actions).toEqual(["appeal"]);
    expect((await post("demo-supervisor", id, "appeal", { reason: "" })).status).toBe(422);
    expect((await post("demo-supervisor", id, "appeal", { reason: "Sales were counted twice." })).json.data.waitsOn.name).toBe(findPerson(getStore(), "demo-hr")!.name);
    expect((await post("demo-hr", id, "appeal-decision", { action: "review_again", comment: "Count them again." })).json.data).toMatchObject({ stage: "meeting", waitsOn: { actor: "manager" } });
    expect((await read("demo-supervisor", id)).appeal?.decision).toBe("review_again");
  });
});

describe("lists and home", () => {
  it("puts the appraisal that waits on the person first", async () => {
    const mine = (await call("demo-staff", "/appraisals/mine")).json.data as PersonAppraisals;
    expect(mine.current.map(({ stage, isYourTurn }) => [stage, isYourTurn])).toEqual([["self_review", true], ["calibration", false]]);
    expect(mine.past).toHaveLength(3);
    expect(mine.past.every(({ score }) => score !== null && score >= 1 && score <= 5)).toBe(true);
    expect((await call("demo-md", "/appraisals/mine")).json.data.current).toEqual([]);
    expect((await call("demo-admin", "/appraisals/mine")).status).toBe(403);
  });
  it("limits the team list to the people a manager oversees, without scores", async () => {
    const list = async (as: string, query = "") => (await call(as, `/appraisals/team?perPage=100${query}`)).json.data as TeamAppraisal[];
    const team = await list("demo-supervisor");
    expect(new Set(team.map(({ person }) => person.id))).toEqual(new Set(["demo-staff", "staff-sm-sales-floor-2"]));
    expect(Object.keys(team[0])).not.toContain("score");
    expect(team[0]).toMatchObject({ isYourTurn: true, stage: "manager_review" });
    const unit = await list("demo-unit-manager");
    expect(unit.every((item) => item.unit?.name === "Supermarket" && item.person.id !== "demo-unit-manager")).toBe(true);
    expect((await list("demo-unit-manager", "&turn=1")).every(({ isYourTurn }) => isYourTurn)).toBe(true);
    expect((await call("demo-staff", "/appraisals/team")).status).toBe(403);
    expect((await call("demo-supervisor", "/staff/demo-unit-manager/appraisals")).status).toBe(403);
    expect((await call("demo-hr", "/staff/demo-staff/appraisals")).json.data.past).toHaveLength(3);
  });
});

describe("cycles, calibration and reports", () => {
  it("opens a cycle once, for everyone who has a manager", async () => {
    const year = Number(todayInLagos().slice(0, 4)) + 1;
    const input = { type: "quarterly", year, quarter: 2 };
    expect((await call("demo-auditor", "/appraisal-cycles", "POST", input)).status).toBe(403);
    const { status, json } = await call("demo-hr", "/appraisal-cycles", "POST", input);
    expect(status).toBe(201);
    expect(json.data.leftOut).toEqual([{ name: findPerson(getStore(), "demo-md")!.name, reason: "Nobody is set as their manager" }]);
    expect((await call("demo-hr", "/appraisal-cycles", "POST", input)).json.errors.quarter[0]).toContain("already exists");
    const mine = (await call("demo-staff", "/appraisals/mine")).json.data as PersonAppraisals;
    expect(mine.current.filter(({ stage }) => stage === "goals")).toHaveLength(1);
  });
  it("needs a reason for each changed score, and shows it with the outcome", async () => {
    const item = find("demo-staff", "annual");
    const change = (as: string, body: object) => call(as, `/appraisals/${item.id}/calibration`, "PUT", body);
    expect((await change("demo-hr", { score: 3, reason: "" })).json.errors.reason).toBeDefined();
    expect((await change("demo-hr", { score: 6, reason: "x" })).status).toBe(422);
    expect((await change("demo-md", { score: 3, reason: "x" })).status).toBe(403);
    expect((await change("demo-hr", { score: 3.1, reason: "This unit rates higher than the others." })).status).toBe(204);
    const before = await read("demo-staff", item.id);
    expect(before).toMatchObject({ calibration: null, outcome: null });
    expect(before.history.some(({ title }) => title.includes("changed"))).toBe(false);
    expect(before.quarters.length).toBeGreaterThan(0);
    expect((await change("demo-hr", { score: 4, reason: "x" })).status).toBe(204);
    await change("demo-hr", { score: 3.1, reason: "This unit rates higher than the others." });
    expect((await call("demo-hr", `/appraisal-cycles/${item.cycleId}/release`, "POST")).json.data.released).toBeGreaterThan(20);
    expect(await read("demo-staff", item.id)).toMatchObject({ outcome: { score: 3.1, band: "Sample band 3" }, calibration: { reason: "This unit rates higher than the others." } });
  });
  it("never lets Group HR see or change their own row in calibration", async () => {
    const item = find("demo-hr", "annual");
    const { rows } = (await call("demo-hr", `/appraisal-cycles/${item.cycleId}/calibration?perPage=100`)).json.data;
    expect(rows.map(({ id }: { id: string }) => id)).not.toContain(item.id);
    expect((await call("demo-hr", `/appraisals/${item.id}/calibration`, "PUT", { score: 5, reason: "x" })).status).toBe(403);
  });
  it("closes a cycle only once its appeals are decided, and then nothing changes", async () => {
    const { cycleId } = find("demo-staff");
    const appeal = find("staff-rs-kitchen-1");
    expect((await call("demo-hr", `/appraisal-cycles/${cycleId}/close`, "POST")).status).toBe(422);
    for (const item of getStore().appraisals.filter((one) => one.actor === "appeal")) await post("demo-hr", item.id, "appeal-decision", { action: "keep", comment: "Every result was counted." });
    expect(appeal.actor).toBeNull();
    expect((await call("demo-hr", `/appraisal-cycles/${cycleId}/close`, "POST")).json.data.status).toBe("closed");
    expect((await read("demo-staff", find("demo-staff", "annual").id)).isOpen).toBe(true);
    expect((await read("demo-supervisor", getStore().appraisals.find((one) => one.personId === "demo-supervisor" && one.cycleId === cycleId)!.id)).actions).toEqual([]);
  });
  it("reports on what each viewer may see", async () => {
    const closed = getStore().appraisalCycles.find(({ status }) => status === "closed")!;
    const report = (as: string, name: string) => call(as, `/appraisals/reports/${name}?cycleId=${closed.id}`);
    expect((await report("demo-supervisor", "spread")).status).toBe(403);
    expect((await report("demo-unit-manager", "spread")).json.data.map((row: { unit: { name: string } }) => row.unit.name)).toEqual(["Supermarket"]);
    for (const row of (await report("demo-hr", "spread")).json.data) expect(row.bands.reduce((sum: number, band: { count: number }) => sum + band.count, 0)).toBe(row.people);
    for (const row of (await report("demo-hr", "completion")).json.data) expect(row).toMatchObject({ finished: row.people, overdue: 0 });
    expect((await report("demo-hr", "kpis")).json.meta.total).toBeGreaterThan(10);
    expect((await report("demo-hr", "training")).json.data[0].need).not.toBe("");
  });
});

describe("the library", () => {
  it("keeps weights at 100%, and leaves open cycles as they were", async () => {
    const template = getStore().appraisalLibrary.templates.find(({ id }) => id === "retail-frontline")!;
    const save = (kpis: object[]) => call("demo-hr", `/appraisal-library/templates/${template.id}`, "PUT", { kpis });
    expect((await save([{ kpiId: "shifts", target: 95, weight: 90 }])).json.errors.weights).toBeDefined();
    expect((await save([{ kpiId: "shifts", target: 95, weight: 50 }, { kpiId: "shifts", target: 95, weight: 50 }])).status).toBe(422);
    expect((await save([{ kpiId: "shifts", target: 95, weight: 100 }])).status).toBe(200);
    expect(template.sample).toBe(false);
    expect(find("demo-staff").kpis).toHaveLength(3);
    expect((await call("demo-hr", "/appraisal-library/kpis/shifts", "PUT", { name: "Shifts", measure: "%", direction: "higher", active: false })).json.errors.active[0]).toContain("Take it out there first");
    expect((await call("demo-auditor", "/appraisal-library")).status).toBe(200);
    expect((await call("demo-unit-manager", "/appraisal-library")).status).toBe(403);
    expect((await call("demo-auditor", "/settings/appraisal", "PATCH", { stageDays: 5 })).status).toBe(403);
    expect((await call("demo-hr", "/settings/appraisal", "PATCH", { split: { kpi: 70, competency: 40 } })).status).toBe(422);
    expect((await call("demo-hr", "/settings/appraisal", "PATCH", { split: { kpi: 70, competency: 30 } })).json.data.split).toEqual({ value: { kpi: 70, competency: 30 }, sample: false });
    expect(getStore().appraisalCycles[0].rules.split.kpi).toBe(60);
  });
});
