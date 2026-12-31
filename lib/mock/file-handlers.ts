import { z } from "zod";
import type { FileKind, FileListing, FileReports, OutsideFile, OversightPerson, PersonChoice, SharePreview, UploadStart } from "@/lib/api/types";
import { isCalendarDate, todayInLagos } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import {
  type ListingMeta, type Place, accessTo, actionsOn, ancestorsOf, crumbsOf, emptyOldBin, findFile, isGone, isInside, mayAddTo, nameOf, nextFileId, ownerOfSpace, peopleIn, privateSpace, scanOf, sortFiles, spaceFrom, spaceName,
  spacesFor, storageLimit, storageUsed, targetName, toDeleted, toFileDetail, toFileItem, versionInUse,
} from "@/lib/mock/files";
import { type Context, HttpError, type MockRoute, type PublicContext, type Result, type Session, forbidden, invalid, notFound, paginate, parse, text } from "@/lib/mock/http";
import { readRequest } from "@/lib/mock/inbox-handlers";
import { notify } from "@/lib/mock/notify";
import type { MockFile, MockVersion } from "@/lib/mock/seed/files";
import { type MockStore, findNode, findPerson, nearest, orgPath, toRef } from "@/lib/mock/store";
import { isWithin } from "@/lib/permissions";
import { FILE_TYPES, MAX_FILE_MB, extensionOf, freeName, kindOf, mimeOf, nameProblem } from "@/modules/files/rules";
import type { FileAction } from "@/lib/api/types";

const PART_SIZE = 256 * 1024;
/** How long the pretend virus check takes. */
const CHECK_TIME = 2_500;
const now = () => new Date().toISOString();
const note = (item: MockFile, title: string, personId: string | null) => item.events.push({ id: crypto.randomUUID(), title, personId, at: now() });
const itemName = z.string({ error: "Enter a name." }).trim().superRefine((name, check) => {
  const problem = nameProblem(name);
  if (problem) check.addIssue({ code: "custom", message: problem });
});
const answer = ({ store, session }: Context, item: MockFile, status = 200): Result => ({ status, body: { data: toFileDetail(store, session, item) } });

/** The same answer for "missing" and "not allowed", so that ids cannot be probed. */
function readFile({ store, session, params }: Context): MockFile {
  const item = findFile(store, params.id);
  if (!item || isGone(store, item) || !accessTo(store, session, item)) throw forbidden();
  return item;
}
function readFor(context: Context, action: FileAction): MockFile {
  const item = readFile(context);
  if (!actionsOn(context.store, context.session, item).includes(action)) {
    const { lock } = item;
    if (lock && lock.byId !== context.session.person.id && action !== "download") throw invalid({ form: [`${nameOf(context.store, lock.byId)} has checked this file out. Try again when it is released.`] });
    throw forbidden();
  }
  return item;
}
/** Opening the same file again within ten minutes counts once. */
function recordOpening(store: MockStore, session: Session, item: MockFile, title: string): boolean {
  const since = Date.now() - 600_000;
  if (item.events.some((event) => event.title === title && event.personId === session.person.id && Date.parse(event.at) > since)) return false;
  note(item, title, session.person.id);
  if (title === "Opened") item.opened += 1;
  return true;
}

// ---- Places and lists

const requireFiles = ({ session }: Context) => {
  if (!session.can("file.view") && !session.can("file.oversee")) throw forbidden();
};
function requirePlace({ store, session }: Context, place: Place) {
  const { person } = session;
  const folder = place.folderId ? findFile(store, place.folderId) : undefined;
  if (place.folderId && (!folder || folder.type !== "folder" || isGone(store, folder) || !accessTo(store, session, folder))) throw forbidden();
  if (folder) return;
  const owner = ownerOfSpace(place.spaceId);
  if (owner === person.id && session.can("file.view")) return;
  if (owner !== null) {
    const home = findPerson(store, owner);
    if (!home || !session.can("file.oversee", { orgPath: orgPath(store, home.org_node_id) })) throw forbidden();
  } else if (!spacesFor(store, session).some((space) => space.id === place.spaceId) && !(findNode(store, place.spaceId) && session.can("file.oversee", { orgPath: orgPath(store, place.spaceId) }))) throw forbidden();
}
const listSpaces = (context: Context): Result => {
  requireFiles(context);
  return { body: { data: spacesFor(context.store, context.session) } };
};

