# NAP registry: design

**As of 28 December 2026. Design only.** No table, screen, map or import is built. Choices that belong to the owner are shown as options, not decided here.

A NAP (network access point) is the box in the street that customers are connected to. Citations: `[C:FILE:n]` and `[I:FILE:n]` are lines in `docs/audit/crm/FILE.md` and `docs/audit/inventory/FILE.md`.

## What legacy does

**CRM (F18)** [C:FEATURES:173-179]:

- A registry with region, province, municipality, barangay, subdivision, OLT code, LCP id, POI name, longitude, latitude, RFS date, deployed ports and importer [C:DATABASE:65].
- A Leaflet map with clustering. Place search goes through `/api/geocode`, a proxy to OpenStreetMap Nominatim that needs **no sign-in** [C:FEATURES:176].
- CSV and XLSX import, row by row, with no check for duplicates. `.xls` is accepted but cannot be read.
- Rows are deleted for good [C:DATABASE:216]. There is no unique key.
- Nothing links to it. The NAP codes on job orders, technical logs and outages are free text; that they mean `lcp_id` is only **inferred** [C:DATABASE:151].

**Inventory** has two more sources: a local `naps` table with code, coordinates and address [I:DATABASE:49], and the PMS tables `nap_ports`, `nap_port_details` and `nap_audits`, which it reads and writes [I:DATABASE:106]. In PMS the NAP code is `poi_name`, upper-cased and unique [I:DATABASE:194].

**Nexus today:** a job order has `napCode`, `actualNapCode` and `napPortNumber`; a terminated-subscriber recovery has `napCode`. All are typed by hand. Outages have an area and remarks, and no NAP field.

## Fields and schema

One tenant-owned table, `nap_ports`, as already planned in [DATA-MODEL.md](DATA-MODEL.md). Legacy field names in brackets.

| Column | Type | Rule |
|---|---|---|
| `id`, `tenant_id` | UUID | Tenant comes from the session, never from the request |
| `code` | text, ignoring case | Required. Unique per tenant among rows that are not deleted. Which legacy field feeds it is **open**, see below |
| `lcp_id`, `poi_name`, `olt_code` | text | Optional, kept as they were |
| `region`, `province`, `municipality`, `barangay`, `subdivision` | text | PSGC codes instead of text is an option (Q-nap-4) |
| `longitude`, `latitude` (`np_longitude`, `np_latitude`) | decimal(11,8), decimal(10,8) | Both or neither. −180 to 180 and −90 to 90 |
| `rfs_date` | date | Optional |
| `deployed_ports` | integer | Optional, zero or more |
| `created_at`, `updated_at`, `created_by`, `updated_by`, `deleted_at` | as elsewhere | Soft delete. `imported_by` becomes `created_by` |

**The natural key is not settled (Q-nap-6).** Three sources disagree:

| Candidate | Evidence |
|---|---|
| `lcp_id` | The CRM's own link, but only inferred from column names. One LCP (the cabinet) may serve several NAPs, so it may repeat. |
| `poi_name` | What PMS calls the NAP code, and unique there. |
| Inventory `naps.nap_code` | What the Inventory job-order screens use. |

Choosing before counting duplicates in real data would be a guess. The unique key is a partial index in an additive migration, so a wrongly entered code can be entered again after a soft delete.

## Permissions

Use the existing `NETWORK` module. [Decision 0003](../decisions/0003-roles-and-permissions.md) already gives it "NAP ports, outages", so no new module is needed. Every endpoint carries `@Permission('NETWORK', …)`, as the outages endpoints do.

| Nexus role | Access under `NETWORK` | Legacy roles [C:FEATURES:40] |
|---|---|---|
| Super Administrator, Administrator | read, create, update | Admin |
| Sales Support | read, create, update | Sales Admin, OMD |
| Dispatch | read, create, update | Dispatch |
| BC Officer | read, create, update | BC, CX |
| Viewer | read | none |
| Sales Agent, Technician, Inventory Staff | none | none |

