import { type ApiOptions, request } from "@/lib/api/client";
import type {
  ApprovalDetail, FrontDesk, ItemResponse, ListResponse, PayerTotal, PriceBasis, PriceChangeRow, PricedItem, PriceSection, SettlementList, SettlementSummary, SignatoryLoad, Verification, VoucherComparison, VoucherFormInfo, VoucherGroup,
  VoucherList, VoucherPayer, VoucherRequest, VoucherSpend,
} from "@/lib/api/types";
import type { CalendarDate } from "@/lib/dates";

/** `requestId` keeps the prices of that voucher, while it is being changed. */
export const getVoucherForm = (requestId?: string, options?: ApiOptions) => request<ItemResponse<VoucherFormInfo>>("/vouchers/form", { query: { requestId } }, options);

export type VoucherQuery = { group?: VoucherGroup; department?: string; payer?: VoucherPayer; from?: CalendarDate; to?: CalendarDate; page?: number; perPage?: number };
export const listVouchers = (query: VoucherQuery, options?: ApiOptions) => request<VoucherList>("/vouchers", { query }, options);

const address = (id: string, action = "") => `/vouchers/${encodeURIComponent(id)}${action}`;
const post = (path: string, body?: object, options?: ApiOptions) => request<ItemResponse<ApprovalDetail>>(path, { method: "POST", body }, options);

export const sendVoucher = (input: VoucherRequest, options?: ApiOptions) => post("/vouchers", input, options);
/** Changes a returned voucher and sends it again, or changes one that is approved. */
export const changeVoucher = (id: string, input: VoucherRequest, options?: ApiOptions) => request<ItemResponse<ApprovalDetail>>(address(id), { method: "PUT", body: input }, options);
export const cancelVoucher = (id: string, options?: ApiOptions) => post(address(id, "/cancel"), undefined, options);

// ---- The front desk

export const getFrontDesk = (options?: ApiOptions) => request<ItemResponse<FrontDesk>>("/vouchers/front-desk", {}, options);
/** `code` is what a QR code holds, or a typed number. It is sent in the body, so that it stays out of addresses. */
export const findVoucher = (code: string, options?: ApiOptions) => request<ItemResponse<{ id: string }>>("/vouchers/lookup", { method: "POST", body: { code } }, options);
export const checkIn = (id: string, input: { on: CalendarDate; roomNumbers: string }, options?: ApiOptions) => post(address(id, "/check-in"), input, options);
export type ChargeInput = { itemId: string; count: number | null; times: number | null; amount: number | null; paidByGuest: boolean };
export const addCharge = (id: string, input: ChargeInput, options?: ApiOptions) => post(address(id, "/charges"), input, options);
export const removeCharge = (id: string, chargeId: string, reason: string, options?: ApiOptions) => post(address(id, `/charges/${encodeURIComponent(chargeId)}/remove`), { reason }, options);
export const askTopUp = (id: string, input: { amount: number; reason: string }, options?: ApiOptions) => post(address(id, "/top-ups"), input, options);
export const checkOut = (id: string, on: CalendarDate, options?: ApiOptions) => post(address(id, "/check-out"), { on }, options);

// ---- Settlement and reports

export type SettlementQuery = { tab?: "waiting" | "settled"; payer?: string; page?: number; perPage?: number };
export const listSettlement = (query: SettlementQuery, options?: ApiOptions) => request<SettlementList>("/vouchers/settlement", { query }, options);
/** Bills that Finance still has to settle. */
export const getSettlementSummary = (options?: ApiOptions) => request<ItemResponse<SettlementSummary>>("/vouchers/settlement-summary", {}, options);
export const settleVoucher = (id: string, input: { amount: number; on: CalendarDate; reference: string }, options?: ApiOptions) => post(address(id, "/settlement"), input, options);

type PageQuery = { page?: number; perPage?: number };
export const reportVoucherSpend = (query: PageQuery & { by: "department" | "guest" | "month" }, options?: ApiOptions) => request<ListResponse<VoucherSpend>>("/vouchers/reports/spend", { query }, options);
export const reportComparison = (query: PageQuery, options?: ApiOptions) => request<ListResponse<VoucherComparison>>("/vouchers/reports/comparison", { query }, options);
export const reportWaiting = (query: PageQuery, options?: ApiOptions) => request<ListResponse<SignatoryLoad>>("/vouchers/reports/waiting", { query }, options);
export const reportOwed = (query: PageQuery, options?: ApiOptions) => request<ListResponse<PayerTotal>>("/vouchers/reports/owed", { query }, options);
export const reportPriceChanges = (query: PageQuery, options?: ApiOptions) => request<ListResponse<PriceChangeRow>>("/vouchers/reports/prices", { query }, options);

// ---- Prices

const priceAddress = (id: string, action = "") => `/voucher-prices/${encodeURIComponent(id)}${action}`;
export const listVoucherPrices = (options?: ApiOptions) => request<ListResponse<PricedItem>>("/voucher-prices", { query: { perPage: 100 } }, options);
export const changeVoucherPrice = (id: string, change: { amount: number; validFrom: CalendarDate }, options?: ApiOptions) => request<ItemResponse<PricedItem>>(priceAddress(id, "/changes"), { method: "POST", body: change }, options);
export const addVoucherItem = (input: { section: PriceSection; name: string; basis: PriceBasis; amount: number | null }, options?: ApiOptions) => request<ItemResponse<PricedItem>>("/voucher-prices", { method: "POST", body: input }, options);
export const changeVoucherItem = (id: string, change: { name?: string; basis?: PriceBasis; active?: boolean }, options?: ApiOptions) => request<ItemResponse<PricedItem>>(priceAddress(id), { method: "PATCH", body: change }, options);

/** For anybody. It answers 404 for a code that belongs to nothing. */
export const verifyDocument = (token: string, options?: ApiOptions) => request<ItemResponse<Verification>>(`/verify/${encodeURIComponent(token)}`, {}, options);