const listFiles = (context: Context): Result => {
  requireFiles(context);
  const { store, session, query } = context;
  const { person } = session;
  const view = parse(z.enum(["folder", "shared", "recent", "search"], { error: "Choose a list." }), query.get("view") ?? "folder");
  const search = query.get("search")?.trim().toLowerCase() ?? "";
  const kind = query.get("kind") as FileKind | null;
  const alive = store.files.filter((item) => !isGone(store, item));
  const folderId = query.get("folder");
  let found: MockFile[];
  let meta: ListingMeta = { crumbs: [], canAdd: false, folder: null };
  if (view === "folder") {
    const folder = folderId ? findFile(store, folderId) : undefined;
    const place: Place = folder ? { spaceId: folder.spaceId, folderId: folder.id } : { spaceId: spaceFrom(query.get("space") ?? "me", person.id), folderId };
    requirePlace(context, place);
    found = alive.filter((item) => item.spaceId === place.spaceId && item.folderId === place.folderId && accessTo(store, session, item));
    const crumbs = folder ? [...crumbsOf(store, session, folder), { id: folder.id, name: folder.name, spaceId: null }] : [{ id: null, name: spaceName(store, place.spaceId, person.id), spaceId: query.get("space") ?? "me" }];
    meta = { crumbs, canAdd: mayAddTo(store, session, place), folder: folder ? { id: folder.id, actions: actionsOn(store, session, folder) } : null };
  } else if (view === "shared") {
    // Only what somebody shared, not each file inside a shared folder.
    found = alive.filter((item) => item.ownerId !== person.id && item.shares.some(({ kind: to, targetId, endDate }) => (endDate === null || endDate >= todayInLagos()) && peopleIn(store, to, targetId).some(({ id }) => id === person.id)));
  } else {
    // Oversight is for reading one person's files, so those never turn up in a search.
    found = alive.filter((item) => {
      const access = accessTo(store, session, item);
      return access !== null && !access.isOversight;
    });
    if (view === "recent") found = found.filter((item) => item.type === "file").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 25);
    else found = search ? found.filter((item) => search.split(/\s+/).every((word) => `${item.name} ${item.tags.join(" ")} ${item.text}`.toLowerCase().includes(word))) : [];
  }
  const items = found.map((item) => toFileItem(store, session, item)).filter((item) => !kind || item.kind === kind);
  const page = paginate(view === "recent" && !query.get("sort") ? items : sortFiles(items, query.get("sort")), query);
  return { body: { ...page, meta: { ...page.meta, ...meta } } satisfies FileListing };
};

/** Everywhere the person may put a file, for the Move dialog. */
const listDestinations = (context: Context): Result => {
  requireFiles(context);
  const { store, session } = context;
  const spaces = spacesFor(store, session).filter((space) => space.canAdd).map(({ id, name }) => ({ id, spaceId: id, folderId: null, name }));
  const folders = store.files
    .filter((item) => item.type === "folder" && !isGone(store, item) && accessTo(store, session, item) && mayAddTo(store, session, { spaceId: item.spaceId, folderId: item.id }))
    .map((item) => ({ id: item.id, spaceId: ownerOfSpace(item.spaceId) === session.person.id ? "me" : item.spaceId, folderId: item.id, name: `${toFileItem(store, session, item).place} › ${item.name}` }));
  return { body: { data: [...spaces, ...folders].sort((a, b) => a.name.localeCompare(b.name)) } };
};

// ---- Folders and details

const siblings = (store: MockStore, { spaceId, folderId }: Place, exceptId?: string) => store.files.filter((item) => item.spaceId === spaceId && item.folderId === folderId && item.id !== exceptId && !item.deleted);
const placeInput = { spaceId: text("Choose where it goes."), folderId: z.string().nullable().default(null) };
/** A folder decides the space, whatever the form says. */
function readPlace({ store, session }: Context, input: { spaceId: string; folderId: string | null }): Place {
  const folder = input.folderId ? findFile(store, input.folderId) : undefined;
  return { spaceId: folder?.spaceId ?? spaceFrom(input.spaceId, session.person.id), folderId: input.folderId };
}
function newItem(store: MockStore, place: Place, name: string, ownerId: string, type: MockFile["type"]): MockFile {
  const item: MockFile = {
    id: nextFileId(store), type, name, ...place, ownerId, updatedAt: now(), tags: [], text: "", lock: null, versions: [], official: null, links: [], shares: [], comments: [], events: [], outsideLinks: [], opened: 0, deleted: null,
  };
  note(item, type === "folder" ? "Made this folder" : "Uploaded", ownerId);
  store.files.push(item);
  return item;
}
const addFolder = (context: Context): Result => {
  const { store, session, body } = context;
  const input = parse(z.object({ name: itemName, ...placeInput }), body);
  const place = readPlace(context, input);
  requirePlace(context, place);
  if (!mayAddTo(store, session, place)) throw forbidden();
  if (siblings(store, place).some((item) => item.name.toLowerCase() === input.name.toLowerCase())) throw invalid({ name: ["Something here already has this name. Choose another one."] });
  return answer(context, newItem(store, place, input.name, session.person.id, "folder"), 201);
};
const getFile = (context: Context): Result => {
  const item = readFile(context);
  const access = accessTo(context.store, context.session, item)!;
  const isNew = item.type === "file" && recordOpening(context.store, context.session, item, "Opened");
  const audit = isNew && access.isOversight ? { audit: { module: "file" as const, action: "Private file opened", record: `${item.id} ${item.name}`, changes: [{ field: "Owner", before: null, after: nameOf(context.store, item.ownerId) }] } } : {};
  return { ...answer(context, item), ...audit };
};

