# Collections cutover checks

UI-6 uses the existing Collections API for payments, IBAS uploads (CSV or XLSX) and daily reconciliation. The API computes the saved net payment, deduplicates rows by hash within a tenant, and enforces separate verification and approval. A change to a verified day clears verification. An administrator can reopen an approved day.

## Collections integrity remediation

Payment updates and deletions reload the locked payment before deciding which tenant business days to lock. Moves lock both dates in chronological order. Payment writes, IBAS imports, evidence changes, summary saves and sign-off all use the same tenant/day lock, including days with no summary yet. Calendar-date inputs reject nonexistent dates that could otherwise resolve to a different day.

IBAS and evidence compensation waits for the publishing transaction to finish before checking for file metadata. A committed upload remains available through its authenticated download even if the original request reports an error. A confirmed rollback allows the service to remove its unpublished object. If the service cannot establish the outcome or delete the object, it logs the failure and may leave bytes for later cleanup. There is no durable orphan sweeper for process or storage failures.

Long same-day writes can exhaust the sign-off transaction’s wait budget. Reload the day and retry sign-off when the write finishes. The tenant’s configured timezone still determines how timestamps are assigned to business days, including historical payments.

The API regression suite reproduces first-payment and sign-off races, concurrent payment edits, both lost commit acknowledgements and confirmed rollbacks using PostgreSQL barriers. The Collections Compose rehearsal checks approved-day payment and evidence refusals, unchanged totals and object keys, and private MinIO downloads in a disposable environment. The hosted rehearsal for this revision is pending.

## Legacy references

| Question | Workspace evidence | Before go-live |
|---|---|---|
| Payment types and bank rule | The [CRM workflow audit](../audit/crm/WORKFLOWS.md#51-rules) confirms that Check requires a bank and that the legacy server did not validate the payment type list. The local `Documents/crm-schema.sql` defines `payment_type` without an allowed-values constraint. | Profile distinct legacy payment types in a staging snapshot. Confirm the active types and bank rules with Finance, then configure tenant payment options in Settings. |
| Bank values | The schema's `payment_logs_bank_values_check` lists BDO, BPI, UnionBank, RCBC, Landbank, PNB, AUB, DBP, BOC - Bank of Commerce, and Security Bank. | Confirm which banks remain active and map legacy spellings for historical rows. |
| Codes 191, 189 and 162 | The schema's `payment_logs_ibas_values_check` confirms all three values. The [CRM readiness audit](../audit/crm/MIGRATION-READINESS.md) leaves the meanings and external uses open under Q12. | Get Finance's labels and confirm any upstream or downstream use before configuring the tenant codes. |
| IBAS export headers | The schema comment explicitly names `SUBSCRIBERNAME`. Legacy table columns support the current aliases for amount, account, receipt, collector, and payment method. The workspace references had no representative IBAS export. | Check a representative redacted export, CSV and XLSX if both are used, against the parser. Confirm which finance amount to reconcile, including non-cash rows, and verify the totals against IBAS. |
| Evidence retention | [ADR 0006](../decisions/0006-file-storage.md) keeps files privately and leaves retention open under Q0006-1. | Agree on evidence retention. Preserve existing files until the business decides. |

## Finance launch acceptance

Status is pending. Use the intended tenant configuration in staging. Record the Finance owner, date, release revision, synthetic record IDs, outcomes, staff sign-off and any blockers.

- [ ] Confirm the enabled payment types, which types require a bank, and active bank values. Configure them in Settings and verify the rules with sample payments.
- [ ] Confirm labels and business uses for the actual IBAS codes, including whether 191, 189 and 162 apply to the launch tenant.
- [ ] Verify tenant role restrictions with the staff assigned to record payments, upload and read evidence, verify, approve and reopen. Have two distinct authorized staff verify and approve a saved day with sample records. Check notes, totals and evidence after reloading. Have an administrator demonstrate reopen.
- [ ] Record whether IBAS imports are included at launch and in which format, CSV or XLSX. If included, validate a representative redacted file, header mappings, the amount basis and non-cash treatment. Compare row counts, duplicate handling and daily totals with IBAS.
- [ ] Resolve evidence retention with Finance under ADR 0006 Q0006-1. Until then, keep committed evidence bytes in private storage after soft deletion. [ADR 0006](../decisions/0006-file-storage.md#questions-for-you)

A successful all-duplicate IBAS retry keeps its import receipt and private source. It adds zero audit rows and follows the existing verification-invalidation rule. The synthetic Compose rehearsal exercises the software workflow. Finance acceptance uses the launch settings and the staff who will operate them.

## Historical data rehearsal

Use a staging copy of legacy data. Match payments to Phase 2 customers and resolve duplicate live OR numbers before applying Nexus uniqueness. Parse legacy dates and amounts in the tenant's timezone, report invalid values and deduplicated IBAS rows, and reconcile counts and daily totals against the source. Map available collectors and daily-summary actors, list any unresolved records and missing evidence files, and have Finance approve the reconciliation before [the separate Collections cutover](../decisions/0012-cutover-strategy.md).

An XLSX import reads the first worksheet, hidden or not, and follows the CSV rules: 20 MB, 50,000 rows, and one bad amount refuses the whole file. Re-importing the same file adds nothing. The row hash reads the amount the same way in both formats (`100.50`, `1,234.50` and a number cell `100.5` agree; whole numbers and leading zeros are left as they are), so the same export in CSV and XLSX adds nothing the second time. This changed the hash on 29 December 2026: rows from a CSV imported before that, with trailing zeros in a decimal, would import again from the same file. I know of no launch import, but the code cannot show that: the owner must confirm no real IBAS file has been imported, or re-import test files only into a clean tenant. Other columns are hashed as typed, so a free-text column holding a decimal can still differ between CSV and XLSX. Text escapes written as `_xHHHH_` are decoded; `_x0000_` and a surrogate that is not part of a pair stay as typed.

An XLSX is also refused above 100 columns, 32,767 characters in a cell, about 21 million characters of text in total, or 200 MB unpacked. In both formats an amount may have at most ten digits before the point, and the header row at most 100 columns and 2,000 characters.

An XLSX import reads the stored value, not the displayed one. An amount shown as `892.86` but stored as `892.857142` refuses the file and names the line. An account number that gets its leading zeros only from the cell format loses them without a warning. Check both with a real redacted workbook.

Background processing is deferred. A workflow for manually correcting audit-trail rows still needs a business decision if Finance requires it.
