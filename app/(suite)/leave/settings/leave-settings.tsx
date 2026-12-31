"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { BoundDateField, SelectField, TextField } from "@/components/shared/form-parts";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { SettingForm } from "@/components/shared/setting-form";
import { FormSkeleton } from "@/components/shared/states";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { fieldId } from "@/hooks/use-submit";
import { saveCalendarSettings, saveLeaveSettings } from "@/lib/api/leave";
import { queries } from "@/lib/api/queries";
import type { LeaveType, OrgNode, Settings } from "@/lib/api/types";

export function LeaveSettings() {
  const { can } = useSession();
  const leave = useQuery(queries.leaveSettings());
  const calendar = useQuery(queries.calendarSettings());
  const nodes = useQuery(queries.orgNodes()).data?.data ?? [];
  return (
    <div className="flex max-w-[720px] flex-col gap-4 sm:gap-6">
      <PageHeader title="Leave settings" description="Figures marked Sample are placeholders. The mark goes when Group HR saves the real ones." />
      {!can("leave.settings.edit") && <p>You can view these settings. Only Group HR can change them.</p>}
      <QueryView query={leave} skeleton={<FormSkeleton fieldCount={8} />}>
        {({ data }) => (
          <>
            <TypesForm setting={data.types} />
            <EntitlementsForm setting={data.entitlements} />
            <LimitsForm carryOver={data.carryOverDays} certificate={data.certificateAfterDays} />
            <StaffingForm setting={data.minimumStaffing} nodes={nodes} />
          </>
        )}
      </QueryView>
      <QueryView query={calendar} skeleton={<FormSkeleton fieldCount={4} />}>
        {({ data }) => (
          <>
            <HolidaysForm setting={data.publicHolidays} />
            <WeekForm setting={data.workingWeek} nodes={nodes} />
          </>
        )}
      </QueryView>
    </div>
  );
}

/** Balances, day counts and the calendar all follow from these figures. */
function useSave() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["leave"] });
  return {
    leave: async (changes: Parameters<typeof saveLeaveSettings>[0]) => {
      queryClient.setQueryData(queries.leaveSettings().queryKey, await saveLeaveSettings(changes));
      await refresh();
    },
    calendar: async (changes: Parameters<typeof saveCalendarSettings>[0]) => {
      queryClient.setQueryData(queries.calendarSettings().queryKey, await saveCalendarSettings(changes));
      await refresh();
    },
  };
}

const whole = (message: string) => z.string().trim().min(1, message).regex(/^\d{1,3}$/, "Enter a whole number, for example 15.").refine((value) => !/^\d+$/.test(value) || Number(value) <= 366, "Enter 366 or fewer.");
const options = { mode: "onTouched", shouldFocusError: false } as const;
const DAYS = { inputMode: "numeric", maxLength: 3 } as const;

// ---- Leave types

const typesSchema = z.object({
  types: z.array(
    z
      .object({
        id: z.string(), name: z.string().trim().min(1, "Enter a name."), balance: z.enum(["grade", "fixed", "none"]), yearlyDays: z.string().trim(),
        allowsOverBalance: z.boolean(), needsReason: z.boolean(), needsCertificate: z.boolean(), allowsPastDates: z.boolean(),
      })
      .superRefine((type, context) => {
        const days = type.balance === "fixed" ? whole("Enter the days in a year.").safeParse(type.yearlyDays) : null;
        if (days && !days.success) context.addIssue({ code: "custom", path: ["yearlyDays"], message: days.error.issues[0].message });
      }),
  ).superRefine((types, context) => {
    types.forEach((type, index) => {
      if (types.findIndex((other) => other.name.toLowerCase() === type.name.toLowerCase()) !== index) context.addIssue({ code: "custom", path: [index, "name"], message: `There is already a type called ${type.name}. Choose another name.` });
    });
  }),
});
type TypesValues = z.infer<typeof typesSchema>;
const RULES = [
  ["needsReason", "A reason is needed"],
  ["needsCertificate", "Long leave needs a medical certificate"],
  ["allowsPastDates", "Can be asked for after it started"],
  ["allowsOverBalance", "Offered when a balance is used up"],
] as const;
const BALANCES = [{ value: "grade", label: "By grade" }, { value: "fixed", label: "Same days for everyone" }, { value: "none", label: "No balance kept" }];

