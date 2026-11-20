# Workflows — Inventory (MSP-IVS)

Revision audited: `50470b0` on `main`. Controller paths are relative to `app/Http/Controllers/`. All status values are free-text strings (no DB enums).

| # | Workflow |
|---|---|
| W1 | Stock receiving (deliveries) |
| W2 | Item, serial and reel tracking |
| W3 | Transfers between locations |
| W4 | User, partner and technician provisioning |
| W5 | Job-order intake from CRM and dispatch |
| W6 | Job-order execution: installation, activation, repair (JO state machine) |
| W7 | Usage encoding (material consumption) |
| W8 | Modem pull-outs and terminated subscribers (returns) |
| W9 | OSP job orders |
| W10 | PMS job orders and NAP audit |
| W11 | Field documents: SAR and tool declarations |

---

## W1. Stock receiving (deliveries)

```mermaid
flowchart LR
    A[Warehouse opens Create Delivery] --> B[POST /transaction/encode-delivery]
    B --> C{Validate: date, materials, files}
    C -->|fail| X[422]
    C --> D[Store files: time_uniqid_name]
    D --> E[Insert deliveries + delivered_materials]
    E --> F{Material type}
    F -->|Modem| G[Reject duplicate serials<br/>Insert serials: Good @ main]
    F -->|Cable| H[Reject duplicate reels<br/>Insert reels: 2000/2000 m @ main]
    F -->|Other| I[Quantity only]
    G & H & I --> J[materials.system_inventory += qty<br/>available_for_request += qty]
    J --> K[Commit]
    B -.error.-> R[Rollback + delete uploaded files]
```

| Aspect | Detail | Evidence | Label |
|---|---|---|---|
| Who | Admin, Warehouse | `routes/web.php:177-185` | CONFIRMED |
| Validations | `delivery_date` required, `materials` array min 1, files `mimes:pdf,jpg,jpeg,png,docx,xlsx,xls,csv`, ≤10 MB | `DeliveryController.php:73-76` | CONFIRMED |
| Duplicate checks | Serials and reels checked against DB | `DeliveryController.php:134-147` | CONFIRMED |
| Initial state | Serial `status=Good`, `location=main`; reel 2000 m at `main` | `DeliveryController.php:183-196` | CONFIRMED |
| DB changes | `deliveries`, `delivered_materials`, `delivery_attachments`, `serials`, `reels`, `materials` | — | CONFIRMED |
| UI-only controls | None found | — | INFERRED |

## W2. Item, serial and reel tracking

Serial status and location vocabulary:

```mermaid
stateDiagram-v2
    [*] --> Good_main: Delivery (W1)
    Good_main --> Good_location: Transfer (W3)
    Good_location --> Good_location: Transfer (W3)
    Good_main --> installed: Usage new SN (W7)
    Good_location --> installed: Usage new SN (W7)
    installed --> Defective_main: Usage replaces old SN (W7)
    installed --> PulledOut_main: Modem pull-out (W8)
    installed --> Terminated_main: Terminated subscriber (W8)
    installed --> Good_location: Usage deleted (reverse, W7)
```

| Transition | Who/what | Evidence | Label |
|---|---|---|---|
| → `Good` @ `main` | `encodeDelivery` | `DeliveryController.php:183-184` | CONFIRMED |
| `location` → target location id | `encodeTransfer` | `TransferController.php:266-269` | CONFIRMED |
| → `installed` | `encodeUsage` (new modem) | `UsageController.php:337` | CONFIRMED |
| → `Defective` @ `main` | `encodeUsage` (old modem) | `UsageController.php:327-328` | CONFIRMED |
| → `Good` back at location | `deleteUsage` | `UsageController.php:425-426,442-443` | CONFIRMED |
| → `Pulled Out` @ `main` | `encodePullOut` | `PullOutController.php:132-133` | CONFIRMED |
| → `Terminated Subscriber` @ `main` | `TerminatedSubscriberController::store` | `TerminatedSubscriberController.php:104-110` | CONFIRMED |
| Reel meters | `remaining_meter` decremented on usage, restored on delete | `UsageController.php:312,411` | CONFIRMED |

Stock counters: `materials.system_inventory` (total), `materials.available_for_request` (main warehouse), `allocations.quantity` (per location). CONFIRMED (`TransferController.php:240-260`).

## W3. Transfers