const changeFile = (context: Context): Result => {
  const { store, session, body } = context;
  const input = parse(z.object({ name: itemName, tags: z.array(z.string().trim().min(1).max(30, "Shorten each tag to 30 characters or fewer.")).max(10, "Use 10 tags or fewer.") }).partial(), body);
  const item = readFor(context, input.name === undefined ? "tag" : "rename");
  if (input.name !== undefined && input.name !== item.name) {
    if (item.type === "file" && extensionOf(input.name) !== extensionOf(item.name)) throw invalid({ name: [`Keep the ending .${extensionOf(item.name)}, so that the file still opens.`] });
    if (siblings(store, item, item.id).some((other) => other.name.toLowerCase() === input.name!.toLowerCase())) throw invalid({ name: ["Something here already has this name. Choose another one."] });
    note(item, `Renamed from ${item.name}`, session.person.id);
    item.name = input.name;
  }
  if (input.tags) {
    item.tags = [...new Set(input.tags.map((tag) => tag.toLowerCase()))];
    note(item, "Changed the tags", session.person.id);
  }
  item.updatedAt = now();
  return answer(context, item);
};
const moveFile = (context: Context): Result => {
  const { store, session, body } = context;
  const item = readFor(context, "move");
  const place = readPlace(context, parse(z.object(placeInput), body));
  requirePlace(context, place);
  if (!mayAddTo(store, session, place)) throw forbidden();
  if (place.folderId && isInside(store, findFile(store, place.folderId)!, item.id)) throw invalid({ spaceId: ["A folder cannot go inside itself. Choose another place."] });
  if (place.spaceId === item.spaceId && place.folderId === item.folderId) throw invalid({ spaceId: ["It is already there. Choose another place."] });
  const inside = store.files.filter((other) => isInside(store, other, item.id));
  const size = inside.reduce((sum, other) => sum + other.versions.reduce((total, version) => total + version.size, 0), 0);
  if (place.spaceId !== item.spaceId) requireRoom(store, place.spaceId, size, "spaceId");
  const name = freeName(item.name, siblings(store, place).map((other) => other.name));
  note(item, `Moved from ${toFileItem(store, session, item).place}`, session.person.id);
  for (const other of inside) other.spaceId = place.spaceId;
  Object.assign(item, { ...place, name, updatedAt: now() });
  return answer(context, item);
};
function requireRoom(store: MockStore, spaceId: string, size: number, field: string) {
  if (storageUsed(store, spaceId) + size > storageLimit(store, spaceId)) throw invalid({ [field]: [`There is not enough room in ${spaceName(store, spaceId)}. Delete some files, or ask BIG ICT for more room.`] });
}

const deleteFile = (context: Context): Result => {
  const { store, session } = context;
  const item = readFor(context, "delete");
  const inside = store.files.filter((other) => isInside(store, other, item.id) && !isGone(store, other));
  const kept = inside.find((other) => other.official && other.official.keepUntil >= todayInLagos());
  if (kept) throw invalid({ form: [`${kept === item ? "This is" : `It holds ${kept.name},`} an official record. ${kept.official!.reason} It can be deleted after ${formatDate(kept.official!.keepUntil)}.`] });
  const locked = inside.find((other) => other.lock && other.lock.byId !== session.person.id);
  if (locked) throw invalid({ form: [`${nameOf(store, locked.lock!.byId)} has checked out ${locked.name}. Try again when it is released.`] });
  item.deleted = { at: now(), byId: session.person.id };
  item.lock = null;
  note(item, "Moved to the recycle bin", session.person.id);
  return { body: { data: { days: store.settings.system.recycleBinDays.value } } };
};
/** People see what they deleted, and what was deleted from a space they manage. */
const inMyBin = (store: MockStore, { person, can }: Session, item: MockFile) =>
  item.deleted !== null && (item.deleted.byId === person.id || ownerOfSpace(item.spaceId) === person.id || (ownerOfSpace(item.spaceId) === null && can("file.space.manage", { orgPath: orgPath(store, item.spaceId) })));
