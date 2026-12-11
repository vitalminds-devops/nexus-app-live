# Collections cutover checks

UI-6 uses the existing Collections API for payments, IBAS CSV uploads and daily reconciliation. The API computes the saved net payment, deduplicates rows by hash within a tenant, and enforces separate verification and approval. A change to a verified day clears verification. An administrator can reopen an approved day.

## Legacy references

| Question | Workspace evidence | Before go-live |
|---|---|---|
| Payment types and bank rule | The [CRM workflow audit](../audit/crm/WORKFLOWS.md#51-rules) confirms that Check requires a bank and that the legacy server did not validate the payment type list. The local `Documents/crm-schema.sql` defines `payment_type` without an allowed-values constraint. | Profile distinct legacy payment types in a staging snapshot. Confirm the active types and bank rules with Finance, then configure tenant payment options in Settings. |
| Bank values | The schema's `payment_logs_bank_values_check` lists BDO, BPI, UnionBank, RCBC, Landbank, PNB, AUB, DBP, BOC - Bank of Commerce, and Security Bank. | Confirm which banks remain active and map legacy spellings for historical rows. |
| Codes 191, 189 and 162 | The schema's `payment_logs_ibas_values_check` confirms all three values. The [CRM readiness audit](../audit/crm/MIGRATION-READINESS.md) leaves the meanings and external uses open under Q12. | Get Finance's labels and confirm any upstream or downstream use before configuring the tenant codes. |
| IBAS export headers | The schema comment explicitly names `SUBSCRIBERNAME`. Legacy table columns support the current aliases for amount, account, receipt, collector, and payment method. The workspace references had no representative IBAS export. | Check a representative redacted CSV against the parser. Confirm which finance amount to reconcile, including non-cash rows, and verify the totals against IBAS. |
| Evidence retention | [ADR 0006](../decisions/0006-file-storage.md) keeps files privately and leaves retention open under Q0006-1. | Agree on evidence retention. Preserve existing files until the business decides. |

## Historical data rehearsal

Use a staging copy of legacy data. Match payments to Phase 2 customers and resolve duplicate live OR numbers before applying Nexus uniqueness. Parse legacy dates and amounts in the tenant's timezone, report invalid values and deduplicated IBAS rows, and reconcile counts and daily totals against the source. Map available collectors and daily-summary actors, list any unresolved records and missing evidence files, and have Finance approve the reconciliation before [the separate Collections cutover](../decisions/0012-cutover-strategy.md).

XLSX import, background processing, and Excel export are deferred. A workflow for manually correcting audit-trail rows still needs a business decision if Finance requires it.