If fewer roles should edit the registry (Q-nap-3), the service adds a narrower check. Import and delete could be limited to administrators.

## Screens

A list with search and filters (area, OLT), a detail sheet with its id in the URL, a create and edit form, and a delete with confirmation. They follow [DESIGN-SYSTEM.md](../design/DESIGN-SYSTEM.md) and look like the current Outages and Warehouse lists. **A new menu entry is a navigation change and needs the owner's approval.**

## Import

- CSV and XLSX through one parser, as the IBAS import does (`collections/ibas-csv.ts`, `ibas-xlsx.ts`). Reuse that hardened XLSX reader, with its limits on unpacked size; do not open the upload with plain `exceljs`.
- `.xls` is refused with a clear message.
- All or nothing: one bad row refuses the file and names the rows. A row limit applies before anything is written.
- A code repeated in the file is refused. A code already in the registry is refused by default; "update existing" would be a separate choice.
- The result lists refused rows with reasons. The uploaded file is private and downloaded only through a signed-in endpoint.

## Links to other records (options)

| Record | Option 1 | Option 2 |
|---|---|---|
| Job order | Keep the typed text (today) | Pick from the registry: a nullable `nap_port_id`, and the text stays as it is |
| Outage | Keep area and remarks (today) | An optional affected NAP. Legacy had this as free text; Nexus does not keep it ([parity checklist](LEGACY-PARITY.md), F19) |
| Communication log | Nothing (today) | An optional NAP. Legacy had `lcp_nap_code` |
| VeriFi | Typed code and port (today) | Check the code against the registry. [Decision 0013](../decisions/0013-verifi-module.md) says to look again when Nexus has NAP data |

Option 2 must stay optional. Crews meet NAPs that are not registered, and a required link would stop an activation.

## Map: an owner decision

| | A. Link out | B. Map inside Nexus |
|---|---|---|
| What staff get | "View on map" on each NAP opens a map site at its coordinates | All NAPs on one map, with clustering, as in legacy |
| New dependency | None: a plain link | Yes, a map library (legacy used Leaflet), plus a map tile provider |
| Governance | Nothing to approve | `CLAUDE.md` makes a new UI dependency an owner escalation. It must be approved and added to `apps/web/ui-governance.json` by the owner |
| Privacy | The map site sees the coordinates of a NAP someone clicks | The tile provider sees the area of every map view |
| Limit | One NAP at a time | More to build, test and make accessible |

**Recommendation: A first.** It covers finding one NAP and leaves B open. Address search (geocoding) is out of scope in both, so the open proxy is not carried over.

**Question for the owner (Q-nap-1): is the link enough, or do you approve a map dependency?** Nothing was added or requested in code.

## What a snapshot must provide

1. `nap_ports` from the CRM, `naps` from Inventory, and the PMS NAP tables if they can be exported, with row counts.
2. For `lcp_id`, `poi_name` and `nap_code`: how many are blank and how many repeat, ignoring case. This settles Q-nap-6.
3. How many coordinates are missing, zero, out of range or swapped.
4. The distinct values in the four free-text columns (`job_orders.nap_code`, `job_orders.actual_nap_code`, `technical_logs.lcp_nap_code`, `outages.affected_nap`), and how many match each candidate key.
5. Which source is right when they disagree.

## Open questions

| Id | Question | Who |
|---|---|---|
| Q-nap-1 | Link out (A), or approve a map dependency (B)? | Owner |
| Q-nap-2 | Link NAPs to job orders and outages, or keep typed text? | Owner, Dispatch |
| Q-nap-3 | Who may add, edit, import and delete? | Owner |
| Q-nap-4 | PSGC location codes, or text as in legacy? | Owner |
| Q-nap-5 | Is any of this, or its import, needed at launch, given that the first tenant starts clean? | Owner |
| Q-nap-6 | Which legacy field is the NAP code: `lcp_id`, `poi_name` or `nap_code`? | Dispatch, after the snapshot |
