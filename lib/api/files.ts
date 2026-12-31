import { ApiError, type ApiOptions, fileUrl, request } from "@/lib/api/client";
import type {
  Attachment, DeletedFileList, FileDestination, FileDetail, FileItem, FileListing, FileQuery, FileReports, FileSpace, ItemResponse, ListResponse, OrgRef, OutsideFile, OversightPerson, PersonChoice, ShareInput, SharePreview, ShareTargetKind, UploadStart,
} from "@/lib/api/types";

/** Fits `FileUpload`. The browser cannot report progress here, so the bar fills when the file has arrived. */
export async function uploadFile(file: File, { onProgress, signal }: { onProgress: (percent: number) => void; signal: AbortSignal }, options?: ApiOptions): Promise<Attachment> {
  const body = new FormData();
  body.set("file", file);
  const { data } = await request<ItemResponse<Attachment>>("/files", { method: "POST", body }, { signal, ...options });
  onProgress(100);
  return data;
}

const one = (id: string) => `/files/${id}`;
export const listFileSpaces = (options?: ApiOptions) => request<ItemResponse<FileSpace[]>>("/files/spaces", {}, options);
export const listFiles = (query: FileQuery, options?: ApiOptions) => request<FileListing>("/files", { query }, options);
export const getFile = (id: string, options?: ApiOptions) => request<ItemResponse<FileDetail>>(one(id), {}, options);
export const listDestinations = (options?: ApiOptions) => request<ItemResponse<FileDestination[]>>("/files/destinations", {}, options);
export const listDeletedFiles = (query: { page?: number }, options?: ApiOptions) => request<DeletedFileList>("/files/bin", { query }, options);
export const listFilePeople = (query: { search?: string; page?: number }, options?: ApiOptions) => request<ListResponse<OversightPerson>>("/files/oversight", { query }, options);
export const getFileReports = (options?: ApiOptions) => request<ItemResponse<FileReports>>("/files/reports", {}, options);

export const addFolder = (body: { name: string; spaceId: string; folderId: string | null }) => request<ItemResponse<FileDetail>>("/files/folders", { method: "POST", body });
export const changeFile = (id: string, body: { name?: string; tags?: string[] }) => request<ItemResponse<FileDetail>>(one(id), { method: "PATCH", body });
export const moveFile = (id: string, body: { spaceId: string; folderId: string | null }) => request<ItemResponse<FileDetail>>(`${one(id)}/move`, { method: "POST", body });
export const deleteFile = (id: string) => request<ItemResponse<{ days: number }>>(one(id), { method: "DELETE" });
export const restoreFile = (id: string) => request<ItemResponse<FileItem & { folderId: string | null }>>(`${one(id)}/restore`, { method: "POST" });
export const checkOutFile = (id: string) => request<ItemResponse<FileDetail>>(`${one(id)}/check-out`, { method: "POST" });
export const releaseFile = (id: string) => request<ItemResponse<FileDetail>>(`${one(id)}/release`, { method: "POST" });
export const restoreVersion = (id: string, versionId: string) => request<ItemResponse<FileDetail>>(`${one(id)}/versions/${versionId}/restore`, { method: "POST" });
export const commentOnFile = (id: string, text: string) => request<ItemResponse<FileDetail>>(`${one(id)}/comments`, { method: "POST", body: { text } });
export const linkRecord = (id: string, reference: string) => request<ItemResponse<FileDetail>>(`${one(id)}/links`, { method: "POST", body: { reference } });
export const unlinkRecord = (id: string, recordId: string) => request<ItemResponse<FileDetail>>(`${one(id)}/links/${recordId}`, { method: "DELETE" });

export const listSharePeople = (search: string, options?: ApiOptions) => request<ListResponse<PersonChoice>>("/files/share-people", { query: { search, perPage: 20 } }, options);
export const listShareRoles = (options?: ApiOptions) => request<ItemResponse<OrgRef[]>>("/files/share-roles", {}, options);
export const previewShare = (body: { kind: ShareTargetKind; targetId: string }, options?: ApiOptions) => request<ItemResponse<SharePreview>>("/files/share-preview", { method: "POST", body }, options);
export const shareFile = (id: string, body: ShareInput) => request<ItemResponse<FileDetail>>(`${one(id)}/shares`, { method: "POST", body });
export const stopSharing = (id: string, shareId: string) => request<ItemResponse<FileDetail>>(`${one(id)}/shares/${shareId}`, { method: "DELETE" });
export const addOutsideLink = (id: string, body: { password: string; expiresOn: string }) => request<ItemResponse<FileDetail>>(`${one(id)}/outside-links`, { method: "POST", body });
export const removeOutsideLink = (id: string, linkId: string) => request<ItemResponse<FileDetail>>(`${one(id)}/outside-links/${linkId}`, { method: "DELETE" });
/** For people outside BIG. The password goes in the body, never in the address. */
export const openOutsideFile = (token: string, password: string) => request<ItemResponse<OutsideFile>>(`/outside-files/${token}`, { method: "POST", body: { password } });

export const previewUrl = (id: string, versionId?: string) => fileUrl(`${one(id)}/content`, { version: versionId });
export const downloadUrl = (id: string, versionId?: string) => fileUrl(`${one(id)}/content`, { version: versionId, download: 1 });

export const startUpload = (body: { name: string; size: number; spaceId: string; folderId: string | null; versionOf?: string | null }, options?: ApiOptions) => request<ItemResponse<UploadStart>>("/files/uploads", { method: "POST", body }, options);
const cancelUpload = (id: string) => request<void>(`/files/uploads/${id}`, { method: "DELETE" });
export const finishUpload = (id: string, body: { clash?: "version" | "copy" | null; note?: string }) => request<ItemResponse<FileItem>>(`/files/uploads/${id}/finish`, { method: "POST", body });
export const dropUpload = (id: string) => void cancelUpload(id).catch(() => undefined);

const pause = (milliseconds: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const timer = setTimeout(resolve, milliseconds);
  signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
});
/** Seconds between tries when the connection drops. After the last one the person decides. */
const WAITS = [1, 2, 4, 8];

/** Sends what is missing of a file, part by part. A dropped connection costs one part, not the whole file. */
export async function sendParts(file: Blob, { id, partSize }: Pick<UploadStart, "id" | "partSize">, { onProgress, onWaiting, signal }: { onProgress: (percent: number) => void; onWaiting?: (isWaiting: boolean) => void; signal: AbortSignal }) {
  let received: number | null = null;
  let tries = 0;
  while (received === null || received < file.size) {
    try {
      const { data }: ItemResponse<{ received: number }> = received === null
        ? await request<ItemResponse<{ received: number }>>(`/files/uploads/${id}`, {}, { signal })
        : await request<ItemResponse<{ received: number }>>(`/files/uploads/${id}`, { method: "PUT", query: { offset: received }, body: file.slice(received, received + partSize) }, { signal });
      received = data.received;
      tries = 0;
      onWaiting?.(false);
      onProgress(Math.round((received / file.size) * 100));
    } catch (error) {
      // Only a lost connection, a busy server or a part out of order is worth another try.
      const canRetry = error instanceof ApiError && (error.status === 0 || error.status >= 500 || error.status === 409);
      if (!canRetry || tries >= WAITS.length) throw error;
      onWaiting?.(true);
      await pause(WAITS[tries] * 1000, signal);
      tries += 1;
      received = null;
    }
  }
}
