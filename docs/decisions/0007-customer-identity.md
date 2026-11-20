# 0007: Customer identity

**Status:** PROPOSED (the CRM `subscribers` schema is unknown)

## Context

There are three customer records today.

- **CRM `clients`**: prospects created with a call card. Names, birthday, contact, free-text address, `account_number` (partial unique) and `order_number` entered after installation (`docs/audit/crm/DATABASE.md § 2.2`; `docs/audit/crm/FEATURES.md § F7`). The duplicate-client check is an exact name match, global across partners (`docs/audit/crm/FEATURES.md § F1–F4`).
- **CRM `subscribers`**: active accounts. Every call-center and payment log hangs off it, with CASCADE deletes (`docs/audit/crm/DATABASE.md § 2.4–2.5`). The module was **excluded** from the CRM audit, so its columns are UNKNOWN except those referenced elsewhere: `account_number`, `acctno` (IBAS), `subscriber_status_code` (ADS/PDS), address (`docs/audit/crm/README.md § Scope exclusions`; `docs/audit/crm/DATABASE.md § 5`; `docs/audit/inventory/WORKFLOWS.md § W5`).
- **Inventory local `subscribers`**: name, account number, status. No CRM id. Matched by lower-cased name OR account number and auto-created during dispatch sync (`docs/audit/inventory/DATABASE.md § 8` #4–5; `docs/audit/inventory/TECHNICAL-DEBT.md § P1-14`).

`clients.account_number` and `subscribers.account_number` overlap (`docs/audit/crm/MIGRATION-READINESS.md § 6`). A job order may point at a client, a subscriber, or both (`docs/audit/crm/DATABASE.md § 2.3`).

## Options

1. Keep `clients` and `subscribers` as two tables, as in the CRM.
2. **One `customers` table** with a lifecycle field: `PROSPECT` (no account yet) → `ACTIVE` → `ADS` / `PDS` / `TERMINATED` (exact list from the subscriber status codes, still UNKNOWN).

## Decision (proposed)

Option 2.

- `customers`: `tenant_id`, names, birthday, contact numbers, email, address (PSGC codes + street, see DATA-MODEL), `account_number` (unique per tenant when not null), `ibas_account_number` (unique per tenant when not null), `order_number`, `status`.
- A close deal creates or reuses a `PROSPECT` customer. The account number (and order number) is entered once, during the `ACTIVATED` transition, which already requires it ([0002](0002-job-order-lifecycle.md)). That makes the customer `ACTIVE`. This replaces the separate CRM "Sales Client" step (CRM F7), where the same number was typed a second time.
- Every job order has a `customer_id`.
- Duplicate detection runs on normalized name + birthday + mobile number, **within the tenant**. It warns, it does not block.
- Customers are soft-deleted only. Logs and payments are never cascaded away (`docs/audit/crm/TECHNICAL-DEBT.md § P1` D7).

**Import merge order**
1. CRM `subscribers` (base for active accounts).
2. CRM `clients`: matched to a subscriber by `account_number`, else imported as `PROSPECT`.
3. Inventory local `subscribers`: matched by `account_number`, else exact normalized name. Anything else is imported with a `needs_review` flag. Never auto-merged by name alone.

## Consequences

- One search box for customers in sales, dispatch and the business center.
- Name-only matches from Inventory need human review before cutover. The live count is UNKNOWN (Inventory's untracked reference doc claims ~17.3k subscribers, `docs/audit/inventory/DATABASE.md § 8` #13).

## Questions for you

- **Q0007-1:** Provide the CRM `subscribers` DDL and the list of `subscriber_status_code` values. Needed before the Phase 2 data model is final.
- **Q0007-2:** Is a CRM `clients` row ever linked to more than one subscriber (for example a customer with two accounts)? If yes, customer and account must be two tables.