```mermaid
flowchart LR
    A[Warehouse: Create Transfer] --> B[POST /transaction/encode-transfer]
    B --> C{from ≠ to, remarks, materials}
    C --> D[Lock material or source allocation]
    D --> E{Enough stock?}
    E -->|no| X[Exception → rollback]
    E -->|yes| F[Insert transfers + transferred_materials<br/>serials as pipe string]
    F --> G[Adjust available_for_request / allocations]
    G --> H[Move serials & reels to target location]
```

| Aspect | Detail | Evidence | Label |
|---|---|---|---|
| Who | Admin, Warehouse | `routes/web.php:177-180` | CONFIRMED |
| Validations | `location_id_to` different from `from`; remarks required; stock check with `lockForUpdate` | `TransferController.php:157-162,206-228` | CONFIRMED |
| Reversal | None | — | CONFIRMED |

## W4. User, partner and technician provisioning

```mermaid
flowchart TB
    subgraph Partner
        P1[Admin/Dispatch: create partner] --> P2{crm_partner_id exists in CRM partners?}
        P2 -->|yes| P3[Insert partners<br/>own auto-increment id]
    end
    subgraph Staff user
        U1[Admin: create user] --> U2[Pick CRM user from /manage/crm-users<br/>optional]
        U2 --> U3[Insert users: role, partner_id required, crm_user_id]
    end
    subgraph Technician
        T1[Admin/Dispatch: create technician] --> T2[username = lower first+last<br/>password = username]
        T2 --> T3[Insert technicians, role=Technician]
        T3 --> T4[Add to team: team_members]
    end
```

| Aspect | Detail | Evidence | Label |
|---|---|---|---|
| Partner IDs | Inventory assigns its own `partners.id`; CRM id stored separately in `crm_partner_id` and validated with `exists:pgsql.partners,id` | `2026_07_15_004836_…:23-24`; `PartnerController.php:33,54` | CONFIRMED |
| Seed partner | `MYFI` inserted with `created_by = 1`; all existing technicians/teams/JOs/logs set to partner 1 | `2026_07_15_004836_…:33-71` | CONFIRMED |
| Staff users | Admin-only; `partner_id` required; `crm_user_id` nullable integer | `UserController.php:41-62` | CONFIRMED |
| Technicians | Admin/Dispatch; password = username | `TechnicianController.php:29-55` | CONFIRMED |
| Deactivation | `status=Inactive` blocks staff login only | `LoginRequest.php:66` | CONFIRMED |
| No sync with CRM users | No code creates or updates CRM users | grep | CONFIRMED |

## W5. Job-order intake from CRM and dispatch

```mermaid
sequenceDiagram
    participant D as Dispatcher (browser)
    participant I as Inventory (Laravel)
    participant L as Inventory MySQL
    participant C as CRM PostgreSQL
    D->>I: POST /for-dispatch-crm/data
    I->>C: SELECT job_orders … WHERE dispatch_status='For Dispatch'
    I->>L: map CRM partner → local partner (crm_partner_id)
    I-->>D: rows (+ initial_ims_partner_id)
    D->>I: POST /for-dispatch-crm/sync {crm_data, team, status}
    I->>L: BEGIN; I->>C: BEGIN
    I->>L: find/create subscriber by name or account no.
    I->>L: upsert job_orders WHERE cct_jo_id = crm_data.id
    I->>L: members, classifications, jo_dispatched_logs (delete future logs)
    I->>C: UPDATE job_orders SET dispatch_status, jo_description,<br/>dispatch_remarks, datetime_of_dispatch, remarks_classification, partner_id
    opt For Site Transfer + Resolved
        I->>C: UPDATE subscribers SET address
    end
    I->>L: COMMIT; I->>C: COMMIT
```

