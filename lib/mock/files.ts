import type { DeletedFile, FileAccess, FileAction, FileCrumb, FileDetail, FileItem, FileLevel, FileListing, FileSpace, FileVersion, LinkedRecord, ShareTargetKind } from "@/lib/api/types";
import { addDays, todayInLagos } from "@/lib/dates";
import { type Session, forbidden } from "@/lib/mock/http";
import { lineManagerOf } from "@/lib/mock/managers";
import { notify } from "@/lib/mock/notify";
import { holdsRole } from "@/lib/mock/roles";
import type { MockFile, MockVersion } from "@/lib/mock/seed/files";
import type { MockPerson } from "@/lib/mock/seed/people";
import { type MockStore, findNode, findPerson, orgPath, toRef } from "@/lib/mock/store";
import { isWithin } from "@/lib/permissions";
import { freeName, highest, isAtLeast, kindOf } from "@/modules/files/rules";

const MEGABYTE = 1024 * 1024;
const PRIVATE = "me:";
export const privateSpace = (personId: string) => `${PRIVATE}${personId}`;
export const ownerOfSpace = (spaceId: string) => (spaceId.startsWith(PRIVATE) ? spaceId.slice(PRIVATE.length) : null);
export const nameOf = (store: MockStore, personId: string | null) => toRef(store, personId)?.name ?? "BIG-EMS";

export const findFile = (store: MockStore, id: string) => store.files.find((item) => item.id === id);
export function ancestorsOf(store: MockStore, item: Pick<MockFile, "folderId">): MockFile[] {
  const folder = item.folderId ? findFile(store, item.folderId) : undefined;
  return folder ? [...ancestorsOf(store, folder), folder] : [];
}
/** In the recycle bin itself, or inside a folder that is. */
export const isGone = (store: MockStore, item: MockFile) => item.deleted !== null || ancestorsOf(store, item).some((folder) => folder.deleted !== null);
export const isInside = (store: MockStore, item: MockFile, folderId: string) => item.id === folderId || ancestorsOf(store, item).some((folder) => folder.id === folderId);

// ---- Who may do what

const worksIn = (store: MockStore, person: MockPerson, nodeId: string) => isWithin(orgPath(store, person.org_node_id), orgPath(store, nodeId));
export function peopleIn(store: MockStore, kind: ShareTargetKind, targetId: string): MockPerson[] {
  return store.people.filter((person) => person.status === "active" && (
    kind === "person" ? person.id === targetId : kind === "role" ? holdsRole(store, person, targetId) : worksIn(store, person, targetId)));
}
export const targetName = (store: MockStore, kind: ShareTargetKind, targetId: string) =>
  (kind === "person" ? toRef(store, targetId)?.name : kind === "role" ? store.roles.find((role) => role.id === targetId)?.name : findNode(store, targetId)?.name) ?? "";

type Access = { level: FileLevel; isOversight: boolean };
/** Null when the person may not even know that it exists. */
export function accessTo(store: MockStore, { person, can }: Session, item: MockFile): Access | null {
  const owner = ownerOfSpace(item.spaceId);
  const levels: (FileLevel | null)[] = [];
  if (can("file.view")) {
    if (owner === person.id) levels.push("manage");
    if (owner === null) {
      if (can("file.space.manage", { orgPath: orgPath(store, item.spaceId) })) levels.push("manage");
      if (worksIn(store, person, item.spaceId)) levels.push(item.ownerId === person.id ? "manage" : "view");
    }
    const today = todayInLagos();
    for (const holder of [...ancestorsOf(store, item), item]) {
      for (const share of holder.shares) {
        if (share.endDate !== null && share.endDate < today) continue;
        if (peopleIn(store, share.kind, share.targetId).some(({ id }) => id === person.id)) levels.push(share.level);
      }
    }
  }
  const level = highest(levels);
  if (level) return { level, isOversight: false };
  const place = owner ? orgPath(store, findPerson(store, owner)?.org_node_id ?? "") : orgPath(store, item.spaceId);
  return can("file.oversee", { orgPath: place }) ? { level: "view", isOversight: true } : null;
}

