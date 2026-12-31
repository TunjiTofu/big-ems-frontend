"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, type Resolver, useForm, useWatch } from "react-hook-form";
import { AttachmentsField } from "@/components/shared/attachments-field";
import { DateRangePicker } from "@/components/shared/date-range-picker";
import { Field } from "@/components/shared/field";
import { DraftStatus, FormProblems, LongTextField, TextField } from "@/components/shared/form-parts";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { type PersonOption, PersonPicker } from "@/components/shared/person-picker";
import { QueryView } from "@/components/shared/query-view";
import { SearchSelect } from "@/components/shared/search-select";
import { FormSkeleton, NoPermission, Skeleton } from "@/components/shared/states";
import { type SummaryRow, SummaryPanel } from "@/components/shared/summary-panel";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { useDraft } from "@/hooks/use-draft";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { ApiError } from "@/lib/api/client";
import { previewApproval } from "@/lib/api/approvals";
import { findReliefOfficers, resendLeaveRequest, sendLeaveRequest } from "@/lib/api/leave";
import { queries } from "@/lib/api/queries";
import type { Attachment, Draft, LeaveDecisionInfo, LeaveFormInfo, LeaveInput } from "@/lib/api/types";
import { todayInLagos } from "@/lib/dates";
import { formatNumber } from "@/lib/format";
import { type LeaveValues, checkLeaveRequest, plural, workingSentence } from "@/modules/leave/request-rules";

/** Holds the whole relief officer, so that a draft can show the name again. */
type Values = Omit<LeaveValues, "reliefOfficerId"> & { reliefOfficer: PersonOption | null };
const EMPTY: Values = { typeId: "", start: null, end: null, reason: "", reliefOfficer: null, contact: "", attachments: [] };

const toRules = ({ reliefOfficer, ...values }: Values): LeaveValues => ({ ...values, reliefOfficerId: reliefOfficer?.id ?? null });

/** The form for a new request, and with `requestId` for one that was returned. */
export function LeaveForm({ requestId }: { requestId?: string }) {
  const info = useQuery(queries.leaveForm(requestId));
  const draft = useQuery({ ...queries.draft(requestId ? `leave-${requestId}` : "leave"), staleTime: Infinity });
  const returned = useQuery({ ...queries.approval(requestId ?? ""), enabled: requestId !== undefined });
  const skeleton = <FormSkeleton fieldCount={6} />;
  const request = returned.data?.data;
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader title={requestId ? `Change leave request ${requestId}` : "Request leave"} back={requestId ? { href: `/leave/${requestId}`, label: `Leave request ${requestId}` } : { href: "/leave", label: "My leave" }} />
      <QueryView query={info} skeleton={skeleton}>
        {({ data }) => (
          <QueryView query={draft} skeleton={skeleton}>
            {(saved) => {
              if (!requestId) return <Form info={data} draft={saved.data} initial={EMPTY} />;
              return (
                <QueryView query={returned} skeleton={skeleton}>
                  {() => {
                    if (!request || request.info.kind !== "leave" || !request.info.actions.includes("edit")) return <NoPermission />;
                    const comment = request.steps.find((step) => step.state === "returned")?.comment;
                    return <Form info={data} draft={saved.data} initial={fromRequest(request.info, request.dates!)} requestId={requestId} comment={comment ?? null} />;
                  }}
                </QueryView>
              );
            }}
          </QueryView>
        )}
      </QueryView>
    </div>
  );
}

const fromRequest = (info: LeaveDecisionInfo, dates: { start: string; end: string }): Values => ({
  typeId: info.typeId, ...dates, reason: info.reason ?? "", contact: info.contact ?? "", attachments: info.attachments ?? [],
  reliefOfficer: info.reliefOfficerChoice,
});

type FormProps = { info: LeaveFormInfo; draft: Draft | null; initial: Values; requestId?: string; comment?: string | null };

