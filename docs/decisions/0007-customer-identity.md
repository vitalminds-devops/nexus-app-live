# 0007: Customer identity

**Status:** PROPOSED (account cardinality and some lifecycle mappings remain open)

## Context

There are three customer records today.

- **CRM `clients`**: prospects created with a call card. Names, birthday, contact, free-text address, `account_number` (partial unique) and `order_number` entered after installation (`docs/audit/crm/DATABASE.md § 2.2`; `docs/audit/crm/FEATURES.md § F7`). The duplicate-client check is an exact name match, global across partners (`docs/audit/crm/FEATURES.md § F1–F4`).
- **CRM `subscribers`**: subscriber accounts. Call-center and payment logs link to this table with CASCADE deletes (`docs/audit/crm/DATABASE.md § 2.4–2.5`). The module was excluded from the original CRM audit. The workspace schema dump provides the DDL and documents six status codes.
- **Inventory local `subscribers`**: name, account number, status. No CRM id. Matched by lower-cased name OR account number and auto-created during dispatch sync (`docs/audit/inventory/DATABASE.md § 8` #4–5; `docs/audit/inventory/TECHNICAL-DEBT.md § P1-14`).

`clients.account_number` and `subscribers.account_number` overlap (`docs/audit/crm/MIGRATION-READINESS.md § 6`). A job order may point at a client, a subscriber, or both (`docs/audit/crm/DATABASE.md § 2.3`).

## Options

1. Keep `clients` and `subscribers` as two tables, as in the CRM.
2. **One `customers` table** with a lifecycle field: `PROSPECT` (no account yet) → `ACTIVE` → `ADS` / `PDS` / `TERMINATED`.

## Decision (proposed)

Option 2.

- `customers`: `tenant_id`, names, birthday, contact numbers, email, address (PSGC codes + street, see DATA-MODEL), `account_number` (unique per tenant when not null), `ibas_account_number` (unique per tenant when not null), `order_number`, `status`.
- A close deal creates or reuses a `PROSPECT` customer. The account number (and order number) is entered once, during the `ACTIVATED` transition, which already requires it ([0002](0002-job-order-lifecycle.md)). That makes the customer `ACTIVE`. This replaces the separate CRM "Sales Client" step (CRM F7), where the same number was typed a second time.
- Every job order has a `customer_id`.
- Duplicate detection runs on normalized name + birthday + mobile number, **within the tenant**. It warns, it does not block.
  - **Rule.** First and last name (the middle name is ignored) lower-cased, accents and punctuation removed, whitespace collapsed; the mobile's last ten digits; the birthday as a date. All three must be present and equal; if any is missing there is no match. Soft-deleted customers are left out. The rule lives once, in `packages/shared/src/customer-identity.ts`.
  - **Ruling, 29 December 2026 (spacing and middle name).** For the match the spaces inside the name are dropped as well, so `MA. TERESA`, `MA TERESA`, `Ma.Teresa` and `MATERESA` are one name. A warning never blocks and the birthday and mobile must also be equal, so a looser name rule costs a wrong warning at worst, while a missed duplicate costs a second customer. The middle name stays out of the rule: it is often left out, and a legacy first name can hold it (`MARIA TERESA` against `MARIA` with middle `TERESA` is therefore not matched). The owner can overrule either part.
  - **Check.** `POST /customers/duplicate-check` reads only. Matches cover the whole tenant, also for a Sales Agent, so they show only the name, account number, status and last four digits of the mobile (plus the id), at most five.
  - **When.** On creating a customer and on creating a lead with a new prospect, never on edit. A failed or slow check does not stop the save: one 5-second timer covers the whole call, including a token refresh, and gives up with no match.
  - **Access is unchanged.** A Sales Agent who picks a customer they may not open is told so and can still save a new one.
- Customers are soft-deleted only. Logs and payments are never cascaded away (`docs/audit/crm/TECHNICAL-DEBT.md § P1` D7).

**Import merge order**
1. CRM `subscribers` (base for active accounts).
2. CRM `clients`: matched to a subscriber by `account_number`, else imported as `PROSPECT`.
3. Inventory local `subscribers`: matched by `account_number`, else exact normalized name. Anything else is imported with a `needs_review` flag. Never auto-merged by name alone.

## Consequences

- One search box for customers in sales, dispatch and the business center.
- Name-only matches from Inventory need human review before cutover. The live count is UNKNOWN (Inventory's untracked reference doc claims ~17.3k subscribers, `docs/audit/inventory/DATABASE.md § 8` #13).

## Questions for you

- **Q0007-1:** The workspace schema provides the DDL and documented codes. Confirm the mapping for `APL`, `CNL`, `DEA`, null, and any other values found when profiling the staging snapshot. See the [Phase 5 subscriber mapping](../plan/BUSINESS-CENTER-CUTOVER.md#subscriber-identity-and-status).
- **Q0007-2:** Is a CRM `clients` row ever linked to more than one subscriber (for example a customer with two accounts)? If yes, customer and account must be two tables.
- **Q-new-1:** Merge step 3 says both "else exact normalized name" and "never auto-merged by name alone". The [importer design](../plan/CUSTOMER-MERGE-IMPORTER.md#merge-order-and-rules) follows the second: a name-only match goes to review. Confirm, and the text of step 3 is corrected.
