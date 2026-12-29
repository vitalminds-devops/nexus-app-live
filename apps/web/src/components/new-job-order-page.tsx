"use client";

import { JOB_ORDER_SOURCE_LABEL, JOB_ORDER_SOURCES, type JobOrderSource, type JobOrderType } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AddressFields } from "@/components/address-fields";
import { AccessDenied } from "@/components/app-recovery";
import { CustomerPicker } from "@/components/customer-picker";
import { Field } from "@/components/customer-form";
import { DateTimePicker } from "@/components/date-picker";
import { addressOf, InstantInstallFields, jobOrderBody, TYPES, typeLabel, useCanCreateJobOrder } from "@/components/new-job-order";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { Customer, JobOrderSummary } from "@/lib/types";

const STEPS = [
  { value: "job", label: "Job" },
  { value: "service", label: "Service" },
  { value: "dispatch", label: "Dispatch" },
] as const;

const tabClass =
  "h-11 flex-none gap-2 rounded-none px-3 text-muted-foreground data-active:border-transparent data-active:text-foreground focus-visible:border-transparent focus-visible:ring-inset focus-visible:outline-none group-data-horizontal/tabs:after:bottom-[-1px]";

/**
 * Open a job order that isn't a close deal, one short step at a time. A step unlocks the next only when its
 * required fields are filled; the server checks everything again. All three panels stay mounted (hidden) so
 * the one form still posts every field.
 */