function Form({ info, draft, initial, requestId, comment }: FormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const resolver: Resolver<Values> = (values) => {
    const { errors } = checkLeaveRequest(toRules(values), info, todayInLagos());
    const entries = Object.entries(errors).map(([name, message]) => [name === "reliefOfficerId" ? "reliefOfficer" : name, { type: "rule", message }]);
    return entries.length > 0 ? { values: {}, errors: Object.fromEntries(entries) } : { values, errors: {} };
  };
  const form = useForm<Values>({ resolver, mode: "onTouched", shouldFocusError: false, defaultValues: { ...initial, ...(draft?.values as Partial<Values> | undefined) } });
  const [wasRestored, setWasRestored] = useState(draft !== null);
  const [round, setRound] = useState(0);
  const [initialFiles, setInitialFiles] = useState<Attachment[]>(() => form.getValues("attachments"));
  const { can } = useSession();
  const saver = useDraft(requestId ? `leave-${requestId}` : "leave", form, draft?.savedAt ?? null);
  const values = useWatch({ control: form.control }) as Values;
  const { errors, isSubmitted, touchedFields } = form.formState;
  const check = checkLeaveRequest(toRules({ ...EMPTY, ...values }), info, todayInLagos());
  const type = info.types.find((item) => item.id === values.typeId);

  const { submit, problems, failure, isBusy } = useSubmit(form, async (sent) => {
    saver.stop();
    try {
      const input = toRules(sent) as LeaveInput;
      const { data } = requestId ? await resendLeaveRequest(requestId, input) : await sendLeaveRequest(input);
      await saver.clear();
      queryClient.setQueryData(queries.approval(data.id).queryKey, { data });
      void queryClient.invalidateQueries({ queryKey: ["leave"] });
      void queryClient.invalidateQueries({ queryKey: ["approvals", "mine"] });
      router.push(`/leave/${data.id}?sent=1`);
    } catch (problem) {
      saver.resume();
      // The form holds the whole person, under another name.
      if (problem instanceof ApiError && problem.errors.reliefOfficerId) throw new ApiError(problem.status, problem.message, { ...problem.errors, reliefOfficer: problem.errors.reliefOfficerId });
      throw problem;
    }
  });

  /** The type and dates depend on each other, so a change to one checks them all. */
  const set = (name: "start" | "end" | "typeId", value: string | null) => {
    form.setValue(name, value as never, { shouldDirty: true, shouldTouch: true });
    const next = { ...form.getValues(), [name]: value };
    const names: (keyof Values)[] = [];
    if (next.typeId) names.push("typeId");
    if (next.start) names.push("start");
    if (next.end) names.push("end");
    void form.trigger(isSubmitted ? undefined : names);
  };

  return (
    <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-[minmax(0,720px)_20rem]">
      <form noValidate onSubmit={submit} aria-label={requestId ? "Change leave request" : "Request leave"} className="flex min-w-0 flex-col gap-5">
        <FormProblems problems={problems} failure={failure} />
        {comment && <Notice tone="warning"><p className="font-medium">It was returned with this comment:</p><p>{comment}</p></Notice>}
        {wasRestored && (
          <Notice tone="info">
            <p>Your unfinished request is back.</p>
            {can("leave.delete") && (
              <Button
                variant="link"
                className="h-auto min-h-11 px-0 sm:min-h-6"
                onClick={async () => {
                  await saver.clear();
                  form.reset(initial);
                  setInitialFiles(initial.attachments);
                  setRound((count) => count + 1);
                  setWasRestored(false);
                  saver.resume();
                }}
              >
                Start again
              </Button>
            )}
          </Notice>
        )}

        <Controller
          control={form.control}
          name="typeId"
          render={({ field, fieldState }) => (
            <div className="flex flex-col gap-2">
              <Field id={fieldId("typeId")} label="Type of leave" error={fieldState.error?.message}>
                {(control) => (
                  <SearchSelect {...control} options={info.types.map((item) => ({ value: item.id, label: item.name }))} value={field.value} onBlur={field.onBlur} onChange={(id) => set("typeId", id)} />
                )}
              </Field>
              {check.isOverBalance && fieldState.error && type?.id !== "unpaid" && info.types.some((item) => item.allowsOverBalance) && (
                <Button variant="outline" className="w-fit" onClick={() => set("typeId", info.types.find((item) => item.allowsOverBalance)!.id)}>
                  Ask for {info.types.find((item) => item.allowsOverBalance)!.name.toLowerCase()} leave instead
                </Button>
              )}
            </div>
          )}
        />
        <div className="flex flex-col gap-3">
          <DateRangePicker
            key={round}
            min={type && !type.allowsPastDates ? todayInLagos() : null}
            startId={fieldId("start")}
            endId={fieldId("end")}
            startError={errors.start?.message}
            error={errors.end?.message}
            workingWeek={info.workingWeek}
            holidays={info.holidays}
            value={{ start: values.start ?? null, end: values.end ?? null }}
            onChange={(dates) => {
              if (dates.start !== values.start) set("start", dates.start);
              if (dates.end !== values.end) set("end", dates.end);
            }}
          />
          <p role="status" className="min-h-5 tabular-nums empty:hidden">
            {check.days && <>{workingSentence(check.days, info.workingWeek)}{check.balanceAfter !== null && ` Balance after: ${plural(check.balanceAfter, "day")}.`}</>}
          </p>
        </div>
        <Controller
          control={form.control}
          name="reliefOfficer"
          render={({ field, fieldState }) => (
            <Field
              id={fieldId("reliefOfficer")}
              label="Relief officer"
              optional={!info.isReliefRequired}
              hint={info.isReliefRequired ? "Your unit works in shifts, so somebody in it has to cover for you." : "The person in your unit who covers your work."}
              error={fieldState.error?.message}
            >
              {(control) => (
                <PersonPicker key={round} control={control} source="relief-officers" search={async (query, signal) => (await findReliefOfficers(query, { signal })).data} value={field.value} onChange={field.onChange} />
              )}
            </Field>
          )}
        />
        <LongTextField form={form} name="reason" label="Reason" optional={!type?.needsReason} hint={type?.needsCertificate ? "Your approvers read this. Leave out medical details." : undefined} />
        <TextField form={form} name="contact" label="Contact while away" optional hint="A phone number or address, if it differs from your record." />
        <AttachmentsField
          key={`files-${round}`}
          id={fieldId("attachments")}
          label={check.certificateNeeded ? "Medical certificate" : "Attachment"}
          optional={!check.certificateNeeded}
          initial={initialFiles}
          onChange={(files) => form.setValue("attachments", files, { shouldDirty: true, shouldValidate: isSubmitted || touchedFields.attachments !== undefined })}
          hint={type?.needsCertificate && `${type.name} leave of more than ${plural(info.certificateAfterDays, "working day")} needs a medical certificate${info.sample ? " (sample figure)" : ""}. Only Group HR can open it.`}
          error={errors.attachments?.message}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" disabled={isBusy}>{isBusy ? "Sending…" : requestId ? "Send again" : "Submit request"}</Button>
          <DraftStatus savedAt={saver.savedAt} hasFailed={saver.hasFailed} />
        </div>
      </form>
      <Summary info={info} values={values} check={check} />
    </div>
  );
}

