import { type ApiOptions, request } from "@/lib/api/client";
import type { Draft, ItemResponse } from "@/lib/api/types";

/** Unfinished forms are kept by the API, never in the browser, because they can hold personal data. */
const address = (form: string) => `/me/drafts/${encodeURIComponent(form)}`;
export const getDraft = (form: string, options?: ApiOptions) => request<ItemResponse<Draft | null>>(address(form), {}, options);
export const saveDraft = (form: string, values: Record<string, unknown>, options?: ApiOptions) =>
  request<ItemResponse<Draft>>(address(form), { method: "PUT", body: { values } }, options);
export const deleteDraft = (form: string, options?: ApiOptions) => request<void>(address(form), { method: "DELETE" }, options);