export type Place = { spaceId: string; folderId: string | null };
export function mayAddTo(store: MockStore, session: Session, { spaceId, folderId }: Place): boolean {
  const { person, can } = session;
  if (!can("file.create")) return false;
  const owner = ownerOfSpace(spaceId);
  if (owner === person.id) return true;
  if (owner === null && (can("file.space.manage", { orgPath: orgPath(store, spaceId) }) || worksIn(store, person, spaceId))) return true;
  const folder = folderId ? findFile(store, folderId) : undefined;
  return folder !== undefined && isAtLeast(accessTo(store, session, folder)?.level ?? null, "edit");
}

export const versionInUse = (item: MockFile): MockVersion | null => item.versions.at(-1) ?? null;
export const scanOf = (version: MockVersion) => (Date.now() < version.checkedAt ? "checking" : version.infected ? "infected" : "clean");

export function actionsOn(store: MockStore, session: Session, item: MockFile): FileAction[] {
  const access = accessTo(store, session, item);
  if (!access || isGone(store, item)) return [];
  const { person, can } = session;
  const { level } = access;
  const isFile = item.type === "file";
  const isLockedByOther = item.lock !== null && item.lock.byId !== person.id;
  const version = versionInUse(item);
  const actions: FileAction[] = [];
  if (version && scanOf(version) === "clean") actions.push("download");
  if (isFile && isAtLeast(level, "comment")) actions.push("comment");
  if (isAtLeast(level, "edit") && can("file.edit")) {
    if (!isLockedByOther) {
      actions.push("rename");
      if (isFile) actions.push("new_version", "tag", "link");
      if (isFile && !item.lock) actions.push("check_out");
      if (item.versions.length > 1) actions.push("restore_version");
      if (level === "manage") actions.push("move");
    }
    if (item.lock && (!isLockedByOther || level === "manage")) actions.push("release");
  }
  if (level === "manage" && can("file.share")) {
    actions.push("share");
    if (isFile && store.settings.system.outsideSharing.value) actions.push("share_outside");
  }
  if (level === "manage" && can("file.delete") && !isLockedByOther) actions.push("delete");
  return actions;
}

// ---- Spaces and storage

export function spaceName(store: MockStore, spaceId: string, viewerId?: string): string {
  const owner = ownerOfSpace(spaceId);
  if (owner === null) return findNode(store, spaceId)?.name ?? "";
  return owner === viewerId ? "My files" : `Private files of ${nameOf(store, owner)}`;
}
/** Files in the recycle bin and old versions take up space too. */
export const storageUsed = (store: MockStore, spaceId: string) =>
  store.files.filter((item) => item.spaceId === spaceId).reduce((sum, item) => sum + item.versions.reduce((size, version) => size + version.size, 0), 0);
export function storageLimit(store: MockStore, spaceId: string): number {
  const { storagePerPersonMb, storagePerUnitMb } = store.settings.system;
  return (ownerOfSpace(spaceId) ? storagePerPersonMb.value : storagePerUnitMb.value) * MEGABYTE;
}
export function spacesFor(store: MockStore, session: Session): FileSpace[] {
  const { person, can } = session;
  if (!can("file.view")) return [];
  const { storagePerPersonMb, storagePerUnitMb } = store.settings.system;
  const own = privateSpace(person.id);
  const places = store.orgNodes.filter((node) => ["unit", "office", "department"].includes(node.kind) && isWithin(node.path, "big") && (worksIn(store, person, node.id) || can("file.space.manage", { orgPath: node.path })));
  return [
    { id: "me", kind: "mine", name: "My files", canAdd: can("file.create"), used: storageUsed(store, own), limit: storageLimit(store, own), sample: storagePerPersonMb.sample },
    ...places.map<FileSpace>((node) => ({
      id: node.id, kind: node.kind === "department" ? "department" : "unit", name: node.name, canAdd: mayAddTo(store, session, { spaceId: node.id, folderId: null }),
      used: storageUsed(store, node.id), limit: storageLimit(store, node.id), sample: storagePerUnitMb.sample,
    })),
  ];
}
/** `me` in an address stands for the signed-in person's own space. */
export const spaceFrom = (id: string, personId: string) => (id === "me" ? privateSpace(personId) : id);
const spaceTo = (spaceId: string, personId: string) => (spaceId === privateSpace(personId) ? "me" : spaceId);

