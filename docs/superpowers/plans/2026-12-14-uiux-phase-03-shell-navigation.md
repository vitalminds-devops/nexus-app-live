# Nexus UI/UX Phase 03 shell and navigation implementation plan

> **For agentic workers:** Use Superpowers executing-plans or subagent-driven-development for this plan.

**Goal** Deliver the approved staff drawer, keyboard navigation, direct-route recovery, and visible tenant scope.

**Architecture** Compose the existing shadcn Sidebar, Sheet, Dropdown Menu, and Tooltip in the signed-in shell. Apply the existing effective read-permission checks before mounting Settings and Dispatch content. Keep the same session provider, queries, field destinations, and API contracts.

**Spec** [Phase 03 prompt](../../plan/nexus-uiux-package/prompts/03-shell-navigation.md), [owner decisions](../../plan/nexus-uiux-package/phase-0/OWNER-DECISIONS.md), and [audit](../../plan/nexus-uiux-package/phase-0/AUDIT-AND-REMEDIATION.md#approved-remediation-sequence).

## Review focus

- The drawer opens below 1024 CSS px and releases focus and modal state on dismissal or viewport change.
- Drawer actions and desktop rail links keep accessible names even when labels truncate or hide.
- Dispatch and Settings deny unauthorized direct navigation before issuing related reads. Technicians keep their existing own-scope routes.
- A selected tenant's label follows effective scope, with matching data and Nexus platform branding for Super Administrators.
- Session failures, password routes, theme preferences and technician phone actions survive the shell changes.

## Implementation and verification

- [x] Capture the unchanged production build with synthetic roles and tenants. Reproduce G09 and exercise G10 before affecting scope or query ownership. Record route recovery, viewport, keyboard, network, and visual evidence.
- [x] Add regressions in `apps/web/e2e/shell-navigation.spec.ts` and run them against the baseline. Verify failures identify the missing drawer behavior and denied-route recovery.
- [x] In the Settings and Dispatch route modules, reuse `can` and `AccessDenied` before rendering any query-owning children. Update the reporting regression's Sales Agent expectation to the approved recovery page and keep its restricted-control assertion.
- [x] In `app-shell.tsx` and `app-sidebar.tsx`, compose a named Sheet trigger and close control below 1024 px. Keep a single source for viewport detection, preserve Sidebar keyboard controls, and expose named navigation and current route state. Verify desktop rail and tablet transitions with Playwright.
- [x] Use the existing tenant list and selected ID to expose scope in the appropriate shell chrome. Verify permissions, two synthetic tenants, private branding, explicit and System themes, field actions, password and sign-out flows. Preserve query keys and tenant/session ownership.
- [x] Compare matched before/after visuals and keyboard, axe and reflow evidence. Run existing automated suites. Request fresh-context review and address findings.
- [ ] Update phase evidence, coverage, checklist, progress and affected design docs. Commit focused changes, submit a PR and verify all eight hosted jobs on the final revision.