const listBin = ({ store, session, query }: Context): Result => {
  if (!session.can("file.view")) throw forbidden();
  emptyOldBin(store);
  const items = store.files.filter((item) => inMyBin(store, session, item)).sort((a, b) => b.deleted!.at.localeCompare(a.deleted!.at)).map((item) => toDeleted(store, session, item));
  const page = paginate(items, query);
  return { body: { ...page, meta: { ...page.meta, days: store.settings.system.recycleBinDays.value, sample: store.settings.system.recycleBinDays.sample } } };
};
const restoreFile = (context: Context): Result => {
  const { store, session, params } = context;
  const item = findFile(store, params.id);
  if (!item || !inMyBin(store, session, item)) throw forbidden();
  // Its folder may be gone by now. Then it goes to the top of the space.
  const folder = item.folderId ? findFile(store, item.folderId) : undefined;
  if (!folder || isGone(store, folder)) item.folderId = null;
  item.name = freeName(item.name, siblings(store, item, item.id).map((other) => other.name));
  item.deleted = null;
  item.updatedAt = now();
  note(item, "Restored from the recycle bin", session.person.id);
  return { body: { data: { ...toFileItem(store, session, item), folderId: item.folderId } } };
};

// ---- Uploads: in parts, so that a dropped connection loses little

const uploadSchema = z.object({ name: itemName, size: z.int().positive("This file is empty. Choose another one."), ...placeInput, versionOf: z.string().nullable().default(null) });
const startUpload = (context: Context): Result => {
  const { store, session, body } = context;
  const input = parse(uploadSchema, body);
  if (!FILE_TYPES[extensionOf(input.name)]) throw invalid({ name: ["This type of file is not accepted. Choose a PDF, Word, Excel or picture file."] });
  if (input.size > MAX_FILE_MB * 1024 * 1024) throw invalid({ name: [`This file is too large. Choose one up to ${MAX_FILE_MB} MB.`] });
  let place = readPlace(context, input);
  if (input.versionOf) {
    const item = readFor({ ...context, params: { id: input.versionOf } }, "new_version");
    if (kindOf(item.name) !== kindOf(input.name)) throw invalid({ name: [`Choose the same type of file as ${item.name}.`] });
    place = { spaceId: item.spaceId, folderId: item.folderId };
  } else {
    requirePlace(context, place);
    if (!mayAddTo(store, session, place)) throw forbidden();
  }
  requireRoom(store, place.spaceId, input.size, "name");
  const upload = { id: crypto.randomUUID(), personId: session.person.id, name: input.name, size: input.size, ...place, received: new Uint8Array(), versionOf: input.versionOf };
  store.uploads.set(upload.id, upload);
  const same = input.versionOf ? undefined : siblings(store, place).find((item) => item.name.toLowerCase() === input.name.toLowerCase());
  const data: UploadStart = {
    id: upload.id, partSize: PART_SIZE, received: 0,
    clash: same ? { id: same.id, name: same.name, canAddVersion: same.type === "file" && actionsOn(store, session, same).includes("new_version") } : null,
  };
  return { status: 201, body: { data } };
};
function readUpload({ store, session, params }: Context) {
  const upload = store.uploads.get(params.id);
  if (!upload || upload.personId !== session.person.id) throw notFound();
  return upload;
}
const getUpload = (context: Context): Result => ({ body: { data: { received: readUpload(context).received.length } } });
const addPart = (context: Context): Result => {
  const upload = readUpload(context);
  const { body, query } = context;
  if (!(body instanceof Uint8Array)) throw new HttpError(400, "The request could not be read.");
  if (Number(query.get("offset")) !== upload.received.length) throw new HttpError(409, "This part is out of order. Ask how much has arrived and go on from there.");
  if (upload.received.length + body.length > upload.size) throw invalid({ form: ["More arrived than this file holds. Choose the file again."] });
  const received = new Uint8Array(upload.received.length + body.length);
  received.set(upload.received);
  received.set(body, upload.received.length);
  upload.received = received;
  return { body: { data: { received: received.length } } };
};
const cancelUpload = (context: Context): Result => {
  context.store.uploads.delete(readUpload(context).id);
  return { status: 204 };
};
const finishUpload = (context: Context): Result => {
  const { store, session, body } = context;
  const upload = readUpload(context);
  if (upload.received.length !== upload.size) throw new HttpError(409, "The file has not arrived in full. Go on with the upload.");
  const { clash, note: comment } = parse(z.object({ clash: z.enum(["version", "copy"]).nullable().default(null), note: z.string().trim().max(200, "Shorten the note to 200 characters or fewer.").default("") }), body);
  const place: Place = { spaceId: upload.spaceId, folderId: upload.folderId };
  const same = upload.versionOf ? findFile(store, upload.versionOf) : siblings(store, place).find((item) => item.name.toLowerCase() === upload.name.toLowerCase());
  const asVersion = same !== undefined && (upload.versionOf !== null || clash === "version");
  if (same && !asVersion && clash !== "copy") throw invalid({ clash: [`${same.name} is already here. Choose what to do with it.`] });
  if (asVersion && !actionsOn(store, session, same).includes("new_version")) throw invalid({ clash: [`You cannot change ${same.name}. Keep both files instead.`] });
  requireRoom(store, place.spaceId, upload.size, "form");
  const isText = ["txt", "csv"].includes(extensionOf(upload.name));
  const version: MockVersion = {
    id: crypto.randomUUID(), size: upload.size, byId: session.person.id, at: now(), note: comment || null, checkedAt: Date.now() + CHECK_TIME,
    // The usual harmless test word for virus checkers.
    infected: /eicar/i.test(upload.name), bytes: upload.received, pages: null,
  };
  const item = asVersion ? same : newItem(store, place, freeName(upload.name, siblings(store, place).map((other) => other.name)), session.person.id, "file");
  item.versions.push(version);
  item.updatedAt = version.at;
  item.text = isText ? new TextDecoder().decode(upload.received).slice(0, 20_000) : "";
  if (asVersion) {
    note(item, `Added version ${item.versions.length}`, session.person.id);
    // Uploading the new copy is what the file was checked out for.
    if (item.lock?.byId === session.person.id) item.lock = null;
  }
  store.uploads.delete(upload.id);
  return { status: 201, body: { data: toFileItem(store, session, item) } };
};