export function crumbsOf(store: MockStore, session: Session, item: Place): FileCrumb[] {
  const { person } = session;
  const folders = ancestorsOf(store, item);
  const seen = folders.filter((folder) => accessTo(store, session, folder) !== null);
  const isSpaceOpen = ownerOfSpace(item.spaceId) === person.id || spacesFor(store, session).some((space) => space.id === item.spaceId) || (session.can("file.oversee") && ownerOfSpace(item.spaceId) !== null);
  return [
    isSpaceOpen ? { id: null, name: spaceName(store, item.spaceId, person.id), spaceId: spaceTo(item.spaceId, person.id) } : { id: null, name: "Shared with me", spaceId: "shared" },
    ...seen.map((folder) => ({ id: folder.id, name: folder.name, spaceId: null })),
  ];
}

// ---- What the API returns

export function toFileItem(store: MockStore, session: Session, item: MockFile): FileItem {
  const version = versionInUse(item);
  return {
    id: item.id, name: item.name, kind: item.type === "folder" ? "folder" : kindOf(item.name), owner: toRef(store, item.ownerId)!, updatedAt: item.updatedAt,
    size: version?.size ?? null,
    isShared: item.shares.length > 0 || item.outsideLinks.length > 0,
    lock: item.lock && { by: nameOf(store, item.lock.byId), at: item.lock.at, isMine: item.lock.byId === session.person.id },
    scan: version && scanOf(version), isOfficial: item.official !== null,
    place: crumbsOf(store, session, item).map(({ name }) => name).join(" › "),
  };
}

function accessList(store: MockStore, session: Session, item: MockFile, mayShare: boolean): FileAccess[] {
  const owner = ownerOfSpace(item.spaceId);
  const today = todayInLagos();
  const shares = [...ancestorsOf(store, item), item].flatMap((holder) => holder.shares.filter(({ endDate }) => endDate === null || endDate >= today).map<FileAccess>(({ id, kind, targetId, level, endDate }) => ({
    id, kind, name: targetName(store, kind, targetId), level, endDate, from: holder === item ? null : holder.name, canRemove: mayShare && holder === item,
  })));
  const base: FileAccess[] = [{ id: "owner", kind: "owner", name: nameOf(store, item.ownerId), level: "manage", endDate: null, from: null, canRemove: false }];
  if (owner === null) base.push({ id: "space", kind: "space", name: `Everyone in ${spaceName(store, item.spaceId)}`, level: "view", endDate: null, from: null, canRemove: false });
  return [...base, ...shares];
}

const LINK_HREFS: Record<LinkedRecord["kind"], (id: string) => string> = { leave: (id) => `/leave/${id}`, requisition: (id) => `/requisitions/${id}`, voucher: (id) => `/vouchers/${id}`, staff: (id) => `/staff/${id}` };
const LINK_NAMES = { leave: "Leave request", requisition: "Requisition", voucher: "Guest voucher" } as const;

export function toFileDetail(store: MockStore, session: Session, item: MockFile): FileDetail {
  const access = accessTo(store, session, item);
  if (!access) throw forbidden();
  const actions = actionsOn(store, session, item);
  const version = versionInUse(item);
  const kind = kindOf(item.name);
  const canShow = version !== null && scanOf(version) === "clean" && (kind === "image" || kind === "pdf" || version.pages !== null);
  return {
    ...toFileItem(store, session, item), ...access,
    crumbs: crumbsOf(store, session, item), tags: item.tags, actions,
    access: accessList(store, session, item, actions.includes("share")),
    versions: item.versions.map<FileVersion>(({ id, size, byId, at, note, ...rest }, index) => ({ id, number: index + 1, size, by: nameOf(store, byId), at, note, scan: scanOf(rest as MockVersion), isCurrent: index === item.versions.length - 1 })).reverse(),
    activity: [...item.events].reverse().slice(0, 30).map(({ personId, ...event }) => ({ ...event, person: nameOf(store, personId) })),
    comments: item.comments.map(({ byId, ...comment }) => ({ ...comment, by: nameOf(store, byId) })),
    links: item.links.map(({ kind: record, id }) => ({ id, kind: record, name: record === "staff" ? `Staff record of ${nameOf(store, id)}` : `${LINK_NAMES[record]} ${id}`, href: LINK_HREFS[record](id) })),
    official: item.official,
    preview: canShow ? { kind: kind === "image" ? "image" : "pdf", text: item.text } : null,
    outsideLinks: actions.includes("share_outside") ? item.outsideLinks.map(({ id, token, expiresOn, byId, opened }) => ({ id, address: `/shared/${token}`, expiresOn, by: nameOf(store, byId), opened })) : [],
    outsideSharingAllowed: store.settings.system.outsideSharing.value,
  };
}