| Aspect | Detail | Evidence | Label |
|---|---|---|---|
| Who | Admin, Dispatch | `routes/web.php:158-160` | CONFIRMED |
| Source filter | CRM `dispatch_status = 'For Dispatch'` | `ForDispatchCrmController.php:193-197` | CONFIRMED |
| Description mapping | CRM `For Activation/For Repair/For Site Transfer/For Visit/For Relocation/For Modem Pull Out` ↔ local `Activation/Repair/Site Transfer/For Visit/Relocation/Modem Pull Out` | `ForDispatchCrmController.php:286-293,562-569` | CONFIRMED |
| `cct_jo_id` | Set from `crm_data['id']` sent by the browser; used as upsert key | `ForDispatchCrmController.php:295,321` | CONFIRMED |
| `cct_jo_id` validation | **None**: not checked to exist in CRM, not checked to be `For Dispatch`, no uniqueness constraint in DDL | same; no migration | CONFIRMED |
| System status | `Created`, or `Cancelled` when dispatch status is `Cancelled` | `:282,461-466` | CONFIRMED |
| CRM write | `dispatch_status`, `jo_description`, `dispatch_remarks`, `datetime_of_dispatch`, `remarks_classification`, `partner_id = partners.crm_partner_id` | `:580-591` | CONFIRMED |
| Validations | None (`validate()` not called) | `:268-279` | CONFIRMED |
| Null partner | `$jo->partner->crm_partner_id` throws if no partner selected → 500 and rollback | `:590` | INFERRED |
| UI-only controls | Required fields in `AssignTeamModal.tsx` | `resources/js/Pages/Warehouse/For-Dispatch-CRM/Modals/AssignTeamModal.tsx` | INFERRED |

## W6. Job-order execution (state machine)

`dispatch_status` values accepted by the edit form: `Pending, Dispatched, FOC Installed, Activated, Resolved, Cancelled, Full Nap, Overspan, Rescheduled` (`JobOrderController.php:216`). `For Dispatch` comes from the CRM and from the Pending-with-new-schedule rule.

```mermaid
stateDiagram-v2
    [*] --> ForDispatch: CRM queue / PMS queue
    ForDispatch --> Dispatched: assign team (W5)
    Dispatched --> Pending
    Dispatched --> Rescheduled
    Dispatched --> Cancelled: remarks required
    Dispatched --> FullNap: NAP code required
    Dispatched --> Overspan
    Dispatched --> FOCInstalled: Activation JO
    Dispatched --> Resolved: Repair / Site Transfer / Pull-out
    FOCInstalled --> Activated: NAP, port, modem+box SN,<br/>activation date, Converge JO no.
    Dispatched --> Activated
    Pending --> ForDispatch: Activation + new schedule date
    FOCInstalled --> Done: usage encoded (system_status)
    Activated --> Done: usage encoded
    Resolved --> Done: usage / pull-out encoded
```

`system_status`: `Created` → `Done` (usage or pull-out encoded) → back to `Created` if usage deleted; `Cancelled` from CRM sync. CONFIRMED (`UsageController.php:346,493`; `PullOutController.php:164`).

| Rule | Who/what enforces | Evidence | Label |
|---|---|---|---|
| Future dispatch date forces `Dispatched` | Server | `JobOrderController.php:326-329` | CONFIRMED |
| Partner + full team required when dispatch date ≤ today or status ≠ Dispatched | Server | `:237-259` | CONFIRMED |
| Date order: JO ≤ dispatch ≤ completion ≤ activation | Server | `:268-291` | CONFIRMED |
| Completion date/times required unless Dispatched/Rescheduled | Server | `:294-323` | CONFIRMED |
| `Activated`: NAP code, port id, port number, modem SN, bundle-box SN, activation date, Converge JO no. | Server | `:336-352` | CONFIRMED |
| `Activated`/`Resolved` require subscriber account number | Server | `:262-265` | CONFIRMED |
| Activation JO: plan required; quality evaluation for FOC/Activated; substandard items if Substandard | Server | `:369-387` | CONFIRMED |
| Pending + new schedule → `For Dispatch`, `installation_schedule` set | Server | `:469-483` | CONFIRMED |
| Only Active technicians kept as members | Server | `:572-580` | CONFIRMED |
| NAP port becomes `Active` in PMS; new PMS `nap_audits` row (`updated_through=SLI`) if changed | Server, PMS autocommit | `:510-545` | CONFIRMED |
| Log row per dispatch date; future-dated logs deleted | Server | `:663-740` | CONFIRMED |
| **CRM mirror**: `jo_number`, `dispatch_status`, `dispatch_remarks`, `datetime_of_jo`, `datetime_of_dispatch`, `datetime_of_completion`, `datetime_of_activation`, `remarks_classification`, `actual_nap_code`, `modem_serial_number`, `bundle_box_serial_number`, `converge_jo_number`, `is_complementary`, `nap_code`, `partner_id`; plus `call_card_tracker.plan/plan_type/installation_schedule` and Site-Transfer address | Server, CRM autocommit | `:744-838` | CONFIRMED |
| If already `Done`, the linked `usages` row is updated | Server | `:841-852` | CONFIRMED |
| Bulk update: team retain/change/clear, same CRM mirror (subset of fields) | Server, no `validate()` | `:871-1124` | CONFIRMED |
| Delete blocked when `system_status = Done` | Server | `:1136-1141` | CONFIRMED |
| Delete removes CRM `job_orders` row too | Server | `:1203-1205` | CONFIRMED |