// ---- Versions, check-out, comments, links

const restoreVersion = (context: Context): Result => {
  const { session, params } = context;
  const item = readFor(context, "restore_version");
  const index = item.versions.findIndex((version) => version.id === params.versionId);
  if (index < 0) throw notFound();
  if (index === item.versions.length - 1) throw invalid({ form: ["This version is already in use."] });
  if (scanOf(item.versions[index]) !== "clean") throw invalid({ form: ["This version did not pass the virus check."] });
  item.versions.push({ ...item.versions[index], id: crypto.randomUUID(), byId: session.person.id, at: now(), note: `Version ${index + 1}, restored` });
  item.updatedAt = now();
  note(item, `Restored version ${index + 1}`, session.person.id);
  return answer(context, item);
};
const checkOut = (context: Context): Result => {
  const item = readFor(context, "check_out");
  item.lock = { byId: context.session.person.id, at: now() };
  note(item, "Checked out", context.session.person.id);
  return answer(context, item);
};
const release = (context: Context): Result => {
  const { store, session } = context;
  const item = readFor(context, "release");
  const { byId } = item.lock!;
  item.lock = null;
  note(item, byId === session.person.id ? "Released" : `Released for ${nameOf(store, byId)}`, session.person.id);
  if (byId !== session.person.id) notify(store, byId, "file_shared", `${session.person.name} released ${item.name}, which you had checked out`, `/files/item/${item.id}`);
  return answer(context, item);
};
const addComment = (context: Context): Result => {
  const { store, session, body } = context;
  const item = readFor(context, "comment");
  const input = parse(z.object({ text: text("Write a comment.").max(1000, "Shorten the comment to 1,000 characters or fewer.") }), body);
  item.comments.push({ id: crypto.randomUUID(), byId: session.person.id, at: now(), text: input.text });
  if (item.ownerId !== session.person.id) notify(store, item.ownerId, "file_shared", `${session.person.name} commented on ${item.name}`, `/files/item/${item.id}`);
  return answer(context, item, 201);
};

const RECORDS = { LV: "leave", RQ: "requisition", GV: "voucher" } as const;
const addLink = (context: Context): Result => {
  const { store, session, body } = context;
  const item = readFor(context, "link");
  const { reference } = parse(z.object({ reference: text("Enter a reference number.") }), body);
  const id = reference.toUpperCase();
  const person = id.startsWith("BIG-") ? store.people.find((other) => other.staffNo === id) : undefined;
  const refused = invalid({ reference: ["No record you can open has this number. Check it, for example RQ-0029."] });
  if (person) {
    if (!session.can("staff.view", { orgPath: orgPath(store, person.org_node_id) })) throw refused;
  } else {
    try {
      readRequest({ ...context, params: { id } });
    } catch {
      throw refused;
    }
  }
  const link = person ? { kind: "staff" as const, id: person.id } : { kind: RECORDS[id.slice(0, 2) as keyof typeof RECORDS], id };
  if (item.links.some((other) => other.id === link.id)) throw invalid({ reference: ["This record is already linked."] });
  item.links.push(link);
  note(item, `Linked to ${person ? "a staff record" : id}`, session.person.id);
  return answer(context, item, 201);
};
const removeLink = (context: Context): Result => {
  const item = readFor(context, "link");
  item.links = item.links.filter((link) => link.id !== context.params.recordId);
  note(item, "Removed a linked record", context.session.person.id);
  return answer(context, item);
};

