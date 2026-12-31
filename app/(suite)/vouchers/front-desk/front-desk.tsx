"use client";

import { useQuery } from "@tanstack/react-query";
import { ScanLineIcon } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useRef, useState } from "react";
import { whatHappensNext } from "@/components/approvals/request-text";
import { DetailsList } from "@/components/shared/details-list";
import { Field } from "@/components/shared/field";
import { Money } from "@/components/shared/money";
import { Notice } from "@/components/shared/notice";
import { NumbersOnlyNote, useNumbersOnly } from "@/components/shared/numbers-only";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { DetailSkeleton, EmptyState } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useListParams } from "@/hooks/use-list-params";
import { messageOf } from "@/hooks/use-submit";
import { queries } from "@/lib/api/queries";
import type { ApprovalDetail, VoucherAction, VoucherCharge, VoucherItem } from "@/lib/api/types";
import { findVoucher } from "@/lib/api/vouchers";
import { todayInLagos } from "@/lib/dates";
import { formatDate, formatDateRange, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { plural } from "@/modules/vouchers/rules";
import { ChargeList, TopUpList } from "../cards";
import { ChargeDialog, CheckInDialog, CheckOutDialog, RemoveChargeDialog, TopUpDialog, type Voucher, isVoucher } from "../dialogs";
import { useApplied } from "../use-applied";
import { Scanner } from "./scanner";

/** For a counter or a phone in one hand: big buttons and few words. */
const BIG = "h-14 px-5 text-base sm:h-14 sm:text-base";

export function FrontDesk() {
  const { params } = useListParams();
  const id = params.get("voucher");
  return <div className="flex w-full max-w-[720px] flex-col gap-4">{id ? <Desk key={id} id={id} /> : <Arrivals />}</div>;
}

function Arrivals() {
  const { update } = useListParams();
  const desk = useQuery(queries.frontDesk());
  const open = (id: string) => update({ voucher: id });
  return (
    <>
      <PageHeader title="Front desk" />
      <Finder onFound={open} />
      <QueryView query={desk} skeleton={<DetailSkeleton />}>
        {({ data: { arriving, staying } }) => {
          const today = todayInLagos();
          return (
            <>
              <VoucherList title="Arriving today" items={arriving.filter(({ dates }) => dates!.start <= today)} empty="Nobody arrives today." />
              <VoucherList title="Staying now" items={staying} empty="Nobody is staying." isStaying />
              <VoucherList title="Next 7 days" items={arriving.filter(({ dates }) => dates!.start > today)} empty="Nobody arrives in the next 7 days." />
            </>
          );
        }}
      </QueryView>
    </>
  );
}

/** Finds a voucher by its number or its QR code. */
function Finder({ onFound }: { onFound: (id: string) => void }) {
  const [number, setNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const numbers = useNumbersOnly("numeric");
  const input = useRef<HTMLInputElement>(null);
  const find = async (code: string) => {
    setIsBusy(true);
    setError(null);
    try {
      onFound((await findVoucher(code)).data.id);
    } catch (problem) {
      setError(messageOf(problem));
      input.current?.focus();
    } finally {
      setIsBusy(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (number !== "") return void find(number);
    setError("Enter a voucher number.");
    input.current?.focus();
  };
  return (
    <div className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5">
      <Button className={cn(BIG, "w-full")} onClick={() => { setError(null); setIsScanning(true); }}><ScanLineIcon aria-hidden className="size-5" /> Scan voucher</Button>
      <form noValidate onSubmit={submit} aria-label="Find a voucher" className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Field label="Voucher number" error={numbers.message ? null : error}>
            {(control) => (
              <>
                <div className="flex items-stretch">
                  <span aria-hidden className="flex items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-muted-foreground">GV-</span>
                  <Input
                    {...control} ref={input} inputMode="numeric" autoComplete="off" maxLength={6} className="h-14 rounded-l-none text-lg tabular-nums sm:h-14 sm:text-lg" value={number}
                    aria-invalid={numbers.message ? true : control["aria-invalid"]}
                    onChange={(event) => {
                      const text = numbers.accept(event.target.value);
                      if (text === null) return;
                      setNumber(text);
                      setError(null);
                    }}
                    onBlur={numbers.clear}
                  />
                </div>
                <NumbersOnlyNote message={numbers.message} />
              </>
            )}
          </Field>
        </div>
        <Button type="submit" variant="outline" disabled={isBusy} className={cn(BIG, "mt-[26px]")}>{isBusy ? "Finding…" : "Find"}</Button>
      </form>
      {isScanning && <Scanner onClose={() => setIsScanning(false)} onFound={(code) => { setIsScanning(false); void find(code); }} />}
    </div>
  );
}

function VoucherList({ title, items, empty, isStaying }: { title: string; items: VoucherItem[]; empty: string; isStaying?: boolean }) {
  const today = todayInLagos();
  return (
    <SectionCard title={title} padded={items.length === 0}>
      {items.length === 0 ? <p className="text-muted-foreground">{empty}</p> : (
        <ul className="divide-y border-t">
          {items.map((item) => (
            <li key={item.id}>
              <Link href={`/vouchers/front-desk?voucher=${item.id}`} prefetch={false} className="flex min-h-16 items-center justify-between gap-4 px-4 py-3 -outline-offset-2 hover:bg-accent/60 focus-visible:outline-2 sm:px-5">
                <span className="min-w-0">
                  <span className="block font-semibold break-words">{item.guests.join(", ")}</span>
                  <span className="block break-words">{item.stay?.roomNumbers ? `Room ${item.stay.roomNumbers}` : item.rooms.join(", ") || "No rooms"}</span>
                  <span className="type-small text-muted-foreground tabular-nums">{item.id}. {isStaying ? (item.dates!.end < today ? `Was due to leave ${formatDate(item.dates!.end)}` : item.dates!.end === today ? "Leaves today" : `Leaves ${formatDate(item.dates!.end)}`) : formatDateRange(item.dates!.start, item.dates!.end)}</span>
                </span>
                {isStaying && <span className="shrink-0 text-right"><Money value={item.balance} className="block font-semibold" /><span className="type-small text-muted-foreground">left</span></span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

type Open = { dialog: "check_in" | "charge" | "check_out" } | { dialog: "top_up"; amount: number | null } | { dialog: "remove"; charge: VoucherCharge };

/** One voucher at the desk. */
function Desk({ id }: { id: string }) {
  const { me } = useSession();
  const voucher = useQuery(queries.approval(id));
  const applied = useApplied(id);
  const [open, setOpen] = useState<Open | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const close = () => setOpen(null);
  const done = async (item: ApprovalDetail, text: string) => {
    close();
    setMessage(text);
    await applied(item);
  };
  return (
    <>
      <PageHeader title={id} back={{ href: "/vouchers/front-desk", label: "Front desk" }} status={voucher.data && <StatusBadge status={voucher.data.data.status} />} />
      <QueryView query={voucher} skeleton={<DetailSkeleton />}>
        {({ data: item }) => {
          if (!isVoucher(item)) return <EmptyState action={{ label: "Front desk", href: "/vouchers/front-desk" }}>This is not a guest voucher.</EmptyState>;
          return (
            <>
              {message && <Notice key={message} tone="success" takesFocus>{message}</Notice>}
              <Record item={item} viewerId={me.id} onOpen={(next) => { setMessage(null); setOpen(next); }} />
              {open?.dialog === "check_in" && <CheckInDialog item={item} onClose={close} onDone={done} />}
              {open?.dialog === "charge" && <ChargeDialog item={item} onClose={close} onDone={done} onTopUp={(amount) => setOpen({ dialog: "top_up", amount })} />}
              {open?.dialog === "check_out" && <CheckOutDialog item={item} onClose={close} onDone={done} />}
              {open?.dialog === "top_up" && <TopUpDialog item={item} amount={open.amount} onClose={close} onDone={done} />}
              {open?.dialog === "remove" && <RemoveChargeDialog item={item} charge={open.charge} onClose={close} onDone={done} />}
            </>
          );
        }}
      </QueryView>
    </>
  );
}

function Record({ item, viewerId, onOpen }: { item: Voucher; viewerId: string; onOpen: (open: Open) => void }) {
  const { info, dates } = item;
  const has = (action: VoucherAction) => info.actions.includes(action);
  const rooms = info.sections.find(({ id }) => id === "A")?.lines.map(({ description, working }) => `${description}, ${working?.split(" × ")[1]}`).join("; ");
  const isStaying = has("charge");
  const isEarly = item.status === "approved" && !has("check_in") && dates!.start > todayInLagos();
  return (
    <>
      <section aria-label="Voucher" className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5">
        <h2 className="text-xl font-semibold break-words">{info.guests.join(", ")}</h2>
        <DetailsList rows={[[info.stay?.roomNumbers ? "Room" : "Rooms", info.stay?.roomNumbers ?? rooms ?? "None"], ["Dates", `${formatDateRange(dates!.start, dates!.end)}, ${plural(info.nights, "night")}`], ["Payer", info.payer]]} />
        <div className="rounded-lg bg-muted p-4" aria-live="polite">
          <p>{info.stay?.checkedOutOn ? "Bill" : "Balance remaining"}</p>
          <p className="text-3xl font-semibold tabular-nums">{formatMoney(info.stay?.checkedOutOn ? info.charged : info.balance)}</p>
          <p className="type-small text-muted-foreground tabular-nums">of {formatMoney(item.amount ?? 0)} approved</p>
        </div>
        {has("check_in") && <Button className={BIG} onClick={() => onOpen({ dialog: "check_in" })}>Check in</Button>}
        {isStaying && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Button className={BIG} onClick={() => onOpen({ dialog: "charge" })}>Add a charge</Button>
            <Button className={BIG} variant="outline" onClick={() => onOpen({ dialog: "check_out" })}>Check out</Button>
            {has("top_up") && <Button className={cn(BIG, "sm:col-span-2")} variant="outline" onClick={() => onOpen({ dialog: "top_up", amount: null })}>Ask for a top-up</Button>}
          </div>
        )}
        {isEarly ? <p>Check-in opens on {formatDate(dates!.start)}.</p> : !has("check_in") && !isStaying && <p>{whatHappensNext(item, viewerId)}</p>}
        <Link href={`/vouchers/${item.id}`} className="inline-flex min-h-11 w-fit items-center text-primary hover:underline sm:min-h-6">See the whole voucher</Link>
      </section>
      {info.stay && <SectionCard title="Charges"><ChargeList charges={info.charges} onRemove={isStaying ? (charge) => onOpen({ dialog: "remove", charge }) : undefined} /></SectionCard>}
      {info.topUps.length > 0 && <SectionCard title="Top-ups"><TopUpList topUps={info.topUps} /></SectionCard>}
    </>
  );
}
