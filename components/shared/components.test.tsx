import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApprovalAction } from "@/lib/api/types";
import { addDays, todayInLagos } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { ApprovalActions } from "./approval-actions";
import { DateField, DateRangePicker, type DateRangeValue } from "./date-range-picker";
import { TextField } from "./form-parts";
import { MoneyInput } from "./money";
import { StatusBadge } from "./status-badge";

describe("MoneyInput", () => {
  function Example({ onKobo, allowNegative }: { onKobo: (kobo: number | null) => void; allowNegative?: boolean }) {
    const [value, setValue] = useState<number | null>(null);
    return <MoneyInput aria-label="Amount" allowNegative={allowNegative} value={value} onChange={(kobo) => { setValue(kobo); onKobo(kobo); }} />;
  }
  it("adds separators while typing and reports kobo", async () => {
    const onKobo = vi.fn();
    render(<Example onKobo={onKobo} />);
    const input = screen.getByLabelText("Amount");
    await userEvent.type(input, "1234567.5");
    expect(input).toHaveValue("1,234,567.5");
    expect(onKobo).toHaveBeenLastCalledWith(1_234_567_50);
    await userEvent.tab();
    expect(input).toHaveValue("1,234,567.50");
  });
  it("keeps the caret in place when editing in the middle", async () => {
    render(<Example onKobo={() => {}} />);
    const input = screen.getByLabelText<HTMLInputElement>("Amount");
    await userEvent.type(input, "1234");
    await userEvent.type(input, "9", { initialSelectionStart: 1, initialSelectionEnd: 1 });
    expect(input).toHaveValue("19,234");
    expect(input.selectionStart).toBe(2);
  });
  it("ignores a minus sign unless negative numbers are allowed", async () => {
    const onKobo = vi.fn();
    const { rerender } = render(<Example key="no" onKobo={onKobo} />);
    await userEvent.type(screen.getByLabelText("Amount"), "-5");
    expect(onKobo).toHaveBeenLastCalledWith(500);
    rerender(<Example key="yes" onKobo={onKobo} allowNegative />);
    await userEvent.type(screen.getByLabelText("Amount"), "-5");
    expect(onKobo).toHaveBeenLastCalledWith(-500);
  });
});

