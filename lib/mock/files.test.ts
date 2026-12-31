// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileDetail, FileItem, FileListing, FileReports, UploadStart } from "@/lib/api/types";
import { addDays, todayInLagos } from "@/lib/dates";
import { handleMockRequest } from "@/lib/mock/router";
import { getStore, resetStore } from "@/lib/mock/store";
import { SESSION_COOKIE } from "@/lib/session/shared";
import { freeName, nameProblem, shareStatement } from "@/modules/files/rules";

async function raw(as: string | null, path: string, method = "GET", body?: unknown) {
  const url = new URL(`http://test.local/api/v1${path}`);
  const isBinary = body instanceof Uint8Array;
  return handleMockRequest(
    new Request(url, { method, headers: { ...(as ? { Cookie: `${SESSION_COOKIE}=${as}` } : {}), ...(isBinary ? { "Content-Type": "application/octet-stream" } : {}) }, body: body === undefined ? undefined : isBinary ? (body as BodyInit) : JSON.stringify(body) }),
    url.pathname.replace("/api/v1/", "").split("/"),
  );
}
async function call<T = unknown>(as: string | null, path: string, method = "GET", body?: unknown) {
  const response = await raw(as, path, method, body);
  const answer = await response.text();
  return { status: response.status, json: (answer ? JSON.parse(answer) : null) as { data: T; message?: string; errors?: Record<string, string[]> } };
}
const STAFF = "demo-staff";
const MANAGER = "demo-unit-manager";
const today = todayInLagos();
const idOf = (name: string) => getStore().files.find((item) => item.name === name)!.id;
const read = async (as: string, name: string) => (await call<FileDetail>(as, `/files/${idOf(name)}`)).json.data;
const list = async (as: string, query: string) => (await call(as, `/files?${query}`)).json as unknown as FileListing;

async function upload(as: string, name: string, { spaceId = "me", folderId = null as string | null, text = "hello", finish = {} as object, versionOf = null as string | null } = {}) {
  const bytes = new TextEncoder().encode(text);
  const start = await call<UploadStart>(as, "/files/uploads", "POST", { name, size: bytes.length, spaceId, folderId, versionOf });
  if (start.status !== 201) return { start, end: null };
  await call(as, `/files/uploads/${start.json.data.id}?offset=0`, "PUT", bytes);
  return { start, end: await call<FileItem>(as, `/files/uploads/${start.json.data.id}/finish`, "POST", finish) };
}

beforeEach(() => {
  vi.useRealTimers();
  vi.stubEnv("MOCK_API", "1");
  resetStore();
});

