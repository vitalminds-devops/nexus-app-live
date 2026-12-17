"use client";

import { scenariosSchema, type Scenarios } from "@nexus/verifi-shared";
import { Checkbox } from "@/components/ui/checkbox";
import { useT } from "../../../_shared/ui/verifi-context";
import type { Job } from "../api";
import { useScenarios } from "../hooks";

const KEYS = ["privateProperty", "bracketRefused", "overSpan", "stencilUnreadable"] as const satisfies readonly (keyof Scenarios)[];

/** Site conditions (section 6.5): any one asks for a supporting-documents photo. Saved as soon as one changes. */
export function SiteConditions({ job, editable }: { job: Job; editable: boolean }) {
  const t = useT();
  const save = useScenarios(job.id);
  const scenarios = scenariosSchema.parse(job.scenarios ?? {});
  return (
    <fieldset className="flex flex-col gap-3 rounded-xl border p-4" disabled={!editable || save.isPending}>
      <legend className="px-1 text-base font-semibold">{t("screens.siteConditions")}</legend>
      {KEYS.map((key) => (
        <label key={key} className="flex min-h-11 items-start gap-3">
          <Checkbox
            className="mt-1"
            checked={scenarios[key]}
            onCheckedChange={(checked) => save.mutate({ ...scenarios, [key]: checked === true })}
          />
          <span className="text-sm">
            <span className="block font-medium">{t(`jobPage.scenarios.${key}.label`)}</span>
            <span className="block text-muted-foreground">{t(`jobPage.scenarios.${key}.docs`)}</span>
          </span>
        </label>
      ))}
      {save.isError && (
        <p role="alert" className="text-sm text-destructive">
          {save.error.message}
        </p>
      )}
    </fieldset>
  );
}