describe("ApprovalActions", () => {
  const base = { record: "requisition RQ-1", subject: "₦305,000", nextApprover: null, requesterId: "other", currentPersonId: "me", approverId: "me", onRefresh: () => {} };
  const act = () => vi.fn<(action: ApprovalAction, comment: string) => Promise<void>>().mockResolvedValue(undefined);

  it("shows nothing on a person's own request or on someone else's turn", () => {
    const { container, rerender } = render(<ApprovalActions {...base} requesterId="me" onAct={act()} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ApprovalActions {...base} approverId="other" onAct={act()} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("approves after a confirmation that names the amount", async () => {
    const onAct = act();
    render(<ApprovalActions {...base} onAct={onAct} />);
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onAct).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve ₦305,000" }));
    expect(onAct).toHaveBeenCalledWith("approve", "");
  });
  it.each(["Return", "Decline"])("needs a comment to %s", async (name) => {
    const onAct = act();
    render(<ApprovalActions {...base} onAct={onAct} />);
    await userEvent.click(screen.getByRole("button", { name }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: `${name} ₦305,000` }));
    expect(onAct).not.toHaveBeenCalled();
    expect(dialog.getByLabelText("Comment")).toBeInvalid();
    await userEvent.type(dialog.getByLabelText("Comment"), "Reason");
    await userEvent.click(dialog.getByRole("button", { name: `${name} ₦305,000` }));
    expect(onAct).toHaveBeenCalledWith(name.toLowerCase(), "Reason");
  });
  it("refreshes when someone else acted first, and keeps the dialog for other errors", async () => {
    const onRefresh = vi.fn();
    const onAct = act().mockRejectedValueOnce(new ApiError(422, "Over the limit.")).mockRejectedValueOnce(new ApiError(409, "Taken"));
    render(<ApprovalActions {...base} onAct={onAct} onRefresh={onRefresh} />);
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    const confirm = screen.getByRole("button", { name: "Approve ₦305,000" });
    await userEvent.click(confirm);
    expect(await screen.findByText("Over the limit.")).toBeVisible();
    expect(onRefresh).not.toHaveBeenCalled();
    await userEvent.click(confirm);
    await waitFor(() => expect(onRefresh).toHaveBeenCalledOnce());
  });
  it("says who already acted", () => {
    render(<ApprovalActions {...base} onAct={act()} outcome={{ action: "approve", person: "Halima", at: "2027-01-11T13:05:00Z" }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Already approved by Halima at 11 Jan 2027, 14:05.");
  });
});

it("DateRangePicker reads typed dates and explains mistakes", async () => {
  function Example() {
    const [value, setValue] = useState<DateRangeValue>({ start: null, end: null });
    return <><DateRangePicker value={value} onChange={setValue} /><output>{JSON.stringify(value)}</output></>;
  }
  render(<Example />);
  await userEvent.type(screen.getByLabelText("Start date"), "22/01/2027");
  await userEvent.type(screen.getByLabelText("End date"), "11 jan 2027");
  await userEvent.tab();
  expect(screen.getByLabelText("Start date")).toHaveValue("22 Jan 2027");
  expect(screen.getByRole("status")).toHaveTextContent('{"start":"2027-01-22","end":"2027-01-11"}');
  expect(screen.getByLabelText("End date")).toHaveAccessibleDescription(/before the start date/);
  await userEvent.clear(screen.getByLabelText("End date"));
  await userEvent.type(screen.getByLabelText("End date"), "soon");
  await userEvent.tab();
  expect(screen.getByLabelText("End date")).toHaveValue("soon");
  expect(screen.getByLabelText("End date")).toHaveAccessibleDescription(/Enter a date like/);
});

it("StatusBadge uses amber only for your turn", () => {
  const { rerender } = render(<StatusBadge status="awaiting_approval" />);
  expect(screen.getByText("Awaiting approval")).not.toHaveClass("bg-your-turn");
  rerender(<StatusBadge status="awaiting_approval" isYourTurn />);
  expect(screen.getByText("Your turn")).toHaveClass("bg-your-turn");
});

describe("number fields", () => {
  function Example({ inputMode }: { inputMode: "numeric" | "decimal" | "tel" }) {
    const form = useForm({ defaultValues: { amount: "" } });
    return <><TextField form={form} name="amount" label="Amount" inputMode={inputMode} /><output>{useWatch({ control: form.control, name: "amount" })}</output></>;
  }
  it("blocks a letter and says so at once", async () => {
    render(<Example inputMode="numeric" />);
    const input = screen.getByLabelText("Amount");
    await userEvent.type(input, "4a");
    expect(input).toHaveValue("4");
    expect(input).toBeInvalid();
    expect(screen.getByRole("alert")).toHaveTextContent("Only numbers can be typed here.");
    await userEvent.type(input, "0");
    expect(input).toHaveValue("40");
    expect(screen.queryByRole("alert")).toBeNull();
    await userEvent.type(input, ".");
    expect(screen.getByRole("alert")).toHaveTextContent("Only whole numbers can be typed here.");
    expect(screen.getByRole("status")).toHaveTextContent("40");
  });
  it("refuses pasted text as a whole, and takes a pasted amount", async () => {
    render(<Example inputMode="decimal" />);
    const input = screen.getByLabelText("Amount");
    await userEvent.click(input);
    await userEvent.paste("12 boxes of 40");
    expect(input).toHaveValue("");
    expect(screen.getByRole("alert")).toBeVisible();
    await userEvent.paste(" 40,000.50 ");
    expect(input).toHaveValue("40,000.50");
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("takes a country code in a phone number", async () => {
    render(<Example inputMode="tel" />);
    const input = screen.getByLabelText("Amount");
    await userEvent.type(input, "+234 800x");
    expect(input).toHaveValue("+234 800");
    expect(screen.getByRole("alert")).toHaveTextContent("with + at the start");
  });
  it("flags a letter in a money field too", async () => {
    render(<MoneyInput aria-label="Price" value={500} onChange={() => {}} />);
    await userEvent.type(screen.getByLabelText("Price"), "x");
    expect(screen.getByLabelText("Price")).toHaveValue("5");
    expect(screen.getByRole("alert")).toHaveTextContent("Only numbers");
  });
});

it("DateField refuses a typed future date at once, and does not offer one in the calendar", async () => {
  const today = todayInLagos();
  const tomorrow = addDays(today, 1);
  function Example() {
    const [value, setValue] = useState<string | null>(null);
    return <DateField label="Held on" value={value} max={today} onChange={setValue} />;
  }
  render(<Example />);
  await userEvent.type(screen.getByLabelText("Held on"), formatDate(tomorrow));
  expect(screen.getByLabelText("Held on")).toHaveAccessibleDescription("This date is in the future. Choose today or earlier.");
  await userEvent.clear(screen.getByLabelText("Held on"));
  await userEvent.type(screen.getByLabelText("Held on"), formatDate(today));
  expect(screen.getByLabelText("Held on")).toBeValid();
  await userEvent.click(screen.getByRole("button", { name: "Pick a date: Held on" }));
  expect(await screen.findByRole("button", { name: formatDate(today) })).toBeEnabled();
  const next = screen.queryByRole("button", { name: formatDate(tomorrow) });
  if (next) expect(next).toBeDisabled();
});