**Answer to CRM question 1:** Inventory writes CRM `job_orders.dispatch_status` (incl. `Dispatched`, `FOC Installed`, `Activated`) and `datetime_of_dispatch`, `datetime_of_completion`, `datetime_of_activation` directly over the `pgsql` connection, from `JobOrderController::updateDispatchedJO` (`:756-775`), `bulkUpdateJO` (`:1089-1099`, no activation date), `ForDispatchCrmController::syncFromCrm` (`:580-591`, dispatch date only), and OSP create/update (`:1431-1443`, `:1617-1627`). CONFIRMED.

## W7. Usage encoding

```mermaid
flowchart TB
    A[Dispatcher/Warehouse: Encode Usage on a JO] --> B[POST /transaction/encode-usage]
    B --> C{JO has team location, subscriber,<br/>jo_number, status ∈ FOC Installed/Activated/Resolved}
    C -->|no| X[422 with errors]
    C --> D[Insert usages copied from JO + attachments]
    D --> E[For each material]
    E --> F[Insert used_materials]
    F --> G[Decrement allocations / system_inventory /<br/>available_for_request; reel meters]
    G --> H[New SN → installed; old SN → Defective @ main]
    H --> I[job_orders.system_status = Done]
    I --> J[Commit]
```

| Aspect | Detail | Evidence | Label |
|---|---|---|---|
| Who | Admin, Warehouse, Dispatch | `routes/web.php:168-173` | CONFIRMED |
| Preconditions | Team location, subscriber, JO number, status | `UsageController.php:108-131` | CONFIRMED |
| Stock check | **None**; no row locks; counters can go negative | grep finds no check in `UsageController.php` | CONFIRMED (absence) / INFERRED (negative stock) |
| Re-encoding a `Done` JO | Not blocked server-side | no `system_status` check in `:81-131` | CONFIRMED (absence); UI behaviour UNKNOWN |
| Delete usage | Full reversal; JO back to `Created` | `UsageController.php:366-493` | CONFIRMED |
| PMS usage | Inserts into PMS usage tables and increments as-built qty; no local change | `UsageController.php:519-617` | CONFIRMED |

## W8. Pull-outs and terminated subscribers

```mermaid
flowchart LR
    subgraph Modem pull-out
        A[JO status = Resolved + subscriber] --> B[POST encode-modem-pull-out]
        B --> C[Insert modem_pull_out]
        C --> D[Serial → Pulled Out @ main<br/>adjust stock by prior location]
        D --> E[JO: system_status=Done,<br/>modem_serial_number]
        E --> F[CRM job_orders.modem_serial_number<br/>autocommit]
    end
    subgraph Termination
        T1[BC Officer: encode terminated subscriber] --> T2[Lock material + serial]
        T2 --> T3[Insert terminated_subscribers]
        T3 --> T4[Serial → Terminated Subscriber @ main<br/>allocation -1 at prior location]
    end
```

| Aspect | Detail | Evidence | Label |
|---|---|---|---|
| Pull-out who | Admin, Warehouse, Dispatch | `routes/web.php:174` | CONFIRMED |
| Pull-out precondition | `dispatch_status = Resolved`, subscriber set | `PullOutController.php:40-55` | CONFIRMED |
| CRM write | `job_orders.modem_serial_number` (outside any pgsql txn) | `PullOutController.php:171-179` | CONFIRMED |
| Termination who | Admin, BC Officer | `routes/web.php:187-190` | CONFIRMED |
| Termination locks | `lockForUpdate` on material, serial, allocation | `TerminatedSubscriberController.php:55,61,124` | CONFIRMED |
| Returns of non-serial materials | No workflow found | — | CONFIRMED (absence) |

## W9. OSP job orders