// ---- Sharing

const shareSchema = z.object({
  kind: z.enum(["person", "role", "department", "unit"], { error: "Choose who to share with." }),
  targetId: text("Choose who to share with."),
  level: z.enum(["view", "comment", "edit"], { error: "Choose what they can do." }).default("view"),
  endDate: z.string().refine(isCalendarDate, "Enter a real date, for example 11 Jan 2027.").nullable().default(null),
});
const requireSharing = ({ session }: Context) => {
  if (!session.can("file.share")) throw forbidden();
};
/** Everyone and every place inside BIG, whatever the person may see elsewhere: names only. */
const listTargets = (context: Context): Result => {
  requireSharing(context);
  const { store, session, query } = context;
  const search = query.get("search")?.trim().toLowerCase() ?? "";
  const people = store.people
    .filter((person) => person.status === "active" && person.id !== session.person.id && isWithin(orgPath(store, person.org_node_id), "big") && `${person.name} ${person.staffNo ?? ""}`.toLowerCase().includes(search))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map<PersonChoice>(({ id, name, staffNo, jobTitle, org_node_id }) => ({ id, name, staffNo, jobTitle, unit: nearest(store, org_node_id, ["unit", "office"])?.name ?? "" }));
  return { body: paginate(people, query) };
};
const listShareRoles = (context: Context): Result => {
  requireSharing(context);
  return { body: { data: context.store.roles.filter((role) => !role.retired && role.permissions.includes("file.view") || peopleIn(context.store, "role", role.id).some((person) => isWithin(orgPath(context.store, person.org_node_id), "big"))).map(({ id, name }) => ({ id, name })) } };
};
function readTarget({ store }: Context, { kind, targetId }: { kind: z.infer<typeof shareSchema>["kind"]; targetId: string }) {
  const name = targetName(store, kind, targetId);
  const node = kind === "department" || kind === "unit" ? findNode(store, targetId) : null;
  const isRightKind = node === null || (kind === "department" ? node?.kind === "department" : node?.kind === "unit" || node?.kind === "office");
  if (!name || !isRightKind || (node && !isWithin(node.path, "big"))) throw invalid({ targetId: ["Choose who to share with."] });
  return { name, people: peopleIn(store, kind, targetId) };
}
const previewShare = (context: Context): Result => {
  requireSharing(context);
  const { name, people } = readTarget(context, parse(shareSchema.pick({ kind: true, targetId: true }), context.body));
  return { body: { data: { name, people: people.length } satisfies SharePreview } };
};
const addShare = (context: Context): Result => {
  const { store, session, body } = context;
  const item = readFor(context, "share");
  const input = parse(shareSchema, body);
  const { name, people } = readTarget(context, input);
  if (input.kind === "person" && input.targetId === item.ownerId) throw invalid({ targetId: [`${name} owns this already. Choose someone else.`] });
  if (input.endDate && input.endDate < todayInLagos()) throw invalid({ endDate: [`This date is in the past. Choose ${formatDate(todayInLagos())} or later.`] });
  // Sharing again with the same people changes what they can do.
  item.shares = item.shares.filter((share) => !(share.kind === input.kind && share.targetId === input.targetId));
  item.shares.push({ id: crypto.randomUUID(), ...input, byId: session.person.id, at: now() });
  note(item, `Shared with ${name}, to ${input.level}`, session.person.id);
  for (const person of people) if (person.id !== session.person.id) notify(store, person.id, "file_shared", `${session.person.name} shared ${item.name} with you`, item.type === "folder" ? `/files/${item.id}` : `/files/item/${item.id}`);
  return answer(context, item, 201);
};
const removeShare = (context: Context): Result => {
  const { store, session, params } = context;
  const item = readFor(context, "share");
  const share = item.shares.find(({ id }) => id === params.shareId);
  if (!share) throw notFound();
  item.shares = item.shares.filter((other) => other !== share);
  note(item, `Stopped sharing with ${targetName(store, share.kind, share.targetId)}`, session.person.id);
  return answer(context, item);
};