export function NewJobOrderPage() {
  const me = useMe();
  const canCreate = useCanCreateJobOrder();
  const router = useRouter();
  const qc = useQueryClient();
  const form = useRef<HTMLFormElement>(null);
  const panels = useRef<(HTMLDivElement | null)[]>([]);
  const [step, setStep] = useState(0);
  const [picked, setCustomer] = useState<Customer | null>(null);
  // ?customerId= (from Customers) fills the customer in and locks it, so the first step starts at Type.
  const lockedId = useSearchParams().get("customerId");
  const locked = useQuery({ queryKey: ["customers", lockedId], queryFn: () => api<Customer>("GET", `/customers/${lockedId}`), enabled: !!lockedId });
  const [type, setType] = useState<JobOrderType | "">("");
  const [source, setSource] = useState<JobOrderSource>("INTERNAL");
  // null: unknown, the KYC read has not succeeded.
  const [kycMissing, setKycMissing] = useState<number | null>(0);
  const [elsewhere, setElsewhere] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [schedule, setSchedule] = useState("");
  const customer = lockedId ? (locked.data ?? null) : picked;
  // Any change in the form re-checks the steps (the fields are uncontrolled).
  const [tick, redraw] = useState(0);
  const [status, setStatus] = useState<{ valid: boolean[]; missing: string[][] }>({ valid: [false, true, true], missing: [[], [], []] });
  // Plans and sales sources are Sales reference data: offer the instant install only to roles that can read them.
  const types = can(me, "SALES", "R") ? TYPES : TYPES.filter((t) => t !== "ACTIVATION");
  const instant = type === "ACTIVATION";

  // What each step still needs, read from the fields themselves (required inputs report their own validity).
  useEffect(() => {
    const labelOf = (el: HTMLElement) => document.querySelector(`label[for="${el.id}"]`)?.textContent?.replace(/\s*\(optional\)/, "").toLowerCase() ?? "a required field";
    const unfilled = (i: number) =>
      [...(panels.current[i]?.querySelectorAll<HTMLInputElement>("[required]") ?? [])].filter((el) => el.id !== "jo-type" && !el.checkValidity()).map(labelOf);
    const job = [...(customer ? [] : ["a customer"]), ...(type ? [] : ["a type"]), ...unfilled(0), ...(instant && kycMissing !== 0 ? ["the missing KYC files"] : [])];
    const service = elsewhere && !String(new FormData(form.current ?? undefined).get("barangayCode") ?? "") ? ["the service address"] : [];
    const next = { valid: [job.length === 0, service.length === 0, true], missing: [job, service, []] };
    setStatus((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, [customer, type, instant, kycMissing, elsewhere, tick]);

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api<JobOrderSummary>("POST", "/job-orders", body),
    onSuccess: (jo) => {
      toast.success(`${jo.joNumber} created, for dispatch`);
      void qc.invalidateQueries({ queryKey: ["job-orders"] });
      router.push(`/job-orders/${jo.id}`);
    },
  });

  if (!canCreate) return <AccessDenied />;

  const stepLocked = (i: number) => status.valid.slice(0, i).some((ok) => !ok);
  const go = (i: number) => !stepLocked(i) && setStep(i);
  const last = step === STEPS.length - 1;

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!status.valid[step]) return;
    if (!last) return setStep(step + 1);
    if (!customer || !type) return;
    const built = jobOrderBody({ customer, type, source, elsewhere, instant, form: new FormData(e.currentTarget) });
    if (typeof built === "string") return setProblem(built);
    setProblem(null);
    save.mutate(built);
  };

  const review: [string, string][] = [
    ["Customer", customer ? `${fullName(customer)}${customer.accountNumber ? ` · ${customer.accountNumber}` : ""}` : "—"],
    ["Type", type ? typeLabel(type) : "—"],
    ["Service address", elsewhere ? "Another address" : customer ? addressOf(customer) || "No address on file" : "—"],
    ["Source", JOB_ORDER_SOURCE_LABEL[source]],
    ["Schedule", schedule ? schedule.replace("T", " ") : "Not scheduled"],
  ];
  const missing = status.missing[step];

  return (
    <form ref={form} onSubmit={submit} onChange={(e) => (setSchedule(String(new FormData(e.currentTarget).get("schedule") ?? "")), redraw((n) => n + 1))} className="max-w-3xl">
      <Tabs value={STEPS[step].value} onValueChange={(v) => go(STEPS.findIndex((s) => s.value === v))} className="gap-7">
        <div className="overflow-x-auto overflow-y-hidden border-b">
          <TabsList variant="line" aria-label="Steps" className="group-data-horizontal/tabs:h-11 gap-0 p-0">
            {STEPS.map((s, i) => (
              <TabsTrigger key={s.value} value={s.value} disabled={stepLocked(i)} className={tabClass}>
                <span
                  className={
                    i < step
                      ? "flex size-5.5 items-center justify-center rounded-full bg-success text-xs font-semibold text-background"
                      : i === step
                        ? "flex size-5.5 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
                        : "flex size-5.5 items-center justify-center rounded-full border text-xs font-semibold"
                  }
                >
                  {i < step ? <Check className="size-3.5" aria-hidden /> : i + 1}
                </span>
                {s.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {(problem || save.isError) && (
          <Alert variant="destructive">
            <AlertDescription>{problem ?? (save.error instanceof ApiError ? save.error.message : "Could not create the job order.")}</AlertDescription>
          </Alert>
        )}

        <TabsContent value="job" forceMount className="space-y-6 data-[state=inactive]:hidden">
          <div ref={(el) => void (panels.current[0] = el)} className="space-y-6">
            <Field label="Customer" htmlFor="jo-customer">
              {lockedId ? (
                <p id="jo-customer" className="rounded-lg border px-3 py-2 text-sm">
                  {customer ? <>{fullName(customer)}{customer.accountNumber && <span className="text-muted-foreground"> · {customer.accountNumber}</span>}</> : locked.isError ? "Customer not found" : "Loading customer"}
                </p>
              ) : (
                <CustomerPicker id="jo-customer" value={customer} onChange={setCustomer} />
              )}
            </Field>
            <Field label="Type" htmlFor="jo-type">
              <NativeSelect id="jo-type" required value={type} onChange={(e) => setType(e.target.value as JobOrderType)} className="w-full!">
                <NativeSelectOption value="">Choose…</NativeSelectOption>
                {types.map((t) => (
                  <NativeSelectOption key={t} value={t}>
                    {typeLabel(t)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            {instant && <InstantInstallFields customer={customer} onKycMissing={setKycMissing} />}
          </div>
        </TabsContent>

        <TabsContent value="service" forceMount className="space-y-6 data-[state=inactive]:hidden">
          <div ref={(el) => void (panels.current[1] = el)} className="space-y-6">
            <fieldset className="space-y-2">
              <legend id="jo-service-address" className="mb-1.5 text-sm font-medium">Service address</legend>
              <RadioGroup aria-labelledby="jo-service-address" name="where" value={elsewhere ? "alternate" : "customer"} onValueChange={(value) => setElsewhere(value === "alternate")}>
                <div className="flex items-start gap-2">
                  <RadioGroupItem id="jo-address-customer" value="customer" className="mt-1" />
                  <Label htmlFor="jo-address-customer" className="block">
                    The customer&apos;s address
                    {customer && <span className="block text-muted-foreground">{addressOf(customer) || "No address on file"}</span>}
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <RadioGroupItem id="jo-address-alternate" value="alternate" />
                  <Label htmlFor="jo-address-alternate">Another address (relocation, site transfer)</Label>
                </div>
              </RadioGroup>
            </fieldset>
            {elsewhere && (
              <div className="grid gap-4 sm:grid-cols-2">
                <AddressFields />
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Source" htmlFor="jo-source">
                <NativeSelect id="jo-source" value={source} onChange={(e) => setSource(e.target.value as JobOrderSource)} className="w-full!">
                  {JOB_ORDER_SOURCES.map((s) => (
                    <NativeSelectOption key={s} value={s}>
                      {JOB_ORDER_SOURCE_LABEL[s]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Converge JO number (optional)" htmlFor="jo-converge">
                <Input id="jo-converge" name="convergeJoNumber" maxLength={50} />
              </Field>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="jo-schedule">Schedule (optional)</Label>
              <DateTimePicker id="jo-schedule" name="schedule" clearable />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="dispatch" forceMount className="space-y-6 data-[state=inactive]:hidden">
          <div ref={(el) => void (panels.current[2] = el)} className="space-y-6">
            <Field label="Remarks for dispatch (optional)" htmlFor="jo-remarks">
              <Textarea id="jo-remarks" name="dispatchRemarks" maxLength={2000} placeholder="What the crew needs to know: the concern, access, contact person" />
            </Field>
            {last && (
              <dl className="rounded-xl border px-4">
                <div className="py-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">Review</div>
                {review.map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-3 border-t py-2.5 text-sm">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="font-medium wrap-anywhere">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <div className="mt-8 flex flex-wrap items-center gap-2.5 border-t pt-5">
        <Button asChild variant="ghost" className="rounded-full">
          <Link href="/job-orders">Cancel</Link>
        </Button>
        <span aria-live="polite" className="min-w-0 flex-1 text-sm text-muted-foreground">
          {missing.length ? `Still needed: ${missing.join(", ")}` : last ? "Review and create." : "All required fields are filled."}
        </span>
        {step > 0 && (
          <Button type="button" variant="outline" className="rounded-full" onClick={() => setStep(step - 1)}>
            <ArrowLeft /> Back
          </Button>
        )}
        <Button type="submit" className="rounded-full disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100" variant={status.valid[step] ? "default" : "secondary"} disabled={!status.valid[step] || save.isPending}>
          {last ? "Create job order" : "Continue"} {!last && <ArrowRight />}
        </Button>
      </div>
    </form>
  );
}