function TypesForm({ setting }: { setting: Settings["leave"]["types"] }) {
  const save = useSave();
  const { can } = useSession();
  const form = useForm<TypesValues>({ ...options, resolver: zodResolver(typesSchema) as never, defaultValues: { types: setting.value.map((type) => ({ ...type, yearlyDays: String(type.yearlyDays ?? "") })) } });
  const list = useFieldArray({ control: form.control, name: "types", keyName: "key" });
  const types = useWatch({ control: form.control, name: "types" });
  return (
    <SettingForm
      permission="leave.settings.edit"
      title="Leave types"
      hint="What people can ask for, and the rules for each type."
      isSample={setting.sample}
      form={form}
      save={({ types: values }) => save.leave({ types: values.map((type): LeaveType => ({ ...type, yearlyDays: type.balance === "fixed" ? Number(type.yearlyDays) : null })) })}
    >
      {list.fields.map((item, index) => (
        <div key={item.key} role="group" aria-label={types[index]?.name || "New type"} className="flex flex-col gap-3 rounded-md border p-3 sm:p-4">
          <div className="grid items-start gap-3 sm:grid-cols-[1fr_1fr_8rem]">
            <TextField form={form} name={`types.${index}.name`} label="Name" />
            <SelectField form={form} name={`types.${index}.balance`} label="Yearly days" options={BALANCES} />
            {types[index]?.balance === "fixed" && <TextField form={form} name={`types.${index}.yearlyDays`} label="Days a year" {...DAYS} />}
          </div>
          <div className="grid sm:grid-cols-2">
            {RULES.map(([name, label]) => (
              <Controller key={name} control={form.control} name={`types.${index}.${name}`} render={({ field }) => <Checkbox checked={field.value} onChange={(event) => field.onChange(event.target.checked)}>{label}</Checkbox>} />
            ))}
          </div>
        </div>
      ))}
      {can("leave.settings.edit") && (
        <Button
          variant="outline"
          className="w-fit"
          onClick={() => list.append({ id: `type-${Date.now().toString(36)}`, name: "", balance: "none", yearlyDays: "", allowsOverBalance: false, needsReason: false, needsCertificate: false, allowsPastDates: false })}
        >
          Add leave type
        </Button>
      )}
    </SettingForm>
  );
}

// ---- Days by grade

const gradesSchema = z.object({
  entitlements: z
    .array(z.object({ grade: z.string().trim().min(1, "Enter a name for the grade."), annualDays: whole("Enter the days for this grade.") }))
    .superRefine((grades, context) => {
      grades.forEach(({ grade }, index) => {
        if (grades.findIndex((other) => other.grade.toLowerCase() === grade.toLowerCase()) !== index) context.addIssue({ code: "custom", path: [index, "grade"], message: `There is already a grade called ${grade}. Choose another name.` });
      });
    }),
});
type GradesValues = z.infer<typeof gradesSchema>;

function EntitlementsForm({ setting }: { setting: Settings["leave"]["entitlements"] }) {
  const save = useSave();
  const { can } = useSession();
  const form = useForm<GradesValues>({ ...options, resolver: zodResolver(gradesSchema) as never, defaultValues: { entitlements: setting.value.map(({ grade, annualDays }) => ({ grade, annualDays: String(annualDays) })) } });
  const list = useFieldArray({ control: form.control, name: "entitlements", keyName: "key" });
  return (
    <SettingForm permission="leave.settings.edit" title="Annual leave by grade" hint="Working days a year." isSample={setting.sample} form={form} save={({ entitlements }) => save.leave({ entitlements: entitlements.map(({ grade, annualDays }) => ({ grade, annualDays: Number(annualDays) })) })}>
      {list.fields.map((item, index) =>
        // Staff records point to a saved grade by its name, so the name stays.
        setting.value.some(({ grade }) => grade === item.grade) ? (
          <div key={item.key} className="max-w-60"><TextField form={form} name={`entitlements.${index}.annualDays`} label={item.grade} {...DAYS} /></div>
        ) : (
          <div key={item.key} className="grid items-start gap-3 sm:grid-cols-[1fr_8rem_auto]">
            <TextField form={form} name={`entitlements.${index}.grade`} label="New grade" />
            <TextField form={form} name={`entitlements.${index}.annualDays`} label="Days a year" {...DAYS} />
            <Button variant="ghost" className="w-fit sm:mt-6.5" aria-label="Remove the new grade" onClick={() => list.remove(index)}>Remove</Button>
          </div>
        ),
      )}
      {can("leave.settings.edit") && <Button variant="outline" className="w-fit" onClick={() => list.append({ grade: "", annualDays: "" })}>Add grade</Button>}
    </SettingForm>
  );
}

// ---- Limits

