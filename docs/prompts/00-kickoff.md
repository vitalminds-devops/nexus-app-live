# Nexus kickoff prompt (Phase 0: plan, no code)

You are starting the **Nexus** project. Read `CLAUDE.md` first and follow it. It holds the scope, stack, roles, core data model and rules.

Inputs:
- `docs/audit/crm/`: audit of the legacy CRM (Next.js + Express + PostgreSQL)
- `docs/audit/inventory/`: audit of the legacy Inventory system (MSP-IVS)

These audits are **frozen**. Never edit them.

## This session: planning only

Do **not** scaffold the project or write application code yet. Produce only the docs below, then stop so I can review them.

### Step 1: Read
Read every file in both audit folders. Start with each `README.md`, then `MIGRATION-READINESS.md`, `DATABASE.md`, `WORKFLOWS.md`, `AUTH-PERMISSIONS.md`, and the rest.

### Step 2: `docs/decisions/`
Make one file per decision, named `NNNN-short-title.md`. Each file has these sections: **Context** (with audit references `docs/audit/<system>/<FILE>.md § section`), **Options**, **Decision**, **Consequences**. If a question can't be decided from the audits, set the status to `PROPOSED` and list what I need to answer.

At minimum, cover:
1. `0001-system-of-record`: which legacy system's data wins for users, tenants/partners, teams, subscribers/customers and job orders when the two disagree.
2. `0002-job-order-lifecycle`: one central job order with a single status vocabulary that merges the CRM stages (Sales Agent → OMD → CX → Dispatch) and the Inventory dispatch/installation/activation statuses. Include a Mermaid state diagram and a table: `from → to | allowed roles | side effects`. This replaces the undocumented external writer of `dispatch_status` found in the CRM audit.
3. `0003-roles-and-permissions`: map every legacy role from both systems to the 7 Nexus roles. Include a role × module matrix (read / create / update / approve). Flag any legacy role that doesn't fit.
4. `0004-tenancy`: how CRM partners and Inventory partners become `tenants`, whether their IDs really match, and how the old home-organization-by-name super-tenant becomes `SUPER_ADMIN`.
5. `0005-auth`: login, JWT/session, refresh, password policy, first-login password change, and the end of legacy SSO and API-key links (they're no longer needed once both systems are one).
6. `0006-file-storage`: KYC and finance uploads, stored privately and served with authentication.
7. Any other decision the audits force (inventory items/serials, customer/subscriber identity, and so on).

### Step 3: `docs/plan/DATA-MODEL.md`
Write the first Nexus data model as a Mermaid ER diagram plus one table per entity (fields, types, keys, notes). It must follow the `CLAUDE.md` rules: UUID PKs, `tenant_id`, audit columns, soft delete, and job order status history. Mark each entity **Phase 1** (identity + job orders) or **Later**. Don't write `schema.prisma` yet.

### Step 4: `docs/plan/DATA-MAPPING.md`
For each legacy table that maps to a Nexus entity, give `legacy system.table.column → nexus entity.field | transform | notes`. List legacy tables that are dropped, and why. Point out ID collisions, duplicate users across the two systems (how to match them: email? username?), and data-quality issues from the audits.

### Step 5: `docs/plan/MIGRATION-PLAN.md`
Plan the work in ordered phases. Phase 1 is always: monorepo scaffold, Docker, Prisma, auth, users, tenants, roles and central job orders. For each phase, list modules, depends-on, data import needed, and the legacy features it replaces (by audit feature ID, e.g. CRM F6). Add a "Legacy defects not to carry over" list, taken from both `TECHNICAL-DEBT.md` files.

### Step 6: Report back
Reply with:
- the list of files created
- every `PROPOSED` decision, with the exact questions I need to answer
- any conflict between the two audits (they describe the same thing differently)
- anything in `CLAUDE.md` that the audits suggest should change (propose the change, don't apply it)

## Ground rules
- Cite the audit section for every claim about a legacy system. If the audits don't say, write UNKNOWN. Don't guess.
- Plain, short sentences. Tables for mappings. Mermaid for diagrams.
- Verifi is out of scope. Ignore it.
