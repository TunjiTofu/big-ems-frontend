import { type ApiOptions, request } from "@/lib/api/client";
import type {
  ItemResponse,
  ListResponse,
  OrgNode,
  Settings,
  SettingsGroup,
} from "@/lib/api/types";

export const listOrgNodes = (options?: ApiOptions) =>
  request<ListResponse<OrgNode>>("/org-nodes", { query: { perPage: 100 } }, options);

export const getSettings = <G extends SettingsGroup>(group: G, options?: ApiOptions) =>
  request<ItemResponse<Settings[G]>>(`/settings/${group}`, {}, options);