describe("who can open a file", () => {
  it("shows people their own files, their unit's files and what is shared with them", async () => {
    const spaces = (await call<{ id: string }[]>(STAFF, "/files/spaces")).json.data.map(({ id }) => id);
    expect(spaces).toEqual(["me", "supermarket", "sm-sales-floor"]);
    expect((await list(STAFF, "view=shared")).data.map(({ name }) => name)).toEqual(["HR forms", "Group rates 2027.pdf"]);
    expect((await call(STAFF, "/files?space=guest-house")).status).toBe(403);
  });

  it("gives the same refusal for a hidden file and a missing one", async () => {
    const hidden = await call(STAFF, `/files/${idOf("Budget notes.xlsx")}`);
    const missing = await call(STAFF, "/files/FL-9999");
    expect([hidden.status, missing.status]).toEqual([403, 403]);
    expect(hidden.json).toEqual(missing.json);
    expect((await raw(STAFF, `/files/${idOf("Budget notes.xlsx")}/content`)).status).toBe(403);
  });

  it("lets somebody with View open a file but not change it", async () => {
    const file = await read(STAFF, "Group rates 2027.pdf");
    expect(file).toMatchObject({ level: "view", actions: ["download"], place: "Shared with me" });
    for (const [method, path, body] of [["PATCH", "", { name: "New.pdf" }], ["DELETE", "", undefined], ["POST", "/shares", { kind: "person", targetId: MANAGER, level: "view" }], ["POST", "/comments", { text: "Hi" }], ["POST", "/check-out", {}]] as const)
      expect((await call(STAFF, `/files/${file.id}${path}`, method, body)).status, path).toBe(403);
  });

  it("passes a share on to everything in the folder, and ends it on its last day", async () => {
    expect((await read(STAFF, "Guarantor form.docx")).access.find(({ from }) => from)).toMatchObject({ from: "HR forms", canRemove: false });
    const share = getStore().files.find(({ name }) => name === "Group rates 2027.pdf")!.shares[0];
    share.endDate = today;
    expect((await call(STAFF, `/files/${idOf("Group rates 2027.pdf")}`)).status).toBe(200);
    share.endDate = addDays(today, -1);
    expect((await call(STAFF, `/files/${idOf("Group rates 2027.pdf")}`)).status).toBe(403);
  });

  it("lets staff add to their unit's space but change only what is theirs", async () => {
    expect((await read(STAFF, "Staff handbook.pdf")).actions).toEqual(["download"]);
    const { end } = await upload(STAFF, "My note.txt", { spaceId: "supermarket" });
    expect(end!.status).toBe(201);
    expect((await read(STAFF, "My note.txt")).level).toBe("manage");
    expect((await call("demo-supervisor", `/files/${end!.json.data.id}`, "DELETE")).status).toBe(403);
    expect((await call(MANAGER, `/files/${end!.json.data.id}`, "DELETE")).status).toBe(200);
  });

  it("opens private files for the Auditor and Super Admin only, and logs each opening", async () => {
    const id = idOf("Shelf plan draft.xlsx");
    expect((await call(MANAGER, `/files/${id}`)).status).toBe(403);
    const before = getStore().audit.length;
    for (const as of ["demo-auditor", "demo-admin"]) expect((await call<FileDetail>(as, `/files/${id}`)).json.data).toMatchObject({ isOversight: true, actions: ["download"] });
    expect(getStore().audit.slice(before).map(({ personId, action }) => [personId, action])).toEqual([["demo-auditor", "Private file opened"], ["demo-admin", "Private file opened"]]);
    // They never turn up in a search or among recent files.
    expect((await list("demo-auditor", "view=search&search=shelf")).data).toEqual([]);
    // Everybody can see in the activity of their own file who opened it.
    expect((await read(STAFF, "Shelf plan draft.xlsx")).activity.filter(({ title }) => title === "Opened")).toHaveLength(2 + 1);
  });
});

describe("uploads", () => {
  it("goes on from where it stopped", async () => {
    const bytes = new Uint8Array(600_000).fill(65);
    const { data } = (await call<UploadStart>(STAFF, "/files/uploads", "POST", { name: "Big.txt", size: bytes.length, spaceId: "me" })).json;
    await call(STAFF, `/files/uploads/${data.id}?offset=0`, "PUT", bytes.slice(0, data.partSize));
    expect((await call(STAFF, `/files/uploads/${data.id}?offset=0`, "PUT", bytes.slice(0, data.partSize))).status).toBe(409);
    expect((await call(STAFF, `/files/uploads/${data.id}/finish`, "POST", {})).status).toBe(409);
    let { received } = (await call<{ received: number }>(STAFF, `/files/uploads/${data.id}`)).json.data;
    expect(received).toBe(data.partSize);
    while (received < bytes.length) ({ received } = (await call<{ received: number }>(STAFF, `/files/uploads/${data.id}?offset=${received}`, "PUT", bytes.slice(received, received + data.partSize))).json.data);
    expect((await call<FileItem>(STAFF, `/files/uploads/${data.id}/finish`, "POST", {})).json.data).toMatchObject({ name: "Big.txt", size: 600_000 });
    expect((await call(MANAGER, `/files/uploads/${data.id}`)).status).toBe(404);
  });

  it("asks what to do with a name that is taken", async () => {
    await upload(STAFF, "Note.txt");
    const again = await upload(STAFF, "note.txt");
    expect(again.start.json.data.clash).toMatchObject({ name: "Note.txt", canAddVersion: true });
    expect(again.end!.json.errors?.clash[0]).toMatch(/already here/);
    expect((await upload(STAFF, "Note.txt", { finish: { clash: "version" } })).end!.status).toBe(201);
    expect((await read(STAFF, "Note.txt")).versions.map(({ number }) => number)).toEqual([2, 1]);
    expect((await upload(STAFF, "Note.txt", { finish: { clash: "copy" } })).end!.json.data.name).toBe("Note (2).txt");
  });

  it("refuses the wrong type, an empty file and a full space", async () => {
    expect((await upload(STAFF, "run.exe")).start.json.message).toMatch(/not accepted/);
    expect((await upload(STAFF, "empty.txt", { text: "" })).start.json.message).toMatch(/empty/);
    getStore().settings.system.storagePerPersonMb.value = 0;
    expect((await upload(STAFF, "note.txt")).start.json.message).toMatch(/not enough room/);
  });

  it("holds a file back until the virus check is over", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const good = (await upload(STAFF, "good.txt")).end!.json.data;
    const bad = (await upload(STAFF, "eicar.txt")).end!.json.data;
    expect(good.scan).toBe("checking");
    expect((await raw(STAFF, `/files/${good.id}/content?download=1`)).status).toBe(409);
    vi.setSystemTime(Date.now() + 10_000);
    const answer = await raw(STAFF, `/files/${good.id}/content?download=1`);
    expect(await answer.text()).toBe("hello");
    expect(answer.headers.get("Content-Disposition")).toBe("attachment; filename*=UTF-8''good.txt");
    expect((await call(STAFF, `/files/${bad.id}/content?download=1`)).json.message).toMatch(/virus/);
    expect((await read(STAFF, "eicar.txt")).actions).not.toContain("download");
  });
});