const limitsSchema = z.object({ certificateAfterDays: whole("Enter the number of days."), carryOverDays: whole("Enter the days a person can carry over.") });

function LimitsForm({ carryOver, certificate }: { carryOver: Settings["leave"]["carryOverDays"]; certificate: Settings["leave"]["certificateAfterDays"] }) {
  const save = useSave();
  const form = useForm<z.infer<typeof limitsSchema>>({ ...options, resolver: zodResolver(limitsSchema) as never, defaultValues: { certificateAfterDays: String(certificate.value), carryOverDays: String(carryOver.value) } });
  return (
    <SettingForm permission="leave.settings.edit" title="Limits" hint="In working days." isSample={carryOver.sample || certificate.sample} form={form} save={(values) => save.leave({ certificateAfterDays: Number(values.certificateAfterDays), carryOverDays: Number(values.carryOverDays) })}>
      <TextField form={form} name="certificateAfterDays" label="Longest leave without a medical certificate" hint="For the types that need one." {...DAYS} />
      <TextField form={form} name="carryOverDays" label="Annual days a person can carry over" hint="Kept here for the year-end step, which is not built yet." {...DAYS} />
    </SettingForm>
  );
}

// ---- Minimum staffing

const staffingSchema = z.object({
  standard: whole("Enter the number of people."),
  staffing: z.array(z.object({ place: z.string().min(1, "Choose a department."), people: whole("Enter the number of people.") })).superRefine((rows, context) => {
    rows.forEach(({ place }, index) => {
      if (place && rows.findIndex((other) => other.place === place) !== index) context.addIssue({ code: "custom", path: [index, "place"], message: "This department is already in the list. Choose another one." });
    });
  }),
});

function StaffingForm({ setting, nodes }: { setting: Settings["leave"]["minimumStaffing"]; nodes: OrgNode[] }) {
  const save = useSave();
  const { can } = useSession();
  const { default: standard, ...others } = setting.value;
  const form = useForm<z.infer<typeof staffingSchema>>({
    ...options, resolver: zodResolver(staffingSchema) as never,
    defaultValues: { standard: String(standard), staffing: Object.entries(others).map(([place, people]) => ({ place, people: String(people) })) },
  });
  const list = useFieldArray({ control: form.control, name: "staffing", keyName: "key" });
  const nameOf = (id: string | null) => nodes.find((node) => node.id === id)?.name;
  const departments = nodes.filter((node) => node.kind === "department" && node.path.startsWith("big.")).map((node) => ({ value: node.id, label: `${nameOf(node.parentId) ?? ""}, ${node.name}` }));
  return (
    <SettingForm
      permission="leave.settings.edit"
      title="Minimum staffing"
      hint="People each department needs on a day. Approvers get a warning when leave would go below it. It does not stop the request."
      isSample={setting.sample}
      form={form}
      save={(values) => save.leave({ minimumStaffing: { default: Number(values.standard), ...Object.fromEntries(values.staffing.map(({ place, people }) => [place, Number(people)])) } })}
    >
      <div className="max-w-60"><TextField form={form} name="standard" label="Every other department" {...DAYS} /></div>
      {list.fields.map((item, index) => (
        <div key={item.key} className="grid items-start gap-3 sm:grid-cols-[1fr_8rem_auto]">
          <SelectField form={form} name={`staffing.${index}.place`} label="Department" options={departments} />
          <TextField form={form} name={`staffing.${index}.people`} label="People" {...DAYS} />
          <Button variant="ghost" className="w-fit sm:mt-6.5" aria-label={`Remove ${nameOf(item.place) ?? "this department"}`} onClick={() => list.remove(index)}>Remove</Button>
        </div>
      ))}
      {can("leave.settings.edit") && <Button variant="outline" className="w-fit" onClick={() => list.append({ place: "", people: "" })}>Add department</Button>}
    </SettingForm>
  );
}

// ---- Public holidays

const holidaysSchema = z.object({
  holidays: z
    .array(z.object({ name: z.string().trim().min(1, "Enter a name for the holiday."), date: z.string({ error: "Enter the date." }).nullable().refine(Boolean, "Enter the date.") }))
    .superRefine((holidays, context) => {
      holidays.forEach(({ date }, index) => {
        if (date && holidays.findIndex((other) => other.date === date) !== index) context.addIssue({ code: "custom", path: [index, "date"], message: "Another holiday has this date. Change or remove one." });
      });
    }),
});

