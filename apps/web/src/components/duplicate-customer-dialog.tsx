"use client";

import { CUSTOMER_STATUS_LABEL, CUSTOMER_STATUS_TONE, type DuplicateMatch } from "@nexus/shared";
import { useMutation } from "@tanstack/react-query";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import type { Customer } from "@/lib/types";

/**
 * Warns that a new customer probably exists already (0007); it never blocks. Render it only while there are matches.
 * Matches are tenant-wide, so a Sales Agent may be refused the customer they pick: that is said here, and saving stays possible.
 */
export function DuplicateCustomerDialog({ matches, onUse, onSaveAnyway, onBack, returnFocus }: {
  matches: DuplicateMatch[];
  onUse: (customer: Customer) => void;
  onSaveAnyway: () => void;
  /** Also runs after onSaveAnyway: only clear the matches here. */
  onBack: () => void;
  /** Where focus goes on close. The Save button that had it may be disabled by then. */
  returnFocus: () => HTMLElement | null | undefined;
}) {
  const open = useMutation({ mutationFn: (id: string) => api<Customer>("GET", `/customers/${id}`) });

  return (
    <AlertDialog open onOpenChange={(next) => !next && onBack()}>
      <AlertDialogContent
        className="data-[size=default]:sm:max-w-md"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus()?.focus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Possible existing customer</AlertDialogTitle>
          <AlertDialogDescription>
            The name, birthday and mobile number match a customer already on record. Save as new only if this is a different person.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {open.isError && (
          <Alert variant="destructive">
            <AlertDescription>Could not open that customer. You may not have access to it.</AlertDescription>
          </Alert>
        )}
        {/* The padding keeps focus rings inside the scroll area. */}
        <ul className="-m-1 max-h-[40vh] divide-y overflow-y-auto p-1">
          {matches.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="font-medium wrap-break-word">{m.name}</p>
                <div id={`duplicate-${m.id}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                  <span>{m.accountNumber ?? "No account yet"}</span>
                  <span>Mobile ends in {m.mobileLast4}</span>
                  <StatusBadge tone={CUSTOMER_STATUS_TONE[m.status]}>{CUSTOMER_STATUS_LABEL[m.status]}</StatusBadge>
                </div>
              </div>
              {/* Not disabled while opening, which would drop keyboard focus. The callback is skipped if the dialog closed meanwhile. */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Use this customer: ${m.name}`}
                aria-describedby={`duplicate-${m.id}`}
                onClick={() => open.mutate(m.id, { onSuccess: onUse })}
              >
                Use this customer
              </Button>
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel>Back to form</AlertDialogCancel>
          <AlertDialogAction onClick={onSaveAnyway}>Save as new anyway</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
