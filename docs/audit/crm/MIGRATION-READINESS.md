# Migration Readiness

[← Back to README](README.md)

**Scope.** This assesses the CRM for consolidation into one platform with shared authentication, central user management, consistent permissions, integrated workflows, and reusable components.

**Basis.** The Inventory and Verifi repositories were **not available**. Any statement about them is either taken from what this CRM's code shows about them, or labeled INFERRED.

## 1. Readiness summary

| Dimension | Rating | Rationale |
|---|---|---|
| Domain clarity | Good | Modules map cleanly to business teams (Sales, OMD, CX, Dispatch, Business Center), and the status vocabularies are explicit |
| Identity and auth | **Low** | Users, roles, and tenants are CRM-local. Roles are hardcoded in 6 places. Tenants are recognized by name. Tokens live in localStorage. There are no unique email constraints and initial passwords are weak. |
| Permissions model | Medium | There is a reusable concept (per-role module deny-lists plus row-level partner scoping, with tests), but it is spread across overlapping layers |
| Data model | Medium-Low | IDs are integers starting at 1. Many references are text instead of IDs. Constraints are missing. There is no history, and records are hard-deleted. Some live tables have no DDL. |
| Integration surface | Low | Integration goes through direct DB access across apps, shared ID assumptions, a static API key, an unauthenticated SSO validation endpoint, and an unknown writer of job-order status |
| API quality | Medium-Low | REST endpoints exist for every module. Envelopes and pagination are inconsistent, and there is no API spec. |
| Operability | Low | No CI, no background jobs, no observability beyond console logs, local-disk uploads, and no migration tracking |
| Test safety net | Low | Tests cover only authorization and scoping |

## 2. Features that should be preserved

These carry business value that is unique to sales and customer operations:

1. **Sales pipeline:** Call Card, then Sales verification, OMD validation, CX confirmation, and job-order creation. This covers the stage model, its validations, the 08:00–22:00 creation window, source-of-sales rules by role, and the KYC requirement set.
2. **Inbound communication logs:** the service-type, concern, action, and status matrix, and job-order spawning with partner and transaction type.
3. **Collections reconciliation:** payment logs (EWT and IBAS codes), the IBAS audit-trail import, and the daily verify and approve process. Server-side enforcement still has to be added.
4. **Survey (PIS/PRS), outbound ADS/PDS, CX logs, and inquiries.**
5. **Reports catalogue** (about 15 Excel reports), plus the sales, business-center, and dispatch dashboards.
6. **Per-role module permissions** (`role_permissions`) and **partner tenancy** scoping. These are good candidates to generalize platform-wide.
7. **Activation targets and plan points** (sales incentives).

## 3. Features that overlap with other applications

Overlap with Inventory is backed by CRM code references. Overlap with Verifi is INFERRED from naming only.

| CRM capability | Likely overlap | Evidence | Label |
|---|---|---|---|
| Job orders, dispatch status, dispatch timestamps | Inventory `job_orders`, `jo_dispatched_logs`, technicians, teams | `server/routes/inventoryMonitoringRoutes.js:14-57` | CONFIRMED (Inventory has them) |
| Partners | Inventory `partners` with the same IDs | `inventoryMonitoringRoutes.js:67` | CONFIRMED |
| Subscribers (excluded module) | Inventory `subscribers` | `inventoryMonitoringRoutes.js:21` | CONFIRMED |
| Teams | Inventory teams are technician crews, while CRM teams are sales teams. Same name, different meaning. | same | CONFIRMED |
| Modem pull-out, serial numbers, NAP codes | Inventory equipment and network assets | column naming | INFERRED |
| NAP ports and outages | Possibly Inventory network data | — | INFERRED |
| Client requirements, OMD validation | Possibly Verifi (customer verification) | naming | INFERRED |
| Users, roles, login, SSO | Every application | SSO to MSP-IVS | CONFIRMED for IVS; INFERRED for Verifi |
| Location reference data | Inventory JOs carry municipality, barangay, and street | `inventoryMonitoringRoutes.js:20` | INFERRED |