const addOutsideLink = (context: Context): Result => {
  const { session, body } = context;
  const item = readFor(context, "share_outside");
  const today = todayInLagos();
  const input = parse(z.object({
    password: text("Enter a password.").min(8, "Use 8 characters or more."),
    expiresOn: text("Choose the last day.").refine(isCalendarDate, "Enter a real date, for example 11 Jan 2027.").refine((date) => date >= today, `This date is in the past. Choose ${formatDate(today)} or later.`),
  }), body);
  item.outsideLinks.push({ id: crypto.randomUUID(), token: crypto.randomUUID().replaceAll("-", ""), ...input, byId: session.person.id, opened: 0 });
  note(item, `Made a link for people outside BIG, until ${formatDate(input.expiresOn)}`, session.person.id);
  return answer(context, item, 201);
};
const removeOutsideLink = (context: Context): Result => {
  const item = readFor(context, "share_outside");
  item.outsideLinks = item.outsideLinks.filter((link) => link.id !== context.params.linkId);
  note(item, "Removed a link for people outside BIG", context.session.person.id);
  return answer(context, item);
};
/** The same answer for a wrong password, an old link and no link at all. */
const outsideRefused = () => new HttpError(403, "This link or password does not work. Check the password, or ask the person who sent the link.");
function findOutside({ store, params }: PublicContext) {
  for (const item of store.files) {
    const link = item.outsideLinks.find(({ token }) => token === params.token);
    const version = versionInUse(item);
    if (link && version && store.settings.system.outsideSharing.value && link.expiresOn >= todayInLagos() && !isGone(store, item) && scanOf(version) === "clean") return { item, link, version };
  }
  throw outsideRefused();
}
const TICKET_TIME = 5 * 60_000;
const openOutside = (context: PublicContext): Result => {
  const { password } = parse(z.object({ password: text("Enter the password.") }), context.body);
  const { item, link, version } = findOutside(context);
  if (link.password !== password) throw outsideRefused();
  link.opened += 1;
  note(item, "Opened by somebody outside BIG", null);
  const ticket = crypto.randomUUID();
  context.store.tickets.set(ticket, { token: link.token, until: Date.now() + TICKET_TIME });
  return { body: { data: { name: item.name, size: version.size, expiresOn: link.expiresOn, downloadPath: `/outside-files/${link.token}/content?ticket=${ticket}` } satisfies OutsideFile } };
};
const downloadOutside = (context: PublicContext): Result => {
  const { item, version } = findOutside(context);
  const ticket = context.store.tickets.get(context.query.get("ticket") ?? "");
  if (!ticket || ticket.token !== context.params.token || ticket.until < Date.now()) throw outsideRefused();
  return { file: { bytes: version.bytes, type: mimeOf(item.name), name: item.name, download: true } };
};

// ---- The bytes

const getContent = (context: Context): Result => {
  const { store, session, query } = context;
  const item = readFile(context);
  const version = query.get("version") ? item.versions.find(({ id }) => id === query.get("version")) : versionInUse(item);
  if (!version) throw notFound();
  const scan = scanOf(version);
  if (scan !== "clean") throw new HttpError(409, scan === "checking" ? "This file is still being checked for viruses. Try again in a moment." : "This file has a virus and cannot be opened.");
  const download = query.get("download") === "1";
  if (download) {
    recordOpening(store, session, item, "Downloaded");
    const { isOversight } = accessTo(store, session, item)!;
    return { file: { bytes: version.bytes, type: mimeOf(item.name), name: item.name, download }, audit: { module: "file", action: isOversight ? "Private file downloaded" : "File downloaded", record: `${item.id} ${item.name}`, changes: [] } };
  }
  const shown = version.pages ?? version.bytes;
  if (!version.pages && !["pdf", "image"].includes(kindOf(item.name))) throw notFound();
  return { file: { bytes: shown, type: version.pages ? "application/pdf" : mimeOf(item.name), name: item.name, download } };
};

// ---- Oversight and reports

const listOversight = ({ store, session, query }: Context): Result => {
  if (!session.can("file.oversee")) throw forbidden();
  const search = query.get("search")?.trim().toLowerCase() ?? "";
  const people = store.people
    .filter((person) => person.staffNo !== null && person.id !== session.person.id && session.can("file.oversee", { orgPath: orgPath(store, person.org_node_id) }) && `${person.name} ${person.staffNo}`.toLowerCase().includes(search))
    .map<OversightPerson>((person) => {
      const spaceId = privateSpace(person.id);
      return {
        id: person.id, name: person.name, staffNo: person.staffNo, jobTitle: person.jobTitle, unit: nearest(store, person.org_node_id, ["unit", "office"])?.name ?? "",
        files: store.files.filter((item) => item.spaceId === spaceId && item.type === "file" && !isGone(store, item)).length, size: storageUsed(store, spaceId), hasLeft: person.status === "ended",
      };
    })
    .sort((a, b) => Number(b.files > 0) - Number(a.files > 0) || a.name.localeCompare(b.name));
  return { body: paginate(people, query) };
};

