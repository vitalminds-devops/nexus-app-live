"use client";

import { DECLARATION_CATEGORIES, DECLARATION_CATEGORY_LABEL, type DeclarationCategory } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Plus, Trash2, X } from "lucide-react";
import { useRef, useState, type FormEvent, type RefObject } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { DatePicker } from "@/components/date-picker";
import { PageHeader } from "@/components/page-header";
import { COUNT_LABEL, COUNTS, DeclarationFiles, DeclarationItems, DECLARATIONS_KEY, type Count } from "@/components/tool-declaration";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import { date, dateTime } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { ToolDeclaration } from "@/lib/types";
import type { Tool } from "@/lib/warehouse";

// API limits (tool-declarations.controller.ts, CreateDeclarationDto).
const MAX_FILES = 10;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const KEY = DECLARATIONS_KEY;

/** The tenant's month of a date, to match the server's withdraw rule (current month only). */
const month = (v: string | Date, tz?: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit" }).format(new Date(v));

/** Technician tool declarations (Inventory W11): what tools I hold and in what state, with photo or PDF evidence. */
export default function ToolsPage() {
  const me = useMe();
  const tz = me.tenant?.timezone;
  const [declaring, setDeclaring] = useState(false);
  const declareButton = useRef<HTMLButtonElement>(null);
  // Set by the form while its POST is in flight: the dialog can't be dismissed then.
  const saving = useRef(false);
  const returnFocus = useReturnFocus(() => declareButton.current);
  const list = useQuery({ queryKey: KEY, queryFn: () => api<ToolDeclaration[]>("GET", "/tool-declarations?limit=50") });
  const canDeclare = me.role === "TECHNICIAN" && can(me, "TECHNICIAN_PORTAL", "C");

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Tools"
        description="Declare the tools you hold. Each declaration needs at least one photo or PDF."
        actions={
          canDeclare && (
            <Button ref={declareButton} className="h-11" onClick={() => setDeclaring(true)}>
              <Plus /> Declare tools
            </Button>
          )
        }
      />
      {list.isError ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          {list.error.message}
          <Button variant="outline" size="sm" onClick={() => void list.refetch()}>
            Retry
          </Button>
        </p>
      ) : !list.data ? (
        <Skeleton className="h-32 w-full" />
      ) : !list.data.length ? (
        <Card className="p-8 text-center text-muted-foreground">No declarations yet.</Card>
      ) : (
        <ul className="space-y-3">
          {list.data.map((d) => (
            <li key={d.id}>
              <DeclarationCard declaration={d} withdrawable={d.technician.id === me.id && month(d.createdAt, tz) === month(new Date(), tz)} tz={tz} declareButton={declareButton} />
            </li>
          ))}
        </ul>
      )}
      <Dialog open={declaring} onOpenChange={(open) => !saving.current && setDeclaring(open)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" {...returnFocus}>
          {declaring && <DeclareForm savingRef={saving} onDone={() => setDeclaring(false)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DeclarationCard({ declaration: d, withdrawable, tz, declareButton }: {
  declaration: ToolDeclaration;
  withdrawable: boolean;
  tz?: string;
  declareButton: RefObject<HTMLButtonElement | null>;
}) {
  const qc = useQueryClient();
  const [showFiles, setShowFiles] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const refusal = useRef<HTMLDivElement>(null);
  // Set synchronously: a second click in the same frame would see isPending false.
  const withdrawing = useRef(false);
  // Back to Withdraw on Cancel; to Declare tools once this card is gone.
  const returnFocus = useReturnFocus(() => declareButton.current);
  const withdraw = useMutation({
    mutationFn: () => api("DELETE", `/tool-declarations/${d.id}`),
    onSuccess: async () => {
      toast.success("Declaration withdrawn");
      await qc.invalidateQueries({ queryKey: KEY });
      setConfirming(false);
    },
    // Withdraw was disabled while saving, which drops focus: put it on the refusal, inside the dialog.
    onError: () => requestAnimationFrame(() => refusal.current?.focus()),
    onSettled: () => {
      withdrawing.current = false;
    },
  });

  return (
    <Card className="gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-semibold">{DECLARATION_CATEGORY_LABEL[d.category]}</div>
          <div className="text-xs text-muted-foreground">
            Declared {dateTime(d.createdAt, tz)}
            {/* issueDate is a calendar day: formatted in UTC so it doesn't shift. */}
            {d.issueDate && ` · issued ${date(d.issueDate, "UTC")}`}
          </div>
        </div>
        {withdrawable && (
          <Button
            variant="ghost"
            className="h-11"
            onClick={() => {
              withdraw.reset();
              setConfirming(true);
            }}
          >
            <Trash2 /> Withdraw
          </Button>
        )}
      </div>
      <DeclarationItems declaration={d} />
      {d.remarks && <p className="rounded-md bg-muted px-3 py-2 text-sm">{d.remarks}</p>}
      {showFiles ? (
        <DeclarationFiles id={d.id} />
      ) : (
        <Button variant="outline" className="h-11 self-start" onClick={() => setShowFiles(true)}>
          Show files
        </Button>
      )}
      {/* Withdrawing hides the declaration (soft delete) and there is no restore screen, so it is confirmed. */}
      <AlertDialog open={confirming} onOpenChange={(open) => !open && !withdraw.isPending && setConfirming(false)}>
        <AlertDialogContent {...returnFocus}>
          <AlertDialogHeader>
            <AlertDialogTitle>Withdraw this declaration?</AlertDialogTitle>
            <AlertDialogDescription>
              The {DECLARATION_CATEGORY_LABEL[d.category]} declaration of {dateTime(d.createdAt, tz)} is removed from your list. Declare the tools again if it is still needed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {withdraw.isError && (
            <Alert ref={refusal} tabIndex={-1} variant="destructive">
              <AlertDescription>{withdraw.error instanceof ApiError ? withdraw.error.message : "Could not withdraw the declaration."}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11" disabled={withdraw.isPending}>
              Cancel
            </AlertDialogCancel>
            <Button
              variant="destructive"
              className="h-11"
              disabled={withdraw.isPending}
              onClick={() => {
                if (withdrawing.current) return;
                withdrawing.current = true;
                withdraw.mutate();
              }}
            >
              {withdraw.isPending ? "Withdrawing…" : "Withdraw"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

interface Line {
  toolId: string;
  counts: Record<Count, string>;
}

const count = (v: string) => (v === "" ? 0 : Number(v));
const validCount = (v: string) => v === "" || (/^\d+$/.test(v) && Number(v) <= 1_000_000);

function DeclareForm({ savingRef, onDone }: { savingRef: RefObject<boolean>; onDone: () => void }) {
  const qc = useQueryClient();
  const tools = useQuery({ queryKey: ["tools"], queryFn: () => api<Tool[]>("GET", "/tools") });
  const input = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState<DeclarationCategory | "">("");
  const [issueDate, setIssueDate] = useState("");
  const [remarks, setRemarks] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [files, setFiles] = useState<File[]>([]);

  const save = useMutation({
    mutationFn: () => {
      const body = new FormData();
      body.set("category", category);
      if (issueDate) body.set("issueDate", issueDate);
      if (remarks.trim()) body.set("remarks", remarks.trim());
      body.set("items", JSON.stringify(lines.map((l) => ({ toolId: l.toolId, ...Object.fromEntries(COUNTS.map((c) => [c, count(l.counts[c])])) }))));
      for (const f of files) body.append("files", f);
      return api("POST", "/tool-declarations", body);
    },
    onSuccess: () => {
      toast.success("Tools declared");
      void qc.invalidateQueries({ queryKey: KEY });
      savingRef.current = false;
      onDone();
    },
    onError: () => {
      savingRef.current = false;
    },
  });

  const active = tools.data?.filter((t) => t.isActive) ?? [];
  const unused = active.filter((t) => !lines.some((l) => l.toolId === t.id));
  const name = (id: string) => tools.data?.find((t) => t.id === id)?.name ?? "Tool";
  const setCount = (toolId: string, c: Count, v: string) => setLines((ls) => ls.map((l) => (l.toolId === toolId ? { ...l, counts: { ...l.counts, [c]: v } } : l)));
  const addFiles = (picked: File[]) => {
    const tooBig = picked.filter((f) => f.size > MAX_FILE_BYTES);
    if (tooBig.length) toast.error(`Larger than 20 MB: ${tooBig.map((f) => f.name).join(", ")}`);
    setFiles((fs) => [...fs, ...picked.filter((f) => f.size <= MAX_FILE_BYTES)].slice(0, MAX_FILES));
  };

  // First thing standing between the technician and Save, said next to the button.
  const blocker = !category
    ? "Choose a category."
    : !lines.length
      ? "Add at least one tool."
      : lines.some((l) => !COUNTS.every((c) => validCount(l.counts[c])))
        ? "Counts are whole numbers."
        : !files.length
          ? "Add at least one photo or PDF."
          : null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // A ref, not isPending: submits in the same frame would all see isPending false (the POST has no idempotency key).
    if (blocker || savingRef.current) return;
    savingRef.current = true;
    save.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Declare tools</DialogTitle>
        <DialogDescription>Count each tool you hold. Leave a count empty for zero.</DialogDescription>
      </DialogHeader>
      {save.isError && (
        <Alert variant="destructive">
          <AlertDescription>{save.error instanceof ApiError ? save.error.message : "Could not save the declaration."}</AlertDescription>
        </Alert>
      )}
      {tools.isError && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center gap-2">
            {tools.error.message}
            <Button type="button" variant="outline" className="h-11" onClick={() => void tools.refetch()}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category" htmlFor="decl-category">
          <NativeSelect id="decl-category" required value={category} onChange={(e) => setCategory(e.target.value as DeclarationCategory)} className="w-full! [&>select]:min-h-11">
            <NativeSelectOption value="">Choose…</NativeSelectOption>
            {DECLARATION_CATEGORIES.map((c) => (
              <NativeSelectOption key={c} value={c}>
                {DECLARATION_CATEGORY_LABEL[c]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Issue date (optional)" htmlFor="decl-issue">
          <DatePicker id="decl-issue" value={issueDate} onChange={setIssueDate} clearable className="h-11 w-full" />
        </Field>
      </div>

      <div className="space-y-3">
        {lines.map((l) => (
          <fieldset key={l.toolId} aria-label={name(l.toolId)} className="rounded-lg border p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-medium">{name(l.toolId)}</span>
              <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Remove ${name(l.toolId)}`} onClick={() => setLines((ls) => ls.filter((x) => x.toolId !== l.toolId))}>
                <X />
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {COUNTS.map((c) => (
                <Field key={c} label={COUNT_LABEL[c]} htmlFor={`decl-${l.toolId}-${c}`}>
                  <Input
                    id={`decl-${l.toolId}-${c}`}
                    inputMode="numeric"
                    value={l.counts[c]}
                    onChange={(e) => setCount(l.toolId, c, e.target.value.trim())}
                    aria-invalid={!validCount(l.counts[c])}
                    className="h-11"
                  />
                </Field>
              ))}
            </div>
          </fieldset>
        ))}
        <NativeSelect
          aria-label="Add tool"
          value=""
          disabled={tools.isError || !tools.data || !unused.length}
          onChange={(e) => e.target.value && setLines((ls) => [...ls, { toolId: e.target.value, counts: { good: "", defective: "", missing: "", returned: "" } }])}
          className="w-full! [&>select]:min-h-11"
        >
          <NativeSelectOption value="">{tools.isError ? "Tools unavailable" : tools.isPending ? "Loading tools…" : unused.length ? "Add a tool…" : "Every tool is on the list"}</NativeSelectOption>
          {unused.map((t) => (
            <NativeSelectOption key={t.id} value={t.id}>
              {t.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>

      <div className="space-y-2">
        <input
          ref={input}
          type="file"
          multiple
          accept="image/jpeg,image/png,application/pdf"
          className="hidden"
          aria-label="Evidence files"
          onChange={(e) => {
            addFiles([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        <Button type="button" variant="outline" className="h-11 w-full" disabled={files.length >= MAX_FILES} onClick={() => input.current?.click()}>
          <Camera /> Add photo or PDF
        </Button>
        {files.length > 0 && (
          <ul className="space-y-1 text-sm">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Remove ${f.name}`} onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))}>
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">JPEG, PNG or PDF, up to 20 MB each, {MAX_FILES} at most.</p>
      </div>

      <Field label="Remarks" htmlFor="decl-remarks">
        <Textarea id="decl-remarks" maxLength={2000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </Field>
      <DialogFooter className="items-center">
        {blocker && <p className="mr-auto text-xs text-muted-foreground">{blocker}</p>}
        <Button type="button" variant="outline" className="h-11" disabled={save.isPending} onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" className="h-11" disabled={!!blocker || save.isPending}>
          Declare
        </Button>
      </DialogFooter>
    </form>
  );
}