| Step | Detail | Evidence | Label |
|---|---|---|---|
| Create | Admin/Dispatch; validated by `validateOspJo`; number `OSP-YYYYMMDD-NNNN` (locked) | `JobOrderController.php:1234-1340` | CONFIRMED |
| NAP | Creates/updates local `naps` by code | `:1379-1424` | CONFIRMED |
| CRM | **Inserts** CRM `job_orders` (`jo_description=OSP`, `jo_source=Internal`, `partner_id=crm_partner_id`) and stores returned id in `cct_jo_id` | `:1431-1443,1481` | CONFIRMED |
| Update | Updates CRM row | `:1616-1628` | CONFIRMED |
| Delete | Deletes local JO, logs, and **CRM row** | `:1738-1784` | CONFIRMED |

## W10. PMS job orders and NAP audit

```mermaid
flowchart TB
    subgraph PMS dispatch
        A[PMS JO list] --> B[POST /for-dispatch-pms/sync]
        B --> C[UPDATE PMS job_orders: dispatch fields]
        C --> D[Upsert local JO by pms_jo_id<br/>jo_description = 'PMS — category']
        D --> E[Log + members]
    end
    subgraph NAP audit
        N1[POST /api/nap-ports/bulk-audit<br/>exactly 8 ports] --> N2[Number NA-YYYYMMDD-NNNN]
        N2 --> N3[Create PMS JO: Maintenance / NAP Audit, Resolved]
        N3 --> N4[Create local JO 'Nap Audit' + log + members]
        N4 --> N5[Upsert PMS nap_port_details;<br/>insert nap_audits per port, updated_through=OSP]
    end
```

| Aspect | Detail | Evidence | Label |
|---|---|---|---|
| PMS sync who | Admin, Dispatch | `routes/web.php:162-163` | CONFIRMED |
| NAP audit API who | **Any staff** | `routes/web.php:298-305` | CONFIRMED |
| Bulk audit validation | 8 ports, team fields, date/time formats | `PmsNapPortController.php:185-206` | CONFIRMED |
| Single port update | `updated_through=SLI`, `ims_job_order_id=null` | `PmsNapPortController.php:511-566` | CONFIRMED |
| Delete audit | Deletes PMS audits, local log, local JO, PMS JO for **any** JO id | `PmsNapPortController.php:597-641` | CONFIRMED |
| Missing PMS link backfill | `sync:missing-pms-jo` (manual) | `SyncMissingPmsJobOrders.php:34-77` | CONFIRMED |

## W11. Field documents: SAR and tool declarations

| Aspect | Detail | Evidence | Label |
|---|---|---|---|
| SAR who | Technician guard; any JO id | `routes/technician_auth.php:39-40`; `SarController.php:15-30` | CONFIRMED |
| SAR rule | One per JO (`updateOrCreate` by `job_order_id`); `sar_number` auto | `SarController.php:114`; `ServiceAcceptanceReport.php:19-35` | CONFIRMED |
| SAR ↔ usage | Usage requires a `sar_number` string; not checked against `service_acceptance_reports` | `UsageController.php:86` | CONFIRMED |
| Declaration who | Technician (own records) | `TechDeclarationController.php:19-25,139-141` | CONFIRMED |
| Declaration validation | category ∈ list, ≥1 attachment, ≥1 item, counts ≥ 0, per-file 20 MB | `TechDeclarationController.php:38-56` | CONFIRMED |
| Idempotency | Cache token 30 min | `TechDeclarationController.php:60-65` | CONFIRMED |
| **UI-only control** | Delete button shown only for current-month declarations; server allows deleting any own declaration | `resources/js/Pages/Technician/Tools/Index.tsx:175-181,438`; `TechDeclarationController.php:139-155` | CONFIRMED |

## Controls enforced only in the UI (all workflows)

| Control | UI evidence | Server gap evidence | Label |
|---|---|---|---|
| Menu hides Reports from Viewer/CX/Partner/BC Officer | `AuthenticatedLayout.tsx:216` | `routes/web.php:223` middleware not applied | CONFIRMED |
| NAP audit only reachable from Dispatch menu | `AuthenticatedLayout.tsx:194-201` | `/api/nap-ports/*` auth only | CONFIRMED |
| Declaration delete limited to current month | `Technician/Tools/Index.tsx:438` | `TechDeclarationController.php:139` | CONFIRMED |
| Required fields in Assign Team / PMS JO / bulk update modals | modals | `syncFromCrm`, `syncFromPms`, `bulkUpdateJO` have no `validate()` | CONFIRMED (server) / INFERRED (UI) |
| Technician sees only own JOs before opening SAR | `Technician/MyJobOrders/Index.tsx` | `SarController.php:15` not scoped | CONFIRMED |