## 4. Reusable services and components

| Asset | Location | Reuse value |
|---|---|---|
| Module permission policy and editor UI | `server/utils/permissionPolicy.js`, `server/services/permissionService.js`, `src/app/settings/components/RolesPanel.tsx` | Pattern for platform-wide, app-scoped permissions |
| Partner scoping policy and tests | `server/utils/accessPolicy.js`, `server/middleware/recordAccess.js`, `server/services/*Scope.js`, plus their tests | Tenancy rules and regression tests. The regex `tenantQuery` should be replaced, not reused. |
| Partners management | `server/routes/partnersRoutes.js`, `PartnersPanel.tsx` | Candidate for a shared organization or tenant service |
| Generic UI | `src/components/data/DataTable.tsx`, `src/components/ui/*` (Modal, StatusBadge, PageHeader, SimpleDateRangePicker, LoadingButton), `ErrorBoundary`, error pages | Component library seed |
| API client | `src/lib/api/client.ts` | Base for a shared client once moved to cookie or OIDC authentication |
| Excel export patterns | `reportsController.js`, ExcelJS on the client | Shared reporting utilities |
| Validation helpers | `server/middleware/validation.js` (Philippine mobile, time/date), `src/lib/validations/*` (zod) | Shared validation library |
| Geocode proxy and NAP map | `src/app/api/geocode/route.ts`, `src/app/nap-ports/map/*` | Shared mapping component (add authentication) |

## 5. Shared user and identity requirements

Derived from CRM behaviour that the unified identity service must support:

1. **Stable user IDs or an ID map.** About 35 CRM foreign keys reference `users.id`. The Inventory SSO payload uses CRM `userId`. Workflow actor columns store user IDs.
2. **Unique login identifiers.** The CRM allows login by email *or* username, and neither is unique today. Deduplicate before merging.
3. **Tenant (partner) membership.** The CRM model is one partner per user, with a privileged home organization (MYFI). Replace the name-based check with an explicit flag or org type. Keep partner IDs stable because Inventory shares them.
4. **App-scoped roles.** The 7 CRM roles are CRM-specific: Admin, Sales Agent, Sales Admin, OMD, CX, BC Officer, Dispatch. CX and BC Officer are currently treated as equivalent by `authorize()`, so decide whether they should be merged or separated.
5. **Agent attributes.** `employment_type`, `step` (TL / Step 1–3), `team_id`, and `destinations` (BC office) are used by reports and dashboards.
6. **Non-login people.** Freelance agents are tracked without accounts, and Inventory technicians are a separate table. Decide whether these become platform "people" records separate from login accounts.
7. **Immediate revocation.** The CRM reloads role and status from the DB on every request. A shared token design must keep this property, or use short-lived tokens with refresh.
8. **Secure credential lifecycle.** Add forced change on first login, password reset, lockout, and optionally MFA. None of these exist today.

## 6. Potential common database entities

| Entity | CRM source | Notes for the unified model |
|---|---|---|
| Person / User | `users`, `freelance_agents` | Split identity (account) from workforce profile (team, step, office) |
| Organization / Partner | `partners` | Keep IDs 1–4 stable. Add an org type to replace the "MYFI" name check. |
| Team | `teams` | Namespace by purpose: sales team versus technician crew |
| Role / Permission | `role_permissions`, `roleRoutes.json` | Store per app or module. Remove the hardcoded copies. |
| Customer / Client / Subscriber | `clients`, `subscribers` (excluded), Inventory `subscribers` | Pick one customer master. `clients.account_number` and `subscribers.account_number` overlap. |
| Job Order | CRM `job_orders`, Inventory `job_orders` + `jo_dispatched_logs` | Pick one owner and one JO-number scheme (5 formats today) |
| Location | free text (CRM), static PSGC list (frontend) | Shared PSGC-based reference table |
| Plan / Product | `plan_points`, frontend PLAN_TYPES, CHECK constraints | Shared product catalogue |
| Network asset (NAP / LCP / OLT) | `nap_ports` | Likely belongs with Inventory |
| Attachments / Files | `client_requirements` paths, DPS attachments | Shared, access-controlled object storage |
| Audit log | none | New shared audit and history service |