describe("working on a file", () => {
  it("locks a file that is checked out, until it is released or a new version comes", async () => {
    const id = idOf("December rota.xlsx");
    expect((await call(MANAGER, `/files/${id}`, "PATCH", { name: "Rota.xlsx" })).json.message).toMatch(/has checked this file out/);
    expect((await call(MANAGER, `/files/${id}/release`, "POST")).status).toBe(200);
    expect(getStore().notifications.at(-1)).toMatchObject({ personId: "demo-supervisor", event: "file_shared" });
    await call(MANAGER, `/files/${id}/check-out`, "POST");
    await upload(MANAGER, "any.xlsx", { versionOf: id });
    expect(await read(MANAGER, "December rota.xlsx")).toMatchObject({ lock: null, versions: [{ number: 2 }, { number: 1 }] });
  });

  it("brings an old version back as a new one", async () => {
    const { id, versions } = await read(MANAGER, "Staff handbook.pdf");
    const { data } = (await call<FileDetail>(MANAGER, `/files/${id}/versions/${versions.at(-1)!.id}/restore`, "POST")).json;
    expect(data.versions.map(({ number, note, isCurrent }) => [number, note, isCurrent])).toEqual([[3, "Version 1, restored", true], [2, "Added the refund rules.", false], [1, null, false]]);
  });

  it("keeps the file ending, refuses a taken name, and moves files between places", async () => {
    const id = idOf("Shelf plan draft.xlsx");
    expect((await call(STAFF, `/files/${id}`, "PATCH", { name: "Plan.pdf" })).json.message).toMatch(/Keep the ending/);
    expect((await call(STAFF, "/files/folders", "POST", { name: "shift NOTES", spaceId: "me" })).json.message).toMatch(/already has this name/);
    expect((await call<FileDetail>(STAFF, `/files/${id}/move`, "POST", { spaceId: "sm-sales-floor" })).json.data.place).toBe("Sales floor");
    expect((await call(STAFF, `/files/${idOf("Shift notes")}/move`, "POST", { spaceId: "me", folderId: idOf("Shift notes") })).json.message).toMatch(/inside itself/);
    expect((await call(STAFF, `/files/${id}/move`, "POST", { spaceId: "guest-house" })).status).toBe(403);
  });

  it("links only to records the person can open", async () => {
    const id = idOf("Till report October.pdf");
    expect((await call(MANAGER, `/files/${id}/links`, "POST", { reference: "RQ-0000" })).status).toBe(422);
    expect((await call(MANAGER, `/files/${id}/links`, "POST", { reference: "rq-0029" })).json.message).toMatch(/already linked/);
    const staffNo = getStore().people.find((person) => person.id === STAFF)!.staffNo;
    expect((await call<FileDetail>(MANAGER, `/files/${id}/links`, "POST", { reference: staffNo })).json.data.links.at(-1)).toMatchObject({ kind: "staff", href: `/staff/${STAFF}` });
  });
});

