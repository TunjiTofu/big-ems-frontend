import { type ApiOptions, request } from "@/lib/api/client";
import type { ItemResponse, ListResponse, Notice, Notification, NotificationSetting } from "@/lib/api/types";

/** Newest day first, and unread first within each day. */
export const listNotifications = (query: { page?: number } = {}, options?: ApiOptions) =>
  request<ListResponse<Notification>>("/notifications", { query }, options);
export const markNotificationRead = (id: string, options?: ApiOptions) =>
  request<void>(`/notifications/${encodeURIComponent(id)}/read`, { method: "POST" }, options);
export const markAllNotificationsRead = (options?: ApiOptions) => request<void>("/notifications/read", { method: "POST" }, options);

export const listNotices = (query: { perPage?: number } = {}, options?: ApiOptions) =>
  request<ListResponse<Notice>>("/notices", { query }, options);

export const getNotificationSettings = (options?: ApiOptions) =>
  request<ItemResponse<NotificationSetting[]>>("/admin/notification-events", {}, options);
export const saveNotificationSettings = (settings: NotificationSetting[], options?: ApiOptions) =>
  request<ItemResponse<NotificationSetting[]>>("/admin/notification-events", { method: "PUT", body: { settings } }, options);