## 7. Modules that should remain isolated

These are CRM-domain specific. Keep them in a CRM bounded context behind APIs (INFERRED recommendation):

- Call card sales pipeline (Sales, OMD, CX stages)
- Inbound, outbound, survey, and CX logs, and inquiries (Business Center operations)
- Collections reconciliation (payment logs, audit trail, daily summaries)
- Sales dashboards, reports, activation targets, plan points

Dispatch execution (status progression, technicians, crews) appears to belong to Inventory. The CRM should consume it through an API instead of shared tables.

## 8. Breaking-change risks

| Risk | Impact | Evidence |
|---|---|---|
| Renumbering `users.id`, `job_orders.id`, `partners.id`, or `call_card_tracker.id` | Breaks Inventory's `cct_jo_id`, the API-key endpoint (which uses the JO id), partner scoping across DBs, and SSO `userId` | [API-INTEGRATIONS.md §7](API-INTEGRATIONS.md#7-cross-application-dependencies-summary) |
| Changing the `job_orders` schema | Breaks the unknown external writer and the trigger | [WORKFLOWS.md §2](WORKFLOWS.md#2-job-order-dispatch-lifecycle-and-the-external-writer) |
| Moving tokens from localStorage to cookies or OIDC | The API client, Next middleware, and CORS need rework. CSRF protection would then be required. | `src/lib/api/client.ts`; `middleware.ts` |
| Renaming roles or the MYFI partner | Silent privilege changes: role strings are hardcoded and the MYFI check matches by name | `accessPolicy.js:3-9` |
| Splitting frontend and backend repositories | The frontend imports `server/utils/*` | `src/lib/rbac.ts:1-2` |
| Fixing the trigger versus API conflict | Changes which queue cancelled or rescheduled cards return to | `S:50-106`; `jobOrdersController.js:462-491` |
| Tightening authorization (adding role checks, fixing the CX page map) | Users currently relying on loose access lose it. Validate with the business first. | [AUTH-PERMISSIONS.md §3.4](AUTH-PERMISSIONS.md#34-route-protection-sweep-backend) |
| Securing `/uploads` | Stored relative paths and direct links in the UI (`ClientRequirementsSection.tsx:85-94`) must switch to authorized URLs | `server.js:94-95` |
| Timezone handling | Naive timestamps are interpreted as Asia/Manila by the session setting. Inventory is read with `dateStrings`. | `database.js:21-24` |

## 9. Data migration challenges

1. **ID collisions.** Every table starts its serial IDs at 1. Merging requires remapping or namespacing, plus updates to every FK, the Inventory `cct_jo_id`, and the `sso_tokens` rows.
2. **Duplicate users.** Email and username are not unique. Users may also exist in Inventory and Verifi (INFERRED). Match on normalized email, then confirm manually.
3. **Text references.** `job_orders.partners`, the plan, location, NAP, and serial columns, `audit_trail_collections.collector_name`, and freelance-agent name matching all need cleaning and conversion to IDs.
4. **Missing or drifted schema.** Verify the live DB against the dump: the location tables, `activation_targets_settings`, unique constraints, and the duplicate trigger. The dump is a mid-migration snapshot.
5. **Vocabulary alignment.** Five JO-number formats. `jo_description` "For X" versus "X". The full dispatch status list. Duplicated call-status and channel enums.
6. **Files.** Move `server/uploads/*` to access-controlled storage and rewrite the stored paths in `client_requirements` and `daily_payment_collection_summaries`. Resolve orphaned files.
7. **Finance data integrity.** Look for duplicate OR numbers and duplicate audit-trail imports before migrating. Decide whether cascade deletes are preserved.
8. **No history to migrate.** Workflow history does not exist. Start an audit log at cutover.
9. **Varchar amounts and dates** in `audit_trail_collections` need parsing and validation.

## 10. Recommended migration order

The sequence follows the dependencies between steps. All of it is an INFERRED recommendation.

```mermaid
flowchart TD
  S0["0. Stabilize CRM (pre-req)<br/>secure /uploads, fix path traversal, remove fallback secrets,<br/>enable login rate limit, fix password update, add missing role checks"] --> S1
  S1["1. Discover & document unknowns<br/>who writes job_orders dispatch fields; live schema diff; IVS SSO usage"] --> S2
  S2["2. Shared identity & org service<br/>dedupe users, unique email, partner/org model with stable IDs,<br/>app-scoped roles + module permissions"] --> S3
  S3["3. Switch CRM auth to shared identity<br/>HttpOnly cookie / OIDC, keep per-request revocation,<br/>remove localStorage tokens, consolidate role checks"] --> S4
  S4["4. Shared reference data<br/>locations (PSGC), plans/products, ISP providers, partners"] --> S5
  S5["5. Job order ownership decision<br/>single JO service (likely Inventory) + API/events to CRM;<br/>retire direct DB reads/writes & trigger"] --> S6
  S6["6. Customer master<br/>clients ↔ subscribers ↔ Inventory subscribers"] --> S7
  S7["7. Migrate CRM bounded context<br/>sales pipeline, call center logs, collections, reports"] --> S8
  S8["8. Shared platform services<br/>file storage, audit log, notifications, background jobs for imports/reports"]
```

## 11. Unresolved architecture questions

Prioritized. Developers must answer these before integration.

| # | Priority | Question | Why it matters |
|---|---|---|---|
| Q1 | Critical | Which system writes `dispatch_status`, `datetime_of_dispatch/completion/activation`, `converge_jo_number`, and `modem_serial_number` into CRM `job_orders`, and how (direct DB, service, manual)? | Activation reporting depends on it, and it determines job-order ownership |
| Q2 | Critical | Which application is the system of record for job orders, subscribers, partners, and teams? | Determines the target data model and integration direction |
| Q3 | Critical | Does the live CRM DB match `msp_crm_schema.sql` plus the 4 migrations? Specifically: unique constraints on users and OR numbers, the location tables, `activation_targets_settings`, and the double trigger. | Migration scripts depend on the real schema |
| Q4 | High | How do users map across CRM, Inventory, and Verifi? Is email unique in practice? | Shared identity design |
| Q5 | High | Does MSP-IVS call `/api/sso/validate-token`, or does it verify JWTs itself? Is SSO used at all? | Replace it or retire it |
| Q6 | High | Who calls `PUT /api/job-orders/:id/description`, and how often? Is the API key shared by other callers? | Integration contract |
| Q7 | High | What are the data-retention and access requirements for uploaded KYC and finance documents? | Storage design and compliance |
| Q8 | High | Is "MYFI" the platform owner organization in all three apps, with partner ID 2 everywhere? | Tenancy model |
| Q9 | Medium | Should CX and BC Officer remain distinct roles? Should CX access CX Confirmation? | Permission model |
| Q10 | Medium | What is the intended final state of a call card after activation? Should Completed be set? | Workflow closure and reporting |
| Q11 | Medium | Which store is authoritative for targets: `activation_targets` or `activation_targets_settings`? | Data migration |
| Q12 | Medium | What do the `ibas` codes 191, 189, and 162 mean, and do other apps use them? | Finance reference data |
| Q13 | Medium | Does Verifi perform customer or KYC verification that overlaps with OMD validation and client requirements? | Workflow consolidation |
| Q14 | Medium | Should the cascade deletion of finance logs on subscriber delete be preserved? | Data integrity policy |
| Q15 | Low | Are the orphan tables (`collection_data`, `collection_monthly_report`, `port_utilization`) still populated by any process? | Migration scope |
| Q16 | Low | Is expansion beyond Oriental Mindoro planned? | Location model generalization |

[← Back to README](README.md)