const getReports = ({ store, session }: Context): Result => {
  if (!session.can("file.report.view")) throw forbidden();
  const alive = store.files.filter((item) => item.type === "file" && !isGone(store, item));
  const shared = alive.filter((item) => ownerOfSpace(item.spaceId) === null);
  const today = todayInLagos();
  const placeOf = (item: MockFile) => [spaceName(store, item.spaceId), ...ancestorsOf(store, item).map(({ name }) => name)].join(" › ");
  const data: FileReports = {
    storage: store.orgNodes.filter((node) => node.kind === "unit" || node.kind === "office").map(({ id, name, path }) => {
      const places = store.orgNodes.filter((node) => isWithin(node.path, path)).map((node) => node.id);
      return { id, name, files: shared.filter((item) => places.includes(item.spaceId)).length, used: places.reduce((sum, place) => sum + storageUsed(store, place), 0), limit: storageLimit(store, id) };
    }).sort((a, b) => b.used - a.used),
    outside: alive.flatMap((item) => item.outsideLinks.filter((link) => link.expiresOn >= today).map((link) => ({ id: link.id, name: item.name, owner: toRef(store, item.ownerId)!.name, expiresOn: link.expiresOn, opened: link.opened }))),
    // Private files stay out of it: their names are private too.
    mostUsed: shared.filter((item) => item.opened > 0).sort((a, b) => b.opened - a.opened).slice(0, 10).map((item) => ({ id: item.id, name: item.name, place: placeOf(item), opened: item.opened })),
    pastRetention: shared.filter((item) => item.official && item.official.keepUntil < today).map((item) => ({ id: item.id, name: item.name, place: placeOf(item), keepUntil: item.official!.keepUntil })),
  };
  return { body: { data } };
};

export const fileRoutes: MockRoute[] = [
  // Before /files/:id, which would match them too.
  { method: "GET", path: "/files/spaces", handle: listSpaces },
  { method: "GET", path: "/files", handle: listFiles },
  { method: "GET", path: "/files/destinations", handle: listDestinations },
  { method: "GET", path: "/files/bin", handle: listBin },
  { method: "GET", path: "/files/oversight", handle: listOversight },
  { method: "GET", path: "/files/reports", handle: getReports },
  { method: "GET", path: "/files/share-people", handle: listTargets },
  { method: "GET", path: "/files/share-roles", handle: listShareRoles },
  { method: "POST", path: "/files/share-preview", handle: previewShare },
  { method: "POST", path: "/files/folders", handle: addFolder },
  { method: "POST", path: "/files/uploads", handle: startUpload },
  { method: "GET", path: "/files/uploads/:id", handle: getUpload },
  { method: "PUT", path: "/files/uploads/:id", handle: addPart },
  { method: "DELETE", path: "/files/uploads/:id", handle: cancelUpload },
  { method: "POST", path: "/files/uploads/:id/finish", handle: finishUpload },
  { method: "GET", path: "/files/:id", handle: getFile },
  { method: "PATCH", path: "/files/:id", handle: changeFile },
  { method: "DELETE", path: "/files/:id", handle: deleteFile },
  { method: "GET", path: "/files/:id/content", handle: getContent },
  { method: "POST", path: "/files/:id/move", handle: moveFile },
  { method: "POST", path: "/files/:id/restore", handle: restoreFile },
  { method: "POST", path: "/files/:id/check-out", handle: checkOut },
  { method: "POST", path: "/files/:id/release", handle: release },
  { method: "POST", path: "/files/:id/versions/:versionId/restore", handle: restoreVersion },
  { method: "POST", path: "/files/:id/comments", handle: addComment },
  { method: "POST", path: "/files/:id/links", handle: addLink },
  { method: "DELETE", path: "/files/:id/links/:recordId", handle: removeLink },
  { method: "POST", path: "/files/:id/shares", handle: addShare },
  { method: "DELETE", path: "/files/:id/shares/:shareId", handle: removeShare },
  { method: "POST", path: "/files/:id/outside-links", handle: addOutsideLink },
  { method: "DELETE", path: "/files/:id/outside-links/:linkId", handle: removeOutsideLink },
  { method: "POST", path: "/outside-files/:token", public: true, handle: openOutside },
  { method: "GET", path: "/outside-files/:token/content", public: true, handle: downloadOutside },
];