function HolidaysForm({ setting }: { setting: Settings["calendar"]["publicHolidays"] }) {
  const save = useSave();
  const { can } = useSession();
  const canEdit = can("leave.settings.edit");
  const form = useForm<z.infer<typeof holidaysSchema>>({ ...options, resolver: zodResolver(holidaysSchema) as never, defaultValues: { holidays: setting.value } });
  const list = useFieldArray({ control: form.control, name: "holidays", keyName: "key" });
  return (
    <SettingForm permission="leave.settings.edit" title="Public holidays" hint="These days do not count as leave." isSample={setting.sample} form={form} save={({ holidays }) => save.calendar({ publicHolidays: holidays.map(({ name, date }) => ({ name, date: date! })) })}>
      {list.fields.map((item, index) => (
        <div key={item.key} role="group" aria-label={item.name || "New holiday"} className="grid items-start gap-3 border-b pb-4 last-of-type:border-b-0 sm:grid-cols-[1fr_12rem_auto] sm:border-b-0 sm:pb-0">
          <TextField form={form} name={`holidays.${index}.name`} label="Name" />
          <BoundDateField form={form} name={`holidays.${index}.date`} label="Date" />
          {canEdit && <Button variant="ghost" className="w-fit sm:mt-6.5" aria-label={`Remove ${item.name || "the new holiday"}`} onClick={() => list.remove(index)}>Remove</Button>}
        </div>
      ))}
      {canEdit && <Button variant="outline" className="w-fit" onClick={() => list.append({ name: "", date: null })}>Add holiday</Button>}
    </SettingForm>
  );
}

// ---- Working week

const weekSchema = z.object({
  standard: z.array(z.number()).min(1, "Choose at least one working day."),
  week: z.array(z.object({ place: z.string().min(1, "Choose a unit."), days: z.array(z.number()).min(1, "Choose at least one working day.") })).superRefine((rows, context) => {
    rows.forEach(({ place }, index) => {
      if (place && rows.findIndex((other) => other.place === place) !== index) context.addIssue({ code: "custom", path: [index, "place"], message: "This unit is already in the list. Choose another one." });
    });
  }),
});
type WeekValues = z.infer<typeof weekSchema>;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function WeekForm({ setting, nodes }: { setting: Settings["calendar"]["workingWeek"]; nodes: OrgNode[] }) {
  const save = useSave();
  const { can } = useSession();
  const { default: standard, ...others } = setting.value;
  const form = useForm<WeekValues>({ ...options, resolver: zodResolver(weekSchema) as never, defaultValues: { standard, week: Object.entries(others).map(([place, days]) => ({ place, days })) } });
  const list = useFieldArray({ control: form.control, name: "week", keyName: "key" });
  const units = nodes.filter((node) => (node.kind === "unit" || node.kind === "office") && node.path.startsWith("big.")).map(({ id, name }) => ({ value: id, label: name }));
  const days = (name: "standard" | `week.${number}.days`, label: string) => (
    <Controller
      control={form.control}
      name={name}
      render={({ field, fieldState }) => (
        <fieldset id={fieldId(name)} tabIndex={-1} className="flex min-w-0 flex-col gap-1 outline-none">
          <legend className="font-medium">{label}</legend>
          <div className="flex flex-wrap gap-x-5">
            {WEEKDAYS.map((day, index) => (
              <Checkbox key={day} checked={field.value.includes(index + 1)} onChange={(event) => field.onChange(event.target.checked ? [...field.value, index + 1].sort() : field.value.filter((value) => value !== index + 1))}>{day}</Checkbox>
            ))}
          </div>
          {fieldState.error && <p className="type-small text-destructive">{fieldState.error.message}</p>}
        </fieldset>
      )}
    />
  );
  return (
    <SettingForm permission="leave.settings.edit" title="Working week" hint="Leave is counted in these days." isSample={setting.sample} form={form} save={(values) => save.calendar({ workingWeek: { default: values.standard, ...Object.fromEntries(values.week.map((row) => [row.place, row.days])) } })}>
      {days("standard", "Every other unit")}
      {list.fields.map((item, index) => (
        <div key={item.key} className="flex flex-col gap-3 rounded-md border p-3 sm:p-4">
          <SelectField form={form} name={`week.${index}.place`} label="Unit" options={units} />
          {days(`week.${index}.days`, "Working days")}
          <Button variant="ghost" className="w-fit" onClick={() => list.remove(index)}>Remove this unit</Button>
        </div>
      ))}
      {can("leave.settings.edit") && <Button variant="outline" className="w-fit" onClick={() => list.append({ place: "", days: [1, 2, 3, 4, 5] })}>Add unit</Button>}
    </SettingForm>
  );
}