describe("sharing", () => {
  it("counts the people first, then tells them", async () => {
    const id = idOf("Shelf plan draft.xlsx");
    const { data } = (await call<{ name: string; people: number }>(STAFF, "/files/share-preview", "POST", { kind: "department", targetId: "sm-checkout" })).json;
    expect(shareStatement("department", data.name, data.people, "edit")).toBe(`Everyone in Checkout (${data.people} people) will be able to edit.`);
    const before = getStore().notifications.length;
    expect((await call(STAFF, `/files/${id}/shares`, "POST", { kind: "department", targetId: "sm-checkout", level: "edit" })).status).toBe(201);
    expect(getStore().notifications.length - before).toBe(data.people);
  });

  it("refuses a past end date and the owner", async () => {
    const id = idOf("Shelf plan draft.xlsx");
    const share = (body: object) => call(STAFF, `/files/${id}/shares`, "POST", { kind: "person", targetId: MANAGER, level: "view", ...body });
    expect((await share({ endDate: addDays(today, -1) })).json.errors).toHaveProperty("endDate");
    expect((await share({ targetId: STAFF })).json.errors).toHaveProperty("targetId");
    expect((await share({})).status).toBe(201);
    expect((await call(MANAGER, `/files/${id}`)).status).toBe(200);
  });

  it("makes links for people outside only when the Super Admin allows it", async () => {
    const id = idOf("Group rates 2027.pdf");
    const make = () => call<FileDetail>("demo-guest-house-manager", `/files/${id}/outside-links`, "POST", { password: "guest-rates", expiresOn: addDays(today, 7) });
    expect((await make()).status).toBe(403);
    getStore().settings.system.outsideSharing.value = true;
    const { address } = (await make()).json.data.outsideLinks[0];
    const path = address.replace("/shared/", "/outside-files/");
    expect((await call(null, path, "POST", { password: "wrong-one" })).status).toBe(403);
    const { data } = (await call<{ downloadPath: string }>(null, path, "POST", { password: "guest-rates" })).json;
    expect((await raw(null, data.downloadPath)).headers.get("Content-Type")).toBe("application/pdf");
    expect((await raw(null, `${path}/content`)).status).toBe(403);
    getStore().files.find((item) => item.id === id)!.outsideLinks[0].expiresOn = addDays(today, -1);
    expect((await call(null, path, "POST", { password: "guest-rates" })).status).toBe(403);
  });
});

describe("the recycle bin", () => {
  it("restores a file, and gives it a free name", async () => {
    const id = idOf("Shelf plan draft.xlsx");
    expect((await call<{ days: number }>(STAFF, `/files/${id}`, "DELETE")).json.data.days).toBe(30);
    expect((await call(STAFF, `/files/${id}`)).status).toBe(403);
    await upload(STAFF, "Shelf plan draft.xlsx");
    expect((await call<FileItem>(STAFF, `/files/${id}/restore`, "POST")).json.data.name).toBe("Shelf plan draft (2).xlsx");
    expect((await call("demo-hr", `/files/${id}/restore`, "POST")).status).toBe(403);
  });

  it("keeps official records, and says until when", async () => {
    expect((await call(MANAGER, `/files/${idOf("Fire safety certificate.pdf")}`, "DELETE")).json.message).toMatch(/^This is an official record\. Safety certificates are kept for 7 years\. It can be deleted after /);
  });

  it("empties itself after the set number of days", async () => {
    getStore().settings.system.recycleBinDays.value = 2;
    expect((await call<unknown[]>(STAFF, "/files/bin")).json.data).toEqual([]);
    expect(getStore().files.some(({ name }) => name === "Old shelf plan.xlsx")).toBe(false);
  });

  it("passes the private files of somebody who left to their manager", async () => {
    getStore().staffRecords.get(STAFF)!.exit = { lastDay: addDays(today, -1), reason: "Resigned.", tasks: [] };
    await call(MANAGER, "/staff");
    const top = await list("demo-supervisor", "space=me");
    const folder = top.data.find(({ kind }) => kind === "folder")!;
    expect(folder.name).toMatch(/^Files of /);
    expect((await list("demo-supervisor", `folder=${folder.id}`)).data.map(({ name }) => name)).toContain("Shelf plan draft.xlsx");
  });
});

describe("reports and names", () => {
  it("never names private files in a report", async () => {
    const { data } = (await call<FileReports>("demo-auditor", "/files/reports")).json;
    expect(data.pastRetention.map(({ name }) => name)).toEqual(["Old price list.pdf"]);
    expect(JSON.stringify(data)).not.toContain("Shelf plan");
    expect((await call(MANAGER, "/files/reports")).status).toBe(403);
  });
  it("finds a free name and refuses signs that computers cannot store", () => {
    expect(freeName("a.pdf", ["A.pdf", "a (2).pdf"])).toBe("a (3).pdf");
    expect(freeName("Folder", ["folder"])).toBe("Folder (2)");
    expect([nameProblem(" "), nameProblem("a/b"), nameProblem("Report 1.pdf")]).toEqual(["Enter a name.", expect.stringMatching(/Leave out/), null]);
  });
});
