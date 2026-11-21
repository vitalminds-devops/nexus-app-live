# 0009: Business document numbers

**Status:** ACCEPTED (2026-11-21)

## Context

Job orders and documents carry human-readable numbers in at least seven formats:

| Format | Source | Generation |
|---|---|---|
| `YYYYMMDD-NNNN` | CRM, CX scheduled installs | MAX+1 with retry inside an aborted transaction, so the retry never succeeds (`docs/audit/crm/DATABASE.md § 5`; `docs/audit/crm/TECHNICAL-DEBT.md § P2` D12) |
| `INST-YYYYMMDD-NNN` | CRM, instant installs | MAX+1 |
| `AYYYYMMDD-NNN` or manual | CRM, inbound logs (Repair uses a manual number) | MAX+1 |
| `MPYYYYMMDD-NNN` | CRM, modem pull-out | MAX+1 |
| `OSP-YYYYMMDD-NNNN` | Inventory, OSP JOs | `lockForUpdate` (`docs/audit/inventory/DATABASE.md § 5`) |
| `SAR-YYYYMMDD-NNNN` | Inventory, service acceptance report | no lock, unique index (`docs/audit/inventory/TECHNICAL-DEBT.md § P2-8`) |

Inventory copies CRM `jo_number` and does not enforce uniqueness (`docs/audit/inventory/DATABASE.md § 5`). External references (`converge_jo_number`, WO/SA numbers, OR numbers) are typed in by hand and are not unique (`docs/audit/crm/DATABASE.md § 5`).

## Options

1. One plain sequence for all JOs. Loses the prefix that staff use to recognize JO origin.
2. **One generator, prefix by type, sequence per tenant + prefix + day.**

## Decision

Option 2.

- Table `number_sequences` (`tenant_id`, `prefix`, `day`, `last_value`), primary key on the first three.
- Next number: `INSERT … ON CONFLICT (tenant_id, prefix, day) DO UPDATE SET last_value = last_value + 1 RETURNING last_value`. This runs inside the same transaction that inserts the document, so it is atomic and race-free.
- Format: `{PREFIX}-{YYYYMMDD}-{NNNN}`, where the day is in the tenant's timezone.
- Prefix per JO type: `ACT` activation, `REP` repair, `MPO` modem pull-out, `STR` site transfer, `REL` relocation, `VIS` visit, `RWR` rewiring, `IPT` IPTV, `OSP` outside plant.
- `job_orders.jo_number` is unique per tenant. Imported legacy numbers are kept unchanged. A collision between a CRM-origin and an Inventory-origin number (if any) is resolved by keeping the CRM one and suffixing the other, and is reported.
- Repair JOs can still take a manual number (legacy rule, `docs/audit/crm/WORKFLOWS.md § 3`). It must still be unique per tenant.
- External references (`converge_jo_number`, WO, SA, OR numbers) stay as plain text fields with an index, not unique. Exception: OR numbers become unique per tenant in the collections phase, after the import de-duplicates them (`docs/audit/crm/TECHNICAL-DEBT.md § P1` D11).

## Consequences

- No MAX+1 anywhere.
- New numbers look like legacy ones, so staff habits survive.

## Question for you

- **Q0009-1:** Answered 2026-11-21: standardize for new numbers, keep legacy numbers as they are. Original question: Keep today's prefixes (`INST`, `A`, `MP`, `OSP`, no prefix for scheduled installs), or standardize them by type (for example `ACT`, `REP`, `MPO`, `OSP`)? Proposed: standardize for new numbers, keep legacy numbers as they are.
