"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { WholeNumberField } from "@/components/shared/form-parts";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { SettingForm } from "@/components/shared/setting-form";
import { FormSkeleton } from "@/components/shared/states";
import { useSession } from "@/components/shell/session-context";
import { Checkbox } from "@/components/ui/checkbox";
import { saveSystemSettings } from "@/lib/api/admin";
import { queries } from "@/lib/api/queries";
import type { Settings, SystemSettingsInput } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { useAdmin } from "../messages";

const whole = (min: number, max: number) => z.number({ error: "Enter a number." }).min(min, `Enter ${formatNumber(min)} or more.`).max(max, `Enter ${formatNumber(max)} or less.`);
const schema = z.object({ idleSignOutMinutes: whole(5, 480), recycleBinDays: whole(1, 365), storagePerPersonMb: whole(10, 999_999), storagePerUnitMb: whole(10, 999_999), outsideSharing: z.boolean() });

export function SystemSettingsScreen() {
  const { can } = useSession();
  const settings = useQuery(queries.systemSettings());
  return (
    <div className="flex max-w-[720px] flex-col gap-4 sm:gap-6">
      <PageHeader title="System settings" />
      {!can("system.settings.edit") && <p>You can view these settings. Only the Super Admin can change them.</p>}
      <QueryView query={settings} skeleton={<FormSkeleton />}>{({ data }) => <Loaded settings={data} />}</QueryView>
    </div>
  );
}

function Loaded({ settings }: { settings: Settings["system"] }) {
  const { done } = useAdmin();
  const form = useForm<SystemSettingsInput>({
    resolver: zodResolver(schema) as never, mode: "onTouched", shouldFocusError: false,
    defaultValues: { idleSignOutMinutes: settings.idleSignOutMinutes.value, recycleBinDays: settings.recycleBinDays.value, storagePerPersonMb: settings.storagePerPersonMb.value, storagePerUnitMb: settings.storagePerUnitMb.value, outsideSharing: settings.outsideSharing.value },
  });
  const isSample = [settings.idleSignOutMinutes, settings.recycleBinDays, settings.storagePerPersonMb, settings.storagePerUnitMb, settings.outsideSharing].some(({ sample }) => sample);
  return (
    <>
      <SettingForm permission="system.settings.edit" title="Signing in and files" hint="A change works at once, for everyone." isSample={isSample} form={form} save={async (values) => { await saveSystemSettings(values); done("The system settings are saved."); }}>
        <WholeNumberField form={form} name="idleSignOutMinutes" label="Sign people out after this many minutes without use" />
        <WholeNumberField form={form} name="recycleBinDays" label="Days a deleted file stays in the recycle bin" />
        <WholeNumberField form={form} name="storagePerPersonMb" label="Room for each person's files, in MB" hint="1,024 MB is 1 GB." />
        <WholeNumberField form={form} name="storagePerUnitMb" label="Room for each unit's files, in MB" />
        <Controller
          control={form.control} name="outsideSharing"
          render={({ field }) => (
            <Checkbox checked={field.value} onChange={(event) => field.onChange(event.target.checked)} onBlur={field.onBlur}>
              <span>Allow links for people outside BIG<span className="type-small block text-muted-foreground">Each link needs a password and a last day. Turning this off stops every link at once.</span></span>
            </Checkbox>
          )}
        />
      </SettingForm>
      <p className="text-muted-foreground">Access reviews come every {settings.accessReviewMonths.value} months. The owner of BIG-EMS set this, so it is not changed here.</p>
    </>
  );
}