/** What the request comes to, and who gets it. */
function Summary({ info, values, check }: { info: LeaveFormInfo; values: Values; check: ReturnType<typeof checkLeaveRequest> }) {
  const { me } = useSession();
  const days = check.days?.workingDays;
  const route = useQuery({
    queryKey: ["approvals", "preview", "leave", values.typeId, days],
    queryFn: ({ signal }) => previewApproval({ module: "leave", org_node_id: me.org_node_id, requestType: values.typeId, days }, { signal }),
    enabled: Boolean(values.typeId && days),
  });
  const balance = info.balances.find((item) => item.typeId === values.typeId);
  const type = info.types.find((item) => item.id === values.typeId);
  const rows: SummaryRow[] = [
    { label: "Type", value: type?.name ?? "Not chosen" },
    ...(balance
      ? [
          { label: "Days left now", value: formatNumber(balance.remaining) },
          ...(balance.pending > 0 ? [{ label: "Waiting for approval", value: `− ${formatNumber(balance.pending)}` }] : []),
          ...(check.balanceAfter !== null ? [{ label: "Balance after", value: plural(check.balanceAfter, "day"), isProblem: check.isOverBalance }] : []),
        ]
      : type
        ? [{ label: "Balance", value: "None is kept" }]
        : []),
  ];
  const steps = route.data?.data.steps.filter((step) => step.state === "waiting") ?? [];
  return (
    <SummaryPanel title="Your request" rows={rows} total={{ label: "This request", value: days === undefined ? "Choose dates" : plural(days, "working day") }}>
      {route.isFetching && steps.length === 0 ? (
        <Skeleton className="h-16" />
      ) : (
        steps.length > 0 && (
          <div className="border-t pt-3">
            <p className="font-medium">This will go to</p>
            <ol className="flex flex-col gap-1">
              {steps.map((step) => <li key={step.sequence} className="break-words">{step.person?.name}, {step.label}</li>)}
            </ol>
          </div>
        )
      )}
      {route.data && !route.data.data.canSubmit && <p className="text-destructive">{route.data.data.problem}</p>}
    </SummaryPanel>
  );
}