export const toDeleted = (store: MockStore, session: Session, item: MockFile): DeletedFile => {
  const { id, kind, name, owner, size, place } = toFileItem(store, session, item);
  return { id, kind, name, owner, size, place, deletedAt: item.deleted!.at, deletedBy: nameOf(store, item.deleted!.byId), goneOn: addDays(todayInLagos(new Date(item.deleted!.at)), store.settings.system.recycleBinDays.value) };
};

/** Folders first, then by name or as asked. */
export function sortFiles(items: FileItem[], sort: string | null): FileItem[] {
  const descending = sort?.startsWith("-") ? -1 : 1;
  const key = (sort ?? "name").replace(/^-/, "");
  const compare = (a: FileItem, b: FileItem) =>
    key === "updatedAt" ? a.updatedAt.localeCompare(b.updatedAt) : key === "size" ? (a.size ?? 0) - (b.size ?? 0) : key === "owner" ? a.owner.name.localeCompare(b.owner.name) : a.name.localeCompare(b.name, "en", { numeric: true });
  return [...items].sort((a, b) => Number(b.kind === "folder") - Number(a.kind === "folder") || compare(a, b) * descending);
}
export type ListingMeta = Pick<FileListing["meta"], "crumbs" | "canAdd" | "folder">;

/** Removes for good what has been in the recycle bin for long enough. */
export function emptyOldBin(store: MockStore) {
  const today = todayInLagos();
  const days = store.settings.system.recycleBinDays.value;
  const old = store.files.filter((item) => item.deleted && addDays(todayInLagos(new Date(item.deleted.at)), days) <= today);
  if (old.length > 0) store.files = store.files.filter((item) => !old.some((folder) => isInside(store, item, folder.id)));
}

/** The private files of somebody who left pass to their manager, in a folder of their own. */
export function handOverFiles(store: MockStore, person: MockPerson) {
  const files = store.files.filter((item) => item.spaceId === privateSpace(person.id));
  const manager = lineManagerOf(store, person);
  if (files.length === 0 || !manager) return;
  const spaceId = privateSpace(manager.id);
  const at = new Date().toISOString();
  const taken = store.files.filter((item) => item.spaceId === spaceId && item.folderId === null).map(({ name }) => name);
  const folder: MockFile = {
    id: nextFileId(store), type: "folder", name: freeName(`Files of ${person.name}`, taken), spaceId, folderId: null, ownerId: manager.id, updatedAt: at, tags: [], text: "", lock: null, versions: [], official: null, links: [], shares: [], comments: [],
    events: [{ id: crypto.randomUUID(), title: `Passed on from ${person.name}, who left`, personId: null, at }], outsideLinks: [], opened: 0, deleted: null,
  };
  store.files.push(folder);
  for (const item of files) Object.assign(item, { spaceId, ownerId: manager.id, folderId: item.folderId ?? folder.id, lock: null });
  notify(store, manager.id, "file_shared", `The files of ${person.name} are now yours`, `/files/${folder.id}`);
}
export const nextFileId = (store: MockStore) => `FL-${String(Math.max(0, ...store.files.map(({ id }) => Number(id.slice(3)))) + 1).padStart(4, "0")}`;
