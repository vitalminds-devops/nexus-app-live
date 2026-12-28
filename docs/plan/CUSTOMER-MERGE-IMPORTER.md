# Customer merge importer: design

**As of 28 December 2026. Design only.** No importer is built and no legacy data was loaded. The merge rules run today only in a [no-write harness](#what-the-harness-proves), on made-up rows.

Citations: `[C:FILE:n]` and `[I:FILE:n]` are lines in `docs/audit/crm/FILE.md` and `docs/audit/inventory/FILE.md`. "Schema dump" is the local CRM schema dump named in [BUSINESS-CENTER-CUTOVER.md](BUSINESS-CENTER-CUTOVER.md#legacy-reference-data); it is not in the repository and holds no data.

## Sources and target

| Source | Columns used | Notes |
|---|---|---|
| CRM `subscribers` | `id`, `client_id`, `account_number`, `acctno`, `subscriber_name`, `contact_no`, `email`, `birthdate`, address columns, `subscriber_status_code` | From the schema dump. `account_number` and `acctno` are each unique; both can be null. `client_id` is a foreign key and is **not** unique. |
| CRM `clients` | `id`, `first_name`, `middle_name`, `last_name`, `birthday`, `email`, `contact_number`, address, `account_number`, `order_number` | [C:DATABASE:53]. `account_number` is unique when present. |
| Inventory `subscribers` | `id`, `account_number`, `name`, `status` | [I:DATABASE:48]. DDL missing. No link to the CRM row [I:DATABASE:226]. Uniqueness is checked only in the app [I:FEATURES:193]. |

Target: `customers`. It already has `needs_review`, and `account_number` and `ibas_account_number` are each unique per tenant when not null. First and last name are required.

**Two account numbers.** `subscribers.account_number` is the match key. `subscribers.acctno` is the IBAS billing number and goes to `ibas_account_number` ([DATA-MAPPING.md § 2](DATA-MAPPING.md)). They are never compared with each other.

Legacy job orders were attached to Inventory subscribers by lower-cased name **or** account number [I:TECHNICAL-DEBT:22], so some Inventory links are already wrong. That is why a name alone is never trusted here.

## Merge order and rules

From [0007](../decisions/0007-customer-identity.md), "Import merge order".

**A contradiction in 0007, and how it is resolved.** Step 3 says an Inventory subscriber is matched "by `account_number`, else exact normalized name", and then "Never auto-merged by name alone". Both cannot hold. [DATA-MAPPING.md](DATA-MAPPING.md) has the same conflict: § 2 lists the Inventory name as a match key ("exact normalized"), while § 7 (#10) says never to merge by name. The approved parity design repeats the stricter rule, so this design follows it: **a match on name only is a candidate for a person to review, never a merge** (Q-new-1).

| Step | Row | Result |
|---|---|---|
| 1 | CRM subscriber | A customer. |
| 2 | CRM client whose account number matches exactly one subscriber | Merged into it. |
| 2 | CRM client without a match | A new `PROSPECT`. |
| 3 | Inventory subscriber whose account number matches exactly one customer | Merged into it. |
| 3 | Inventory subscriber with the same name only | A new customer, needs review, with the look-alikes listed. |
| 3 | Inventory subscriber with no match | A new customer, needs review. |

Rules for every step:

- **Account numbers** are compared without surrounding spaces and ignoring case. A blank never matches.
- **Names** are compared whole, with the text rule of the duplicate warning (`packages/shared/src/customer-identity.ts`): lower case, no accents or punctuation. A name that cannot be split is still compared. "Cruz, Juan" and "Juan Cruz" do not match.
- **Same account, different names:** merged, and flagged for review. A client's name agrees with or without the middle name.
- **An account number used by several rows of one table:** none of them is merged. Each becomes its own flagged record. This includes numbers that differ only by case or spaces, which the legacy unique keys allow.
- **A client linked to a subscriber by `client_id`, but with a different or missing account number:** not merged. Flagged with the linked customer listed.
- **A client merged by account number, while `client_id` links it to another subscriber:** flagged with that subscriber listed.
- **A client that has an account number but no matching subscriber:** 0007 makes it a `PROSPECT`, yet defines a prospect as having no account. Imported as `PROSPECT` and flagged.
- **A subscriber without an account number:** flagged.
- **A missing or repeated legacy id:** every such row is rejected, because the crosswalk could not identify it.

**Customers already in Nexus** are never overwritten. If an imported account number already exists in the tenant, the row is held and reported. A person decides whether to link it.

**Held rows.** A flagged row can be written with `needs_review = true` only if the target accepts it. Two rows with the same account number, a row with no usable status, or a name that cannot be split cannot be written yet. They stay in the report until someone decides.

## Crosswalk

`legacy_id_map` ([0010](../decisions/0010-keys-time-and-import-crosswalk.md)): one entry per imported legacy row, `entity = customer`.

| `system` | `legacy_table` | `legacy_id` |
|---|---|---|
| `CRM` | `subscribers` | the row's id |
| `CRM` | `clients` | the row's id |
| `INVENTORY` | `subscribers` | the row's id |

A merged customer has two or three entries. The entries are written in the same transaction as the customer, and their unique key stops a second run from adding anyone twice. Later imports use them to resolve job orders, logs and payments. The unique key leaves out `tenant_id`, as in the [stock design](STOCK-OPENING-IMPORTER.md#opening-movement-and-idempotency).

`created_by` and `updated_by` point to the tenant's `legacy-import` user when the legacy actor is unknown. Legacy times without a zone are read as Asia/Manila. Zero or unreadable dates become NULL and are listed.

## Status mapping

| `subscriber_status_code` | Nexus | State |
|---|---|---|
| `ACT` | `ACTIVE` | Settled ([subscriber status](BUSINESS-CENTER-CUTOVER.md#subscriber-identity-and-status)) |
| `ADS`, `PDS` | the same | Settled |
| `APL` (Applied), `CNL` (Cancelled), `DEA` (Deactivated), null | none | Open: Q0007-1 |
| anything else | none | Needs review |

Nothing is mapped by guess. An unmapped code flags the row and appears in a profile of raw values with counts. `customers.status` cannot be null, so these rows are held until the code is mapped. The legacy constraint allows only the six codes and null, but the live database may differ.

The Inventory `status` is only compared, not used (DATA-MAPPING § 2). An Inventory-only customer therefore has **no** source for its status (Q-new-4).

## Splitting names

Nexus needs a first and a last name. CRM `clients` has both. CRM `subscribers` and Inventory `subscribers` have one name column, so this affects most customers.

DATA-MAPPING § 2 proposes to split on the last space. Its limits: "Juan Dela Cruz" becomes first name "Juan Dela", last name "Cruz"; "Juan Cruz Jr" becomes last name "Jr"; a company name is cut in two. Matching is not affected, because the whole name is compared, but the stored names are. A single word, or a name with a comma ("Cruz, Juan"), is not split and needs review. When a client merges into a subscriber, its separate name fields are the better source. Owner to confirm (Q-new-2).

## The needs_review workflow

0007 makes human review a condition of cutover, so the count must reach zero, or be accepted in writing, before customers switch over.

**There is nowhere to do this today.** The `needs_review` column exists, but no API or screen reads or clears it. Someone also has to be able to merge two customers. Both must be designed and built, or the review happens in a spreadsheet before the final import (Q-new-3).

## What a snapshot must provide

1. `crm_subscribers.csv`, `crm_clients.csv` and `inv_subscribers.csv`: UTF-8, comma-separated, a header row, NULL as an empty field; plus the row count of each table and the time of the copy.
2. Distinct `subscriber_status_code` values with counts, including null, and the same for the Inventory `status`.
3. How many clients are linked to more than one subscriber.
4. Account-number overlap: CRM clients with subscribers, and Inventory subscribers with either.
5. The real number of Inventory subscribers. An untracked document claims about 17.3 thousand; nobody verified it [I:DATABASE:234].
6. Which rows belong to the home organization. `clients` has no partner column; ownership comes through the call card's agent [C:DATABASE:53]. `subscribers` has none either (Q-new-5).

These files hold personal data. Keep them out of the repository.

## What the harness proves

`apps/api/src/scripts/rehearsal/customer-merge.ts` has `mergeCustomers`, which applies the order and rules above and returns the customers, the crosswalk, the rejected rows and the status profile. The report shows legacy ids only, never names, account numbers or phone numbers.

It does **not** cover: customers already in Nexus, dates, addresses, contact numbers, email, `acctno`, or the split of stored names. Those need the importer and a disposable database.

## Open questions

| Id | Question | Who |
|---|---|---|
| Q0007-1 | What do `APL`, `CNL`, `DEA` and null become? | Business Center |
| Q0007-2 | Is a client ever linked to more than one subscriber? The schema allows it. If yes, customer and account must be two tables, which changes this target. | Owner, after the snapshot |
| Q-new-1 | Confirm: a name-only match goes to review, never merges. Then correct 0007 step 3 and DATA-MAPPING § 2. | Owner |
| Q-new-2 | Split single names on the last space? What about suffixes (Jr, III) and companies? | Owner |
| Q-new-3 | Who clears `needs_review`, and where? | Owner |
| Q-new-4 | What status does an Inventory-only customer get? | Business Center |
| Q-new-5 | How are other partners' customers told apart from the home organization's? | CRM owner |
